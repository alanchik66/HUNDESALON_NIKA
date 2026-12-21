import { nearbyPlaces } from './_lib/weather-places.js';
import {
  applyCorsResponseHeaders,
  enforceRateLimit,
  getPublicReadCorsOrigin,
  jsonResponse,
} from './_lib/http-security.js';

const REVERSE_CACHE_TTL_SECONDS = 5 * 60;
const OSM_ATTRIBUTION_URL = 'https://www.openstreetmap.org/copyright';

function finiteNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function parseReverseCoordinates(latitudeValue, longitudeValue) {
  const latitude = finiteNumber(latitudeValue);
  const longitude = finiteNumber(longitudeValue);
  if (
    latitude === null ||
    longitude === null ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180 ||
    (latitude === 0 && longitude === 0)
  ) {
    return null;
  }
  return { latitude, longitude };
}

function normalizeLanguage(value) {
  const language = String(value || '')
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return ['de', 'en', 'ru', 'uk'].includes(language) ? language : 'de';
}

function firstText(...values) {
  for (const value of values) {
    const text = String(value || '').trim();
    if (text) {
      return text;
    }
  }
  return '';
}

export function buildDistrictLabel(address) {
  if (!address || typeof address !== 'object') {
    return '';
  }

  const city = firstText(
    address.city,
    address.town,
    address.village,
    address.municipality,
    address.county
  );
  const district = firstText(
    address.suburb,
    address.neighbourhood,
    address.neighborhood,
    address.quarter,
    address.hamlet,
    address.city_district,
    address.district,
    address.borough
  );

  if (city && district && city.toLowerCase() !== district.toLowerCase()) {
    return `${city} - ${district}`;
  }
  return district || city || firstText(address.state_district, address.state, address.region, address.country);
}

function buildDisplayName(address) {
  return [
    buildDistrictLabel(address),
    firstText(address.state, address.region),
    firstText(address.country),
  ]
    .filter(Boolean)
    .join(', ');
}

function sanitizeDisplayAddress(address) {
  const safeAddress = { ...address };
  [
    'house_number',
    'housenumber',
    'road',
    'pedestrian',
    'residential',
    'footway',
    'path',
    'street',
  ].forEach(key => delete safeAddress[key]);
  return safeAddress;
}

function getDisplayPrecision(address) {
  if (
    firstText(
      address.suburb,
      address.neighbourhood,
      address.neighborhood,
      address.quarter,
      address.hamlet,
      address.city_district,
      address.district,
      address.borough
    )
  ) {
    return 'district';
  }
  if (firstText(address.city, address.town, address.village, address.municipality, address.county)) {
    return 'city';
  }
  return 'region';
}

export function normalizeNominatimReverse(payload, coordinates) {
  const address = payload?.address;
  if (!address || typeof address !== 'object') {
    return null;
  }

  const latitude = finiteNumber(payload?.lat) ?? coordinates.latitude;
  const longitude = finiteNumber(payload?.lon) ?? coordinates.longitude;
  const label = buildDistrictLabel(address);
  if (!label) {
    return null;
  }
  const displayAddress = sanitizeDisplayAddress(address);

  return {
    name: label,
    label,
    display_name: buildDisplayName(displayAddress),
    lat: String(latitude),
    lon: String(longitude),
    address: displayAddress,
    provider: 'nominatim',
    attribution: 'OpenStreetMap contributors',
    attribution_url: OSM_ATTRIBUTION_URL,
    precision: firstText(address.house_number) ? 'building' : firstText(address.road) ? 'road' : 'locality',
    display_precision: getDisplayPrecision(address),
  };
}

export function normalizePhotonReverse(payload, coordinates) {
  const feature = payload?.features?.[0];
  const properties = feature?.properties || {};
  const featureCoordinates = feature?.geometry?.coordinates || [];
  const latitude = finiteNumber(featureCoordinates[1]) ?? coordinates.latitude;
  const longitude = finiteNumber(featureCoordinates[0]) ?? coordinates.longitude;
  const address = {
    house_number: firstText(properties.housenumber),
    road: firstText(properties.street),
    suburb: firstText(properties.district, properties.locality),
    city_district: firstText(properties.district),
    neighbourhood: firstText(properties.locality),
    city: firstText(properties.city),
    town: firstText(properties.town),
    village: firstText(properties.village),
    county: firstText(properties.county),
    state: firstText(properties.state),
    postcode: firstText(properties.postcode),
    country: firstText(properties.country),
    country_code: String(properties.countrycode || '').toLowerCase(),
  };
  const label = buildDistrictLabel(address);
  if (!label) {
    return null;
  }
  const displayAddress = sanitizeDisplayAddress(address);

  return {
    name: label,
    label,
    display_name: buildDisplayName(displayAddress),
    lat: String(latitude),
    lon: String(longitude),
    address: displayAddress,
    provider: 'photon',
    attribution: 'OpenStreetMap contributors',
    attribution_url: OSM_ATTRIBUTION_URL,
    precision: address.house_number ? 'building' : address.road ? 'road' : 'locality',
    display_precision: getDisplayPrecision(address),
  };
}

function apiResponse(payload, { cacheStatus = 'MISS', method = 'GET' } = {}) {
  return new Response(method === 'HEAD' ? null : JSON.stringify(payload), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Geocode-Cache': cacheStatus,
      Vary: 'Accept-Language',
    },
  });
}

function getDefaultCache() {
  return typeof caches !== 'undefined' ? caches.default : null;
}

async function readCachedPayload(cache, cacheKey) {
  if (!cache) return null;
  try {
    const response = await cache.match(cacheKey);
    return response ? await response.json() : null;
  } catch {
    return null;
  }
}

function storeCachedPayload(context, cache, cacheKey, payload) {
  if (!cache) return;
  const response = new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `max-age=${REVERSE_CACHE_TTL_SECONDS}`,
    },
  });
  const operation = Promise.resolve().then(() => cache.put(cacheKey, response)).catch(() => {});
  if (typeof context.waitUntil === 'function') {
    context.waitUntil(operation);
  }
}

export async function onRequest(context) {
  const { request } = context;
  const corsOrigin = getPublicReadCorsOrigin(request);
  const respond = response => applyCorsResponseHeaders(response, corsOrigin);

  if (!['GET', 'HEAD'].includes(request.method)) {
    return respond(jsonResponse({ error: 'Method not allowed' }, 405));
  }

  const url = new URL(request.url);
  const coordinates = parseReverseCoordinates(url.searchParams.get('lat'), url.searchParams.get('lon'));
  if (!coordinates) {
    return respond(jsonResponse({ error: 'Valid lat and lon values are required' }, 400));
  }

  coordinates.latitude = Number(coordinates.latitude.toFixed(2));
  coordinates.longitude = Number(coordinates.longitude.toFixed(2));
  const language = normalizeLanguage(
    url.searchParams.get('lang') ||
      url.searchParams.get('accept-language') ||
      request.headers.get('Accept-Language')
  );
  const refine = url.searchParams.get('nearby') === '1';
  const cache = getDefaultCache();
  const cacheKey = new Request(
    `https://reverse-geocode-cache.hundesalon-nika.internal/v5/${refine ? 'nearby' : 'single'}/${coordinates.latitude.toFixed(2)}/${coordinates.longitude.toFixed(2)}/${language}`
  );
  const cachedPayload = await readCachedPayload(cache, cacheKey);
  if (cachedPayload) {
    return respond(apiResponse(cachedPayload, { cacheStatus: 'HIT', method: request.method }));
  }

  const rateLimitResponse = await enforceRateLimit(request, {
    route: 'reverse-geocode',
    limit: 18,
    windowSec: 60,
  }).catch(() => null);
  if (rateLimitResponse) {
    return respond(rateLimitResponse);
  }

  const localities = await nearbyPlaces(context, coordinates, language, refine);
  const [place] = localities;
  if (!place) return respond(jsonResponse({ error: 'No nearby locality' }, 404));
  const normalized = {
    label: place.name, name: place.name, display_name: [place.name, place.region, place.country].filter(Boolean).join(', '),
    address: { city: place.name, state: place.region, country: place.country, country_code: place.countryCode.toLowerCase() },
    provider: 'geonames', attribution: 'GeoNames', attribution_url: 'https://www.geonames.org/',
    precision: 'locality', display_precision: 'city', timezone: place.timezone,
  };

  const payload = {
    ...normalized,
    payload: normalized,
    ...(refine ? { nearby: localities } : {}),
  };
  storeCachedPayload(context, cache, cacheKey, payload);
  return respond(apiResponse(payload, { method: request.method }));
}

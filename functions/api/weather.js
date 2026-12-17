import {
  applyCorsResponseHeaders,
  enforceRateLimit,
  getPublicReadCorsOrigin,
  jsonResponse,
} from '../_lib/http-security.js';
import { attachCloudWind, loadCloudWindTimeline } from '../_lib/weather-cloud-wind.js';
import { loadStationClouds } from '../_lib/weather-synop.js';
import { loadRadarObservation } from '../_lib/weather-radar.js';
import { CLOUD_FRAME_MAX_AGE_MS, loadCloudSatellite } from '../_lib/weather-satellite.js';
import { solarPhase } from '../../assets/js/weather-solar-time.js';
import { normalizePrecipitationBearing as windBearing, resolveForecastWindBearing } from '../../assets/js/weather-precipitation-motion.js';

const BRIGHT_SKY_CURRENT_ENDPOINT = 'https://api.brightsky.dev/current_weather';
const BRIGHT_SKY_FORECAST_ENDPOINT = 'https://api.brightsky.dev/weather';
const MET_LOCATIONFORECAST_ENDPOINT = 'https://api.met.no/weatherapi/locationforecast/2.0/complete';
const PHOTON_SEARCH_ENDPOINT = 'https://photon.komoot.io/api/';
const NOMINATIM_SEARCH_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const OPEN_METEO_TIME_ZONE_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
// Today's hourly timeline plus one full local calendar date per forecast tile.
const FORECAST_WINDOW_DAYS = 1 + 4;
const WEATHER_CACHE_TTL_SECONDS = 5 * 60;
const TIME_ZONE_CACHE_TTL_SECONDS = 24 * 60 * 60;
const CLIENT_CACHE_TTL_SECONDS = 60;
const PROVIDER_TIMEOUT_MS = 8500;
const TIME_ZONE_TIMEOUT_MS = 2900;
const MET_FORECAST_TIMEOUT_MS = 4500;
const BRIGHT_SKY_FORECAST_TIMEOUT_MS = 3500;
const PROVIDER_FAILURE_COOLDOWN_SECONDS = 30;
// Allow hourly reports and normal publication lag, but never present old reports as current.
const CURRENT_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const CURRENT_FUTURE_TOLERANCE_MS = 10 * 60 * 1000;
const PROVIDER_USER_AGENT =
  'HundesalonNikaWeather/1.0 (+https://hundesalon-nika.com/kontakty.html)';

function finiteNumber(value) {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function precipitationReading(amountValue, intervalSeconds) {
  const amount = finiteNumber(amountValue);
  const precipitation = amount !== null && amount >= 0 ? amount : null;
  const rate = precipitation === null ? null : precipitation * (3600 / intervalSeconds);
  return {
    precipitation,
    precipitationIntervalSeconds: precipitation === null ? null : intervalSeconds,
    precipitationRateMmPerHour: Number.isFinite(rate) ? rate : null,
  };
}

function round(value, decimals = 1) {
  const factor = 10 ** decimals;
  return Math.round(Number(value || 0) * factor) / factor;
}

function celsiusToFahrenheit(value) {
  return round(Number(value || 0) * (9 / 5) + 32);
}

function kilometresToMiles(value) {
  return round(Number(value || 0) * 0.621371);
}

function millimetresToInches(value) {
  return round(Number(value || 0) * 0.0393701);
}

function hpaToInches(value) {
  return round(Number(value || 0) * 0.0295299830714);
}

function windDirectionLabel(degrees) {
  if (degrees === null) return null;
  const labels = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return labels[Math.round(degrees / 22.5) % labels.length];
}

export function parseWeatherCoordinates(latitudeValue, longitudeValue) {
  const latitude = finiteNumber(latitudeValue);
  const longitude = finiteNumber(longitudeValue);
  if (
    latitude === null ||
    longitude === null ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return { latitude, longitude };
}

export function parseWeatherLocation(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) {
    return null;
  }
  return parseWeatherCoordinates(match[1], match[2]);
}

function normalizeLanguage(value) {
  const language = String(value || '')
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return ['de', 'en', 'ru', 'uk'].includes(language) ? language : 'de';
}

function normalizeTimeZone(value) {
  const candidate = typeof value === 'string' ? value.trim() : '';
  if (!candidate || candidate.length > 80) {
    return null;
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return null;
  }
}

async function fetchLocationTimeZone(coordinates) {
  const url = new URL(OPEN_METEO_TIME_ZONE_ENDPOINT);
  url.searchParams.set('latitude', String(coordinates.latitude));
  url.searchParams.set('longitude', String(coordinates.longitude));
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '1');
  const payload = await fetchJson(url, {}, false, TIME_ZONE_TIMEOUT_MS);
  return normalizeTimeZone(payload?.timezone);
}

async function fetchJson(url, options = {}, includeExpiry = false, timeoutMs = PROVIDER_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': PROVIDER_USER_AGENT,
        ...(options.headers || {}),
      },
    });
    if (!response.ok) {
      const retryAfter = response.headers.get('Retry-After');
      const seconds = finiteNumber(retryAfter);
      const retryAt = seconds !== null && seconds >= 0 ? Date.now() + seconds * 1000 : Date.parse(retryAfter || '');
      throw Object.assign(new Error(`Provider returned ${response.status}`), { retryAt });
    }
    const expiresAt = Date.parse(response.headers.get('Expires') || '');
    const payload = await response.json().catch(error => {
      if (error.name === 'SyntaxError') error.retryAt = expiresAt;
      throw error;
    });
    return includeExpiry
      ? { payload, expiresAt }
      : payload;
  } finally {
    clearTimeout(timeoutId);
  }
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

function normalizePhotonLocation(feature) {
  const properties = feature?.properties || {};
  const coordinates = feature?.geometry?.coordinates || [];
  const parsed = parseWeatherCoordinates(coordinates[1], coordinates[0]);
  if (!parsed) {
    return null;
  }
  return {
    ...parsed,
    name: firstText(properties.name, properties.city, properties.district, properties.county),
    region: firstText(properties.state, properties.county),
    country: firstText(properties.country),
    countryCode: String(properties.countrycode || '').toUpperCase(),
  };
}

function normalizeNominatimLocation(result) {
  const parsed = parseWeatherCoordinates(result?.lat, result?.lon);
  if (!parsed) {
    return null;
  }
  const address = result?.address || {};
  return {
    ...parsed,
    name: firstText(
      address.city,
      address.town,
      address.village,
      address.municipality,
      result?.name,
      result?.display_name
    ),
    region: firstText(address.state, address.region, address.county),
    country: firstText(address.country),
    countryCode: String(address.country_code || '').toUpperCase(),
  };
}

async function resolveNamedLocation(query, language) {
  const photonUrl = new URL(PHOTON_SEARCH_ENDPOINT);
  photonUrl.searchParams.set('q', query);
  photonUrl.searchParams.set('limit', '1');
  photonUrl.searchParams.set('lang', language);

  try {
    const photonPayload = await fetchJson(photonUrl);
    const location = normalizePhotonLocation(photonPayload?.features?.[0]);
    if (location) {
      return location;
    }
  } catch {
    // Continue with Nominatim when Photon is unavailable.
  }

  const nominatimUrl = new URL(NOMINATIM_SEARCH_ENDPOINT);
  nominatimUrl.searchParams.set('q', query);
  nominatimUrl.searchParams.set('format', 'jsonv2');
  nominatimUrl.searchParams.set('addressdetails', '1');
  nominatimUrl.searchParams.set('limit', '1');
  nominatimUrl.searchParams.set('accept-language', language);
  const nominatimPayload = await fetchJson(nominatimUrl, {
    headers: { Referer: 'https://hundesalon-nika.com/' },
  });
  return normalizeNominatimLocation(nominatimPayload?.[0]);
}

export function calculateApparentTemperature(temperatureValue, humidityValue, windSpeedKphValue) {
  const temperature = finiteNumber(temperatureValue);
  const humidity = finiteNumber(humidityValue);
  const windSpeedKph = finiteNumber(windSpeedKphValue);
  if (temperature === null) {
    return null;
  }
  if (humidity === null || windSpeedKph === null) {
    return null;
  }

  const windSpeedMs = Math.max(0, windSpeedKph / 3.6);
  const vapourPressure =
    (humidity / 100) * 6.105 * Math.exp((17.27 * temperature) / (237.7 + temperature));
  return round(temperature + 0.33 * vapourPressure - 0.7 * windSpeedMs - 4);
}

function isDayFromToken(value, observedAt, coordinates) {
  const token = String(value || '').toLowerCase();
  if (token.includes('night')) return 0;
  if (token.includes('day')) return 1;
  const point = parseWeatherCoordinates(coordinates?.latitude, coordinates?.longitude);
  if (!point) return 1;
  // A neutral icon has no daylight evidence. Use the observation's UTC and the
  // shared geometric-centre -0.833-degree ideal-horizon sunrise/set criterion.
  const phase = solarPhase(observedAt, null, point.latitude, point.longitude).phase;
  return phase === 'unavailable' ? 1 : Number(phase === 'day');
}

export function weatherCodeFromBrightSky(iconValue, cloudCoverValue, fallback = 0) {
  const icon = String(iconValue || '').toLowerCase();
  if (icon.includes('thunder')) return 95;
  if (icon.includes('hail')) return 96;
  if (icon.includes('snow')) return 73;
  if (icon.includes('sleet')) return 67;
  if (icon.includes('rain')) return 63;
  if (icon.includes('fog')) return 45;
  if (icon.includes('partly-cloudy')) return 2;
  if (icon.includes('cloudy')) return 3;
  if (icon.includes('clear')) return 0;

  return weatherCodeFromCloudCover(cloudCoverValue, fallback);
}

function weatherCodeFromCloudCover(cloudCoverValue, fallback) {
  const cloudCover = finiteNumber(cloudCoverValue);
  if (cloudCover !== null) {
    if (cloudCover >= 85) return 3;
    if (cloudCover >= 35) return 2;
    if (cloudCover >= 12) return 1;
    return 0;
  }
  return fallback;
}

export function weatherCodeFromMetSymbol(symbolValue, cloudCoverValue, fallback = 0) {
  const symbol = String(symbolValue || '').toLowerCase();
  if (symbol.includes('thunder')) return 95;
  if (symbol.includes('snow')) return symbol.includes('showers') ? symbol.includes('heavy') ? 86 : 85
    : symbol.includes('heavy') ? 75 : symbol.includes('light') ? 71 : 73;
  if (symbol.includes('sleet')) return symbol.includes('showers') ? 81 : 67;
  if (symbol.includes('rain')) {
    if (symbol.includes('showers')) return symbol.includes('heavy') ? 82 : symbol.includes('light') ? 80 : 81;
    if (symbol.includes('heavy')) return 65;
    if (symbol.includes('light')) return 61;
    return 63;
  }
  if (symbol.includes('fog')) return 45;
  if (symbol.includes('partlycloudy')) return 2;
  if (symbol.includes('cloudy')) return 3;
  if (symbol.includes('fair')) return 1;
  if (symbol.includes('clearsky')) return 0;
  return weatherCodeFromCloudCover(cloudCoverValue, fallback);
}

function weatherApiCondition(weatherCode, isDay = 1) {
  const code = Number(weatherCode);
  const iconDay = Number(isDay) === 1 ? 'day' : 'night';
  let text = 'Cloudy';
  let apiCode = 1006;
  let iconCode = 119;

  if (code <= 1) {
    text = code === 0 ? 'Clear sky' : 'Mainly clear';
    apiCode = 1000;
    iconCode = 113;
  } else if (code === 2) {
    text = 'Partly cloudy';
    apiCode = 1003;
    iconCode = 116;
  } else if (code === 3) {
    text = 'Overcast';
    apiCode = 1009;
    iconCode = 122;
  } else if ([45, 48].includes(code)) {
    text = 'Fog';
    apiCode = 1030;
    iconCode = 248;
  } else if ([51, 53, 55, 56, 57].includes(code)) {
    text = 'Drizzle';
    apiCode = 1153;
    iconCode = 296;
  } else if ([61, 63, 65, 66, 67].includes(code)) {
    text = 'Rain';
    apiCode = 1183;
    iconCode = 308;
  } else if ([80, 81, 82].includes(code)) {
    text = 'Rain showers';
    apiCode = 1240;
    iconCode = 353;
  } else if ([71, 73, 75, 77, 85, 86].includes(code)) {
    text = 'Snow';
    apiCode = 1210;
    iconCode = 338;
  } else if ([96, 99].includes(code)) {
    text = 'Thunderstorm with hail';
    apiCode = code === 99 ? 1276 : 1273;
    iconCode = 389;
  } else if ([95, 97].includes(code)) {
    text = 'Thunderstorm';
    apiCode = 1273;
    iconCode = 389;
  }

  return {
    text,
    code: apiCode,
    icon: `//cdn.weatherapi.com/weather/64x64/${iconDay}/${iconCode}.png`,
  };
}

function nearestBrightSkySource(payload, sourceId) {
  const sources = Array.isArray(payload?.sources) ? payload.sources : [];
  return sources.find(source => Number(source?.id) === Number(sourceId)) || sources[0] || null;
}

function brightSkyFieldSource(payload, current, field) {
  const sourceId = finiteNumber(current.fallback_source_ids?.[field]) ?? finiteNumber(current.source_id);
  const sources = Array.isArray(payload.sources) ? payload.sources : [];
  const station = sourceId === null ? null
    : sources.find(source => finiteNumber(source?.id) === sourceId);
  return {
    source: 'dwd-bright-sky', time: current.timestamp, timeBasis: 'compiled-record', sourceId,
    stationName: firstText(station?.station_name),
    stationDistanceMeters: finiteNumber(station?.distance),
    stationLatitude: finiteNumber(station?.lat), stationLongitude: finiteNumber(station?.lon),
    dwdStationId: firstText(station?.dwd_station_id) || null,
    wmoStationId: firstText(station?.wmo_station_id) || null,
    observationType: firstText(station?.observation_type) || null,
  };
}

function currentTimestamp(value, nowMs) {
  const timestamp = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) &&
    timestamp >= nowMs - CURRENT_MAX_AGE_MS &&
    timestamp <= nowMs + CURRENT_FUTURE_TOLERANCE_MS
    ? timestamp : null;
}

export function normalizeBrightSkyCurrent(payload, coordinates, timeZone, nowMs = Date.now()) {
  const current = payload?.weather;
  const temperature = finiteNumber(current?.temperature);
  const observedAt = currentTimestamp(current?.timestamp, nowMs);
  if (!current || temperature === null || observedAt === null) {
    return null;
  }

  const humidity = finiteNumber(current.relative_humidity);
  const cloudCover = finiteNumber(current.cloud_cover);
  const windSpeedKph =
    finiteNumber(current.wind_speed_10) ??
    finiteNumber(current.wind_speed_30) ??
    finiteNumber(current.wind_speed_60);
  const windDirection =
    windBearing(current.wind_direction_10) ??
    windBearing(current.wind_direction_30) ??
    windBearing(current.wind_direction_60);
  const gustKph =
    finiteNumber(current.wind_gust_speed_10) ??
    finiteNumber(current.wind_gust_speed_30) ??
    finiteNumber(current.wind_gust_speed_60);
  const pressureMsl = finiteNumber(current.pressure_msl);
  const weatherCode = weatherCodeFromBrightSky(
    current.condition === 'hail' ? 'hail' : current.icon, cloudCover);
  const station = nearestBrightSkySource(payload, current.source_id);
  // Bright Sky reports backward-looking totals over distinct 10/30/60 minute
  // windows. Keep that amount while exposing a comparable hourly mean rate.
  const precipitation = [10, 30, 60].map(minutes =>
    precipitationReading(current[`precipitation_${minutes}`], minutes * 60))
    .find(reading => reading.precipitation !== null) || precipitationReading(null, null);

  return {
    source: 'dwd-bright-sky',
    providerLabel: 'DWD via Bright Sky',
    attributionUrl: 'https://brightsky.dev/',
    time: current.timestamp,
    observedAt,
    fetchedAt: nowMs,
    timezone: timeZone,
    latitude: coordinates.latitude,
    longitude: coordinates.longitude,
    weatherCode,
    precipitationKind: [current.condition, current.icon].some(value => /sleet/i.test(String(value || ''))) ? 'mixed' : null,
    cloudCover,
    fieldSources: {
      temperature: brightSkyFieldSource(payload, current, 'temperature'),
      ...(humidity === null ? {} : { humidity: brightSkyFieldSource(payload, current, 'relative_humidity') }),
      ...(pressureMsl === null ? {} : { pressureMsl: brightSkyFieldSource(payload, current, 'pressure_msl') }),
      ...(cloudCover === null ? {} : { cloudCover: brightSkyFieldSource(payload, current, 'cloud_cover') }),
    },
    ...precipitation,
    humidity,
    temperature,
    apparentTemperature: calculateApparentTemperature(temperature, humidity, windSpeedKph),
    isDay: isDayFromToken(current.icon, observedAt, coordinates),
    pressureMsl,
    surfacePressure: null,
    pressureMmHg: pressureMsl === null ? null : Math.round(pressureMsl * 0.750061683),
    windSpeedKph,
    windDirection,
    gustKph,
    visibilityMeters: finiteNumber(current.visibility),
    stationName: firstText(station?.station_name),
    stationDistanceMeters: finiteNumber(station?.distance),
  };
}

function getMetTimeseries(payload) {
  return Array.isArray(payload?.properties?.timeseries) ? payload.properties.timeseries : [];
}

function getMetSymbol(entry) {
  return firstText(
    entry?.data?.next_1_hours?.summary?.symbol_code,
    entry?.data?.next_6_hours?.summary?.symbol_code,
    entry?.data?.next_12_hours?.summary?.symbol_code
  );
}

function metCloudLayers(details, time, updatedAt, fetchedAt) {
  const percent = value => {
    const number = finiteNumber(value);
    return number !== null && number >= 0 && number <= 100 ? number : null;
  };
  const low = percent(details.cloud_area_fraction_low), mid = percent(details.cloud_area_fraction_medium);
  const high = percent(details.cloud_area_fraction_high);
  if (low === null && mid === null && high === null) return null;
  const updated = typeof updatedAt === 'string' ? Date.parse(updatedAt) : NaN;
  return {
    low, mid, high, total: percent(details.cloud_area_fraction), source: 'met-norway-locationforecast',
    validTime: time, modelUpdatedAt: Number.isFinite(updated) ? new Date(updated).toISOString() : null, fetchedAt,
  };
}

function aggregateMetCloudLayers(hours) {
  const samples = hours.map(hour => hour.cloudLayers).filter(Boolean);
  if (!samples.length) return null;
  const fields = ['low', 'mid', 'high', 'total'];
  const cover = {}, samplesByLayer = {};
  for (const field of fields) {
    const values = samples.map(sample => sample[field]).filter(Number.isFinite);
    samplesByLayer[field] = values.length;
    cover[field] = values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
  }
  const first = samples[0], last = samples.at(-1);
  return {
    ...cover, source: first.source, aggregation: 'available-instants-mean',
    validFrom: first.validTime, validThrough: last.validTime,
    modelUpdatedAt: first.modelUpdatedAt, fetchedAt: first.fetchedAt,
    sampleCount: samples.length, samplesByLayer,
  };
}

function aggregateForecastCloudWind(hours) {
  let east = 0, north = 0, sampleCount = 0;
  for (const hour of hours) {
    const speed = finiteNumber(hour.wind_kph);
    const bearing = windBearing(hour.wind_degree);
    if (speed === null || speed < 0 || (speed > 0 && bearing === null)) continue;
    sampleCount++;
    if (!speed) continue;
    const radians = bearing * Math.PI / 180;
    east += speed * Math.sin(radians);
    north += speed * Math.cos(radians);
  }
  if (!sampleCount) return null;
  const speedKph = Math.hypot(east, north) / sampleCount;
  // Use the magnitude and bearing of the same resultant. Opposing winds
  // may cancel even when the daily maximum wind speed is substantial.
  if (speedKph < 1e-8) return { speedKph: 0, directionDegrees: null, sampleCount };
  return { speedKph, directionDegrees: (Math.atan2(east, north) * 180 / Math.PI + 360) % 360, sampleCount };
}

export function normalizeMetCurrent(payload, coordinates, timeZone, nowMs = Date.now()) {
  const entry = getMetTimeseries(payload).reduce((nearest, candidate) => {
    const timestamp = currentTimestamp(candidate?.time, nowMs);
    if (timestamp === null || finiteNumber(candidate?.data?.instant?.details?.air_temperature) === null) {
      return nearest;
    }
    return !nearest || Math.abs(timestamp - nowMs) < Math.abs(Date.parse(nearest.time) - nowMs)
      ? candidate : nearest;
  }, null);
  const details = entry?.data?.instant?.details || {};
  const temperature = finiteNumber(details.air_temperature);
  if (!entry || temperature === null) {
    return null;
  }

  const humidity = finiteNumber(details.relative_humidity);
  const cloudCover = finiteNumber(details.cloud_area_fraction);
  const windSpeedMs = finiteNumber(details.wind_speed);
  const windSpeedKph = windSpeedMs === null ? null : windSpeedMs * 3.6;
  const pressureMsl = finiteNumber(details.air_pressure_at_sea_level);
  const symbol = getMetSymbol(entry);

  return {
    source: 'met-norway-locationforecast',
    providerLabel: 'MET Norway',
    attributionUrl: 'https://api.met.no/weatherapi/locationforecast/2.0/documentation',
    time: entry.time,
    validAt: Date.parse(entry.time),
    forecastUpdatedAt: firstText(payload?.properties?.meta?.updated_at) || null,
    fetchedAt: nowMs,
    timezone: timeZone,
    latitude: coordinates.latitude,
    longitude: coordinates.longitude,
    weatherCode: weatherCodeFromMetSymbol(symbol, cloudCover),
    precipitationKind: /sleet/i.test(symbol) ? 'mixed' : null,
    cloudCover,
    cloudLayers: metCloudLayers(details, entry.time, payload?.properties?.meta?.updated_at, nowMs),
    // MET's amount belongs to the following hour, rather than an observation
    // accumulated over the preceding DWD reporting window.
    ...precipitationReading(entry?.data?.next_1_hours?.details?.precipitation_amount, 3600),
    humidity,
    temperature,
    apparentTemperature: finiteNumber(details.apparent_air_temperature) ??
      calculateApparentTemperature(temperature, humidity, windSpeedKph),
    isDay: isDayFromToken(symbol, Date.parse(entry.time), coordinates),
    pressureMsl,
    surfacePressure: null,
    pressureMmHg: pressureMsl === null ? null : Math.round(pressureMsl * 0.750061683),
    windSpeedKph,
    windDirection: windBearing(details.wind_from_direction),
    gustKph:
      finiteNumber(details.wind_speed_of_gust) === null
        ? null
        : finiteNumber(details.wind_speed_of_gust) * 3.6,
    visibilityMeters: null,
    stationName: '',
    stationDistanceMeters: null,
  };
}

function weatherDateFormatter(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

function formatDateParts(timestamp, timeZone, formatter = weatherDateFormatter(timeZone)) {
  const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(part => [part.type, part.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    dateTime: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`,
  };
}

function addCalendarDays(date, offset) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}

function forecastTargetDates(timeZone) {
  const today = formatDateParts(Date.now(), timeZone).date;
  return Array.from({ length: FORECAST_WINDOW_DAYS }, (_, offset) => addCalendarDays(today, offset));
}

function hasCompleteForecast(days, timeZone) {
  return Array.isArray(days) && forecastTargetDates(timeZone).every(date => days.some(day =>
    day?.date === date && finiteNumber(day?.day?.mintemp_c) !== null && finiteNumber(day?.day?.maxtemp_c) !== null
  ));
}

function conditionSeverity(weatherCode) {
  if ([95, 96, 97, 99].includes(weatherCode)) return 9;
  if ([71, 73, 75, 77, 85, 86].includes(weatherCode)) return 8;
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(weatherCode)) return 7;
  if ([51, 53, 55, 56, 57].includes(weatherCode)) return 6;
  if ([45, 48].includes(weatherCode)) return 5;
  if (weatherCode === 3) return 4;
  if (weatherCode === 2) return 3;
  if (weatherCode === 1) return 2;
  return 1;
}

function conditionIntensity(weatherCode) {
  // WMO numbers distinguish precipitation types; their numeric order is not
  // an intensity scale (a slight shower must not outrank continuous heavy rain).
  if ([82, 99].includes(weatherCode)) return 4;
  if ([55, 57, 65, 67, 75, 86, 96].includes(weatherCode)) return 3;
  if ([53, 63, 73, 81, 97].includes(weatherCode)) return 2;
  if ([51, 56, 61, 66, 71, 77, 80, 85, 95].includes(weatherCode)) return 1;
  return 0;
}

function forecastMeasurements({ humidities, pressures, visibilities, gustSpeeds }) {
  const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const humidity = average(humidities);
  const pressure = average(pressures);
  const visibility = average(visibilities);
  const gustKph = gustSpeeds.length ? Math.max(...gustSpeeds) : null;
  return {
    avghumidity: humidity === null ? null : Math.round(humidity),
    pressure_mb: pressure === null ? null : round(pressure),
    pressure_in: pressure === null ? null : hpaToInches(pressure),
    avgvis_km: visibility === null ? null : round(visibility),
    avgvis_miles: visibility === null ? null : kilometresToMiles(visibility),
    gust_kph: gustKph === null ? null : round(gustKph),
    gust_mph: gustKph === null ? null : kilometresToMiles(gustKph),
  };
}

function periodForecast(samples, period) {
  if (!samples || samples.temperature === null || samples.code === null) return null;
  const isDay = period === 'day';
  const avgcloud = samples.cloudCount ? round(samples.cloudTotal / samples.cloudCount) : null;
  // A single overcast hour should not darken a clearing day. Use the tile's
  // mean only for mixed sky codes with complete cover data. Hazards still win.
  const weatherCode = samples.code <= 3 && samples.mixedConditions && samples.cloudCount === samples.conditionCount
    ? weatherCodeFromCloudCover(avgcloud, samples.code) : samples.code;
  return {
    temp_c: round(samples.temperature),
    temp_f: celsiusToFahrenheit(samples.temperature),
    feelslike_c: samples.apparentTemperature === null ? null : round(samples.apparentTemperature),
    feelslike_f: samples.apparentTemperature === null ? null : celsiusToFahrenheit(samples.apparentTemperature),
    ...forecastMeasurements(samples),
    weatherCode,
    condition: weatherApiCondition(weatherCode, Number(isDay)),
    ...(avgcloud === null ? {} : { avgcloud }),
    ...(samples.maxWindKph === null ? {} : {
      maxwind_kph: round(samples.maxWindKph),
      maxwind_mph: kilometresToMiles(samples.maxWindKph),
    }),
  };
}

function hourlyForecast({ entry, timestamp, time, temperature, apparentTemperature, humidity, windSpeed,
  gustSpeed, pressure, visibility, cloudCover, cloudLayers, isDay, code, token }) {
  const windKph = windSpeed !== null && windSpeed >= 0 ? windSpeed * 3.6 : null;
  const gustKph = gustSpeed !== null && gustSpeed >= 0 ? gustSpeed * 3.6 : null;
  const visibilityKm = visibility !== null && visibility >= 0 ? visibility / 1000 : null;
  const validPressure = pressure !== null && pressure > 0 ? pressure : null;
  const validHumidity = humidity !== null && humidity >= 0 && humidity <= 100 ? humidity : null;
  const feelsLike = apparentTemperature ?? calculateApparentTemperature(temperature, validHumidity, windKph);
  const { precipitation, precipitationIntervalSeconds, precipitationRateMmPerHour } =
    precipitationReading(entry?.data?.next_1_hours?.details?.precipitation_amount, 3600);

  return {
    time_epoch: Math.floor(timestamp / 1000),
    time,
    appearanceTimeMs: timestamp,
    temp_c: round(temperature),
    temp_f: celsiusToFahrenheit(temperature),
    feelslike_c: feelsLike === null ? null : round(feelsLike),
    feelslike_f: feelsLike === null ? null : celsiusToFahrenheit(feelsLike),
    is_day: Number(isDay),
    weatherCode: code,
    condition: code === null ? null : weatherApiCondition(code, Number(isDay)),
    humidity: validHumidity === null ? null : Math.round(validHumidity),
    wind_kph: windKph === null ? null : round(windKph),
    wind_mph: windKph === null ? null : kilometresToMiles(windKph),
    wind_degree: windBearing(entry?.data?.instant?.details?.wind_from_direction),
    gust_kph: gustKph === null ? null : round(gustKph),
    gust_mph: gustKph === null ? null : kilometresToMiles(gustKph),
    pressure_mb: validPressure === null ? null : round(validPressure),
    pressure_in: validPressure === null ? null : hpaToInches(validPressure),
    vis_km: visibilityKm === null ? null : round(visibilityKm),
    vis_miles: visibilityKm === null ? null : kilometresToMiles(visibilityKm),
    cloud: cloudCover,
    ...(cloudLayers ? { cloudLayers } : {}),
    precip_mm: precipitation,
    precip_in: precipitation === null ? null : millimetresToInches(precipitation),
    precipitationIntervalSeconds,
    precipitationRateMmPerHour,
    precipitationKind: /sleet/i.test(token) ? 'mixed' : null,
  };
}

function buildForecastDays(timeseries, timeZone, currentMeta, conditionCode, conditionToken, hourlyToken = conditionToken, metModel = null) {
  const groups = new Map();
  const oldestAllowed = Date.now() - 60 * 60 * 1000;
  const targetDates = forecastTargetDates(timeZone);
  const formatter = weatherDateFormatter(timeZone);
  const coordinates = parseWeatherCoordinates(currentMeta?.latitude, currentMeta?.longitude);

  for (const entry of timeseries) {
    const timestamp = Date.parse(entry?.time || '');
    if (!Number.isFinite(timestamp) || timestamp < oldestAllowed) {
      continue;
    }
    const { date, dateTime: time } = formatDateParts(timestamp, timeZone, formatter);
    if (!targetDates.includes(date)) continue;
    if (!groups.has(date)) {
      groups.set(date, []);
    }
    groups.get(date).push({ entry, timestamp, time });
  }

  const forecastDays = [];
  for (const date of targetDates) {
    const entries = groups.get(date);
    if (!entries) continue;

    const temperatures = [];
    const humidities = [];
    const cloudCovers = [];
    const visibilities = [];
    const pressures = [];
    const gustSpeeds = [];
    const windSpeeds = [];
    const precipitation = [];
    const hours = new Map();
    const periodSamples = {};
    let representativeCode = 0;
    let representativeSeverity = 0;

    for (const { entry, timestamp, time } of entries) {
      const details = entry?.data?.instant?.details || {};
      const temperature = finiteNumber(details.air_temperature);
      const apparentTemperature = finiteNumber(details.apparent_air_temperature);
      const humidity = finiteNumber(details.relative_humidity);
      const windSpeed = finiteNumber(details.wind_speed);
      const gustSpeed = finiteNumber(details.wind_speed_of_gust);
      const pressure = finiteNumber(details.air_pressure_at_sea_level);
      const visibility = finiteNumber(details.visibility);
      const cloudCover = finiteNumber(details.cloud_area_fraction);
      const rain = finiteNumber(entry?.data?.next_1_hours?.details?.precipitation_amount);
      const token = conditionToken(entry);
      const code = conditionCode(token, cloudCover);
      const severity = conditionSeverity(code);

      if (temperature !== null) temperatures.push(temperature);
      if (humidity !== null && humidity >= 0 && humidity <= 100) humidities.push(humidity);
      if (cloudCover !== null) cloudCovers.push(cloudCover);
      if (windSpeed !== null && windSpeed >= 0) windSpeeds.push(windSpeed * 3.6);
      if (gustSpeed !== null && gustSpeed >= 0) gustSpeeds.push(gustSpeed * 3.6);
      if (pressure !== null && pressure > 0) pressures.push(pressure);
      if (visibility !== null && visibility >= 0) visibilities.push(visibility / 1000);
      if (rain !== null) precipitation.push(rain);
      if (severity > representativeSeverity || severity === representativeSeverity &&
          conditionIntensity(code) > conditionIntensity(representativeCode)) {
        representativeSeverity = severity;
        representativeCode = code;
      }

      if (!coordinates) continue;
      const { phase } = solarPhase(timestamp, null, coordinates.latitude, coordinates.longitude);
      if (phase === 'unavailable') continue;
      const isDay = phase === 'day';
      const validCloudCover = cloudCover !== null && cloudCover >= 0 && cloudCover <= 100;
      if (temperature !== null && !hours.has(timestamp)) {
        const hourToken = hourlyToken(entry);
        const hourCloud = validCloudCover ? cloudCover : null;
        // The global MET model can supply six-hour instants. Keep those real
        // points, but never borrow the longer period's symbol or rainfall.
        const cloudLayers = metModel ? metCloudLayers(details, entry.time, metModel.updatedAt, metModel.fetchedAt) : null;
        hours.set(timestamp, hourlyForecast({
          entry, timestamp, time, temperature, apparentTemperature, humidity, windSpeed, gustSpeed,
          pressure, visibility, cloudCover: hourCloud, cloudLayers, isDay,
          code: conditionCode(hourToken, hourCloud, null), token: hourToken,
        }));
      }
      const period = periodSamples[isDay ? 'day' : 'night'] ||= {
        temperature: null, apparentTemperature: null, code: null, maxWindKph: null,
        conditionCount: 0, mixedConditions: false, cloudTotal: 0, cloudCount: 0,
        humidities: [], pressures: [], visibilities: [], gustSpeeds: [],
      };
      if (temperature !== null && (period.temperature === null ||
          (isDay ? temperature > period.temperature : temperature < period.temperature) ||
          temperature === period.temperature && period.apparentTemperature === null)) {
        // The apparent temperature must belong to the same hour as the displayed
        // daytime maximum or nighttime minimum, rather than a different reading.
        period.temperature = temperature;
        period.apparentTemperature = apparentTemperature;
      }
      if (humidity !== null && humidity >= 0 && humidity <= 100) period.humidities.push(humidity);
      if (pressure !== null && pressure > 0) period.pressures.push(pressure);
      if (visibility !== null && visibility >= 0) period.visibilities.push(visibility / 1000);
      if (gustSpeed !== null && gustSpeed >= 0) period.gustSpeeds.push(gustSpeed * 3.6);
      if (validCloudCover) {
        period.cloudTotal += cloudCover;
        period.cloudCount += 1;
      }
      if (windSpeed !== null && windSpeed >= 0) period.maxWindKph = Math.max(period.maxWindKph ?? 0, windSpeed * 3.6);
      if (!token && !validCloudCover) continue;
      period.conditionCount += 1;
      if (period.code !== null && period.code !== code) period.mixedConditions = true;
      if (period.code === null || severity > conditionSeverity(period.code) ||
        severity === conditionSeverity(period.code) && conditionIntensity(code) > conditionIntensity(period.code)) {
        period.code = code;
      }
    }

    if (!temperatures.length) {
      continue;
    }

    const maximum = values => Math.max(...values);
    const minimum = values => Math.min(...values);
    const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    const averageTemperature = average(temperatures);
    const totalPrecipitation = precipitation.reduce((sum, value) => sum + value, 0);
    const maxWindKph = windSpeeds.length ? maximum(windSpeeds) : null;
    const hourly = Array.from(hours.values()).sort((left, right) => left.appearanceTimeMs - right.appearanceTimeMs);
    const periods = {};
    for (const period of ['day', 'night']) {
      const forecast = periodForecast(periodSamples[period], period);
      if (forecast) {
        forecast.wind_degree = resolveForecastWindBearing(null, hourly, period);
        const periodHours = hourly.filter(hour => Boolean(hour.is_day) === (period === 'day'));
        const cloudLayers = aggregateMetCloudLayers(periodHours);
        if (cloudLayers) forecast.cloudLayers = cloudLayers;
        const cloudSurfaceWind = aggregateForecastCloudWind(periodHours);
        if (cloudSurfaceWind) forecast.cloudSurfaceWind = cloudSurfaceWind;
        periods[period] = forecast;
      }
    }
    const cloudLayers = aggregateMetCloudLayers(hourly);
    const cloudSurfaceWind = aggregateForecastCloudWind(hourly);

    forecastDays.push({
      date,
      date_epoch: Math.floor(Date.parse(`${date}T12:00:00Z`) / 1000),
      day: {
        maxtemp_c: round(maximum(temperatures)),
        maxtemp_f: celsiusToFahrenheit(maximum(temperatures)),
        mintemp_c: round(minimum(temperatures)),
        mintemp_f: celsiusToFahrenheit(minimum(temperatures)),
        avgtemp_c: round(averageTemperature),
        avgtemp_f: celsiusToFahrenheit(averageTemperature),
        maxwind_mph: maxWindKph === null ? null : kilometresToMiles(maxWindKph),
        maxwind_kph: maxWindKph === null ? null : round(maxWindKph),
        wind_degree: resolveForecastWindBearing(null, hourly),
        totalprecip_mm: round(totalPrecipitation),
        totalprecip_in: millimetresToInches(totalPrecipitation),
        totalsnow_cm: 0,
        ...forecastMeasurements({ humidities, pressures, visibilities, gustSpeeds }),
        avgcloud: cloudCovers.length ? round(average(cloudCovers)) : null,
        ...(cloudLayers ? { cloudLayers } : {}),
        ...(cloudSurfaceWind ? { cloudSurfaceWind } : {}),
        daily_will_it_rain: totalPrecipitation > 0 ? 1 : 0,
        daily_chance_of_rain: totalPrecipitation > 0 ? 100 : 0,
        daily_will_it_snow: [71, 73, 75, 77, 85, 86].includes(representativeCode) ? 1 : 0,
        daily_chance_of_snow: [71, 73, 75, 77, 85, 86].includes(representativeCode) ? 100 : 0,
        weatherCode: representativeCode,
        condition: weatherApiCondition(representativeCode, 1),
        uv: 0,
        ...(Object.keys(periods).length ? { periods } : {}),
      },
      hour: hourly,
    });
  }

  return forecastDays;
}

function buildMetForecastDays(payload, timeZone, currentMeta, nowMs) {
  return buildForecastDays(getMetTimeseries(payload), timeZone, currentMeta,
    weatherCodeFromMetSymbol, getMetSymbol, entry => firstText(entry?.data?.next_1_hours?.summary?.symbol_code),
    { updatedAt: payload?.properties?.meta?.updated_at, fetchedAt: nowMs });
}

function buildBrightSkyForecastDays(payload, timeZone, currentMeta) {
  const hours = Array.isArray(payload?.weather) ? payload.weather : [];
  const timeseries = hours.filter(hour => hour && typeof hour === 'object').map(hour => ({
    time: hour.timestamp,
    icon: hour.condition === 'hail' ? 'hail' : hour.icon,
    data: {
      instant: { details: {
        air_temperature: hour.temperature,
        relative_humidity: hour.relative_humidity,
        air_pressure_at_sea_level: hour.pressure_msl,
        visibility: hour.visibility,
        cloud_area_fraction: hour.cloud_cover,
        // Bright Sky units=dwd reports km/h; the shared MET adapter uses m/s.
        wind_speed: finiteNumber(hour.wind_speed) === null ? null : Number(hour.wind_speed) / 3.6,
        wind_speed_of_gust: finiteNumber(hour.wind_gust_speed) === null ? null : Number(hour.wind_gust_speed) / 3.6,
        wind_from_direction: hour.wind_direction,
      } },
      next_1_hours: { details: { precipitation_amount: hour.precipitation } },
    },
  }));
  return buildForecastDays(timeseries, timeZone, currentMeta,
    weatherCodeFromBrightSky, entry => entry.icon);
}

// MET switches to multi-hour blocks farther out. Fill only missing hour
// reports, retaining the original daily summaries and precise MET samples.
function supplementForecastHours(forecast, backup, coarseTimes) {
  if (!backup?.length) return forecast;
  const byDate = new Map(backup.map(day => [day.date, day.hour]));
  let changed = false;
  const days = forecast.days.map(day => {
    const extra = byDate.get(day.date);
    if (!extra?.length || !day.hour.some(hour => coarseTimes.has(hour.appearanceTimeMs))) return day;
    const points = new Map(day.hour.map(hour => [hour.appearanceTimeMs, hour]));
    let added = false;
    for (const hour of extra) {
      const ms = hour.appearanceTimeMs;
      if (!hour.condition || (points.has(ms) && !coarseTimes.has(ms))) continue;
      points.set(ms, { ...hour, source: 'brightsky' });
      added = true;
    }
    if (!added) return day;
    changed = true;
    return { ...day, hour: [...points.values()].sort((a, b) => a.appearanceTimeMs - b.appearanceTimeMs) };
  });
  return changed ? { ...forecast, days, providerLabel: 'MET Norway + DWD via Bright Sky' } : forecast;
}

function currentMetaToWeatherApi(meta) {
  const temperature = finiteNumber(meta.temperature) ?? 0;
  const apparentTemperature = finiteNumber(meta.apparentTemperature);
  const windSpeedKph = finiteNumber(meta.windSpeedKph);
  const direction = windBearing(meta.windDirection);
  const gustKph = finiteNumber(meta.gustKph);
  const visibilityMeters = finiteNumber(meta.visibilityMeters);
  const visibilityKm = visibilityMeters === null ? null : visibilityMeters / 1000;
  const pressureMsl = finiteNumber(meta.pressureMsl);
  const humidity = finiteNumber(meta.humidity);
  const precipitation = finiteNumber(meta.precipitation) ?? 0;
  const observedAt = Date.parse(meta.time || '') || Date.now();

  return {
    last_updated_epoch: Math.floor(observedAt / 1000),
    last_updated: formatDateParts(observedAt, meta.timezone).dateTime,
    temp_c: round(temperature),
    temp_f: celsiusToFahrenheit(temperature),
    is_day: Number(meta.isDay) === 0 ? 0 : 1,
    condition: {
      ...weatherApiCondition(meta.weatherCode, meta.isDay),
      ...(meta.skyProfile ? { skyProfile: meta.skyProfile } : {}),
    },
    wind_mph: windSpeedKph === null ? null : kilometresToMiles(windSpeedKph),
    wind_kph: windSpeedKph === null ? null : round(windSpeedKph),
    wind_degree: direction,
    wind_dir: windDirectionLabel(direction),
    pressure_mb: pressureMsl === null ? null : round(pressureMsl),
    pressure_in: pressureMsl === null ? null : hpaToInches(pressureMsl),
    precip_mm: round(precipitation),
    precip_in: millimetresToInches(precipitation),
    humidity: humidity === null ? null : Math.round(humidity),
    cloud: finiteNumber(meta.cloudCover) === null ? null : Math.round(meta.cloudCover),
    feelslike_c: apparentTemperature === null ? null : round(apparentTemperature),
    feelslike_f: apparentTemperature === null ? null : celsiusToFahrenheit(apparentTemperature),
    vis_km: visibilityKm === null ? null : round(visibilityKm),
    vis_miles: visibilityKm === null ? null : kilometresToMiles(visibilityKm),
    uv: 0,
    gust_mph: gustKph === null ? null : kilometresToMiles(gustKph),
    gust_kph: gustKph === null ? null : round(gustKph),
  };
}

function buildWeatherPayload(location, currentMeta, forecast, timeZone) {
  const now = Date.now();
  const local = formatDateParts(now, timeZone);
  const forecastDays = forecast.days;
  const forecastStatus = hasCompleteForecast(forecastDays, timeZone) ? 'complete'
    : forecastDays.length ? 'partial' : 'unavailable';

  return {
    location: {
      name: location.name || `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`,
      region: location.region || '',
      country: location.country || '',
      country_code: location.countryCode || '',
      lat: location.latitude,
      lon: location.longitude,
      tz_id: timeZone,
      localtime_epoch: Math.floor(now / 1000),
      localtime: local.dateTime,
    },
    current: currentMetaToWeatherApi(currentMeta),
    forecast: { forecastday: forecastDays },
    forecastStatus,
    weatherMeta: {
      ...currentMeta,
      forecastProviderLabel: forecast.providerLabel,
      forecastAttributionUrl: forecast.attributionUrl,
      forecastUpdatedAt: forecast.updatedAt,
      forecastStatus,
    },
    provider: {
      current: currentMeta.providerLabel,
      forecast: forecast.providerLabel,
      attributionUrl: currentMeta.attributionUrl,
    },
    cached: false,
  };
}

async function fetchBrightSkyCurrent(coordinates, timeZone) {
  const url = new URL(BRIGHT_SKY_CURRENT_ENDPOINT);
  url.searchParams.set('lat', coordinates.latitude.toFixed(5));
  url.searchParams.set('lon', coordinates.longitude.toFixed(5));
  url.searchParams.set('tz', timeZone);
  url.searchParams.set('units', 'dwd');
  url.searchParams.set('max_dist', '50000');
  return fetchJson(url, {}, false, 3800);
}

// Supplement the compiled record in parallel with the model request. The
// station and satellite measure different boundaries, often at different times.
async function enrichObservation(meta, location, now, reports, wmsKey) {
  const field = meta.fieldSources.cloudCover;
  const cloudy = meta.weatherCode >= 1 && meta.weatherCode <= 3 && meta.cloudCover > 0;
  const [station, satellite, radar] = await Promise.all([
    cloudy ? loadStationClouds(field, now, reports) : null,
    cloudy && field?.wmoStationId && location.latitude >= 47 && location.latitude <= 55.8 &&
      location.longitude >= 5 && location.longitude <= 16
      ? loadCloudSatellite(location, meta.isDay, now, PROVIDER_USER_AGENT, reports, wmsKey).catch(() => null) : null,
    loadRadarObservation(location, now),
  ]);
  if (radar) meta.radarObservation = radar;
  if (satellite) meta.satelliteClouds = satellite;
  if (station && Math.abs(station.totalPct - meta.cloudCover) <= 1) meta.cloudObservation = station;
  applySkyProfile(meta);
}

function applySkyProfile(meta) {
  const { satelliteClouds: satellite, cloudObservation: station } = meta;
  const cloudy = meta.weatherCode >= 1 && meta.weatherCode <= 3 && meta.cloudCover > 0;
  // Keep the station's sky fraction. One satellite pixel can disagree with the
  // station or describe a different layer, so never infer a percentage from it.
  const top = satellite?.top;
  const type = satellite?.type;
  const coincident = sample => sample && Math.abs(Date.parse(sample.time) - meta.observedAt) <= 20 * 60_000;
  const pixel = coincident(satellite?.pixel) ? satellite.pixel : null;
  const mask = coincident(satellite?.mask) ? satellite.mask : null;
  const localTop = pixel?.topMeters;
  // A local gap can lighten a high deck, but never cancels rain or sets the
  // station's sky fraction to zero. Prefer the newer overhead mask.
  const overhead = mask && (!pixel || Date.parse(mask.time) >= Date.parse(pixel.time)) ? mask : pixel;
  const lowTop = (coincident(top) && top.topKm < 5) || (Number.isFinite(localTop) && localTop < 5000);
  const tau = overhead?.cloudy === false ? null : pixel?.opticalThickness;
  if (lowTop || !cloudy) return;
  // A thin column with a high satellite top can fill in for missing SYNOP.
  // Never infer that lower layers are absent solely from a high cloud top.
  const thinColumn = localTop >= 6000 && tau > 0 && tau <= 1;
  if (station ? station.baseMeters >= 6000 : thinColumn) {
    // A clear local pixel is not a measured cloud. Keep the station's
    // high cloud signature, without assigning optical depth to it.
    const thin = tau > 0 ? tau <= 1 : overhead?.cloudy === false || (coincident(type) && type.thinIceSignal);
    meta.skyProfile = thin ? 'thin-high' : 'high';
    if (tau > 0) meta.skyOpticalThickness = tau;
  }
}

async function currentObservation(location, timeZone, reports, wmsKey) {
  const payload = await fetchBrightSkyCurrent(location, timeZone);
  const now = Date.now();
  const meta = normalizeBrightSkyCurrent(payload, location, timeZone, now);
  if (meta && Number.isInteger(payload.weather.source_id)) {
    await enrichObservation(meta, location, now, reports, wmsKey);
  }
  return meta;
}

async function fetchBrightSkyForecast(coordinates, timeZone) {
  const url = new URL(BRIGHT_SKY_FORECAST_ENDPOINT);
  const today = forecastTargetDates(timeZone)[0];
  url.searchParams.set('lat', coordinates.latitude.toFixed(5));
  url.searchParams.set('lon', coordinates.longitude.toFixed(5));
  url.searchParams.set('date', today);
  url.searchParams.set('last_date', addCalendarDays(today, FORECAST_WINDOW_DAYS));
  url.searchParams.set('tz', timeZone);
  url.searchParams.set('units', 'dwd');
  url.searchParams.set('max_dist', '50000');
  return fetchJson(url, {}, false, BRIGHT_SKY_FORECAST_TIMEOUT_MS);
}

async function fetchMetForecast(context, cache, coordinates, timeZone) {
  const cacheKey = new Request(
    `https://met-forecast-cache.hundesalon-nika.internal/v3/${coordinates.latitude.toFixed(4)}/${coordinates.longitude.toFixed(4)}`
  );
  const cached = await readCachedPayload(cache, cacheKey);
  if (cached?.expiresAt > Date.now()) {
    if (cached.unavailable === true) return null;
    if (hasCompleteForecast(buildMetForecastDays(cached.payload, timeZone, null), timeZone)) return cached.payload;
  }

  const url = new URL(MET_LOCATIONFORECAST_ENDPOINT);
  url.searchParams.set('lat', coordinates.latitude.toFixed(4));
  url.searchParams.set('lon', coordinates.longitude.toFixed(4));
  let result;
  try {
    result = await fetchJson(url, {}, true, MET_FORECAST_TIMEOUT_MS);
  } catch (error) {
    const expiresAt = Math.max(Date.now() + PROVIDER_FAILURE_COOLDOWN_SECONDS * 1000, finiteNumber(error?.retryAt) ?? 0);
    storeCachedPayload(context, cache, cacheKey, { unavailable: true, expiresAt }, Math.ceil((expiresAt - Date.now()) / 1000));
    return null;
  }
  // Reuse MET forecasts until their advertised expiry instead of polling every five minutes.
  const complete = hasCompleteForecast(buildMetForecastDays(result.payload, timeZone, null), timeZone);
  const expiresAt = Number.isFinite(result.expiresAt)
    ? result.expiresAt : Date.now() + (complete ? WEATHER_CACHE_TTL_SECONDS : PROVIDER_FAILURE_COOLDOWN_SECONDS) * 1000;
  const ttl = Math.ceil((expiresAt - Date.now()) / 1000);
  if (ttl > 0) {
    storeCachedPayload(context, cache, cacheKey, complete ? { payload: result.payload, expiresAt } : { unavailable: true, expiresAt }, ttl);
  }
  return result.payload;
}

// Check the source timestamp on every response, including cache hits. A successful
// download or a model refresh never renews an observation.
const TARGET_MS = 15 * 60_000;
const CURRENT_WINDOW_MS = 30 * 60_000;

function ageOf(meta, now) {
  const time = Date.parse(meta?.time);
  return Number.isFinite(time) ? Math.max(0, now - time) : Infinity;
}

function sourceStatus(meta, now) {
  const age = ageOf(meta, now);
  return age <= TARGET_MS ? 'recent' : age <= CURRENT_WINDOW_MS ? 'current' : 'delayed';
}

function currentReading(station, model, now) {
  if (!station) return model;
  if (!model || ageOf(station, now) <= CURRENT_WINDOW_MS) return station;
  return ageOf(model, now) <= CURRENT_WINDOW_MS && model.validAt <= now ? model : station;
}

function apiResponse(payload, { status = 200, cacheStatus = 'MISS', method = 'GET' } = {}) {
  const now = Date.now();
  const statusOfReading = sourceStatus(payload.weatherMeta, now);
  const meta = { ...payload.weatherMeta, freshness: statusOfReading };
  const body = { ...payload, weatherMeta: meta };
  let maxAge = CLIENT_CACHE_TTL_SECONDS;
  // The cache age of the forecast does not tell us when any individual
  // satellite image was taken. Keep independent products and their own clocks.
  if (meta.satelliteClouds) {
    const fresh = {};
    let expired = false;
    for (const [layer, sample] of Object.entries(meta.satelliteClouds)) {
      if (!sample) continue;
      const age = now - Date.parse(sample.time);
      if (!(age >= 0 && age <= CLOUD_FRAME_MAX_AGE_MS)) {
        expired = true;
        continue;
      }
      fresh[layer] = sample;
      maxAge = Math.min(maxAge, Math.floor((CLOUD_FRAME_MAX_AGE_MS - age) / 1000));
    }
    if (expired) {
      if (Object.keys(fresh).length) meta.satelliteClouds = fresh;
      else delete meta.satelliteClouds;
      delete meta.skyProfile;
      delete meta.skyOpticalThickness;
      applySkyProfile(meta);
      if (body.current?.condition) {
        const condition = { ...body.current.condition };
        if (meta.skyProfile) condition.skyProfile = meta.skyProfile;
        else delete condition.skyProfile;
        body.current = { ...body.current, condition };
      }
    }
  }
  return new Response(method === 'HEAD' ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': payload.forecastStatus === 'complete' && statusOfReading !== 'delayed' && cacheStatus !== 'RESERVE'
        ? 'private, max-age=' + maxAge + ', must-revalidate' : 'no-store',
      'X-Weather-Freshness': statusOfReading,
      'X-Content-Type-Options': 'nosniff',
      'X-Weather-Cache': cacheStatus,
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

function storeCachedPayload(context, cache, cacheKey, payload, ttl = WEATHER_CACHE_TTL_SECONDS) {
  if (!cache) return;
  const cacheResponse = new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `max-age=${ttl}`,
    },
  });
  // Cache availability must not invalidate an otherwise successful provider response.
  const operation = Promise.resolve().then(() => cache.put(cacheKey, cacheResponse)).catch(() => {});
  if (typeof context?.waitUntil === 'function') {
    context.waitUntil(operation);
  }
  return operation;
}

export async function onRequest(context) {
  const { request } = context;
  const corsOrigin = getPublicReadCorsOrigin(request);
  const respond = response => applyCorsResponseHeaders(response, corsOrigin);

  if (!['GET', 'HEAD'].includes(request.method)) {
    return respond(jsonResponse({ error: 'Method not allowed' }, 405));
  }

  const url = new URL(request.url);
  const language = normalizeLanguage(
    url.searchParams.get('lang') || request.headers.get('Accept-Language')
  );
  let timeZone = normalizeTimeZone(url.searchParams.get('timezone'));
  const rateLimitOptions = { route: 'weather-current', limit: 24, windowSec: 60 };
  let rateLimitChecked = false;
  let location = parseWeatherCoordinates(
    url.searchParams.get('latitude'),
    url.searchParams.get('longitude')
  );

  if (!location) {
    const locationQuery = String(url.searchParams.get('location') || '').trim();
    location = parseWeatherLocation(locationQuery);
    if (!location && locationQuery && locationQuery.length <= 160) {
      // Named locations already contact an upstream provider before the weather cache lookup.
      const rateLimitResponse = await enforceRateLimit(request, rateLimitOptions).catch(() => null);
      if (rateLimitResponse) {
        return respond(rateLimitResponse);
      }
      rateLimitChecked = true;
      location = await resolveNamedLocation(locationQuery, language).catch(() => null);
    }
  }

  if (!location) {
    return respond(jsonResponse({ error: 'Valid coordinates or location are required' }, 400));
  }

  const cache = getDefaultCache();
  if (!timeZone) {
    const timeZoneCacheKey = new Request(
      `https://weather-timezone-cache.hundesalon-nika.internal/v1/${location.latitude.toFixed(5)}/${location.longitude.toFixed(5)}`
    );
    const cachedTimeZone = await readCachedPayload(cache, timeZoneCacheKey);
    timeZone = cachedTimeZone?.expiresAt > Date.now() ? normalizeTimeZone(cachedTimeZone.timezone) : null;
    if (!timeZone) {
      // An uncached metadata lookup is an upstream request, just like geocoding.
      if (!rateLimitChecked) {
        const rateLimitResponse = await enforceRateLimit(request, rateLimitOptions).catch(() => null);
        if (rateLimitResponse) return respond(rateLimitResponse);
        rateLimitChecked = true;
      }
      timeZone = await fetchLocationTimeZone(location).catch(() => null);
      if (!timeZone) {
        return respond(jsonResponse({ error: 'Location time zone is temporarily unavailable' }, 503));
      }
      storeCachedPayload(context, cache, timeZoneCacheKey, {
        timezone: timeZone, expiresAt: Date.now() + TIME_ZONE_CACHE_TTL_SECONDS * 1000,
      }, TIME_ZONE_CACHE_TTL_SECONDS);
    }
  }
  const cacheKey = new Request(
    `https://weather-cache.hundesalon-nika.internal/v15/${location.latitude.toFixed(4)}/${location.longitude.toFixed(4)}/${encodeURIComponent(timeZone)}/${language}`
  );
  const cachedPayload = await readCachedPayload(cache, cacheKey);
  const checkedAt = Date.now();
  const cachedMeta = cachedPayload?.weatherMeta;
  const usable = cachedPayload?.forecastStatus === 'complete' &&
    hasCompleteForecast(cachedPayload.forecast?.forecastday, timeZone) &&
    currentTimestamp(cachedMeta?.time, checkedAt) !== null;
  const checkedAge = checkedAt - (cachedMeta?.fetchedAt ?? Date.parse(cachedMeta?.time));
  if (usable && checkedAge >= 0 && checkedAge < WEATHER_CACHE_TTL_SECONDS * 1000 &&
      sourceStatus(cachedMeta, checkedAt) === sourceStatus(cachedMeta, checkedAt - checkedAge)) {
    return respond(apiResponse({ ...cachedPayload, cached: true }, { cacheStatus: 'HIT', method: request.method }));
  }

  if (!rateLimitChecked) {
    const rateLimitResponse = await enforceRateLimit(request, rateLimitOptions).catch(() => null);
    if (rateLimitResponse) {
      return respond(rateLimitResponse);
    }
  }

  const cloudWind = loadCloudWindTimeline(context, location);
  // Overlap optional hourly coverage with station and wind lookups. A slow
  // supplement must never hold up a complete forecast or the current weather.
  const coarseTimes = new Set();
  let backupTask, backupResult;
  const requestBackup = () => backupTask ??= fetchBrightSkyForecast(location, timeZone)
    .catch(() => null).then(result => (backupResult = result));
  const [brightSkyResult, metResult] = await Promise.allSettled([
    currentObservation(location, timeZone, cache && {
      read: key => readCachedPayload(cache, key),
      write: (key, report, ttl) => storeCachedPayload(context, cache, key, report, ttl),
    }, context.env?.KNMI_WMS_API_KEY),
    fetchMetForecast(context, cache, location, timeZone).then(met => {
      const dates = forecastTargetDates(timeZone).slice(1);
      const formatter = weatherDateFormatter(timeZone);
      for (const entry of getMetTimeseries(met)) {
        if (entry?.data?.next_1_hours || !entry?.data?.next_6_hours) continue;
        const ms = Date.parse(entry.time);
        if (!Number.isFinite(ms)) continue;
        if (dates.includes(formatDateParts(ms, timeZone, formatter).date)) coarseTimes.add(ms);
      }
      if (coarseTimes.size && request.method === 'GET' && context.waitUntil) context.waitUntil(requestBackup());
      return met;
    }),
  ]);
  const brightSkyCurrent = brightSkyResult.status === 'fulfilled' ? brightSkyResult.value : null;
  const metPayload = metResult.status === 'fulfilled' ? metResult.value : null;
  const nowMs = Date.now();
  const metCurrent = normalizeMetCurrent(metPayload, location, timeZone, nowMs);
  const currentMeta = currentReading(brightSkyCurrent, metCurrent, nowMs);
  // During outages, only reuse a recent complete response for the same place.
  // Never write it back or move its observation time forward.
  if (usable && ageOf(cachedMeta, nowMs) <= CURRENT_WINDOW_MS &&
      (!currentMeta || ageOf(currentMeta, nowMs) > CURRENT_WINDOW_MS)) {
    return respond(apiResponse({ ...cachedPayload, cached: true, reserve: true },
      { cacheStatus: 'RESERVE', method: request.method }));
  }

  if (!currentMeta) {
    return respond(jsonResponse({ error: 'Weather providers are temporarily unavailable' }, 502));
  }

  // Layer amounts are optional model evidence, independent of DWD observations
  // and their condition. They neither replace the measured total nor imply opacity.
  currentMeta.cloudLayers = metCurrent?.cloudLayers || null;

  if (currentMeta === brightSkyCurrent && brightSkyCurrent?.cloudCover === null && metCurrent && metCurrent.cloudCover !== null) {
    currentMeta.cloudCover = metCurrent.cloudCover;
    currentMeta.fieldSources = {
      ...currentMeta.fieldSources,
      cloudCover: { source: metCurrent.source, time: metCurrent.time },
    };
    if (currentMeta.weatherCode >= 0 && currentMeta.weatherCode <= 3) {
      currentMeta.weatherCode = weatherCodeFromBrightSky('', currentMeta.cloudCover);
      currentMeta.fieldSources.weatherCode = { ...currentMeta.fieldSources.cloudCover, derivedFrom: 'cloudCover' };
    }
  }

  const metDays = buildMetForecastDays(metPayload, timeZone, currentMeta, nowMs);
  let forecast = {
    days: metDays,
    providerLabel: metDays.length ? 'MET Norway' : null,
    attributionUrl: metDays.length ? 'https://api.met.no/weatherapi/locationforecast/2.0/documentation' : null,
    updatedAt: metDays.length ? firstText(metPayload?.properties?.meta?.updated_at) || null : null,
  };
  if (!hasCompleteForecast(metDays, timeZone)) {
    // Keep room for the station supplements and fallback within the 15 s client deadline.
    const backup = await requestBackup();
    const backupDays = buildBrightSkyForecastDays(backup, timeZone, currentMeta);
    if (backupDays.length > metDays.length) {
      forecast = { days: backupDays, providerLabel: 'DWD via Bright Sky', attributionUrl: 'https://brightsky.dev/', updatedAt: null };
    }
  }
  const wind = await cloudWind;
  const buildPayload = selected => attachCloudWind(buildWeatherPayload(location, currentMeta, selected, timeZone), wind);
  const withHours = raw => supplementForecastHours(forecast, buildBrightSkyForecastDays(raw, timeZone, currentMeta), coarseTimes);
  const supplemental = backupTask && coarseTimes.size && forecast.days === metDays;
  const payload = buildPayload(supplemental && backupResult ? withHours(backupResult) : forecast);
  if (payload.forecastStatus === 'complete') {
    // Revalidate after five minutes. Retain the outage copy only within
    // the source window, with a five-minute floor for normal request reuse.
    const ttl = Math.max(WEATHER_CACHE_TTL_SECONDS, Math.floor((CURRENT_WINDOW_MS - ageOf(currentMeta, nowMs)) / 1000));
    if (supplemental && backupResult === undefined && cache && context.waitUntil) {
      // Only a valid five-date forecast reaches this path. Store the enriched
      // version on the next cache hit even if the backup finished late.
      context.waitUntil(backupTask.then(raw => {
        const enriched = raw && withHours(raw);
        return storeCachedPayload(null, cache, cacheKey, enriched && enriched !== forecast ? buildPayload(enriched) : payload, ttl);
      }).catch(() => {}));
    } else storeCachedPayload(context, cache, cacheKey, payload, ttl);
  }
  return respond(apiResponse(payload, { method: request.method }));
}

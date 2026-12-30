import { cloudPixel, cloudTopFromColor, MAX_FRAME_AGE } from '../../assets/js/header-weather-satellite-clouds.js';

export const MAX_AGE_MS = MAX_FRAME_AGE;
export const CLOUD_FRAME_MAX_AGE_MS = 30 * 60_000;
const CAPABILITIES_LIMIT = 128 * 1024;
export async function fetchBytes(url, mime, limit, signal, expectedTime) {
  const response = await fetch(url, { signal, redirect: 'manual', headers: { Accept: mime.join(', ') } });
  return responseBytes(response, mime, limit, expectedTime);
}

async function responseBytes(response, mime, limit, expectedTime) {
  const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim();
  // GeoServer can return a nearby frame with HTTP 200 and reports the actual time in Warning.
  const times = (response.headers.get('warning') || '').matchAll(/Nearest value used:\s*time=([^\s,"]+)/gi);
  const differentFrame = expectedTime && Array.from(times).some(([, stamp]) => Date.parse(stamp) !== Date.parse(expectedTime));
  if (response.status !== 200 || !mime.includes(contentType) || differentFrame ||
      Number(response.headers.get('content-length')) > limit || !response.body) {
    await response.body?.cancel();
    throw new Error('Invalid satellite response');
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(limit);
  let used = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return bytes.subarray(0, used);
      if (used + value.length > limit) {
        await reader.cancel();
        throw new Error('Satellite response exceeds size limit');
      }
      bytes.set(value, used);
      used += value.length;
    }
  } finally {
    reader.releaseLock();
  }
}

export function isFresh(time, now) {
  return Number.isFinite(time) && time <= now && now - time < MAX_AGE_MS;
}

export function observedTime(metadata, name, now) {
  const layer = metadata.match(new RegExp(`<Name>(?:(?:msg_fes|mtg_fd):)?${name}</Name>([\\s\\S]*?)</Layer>`))?.[1];
  const dimension = layer?.match(/<Dimension\b(?=[^>]*\bname="time")[^>]*>/)?.[0];
  const stamp = dimension?.match(/\bdefault="(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z)"/)?.[1];
  const time = Date.parse(stamp);
  return isFresh(time, now) ? time : null;
}

// Query an individual WMS pixel. No access tokens, OCA downloads or full-disk rasters.
async function pointSample(layer, { latitude, longitude }, now, signal) {
  const family = layer === 'cth' ? 'msg_fes' : 'mtg_fd';
  const base = 'https://view.eumetsat.int/geoserver/' + family + '/wms';
  const capabilities = await fetchBytes(base + '?service=WMS&version=1.3.0&request=GetCapabilities',
    ['text/xml', 'application/xml'], CAPABILITIES_LIMIT, signal);
  const heights = layer === 'cth';
  const baseTime = observedTime(new TextDecoder().decode(capabilities), layer, now);
  const recent = t => t !== null && now - t <= CLOUD_FRAME_MAX_AGE_MS;
  const hasTop = heights && recent(baseTime);
  const maskTime = heights ? observedTime(new TextDecoder().decode(capabilities), 'clm', now) : null;
  const hasMask = recent(maskTime);
  if (!recent(baseTime) && !hasMask) return null;
  // MSG mask and height share the same 15-minute scan grid. A single
  // GetFeatureInfo at their common time avoids mixing separate scenes.
  const stamp = hasMask ? (hasTop ? Math.min(baseTime, maskTime) : maskTime) : baseTime;
  const time = new Date(stamp).toISOString();
  const bbox = [longitude - .05, latitude - .04, longitude + .05, latitude + .04].map(n => n.toFixed(4)).join(',');
  const layers = heights
    ? [hasTop && 'msg_fes:cth', hasMask && 'msg_fes:clm'].filter(Boolean).join(',')
    : 'mtg_fd:rgb_cloudtype';
  const count = hasTop && hasMask ? 2 : 1;
  const url = new URL(base);
  url.search = new URLSearchParams({ service: 'WMS', version: '1.3.0', request: 'GetFeatureInfo',
    layers, query_layers: layers, feature_count: String(count), styles: '', format: 'image/png', info_format: 'application/json',
    crs: 'CRS:84', bbox, width: '11', height: '11', i: '5', j: '5', time });
  const result = await fetchBytes(url, ['application/json'], 8192, signal, time);
  const { features } = JSON.parse(new TextDecoder().decode(result));
  // Adaguc and GeoServer schemas differ. Never assign an unlabelled single
  // result to either member of a two-layer query.
  if (!Array.isArray(features) || features.length !== count) return null;
  const bands = index => {
    const pixel = features[index]?.properties;
    const values = ['RED_BAND', 'GREEN_BAND', 'BLUE_BAND'].map(key => pixel?.[key]);
    return values.every(v => Number.isInteger(v) && v >= 0 && v <= 255) && Math.max(...values) >= 10 ? values : null;
  };
  const rgb = bands(0);
  if (heights) {
    const maskRgb = hasMask && bands(count - 1);
    const flag = maskRgb ? cloudPixel(...maskRgb, 255) : null;
    const mask = flag === 0 || flag === 1 ? { source: 'eumetsat-msg-clm', time, cloudy: flag === 1 } : null;
    const top = hasTop && rgb && flag !== 0 ? cloudTopFromColor(...rgb, 255) : null;
    return { mask, top: top === null ? null : { source: 'eumetsat-msg-cth', time, topKm: Math.round(top * 10) / 10 } };
  }
  if (!rgb) return null;
  // Red dominance is a qualitative daylight cue in the FCI Cloud Type RGB.
  // Enhanced colour is not a measurement of optical thickness or sky fraction.
  const [r, g, b] = rgb;
  return { source: 'eumetsat-fci-cloudtype', time, rgb, thinIceSignal: r > 100 && r > g + 40 && r > b + 22 };
}


// One MTG-FCI pixel from KNMI. A cloud mask is categorical, never an area percentage.
// https://msgcpp.knmi.nl/product-description.html · CC BY 4.0
const CPP_LAYERS = 'atmosphere_optical_thickness_due_to_cloud,height_at_cloud_top,cloud_area_fraction,solar_zenith_angle';

export function decodeCloudPixel(rows, latitude, longitude, now) {
  if (!Array.isArray(rows) || rows.length !== 4) return null;
  let time;
  const values = {};
  const units = { cot: '1', cth: 'm', cldmask: '1', sunz: 'degrees' };
  for (const row of rows) {
    const key = row?.variablename;
    if (!Object.hasOwn(units, key) || Object.hasOwn(values, key) || row.units !== units[key] ||
        row.point?.SRS !== 'EPSG:4326' || typeof row.point.coords !== 'string') return null;
    const point = row.point.coords.split(',');
    if (point.length !== 2 || !point.every((v, i) => v.trim() && Math.abs(Number(v) - (i ? latitude : longitude)) < .00001)) return null;
    const stamps = Object.keys(row.data || {});
    if (stamps.length !== 1 || (time && time !== stamps[0])) return null;
    time = stamps[0];
    values[key] = row.data[time];
  }
  const timestamp = Date.parse(time);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d0:00Z$/.test(time) ||
      !Number.isFinite(timestamp) || timestamp > now || now - timestamp > CLOUD_FRAME_MAX_AGE_MS) return null;
  const number = value => typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
  const zenith = number(values.sunz);
  const height = number(values.cth);
  const tau = number(values.cot);
  const cloudy = values.cldmask === 'cloudy (1)';
  if (!cloudy && values.cldmask !== 'clear (0)') return null;
  const daylight = zenith >= 0 && zenith < 84;
  return {
    source: 'knmi-mtg-cpp', time, cloudy,
    solarZenithDeg: zenith >= 0 && zenith <= 180 ? zenith : null,
    topMeters: cloudy && height > 0 && height <= 22000 ? height : null,
    opticalThickness: daylight && (cloudy ? tau > 0 && tau <= 300 : tau === 0) ? tau : null,
  };
}

const CPP_REFRESH_SECONDS = 600;
const KNMI_WMS = 'https://api.dataplatform.knmi.nl/wms/adaguc-server';

function cooldownSeconds(response, now) {
  const hint = response.headers.get('Retry-After')?.trim() || '';
  const retry = /^\d+$/.test(hint) ? Number(hint) : Math.ceil((Date.parse(hint) - now) / 1000);
  const minimum = response.status === 401 || response.status === 403 ? CPP_REFRESH_SECONDS : 60;
  return Number.isFinite(retry) ? Math.max(minimum, retry) : minimum;
}

// Tyk reports the quota renewal as Unix seconds. A final successful response
// still carries a usable observation, even if it consumes the last request.
function quotaPauseSeconds(response, now) {
  if (response.headers.get('X-RateLimit-Remaining') !== '0') return 0;
  const reset = response.headers.get('X-RateLimit-Reset') || '';
  const wait = /^\d{10}$/.test(reset) ? Math.ceil(Number(reset) - now / 1000) : 0;
  return wait > 0 && wait <= 3660 ? wait : CPP_REFRESH_SECONDS;
}

async function loadCloudPixel(location, now, userAgent, reports, apiKey) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key) return null;
  const latitude = Number(location.latitude.toFixed(2)), longitude = Number(location.longitude.toFixed(2));
  const prefix = 'https://weather-cpp.hundesalon-nika.internal/v1/registered/';
  const cell = new Request(prefix + latitude + '/' + longitude);
  const pause = new Request(prefix + 'pause');
  const [last, backoff] = reports ? await Promise.all([reports.read(cell), reports.read(pause)]) : [];
  const previous = last?.pixel;
  const age = now - Date.parse(previous?.time);
  const usable = age >= 0 && age <= CLOUD_FRAME_MAX_AGE_MS && previous?.source === 'knmi-mtg-cpp' ? previous : null;
  if (last?.checkAfter > now || backoff?.until > now) return usable;
  // Share a quiet interval between different cells within this edge cache.
  // This is a conservative throttle, not a distributed quota counter.
  const failures = backoff?.failures || 0;
  await reports?.write(pause, { until: now + 4000, failures }, 3600);
  const bbox = [latitude - .05, longitude - .05, latitude + .05, longitude + .05].map(n => n.toFixed(4)).join(',');
  const url = new URL(KNMI_WMS);
  url.search = new URLSearchParams({
    DATASET: 'mtg_cpp_products_1.0', SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetFeatureInfo',
    LAYERS: CPP_LAYERS, QUERY_LAYERS: CPP_LAYERS, CRS: 'EPSG:4326', BBOX: bbox,
    WIDTH: '100', HEIGHT: '100', I: '50', J: '50', STYLES: '', FORMAT: 'image/png', INFO_FORMAT: 'application/json',
  });
  // Only the official registered endpoint receives the secret. Never retry
  // a denied request with another identity or forward the key on a redirect.
  const headers = { Accept: 'application/json', Authorization: key };
  if (userAgent) headers['User-Agent'] = userAgent;
  let pixel = null;
  try {
    const response = await fetch(url, { signal: globalThis.AbortSignal.timeout(4300), headers,
      cache: 'no-store', redirect: 'manual' });
    const denied = [401, 403, 429].includes(response.status) || response.status >= 500;
    const quotaWait = quotaPauseSeconds(response, now);
    if (denied || quotaWait) {
      const errorWait = denied ? Math.max(cooldownSeconds(response, now), 60 * 2 ** Math.min(failures, 6)) : 4;
      const seconds = Math.max(quotaWait, errorWait);
      await reports?.write(pause, { until: now + seconds * 1000, failures: denied ? failures + 1 : 0 }, seconds + 3600);
    } else if (response.ok && failures > 0) {
      await reports?.write(pause, { until: now + 4000, failures: 0 }, 60);
    }
    const result = await responseBytes(response, ['application/json'], 8192);
    pixel = decodeCloudPixel(JSON.parse(new TextDecoder().decode(result)), latitude, longitude, now);
  } catch {
    // Network failure is independent of the station and MSG observations.
  }
  if (usable && (!pixel || Date.parse(pixel.time) < Date.parse(usable.time))) pixel = usable;
  // Keep the old scan only until the original timestamp is 30 minutes old.
  // Cache a miss as well, even if the quota is shared by other applications.
  await reports?.write(cell, { checkAfter: now + CPP_REFRESH_SECONDS * 1000, pixel }, 1800);
  return pixel;
}

// Registered KNMI is independent of the public, fixed-area EUMETSAT raster.
export async function loadRegisteredCloudSatellite(location, day, now, userAgent, reports, apiKey) {
  const pixel = day ? await loadCloudPixel(location, now, userAgent, reports, apiKey).catch(() => null) : null;
  return pixel ? { pixel } : null;
}

export async function loadCloudSatellite(location, day, now, userAgent, reports, apiKey) {
  const signal = globalThis.AbortSignal.timeout(2400);
  const [pixel, msg, type] = await Promise.all([
    day ? loadCloudPixel(location, now, userAgent, reports, apiKey).catch(() => null) : null,
    pointSample('cth', location, now, signal).catch(() => null),
    day ? pointSample('rgb_cloudtype', location, now, signal).catch(() => null) : null,
  ]);
  const { top = null, mask = null } = msg || {};
  return top || type || mask || pixel ? { top, type, ...(mask ? { mask } : {}), ...(pixel ? { pixel } : {}) } : null;
}

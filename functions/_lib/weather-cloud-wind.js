export const CLOUD_WIND_TILE_DEGREES = 2;
export const CLOUD_WIND_TILE_PATH = '/config/noaa-cloud-wind/';
// The regional dataset has its own static Pages project, independent of site releases.
const WIND_ORIGIN = 'https://nika-gfs-wind.pages.dev';
const SOURCE = 'noaa-ncep-gfs-0p25';
const HOUR_MS = 60 * 60 * 1000;
const MAX_MODEL_AGE = 18 * HOUR_MS;
const MAX_SAMPLE_INTERVAL = 3 * HOUR_MS;
const SNAPSHOT_BYTES = 2 * 1024 * 1024;
const BANDS = [
  { name: 'low', limits: [0, 2000], pressureLevels: [925, 850] },
  { name: 'mid', limits: [2000, 5000], pressureLevels: [700, 500] },
  { name: 'high', limits: [5000, Infinity] },
];

export function cloudWindTileKey(latitude, longitude) {
  return Math.floor(latitude / CLOUD_WIND_TILE_DEGREES) + '_' + Math.floor(longitude / CLOUD_WIND_TILE_DEGREES);
}

function gridWeights(grid, { latitude, longitude }) {
  const { latMin, lonMin, step, width, height } = grid || {};
  if (![latMin, lonMin, step, latitude, longitude].every(Number.isFinite) || !(step > 0) ||
      !Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 || width * height > 100_000) return null;
  const x = (longitude - lonMin) / step, y = (latitude - latMin) / step;
  if (x < 0 || y < 0 || x > width - 1 || y > height - 1) return null;
  const x0 = Math.min(width - 2, Math.floor(x)), y0 = Math.min(height - 2, Math.floor(y));
  const dx = x - x0, dy = y - y0, start = y0 * width + x0;
  return [
    [start, (1 - dx) * (1 - dy)], [start + 1, dx * (1 - dy)],
    [start + width, (1 - dx) * dy], [start + width + 1, dx * dy],
  ].filter(([, weight]) => weight > 0);
}

function sample(values, weights) {
  if (!Array.isArray(values)) return null;
  let total = 0;
  for (const [index, weight] of weights) {
    if (!Number.isFinite(values[index])) return null;
    total += values[index] * weight;
  }
  return total;
}

function blend(first, second, progress) {
  return first + (second - first) * progress;
}

function combineHeightSources(first, second) {
  if (first === second) return first;
  if (first === 'pressure-level' || second === 'pressure-level') return 'pressure-level';
  return 'cloud-profile';
}

function blendVector(first, second, progress) {
  return {
    heightMetres: blend(first.heightMetres, second.heightMetres, progress),
    u: blend(first.u, second.u, progress),
    v: blend(first.v, second.v, progress),
    heightSource: combineHeightSources(first.heightSource, second.heightSource),
    cloudCover: Number.isFinite(first.cloudCover) && Number.isFinite(second.cloudCover)
      ? blend(first.cloudCover, second.cloudCover, progress) : undefined,
  };
}

function pressureWind(levels, pressureHpa, heightSource) {
  const upper = levels.findIndex(level => level.pressureHpa <= pressureHpa);
  if (upper < 0) return null;
  const next = levels[upper];
  if (next.pressureHpa === pressureHpa) return { ...next, heightSource };
  if (upper === 0) return null;
  const previous = levels[upper - 1];
  const distance = Math.log(pressureHpa / previous.pressureHpa) / Math.log(next.pressureHpa / previous.pressureHpa);
  return { ...blendVector(previous, next, distance), heightSource };
}

function highCloudWind(levels, minimumHeight) {
  const profile = [...levels].sort((a, b) => a.heightMetres - b.heightMetres);
  let largest = null;
  let segment = null;
  for (const [index, level] of profile.entries()) {
    const { heightMetres, cloudCover } = level;
    if (heightMetres < minimumHeight || !(cloudCover > 0 && cloudCover <= 100)) {
      segment = null;
      continue;
    }
    const previous = profile[index - 1]?.heightMetres ?? heightMetres;
    const next = profile[index + 1]?.heightMetres ?? heightMetres;
    const base = Math.max(minimumHeight, (previous + heightMetres) / 2);
    const top = (heightMetres + next) / 2;
    const weight = cloudCover * Math.max(1, top - base);
    segment ??= { weight: 0, weightedHeight: 0, cloudCover: 0 };
    segment.weight += weight;
    segment.weightedHeight += weight * heightMetres;
    segment.cloudCover = Math.max(segment.cloudCover, cloudCover);
    if (!largest || segment.weight > largest.weight) largest = segment;
  }
  if (!largest) return null;
  // A clear or missing level separates different decks. Follow the main
  // contiguous layer, then sample the wind at its cloud-cover-weighted height.
  const height = largest.weightedHeight / largest.weight;
  const index = profile.findIndex(level => level.heightMetres >= height);
  if (index < 0) return null;
  const upper = profile[index];
  const evidence = { heightSource: 'cloud-profile', cloudCover: largest.cloudCover };
  if (!index || upper.heightMetres === height) return { ...upper, ...evidence };
  const lower = profile[index - 1];
  const distance = (height - lower.heightMetres) / (upper.heightMetres - lower.heightMetres);
  return { ...blendVector(lower, upper, distance), ...evidence };
}

function cloudVector(levels, pressures, band, weights, highCloudCover) {
  const isHigh = band.name === 'high';
  const top = sample(pressures?.top, weights);
  const bottom = sample(pressures?.bottom, weights);
  if (top > 0 && bottom >= top && bottom <= 110_000 && (!isHigh || highCloudCover !== 0)) {
    // Interpolate the model winds at the centre of its diagnosed cloud layer.
    const centre = pressureWind(levels, Math.sqrt(top * bottom) / 100, 'cloud-layer');
    if (centre && (!isHigh || centre.heightMetres >= band.limits[0])) {
      return isHigh && highCloudCover > 0 && highCloudCover <= 100 ? { ...centre, cloudCover: highCloudCover } : centre;
    }
  }
  if (isHigh) return highCloudWind(levels, band.limits[0]);
  const level = band.pressureLevels.map(pressure => levels.find(entry => entry.pressureHpa === pressure))
    .find(entry => entry && entry.heightMetres >= band.limits[0] && entry.heightMetres < band.limits[1]);
  return level ? { ...level, heightSource: 'pressure-level' } : null;
}

function sampleSlice(slice, surface, weights) {
  if (!Array.isArray(slice.levels) || slice.levels.length > 64) return BANDS.map(() => null);
  const sampled = slice.levels.flatMap(level => {
    const { pressureHpa } = level;
    const elevation = sample(level.geopotentialHeight, weights);
    const u = sample(level.u, weights), v = sample(level.v, weights);
    if (!Number.isFinite(pressureHpa) || pressureHpa <= 0 || elevation === null || u === null || v === null) return [];
    const heightMetres = elevation - surface;
    if (heightMetres <= 0 || heightMetres > 22_000) return [];
    return [{ pressureHpa, heightMetres, u, v, cloudCover: sample(level.cloudCover, weights) }];
  }).sort((left, right) => right.pressureHpa - left.pressureHpa);
  const highCloudCover = sample(slice.highCloudCover, weights);
  return BANDS.map(band => cloudVector(sampled, slice.cloudPressure?.[band.name], band, weights, highCloudCover));
}

function windReport({ heightMetres, u, v, heightSource, cloudCover }) {
  const speedKph = Math.round(Math.hypot(u, v) * 36) / 10;
  const angle = ((Math.atan2(-u, -v) * 180 / Math.PI) + 360) % 360;
  return {
    heightMetres: Math.round(heightMetres),
    speedKph,
    directionDegrees: speedKph === 0 ? null : Math.round(angle * 10) % 3600 / 10,
    heightSource,
    ...(Number.isFinite(cloudCover) ? { cloudCover: Math.round(cloudCover * 10) / 10 } : {}),
  };
}

export function cloudWindTimeline(snapshot, location, nowMs) {
  if (snapshot?.version !== 1 || snapshot.source !== SOURCE ||
      !Number.isFinite(snapshot.runEpochMs) || nowMs - snapshot.runEpochMs > MAX_MODEL_AGE ||
      snapshot.runEpochMs > nowMs || !Array.isArray(snapshot.slices) || snapshot.slices.length > 90) return null;
  const weights = gridWeights(snapshot.grid, location);
  if (!weights) return null;
  const surface = sample(snapshot.surfaceHeight, weights);
  if (surface === null) return null;
  const slices = snapshot.slices.filter(slice => Number.isFinite(slice?.validEpochMs) &&
    slice.validEpochMs >= snapshot.runEpochMs && slice.validEpochMs <= snapshot.runEpochMs + 120 * HOUR_MS)
    .map(slice => ({ time: slice.validEpochMs, bands: sampleSlice(slice, surface, weights) }))
    .sort((left, right) => left.time - right.time);
  if (!slices.length) return null;
  return {
    runEpochMs: snapshot.runEpochMs,
    at(time) {
      if (!Number.isFinite(time)) return null;
      const afterIndex = slices.findIndex(slice => slice.time >= time);
      if (afterIndex < 0) return null;
      const next = slices[afterIndex];
      let bands = next.bands;
      if (next.time !== time) {
        const previous = slices[afterIndex - 1];
        if (!previous || next.time - previous.time > MAX_SAMPLE_INTERVAL) return null;
        const progress = (time - previous.time) / (next.time - previous.time);
        bands = previous.bands.map((old, i) => old && next.bands[i] ? blendVector(old, next.bands[i], progress) : null);
      }
      return bands.some(Boolean) ? bands.map(band => band ? windReport(band) : null) : null;
    },
  };
}

async function readSnapshot(response) {
  if (!response.ok || !(response.headers.get('content-type') || '').includes('application/json') ||
      Number(response.headers.get('content-length')) > SNAPSHOT_BYTES || !response.body) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let length = 0, json = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(json + decoder.decode());
      length += value.byteLength;
      if (length > SNAPSHOT_BYTES) {
        await reader.cancel();
        return null;
      }
      json += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function loadCloudWindTimeline(context, location, nowMs = Date.now(), requestTile = fetch) {
  if (!context?.request || context.request.method === 'HEAD') return null;
  const { latitude, longitude } = location;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < 47 || latitude > 55.5 || longitude < 5.5 || longitude > 15.5) return null;
  const path = CLOUD_WIND_TILE_PATH + cloudWindTileKey(latitude, longitude) + '.json';
  if (context.env?.ASSETS) {
    try {
      const asset = await context.env.ASSETS.fetch(new URL(path, context.request.url));
      const local = cloudWindTimeline(await readSnapshot(asset), location, nowMs);
      if (local) return local;
    } catch { /* Missing preview data can fall back to the verified regional feed. */ }
  }
  const site = new URL(context.request.url).origin;
  // Pages may present a custom-domain request under the project's canonical hostname.
  const production = site === 'https://hundesalon-nika.pages.dev' ||
    site === 'https://hundesalon-nika.com' || site === 'https://www.hundesalon-nika.com';
  const source = context.env?.CLOUD_WIND_ORIGIN ?? (production ? WIND_ORIGIN : null);
  if (source !== WIND_ORIGIN) return null;
  try {
    // Never forward the browser's URL, cookies, headers or precise coordinates.
    const response = await requestTile(WIND_ORIGIN + path, {
      redirect: 'manual', signal: globalThis.AbortSignal.timeout(2500),
    });
    const snapshot = await readSnapshot(response);
    if (snapshot?.slices?.length !== 41 ||
        !snapshot.slices.every((slice, i) => slice?.validEpochMs === snapshot.runEpochMs + 3 * i * HOUR_MS)) return null;
    return cloudWindTimeline(snapshot, location, nowMs);
  } catch {
    return null;
  }
}

function timeAverage(hours) {
  if (!hours.length) return null;
  const bands = BANDS.map((_, index) => {
    let count = 0, u = 0, v = 0, heightMetres = 0, heightSource;
    let coverCount = 0, coverSum = 0;
    for (const hour of hours) {
      const layer = hour.cloudWindLayers?.[index];
      if (!layer) continue;
      const angle = layer.directionDegrees * Math.PI / 180;
      u -= layer.speedKph / 3.6 * Math.sin(angle);
      v -= layer.speedKph / 3.6 * Math.cos(angle);
      heightMetres += layer.heightMetres;
      heightSource = heightSource ? combineHeightSources(heightSource, layer.heightSource) : layer.heightSource;
      if (Number.isFinite(layer.cloudCover)) { coverSum += layer.cloudCover; coverCount++; }
      count += 1;
    }
    return count ? windReport({ u: u / count, v: v / count, heightMetres: heightMetres / count, heightSource,
      cloudCover: coverCount ? coverSum / coverCount : undefined }) : null;
  });
  return bands.some(Boolean) ? bands : null;
}

export function attachCloudWind(payload, timeline) {
  if (!timeline || !payload.weatherMeta) return payload;
  const observedTime = Date.parse(payload.weatherMeta.time);
  const currentLayers = timeline.at(observedTime);
  const forecastDays = payload.forecast?.forecastday;
  let hasForecastWind = false;
  for (const entry of forecastDays || []) {
    const hours = entry.hour || [];
    for (const hour of hours) {
      const layers = timeline.at(hour.appearanceTimeMs ?? hour.time_epoch * 1000);
      if (layers) hour.cloudWindLayers = layers;
    }
    const daily = timeAverage(hours);
    if (!daily) continue;
    hasForecastWind = true;
    entry.day.cloudWindLayers = daily;
    for (const [period, forecast] of Object.entries(entry.day.periods || {})) {
      const scoped = timeAverage(hours.filter(hour => Boolean(hour.is_day) === (period === 'day')));
      if (scoped) forecast.cloudWindLayers = scoped;
    }
  }
  if (currentLayers) payload.weatherMeta.cloudWindLayers = currentLayers;
  if (currentLayers || hasForecastWind) {
    payload.weatherMeta.cloudWind = {
      source: SOURCE,
      providerLabel: 'NOAA/NCEP GFS',
      attributionUrl: 'https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast',
      modelRun: new Date(timeline.runEpochMs).toISOString(),
      validTime: currentLayers ? new Date(observedTime).toISOString() : null,
    };
  }
  return payload;
}

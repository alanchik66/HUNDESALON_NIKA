// Bright Sky /radar, DWD RV composite. Each pixel is 1 km² and each integer
// unit is 0.01 mm accumulated over five minutes, regardless of precipitate type.
const STEP_MS = 300_000;
const MAX_AGE_MS = 3 * STEP_MS;
const MAX_BYTES = 8192;

async function readRadar(response) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const buffer = new Uint8Array(MAX_BYTES);
  let length = 0;
  try {
    if (!response.ok || !/^application\/json\b/i.test(response.headers.get('content-type') || '') ||
        Number(response.headers.get('content-length')) > MAX_BYTES) return null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > MAX_BYTES) return null;
      buffer.set(value, length);
      length += value.length;
    }
    return JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function measuredPixel(data, nowMs) {
  const box = data?.bbox;
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isInteger) ||
      box[0] !== box[2] || box[1] !== box[3] || box[0] < 0 || box[0] >= 1200 ||
      box[1] < 0 || box[1] >= 1100 || !Array.isArray(data.radar)) return null;
  const point = data.latlon_position;
  if (![point?.x, point?.y].every(v => Number.isFinite(v) && Math.abs(v) <= .5)) return null;
  let newest = null;
  let latest = -Infinity;
  for (const record of data.radar) {
    const ts = record?.timestamp;
    if (typeof ts !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:00(?:Z|\+00:00)$/.test(ts)) continue;
    // The series can contain nowcasts even for elapsed time slots. An RV
    // observation must be from the run issued for exactly this interval.
    if (record.source !== 'RADARCOMP::RV::' + ts && record.source !== 'RADOLAN::RV::' + ts) continue;
    const time = Date.parse(ts);
    if (!Number.isFinite(time) || time % STEP_MS || time > nowMs || nowMs - time > MAX_AGE_MS || time <= latest) continue;
    const grid = record.precipitation_5;
    if (!Array.isArray(grid) || grid.length !== 1 || !Array.isArray(grid[0]) || grid[0].length !== 1) continue;
    const value = grid[0][0];
    // DWD RV uses twelve magnitude bits. Do not treat flag values as rain.
    if (!Number.isInteger(value) || value < 0 || value > 4095) continue;
    latest = time;
    newest = {
      source: 'dwd-radar', time: new Date(time).toISOString(),
      precipitationMm: value / 100, intervalSeconds: 300, resolutionMeters: 1000,
    };
  }
  return newest;
}

export async function loadRadarObservation(coordinates, nowMs = Date.now()) {
  const { latitude, longitude } = coordinates || {};
  if (![latitude, longitude, nowMs].every(Number.isFinite) ||
      latitude < 47.2 || latitude > 55.1 || longitude < 5.85 || longitude > 15.1) return null;
  try {
    const end = Math.floor(nowMs / STEP_MS) * STEP_MS;
    const url = new URL('https://api.brightsky.dev/radar');
    url.search = new URLSearchParams({
      lat: latitude.toFixed(5), lon: longitude.toFixed(5), distance: '0', format: 'plain',
      date: new Date(end - MAX_AGE_MS).toISOString(), last_date: new Date(end).toISOString(),
    }).toString();
    const response = await fetch(url.href, {
      signal: globalThis.AbortSignal.timeout(2400), redirect: 'manual',
      headers: { Accept: 'application/json', 'Accept-Encoding': 'gzip' },
      cf: { cacheEverything: true, cacheTtl: 60 },
    });
    return measuredPixel(await readRadar(response), nowMs);
  } catch {
    return null;
  }
}

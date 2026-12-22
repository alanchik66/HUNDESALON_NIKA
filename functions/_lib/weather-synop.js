// DWD's gzip GeoJSON is country-wide. Stream it in bounded chunks and only
// JSON-parse candidate records for the requested station and report time.
const DIRECTORY = 'https://opendata.dwd.de/weather/weather_reports/synoptic/germany/geojson/';
const MAX_AGE = 50 * 60_000;
const prefixLimit = 36 * 1024 * 1024;

export function stationCloudRecord(properties, stationId, time) {
  const values = {};
  const layers = [];
  let amount = null;
  let lowest = null;
  for (const entry of Object.values(properties)) {
    const { shortname, value, unit } = entry || {};
    if (!shortname) continue;
    if (shortname === 'cloudAmount') {
      const match = /^(\d) OKTA(?:S| |$)/.exec(value);
      amount = match && +match[1] >= 1 && +match[1] <= 8 ? +match[1] : null;
    } else if (shortname === 'heightOfBaseOfCloud') {
      if (unit === 'm' && Number.isFinite(value) && value >= 0 && value <= 20000) {
        if (lowest === null) lowest = value;
        if (amount !== null) layers.push({ baseMeters: value, oktas: amount });
      }
      amount = null;
    } else if (['hour', 'minute', 'day', 'month', 'year', 'blockNumber', 'stationNumber', 'cloudCoverTotal'].includes(shortname)) {
      values[shortname] = value;
    }
  }
  const { year, month, day, hour, minute, blockNumber, stationNumber, cloudCoverTotal } = values;
  if (![year, month, day, hour, minute, blockNumber, stationNumber].every(Number.isInteger) ||
    blockNumber * 1000 + stationNumber !== Number(stationId) ||
    Date.UTC(year, month - 1, day, hour, minute) !== time ||
    lowest === null || !Number.isFinite(cloudCoverTotal) || cloudCoverTotal <= 0 || cloudCoverTotal > 100) return null;
  return { source: 'dwd-synop', time: new Date(time).toISOString(), wmoStationId: stationId,
    totalPct: cloudCoverTotal, baseMeters: Math.min(lowest, ...layers.map(layer => layer.baseMeters)), layers };
}

export function bulletinNames(index, time) {
  // File creation can fall on either side of the report hour. Never infer
  // observation time from a filename, including at a UTC date boundary.
  const stamps = new Set();
  for (let offset = -4; offset <= 4; offset++) {
    stamps.add(new Date(time + offset * 60_000).toISOString().replace(/\D/g, '').slice(0, 12));
  }
  const names = [];
  const pattern = /href="(Z__C_EDZW_(\d{12})\d{2}_bda01(?:%2C|,)synop_bufr_GER_999999_999999__MW_\d{3}\.geojson\.gz)"[^\r\n]*/gi;
  for (const [line, file, stamp] of index.matchAll(pattern)) {
    if (stamps.has(stamp)) names.push({ file, size: Number(line.match(/(\d+)\s*$/)?.[1]) || 0 });
  }
  return names.sort((a, b) => b.size - a.size).slice(0, 2).map(row => row.file);
}

async function dwdFetch(path, signal, limit) {
  const response = await fetch(DIRECTORY + path, { redirect: 'manual', signal,
    cf: { cacheEverything: true, cacheTtl: path ? 1800 : 90 } });
  if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    return null;
  }
  return response.body;
}

export async function readStationStream(body, stationId, time) {
  const reader = body.pipeThrough(new globalThis.DecompressionStream('gzip')).getReader();
  const decoder = new TextDecoder();
  let buffer = '', size = 0;
  try {
    while (size < prefixLimit) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > prefixLimit) return null;
      buffer += decoder.decode(value, { stream: true });
      // DWD's feature separators are unindented. Never parse an incomplete record.
      const records = buffer.split(/\r?\n\}(?=,|\]|\r?\n)/);
      buffer = records.pop();
      if (buffer.length > 100_000) return null;
      for (const record of records) {
        if (!record.includes(stationId)) continue;
        if (!/"abbreviated_heading"\s*:\s*"IS[AMNG]D\d{2} EDZW /.test(record)) continue;
        const props = record.indexOf('"properties"');
        if (props < 0) continue;
        const start = record.indexOf('{', props);
        if (start < 0) continue;
        const found = stationCloudRecord(JSON.parse(record.slice(start)), stationId, time);
        if (found) return found;
      }
    }
    return null;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function loadStationClouds(source, now = Date.now(), reports) {
  const id = source?.wmoStationId;
  const time = Date.parse(source?.time);
  const distance = source?.stationDistanceMeters;
  if (source?.source !== 'dwd-bright-sky' || typeof id !== 'string' || !/^\d{5}$/.test(id) || !Number.isFinite(distance) ||
    distance < 0 || distance > 25000 || !Number.isFinite(time) || time > now || now - time > MAX_AGE) return null;
  try {
    // A report is shared across languages and nearby locations. Distance and
    // age are still checked per request. A new bulletin has a different key.
    const key = reports && new Request('https://weather-synop.hundesalon-nika.internal/v1/' + id + '/' + time);
    const cached = key && await reports.read(key);
    if (cached?.source === 'dwd-synop' && cached.wmoStationId === id && Date.parse(cached.time) === time &&
        Number.isFinite(cached.totalPct) && Number.isFinite(cached.baseMeters) && Array.isArray(cached.layers)) return cached;
    const signal = globalThis.AbortSignal.timeout(3200);
    const index = await dwdFetch('', signal, 192 * 1024);
    if (!index) return null;
    const reader = index.getReader();
    let listing = '';
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        listing += decoder.decode(value, { stream: true });
        if (listing.length > 192 * 1024) return null;
      }
    } finally { await reader.cancel().catch(() => {}); }
    for (const name of bulletinNames(listing, time)) {
      const body = await dwdFetch(name, signal, 2 * 1024 * 1024);
      const observation = body && await readStationStream(body, id, time);
      if (observation) {
        if (key) reports.write(key, observation);
        return observation;
      }
    }
    return null;
  } catch {
    // A missing report must never suppress the current surface observation.
    return null;
  }
}

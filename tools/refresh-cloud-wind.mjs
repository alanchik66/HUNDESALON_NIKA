// Never write into source config or a live build.
import { mkdir, readFile, realpath, rename, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { buildCloudWindTiles, decodeCloudWindSlice } from './lib/cloud-wind-grib.mjs';

const output = fileURLToPath(new URL('../output/local-preview/', import.meta.url));
const cache = path.join(output, 'cloud-wind.json.gz');
const HOUR = 3600000;
const LIMIT = 2 * 1024 * 1024;

// Allow for publication of the complete 5-day series after the analysis.
export function latestCycle(now) {
  return Math.floor((now - 5 * HOUR) / (6 * HOUR)) * 6 * HOUR;
}

export function subsetUrl(run, hour) {
  const iso = new Date(run).toISOString();
  const cycle = iso.slice(11, 13);
  const levels = [925, 850, 700, 500, 450, 400, 350, 300, 250, 200, 150];
  const query = new URLSearchParams({
    dir: '/gfs.' + iso.slice(0, 10).replaceAll('-', '') + '/' + cycle + '/atmos',
    file: 'gfs.t' + cycle + 'z.pgrb2.0p25.f' + String(hour).padStart(3, '0'),
    var_HCDC: 'on', var_HGT: 'on', var_TCDC: 'on', var_UGRD: 'on', var_VGRD: 'on',
    ...(hour === 0 ? { lev_surface: 'on' } : {}),
    lev_high_cloud_layer: 'on',
    ...Object.fromEntries(levels.map(level => ['lev_' + level + '_mb', 'on'])),
    subregion: '', leftlon: 5.5, rightlon: 15.5, toplat: 55.5, bottomlat: 47,
  });
  return new URL('https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl?' + query);
}

async function downloadOnce(hour, run, request, signal) {
  const response = await request(subsetUrl(run, hour), { redirect: 'error', signal });
  if (!response.ok || !response.headers.get('content-type')?.includes('octet-stream')) {
    await response.body?.cancel();
    throw new Error('GFS subset unavailable at hour ' + hour + ' (HTTP ' + response.status + ')');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > LIMIT) throw new Error('Unexpected GFS subset size');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const retryDelays = [15000, 30000];
const transientCodes = new Set([
  'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_SOCKET',
]);

export async function downloadCloudWindSlice(hour, run, request = fetch, wait = delay) {
  // Keep the NOMADS pause between slices and retry only the failed forecast hour.
  if (hour) await wait(10500);
  for (let attempt = 0; ; attempt++) {
    const signal = AbortSignal.timeout(32000);
    try {
      return await downloadOnce(hour, run, request, signal);
    } catch (error) {
      if (!signal.aborted && error.name !== 'TimeoutError' && !transientCodes.has(error.cause?.code)) throw error;
      if (attempt === retryDelays.length) {
        throw new Error('GFS download failed at forecast hour ' + hour + ' after ' + (attempt + 1) + ' attempts', { cause: error });
      }
      await wait(retryDelays[attempt]);
    }
  }
}

export function validateSeries({ index, tiles }, now) {
  const run = index.runEpochMs;
  if (!Number.isSafeInteger(run) || run > now || now - run > 18 * HOUR ||
      index.source !== 'noaa-ncep-gfs-0p25' || index.validEpochs.length !== 41 ||
      index.validEpochs.some((time, i) => time !== run + i * 3 * HOUR) || Object.keys(tiles).length !== 30) {
    throw new Error('Incomplete or expired GFS series');
  }
  for (const [key, tile] of Object.entries(tiles)) {
    if (!/^\d+_\d+$/.test(key) || tile.runEpochMs !== run || tile.source !== index.source ||
        tile.slices.length !== 41 || tile.slices.some((s, i) => s.validEpochMs !== index.validEpochs[i]) ||
        Buffer.byteLength(JSON.stringify(tile)) > LIMIT) throw new Error('Invalid GFS tile');
  }
}

export async function refreshCloudWind(run, readSlice = downloadCloudWindSlice) {
  const slices = [];
  let surface;
  for (let hour = 0; hour <= 120; hour += 3) {
    const { surfaceHeight, slice } = decodeCloudWindSlice(await readSlice(hour, run), run, hour);
    if (!hour) surface = surfaceHeight;
    slices.push(slice);
  }
  const data = buildCloudWindTiles(run, surface, slices);
  validateSeries(data, Date.now());
  await mkdir(output, { recursive: true });
  const temp = cache + '.' + process.pid + '.tmp';
  await writeFile(temp, gzipSync(JSON.stringify(data)));
  await utimes(temp, new Date(run), new Date(run));
  await rename(temp, cache);
}

// A damaged optional cache must not block unrelated preview builds. Check the
// model time itself, so a recently copied but stale file is also repaired.
export async function readWindCache(filename = cache) {
  try {
    const data = JSON.parse(gunzipSync(await readFile(filename), { maxOutputLength: 64 * 1024 * 1024 }));
    validateSeries(data, Date.now());
    return data;
  } catch {
    return null;
  }
}

async function writeTiles(config, data) {
  const manifest = path.join(config, 'noaa-cloud-wind.json');
  const current = await readFile(manifest, 'utf8').then(JSON.parse).catch(() => null);
  if (current?.runEpochMs >= data.index.runEpochMs) return;
  const dir = path.join(config, 'noaa-cloud-wind');
  await mkdir(dir, { recursive: true });
  for (const [key, tile] of Object.entries(data.tiles)) {
    await writeFile(path.join(dir, key + '.json'), JSON.stringify(tile));
  }
  await writeFile(manifest, JSON.stringify(data.index));
}

async function stage(workspace) {
  if (!/^\.build-[a-zA-Z0-9]{6}$/.test(workspace)) throw new Error('Expected a local preview candidate');
  const config = path.join(output, workspace, 'dist/config');
  if (path.relative(config, await realpath(config))) throw new Error('Unexpected preview config path');
  const data = await readWindCache();
  if (data) await writeTiles(config, data);
}

// CI publishes only a freshly created directory, never the preview or its cache.
export async function exportWindSite(directory, data, now = Date.now()) {
  if (!data) throw new Error('No current GFS cache');
  validateSeries(data, now);
  for (let y = 23; y <= 27; y++) {
    for (let x = 2; x <= 7; x++) {
      if (!data.tiles[y + '_' + x]) throw new Error('Missing regional GFS tile');
    }
  }
  await mkdir(directory);
  await writeTiles(path.join(directory, 'config'), data);
  await writeFile(path.join(directory, '_headers'), [
    '/*', '  Cache-Control: public, max-age=300', '  X-Robots-Tag: noindex',
    '  X-Content-Type-Options: nosniff', '',
  ].join('\n'));
  await writeFile(path.join(directory, 'source.txt'),
    'NOAA/NCEP GFS 0.25 degree model. Regional subset and processing by HUNDESALON NIKA.\n' +
    'https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--stage') {
    await stage(process.argv[3]);
  } else if (process.argv[2] === '--export') {
    await exportWindSite(path.join(output, 'wind-static'), await readWindCache());
  } else {
    const run = latestCycle(Date.now());
    const saved = await readWindCache();
    if (!saved || saved.index.runEpochMs < run) await refreshCloudWind(run);
  }
}

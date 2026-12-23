import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadCloudWindSlice, exportWindSite, latestCycle, readWindCache, subsetUrl, validateSeries } from './refresh-cloud-wind.mjs';

test('a damaged optional cache falls back to the original preview assets', async () => {
  assert.equal(await readWindCache(new URL(import.meta.url)), null);
});

const hour = 3600000;
const run = Date.UTC(2026, 11, 16, 18);

test('NOMADS retries the same slice with a fresh timeout and discards a partial response', async () => {
  const waits = [];
  const signals = new Set();
  const bytes = await downloadCloudWindSlice(72, run, async (url, options) => {
    assert.equal(url.href, subsetUrl(run, 72).href);
    assert.equal(options.redirect, 'error');
    assert.ok(!signals.has(options.signal));
    signals.add(options.signal);
    if (signals.size === 1) throw new globalThis.DOMException('timeout', 'TimeoutError');
    if (signals.size === 2) {
      return {
        ok: true, headers: new Headers({ 'content-type': 'application/octet-stream' }),
        body: (async function* () {
          yield Buffer.from('partial');
          throw new TypeError('connection lost', { cause: { code: 'ECONNRESET' } });
        })(),
      };
    }
    return new Response('complete', { headers: { 'content-type': 'application/octet-stream' } });
  }, ms => waits.push(ms));
  assert.equal(bytes.toString(), 'complete');
  assert.deepEqual(waits, [10500, 15000, 30000]);
});

test('NOMADS gives up after three timeouts and reports the failed hour', async () => {
  const waits = [];
  let attempts = 0;
  await assert.rejects(downloadCloudWindSlice(0, run, async () => {
    attempts++;
    throw new globalThis.DOMException('timeout', 'TimeoutError');
  }, ms => waits.push(ms)), /forecast hour 0 after 3 attempts/);
  assert.equal(attempts, 3);
  assert.deepEqual(waits, [15000, 30000]);
});

test('NOMADS does not retry rejected requests, redirects or invalid content', async () => {
  for (const request of [
    () => new Response(null, { status: 429 }),
    () => { throw new TypeError('unexpected redirect'); },
    () => new Response('unavailable', { headers: { 'content-type': 'text/html' } }),
  ]) {
    const waits = [];
    await assert.rejects(downloadCloudWindSlice(6, run, request, ms => waits.push(ms)), /GFS subset|redirect/);
    assert.deepEqual(waits, [10500]);
  }
});

test('wind publication stages only a complete validated region in a fresh directory', async t => {
  const root = await mkdtemp(join(tmpdir(), 'nika-regional-wind-'));
  t.after(() => rm(root,{recursive:true,force:true}));
  const dir = join(root,'site');
  const validEpochs = Array.from({length:41},(_,i) => run + i*3*hour);
  const index = {source:'noaa-ncep-gfs-0p25', runEpochMs:run, validEpochs};
  const tile = {...index,slices:validEpochs.map(validEpochMs => ({validEpochMs}))};
  const tiles = Object.fromEntries(Array.from({length:30},(_,i) => [
    (23+Math.floor(i/6))+'_'+(2+i%6),tile,
  ]));
  const data = {index, tiles};
  await assert.rejects(exportWindSite(dir,data,run+19*hour),/expired/);
  await exportWindSite(dir,data,run);
  assert.deepEqual((await readdir(dir)).sort(),['_headers','config','source.txt']);
  assert.equal((await readdir(join(dir,'config','noaa-cloud-wind'))).length,30);
  await assert.rejects(exportWindSite(dir,data,run),{code:'EEXIST'});
});

test('the preview waits for publication and requests surface height only at analysis time', () => {
  assert.equal(latestCycle(run + 5 * hour - 1), run - 6 * hour);
  assert.equal(latestCycle(run + 5 * hour), run);
  assert.equal(latestCycle(run + 10 * hour), run);
  const { searchParams: first, origin } = subsetUrl(run, 0);
  assert.equal(origin, 'https://nomads.ncep.noaa.gov');
  assert.equal(first.get('dir'), '/gfs.20261216/18/atmos');
  assert.equal(first.get('lev_surface'), 'on');
  const last = subsetUrl(run, 120).searchParams;
  assert.equal(last.get('file'), 'gfs.t18z.pgrb2.0p25.f120');
  assert.equal(last.has('lev_surface'), false);
  assert.equal(last.get('lev_150_mb'), 'on');
  assert.equal(last.get('lev_925_mb'), 'on');
});

test('reject expired, mixed or incomplete wind snapshots before staging a preview', () => {
  const base = { source: 'noaa-ncep-gfs-0p25', runEpochMs: run };
  const validEpochs = Array.from({ length: 41 }, (_, i) => run + i * 3 * hour);
  const index = { ...base, validEpochs };
  const tiles = Object.fromEntries(Array.from({ length: 30 }, (_, i) =>
    [i + '_3', { ...base, slices: validEpochs.map(validEpochMs => ({ validEpochMs })) }]));
  const data = { index, tiles };
  validateSeries(data, run + 18 * hour);
  assert.throws(() => validateSeries(data, run - 1), /expired/);
  assert.throws(() => validateSeries(data, run + 18 * hour + 1), /expired/);
  tiles['1_3'].slices[8].validEpochMs += hour;
  assert.throws(() => validateSeries(data, run), /Invalid GFS tile/);
  delete tiles['1_3'];
  assert.throws(() => validateSeries(data, run), /Incomplete/);
});

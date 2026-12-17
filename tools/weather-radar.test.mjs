import assert from 'node:assert/strict';
import test from 'node:test';
import { loadRadarObservation } from '../functions/_lib/weather-radar.js';

const hamm = { latitude: 51.68, longitude: 7.82 };
const now = Date.parse('2026-12-16T13:26:00Z');
const timestamp = minute => '2026-12-16T13:' + minute + ':00+00:00';
const pixel = (minute, value, run = minute) => ({
  timestamp: timestamp(minute), source: 'RADARCOMP::RV::' + timestamp(run), precipitation_5: [[value]],
});
const data = radar => ({ bbox: [518, 386, 518, 386], latlon_position: { x: -.417, y: -.119 }, radar });

test('one local radar pixel, elapsed nowcasts excluded, newest measured five-minute total retained', async t => {
  const fetcher = t.mock.method(globalThis, 'fetch', async () => Response.json(data([
    pixel(25, 50, 20), pixel(20, 45), pixel(30, 55), pixel(15, 20),
  ])));
  assert.deepEqual(await loadRadarObservation(hamm, now), {
    source: 'dwd-radar', time: '2026-12-16T13:20:00.000Z',
    precipitationMm: .45, intervalSeconds: 300, resolutionMeters: 1000,
  });
  const [url, options] = fetcher.mock.calls[0].arguments;
  assert.equal(new URL(url).origin, 'https://api.brightsky.dev');
  assert.deepEqual(Object.fromEntries(new URL(url).searchParams), {
    lat: '51.68000', lon: '7.82000', distance: '0', format: 'plain',
    date: '2026-12-16T13:10:00.000Z', last_date: '2026-12-16T13:25:00.000Z',
  });
  assert.equal(options.redirect, 'manual');
  assert.equal(options.headers['Accept-Encoding'], 'gzip');
  assert.ok(options.signal instanceof AbortSignal);
});

test('dry pixel stays zero, missing, stale or invalid data never become dry observations', async t => {
  let payload = data([pixel(20, 0)]);
  t.mock.method(globalThis, 'fetch', async () => Response.json(payload));
  assert.equal((await loadRadarObservation(hamm, now)).precipitationMm, 0);
  const valid = data([pixel(20, 1)]);
  for (payload of [
    null, {}, data([]), data([pixel(10, 0)]), data([pixel(25, 1, 20)]), data([pixel(30, 1)]),
    data([pixel(21, 1)]), data([pixel(15, null)]), data([pixel(15, '0')]), data([pixel(15, -1)]),
    data([pixel(15, 4096)]), data([pixel(15, 65535)]), data([{ ...pixel(15, 0), source: 'unknown' }]),
    { ...valid, bbox: [518, 386, 519, 387] }, { ...valid, latlon_position: { x: 1.2, y: 1.5 } },
    data([{ ...pixel(20, 5), precipitation_5: [[5, 6]] }]),
  ]) assert.equal(await loadRadarObservation(hamm, now), null);
});

test('out-of-region or invalid coordinates skip fetch, errors and oversized responses fail closed', async t => {
  const fetcher = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  for (const point of [null, {}, { ...hamm, latitude: '51' }, { ...hamm, longitude: NaN }, { latitude: 51, longitude: -1 }]) {
    assert.equal(await loadRadarObservation(point, now), null);
  }
  assert.equal(fetcher.mock.callCount(), 0);
  assert.equal(await loadRadarObservation(hamm, now), null);
  const valid = data([pixel(20, 1)]);
  for (const response of [
    Response.json(valid, { status: 503 }), new Response(JSON.stringify(valid)),
    Response.json({ ...valid, padding: 'x'.repeat(8192) }),
    new Response('{', { headers: { 'Content-Type': 'application/json' } }),
  ]) {
    fetcher.mock.mockImplementation(async () => response);
    assert.equal(await loadRadarObservation(hamm, now), null);
  }
});

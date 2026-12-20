import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { packWeatherPlaces } from '../../tools/lib/weather-place-index.mjs';
import { findPlaces, nearestPlace } from '../_lib/weather-places.js';
import { onRequest } from './weather-places.js';

function localContext() {
  const request = new Request('https://local.test/api/weather-places?name=Leipzig&language=de');
  return { request, env: { ASSETS: { async fetch(input) {
    const url = new URL(input.url);
    assert.equal(url.origin, 'https://local.test');
    if (url.pathname.endsWith('.bin')) return new Response(null, { status: 404 });
    assert.match(url.pathname, /^\/assets\/data\/weather-places\/[rs][-0-9_]+\.json$/);
    assert.equal(url.search, '');
    const file = new URL('../..' + url.pathname, import.meta.url);
    return new Response(await readFile(file), { headers: { 'Content-Type': 'application/json' } });
  } } } };
}

test('GeoNames uses local buckets for accents, namesakes, Cyrillic and German postcodes', async () => {
  const context = localContext();
  for (const [query, name] of [['Leipzig', 'Leipzig'], ['Лейпциг', 'Leipzig'], ['Munchen', 'München'], ['04109', 'Leipzig']]) {
    const [city] = await findPlaces(context, query, 'de');
    assert.equal(city?.name, name, query);
    assert.equal(city.timezone, 'Europe/Berlin');
  }
  const matches = await findPlaces(context, 'Hamm', 'ru');
  assert.ok(matches.filter(p => p.name === 'Hamm').length >= 2);
  assert.equal(matches[0].countryCode, 'DE');
  assert.ok(Math.abs(matches[0].latitude - 51.68) < .02);
  const response = await onRequest(context);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  assert.equal((await response.json()).results[0].country_code, 'DE');
});

test('place resolution has no worldwide fallback to a German location', async () => {
  const context = localContext();
  for (const [latitude, longitude, expected] of [[51.68, 7.82, 'Europe/Berlin'], [40.72,-74, 'America/New_York'], [-33.87,151.21,'Australia/Sydney']]) {
    const p = await nearestPlace(context, { latitude, longitude }, 'en');
    assert.equal(p?.timezone, expected);
  }
  assert.equal(await nearestPlace(context, { latitude: 0, longitude: 0 }, 'de'), null);
});

test('packed GeoNames preserves alternate spellings, postal codes and reverse references', async t => {
  const root = await mkdtemp(join(tmpdir(), 'weather-places-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = join(root, 'packed');
  await mkdir(target);
  const row = ['Hamm', 51.68, 7.82, 'DE', 'NRW', 'Europe/Berlin', 180000, 'Хамм', 'Гамм'];
  const post = ['Leipzig', 51.34, 12.37, 'DE', 'Sachsen', 'Europe/Berlin', 0, '', '', '04109'];
  for (const [file, value] of Object.entries({ s237: row, s3: row, s255: post, r8_1: row })) {
    await writeFile(join(root, file + '.json'), JSON.stringify([value]));
  }
  packWeatherPlaces(root, root, target);
  const context = { request: new Request('https://local.test/api/weather'), env: { ASSETS: { async fetch(input) {
    const url = new URL(input.url);
    assert.equal(url.origin, 'https://local.test');
    assert.equal(url.search, '');
    assert.match(url.pathname, /^\/assets\/data\/weather-places\/(areas|[sr][-\d_]+)\.bin$/);
    return new Response(await readFile(join(target, url.pathname.split('/').pop())));
  } } } };
  const [picked] = await findPlaces(context, 'Hamm', 'de');
  assert.equal(picked.name, 'Hamm');
  assert.equal((await findPlaces(context, 'Хамм', 'ru'))[0].name, 'Хамм');
  assert.equal((await findPlaces(context, '04109', 'de'))[0].postcode, '04109');
  assert.deepEqual(await nearestPlace(context, { latitude: 51.69, longitude: 7.81 }, 'de'), picked);
});

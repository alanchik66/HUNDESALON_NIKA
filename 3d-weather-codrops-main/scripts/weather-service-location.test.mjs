import assert from 'node:assert/strict';
import { after, test } from 'node:test';

let respond;
const originalXHR = globalThis.XMLHttpRequest;
globalThis.XMLHttpRequest = class FixtureXHR {
  onloadend = null;
  open(_method, path) { this.url = new URL(path, 'https://weather.test'); }
  getAllResponseHeaders() { return 'Content-Type: application/json'; }
  send() {
    const [status, payload] = respond(this.url);
    this.status = status;
    this.responseText = JSON.stringify(payload);
    globalThis.queueMicrotask(() => this.onloadend());
  }
};

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
});
const { i: service } = await import('../src/weather-service.mjs');
after(() => {
  if (originalXHR) globalThis.XMLHttpRequest = originalXHR;
  else delete globalThis.XMLHttpRequest;
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else delete globalThis.localStorage;
});

test('local place search keeps namesakes, deduplicates entries and never sends input to a public geocoder', async () => {
  const calls = [];
  respond = url => {
    calls.push(url.origin + url.pathname);
    assert.equal(url.searchParams.get('lookup'), 'places');
    const city = { name: 'Hamm', country_code: 'DE', admin1: 'NRW', latitude: 51.68, longitude: 7.82, timezone: 'Europe/Berlin' };
    return [200, { results: [city, city, { ...city, latitude: 53.55, longitude: 10.05, admin1: 'Hamburg' }] }];
  };
  const rows = await service.searchLocations('Hamm', { locale: 'de' });
  assert.deepEqual(calls, ['https://weather.test/api/weather']);
  assert.deepEqual(rows.map(p => p.region), ['NRW', 'Hamburg']);
  assert.equal(rows[0].country, 'Deutschland');
});

test('place names and locale survive Ukrainian lookup', async () => {
  respond = url => {
    assert.equal(url.searchParams.get('language'), 'uk');
    return [200, { results: [{ name: 'Київ', country_code: 'UA', latitude: 50.45, longitude: 30.52, timezone: 'Europe/Kyiv' }] }];
  };
  const [place] = await service.searchLocations('Київ', { locale: 'uk' });
  assert.equal(place.name, 'Київ');
  assert.equal(place.timezone, 'Europe/Kyiv');
});

test('weather refresh and both cache paths preserve the latest selected identity for the same coordinates', async () => {
  storage.clear();
  const now = Date.now(), start = Math.floor(now / 86400000) * 86400000;
  const fixture = {
    location: { name: 'Provider district', region: 'Provider region', country: 'Provider country', tz_id: 'UTC' },
    current: { temp_c: 14, last_updated_epoch: Math.floor(now / 1000) },
    forecast: { forecastday: Array.from({ length: 5 }, (_, day) => ({
      date: new Date(start + day * 86400000).toISOString().slice(0, 10),
      day: { maxtemp_c: 15, mintemp_c: 9 },
    })) },
  };
  fixture.weatherMeta = {
    cloudCover: 88, skyProfile: 'thin-high', skyOpticalThickness: 0.4,
    satelliteClouds: { pixel: { time: new Date(now - 29 * 60000).toISOString() }, mask: { time: new Date(now - 90000).toISOString() } },
  };
  let requests = 0;
  respond = url => {
    assert.equal(url.pathname, '/api/weather');
    assert.equal(url.searchParams.has('timezone'), false, 'unlabelled timezone must be resolved from coordinates by the server');
    requests++;
    return [200, fixture];
  };
  const coords = { latitude: 52.005633, longitude: 23.742367 };
  const first = await service.getCurrentWeather({
    ...coords, name: 'First selection', region: 'First region', country: 'Belarus', countryCode: 'by',
  }, { locale: 'de', timezone: 'Europe/Berlin' });
  assert.deepEqual([first.location.name, first.location.country_code, first.location.tz_id], ['First selection', 'BY', 'UTC']);
  assert.equal([...storage.values()].some(value => value.includes('First selection')), false);

  const secondSelection = { ...coords, name: 'Second selection', countryCode: 'BY', timezone: 'Europe/Minsk' };
  const cached = await service.getCurrentWeather(secondSelection, { locale: 'de' });
  assert.equal(requests, 1);
  assert.equal(cached.fromCache, true);
  assert.deepEqual([cached.location.name, cached.location.region, cached.location.tz_id], ['Second selection', '', 'UTC']);
  assert.equal(cached.current.temp_c, fixture.current.temp_c);

  respond = url => {
    assert.equal(url.searchParams.get('timezone'), 'Europe/Minsk');
    return [404, { error: 'Offline fixture' }];
  };
  const offline = await service.getCurrentWeather(secondSelection, { locale: 'de', forceRefresh: true });
  assert.equal(offline.stale, true);
  assert.equal(storage.size, 0);
  const originalNow = Date.now;
  Date.now = () => now + 2 * 60000;
  try {
    const stale = await service.getCurrentWeather({ ...secondSelection, name: 'Latest selection' }, { locale: 'de', timezone: 'Europe/Berlin' });
    assert.equal(stale.weatherMeta.cloudCover, 88);
    assert.equal(stale.weatherMeta.skyOpticalThickness, undefined);
    assert.deepEqual(Object.keys(stale.weatherMeta.satelliteClouds), ['mask']);
    assert.equal(stale.stale, true);
    assert.equal(stale.location.name, 'Latest selection');
    assert.equal(stale.location.tz_id, 'UTC');
  } finally { Date.now = originalNow; }
  service.forgetLocation();
  await assert.rejects(service.getCurrentWeather(secondSelection, { locale: 'de' }));
});

test('a provider outage cannot activate a commercial or third-party fallback', async () => {
  const calls = [];
  respond = url => {
    calls.push(url);
    return [503, {}];
  };
  await assert.rejects(service.getCurrentWeather({ latitude: 51.681212, longitude: 7.820555, name: 'Hamm' }));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].origin + calls[0].pathname, 'https://weather.test/api/weather');
  assert.equal(calls[0].searchParams.get('location'), '51.68,7.82');
  assert.equal(storage.size, 0);
});

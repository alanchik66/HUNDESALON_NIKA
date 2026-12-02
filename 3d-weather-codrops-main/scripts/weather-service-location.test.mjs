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

function photon(osm_id, name, state, countrycode, coordinates, type = 'locality', osm_key = 'place') {
  return {
    properties: { osm_id, osm_type: 'N', name, state, country: 'Provider country', countrycode, type, osm_key },
    geometry: { coordinates },
  };
}

test('weather search shows the Sahara and genuine namesakes without provider duplicates or streets', async () => {
  const desert = photon(1, 'Sahara', 'Tamanrasset', 'DZ', [9.8, 22.25], 'other');
  desert.properties.osm_value = 'region';
  const settlement = photon(2, 'Сахара', 'Woblast Brest', 'BY', [23.7423667, 52.0056333]);
  // Distinct administrative records must not collapse even if their centroids round together.
  const distinct = photon(3, 'Сахара', 'Woblast Hrodna', 'BY', [23.7423668, 52.0056332]);
  const address = photon(4, 'Сахара', 'Oblast Kharkiv', 'UA', [36.23942, 50.00076], 'house', 'building');
  respond = url => {
    if (url.hostname === 'photon.komoot.io') {
      return [200, { features: url.searchParams.get('q') === 'Sahara' ? [desert, desert] : [settlement, distinct, address] }];
    }
    if (url.searchParams.get('name') === 'Sahara') {
      return [200, { results: [{ id: 5, name: 'Sahara', admin1: 'Comayagua', country_code: 'HN',
        latitude: 14.45, longitude: -87.63, feature_code: 'PPL' }] }];
    }
    return [200, url.hostname === 'nominatim.openstreetmap.org' ? [] : { results: [] }];
  };
  const results = await service.searchLocations('Сахара', { locale: 'de-DE' });
  assert.deepEqual(results.map(({ name, region, countryCode }) => [name, region, countryCode]), [
    ['Sahara', 'Tamanrasset', 'DZ'],
    ['Sahara', 'Comayagua', 'HN'],
    ['Sakhara', 'Woblast Brest', 'BY'],
    ['Sakhara', 'Woblast Hrodna', 'BY'],
  ]);
  assert.equal(results[0].country, 'Algerien');
  assert.equal(results[2].country, 'Belarus');
});

test('locale-aware weather search prefers provider translations and preserves Cyrillic choices', async () => {
  respond = url => {
    const language = url.searchParams.get('language');
    return [200, { results: url.hostname === 'geocoding-api.open-meteo.com' ? [{
      id: 20, latitude: 52.0056, longitude: 23.7424, country_code: 'BY',
      name: language === 'en' ? 'Znamenski' : 'Знаменскі',
      admin1: language === 'en' ? 'Brest Region' : 'Брэсцкая вобласць',
    }] : [] }];
  };
  const [german] = await service.searchLocations('Знаменскі', { locale: 'de' });
  const [ukrainian] = await service.searchLocations('Знаменскі', { locale: 'uk' });
  assert.deepEqual([german.name, german.region], ['Znamenski', 'Brest Region']);
  assert.equal(ukrainian.name, 'Знаменскі');
  assert.equal(service.formatPlaceName('Знаменскі сельскі Савет', 'de-DE', 'BY'), 'Znamenski selski Savet');
  assert.equal(service.formatPlaceName('Знаменскі сельскі Савет', 'ru', 'BY'), 'Знаменскі сельскі Савет');
});

test('weather refresh and both cache paths preserve the latest selected identity for the same coordinates', async () => {
  storage.clear();
  const now = Date.now(), start = Math.floor(now / 86400000) * 86400000;
  const fixture = {
    location: { name: 'Provider district', region: 'Provider region', country: 'Provider country', tz_id: 'UTC' },
    current: { temp_c: 14, last_updated_epoch: Math.floor(now / 1000) },
    forecast: { forecastday: Array.from({ length: 4 }, (_, day) => ({
      date: new Date(start + day * 86400000).toISOString().slice(0, 10),
      day: { maxtemp_c: 15, mintemp_c: 9 },
    })) },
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
  const stale = await service.getCurrentWeather({ ...secondSelection, name: 'Latest selection' }, { locale: 'de', forceRefresh: true, timezone: 'Europe/Berlin' });
  assert.equal(stale.stale, true);
  assert.equal(stale.location.name, 'Latest selection');
  assert.equal(stale.location.tz_id, 'UTC');
});

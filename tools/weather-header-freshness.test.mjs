import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
const interval = 5 * 60 * 1000;

function harness(names, options) {
  const context = vm.createContext(options);
  for (const name of names) {
    const declaration = source.match(new RegExp('  (?:async )?function ' + name + '\\([^\\n]*\\) \\{[\\s\\S]*?\\n  \\}'));
    assert.ok(declaration, name);
    vm.runInContext(declaration[0], context);
  }
  return context;
}

function readings() {
  let now = 1800000000000;
  const storageCalls = [];
  const storage = {
    getItem: key => { storageCalls.push(['read', key]); return null; },
    setItem: (key, value) => storageCalls.push(['write', key, value]),
    removeItem: key => storageCalls.push(['remove', key]),
  };
  const state = { lastUpdatedAt: now, weather: { current: { humidity: 0, pressure_mb: 1013.25 } } };
  const host = { dataset: { weatherLocation: '51.34,12.37' }, __weatherWidgetInstance: { getState: () => state } };
  const api = harness([
    'normalizeHeaderWeatherHumidityValue', 'getHeaderWeatherFiniteNumber', 'convertHeaderWeatherHpaToMmHg',
    'readHeaderWeatherReadingsCache', 'writeHeaderWeatherReadingsCache', 'hydrateHeaderWeatherReadingsFromCache',
  ], {
    Date: { now: () => now },
    HEADER_WEATHER_READINGS_CACHE_TTL: interval,
    getHeaderWeatherReadingsLocationKey: target => target.dataset.weatherLocation,
    isHeaderWeatherCoordinateSelectionApplied: target => target.dataset.weatherLocation === '51.34,12.37',
    formatHeaderWeatherPressureValue: (_host, pressure) => String(pressure),
    localStorage: storage, sessionStorage: storage, window: { localStorage: storage, sessionStorage: storage },
  });
  return { api, host, state, storageCalls, advance: ms => { now += ms; } };
}

test('repainting keeps the original expiry and readings never leave the mounted page', () => {
  const h = readings();
  const metrics = h.api.hydrateHeaderWeatherReadingsFromCache(h.host);
  assert.equal(metrics.humidity, '0%');
  assert.equal(metrics.pressureMmHg, 760);
  h.api.writeHeaderWeatherReadingsCache(h.host, metrics);
  const initial = h.api.readHeaderWeatherReadingsCache(h.host);
  assert.equal(initial.updatedAt, h.state.lastUpdatedAt);
  assert.equal(initial.expiresAt, h.state.lastUpdatedAt + interval);
  h.advance(interval - 1);
  h.api.writeHeaderWeatherReadingsCache(h.host, metrics);
  assert.equal(h.api.readHeaderWeatherReadingsCache(h.host), initial);
  assert.equal(h.api.readHeaderWeatherReadingsCache(h.host).humidity, '0%');
  const cold = { dataset: { ...h.host.dataset } };
  assert.equal(h.api.readHeaderWeatherReadingsCache(cold), null);
  assert.equal(h.api.hydrateHeaderWeatherReadingsFromCache(cold), null);
  h.advance(1);
  for (const target of [h.host, cold, { dataset: { ...h.host.dataset } }]) {
    assert.equal(h.api.readHeaderWeatherReadingsCache(target), null);
  }
  h.api.writeHeaderWeatherReadingsCache(h.host, metrics);
  assert.equal(h.api.readHeaderWeatherReadingsCache(h.host), null);
  assert.deepEqual(h.storageCalls, []);
});

test('only a new successful observation can restart the in-memory cache lifetime', () => {
  const h = readings();
  const metrics = h.api.hydrateHeaderWeatherReadingsFromCache(h.host);
  h.api.writeHeaderWeatherReadingsCache(h.host, metrics);
  h.advance(interval);
  h.state.lastUpdatedAt += interval;
  h.state.weather.stale = true;
  h.api.writeHeaderWeatherReadingsCache(h.host, metrics);
  assert.equal(h.api.readHeaderWeatherReadingsCache(h.host), null);
  h.state.weather.stale = false;
  h.state.weather.current.humidity = 67;
  h.api.writeHeaderWeatherReadingsCache(h.host, h.api.hydrateHeaderWeatherReadingsFromCache(h.host));
  assert.equal(h.api.readHeaderWeatherReadingsCache(h.host).humidity, '67%');
  h.advance(interval);
  assert.equal(h.api.readHeaderWeatherReadingsCache(h.host), null);
  assert.deepEqual(h.storageCalls, []);
});

test('missing values and a changed location cannot reuse humidity or pressure from the previous observation', () => {
  const { api, host, state } = readings();
  api.writeHeaderWeatherReadingsCache(host, api.hydrateHeaderWeatherReadingsFromCache(host));
  state.weather = { current: { humidity: null, pressure_mb: null } };
  api.hydrateHeaderWeatherReadingsFromCache(host);
  assert.equal(host.__weatherHumidityValue, null);
  assert.equal(host.__weatherPressureMmHg, null);
  host.dataset.weatherLocation = '48.85,2.35';
  state.weather = { current: { humidity: 71, pressure_mb: 1000 } };
  api.hydrateHeaderWeatherReadingsFromCache(host);
  assert.equal(host.__weatherHumidityValue, null);
  assert.equal(host.__weatherPressureMmHg, null);
  assert.equal(api.readHeaderWeatherReadingsCache(host), null);
});

test('overdue weather on resume coalesces without permission queries or location acquisition', async () => {
  const now = 1800000000000;
  let complete;
  const pending = new Promise(resolve => { complete = resolve; });
  const calls = [];
  const host = { isConnected: true, dataset: { weatherMounted: 'true', weatherDataUpdatedAt: String(now - interval) } };
  const api = harness(['refreshHeaderWeatherLifecycle'], {
    Date: { now: () => now }, document: { hidden: false },
    navigator: {
      onLine: true, permissions: { query: () => calls.push('permission') },
      geolocation: { getCurrentPosition: () => calls.push('gps'), watchPosition: () => calls.push('watch') },
    },
    HEADER_WEATHER_WIDGET_REFRESH_INTERVAL: interval,
    parseHeaderWeatherCoordinates: () => null,
    refreshHeaderWeatherWidgetData: () => { calls.push('weather'); return pending; },
  });
  const resume = api.refreshHeaderWeatherLifecycle(host);
  const online = api.refreshHeaderWeatherLifecycle(host);
  assert.deepEqual(calls, ['weather']);
  complete(true);
  assert.deepEqual(await Promise.all([resume, online]), [true, true]);
  assert.deepEqual(calls, ['weather']);
  assert.equal(host.__weatherLifecyclePromise, null);
});

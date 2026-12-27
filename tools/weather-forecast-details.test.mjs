import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeBrightSkyCurrent, onRequest as weatherApi } from '../functions/api/weather.js';
import { buildForecastSlots, forecastSlotForPeriod, buildForecastHourEntries, forecastSlotForHour, hasCompleteForecast, renderWeatherForecastTile, createWeatherController, resolveForecastSceneMeta, describeWeatherWind } from '../3d-weather-codrops-main/src/weather-lifecycle.mjs';

const sourceDirectory = new URL('../3d-weather-codrops-main/src/', import.meta.url);
const readSource = name => readFile(new URL(name, sourceDirectory), 'utf8');

test('current weather metadata works behind the personal preview session', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const declaration = source.match(/  async function fetchHeaderWeatherCurrent\([^)]*\) \{[\s\S]*?\n  \}/)[0];
  const initialize = new Function('environment', `
    const { window, fetch, URL, HEADER_WEATHER_CURRENT_ENDPOINT, resolveHeaderWeatherTimeZone, normalizeHeaderWeatherTimeZone,
      getHeaderWeatherPressureLang, getHeaderWeatherTimestampMs, getHeaderWeatherNowMs,
      getHeaderWeatherFiniteNumber } = environment;
    ${declaration}
    return fetchHeaderWeatherCurrent;
  `);
  const requests = [];
  const metadata = { temperature: 5, pressureMsl: 1031.4 };
  const getCurrent = initialize({
    window: { location: { origin: 'https://preview.example' } },
    URL, HEADER_WEATHER_CURRENT_ENDPOINT: '/api/weather',
    resolveHeaderWeatherTimeZone: () => 'Europe/Berlin',
    normalizeHeaderWeatherTimeZone: value => value || null,
    getHeaderWeatherPressureLang: () => 'ru',
    getHeaderWeatherTimestampMs: () => null,
    getHeaderWeatherNowMs: () => 123456,
    getHeaderWeatherFiniteNumber: value => Number.isFinite(value) ? value : null,
    fetch: async (url, options) => {
      requests.push({ url: new URL(url), options });
      const authenticated = options.credentials === 'same-origin';
      return { ok: authenticated, status: authenticated ? 200 : 403, json: async () => ({ weatherMeta: metadata }) };
    },
  });
  const result = await getCurrent({}, { latitude: 51.3397, longitude: 12.3731 });
  assert.equal(result.temperature, 5);
  assert.equal(result.pressureMsl, 1031.4);
  assert.equal(result.latitude, 51.3397);
  assert.equal(requests[0].url.origin, 'https://preview.example');
  assert.equal(requests[0].url.pathname, '/api/weather');
  assert.equal(requests[0].url.searchParams.get('lang'), 'ru');
  assert.equal(requests[0].url.searchParams.get('timezone'), 'auto');
  assert.equal(requests[0].options.cache, 'no-store');
});

function binding(source, name, nextName) {
  const startMarker = `  ${name} = `;
  const start = source.indexOf(startMarker);
  const end = source.indexOf(`,\n  ${nextName} = `, start);
  assert.ok(start >= 0 && end > start, `Cannot find ${name}`);
  return source.slice(start + startMarker.length, end);
}

function weatherStatistics(source) {
  const marker = '  weatherStatistics = ';
  const start = source.indexOf(marker);
  const end = source.indexOf(';\nfunction WeatherApp(', start);
  assert.ok(start >= 0 && end > start);
  return new Function('describeWeatherWind', `return (${source.slice(start + marker.length, end)});`)(describeWeatherWind);
}

test('a transient reverse-geocoder failure cannot cache coordinates as a permanently resolved location', async () => {
  const source = await readSource('weather-service.mjs'), cache = new Map();
  let requests = 0;
  const location = { latitude: 51.21, longitude: 6.77 };
  const address = { ...location, name: 'Benrath', region: 'Düsseldorf', country: 'Deutschland' };
  const reverse = new Function('Z', 'Mn', 'Sn', 'Ln', 'In', `return (${binding(source, '$', '_searchAliasMap')});`)(
    value => value, (point, locale) => `${locale}:${point.latitude},${point.longitude}`, cache,
    async () => { if (++requests === 1) throw Error('temporary provider failure'); return address; },
    async () => null
  );
  const fallback = await reverse(location, 'ru');
  assert.equal(fallback.name, '51.2100, 6.7700');
  assert.equal(cache.size, 0, 'an unresolved numerical fallback must remain retryable');
  assert.equal((await reverse(location, 'ru')).name, 'Benrath');
  assert.equal(requests, 2);
  assert.equal((await reverse(location, 'ru')).name, 'Benrath');
  assert.equal(requests, 2, 'successfully resolved locations keep their existing positive cache');
});

test('an empty reverse address remains unresolved and can recover on the next lookup', async () => {
  const source = await readSource('weather-service.mjs'), cache = new Map();
  let requests = 0;
  const firstText = (...values) => values.find(value => typeof value === 'string' && value.trim()) || '';
  const lookup = new Function('Z', 'axios', '_n', 'Q', `return (${binding(source, 'Ln', '$')});`)(
    value => value,
    { get: async () => ({ data: { address: ++requests === 1 ? {} : { city: 'Düsseldorf', suburb: 'Benrath', country: 'Deutschland' } } }) },
    '/reverse-geocode', firstText
  );
  const reverse = new Function('Z', 'Mn', 'Sn', 'Ln', 'In', `return (${binding(source, '$', '_searchAliasMap')});`)(
    value => value, (point, locale) => `${locale}:${point.latitude},${point.longitude}`, cache, lookup, async () => null
  );
  const point = { latitude: 51.21, longitude: 6.77 };
  assert.equal((await reverse(point, 'de')).name, '51.2100, 6.7700');
  assert.equal(cache.size, 0);
  assert.equal((await reverse(point, 'de')).name, 'Benrath');
  assert.equal(requests, 2);
});

async function dwdResponse(t, hours, { current = {}, requests = [] } = {}) {
  const timestamp = '2026-11-04T12:00:00Z';
  t.mock.method(Date, 'now', () => Date.parse(timestamp));
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input.url || input);
    requests.push(url);
    if (url.origin !== 'https://api.brightsky.dev') return new Response(null, { status: 503 });
    if (url.pathname === '/current_weather') {
      return Response.json({ weather: { timestamp, icon: 'clear-day', temperature: 5, ...current } });
    }
    if (url.pathname === '/weather') return Response.json({ weather: hours });
    return new Response(null, { status: 404 });
  });
  const request = new Request('https://site.test/api/weather?location=51.34,12.37&timezone=Europe/Berlin');
  const response = await weatherApi({ request });
  assert.equal(response.status, 200);
  return response.json();
}

test('DWD requests today and four future local dates and excludes a sixth date', async t => {
  const requests = [];
  const hours = Array.from({ length: 6 }, (_, index) => ({
    timestamp: new Date(Date.UTC(2026, 10, 4 + index, 12)).toISOString(),
    temperature: index, icon: 'clear-day',
  }));
  const result = await dwdResponse(t, hours, { requests });
  const query = requests.find(url => url.pathname === '/weather').searchParams;
  assert.equal(query.get('units'), 'dwd');
  assert.equal(query.get('tz'), 'Europe/Berlin');
  assert.equal(query.get('date'), '2026-11-04');
  assert.equal(query.get('last_date'), '2026-11-09');
  assert.equal(result.provider.forecast, 'DWD via Bright Sky');
  assert.equal(result.forecastStatus, 'complete');
  assert.equal(hasCompleteForecast(result, Date.now()), true);
  assert.deepEqual(result.forecast.forecastday.map(day => day.date),
    ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']);
});

test('DWD precipitation keeps the shortest valid window and converts only measured totals to hourly rates', () => {
  const timestamp = '2026-11-04T12:00:00Z';
  for (const [totals, amount, interval, rate] of [
    [{ precipitation_10: 0.5, precipitation_30: 2, precipitation_60: 5 }, 0.5, 600, 3],
    [{ precipitation_10: 0, precipitation_30: 1 }, 0, 600, 0],
    [{ precipitation_10: -1, precipitation_30: 2 }, 2, 1800, 4],
    [{ precipitation_10: null, precipitation_60: 5 }, 5, 3600, 5],
    [{ precipitation_10: '', precipitation_30: -1 }, null, null, null],
  ]) {
    const meta = normalizeBrightSkyCurrent({ weather: { timestamp, temperature: 5, icon: 'rain', ...totals } },
      { latitude: 51.34, longitude: 12.37 }, 'Europe/Berlin', Date.parse(timestamp));
    assert.deepEqual([meta.precipitation, meta.precipitationIntervalSeconds, meta.precipitationRateMmPerHour],
      [amount, interval, rate]);
  }
});

test('DWD keeps optional current readings unknown and never copies current visibility into a forecast', async t => {
  const result = await dwdResponse(t, [
    { timestamp: '2026-11-04T12:00:00Z', temperature: 4, icon: 'rain' },
    { timestamp: '2026-11-05T12:00:00Z', temperature: 6, visibility: 0, wind_gust_speed: 0, icon: 'fog' },
  ], { current: { visibility: 7800 } });
  assert.equal(result.current.vis_km, 7.8);
  for (const field of ['humidity', 'pressure_mb', 'wind_kph', 'gust_kph', 'cloud']) {
    assert.equal(result.current[field], null, field);
  }
  const [today, tomorrow] = result.forecast.forecastday;
  assert.equal(today.day.avgvis_km, null);
  assert.equal(today.hour[0].vis_km, null);
  assert.equal(today.day.gust_kph, null);
  assert.equal(tomorrow.day.avgvis_km, 0);
  assert.equal(tomorrow.hour[0].vis_km, 0);
  assert.equal(tomorrow.day.gust_kph, 0);
});

test('standalone scene forecast projection uses real feels-like and visibility readings or leaves them unavailable', async () => {
  const source = await readSource('scene.mjs');
  const marker = '      g = (t, n) => {';
  const start = source.indexOf(marker);
  const end = source.indexOf(';\n    React.useEffect(', start);
  assert.ok(start >= 0 && end > start);
  const portalStart = source.indexOf('function forecastPortalWeather(');
  const portalEnd = source.indexOf('\n\nvar ForecastPortal', portalStart);
  assert.ok(portalStart >= 0 && portalEnd > portalStart);
  const portal = new Function('forecastSlotForPeriod', 'resolveForecastSceneMeta',
    `${source.slice(portalStart, portalEnd)}; return forecastPortalWeather;`)(forecastSlotForPeriod, resolveForecastSceneMeta);
  let projected;
  const project = new Function('s', 'u', 'i', 'p', 'o', 'e', 'forecastPortalWeather', `return (${source.slice(start + '      g = '.length, end)});`)(
    false, () => {}, null, value => { projected = value; }, null, { location: { name: 'Leipzig' } }, portal
  );
  const day = { date: '2026-11-18', day: { maxtemp_c: 9, maxtemp_f: 48.2, condition: { code: 1000 } } };
  project(true, day);
  for (const key of ['feelslike_c', 'feelslike_f', 'vis_km', 'vis_miles']) assert.equal(projected.current[key], null, key);
  project(true, { ...day, day: { ...day.day, feelslike_c: 0, feelslike_f: 32, avgvis_km: 0, avgvis_miles: 0 } });
  assert.deepEqual([projected.current.feelslike_c, projected.current.feelslike_f, projected.current.vis_km, projected.current.vis_miles], [0, 32, 0, 0]);
});

test('a measured forecast period cannot inherit optional details from a different period or the whole day', () => {
  const slot = { available: true, date: '2026-11-18', day: {
    maxtemp_c: 10, mintemp_c: 2, feelslike_c: 9, feelslike_f: 48.2, avghumidity: 70,
    pressure_mb: 1010, pressure_in: 29.8, avgvis_km: 20, avgvis_miles: 12.4, gust_kph: 35, gust_mph: 21.7, maxwind_kph: 15, maxwind_mph: 9.3,
    periods: { night: { temp_c: 2, temp_f: 35.6, condition: { code: 1000 } } },
  } };
  const original = structuredClone(slot);
  const night = forecastSlotForPeriod(slot, 'night');
  for (const key of ['feelslike_c', 'feelslike_f', 'avghumidity', 'pressure_mb', 'pressure_in', 'avgvis_km', 'avgvis_miles', 'gust_kph', 'gust_mph', 'maxwind_kph', 'maxwind_mph']) {
    assert.equal(night.day[key], null, key);
  }
  assert.equal(night.day.temp_c, 2);
  assert.deepEqual(slot, original);
});

test('a missing forecast period never presents whole-day details as nighttime or daytime measurements', () => {
  const day = { maxtemp_c: 10, mintemp_c: 2, avghumidity: 70, pressure_mb: 1010, gust_kph: 35, maxwind_kph: 15, avgvis_km: 20, feelslike_c: 9 };
  for (const [period, periods] of [['night', { day: { temp_c: 10 } }], ['day', { night: { temp_c: 2 } }], ['night', undefined]]) {
    const slot = { available: true, date: '2026-11-18', day: { ...day, periods } };
    const selected = forecastSlotForPeriod(slot, period);
    for (const key of ['avghumidity', 'pressure_mb', 'gust_kph', 'maxwind_kph', 'avgvis_km', 'feelslike_c']) assert.equal(selected.day[key], null, `${period}: ${key}`);
  }
  const legacyDay = forecastSlotForPeriod({ available: true, date: '2026-11-18', day }, 'day');
  assert.equal(legacyDay.day.pressure_mb, 1010, 'daily-only payloads remain usable in their default daily view');
  assert.equal(legacyDay.day.gust_kph, 35);
});

for (const file of ['header-preview.mjs', 'header-dropdown.mjs', 'widget.mjs']) {
  test(`${file} keeps explicit hail and mainly clear labels in all four locales`, async () => {
    const source = await readSource(file);
    const translate = new Function('conditionCodeLabels', 'conditionTextLabels', `return (${binding(source, 'translateCondition', 'weatherForForecastDay')});`)(
      new Function(`return (${binding(source, 'conditionCodeLabels', 'conditionTextLabels')});`)(),
      new Function(`return (${binding(source, 'conditionTextLabels', 'localeTags')});`)()
    );
    for (const [locale, hail, storm, mainlyClear] of [
      ['ru', 'Гроза с градом', 'Гроза', 'Преимущественно ясно'], ['uk', 'Гроза з градом', 'Гроза', 'Переважно ясно'],
      ['de', 'Gewitter mit Hagel', 'Gewitter', 'Meist klar'], ['en', 'Thunderstorm with hail', 'Thunderstorm', 'Mainly clear'],
    ]) {
      for (const code of [1273, 1276, null]) {
        assert.equal(translate({ code, text: '  Thunderstorm WITH Hail  ' }, locale), hail);
      }
      assert.equal(translate({ code: 1273, text: 'Thunderstorm' }, locale), storm);
      assert.equal(translate({ code: 1000, text: 'Mainly clear' }, locale), mainlyClear);
      const blizzard = { ru: 'Метель', uk: 'Хуртовина', de: 'Schneesturm', en: 'Blizzard' }[locale];
      assert.equal(translate({ code: 1117 }, locale), blizzard);
      assert.equal(translate({ text: 'Blizzard' }, locale), blizzard);
      assert.equal(translate(null, locale), '');
    }
  });
}

test('DWD skips undated and missing-temperature samples while preserving measured zero', async t => {
  const malformed = [null, undefined, '', ' ', [], {}, false, NaN, Infinity];
  const hours = malformed.map(temperature => ({ timestamp: '2026-11-05T12:00:00Z', temperature }));
  hours.push({ temperature: 42, icon: 'rain' }, { timestamp: '2026-11-06T12:00:00Z', temperature: 0 });
  const result = await dwdResponse(t, hours);
  assert.equal(result.forecastStatus, 'partial');
  assert.equal(hasCompleteForecast(result, Date.now()), false);
  assert.deepEqual(result.forecast.forecastday.map(day => day.date), ['2026-11-06']);
  const [{ day, hour }] = result.forecast.forecastday;
  assert.equal(day.maxtemp_c, 0);
  assert.equal(day.mintemp_c, 0);
  assert.equal(hour[0].temp_c, 0);
  assert.equal(hour[0].condition, null, 'a missing hourly condition stays unknown');
});

const forecastDay = (date, maximum = 10, minimum = 5) => ({
  date, day: { maxtemp_c: maximum, mintemp_c: minimum, condition: { text: `Weather for ${date}` } },
});

test('forecast slots keep four dated positions without inventing unavailable weather', () => {
  const actual = forecastDay('2026-11-05', 0, -2);
  const data = { current: { temp_c: 8 }, location: { tz_id: 'Europe/Berlin' }, forecast: { forecastday: [actual] } };
  const original = structuredClone(data);
  const slots = buildForecastSlots(data, Date.parse('2026-11-04T12:00:00Z'));
  assert.deepEqual(slots.map(day => day.date), ['2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']);
  assert.equal(slots[0].available, true, 'actual zero degrees remains valid');
  assert.equal(slots[0].day, actual.day, 'actual forecast details are retained');
  assert.deepEqual(slots.slice(1), slots.slice(1).map(({ date }) => ({ date, available: false })));
  assert.deepEqual(data, original, 'render slots must not pad or alter the provider payload');
  assert.equal(data.forecast.forecastday.length, 1);
  for (const forecast of [undefined, { forecastday: [] }, { forecastday: null }]) {
    const empty = buildForecastSlots({ ...data, forecast }, Date.parse('2026-11-04T12:00:00Z'));
    assert.equal(empty.length, 4);
    assert.ok(empty.every(day => day.available === false && !('day' in day)));
  }
  assert.deepEqual(buildForecastSlots(null), []);
  assert.deepEqual(buildForecastSlots({ forecast: data.forecast }), [], 'no forecast UI before current weather exists');
});

test('forecast slots validate temperatures and dates, deduplicate and order actual days', () => {
  const fourth = forecastDay('2026-11-07', 13, 4);
  const first = forecastDay('2026-11-04', 9, 0);
  const second = forecastDay('2026-11-05', '11', '-1');
  const data = { current: {}, location: { localtime: '2026-11-03 23:55' }, forecast: { forecastday: [
    fourth, forecastDay('2026-11-04', null), first, forecastDay('2026-11-04', 99),
    forecastDay('2026-11-03'), forecastDay('2026-11-08'), forecastDay('2026-02-30'),
    forecastDay('2026-11-06', ''), forecastDay('2026-11-06', Infinity),
    forecastDay('2026-11-06', NaN), forecastDay('2026-11-06', true),
    forecastDay('2026-11-06', []), forecastDay('2026-11-06', {}),
    { ...forecastDay('2026-11-06'), available: false }, second,
  ] } };
  const original = structuredClone(data);
  const slots = buildForecastSlots(data, Date.parse('2026-11-05T08:00:00Z'));
  assert.deepEqual(slots.map(day => day.date), ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
  assert.equal(new Set(slots.map(day => day.date)).size, 4);
  assert.equal(slots[0].day, first.day, 'first valid duplicate wins');
  assert.equal(slots[1].day, second.day);
  assert.deepEqual(slots[2], { date: '2026-11-06', available: false });
  assert.equal(slots[3].day, fourth.day);
  assert.deepEqual(data, original);
});

test('forecast dates follow the location timezone across midnight, DST and leap days', () => {
  const slotsAt = (timeZone, time, localtime = '2026-01-01 00:00') => buildForecastSlots({
    current: {}, location: { tz_id: timeZone, localtime }, forecast: { forecastday: [] },
  }, Date.parse(time)).map(day => day.date);
  assert.deepEqual(slotsAt('Europe/Berlin', '2026-11-04T22:59:59Z'), ['2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']);
  assert.deepEqual(slotsAt('Europe/Berlin', '2026-11-04T23:00:00Z'), ['2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09']);
  assert.deepEqual(slotsAt('Europe/Berlin', '2026-03-28T23:30:00Z'), ['2026-03-30', '2026-03-31', '2026-04-01', '2026-04-02']);
  assert.deepEqual(slotsAt('Europe/Berlin', '2026-10-24T22:30:00Z'), ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29']);
  assert.deepEqual(slotsAt('UTC', '2028-02-28T23:30:00Z'), ['2028-02-29', '2028-03-01', '2028-03-02', '2028-03-03']);
  assert.deepEqual(slotsAt('Europe/Berlin', '2026-12-31T12:00:00Z'), ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']);
  assert.equal(slotsAt('Pacific/Kiritimati', '2026-11-04T10:30:00Z')[0], '2026-11-06');
  assert.equal(slotsAt('America/Los_Angeles', '2026-11-04T10:30:00Z')[0], '2026-11-05');
  assert.equal(slotsAt('Invalid/Zone', '2026-11-04T10:30:00Z', '2026-11-03 23:59')[0], '2026-11-04');
  assert.equal(slotsAt(null, '2026-11-04T10:30:00Z', '2026-02-30 23:59')[0], '2026-11-05');
});

test('complete forecasts require today and four actual future days covering the location calendar', () => {
  const now = Date.parse('2026-11-04T12:00:00Z');
  const days = ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'].map(date => forecastDay(date));
  const data = { current: {}, location: { tz_id: 'Europe/Berlin' }, forecast: { forecastday: days } };
  assert.equal(hasCompleteForecast(data, now), true);
  assert.equal(hasCompleteForecast({ ...data, forecast: { forecastday: [...days].reverse() } }, now), true);
  assert.equal(hasCompleteForecast({ ...data, forecast: { forecastday: [days[0], days[0], days[1], days[2], days[3]] } }, now), false);
  assert.equal(hasCompleteForecast({ ...data, forecast: { forecastday: days.slice(0, 4) } }, now), false);
  assert.equal(hasCompleteForecast(data, Date.parse('2026-11-04T23:00:00Z')), false, 'a newly missing fourth local date invalidates completeness at midnight');
  assert.equal(hasCompleteForecast(null, now), false);
  assert.equal(hasCompleteForecast({ forecast: data.forecast }, now), false);
});

test('a partial forecast preserves current weather and retries once per 30 seconds until complete', async () => {
  const now = Date.parse('2026-11-04T12:00:00Z');
  const days = ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'].map(date => forecastDay(date));
  const partial = { current: { temp_c: 8 }, location: { tz_id: 'Europe/Berlin' }, forecast: { forecastday: days.slice(0, 1) } };
  const complete = { ...partial, current: { temp_c: 9 }, forecast: { forecastday: days } };
  const timers = new Map();
  let nextTimer = 0;
  let calls = 0;
  const controller = createWeatherController({
    initialLocation: 'Location', now: () => now,
    service: { getCurrentWeather: async () => (++calls < 3 ? partial : complete) },
    schedule: (callback, delay) => { timers.set(++nextTimer, { callback, delay }); return nextTimer; },
    cancelSchedule: id => timers.delete(id),
  });
  const tick = async () => { for (let turn = 0; turn < 8; turn += 1) await Promise.resolve(); };
  try {
    assert.equal(await controller.refresh(), partial);
    assert.equal(controller.getState().weather, partial);
    assert.equal(controller.getState().error, null, 'missing forecast days are not a current weather failure');
    for (let retry = 0; retry < 2; retry += 1) {
      assert.equal(timers.size, 1, 'at most one retry is scheduled');
      const [id, timer] = [...timers][0];
      assert.equal(timer.delay, 30000);
      timers.delete(id);
      timer.callback();
      await tick();
      assert.equal(calls, retry + 2);
    }
    assert.equal(controller.getState().weather, complete);
    assert.equal(timers.size, 0, 'complete forecasts keep the existing normal refresh schedule');
  } finally { controller.dispose(); }
});

test('partial retry cleanup rejects old location callbacks and follows request, cancel and dispose', async () => {
  const now = Date.parse('2026-11-04T12:00:00Z');
  const timers = new Map();
  let nextTimer = 0;
  let calls = 0;
  const controller = createWeatherController({
    initialLocation: 'A', now: () => now,
    service: {
      getCurrentWeather: async location => {
        calls += 1;
        return { current: {}, location: { name: location, tz_id: 'UTC' }, forecast: { forecastday: [] } };
      },
      getCurrentLocation: async () => 'C',
    },
    schedule: (callback, delay) => { timers.set(++nextTimer, { callback, delay }); return nextTimer; },
    cancelSchedule: id => timers.delete(id),
  });
  try {
    await controller.refresh();
    const stale = [...timers.values()][0].callback;
    const moving = controller.setLocation('B');
    assert.equal(timers.size, 0, 'new requests clear the old retry immediately');
    await moving;
    stale();
    assert.equal(calls, 2, 'an already queued callback cannot return to the previous location');
    assert.equal(timers.size, 1, 'an old callback must not erase the new timer ownership');
    controller.cancel();
    assert.equal(timers.size, 0);
    await controller.refresh();
    assert.equal(timers.size, 1);
    const locating = controller.currentLocation();
    assert.equal(timers.size, 0, 'starting device geolocation clears the selected place retry');
    await locating;
    assert.equal(controller.getState().weather.location.name, 'C');
    const disposed = [...timers.values()][0].callback;
    controller.dispose();
    assert.equal(timers.size, 0);
    disposed();
    assert.equal(calls, 4, 'disposed controllers cannot fetch from a queued retry');
  } finally { controller.dispose(); }
});

function createForecastCardsRenderer(source) {
  const start = source.indexOf('                        ae.map(');
  const end = source.indexOf('\n                      ],', start);
  assert.ok(start >= 0 && end > start, 'forecast card rendering must be present');
  const render = new Function(
    'ae', 'B', 'V', 'U', 'u', 'jsxRuntime', 'formatForecastDate', 'translateCondition',
    'forecastPeriods', 'forecastSlotForPeriod', 'renderWeatherForecastTile', 'setForecastPeriods', 'd', 'panelSceneReady',
    'hourlySlot',
    `return (${source.slice(start, end).trim().replace(/,$/, '')});`
  );
  const jsx = (type, props, key) => ({ type, props, key });
  return ({ slots, selection = null, select, copy, locale, formatDate, translate, data,
    periods = {}, setPeriods = () => {}, hourlySlot = null }) => render(
    slots, selection, select, copy, locale, { jsx, jsxs: jsx }, formatDate, translate,
    periods, forecastSlotForPeriod, renderWeatherForecastTile, setPeriods, data, true, hourlySlot
  );
}

function clickForecastButton(button) {
  if (!button.props.disabled) button.props.onClick();
}


for (const filename of ['widget.mjs', 'header-preview.mjs', 'header-dropdown.mjs']) {
  test(`${filename}: the fourth forecast tile selects its own date and weather`, async () => {
    const source = await readSource(filename);
    const selection = source.match(/\bforecastWindow = [\s\S]*?\r?\n    Q = [^\n]+,/);
    assert.ok(selection, 'forecast selection must resolve the stored calendar date');
    const select = new Function('buildForecastSlots', 'forecastSlotForPeriod', 'buildForecastHourEntries', 'forecastSlotForHour', 'React',
      'd', 'forecastDate', 'renderTimeMs', 'forecastPeriods', 'forecastHourTime',
      `const now = () => renderTimeMs; const ${selection[0].slice(0, -1)}; return { days: ae, selected: Q, hourEntries };`)
      .bind(null, buildForecastSlots, forecastSlotForPeriod, buildForecastHourEntries, forecastSlotForHour, { useMemo: callback => callback() });
    const forecastDay = new Function('resolveForecastSceneMeta',
      `return (${binding(source, 'weatherForForecastDay', 'weatherStatistics')});`)(resolveForecastSceneMeta);
    const dates = ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'];
    const data = {
      current: { temp_c: 8, pressure_mb: 1013.25 },
      location: { name: 'Leipzig', localtime: '2026-11-03 06:37', tz_id: 'Europe/Berlin' },
      forecast: { forecastday: dates.map((date, index) => ({
        date, day: { maxtemp_c: 10 + index, mintemp_c: 5 + index, condition: { text: `Day ${index}` },
          periods: { night: { temp_c: 5 + index, condition: { text: `Night ${index}` } } } },
      })) },
    };
    const now = Date.parse('2026-11-03T12:00:00Z');
    const nextDay = Date.parse('2026-11-03T23:00:00Z');
    const hour = Date.parse('2026-11-03T13:00:00Z');
    data.forecast.forecastday[0].hour = [{ appearanceTimeMs: hour, temp_c: 6, is_day: 1 }];
    const todayHour = select(data, null, now, {}, hour);
    assert.equal(todayHour.selected.forecastHour.timeMs, hour);
    assert.equal(todayHour.selected.date, dates[0]);
    assert.ok(todayHour.days.every(slot => slot.date !== dates[0]));
    assert.equal(select(data, dates[0], now, {}).selected, null, 'today is only on the hourly ruler');
    const { days, selected } = select(data, dates[4], now, {});
    assert.deepEqual(days.map(day => day.date), dates.slice(1));
    assert.equal(selected.date, '2026-11-07');
    const selectedWeather = forecastDay(data, selected);
    assert.equal(selectedWeather.location.localtime, '2026-11-07 12:00');
    assert.equal(selectedWeather.current.temp_c, 14);
    assert.equal(selectedWeather.current.condition.text, 'Day 4');
    const night = forecastDay(data, select(data, dates[4], now, { [dates[4]]: 'night' }).selected);
    assert.equal(night.location.localtime, '2026-11-07 00:00');
    assert.equal(night.current.temp_c, 9);
    assert.equal(night.current.condition.text, 'Night 4');
    assert.equal(select(data, dates[4], nextDay, {}).selected.date, dates[4], 'a new local day cannot shift the selected date');
    assert.equal(select(data, dates[1], nextDay, {}).selected, null, 'an expired selection returns to current weather');
    assert.equal(select(data, null, now, {}).selected, null);
    assert.equal(forecastDay(data, null), data, 'current weather remains available');
    const partial = { ...data, forecast: { forecastday: data.forecast.forecastday.slice(0, 3) } };
    const incomplete = select(partial, dates[4], now, {});
    assert.equal(incomplete.days.length, 4);
    assert.deepEqual(incomplete.days[3], { date: '2026-11-07', available: false, period: 'day', clockPhase: 'day' });
    assert.equal(incomplete.selected, null, 'a missing forecast must not be selected for details');
    assert.equal(forecastDay(partial, incomplete.days[3]), partial, 'placeholder selection keeps current details');
    assert.equal(partial.forecast.forecastday.length, 3, 'a shorter fallback must not invent provider weather');
  });

  test(`${filename}: four localized cards keep unavailable weather empty and non-selectable`, async () => {
    const source = await readSource(filename);
    const copy = new Function(`return (${binding(source, 'localeCopy', 'conditionCodeLabels')});`)();
    const localeTags = new Function(`return (${binding(source, 'localeTags', 'formatCountry')});`)();
    const formatDate = new Function('localeTags', `return (${binding(source, 'formatForecastDate', 'translateCondition')});`)(localeTags);
    const translate = new Function('conditionCodeLabels', 'conditionTextLabels', `return (${binding(source, 'translateCondition', 'weatherForForecastDay')});`)(
      new Function(`return (${binding(source, 'conditionCodeLabels', 'conditionTextLabels')});`)(),
      new Function(`return (${binding(source, 'conditionTextLabels', 'localeTags')});`)()
    );
    const render = createForecastCardsRenderer(source);
    const actual = forecastDay('2026-11-05', 0, -2);
    actual.day.condition = { code: 1000, text: 'Sunny' };
    const data = { current: {}, location: { localtime: '2026-11-04 12:00' }, forecast: { forecastday: [actual] } };
    const slots = buildForecastSlots(data);
    for (const [locale, unavailable] of [['ru', 'Прогноз недоступен'], ['uk', 'Прогноз недоступний'], ['de', 'Vorhersage nicht verfügbar'], ['en', 'Forecast unavailable']]) {
      const selections = [];
      let selectedDate = slots[1].date;
      const select = updater => { selectedDate = updater(selectedDate); selections.push(selectedDate); };
      const cards = render({ slots, selection: 1, select, copy: copy[locale], locale, formatDate, translate, data });
      const mainButtons = cards.map(card => card.props.children[0]);
      const periodButtons = card => card.props.children[1].props.children;
      assert.equal(cards.length, 4, locale);
      assert.equal(new Set(cards.map(card => card.key)).size, 4);
      assert.deepEqual(mainButtons.map(button => button.props['data-forecast-date']), slots.map(day => day.date));
      const weekdays = slots.map(day => formatDate(day.date, locale).replace(/^\p{L}/u, letter => letter.toLocaleUpperCase(locale)));
      assert.deepEqual(mainButtons.map(button => button.props.children[1].props.children), weekdays);
      assert.deepEqual(periodButtons(cards[0]).map(button => button.props.children[0].props.children), ['0°C', '-2°C']);
      assert.equal(mainButtons[0].props.children[2].props.children, translate(actual.day.condition, locale));
      clickForecastButton(mainButtons[0]);
      assert.deepEqual(selections, [slots[0].date]);
      cards.slice(1).forEach((card, index) => {
        const main = mainButtons[index + 1];
        assert.equal(main.props.disabled, true);
        assert.equal(main.props.children[2].props.children, unavailable);
        for (const periodButton of periodButtons(card)) {
          assert.equal(periodButton.props.disabled, true);
          assert.equal(periodButton.props['aria-pressed'], false);
          assert.equal(periodButton.props.children[0].props.children, '—');
          clickForecastButton(periodButton);
        }
        clickForecastButton(main);
      });
      assert.deepEqual(selections, [slots[0].date], 'unavailable cards cannot change the selected detail day');
    }
  });

  test(`${filename}: selecting a daily tile again returns to current weather without another control`, async () => {
    const source = await readSource(filename);
    const render = createForecastCardsRenderer(source);
    const data = { current: {}, location: { localtime: '2026-11-04 22:39' }, forecast: {
      forecastday: ['2026-11-05', '2026-11-07', '2026-11-08'].map(date => forecastDay(date)),
    } };
    const slots = buildForecastSlots(data, Date.parse('2026-11-04T21:39:00Z'));
    let selected = null;
    const queued = [];
    const select = updater => {
      assert.equal(typeof updater, 'function', 'selection must use React functional state so batched taps see the latest state');
      queued.push(updater);
    };
    const flush = () => { for (const updater of queued.splice(0)) selected = updater(selected); };
    const cards = render({ slots, select, copy: { forecastUnavailable: 'Unavailable' }, locale: 'en',
      formatDate: date => date, translate: condition => condition.text, data });
    const mainButtons = cards.map(card => card.props.children[0]);
    clickForecastButton(mainButtons[0]);
    flush();
    assert.equal(selected, slots[0].date, 'a first tap selects the real daily forecast');
    clickForecastButton(mainButtons[0]);
    flush();
    assert.equal(selected, null, 'a second tap returns to current weather');
    clickForecastButton(mainButtons[2]);
    flush();
    assert.equal(selected, slots[2].date);
    clickForecastButton(mainButtons[3]);
    flush();
    assert.equal(selected, slots[3].date, 'another available tile selects its own date');
    clickForecastButton(mainButtons[0]);
    clickForecastButton(mainButtons[0]);
    assert.equal(queued.length, 2);
    flush();
    assert.equal(selected, null, 'rapid repeated taps toggle correctly before React renders again');
    clickForecastButton(mainButtons[1]);
    assert.equal(queued.length, 0, 'an unavailable tile must not call the state setter');
    assert.equal(selected, null);
    assert.equal(data.forecast.forecastday.length, 3);
  });

  test(`${filename}: pressure is converted to localized millimetres of mercury`, async () => {
    const source = await readSource(filename);
    const copy = new Function(`return (${binding(source, 'localeCopy', 'conditionCodeLabels')});`)();
    const statistics = weatherStatistics(source);
    for (const [locale, unit] of [['ru', 'мм рт. ст.'], ['uk', 'мм рт. ст.'], ['de', 'mmHg'], ['en', 'mmHg']]) {
      const data = { current: { pressure_mb: 1013.25 } };
      const reading = statistics(data, copy[locale]).find(item => item.label === copy[locale].pressure);
      assert.equal(reading.value, `760 ${unit}`, locale);
      assert.equal(statistics(data, copy[locale]).find(item => item.label === copy[locale].pressure).value, reading.value, 'repeated rendering must not convert an already displayed value again');
      assert.equal(data.current.pressure_mb, 1013.25, 'provider units remain unchanged');
    }
  });

  test(`${filename}: selected forecast details never reuse current measurements or substitute ordinary wind for gusts`, async () => {
    const source = await readSource(filename);
    const project = new Function('resolveForecastSceneMeta', `return (${binding(source, 'weatherForForecastDay', 'weatherStatistics')});`)(resolveForecastSceneMeta);
    const data = { current: { temp_c: 7, feelslike_c: 5, feelslike_f: 41, humidity: 99, wind_kph: 80, gust_kph: 90, pressure_mb: 1040, pressure_in: 30.7, vis_km: 50, vis_miles: 31, uv: 3 },
      location: { tz_id: 'Europe/Berlin' } };
    const original = structuredClone(data);
    const slot = { date: '2026-11-18', available: true, day: { temp_c: 10, temp_f: 50, maxwind_kph: 18, condition: { code: 1000 } } };
    const selected = project(data, slot);
    assert.equal(selected.current.temp_c, 10);
    assert.equal(selected.current.wind_kph, 18);
    for (const key of ['feelslike_c', 'feelslike_f', 'humidity', 'pressure_mb', 'pressure_in', 'vis_km', 'vis_miles', 'gust_kph', 'gust_mph', 'uv']) assert.equal(selected.current[key], null, key);
    const measured = project(data, { ...slot, day: { ...slot.day, feelslike_c: 0, feelslike_f: 32, avghumidity: 0, pressure_mb: 1000, pressure_in: 29.5, avgvis_km: 0, avgvis_miles: 0, gust_kph: 0, gust_mph: 0 } });
    assert.deepEqual([measured.current.feelslike_c, measured.current.feelslike_f, measured.current.humidity, measured.current.pressure_mb, measured.current.vis_km, measured.current.gust_kph], [0, 32, 0, 1000, 0, 0]);
    assert.equal(project(data, null), data);
    assert.equal(project(data, { ...slot, available: false }), data);
    assert.deepEqual(data, original);
  });

  test(`${filename}: all six details localize missing data, preserve zero and keep real gusts separate from wind`, async () => {
    const source = await readSource(filename);
    const copy = new Function(`return (${binding(source, 'localeCopy', 'conditionCodeLabels')});`)();
    const statistics = weatherStatistics(source);
    for (const [locale, unavailable] of Object.entries({ ru: 'Нет данных', uk: 'Немає даних', de: 'Keine Daten', en: 'No data' })) {
      for (const value of [undefined, null, '', ' ', false, [], {}, NaN, Infinity]) {
        const readings = statistics({ current: { feelslike_c: value, wind_kph: value, humidity: value, vis_km: value, pressure_mb: value, gust_kph: value } }, copy[locale]);
        assert.deepEqual(readings.map(reading => reading.value), Array(6).fill(unavailable), locale);
      }
      const current = { feelslike_c: 0, feelslike_f: 32, wind_kph: 18, wind_mph: 11.2, humidity: 0, vis_km: 0, vis_miles: 0, pressure_mb: 1013.25, gust_kph: 0, gust_mph: 0 };
      // The detail view uses metres below one kilometre, including zero.
      const zeroVisibility = locale === 'ru' || locale === 'uk' ? '0 м' : '0 m';
      assert.deepEqual(statistics({ current }, copy[locale], locale).map(reading => reading.value), ['0°C', '18 km/h', '0%', zeroVisibility, `760 ${copy[locale].pressureUnit}`, '0 km/h']);
      assert.deepEqual(statistics({ current }, copy[locale], locale, true).map(reading => reading.value), ['32°', '11 mph', '0%', '0 mi', `760 ${copy[locale].pressureUnit}`, '0 mph']);
      assert.equal(statistics({ current: { wind_kph: 18 } }, copy[locale])[5].value, unavailable);
    }
  });
}

test('forecast cards follow the selected place, not the browser clock, and leave overrides independent', () => {
  const data = {
    location: { tz_id: 'Asia/Kathmandu' },
    current: { is_day: 0 },
    forecast: { forecastday: [16, 17, 18, 19].map((n, i) => ({
      date: '2026-12-' + n,
      day: { maxtemp_c: 9, mintemp_c: 2, condition: { code: 1000 }, periods: {
        day: { temp_c: 9, condition: { code: 1000 } },
        night: { temp_c: 2, condition: { code: i === 3 ? 1183 : 1009 } },
      } },
      hour: [{ appearanceTimeMs: Date.parse('2026-12-' + n + 'T' + (i ? '23:00' : '19:30') + ':00+05:45'),
        is_day: 0, temp_c: 4, condition: { code: 1003 }, wind_degree: 270, wind_kph: 22 }],
    })) },
  };
  const time = Date.parse('2026-12-15T13:40:00Z');
  const slots = buildForecastSlots(data, time, { followClock: true });
  const selected = slots.map(slot => forecastSlotForPeriod(slot));
  assert.deepEqual(selected.map(item => item.clockPhase), Array(4).fill('evening'));
  assert.ok(selected.every(item => item.period === 'night'));
  assert.deepEqual(selected.map(item => item.day.condition.code), [1003, 1009, 1009, 1183]);
  assert.equal(selected[0].forecastHour.timeMs, Date.parse('2026-12-16T19:30:00+05:45'));
  const localMinute = Date.parse('2026-12-16T19:25:00+05:45');
  const jsx = (type, props) => ({ type, props });
  const card = renderWeatherForecastTile({ jsx, jsxs: jsx }, {
    slot: slots[0], selected: selected[0], location: { ...data.location, lat: 27.7, lon: 85.3 },
    weekday: 'Wednesday', locale: 'en', period: 'night', artVisible: true,
  }).props.children[0].props;
  assert.equal(card['data-forecast-sample'], selected[0].forecastHour.timeMs);
  assert.equal(card['data-forecast-lunar-context'], [localMinute, 27.7, 85.3].join(','));
  const autoScene = resolveForecastSceneMeta({}, selected[0], data.location.tz_id);
  assert.equal(autoScene.appearanceTimeMs, localMinute);
  assert.equal(autoScene.validAt, selected[0].forecastHour.timeMs);
  const manualHour = forecastSlotForHour(buildForecastHourEntries(slots), autoScene.validAt);
  assert.equal(resolveForecastSceneMeta({}, manualHour, data.location.tz_id).appearanceTimeMs, autoScene.validAt);
  assert.equal(selected[0].day.maxwind_kph, 22);
  assert.equal(selected[1].forecastHour, undefined);
  const meta = resolveForecastSceneMeta({}, selected[1], data.location.tz_id);
  assert.equal(meta.appearanceTimeMs, Date.parse('2026-12-17T19:25:00+05:45'));
  assert.equal(meta.forecastHour, undefined);
  const manual = forecastSlotForPeriod(slots[0], 'day');
  assert.equal(manual.day.temp_c, 9);
  assert.equal(manual.clockPhase, undefined);
  assert.equal(forecastSlotForPeriod(slots[0]).day.temp_c, 4);
  assert.equal(data.forecast.forecastday[0].forecastClock, undefined);
});

test('the card light follows morning, day, evening and night across DST and sparse forecasts', () => {
  const data = {
    location: { tz_id: 'Europe/Berlin' }, current: {},
    forecast: { forecastday: [{ date: '2026-03-29', day: { maxtemp_c: 10, mintemp_c: 4, condition: { code: 1009 } } }] },
  };
  for (const [hour, phase, day] of [['07', 'morning', 1], ['14', 'day', 1], ['18', 'evening', 1], ['23', 'night', 0]]) {
    data.current.is_day = day;
    const time = Date.parse('2026-03-28T' + hour + ':15:00+01:00');
    const [available, missing] = buildForecastSlots(data, time, { followClock: true });
    const card = forecastSlotForPeriod(available);
    assert.deepEqual(missing, { date: '2026-03-30', available: false, period: card.period, clockPhase: phase });
    assert.equal(card.clockPhase, phase);
    assert.equal(card.period, day ? 'day' : 'night');
    assert.equal(card.clockTimeMs, Date.parse('2026-03-29T' + hour + ':15:00+02:00'));
  }
  const gap = buildForecastSlots(data, Date.parse('2026-03-28T02:10:00+01:00'), { followClock: true })[0];
  assert.equal(forecastSlotForPeriod(gap).clockTimeMs, null);
});

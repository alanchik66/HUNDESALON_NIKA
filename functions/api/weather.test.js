import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers';

import {
  calculateApparentTemperature,
  normalizeBrightSkyCurrent,
  onRequest,
  parseWeatherCoordinates,
  parseWeatherLocation,
  weatherCodeFromBrightSky,
} from './weather.js';

const COORDINATES = { latitude: 51.3397, longitude: 12.3731 };
const CURRENT_TIME = Date.parse('2026-11-03T12:00:00Z');

function brightSkyFixture(overrides = {}) {
  return { weather: {
    timestamp: new Date(CURRENT_TIME - 30 * 60_000).toISOString(),
    temperature: 7, cloud_cover: 90, icon: 'cloudy', relative_humidity: 80,
    wind_speed_10: 8, pressure_msl: 1015, ...overrides,
  } };
}

function brightSkyForecastFixture(days = 5) {
  return { weather: Array.from({ length: days }, (_, index) => [
    { timestamp: `2026-11-${String(3 + index).padStart(2, '0')}T12:00:00Z`, temperature: 10 + index,
      relative_humidity: 62, wind_speed: 12, precipitation: 0.4, cloud_cover: 25, icon: 'partly-cloudy-day' },
    { timestamp: `2026-11-${String(3 + index).padStart(2, '0')}T18:00:00Z`, temperature: 14 + index,
      relative_humidity: 78, wind_speed: 18, precipitation: 0.6, cloud_cover: 90, icon: 'rain' },
  ]).flat() };
}

function cachedWeatherFixture(timeZone = 'Europe/Berlin') {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(Date.now()).map(part => [part.type, part.value]));
  const today = Date.parse(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`);
  return {
    location: { name: 'Leipzig', tz_id: timeZone },
    weatherMeta: { source: 'dwd-bright-sky', time: new Date(Date.now()).toISOString(), fetchedAt: Date.now(),
      forecastProviderLabel: 'DWD via Bright Sky' },
    provider: { current: 'DWD via Bright Sky', forecast: 'DWD via Bright Sky' },
    forecastStatus: 'complete',
    forecast: { forecastday: Array.from({ length: 5 }, (_, index) => ({
      date: new Date(today + index * 24 * 60 * 60_000).toISOString().slice(0, 10),
      day: { mintemp_c: 5 + index, maxtemp_c: 10 + index },
    })) },
  };
}

function weatherHarness(t, {
  bright = brightSkyFixture(), brightForecast = brightSkyForecastFixture(),
  cache = null, now = CURRENT_TIME, timeZone = 'Europe/Berlin',
  coordinates = COORDINATES, env,
} = {}) {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  const originalNow = Date.now;
  const calls = [];
  const requests = [];
  const wind = [];
  Date.now = () => now;
  globalThis.caches = cache ? { default: cache } : undefined;
  globalThis.fetch = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin === 'https://nika-gfs-wind.pages.dev') {
      wind.push({ url: url.href, options });
      return new Response(null, { status: 503 });
    }
    calls.push(url.hostname);
    requests.push(url);
    const payload = url.pathname === '/weather' ? brightForecast : bright;
    if (typeof payload === 'function') return payload(url, options);
    if (payload instanceof Error) throw payload;
    return payload ? Response.json(payload)
      : new Response(null, { status: 503 });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
    Date.now = originalNow;
    assert.ok(calls.every(host => host === 'api.brightsky.dev'), 'unexpected network provider: ' + calls.join(', '));
    for (const { url, options } of wind) {
      assert.match(url, /^https:\/\/nika-gfs-wind\.pages\.dev\/config\/noaa-cloud-wind\/2[3-7]_[2-7]\.json$/);
      assert.deepEqual(Object.keys(options).sort(), ['redirect', 'signal']);
      assert.equal(options.redirect, 'manual');
    }
  });
  const pending = [];
  return {
    calls, requests, pending, wind,
    request: () => {
      const url = new URL('https://hundesalon-nika.com/api/weather');
      url.searchParams.set('latitude', String(coordinates.latitude));
      url.searchParams.set('longitude', String(coordinates.longitude));
      if (timeZone !== null) url.searchParams.set('timezone', timeZone);
      return onRequest({ env, request: new Request(url), waitUntil: operation => pending.push(operation) });
    },
  };
}

function currentDayFixture(token, utc, coordinates, nowMs = Date.parse(utc), timeZone = 'UTC') {
  return normalizeBrightSkyCurrent(brightSkyFixture({ timestamp: utc, icon: token }), coordinates, timeZone, nowMs);
}

test(`DWD neutral weather tokens use the observation's astronomical night`, () => {
  const utc = '2026-11-07T20:30:00Z', point = { latitude: 51.21, longitude: 6.77 };
  for (const token of ['cloudy', 'rain', 'fog']) {
    assert.equal(currentDayFixture(token, utc, point).isDay, 0, `${token} has no day/night suffix`);
  }
});

test(`DWD neutral tokens preserve day at the ideal sunrise before the solar centre reaches zero`, () => {
  const point = { latitude: 51.21, longitude: 6.77 };
  // Shared NOAA geometry: -0.7498 degrees at 06:35Z is above the -0.833-degree
  // ideal-horizon sunrise threshold; -1.4610 degrees at 06:30Z is still below it.
  assert.equal(currentDayFixture('cloudy', '2026-11-07T06:35:00Z', point).isDay, 1);
  assert.equal(currentDayFixture('cloudy', '2026-11-07T06:30:00Z', point).isDay, 0);
});

test(`DWD neutral tokens use the accepted UTC observation instead of fetch time or timezone labels`, () => {
  const utc = '2026-03-20T17:30:00Z', fetchedAt = Date.parse('2026-03-20T19:00:00Z');
  const point = { latitude: 0, longitude: 0 };
  for (const zone of ['Europe/Berlin', 'Pacific/Kiritimati']) {
    const current = currentDayFixture('cloudy', utc, point, fetchedAt, zone);
    assert.equal(current.isDay, 1, 'the 90-minute-old observation precedes sunset; fetch time is already night');
    assert.equal(current.time, utc);
    assert.equal(current.fetchedAt, fetchedAt);
  }
});

test(`DWD neutral tokens work across hemispheres, the date line, zero coordinates and polar seasons`, async t => {
  for (const [label, utc, latitude, longitude, expected] of [
    ['Sydney morning', '2026-11-07T20:30:00Z', -33.8688, 151.2093, 1],
    ['date-line daylight', '2026-11-07T20:30:00Z', 1.8721, -157.4278, 1],
    ['zero-point midnight', '2026-03-20T00:00:00Z', 0, 0, 0],
    ['north polar day', '2026-06-21T00:00:00Z', 90, 0, 1],
    ['north polar night', '2026-12-21T12:00:00Z', 90, 0, 0],
    ['south polar night', '2026-06-21T12:00:00Z', -90, 0, 0],
  ]) {
    await t.test(label, () => {
      assert.equal(currentDayFixture('cloudy', utc, { latitude, longitude }).isDay, expected);
    });
  }
});

test(`DWD explicit day/night tokens retain priority over the astronomical fallback`, () => {
  const dayToken = 'clear-day';
  const nightToken = 'clear-night';
  assert.equal(currentDayFixture(dayToken, '2026-11-07T20:30:00Z', { latitude: 51.21, longitude: 6.77 }).isDay, 1);
  assert.equal(currentDayFixture(nightToken, '2026-11-07T20:30:00Z', { latitude: -33.8688, longitude: 151.2093 }).isDay, 0);
});

test('neutral nighttime API observations return a night icon without changing the daily forecast context', async t => {
  const utc = '2026-11-03T20:30:00Z';
  const harness = weatherHarness(t, {
    now: Date.parse(utc), bright: brightSkyFixture({ timestamp: utc, icon: 'clear-night', cloud_cover: 0 }),
    brightForecast: { weather: Array.from({ length: 5 }, (_, index) => ({
      timestamp: new Date(Date.parse(utc) + index * 24 * 60 * 60_000).toISOString(),
      temperature: 8 + index, icon: 'clear-night',
    })) },
  });
  const response = await harness.request(), payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.weatherMeta.isDay, 0);
  assert.equal(payload.current.is_day, 0);
  assert.equal(payload.current.condition.icon, '/assets/images/weather/hourly/moon.svg');
  assert.equal(payload.current.condition.code, 1000);
  assert.equal(payload.current.cloud, 0);
  assert.equal(payload.weatherMeta.time, utc);
  assert.deepEqual(payload.forecast.forecastday.map(day => day.date), ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
  for (const day of payload.forecast.forecastday) assert.equal(day.day.condition.icon, '/assets/images/weather/hourly/sun.svg');
});

test('mixed sky summaries use the same local period cloud average as the tile without rewriting hours', async t => {
  const samples = [
    [3, 12, 100, 'cloudy'],
    [4, 8, 87.5, 'cloudy'], [4, 9, 91.4, 'cloudy'],
    [4, 10, 44.5, 'partly-cloudy-day'], [4, 11, 72.7, 'partly-cloudy-day'],
    [4, 12, 30.5, null], [4, 13, 27.3, null],
    [4, 14, 2.3, 'clear-day'], [4, 15, 3.9, 'clear-day'],
    [4, 19, 100, 'cloudy'], [4, 20, 80, 'partly-cloudy-night'],
    [5, 10, 20, null], [5, 11, null, 'cloudy'],
    [6, 12, 45, 'cloudy'],
  ];
  const brightForecast = { weather: samples.map(([date, hour, cloud, icon]) => ({
    timestamp: new Date(Date.UTC(2026, 10, date, hour)).toISOString(), temperature: 10, cloud_cover: cloud, icon,
  })) };
  const harness = weatherHarness(t, { brightForecast });
  const { forecast } = await (await harness.request()).json();
  const [, mixed, incomplete, single] = forecast.forecastday;
  const { day, night } = mixed.day.periods;
  assert.deepEqual([day.avgcloud, day.weatherCode, day.condition.code], [45, 2, 1003]);
  assert.deepEqual([night.avgcloud, night.weatherCode, night.condition.code], [90, 3, 1009]);
  assert.deepEqual(mixed.hour.filter(hour => hour.is_day).map(hour => hour.weatherCode), [3, 3, 2, 2, 1, 1, 0, 0]);
  assert.equal(incomplete.day.periods.day.weatherCode, 3, 'a missing cover cannot count as clear sky');
  assert.equal(single.day.periods.day.weatherCode, 3, 'keep an unambiguous provider symbol');
});

test('fog, rain, snow and thunder keep priority over a mostly clear period', async t => {
  const events = ['fog', 'rain', 'snow', 'thunderstorm'];
  const brightForecast = { weather: events.flatMap((icon, index) => [5, 50].map((cloud, offset) => ({
    timestamp: new Date(Date.UTC(2026, 10, 3 + index, 12 + offset)).toISOString(), temperature: 5,
    cloud_cover: cloud, icon: offset ? icon : 'clear-day',
  }))) };
  const harness = weatherHarness(t, { brightForecast });
  const { forecast } = await (await harness.request()).json();
  assert.deepEqual(forecast.forecastday.map(entry => entry.day.periods.day.weatherCode), [45, 63, 73, 95]);
});

test('period apparent temperature follows the actual hour of each extreme', async t => {
  const brightForecast = brightSkyForecastFixture();
  brightForecast.weather.push(
    { timestamp: '2026-11-03T13:00:00Z', temperature: 15, relative_humidity: 45, wind_speed: 20, icon: 'clear-day' },
    { timestamp: '2026-11-03T19:00:00Z', temperature: 5, relative_humidity: null, wind_speed: 4, icon: 'clear-night' },
  );
  const harness = weatherHarness(t, { brightForecast });
  const result = await (await harness.request()).json();
  const { day, night } = result.forecast.forecastday[0].day.periods;
  assert.equal(day.temp_c, 15);
  assert.equal(day.feelslike_c, calculateApparentTemperature(15, 45, 20));
  assert.equal(night.temp_c, 5);
  assert.equal(night.feelslike_c, null);
});

test('Bright Sky forecast pressure, visibility and gusts retain their real units and separate day/night readings', async t => {
  const brightForecast = brightSkyForecastFixture();
  Object.assign(brightForecast.weather[0], { pressure_msl: 1000, visibility: 0, wind_gust_speed: 0 });
  Object.assign(brightForecast.weather[1], { pressure_msl: 1020, visibility: 8000, wind_gust_speed: 36 });
  const harness = weatherHarness(t, { brightForecast, bright: brightSkyFixture({ visibility: 50000, wind_gust_speed_10: 70 }) });
  const payload = await (await harness.request()).json();
  const first = payload.forecast.forecastday[0].day;
  assert.deepEqual([first.pressure_mb, first.avgvis_km, first.gust_kph, first.maxwind_kph], [1010, 4, 36, 18]);
  assert.equal(first.gust_mph, 22.4);
  assert.deepEqual([first.periods.day.pressure_mb, first.periods.day.avgvis_km, first.periods.day.gust_kph], [1000, 0, 0]);
  assert.deepEqual([first.periods.night.pressure_mb, first.periods.night.avgvis_km, first.periods.night.gust_kph], [1020, 8, 36]);
  assert.equal(first.periods.day.feelslike_c, calculateApparentTemperature(10, 62, 12));
  assert.equal(first.periods.night.feelslike_c, calculateApparentTemperature(14, 78, 18));
});

test('forecast optional readings reject missing or malformed values and preserve measured zeros', async t => {
  for (const value of [null, '', false, [], {}, -1]) {
    await t.test(JSON.stringify(value), async t => {
      const forecast = brightSkyForecastFixture();
      for (const hour of forecast.weather) Object.assign(hour, { pressure_msl: value, visibility: value, wind_gust_speed: value, relative_humidity: value });
      const harness = weatherHarness(t, { brightForecast: forecast });
      const payload = await (await harness.request()).json();
      const { day } = payload.forecast.forecastday[0];
      for (const metrics of [day, day.periods.day, day.periods.night]) {
        for (const key of ['pressure_mb', 'pressure_in', 'avgvis_km', 'avgvis_miles', 'gust_kph', 'gust_mph', 'avghumidity']) {
          assert.equal(metrics[key], null, key);
        }
      }
    });
  }
  await t.test('zero', async t => {
    const forecast = brightSkyForecastFixture();
    for (const hour of forecast.weather) Object.assign(hour, { pressure_msl: 1000, visibility: 0, wind_gust_speed: 0, relative_humidity: 0 });
    const harness = weatherHarness(t, { brightForecast: forecast });
    const payload = await (await harness.request()).json();
    const { day } = payload.forecast.forecastday[0];
    for (const metrics of [day, day.periods.day, day.periods.night]) {
      for (const key of ['avgvis_km', 'avgvis_miles', 'gust_kph', 'gust_mph', 'avghumidity']) assert.equal(metrics[key], 0, key);
    }
  });
});

test('current provider gaps stay null instead of becoming ordinary wind, air temperature or zero visibility', async t => {
  const harness = weatherHarness(t, { bright: brightSkyFixture({ relative_humidity: null, pressure_msl: null }) });
  const payload = await (await harness.request()).json();
  assert.equal(payload.current.wind_kph, 8);
  for (const key of ['gust_kph', 'gust_mph', 'feelslike_c', 'feelslike_f', 'vis_km', 'vis_miles', 'pressure_mb', 'pressure_in', 'humidity']) {
    assert.equal(payload.current[key], null, key);
  }
});

test('GeoNames resolves the local zone before sending only coarse coordinates to Bright Sky', async t => {
  for (const timeZone of [null, 'auto', 'Bad/Zone']) {
    await t.test(String(timeZone), async t => {
      const keys = [];
      const harness = weatherHarness(t, { timeZone, cache: {
        match: async request => { keys.push(request.url); return null; },
        put: async () => {},
      } });
      const response = await harness.request();
      assert.equal(response.status, 200);
      const payload = await response.json();
      assert.equal(payload.location.tz_id, 'Europe/Berlin');
      assert.deepEqual([payload.location.lat, payload.location.lon], [51.34, 12.37]);
      assert.ok(keys.some(key => key.includes('/v16/51.34/12.37/Europe%2FBerlin/de')));
      assert.deepEqual(harness.wind.map(w => w.url), ['https://nika-gfs-wind.pages.dev/config/noaa-cloud-wind/25_6.json']);
      assert.equal(payload.weatherMeta.cloudWind, undefined, '503 must not invent an altitude profile');
      assert.equal(harness.requests.length, 2);
      for (const url of harness.requests) {
        assert.equal(url.searchParams.get('lat'), '51.34');
        assert.equal(url.searchParams.get('lon'), '12.37');
        assert.equal(url.searchParams.get('tz'), 'Europe/Berlin');
      }
    });
  }
});

test('automatic time zone uses the nearest GeoNames match without moving the weather point', async t => {
  const env = { ASSETS: { fetch: async request => request.url.endsWith('.bin') ? new Response(null, { status: 404 }) : Response.json([
    ['Berlin', 52.52, 13.4, 'DE', 'Berlin', 'Europe/Berlin', 3500000, 'Берлин', 'Берлін'],
  ]) } };
  const harness = weatherHarness(t, { env, timeZone: null, coordinates: { latitude: 52.53918, longitude: 13.3878 } });
  const payload = await (await harness.request()).json();
  assert.equal(payload.location.tz_id, 'Europe/Berlin');
  assert.equal(payload.location.name, 'Berlin');
  assert.deepEqual([payload.location.lat, payload.location.lon], [52.54, 13.39]);
});

test('an uncached automatic time-zone lookup is rate limited before contacting any provider', async t => {
  const harness = weatherHarness(t, {
    timeZone: null,
    cache: {
      match: async request => new URL(request.url).hostname === 'rate-limit.hundesalon-nika.internal' ? new Response('24') : null,
      put: async () => assert.fail('Rejected requests must not write any cache'),
    },
  });
  assert.equal((await harness.request()).status, 429);
  assert.equal(harness.calls.length, 0);
});

test('unknown GeoNames time zone returns 503 before weather lookups', async t => {
  const harness = weatherHarness(t, { timeZone: null, coordinates: { latitude: 0, longitude: 0 } });
  const response = await harness.request();
  assert.equal(response.status, 503);
  assert.deepEqual(harness.calls, []);
});

test('current observations reject missing, invalid, stale and far-future timestamps without relabeling fetch time', () => {
  for (const timestamp of [undefined, '', 'invalid', new Date(CURRENT_TIME - 120 * 60_000 - 1).toISOString(), new Date(CURRENT_TIME + 10 * 60_000 + 1).toISOString()]) {
    assert.equal(normalizeBrightSkyCurrent(brightSkyFixture({ timestamp }), COORDINATES, 'Europe/Berlin', CURRENT_TIME), null);
  }
  const timestamp = new Date(CURRENT_TIME - 120 * 60_000).toISOString();
  const current = normalizeBrightSkyCurrent(brightSkyFixture({ timestamp }), COORDINATES, 'Europe/Berlin', CURRENT_TIME);
  assert.equal(current.time, timestamp);
  assert.equal(current.observedAt, Date.parse(timestamp));
  assert.equal(current.fetchedAt, CURRENT_TIME);
});

test('current observations accept only finite numeric values or nonblank numeric strings and preserve zero', () => {
  for (const temperature of [false, true, [], [0], {}, ' ', '\t', 'invalid', NaN, Infinity]) {
    assert.equal(normalizeBrightSkyCurrent(brightSkyFixture({ temperature }), COORDINATES, 'Europe/Berlin', CURRENT_TIME), null);
  }
  for (const temperature of [0, '0', ' 0 ', -2, '-2.5']) {
    assert.equal(normalizeBrightSkyCurrent(brightSkyFixture({ temperature }), COORDINATES, 'Europe/Berlin', CURRENT_TIME).temperature, Number(temperature));
  }
});

test('DWD precipitation preserves the accumulation and normalizes the actual 10/30/60 minute window', () => {
  for (const [values, amount, seconds, rate] of [
    [{ precipitation_10: .8, precipitation_30: 1.2, precipitation_60: 1.8 }, .8, 600, 4.8],
    [{ precipitation_10: 0, precipitation_30: 1.2 }, 0, 600, 0],
    [{ precipitation_10: null, precipitation_30: '1.2', precipitation_60: 1.8 }, 1.2, 1800, 2.4],
    [{ precipitation_10: -1, precipitation_30: [], precipitation_60: 1.8 }, 1.8, 3600, 1.8],
    [{ precipitation_10: ' ', precipitation_30: false, precipitation_60: Infinity }, null, null, null],
    [{}, null, null, null],
  ]) {
    const current = normalizeBrightSkyCurrent(brightSkyFixture(values), COORDINATES, 'Europe/Berlin', CURRENT_TIME);
    assert.equal(current.precipitation, amount);
    assert.equal(current.precipitationIntervalSeconds, seconds);
    if (rate === null) assert.equal(current.precipitationRateMmPerHour, null);
    else assert.ok(Math.abs(current.precipitationRateMmPerHour - rate) < 1e-10);
  }
});

test('explicit Bright Sky hail is retained ahead of a generic thunderstorm icon without inventing hail from sleet', () => {
  const current = normalizeBrightSkyCurrent(brightSkyFixture({ condition: 'hail', icon: 'thunderstorm' }), COORDINATES, 'Europe/Berlin', CURRENT_TIME);
  assert.equal(current.weatherCode, 96);
  assert.equal(current.precipitationKind, null);
  const mixed = normalizeBrightSkyCurrent(brightSkyFixture({ condition: 'sleet', icon: 'sleet' }), COORDINATES, 'Europe/Berlin', CURRENT_TIME);
  assert.equal(mixed.weatherCode, 67);
  assert.equal(mixed.precipitationKind, 'mixed');
});

test('weather API payload carries the reporting window, hourly mean rate and explicit hail', async t => {
  const harness = weatherHarness(t, { bright: brightSkyFixture({ condition: 'hail', icon: 'thunderstorm', precipitation_10: .8 }) });
  const payload = await (await harness.request()).json();
  assert.equal(payload.weatherMeta.weatherCode, 96);
  assert.equal(payload.weatherMeta.precipitationIntervalSeconds, 600);
  assert.ok(Math.abs(payload.weatherMeta.precipitationRateMmPerHour - 4.8) < 1e-10);
  assert.equal(payload.current.precip_mm, .8, 'the accumulated amount keeps its existing API meaning');
  assert.equal(payload.current.condition.text, 'Thunderstorm with hail');
});

test('Bright Sky daily forecast retains explicit hail when its generic icon reports thunderstorm', async t => {
  const brightForecast = brightSkyForecastFixture();
  brightForecast.weather[0].condition = 'hail';
  brightForecast.weather[0].icon = 'thunderstorm';
  const harness = weatherHarness(t, { brightForecast });
  const payload = await (await harness.request()).json();
  assert.equal(payload.forecast.forecastday[0].day.weatherCode, 96);
  assert.equal(payload.forecast.forecastday[0].day.condition.text, 'Thunderstorm with hail');
});

test('DWD cloud provenance follows the field fallback station while preserving the primary station context', () => {
  const payload = brightSkyFixture({ source_id: 10, cloud_cover: 75, fallback_source_ids: { cloud_cover: 20 } });
  payload.sources = [
    { id: 10, station_name: 'Dormagen-Zons', distance: 5096 },
    { id: 20, station_name: 'Duesseldorf', distance: 16708, lat: 51.296, lon: 6.76863,
      dwd_station_id: '01078', wmo_station_id: '10400', observation_type: 'synop' },
  ];
  const current = normalizeBrightSkyCurrent(payload, COORDINATES, 'Europe/Berlin', CURRENT_TIME);
  assert.equal(current.stationName, 'Dormagen-Zons');
  assert.equal(current.stationDistanceMeters, 5096);
  assert.deepEqual(current.fieldSources.cloudCover, {
    source: 'dwd-bright-sky', time: payload.weather.timestamp, timeBasis: 'compiled-record', sourceId: 20,
    stationName: 'Duesseldorf', stationDistanceMeters: 16708, stationLatitude: 51.296, stationLongitude: 6.76863,
    dwdStationId: '01078', wmoStationId: '10400', observationType: 'synop',
  });
  payload.weather.fallback_source_ids.cloud_cover = 99;
  const unknown = normalizeBrightSkyCurrent(payload, COORDINATES, 'Europe/Berlin', CURRENT_TIME).fieldSources.cloudCover;
  assert.equal(unknown.sourceId, 99);
  assert.equal(unknown.stationName, '');
  assert.equal(unknown.stationDistanceMeters, null, 'an unknown fallback must not borrow the primary station');
  payload.sources = {};
  assert.equal(normalizeBrightSkyCurrent(payload, COORDINATES, 'Europe/Berlin', CURRENT_TIME).fieldSources.cloudCover.stationName, '');
});

test('MOSMIX fallback requires the current hour and explicit temperature forecast provenance', async t => {
  for (const [label, offset, observationType, valid] of [
    ['current model', 0, 'forecast', true], ['past model', -1, 'forecast', false],
    ['future model', 1, 'forecast', false], ['unconfirmed', 0, 'unknown', false],
    ['hourly archive', 0, 'historical', false],
  ]) {
    await t.test(label, async t => {
      const timestamp = new Date(CURRENT_TIME + offset * 3_600_000).toISOString();
      const brightForecast = {
        sources: [{ id: 2, observation_type: observationType }],
        weather: [{ timestamp, temperature: 0, source_id: 2, icon: 'snow', wind_speed: 10, precipitation: 0.4 }],
      };
      const harness = weatherHarness(t, { bright: null, brightForecast, now: CURRENT_TIME + 45 * 60_000 });
      const response = await harness.request();
      assert.equal(response.status, valid ? 200 : 502);
      if (!valid) return;
      const { current, weatherMeta, provider } = await response.json();
      assert.equal(weatherMeta.source, 'dwd-mosmix');
      assert.equal(provider.current, 'DWD MOSMIX via Bright Sky');
      assert.equal(weatherMeta.observedAt, undefined);
      assert.equal(weatherMeta.validAt, CURRENT_TIME);
      assert.equal(weatherMeta.fieldSources.temperature.timeBasis, 'forecast-validity');
      assert.equal(current.temp_c, 0);
      assert.equal(current.wind_kph, 10);
      assert.equal(current.precip_mm, 0.4);
    });
  }
});

test('a cached model cannot cross the hour even within the five-minute cache lifetime', async t => {
  const brightForecast = brightSkyForecastFixture();
  brightForecast.sources = [{ id: 2, observation_type: 'forecast' }];
  brightForecast.weather[0].source_id = 2;
  const records = new Map();
  const harness = weatherHarness(t, { bright: null, brightForecast, now: CURRENT_TIME + 59 * 60_000,
    cache: {
      match: async key => records.get(key.url)?.clone() || null,
      put: async (key, response) => records.set(key.url, response.clone()),
    },
  });
  assert.equal((await harness.request()).status, 200);
  await Promise.all(harness.pending);
  Date.now = () => CURRENT_TIME + 3_600_000;
  assert.equal((await harness.request()).status, 502);
});

test('unknown cloud cover stays null when no fresh fallback exists, rather than clearing overcast skies', async t => {
  const harness = weatherHarness(t, { bright: brightSkyFixture({ cloud_cover: null }) });
  const payload = await (await harness.request()).json();
  assert.equal(payload.current.cloud, null);
  assert.equal(payload.weatherMeta.cloudCover, null);
  assert.equal(payload.current.condition.text, 'Overcast');
});

test('unusable provider timestamps return a temporary error instead of invented current weather', async t => {
  const harness = weatherHarness(t, {
    bright: brightSkyFixture({ timestamp: new Date(CURRENT_TIME + 11 * 60_000).toISOString() }),
  });
  assert.equal((await harness.request()).status, 502);
});

test('genuine zero-zero coordinates remain a valid point for current weather', async t => {
  const harness = weatherHarness(t);
  const response = await onRequest({ request: new Request('https://hundesalon-nika.com/api/weather?latitude=0&longitude=0&timezone=Etc/GMT') });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.location.lat, 0);
  assert.equal(payload.location.lon, 0);
  assert.equal(harness.calls.length, 2);
});

test('a weather cache hit ages each satellite layer independently of the station', async t => {
  const harness = weatherHarness(t, { cache: {
    match: async request => new URL(request.url).hostname === 'weather-cache.hundesalon-nika.internal'
      ? Response.json(cached) : null,
    put: async () => {},
  } });
  const cached = cachedWeatherFixture();
  const iso = minutes => new Date(CURRENT_TIME - minutes * 60_000).toISOString();
  cached.current = { cloud: 88, condition: { code: 1009, skyProfile: 'thin-high' } };
  Object.assign(cached.weatherMeta, {
    time: iso(18), observedAt: Date.parse(iso(18)), fetchedAt: CURRENT_TIME,
    cloudCover: 88, weatherCode: 3, skyProfile: 'thin-high', skyOpticalThickness: .4,
    cloudObservation: { source: 'dwd-synop', time: iso(18), baseMeters: 6800, totalPct: 88 },
    satelliteClouds: {
      pixel: { source: 'knmi-mtg-cpp', time: iso(29.5), cloudy: true, opticalThickness: .4, topMeters: 9000 },
      mask: { source: 'eumetsat-msg-clm', time: iso(15), cloudy: true },
    },
  });
  const early = await harness.request();
  assert.equal(early.headers.get('X-Weather-Cache'), 'HIT');
  assert.equal((await early.json()).weatherMeta.skyOpticalThickness, .4);
  Date.now = () => CURRENT_TIME + 60_000;
  const late = await harness.request();
  assert.equal(late.headers.get('X-Weather-Cache'), 'HIT');
  const body = await late.json();
  assert.equal(body.weatherMeta.satelliteClouds.pixel, undefined);
  assert.equal(body.weatherMeta.satelliteClouds.mask.time, iso(15));
  assert.equal(body.weatherMeta.cloudObservation.baseMeters, 6800);
  assert.equal(body.weatherMeta.skyOpticalThickness, undefined);
  assert.equal(body.weatherMeta.skyProfile, 'high');
  assert.equal(body.current.condition.skyProfile, 'high');
  assert.equal(body.current.cloud, 88);
  assert.match(early.headers.get('Cache-Control'), /max-age=30,/);
  delete cached.weatherMeta.cloudObservation;
  delete cached.weatherMeta.satelliteClouds.mask;
  const alone = await (await harness.request()).json();
  assert.equal(alone.weatherMeta.satelliteClouds, undefined);
  assert.equal(alone.weatherMeta.skyProfile, undefined);
  assert.equal(alone.current.condition.skyProfile, undefined);
  assert.equal(harness.calls.length, 0);
});

test('a cached forecast ending on day three cannot hide the fourth future date', async t => {
  const harness = weatherHarness(t, { cache: {
    match: async request => {
      if (new URL(request.url).hostname !== 'weather-cache.hundesalon-nika.internal') return null;
      const cached = cachedWeatherFixture();
      cached.weatherMeta.time = new Date(CURRENT_TIME).toISOString();
      cached.forecast.forecastday.pop();
      return Response.json(cached);
    },
    put: async () => {},
  } });
  const response = await harness.request();
  assert.equal(response.headers.get('X-Weather-Cache'), 'MISS');
  const { forecast, forecastStatus } = await response.json();
  assert.equal(forecastStatus, 'complete');
  assert.equal(forecast.forecastday[0].hour[0].time, '2026-11-03 13:00');
  assert.deepEqual(forecast.forecastday.slice(1).map(day => day.date), [
    '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07',
  ]);
});

test('cached observations that have aged beyond the current window are refreshed', async t => {
  const harness = weatherHarness(t, { cache: {
    match: async request => new URL(request.url).hostname === 'weather-cache.hundesalon-nika.internal'
      ? Response.json({ current: { temp_c: -99 }, weatherMeta: { time: new Date(CURRENT_TIME - 121 * 60_000).toISOString() } })
      : null,
    put: async () => {},
  } });
  const response = await harness.request();
  assert.equal(response.headers.get('X-Weather-Cache'), 'MISS');
  assert.equal((await response.json()).current.temp_c, 7);
});

test('cache read and write failures do not prevent live weather, including the optional cache rate limiter', async t => {
  const harness = weatherHarness(t, { cache: {
    match: async () => { throw new Error('Cache unavailable'); },
    put: () => { throw new Error('Cache unavailable'); },
  } });
  const response = await harness.request();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).current.temp_c, 7);
  await Promise.all(harness.pending);
});

test('asynchronous cache write rejections are handled even without waitUntil', async t => {
  const harness = weatherHarness(t, { cache: {
    match: async () => null,
    put: async () => { throw new Error('Cache unavailable'); },
  } });
  const response = await onRequest({ request: new Request('https://hundesalon-nika.com/api/weather?latitude=51.3397&longitude=12.3731&timezone=Europe/Berlin') });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).current.temp_c, 7);
  assert.equal(harness.calls.length, 2);
  await new Promise(resolve => setImmediate(resolve));
});

test('a cached response from another forecast provider is ignored even with complete dates', async t => {
  const harness = weatherHarness(t, { cache: {
    match: async request => {
      if (new URL(request.url).hostname !== 'weather-cache.hundesalon-nika.internal') return null;
      const previous = cachedWeatherFixture();
      previous.provider.forecast = 'obsolete provider';
      return Response.json(previous);
    },
    put: async () => {},
  } });
  const response = await harness.request();
  assert.equal(response.headers.get('X-Weather-Cache'), 'MISS');
  assert.equal((await response.json()).provider.forecast, 'DWD via Bright Sky');
});

test('weather coordinate parsing rejects invalid or out-of-range values', () => {
  assert.deepEqual(parseWeatherCoordinates('51.3397', '12.3731'), COORDINATES);
  assert.deepEqual(parseWeatherLocation('51.3397, 12.3731'), COORDINATES);
  assert.equal(parseWeatherCoordinates('', '12.3731'), null);
  assert.equal(parseWeatherCoordinates('91', '12.3731'), null);
  assert.deepEqual(parseWeatherCoordinates('0', '0'), { latitude: 0, longitude: 0 });
  assert.deepEqual(parseWeatherCoordinates('0', '12'), { latitude: 0, longitude: 12 });
  assert.deepEqual(parseWeatherLocation('0, 0'), { latitude: 0, longitude: 0 });
  for (const invalid of [null, undefined, '', ' ', false, true, [], {}, NaN, Infinity]) {
    assert.equal(parseWeatherCoordinates(invalid, 0), null);
    assert.equal(parseWeatherCoordinates(0, invalid), null);
  }
  assert.equal(parseWeatherLocation('Leipzig'), null);
});

test('Bright Sky current observations map to the unified weather metadata', () => {
  const payload = {
    weather: {
      source_id: 11748,
      timestamp: '2026-07-28T17:30:00+02:00',
      cloud_cover: 0,
      relative_humidity: 38,
      pressure_msl: 1021.5,
      precipitation_10: 0,
      temperature: 25.1,
      visibility: 48660,
      wind_direction_10: 310,
      wind_speed_10: 8.6,
      wind_gust_speed_10: 17.3,
      icon: 'clear-day',
    },
    sources: [
      {
        id: 11748,
        station_name: 'Leipzig-Holzhausen',
        distance: 5775,
      },
    ],
  };

  const current = normalizeBrightSkyCurrent(payload, COORDINATES, 'Europe/Berlin', Date.parse('2026-07-28T16:00:00Z'));
  assert.equal(current.source, 'dwd-bright-sky');
  assert.equal(current.weatherCode, 0);
  assert.equal(current.temperature, 25.1);
  assert.equal(current.humidity, 38);
  assert.equal(current.windSpeedKph, 8.6);
  assert.equal(current.stationName, 'Leipzig-Holzhausen');
  assert.equal(current.stationDistanceMeters, 5775);
  assert.ok(current.apparentTemperature > 20 && current.apparentTemperature < 27);
});

test('provider condition tokens map to WMO-compatible weather codes', () => {
  assert.equal(weatherCodeFromBrightSky('partly-cloudy-night', 50), 2);
  assert.equal(weatherCodeFromBrightSky('thunderstorm', 100), 95);
});

test('apparent temperature requires its real inputs and remains finite for complete observations', () => {
  assert.equal(calculateApparentTemperature(null, 50, 10), null);
  assert.equal(calculateApparentTemperature(20, null, null), null);
  assert.equal(calculateApparentTemperature(20, 50, null), null);
  assert.equal(calculateApparentTemperature(20, null, 10), null);
  assert.ok(Number.isFinite(calculateApparentTemperature(25, 40, 10)));
  assert.ok(Number.isFinite(calculateApparentTemperature(0, 0, 0)), 'zero-valued inputs are measurements');
});

test('weather rate limit rejects named locations before contacting any geocoder', async () => {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  let upstreamCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    throw new Error('Unexpected upstream request');
  };
  globalThis.caches = {
    default: {
      match: async request => {
        assert.equal(new URL(request.url).hostname, 'rate-limit.hundesalon-nika.internal');
        return new Response('24');
      },
      put: async () => assert.fail('Rejected requests must not update the cache'),
    },
  };

  try {
    const response = await onRequest({
      request: new Request('https://hundesalon-nika.com/api/weather?location=Leipzig'),
    });
    assert.equal(response.status, 429);
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
});

test('cached weather coordinates avoid upstream requests even when the rate limit is reached', async () => {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  globalThis.fetch = async () => assert.fail('Cached coordinates must not contact a provider');
  globalThis.caches = {
    default: {
      match: async request => {
        assert.equal(new URL(request.url).hostname, 'weather-cache.hundesalon-nika.internal');
        assert.match(new URL(request.url).pathname, /^\/v16\//);
        return Response.json(cachedWeatherFixture());
      },
      put: async () => assert.fail('Cache hits must not consume a rate-limit allowance'),
    },
  };

  try {
    const response = await onRequest({
      request: new Request('https://hundesalon-nika.com/api/weather?latitude=51.3397&longitude=12.3731&timezone=Europe/Berlin'),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-Weather-Cache'), 'HIT');
    assert.equal((await response.json()).cached, true);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
});

test('a named location uses GeoNames and the matching local timezone', async t => {
  const harness = weatherHarness(t);
  const env = { ASSETS: { fetch: async request => request.url.endsWith('.bin') ? new Response(null, { status: 404 }) : Response.json([
    ['Berlin', 52.52, 13.4, 'DE', 'Berlin', 'Europe/Berlin', 3500000, 'Берлин', 'Берлін'],
  ]) } };
  const response = await onRequest({ env,
    request: new Request('https://hundesalon-nika.com/api/weather?location=Berlin&timezone=America/New_York'),
  });
  assert.equal(response.status, 200);
  const { location } = await response.json();
  assert.deepEqual([location.name, location.tz_id, location.lat, location.lon], ['Berlin', 'Europe/Berlin', 52.52, 13.4]);
  assert.equal(harness.requests.length, 2);
});

test('Bright Sky supplies the current observation, hourly samples and four future local dates', async t => {
  const harness = weatherHarness(t);
  const response = await harness.request();
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.current.temp_c, 7);
  assert.equal(payload.current.cloud, 90);
  assert.equal(payload.weatherMeta.source, 'dwd-bright-sky');
  assert.equal(payload.forecastStatus, 'complete');
  assert.equal(payload.provider.forecast, 'DWD via Bright Sky');
  assert.equal(payload.weatherMeta.forecastProviderLabel, 'DWD via Bright Sky');
  assert.deepEqual(payload.forecast.forecastday.map(day => day.date), [
    '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07',
  ]);
  assert.deepEqual(payload.forecast.forecastday.map(day => day.day.mintemp_c), [10, 11, 12, 13, 14]);
  assert.deepEqual(payload.forecast.forecastday.map(day => day.day.maxtemp_c), [14, 15, 16, 17, 18]);
  assert.equal(payload.forecast.forecastday[0].day.maxwind_kph, 18);
  assert.equal(payload.forecast.forecastday[0].day.totalprecip_mm, 1);
  assert.equal(payload.forecast.forecastday[0].day.avghumidity, 70);
  const { day, night } = payload.forecast.forecastday[0].day.periods;
  assert.deepEqual([day.temp_c, day.avgcloud, day.maxwind_kph], [10, 25, 12]);
  assert.deepEqual([night.temp_c, night.avgcloud, night.maxwind_kph], [14, 90, 18]);
  assert.equal(day.condition.icon, '/assets/images/weather/hourly/partly-day.svg');
  assert.equal(night.condition.icon, '/assets/images/weather/hourly/rain.svg');
  assert.equal(night.totalprecip_mm, undefined);
  const hours = payload.forecast.forecastday[0].hour;
  assert.deepEqual(hours.map(hour => hour.time), ['2026-11-03 13:00', '2026-11-03 19:00']);
  assert.deepEqual(hours.map(hour => [hour.temp_c, hour.wind_kph, hour.precipitationRateMmPerHour]), [
    [10, 12, 0.4],
    [14, 18, 0.6],
  ]);
  const hourlyRequests = harness.requests.filter(url => url.pathname === '/weather');
  assert.equal(hourlyRequests.length, 1);
  assert.equal(hourlyRequests[0].searchParams.get('date'), '2026-11-03');
  assert.equal(hourlyRequests[0].searchParams.get('last_date'), '2026-11-08');
  assert.equal(hourlyRequests[0].searchParams.get('tz'), 'Europe/Berlin');
  assert.equal(hourlyRequests[0].searchParams.get('units'), 'dwd');
  assert.equal(hourlyRequests[0].searchParams.get('max_dist'), '50000');
  assert.equal(harness.requests.filter(url => url.pathname === '/current_weather').length, 1);
});

test('hourly Bright Sky forecasts distinguish repeated local hours and missing fields', async t => {
  const firstTime = '2026-10-25T00:00:00Z';
  const secondTime = '2026-10-25T01:00:00Z';
  const coarseTime = '2026-10-25T06:00:00Z';
  const temperatureOnlyTime = '2026-10-25T12:00:00Z';
  const brightForecast = { weather: [
    { timestamp: coarseTime, temperature: 7, cloud_cover: 75 },
    { timestamp: secondTime, temperature: 4, precipitation: 0.5, icon: 'sleet' },
    { timestamp: firstTime, temperature: 0, precipitation: 0, icon: 'clear-night',
      relative_humidity: 82, wind_speed: 18, wind_gust_speed: 36, wind_direction: 120, pressure_msl: 1014, visibility: 7000 },
    { timestamp: temperatureOnlyTime, temperature: 6 },
    { timestamp: secondTime, temperature: 3 },
  ] };
  const harness = weatherHarness(t, {
    bright: brightSkyFixture({ timestamp: firstTime }),
    now: Date.parse(firstTime) + 10 * 60_000,
    brightForecast,
  });
  const response = await harness.request();
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.provider.forecast, 'DWD via Bright Sky');
  const { hour, day } = payload.forecast.forecastday[0];
  assert.deepEqual(hour.map(sample => sample.time), [
    '2026-10-25 02:00', '2026-10-25 02:00', '2026-10-25 07:00', '2026-10-25 13:00',
  ]);
  assert.deepEqual(hour.map(sample => sample.appearanceTimeMs),
    [firstTime, secondTime, coarseTime, temperatureOnlyTime].map(Date.parse));
  assert.deepEqual(hour.map(sample => sample.temp_c), [0, 4, 7, 6]);
  assert.equal(hour[0].time_epoch, Date.parse(firstTime) / 1000);
  assert.equal(hour[0].is_day, 0);
  assert.equal(hour[0].precipitationRateMmPerHour, 0);
  assert.equal(hour[0].humidity, 82);
  assert.equal(hour[0].wind_kph, 18);
  assert.equal(hour[0].gust_kph, 36);
  assert.equal(hour[0].wind_degree, 120);
  assert.equal(hour[0].pressure_mb, 1014);
  assert.equal(hour[0].vis_km, 7);
  assert.equal(hour[0].condition.icon, '/assets/images/weather/hourly/moon.svg');
  assert.equal(hour[1].precipitationRateMmPerHour, 0.5);
  assert.equal(hour[1].precipitationKind, 'mixed');
  assert.equal(hour[2].weatherCode, 2, 'uses actual instantaneous cloud cover for a coarse sample');
  assert.equal(hour[2].precip_mm, null);
  assert.equal(hour[2].precipitationRateMmPerHour, null);
  assert.equal(hour[3].weatherCode, null, 'a temperature alone cannot establish clear weather');
  assert.equal(hour[3].condition, null);
  assert.equal(day.weatherCode, 67);
});

test('unavailable forecast providers retain real current weather without inventing a daily temperature', async t => {
  const writes = [];
  const harness = weatherHarness(t, { brightForecast: null, cache: {
    match: async () => null,
    put: async request => writes.push(new URL(request.url).hostname),
  } });
  const response = await harness.request();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Cache-Control'), /\bno-store\b/);
  const payload = await response.json();
  assert.equal(payload.current.temp_c, 7);
  assert.equal(payload.weatherMeta.source, 'dwd-bright-sky');
  assert.equal(payload.forecastStatus, 'unavailable');
  assert.deepEqual(payload.forecast.forecastday, []);
  assert.equal(payload.provider.forecast, null);
  assert.equal(payload.weatherMeta.forecastProviderLabel, null);
  await Promise.all(harness.pending);
  assert.ok(!writes.includes('weather-cache.hundesalon-nika.internal'));
});

test('partial forecasts preserve only real dates and stay out of the complete cache', async t => {
  const writes = [];
  const harness = weatherHarness(t, { brightForecast: brightSkyForecastFixture(2), cache: {
    match: async () => null,
    put: async request => writes.push(new URL(request.url).hostname),
  } });
  const response = await harness.request();
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  const payload = await response.json();
  assert.equal(payload.forecastStatus, 'partial');
  assert.equal(payload.provider.forecast, 'DWD via Bright Sky');
  assert.deepEqual(payload.forecast.forecastday.map(day => day.date), ['2026-11-03', '2026-11-04']);
  assert.deepEqual(payload.forecast.forecastday.map(day => day.day.maxtemp_c), [14, 15]);
  await Promise.all(harness.pending);
  assert.ok(!writes.includes('weather-cache.hundesalon-nika.internal'));
});

test('forecast days start at local today across a UTC date boundary and exclude other calendar days', async t => {
  const now = Date.parse('2026-11-03T23:30:00Z');
  const harness = weatherHarness(t, {
    now,
    bright: brightSkyFixture({ timestamp: new Date(now - 30 * 60_000).toISOString() }),
    brightForecast: { weather: Array.from({ length: 7 }, (_, index) => ({
      timestamp: new Date(now + (index - 1) * 86_400_000).toISOString(), temperature: 9 + index,
    })) },
  });
  const payload = await (await harness.request()).json();
  const dates = payload.forecast.forecastday.map(day => day.date);
  assert.deepEqual(dates, ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']);
  assert.equal(new Set(dates).size, 5);
  assert.deepEqual(payload.forecast.forecastday.map(day => day.day.maxtemp_c), [10, 11, 12, 13, 14]);
  assert.equal(payload.forecastStatus, 'complete');
  assert.equal(payload.provider.forecast, 'DWD via Bright Sky');
  assert.equal(harness.requests.filter(url => url.pathname === '/weather').length, 1);
});

test('forecast providers skip boolean, array, object and blank temperatures while retaining real zero temperatures', async t => {
  const entries = [false, [], {}, ' '].map(temperature => ({
    time: new Date(CURRENT_TIME).toISOString(), temperature,
  })).concat([0, '0', 5].map((temperature, index) => ({
    time: new Date(CURRENT_TIME + (index + 1) * 24 * 60 * 60_000).toISOString(), temperature,
  })));
  const harness = weatherHarness(t, {
    brightForecast: { weather: entries.map(entry => ({
      timestamp: entry.time, temperature: entry.temperature, icon: 'cloudy',
    })) },
  });
  const payload = await (await harness.request()).json();
  assert.equal(payload.current.temp_c, 7);
  assert.equal(payload.forecastStatus, 'partial');
  assert.equal(payload.provider.forecast, 'DWD via Bright Sky');
  assert.deepEqual(payload.forecast.forecastday.map(day => day.date), ['2026-11-04', '2026-11-05', '2026-11-06']);
  assert.deepEqual(payload.forecast.forecastday.map(day => [day.day.mintemp_c, day.day.maxtemp_c]), [[0, 0], [0, 0], [5, 5]]);
});

test('freshness follows the station timestamp regardless of forecast availability', async t => {
  for (const [minutes, expected] of [[15, 'recent'], [16, 'current'], [30, 'current'], [31, 'delayed'], [45, 'delayed']]) {
    await t.test(String(minutes), async t => {
      const stationTime = new Date(CURRENT_TIME - minutes * 60_000).toISOString();
      const harness = weatherHarness(t, { bright: brightSkyFixture({ timestamp: stationTime }) });
      const response = await harness.request();
      const data = await response.json();
      assert.equal(data.weatherMeta.source, 'dwd-bright-sky');
      assert.equal(data.weatherMeta.freshness, expected);
      assert.equal(response.headers.get('X-Weather-Freshness'), expected);
      assert.equal(data.weatherMeta.time, stationTime);
      if (expected === 'delayed') assert.equal(response.headers.get('Cache-Control'), 'no-store');
    });
  }
});

test('outage reserve revalidates after five minutes, never relabels or renews an old report', async t => {
  const records = new Map();
  let outage = false;
  const harness = weatherHarness(t, {
    bright: () => outage ? new Response(null, { status: 503 }) : Response.json(brightSkyFixture({ timestamp: new Date(CURRENT_TIME).toISOString() })),
    brightForecast: () => outage ? new Response(null, { status: 503 }) : Response.json(brightSkyForecastFixture()),
    cache: {
      match: async request => records.get(request.url)?.clone() || null,
      put: async (request, response) => records.set(request.url, response.clone()),
    },
  });
  assert.equal((await harness.request()).status, 200);
  await Promise.all(harness.pending);
  outage = true;
  Date.now = () => CURRENT_TIME + 4 * 60_000;
  assert.equal((await harness.request()).headers.get('X-Weather-Cache'), 'HIT');
  for (const age of [5, 23, 30]) {
    Date.now = () => CURRENT_TIME + age * 60_000;
    const response = await harness.request();
    assert.equal(response.headers.get('X-Weather-Cache'), 'RESERVE');
    const data = await response.json();
    assert.equal(data.reserve, true);
    assert.equal(data.weatherMeta.observedAt, CURRENT_TIME);
    assert.equal(data.weatherMeta.fetchedAt, CURRENT_TIME);
    assert.equal(data.weatherMeta.freshness, age <= 15 ? 'recent' : 'current');
  }
  Date.now = () => CURRENT_TIME + 31 * 60_000;
  assert.equal((await harness.request()).status, 502);
});

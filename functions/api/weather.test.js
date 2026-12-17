import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers';

import {
  calculateApparentTemperature,
  normalizeBrightSkyCurrent,
  normalizeMetCurrent,
  onRequest,
  parseWeatherCoordinates,
  parseWeatherLocation,
  weatherCodeFromBrightSky,
  weatherCodeFromMetSymbol,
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

function metFixture(entries = Array.from({ length: 5 }, (_, index) => ({
  time: new Date(CURRENT_TIME + index * 24 * 60 * 60_000).toISOString(), temperature: 8 + index,
}))) {
  return { properties: {
    meta: { updated_at: new Date(CURRENT_TIME - 60 * 60_000).toISOString() },
    timeseries: entries.map(({ time, temperature, cloud = 75 }) => ({
      time, data: {
        instant: { details: { air_temperature: temperature, cloud_area_fraction: cloud } },
        next_1_hours: { summary: { symbol_code: 'cloudy' } },
      },
    })),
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
    weatherMeta: { time: new Date().toISOString(), forecastProviderLabel: 'MET Norway' },
    provider: { forecast: 'MET Norway' },
    forecastStatus: 'complete',
    forecast: { forecastday: Array.from({ length: 5 }, (_, index) => ({
      date: new Date(today + index * 24 * 60 * 60_000).toISOString().slice(0, 10),
      day: { mintemp_c: 5 + index, maxtemp_c: 10 + index },
    })) },
  };
}

function weatherHarness(t, {
  bright = brightSkyFixture(), met = metFixture(), brightForecast = null,
  cache = null, expires, now = CURRENT_TIME, timeZone = 'Europe/Berlin',
  coordinates = COORDINATES, timeZoneMetadata = null,
} = {}) {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  const originalNow = Date.now;
  const calls = [];
  const requests = [];
  Date.now = () => now;
  globalThis.caches = cache ? { default: cache } : undefined;
  globalThis.fetch = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input);
    calls.push(url.hostname);
    requests.push(url);
    const payload = url.hostname === 'api.open-meteo.com' ? timeZoneMetadata
      : url.hostname === 'api.met.no' ? met : url.pathname === '/weather' ? brightForecast : bright;
    if (typeof payload === 'function') return payload(url, options);
    if (payload instanceof Error) throw payload;
    return payload ? Response.json(payload, { headers: expires ? { Expires: expires } : {} })
      : new Response(null, { status: 503 });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
    Date.now = originalNow;
  });
  const pending = [];
  return {
    calls, requests, pending,
    request: () => {
      const url = new URL('https://hundesalon-nika.com/api/weather');
      url.searchParams.set('latitude', String(coordinates.latitude));
      url.searchParams.set('longitude', String(coordinates.longitude));
      if (timeZone !== null) url.searchParams.set('timezone', timeZone);
      return onRequest({ request: new Request(url), waitUntil: operation => pending.push(operation) });
    },
  };
}

function currentDayFixture(provider, token, utc, coordinates, nowMs = Date.parse(utc), timeZone = 'UTC') {
  if (provider === 'DWD') {
    return normalizeBrightSkyCurrent(brightSkyFixture({ timestamp: utc, icon: token }), coordinates, timeZone, nowMs);
  }
  const payload = metFixture([{ time: utc, temperature: 8 }]);
  payload.properties.timeseries[0].data.next_1_hours.summary.symbol_code = token;
  return normalizeMetCurrent(payload, coordinates, timeZone, nowMs);
}

for (const provider of ['DWD', 'MET']) {
  test(`${provider} neutral weather tokens use the observation's astronomical night`, () => {
    const utc = '2026-11-07T20:30:00Z', point = { latitude: 51.21, longitude: 6.77 };
    for (const token of ['cloudy', 'rain', 'fog']) {
      assert.equal(currentDayFixture(provider, token, utc, point).isDay, 0, `${token} has no day/night suffix`);
    }
  });

  test(`${provider} neutral tokens preserve day at the ideal sunrise before the solar centre reaches zero`, () => {
    const point = { latitude: 51.21, longitude: 6.77 };
    // Shared NOAA geometry: -0.7498 degrees at 06:35Z is above the -0.833-degree
    // ideal-horizon sunrise threshold; -1.4610 degrees at 06:30Z is still below it.
    assert.equal(currentDayFixture(provider, 'cloudy', '2026-11-07T06:35:00Z', point).isDay, 1);
    assert.equal(currentDayFixture(provider, 'cloudy', '2026-11-07T06:30:00Z', point).isDay, 0);
  });

  test(`${provider} neutral tokens use the accepted UTC observation instead of fetch time or timezone labels`, () => {
    const utc = '2026-03-20T17:30:00Z', fetchedAt = Date.parse('2026-03-20T19:00:00Z');
    const point = { latitude: 0, longitude: 0 };
    for (const zone of ['Europe/Berlin', 'Pacific/Kiritimati']) {
      const current = currentDayFixture(provider, 'cloudy', utc, point, fetchedAt, zone);
      assert.equal(current.isDay, 1, 'the 90-minute-old observation precedes sunset; fetch time is already night');
      assert.equal(current.time, utc);
      assert.equal(current.fetchedAt, fetchedAt);
    }
  });

  test(`${provider} neutral tokens work across hemispheres, the date line, zero coordinates and polar seasons`, async t => {
    for (const [label, utc, latitude, longitude, expected] of [
      ['Sydney morning', '2026-11-07T20:30:00Z', -33.8688, 151.2093, 1],
      ['date-line daylight', '2026-11-07T20:30:00Z', 1.8721, -157.4278, 1],
      ['zero-point midnight', '2026-03-20T00:00:00Z', 0, 0, 0],
      ['north polar day', '2026-06-21T00:00:00Z', 90, 0, 1],
      ['north polar night', '2026-12-21T12:00:00Z', 90, 0, 0],
      ['south polar night', '2026-06-21T12:00:00Z', -90, 0, 0],
    ]) {
      await t.test(label, () => {
        assert.equal(currentDayFixture(provider, 'cloudy', utc, { latitude, longitude }).isDay, expected);
      });
    }
  });

  test(`${provider} explicit day/night tokens retain priority over the astronomical fallback`, () => {
    const dayToken = provider === 'DWD' ? 'clear-day' : 'clearsky_day';
    const nightToken = provider === 'DWD' ? 'clear-night' : 'clearsky_night';
    assert.equal(currentDayFixture(provider, dayToken, '2026-11-07T20:30:00Z', { latitude: 51.21, longitude: 6.77 }).isDay, 1);
    assert.equal(currentDayFixture(provider, nightToken, '2026-11-07T20:30:00Z', { latitude: -33.8688, longitude: 151.2093 }).isDay, 0);
  });
}

test('neutral nighttime API observations return a night icon without changing the daily forecast context', async t => {
  const utc = '2026-11-03T20:30:00Z';
  const harness = weatherHarness(t, {
    now: Date.parse(utc), bright: brightSkyFixture({ timestamp: utc, icon: 'cloudy', cloud_cover: 100 }),
    met: metFixture(Array.from({ length: 5 }, (_, index) => ({
      time: new Date(Date.parse(utc) + index * 24 * 60 * 60_000).toISOString(), temperature: 8 + index,
    }))),
  });
  const response = await harness.request(), payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.weatherMeta.isDay, 0);
  assert.equal(payload.current.is_day, 0);
  assert.match(payload.current.condition.icon, /\/night\/122\.png$/);
  assert.equal(payload.current.condition.code, 1009);
  assert.equal(payload.current.cloud, 100);
  assert.equal(payload.weatherMeta.time, utc);
  assert.deepEqual(payload.forecast.forecastday.map(day => day.date), ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
  for (const day of payload.forecast.forecastday) assert.match(day.day.condition.icon, /\/day\/122\.png$/);
});

test('mixed sky summaries use the same local period cloud average as the tile without rewriting hours', async t => {
  const samples = [
    [3, 12, 100, 'cloudy'],
    [4, 8, 87.5, 'cloudy'], [4, 9, 91.4, 'cloudy'],
    [4, 10, 44.5, 'partlycloudy_day'], [4, 11, 72.7, 'partlycloudy_day'],
    [4, 12, 30.5, 'fair_day'], [4, 13, 27.3, 'fair_day'],
    [4, 14, 2.3, 'clearsky_day'], [4, 15, 3.9, 'clearsky_day'],
    [4, 19, 100, 'cloudy'], [4, 20, 80, 'partlycloudy_night'],
    [5, 10, 20, 'fair_day'], [5, 11, null, 'cloudy'],
    [6, 12, 45, 'cloudy'],
  ];
  const met = metFixture(samples.map(([date, hour, cloud]) => ({
    time: new Date(Date.UTC(2026, 10, date, hour)).toISOString(), temperature: 10, cloud,
  })));
  for (const [index, entry] of met.properties.timeseries.entries()) {
    entry.data.next_1_hours.summary.symbol_code = samples[index][3];
  }
  const harness = weatherHarness(t, { met });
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
  const events = ['fog', 'rain', 'snow', 'rainandthunder'];
  const met = metFixture(events.flatMap((_, index) => [5, 50].map((cloud, offset) => ({
    time: new Date(Date.UTC(2026, 10, 3 + index, 12 + offset)).toISOString(), temperature: 5, cloud,
  }))));
  for (const [index, entry] of met.properties.timeseries.entries()) {
    entry.data.next_1_hours.summary.symbol_code = index % 2 ? events[Math.floor(index / 2)] : 'clearsky_day';
  }
  const harness = weatherHarness(t, { met });
  const { forecast } = await (await harness.request()).json();
  assert.deepEqual(forecast.forecastday.map(entry => entry.day.periods.day.weatherCode), [45, 63, 73, 95]);
});

test('MET daily forecasts expose measured local daylight and nighttime periods independently', async t => {
  const samples = [
    { time: '2026-11-03T12:00:00Z', temperature: 9, cloud: 10, symbol: 'clearsky_day', wind: 2 },
    { time: '2026-11-03T13:00:00Z', temperature: 12, cloud: 20, symbol: 'clearsky_day', wind: 3 },
    { time: '2026-11-03T20:00:00Z', temperature: 7, cloud: 85, symbol: 'heavyrain_day', wind: 6 },
    { time: '2026-11-03T21:00:00Z', temperature: 3, cloud: 95, symbol: 'lightrain', wind: 4 },
    { time: '2026-11-04T00:15:00+01:00', temperature: -2, cloud: 45, symbol: 'snow', wind: 0 },
    { time: '2026-11-05T12:00:00Z', temperature: 8, cloud: null },
    { time: '2026-11-06T12:00:00Z', temperature: 8, cloud: 30, symbol: 'fair_day' },
  ];
  const met = metFixture(samples);
  for (const [index, entry] of met.properties.timeseries.entries()) {
    const sample = samples[index];
    entry.data.instant.details.wind_speed = sample.wind;
    entry.data.next_1_hours.summary.symbol_code = sample.symbol;
    entry.data.next_1_hours.details = { precipitation_amount: 0.3 };
  }
  const harness = weatherHarness(t, { met });
  const payload = await (await harness.request()).json();
  const [first, second, unknown, daylightOnly] = payload.forecast.forecastday.map(entry => entry.day);
  assert.deepEqual([first.maxtemp_c, first.mintemp_c, first.totalprecip_mm], [12, 3, 1.2]);
  const { day, night } = first.periods;
  assert.deepEqual([day.temp_c, day.temp_f, day.avgcloud, day.maxwind_kph], [12, 53.6, 15, 10.8]);
  assert.deepEqual([night.temp_c, night.temp_f, night.avgcloud, night.maxwind_kph, night.weatherCode], [3, 37.4, 90, 21.6, 65]);
  assert.match(day.condition.icon, /\/day\/113\.png$/);
  assert.match(night.condition.icon, /\/night\//);
  assert.equal(day.totalprecip_mm, undefined);
  assert.equal(night.totalprecip_mm, undefined);
  assert.deepEqual(Object.keys(second.periods), ['night']);
  assert.equal(second.periods.night.temp_c, -2, '23:15 UTC is part of the next local calendar date');
  assert.equal(second.periods.night.maxwind_kph, 0);
  assert.equal(unknown.maxtemp_c, 8);
  assert.equal(unknown.periods, undefined, 'temperature without condition evidence is not presented as a fabricated clear period');
  assert.deepEqual(Object.keys(daylightOnly.periods), ['day']);
  assert.equal(daylightOnly.periods.day.maxwind_kph, undefined);
});

test('MET forecast details use their own pressure, true gusts and matching apparent temperature without current visibility', async t => {
  const samples = [
    { time: '2026-11-03T12:00:00Z', temperature: 8, apparent: 6, pressure: 1000, gust: 5, humidity: 50 },
    { time: '2026-11-03T13:00:00Z', temperature: 10, apparent: 7, pressure: 1004, gust: 6, humidity: 70 },
    { time: '2026-11-03T20:00:00Z', temperature: 4, apparent: 2, pressure: 1010, gust: 9, humidity: 80 },
    { time: '2026-11-03T21:00:00Z', temperature: 1, apparent: -3, pressure: 1014, gust: 2, humidity: 100 },
    ...[4, 5, 6].map(day => ({ time: `2026-11-0${day}T12:00:00Z`, temperature: 9 })),
  ];
  const met = metFixture(samples);
  for (const [index, entry] of met.properties.timeseries.entries()) {
    const sample = samples[index];
    Object.assign(entry.data.instant.details, {
      apparent_air_temperature: sample.apparent, air_pressure_at_sea_level: sample.pressure,
      wind_speed_of_gust: sample.gust, relative_humidity: sample.humidity, wind_speed: 3,
    });
  }
  const harness = weatherHarness(t, { met, bright: brightSkyFixture({ pressure_msl: 1030, visibility: 48000, wind_gust_speed_10: 80 }) });
  const payload = await (await harness.request()).json();
  assert.equal(payload.current.pressure_mb, 1030);
  assert.equal(payload.current.vis_km, 48);
  const [first, missing] = payload.forecast.forecastday.map(entry => entry.day);
  assert.equal(first.pressure_mb, 1007);
  assert.equal(first.gust_kph, 32.4);
  assert.equal(first.avgvis_km, null, 'MET supplies no visibility; the current DWD observation is not a forecast');
  const { day, night } = first.periods;
  assert.deepEqual([day.temp_c, day.feelslike_c, day.feelslike_f, day.pressure_mb, day.avghumidity], [10, 7, 44.6, 1002, 60]);
  assert.deepEqual([night.temp_c, night.feelslike_c, night.feelslike_f, night.pressure_mb, night.avghumidity], [1, -3, 26.6, 1012, 90]);
  assert.equal(day.gust_kph, 21.6);
  assert.equal(night.gust_kph, 32.4);
  assert.equal(day.maxwind_kph, 10.8, 'ordinary wind and gusts remain distinct');
  for (const value of [day, night, missing, missing.periods.day]) {
    assert.equal(value.avgvis_km, null);
    assert.equal(value.avgvis_miles, null);
  }
  for (const key of ['pressure_mb', 'pressure_in', 'gust_kph', 'gust_mph', 'avghumidity', 'feelslike_c', 'feelslike_f']) {
    assert.equal(missing.periods.day[key], null, key);
  }
});

test('forecast apparent temperature is unavailable when the hour of the displayed extreme has no apparent reading', async t => {
  const met = metFixture([
    { time: '2026-11-03T12:00:00Z', temperature: 8 },
    { time: '2026-11-03T13:00:00Z', temperature: 10 },
    ...[4, 5, 6].map(day => ({ time: `2026-11-0${day}T12:00:00Z`, temperature: 9 })),
  ]);
  met.properties.timeseries[0].data.instant.details.apparent_air_temperature = 6;
  const harness = weatherHarness(t, { met });
  const payload = await (await harness.request()).json();
  assert.equal(payload.forecast.forecastday[0].day.periods.day.temp_c, 10);
  assert.equal(payload.forecast.forecastday[0].day.periods.day.feelslike_c, null);
});

test('Bright Sky forecast pressure, visibility and gusts retain their real units and separate day/night readings', async t => {
  const brightForecast = brightSkyForecastFixture();
  Object.assign(brightForecast.weather[0], { pressure_msl: 1000, visibility: 0, wind_gust_speed: 0 });
  Object.assign(brightForecast.weather[1], { pressure_msl: 1020, visibility: 8000, wind_gust_speed: 36 });
  const harness = weatherHarness(t, { met: null, brightForecast, bright: brightSkyFixture({ visibility: 50000, wind_gust_speed_10: 70 }) });
  const payload = await (await harness.request()).json();
  const first = payload.forecast.forecastday[0].day;
  assert.deepEqual([first.pressure_mb, first.avgvis_km, first.gust_kph, first.maxwind_kph], [1010, 4, 36, 18]);
  assert.equal(first.gust_mph, 22.4);
  assert.deepEqual([first.periods.day.pressure_mb, first.periods.day.avgvis_km, first.periods.day.gust_kph], [1000, 0, 0]);
  assert.deepEqual([first.periods.night.pressure_mb, first.periods.night.avgvis_km, first.periods.night.gust_kph], [1020, 8, 36]);
  assert.equal(first.periods.day.feelslike_c, null, 'Bright Sky has no apparent-temperature field in this forecast contract');
  assert.equal(first.periods.night.feelslike_f, null);
});

test('forecast optional readings reject missing or malformed values and preserve measured zeros', async t => {
  for (const value of [null, '', false, [], {}, -1]) {
    await t.test(JSON.stringify(value), async t => {
      const forecast = brightSkyForecastFixture();
      for (const hour of forecast.weather) Object.assign(hour, { pressure_msl: value, visibility: value, wind_gust_speed: value, relative_humidity: value });
      const harness = weatherHarness(t, { met: null, brightForecast: forecast });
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
    const harness = weatherHarness(t, { met: null, brightForecast: forecast });
    const payload = await (await harness.request()).json();
    const { day } = payload.forecast.forecastday[0];
    for (const metrics of [day, day.periods.day, day.periods.night]) {
      for (const key of ['avgvis_km', 'avgvis_miles', 'gust_kph', 'gust_mph', 'avghumidity']) assert.equal(metrics[key], 0, key);
    }
  });
});

test('current provider gaps stay null instead of becoming ordinary wind, air temperature or zero visibility', async t => {
  for (const provider of ['DWD', 'MET']) {
    await t.test(provider, async t => {
      const met = metFixture();
      for (const entry of met.properties.timeseries) entry.data.instant.details.wind_speed = 2;
      const harness = weatherHarness(t, {
        met, bright: provider === 'MET' ? null : brightSkyFixture({ relative_humidity: null, pressure_msl: null }),
      });
      const payload = await (await harness.request()).json();
      assert.equal(payload.current.wind_kph, provider === 'MET' ? 7.2 : 8);
      for (const key of ['gust_kph', 'gust_mph', 'feelslike_c', 'feelslike_f', 'vis_km', 'vis_miles', 'pressure_mb', 'pressure_in', 'humidity']) {
        assert.equal(payload.current[key], null, `${provider}: ${key}`);
      }
    });
  }
});

test('MET current normalization preserves genuine apparent temperature and calm gusts', () => {
  const met = metFixture();
  Object.assign(met.properties.timeseries[0].data.instant.details, { apparent_air_temperature: 0, wind_speed: 2, wind_speed_of_gust: 0 });
  const current = normalizeMetCurrent(met, COORDINATES, 'Europe/Berlin', CURRENT_TIME);
  assert.equal(current.apparentTemperature, 0);
  assert.equal(current.gustKph, 0);
});

test('missing, automatic and invalid time zones resolve from the selected coordinates worldwide', async t => {
  for (const [label, coordinates, timeZone, expected] of [
    ['Sydney', { latitude: -33.8688, longitude: 151.2093 }, null, 'Australia/Sydney'],
    ['Tokyo', { latitude: 35.6762, longitude: 139.6503 }, 'auto', 'Asia/Tokyo'],
    ['date line', { latitude: 1.8721, longitude: -157.4278 }, 'Invalid/Zone', 'Pacific/Kiritimati'],
    ['pole', { latitude: 90, longitude: 0 }, null, 'Etc/GMT'],
    ['zero-zero', { latitude: 0, longitude: 0 }, 'auto', 'GMT'],
  ]) {
    await t.test(label, async t => {
      const harness = weatherHarness(t, { coordinates, timeZone, timeZoneMetadata: { timezone: expected } });
      const response = await harness.request();
      assert.equal(response.status, 200);
      const payload = await response.json();
      assert.equal(payload.location.tz_id, expected);
      assert.equal(payload.weatherMeta.timezone, expected);
      assert.equal(payload.location.lat, coordinates.latitude);
      assert.equal(payload.location.lon, coordinates.longitude);
      const lookups = harness.requests.filter(url => url.hostname === 'api.open-meteo.com');
      assert.equal(lookups.length, 1);
      assert.equal(lookups[0].pathname, '/v1/forecast');
      assert.deepEqual([...lookups[0].searchParams.keys()].sort(), ['forecast_days', 'latitude', 'longitude', 'timezone']);
      assert.equal(lookups[0].searchParams.get('timezone'), 'auto');
      assert.equal(lookups[0].searchParams.get('forecast_days'), '1');
      assert.equal(Number(lookups[0].searchParams.get('latitude')), coordinates.latitude);
      assert.equal(Number(lookups[0].searchParams.get('longitude')), coordinates.longitude);
    });
  }
});

test('a valid explicit IANA time zone avoids the automatic metadata request', async t => {
  const harness = weatherHarness(t, { timeZone: 'Asia/Tokyo' });
  const payload = await (await harness.request()).json();
  assert.equal(payload.location.tz_id, 'Asia/Tokyo');
  assert.equal(harness.requests.some(url => url.hostname === 'api.open-meteo.com'), false);
});

test('automatic time zones are cached by five-decimal coordinates for a day without charging healthy weather hits', async t => {
  const entries = new Map(), writes = [], reads = [];
  const cache = {
    match: async request => { reads.push(request.url); return entries.get(request.url)?.clone() || null; },
    put: async (request, response) => {
      writes.push(request.url);
      entries.set(request.url, response.clone());
    },
  };
  const harness = weatherHarness(t, { cache, timeZone: null, coordinates: { latitude: -33.8688, longitude: 151.2093 }, timeZoneMetadata: { timezone: 'Australia/Sydney' } });
  assert.equal((await harness.request()).status, 200);
  await Promise.all(harness.pending);
  const timeZoneKey = writes.find(url => new URL(url).hostname === 'weather-timezone-cache.hundesalon-nika.internal');
  assert.equal(new URL(timeZoneKey).pathname, '/v1/-33.86880/151.20930');
  assert.equal(entries.get(timeZoneKey).headers.get('Cache-Control'), 'max-age=86400');
  assert.deepEqual(await entries.get(timeZoneKey).clone().json(), { timezone: 'Australia/Sydney', expiresAt: CURRENT_TIME + 86400000 });
  const rateKey = writes.find(url => new URL(url).hostname === 'rate-limit.hundesalon-nika.internal');
  entries.set(rateKey, new Response('24'));
  const networkCalls = harness.calls.length, writeCount = writes.length;
  const rateReads = reads.filter(url => new URL(url).hostname === 'rate-limit.hundesalon-nika.internal').length;
  const response = await harness.request();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Weather-Cache'), 'HIT');
  assert.equal((await response.json()).location.tz_id, 'Australia/Sydney');
  assert.equal(harness.calls.length, networkCalls);
  assert.equal(writes.length, writeCount);
  assert.equal(reads.filter(url => new URL(url).hostname === 'rate-limit.hundesalon-nika.internal').length, rateReads);
});

test('expired time-zone metadata is resolved again instead of reusing another local time', async t => {
  const harness = weatherHarness(t, {
    timeZone: null, timeZoneMetadata: { timezone: 'Asia/Tokyo' },
    cache: {
      match: async request => new URL(request.url).hostname === 'weather-timezone-cache.hundesalon-nika.internal'
        ? Response.json({ timezone: 'Europe/Berlin', expiresAt: CURRENT_TIME - 1 }) : null,
      put: async () => {},
    },
  });
  const payload = await (await harness.request()).json();
  assert.equal(payload.location.tz_id, 'Asia/Tokyo');
  assert.equal(harness.calls.filter(host => host === 'api.open-meteo.com').length, 1);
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

test('unavailable or malformed time-zone metadata returns 503 without inventing Berlin or UTC', async t => {
  for (const metadata of [null, {}, { timezone: 'Invalid/Zone' }, new Error('metadata unavailable')]) {
    await t.test(String(metadata?.timezone || metadata), async t => {
      const harness = weatherHarness(t, { timeZone: null, timeZoneMetadata: metadata });
      const response = await harness.request();
      assert.equal(response.status, 503);
      const payload = await response.json();
      assert.equal(payload.location, undefined);
      assert.deepEqual(harness.calls, ['api.open-meteo.com']);
    });
  }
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
    assert.equal(normalizeMetCurrent(metFixture([
      { time: new Date(CURRENT_TIME).toISOString(), temperature },
    ]), COORDINATES, 'Europe/Berlin', CURRENT_TIME), null);
  }
  for (const temperature of [0, '0', ' 0 ', -2, '-2.5']) {
    assert.equal(normalizeBrightSkyCurrent(brightSkyFixture({ temperature }), COORDINATES, 'Europe/Berlin', CURRENT_TIME).temperature, Number(temperature));
    assert.equal(normalizeMetCurrent(metFixture([
      { time: new Date(CURRENT_TIME).toISOString(), temperature },
    ]), COORDINATES, 'Europe/Berlin', CURRENT_TIME).temperature, Number(temperature));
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

test('MET precipitation is the following hour total and unknown or invalid amounts never become zero rain', () => {
  for (const value of [0, '0', 2.4, null, undefined, -1, ' ', false, [], {}, NaN, Infinity]) {
    const payload = metFixture();
    payload.properties.timeseries[0].data.next_1_hours.details = { precipitation_amount: value };
    const current = normalizeMetCurrent(payload, COORDINATES, 'Europe/Berlin', CURRENT_TIME);
    const expected = [0, '0', 2.4].includes(value) ? Number(value) : null;
    assert.equal(current.precipitation, expected);
    assert.equal(current.precipitationRateMmPerHour, expected);
    assert.equal(current.precipitationIntervalSeconds, expected === null ? null : 3600);
  }
});

test('explicit Bright Sky hail is retained ahead of a generic thunderstorm icon without inventing hail from sleet', () => {
  const current = normalizeBrightSkyCurrent(brightSkyFixture({ condition: 'hail', icon: 'thunderstorm' }), COORDINATES, 'Europe/Berlin', CURRENT_TIME);
  assert.equal(current.weatherCode, 96);
  assert.equal(current.precipitationKind, null);
  const mixed = normalizeBrightSkyCurrent(brightSkyFixture({ condition: 'sleet', icon: 'sleet' }), COORDINATES, 'Europe/Berlin', CURRENT_TIME);
  assert.equal(mixed.weatherCode, 67);
  assert.equal(mixed.precipitationKind, 'mixed');
  const met = metFixture();
  met.properties.timeseries[0].data.next_1_hours.summary.symbol_code = 'heavysleetshowers_day';
  const metMixed = normalizeMetCurrent(met, COORDINATES, 'Europe/Berlin', CURRENT_TIME);
  assert.equal(metMixed.weatherCode, 81);
  assert.equal(metMixed.precipitationKind, 'mixed');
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

test('daily precipitation keeps the strongest original condition code instead of losing shower intensity', async t => {
  const met = metFixture(Array.from({ length: 4 }, (_, index) => ({ time: new Date(CURRENT_TIME + index * 3600_000).toISOString(), temperature: 8 })));
  for (const [index, symbol] of ['lightrainshowers_day', 'rainshowers_day', 'heavyrainshowers_day', 'lightrainshowers_day'].entries()) {
    met.properties.timeseries[index].data.next_1_hours.summary.symbol_code = symbol;
  }
  const harness = weatherHarness(t, { met });
  const payload = await (await harness.request()).json();
  assert.equal(payload.forecast.forecastday[0].day.weatherCode, 82);
  assert.equal(weatherCodeFromMetSymbol('lightrainshowers_day'), 80);
  assert.equal(weatherCodeFromMetSymbol('rainshowers_day'), 81);
  assert.equal(weatherCodeFromMetSymbol('heavyrainshowers_day'), 82);
});

test('light showers never replace heavier continuous precipitation in the daily weather code', async t => {
  for (const [label, heavy, light, expected] of [
    ['rain', 'heavyrain_day', 'lightrainshowers_day', 65],
    ['snow', 'heavysnow_day', 'lightsnowshowers_day', 75],
  ]) {
    for (const reversed of [false, true]) await t.test(`${label}, heavy ${reversed ? 'last' : 'first'}`, async t => {
      const met = metFixture(Array.from({ length: 2 }, (_, index) => ({
        time: new Date(CURRENT_TIME + index * 3600_000).toISOString(), temperature: 8,
      })));
      const symbols = reversed ? [light, heavy] : [heavy, light];
      symbols.forEach((symbol, index) => { met.properties.timeseries[index].data.next_1_hours.summary.symbol_code = symbol; });
      const harness = weatherHarness(t, { met });
      const payload = await (await harness.request()).json();
      assert.equal(payload.forecast.forecastday[0].day.weatherCode, expected);
    });
  }
});

test('Bright Sky daily backup retains explicit hail when its generic icon reports thunderstorm', async t => {
  const brightForecast = brightSkyForecastFixture();
  brightForecast.weather[0].condition = 'hail';
  brightForecast.weather[0].icon = 'thunderstorm';
  const harness = weatherHarness(t, { met: null, brightForecast });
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

test('MET cloud layers retain separate model timing, physical percentages and zero without summing overlaps', () => {
  const payload = metFixture();
  Object.assign(payload.properties.timeseries[0].data.instant.details, {
    cloud_area_fraction: 59.4, cloud_area_fraction_low: 0, cloud_area_fraction_medium: 42.2, cloud_area_fraction_high: 28.9,
  });
  const actual = normalizeMetCurrent(payload, COORDINATES, 'Europe/Berlin', CURRENT_TIME);
  assert.deepEqual(actual.cloudLayers, {
    low: 0, mid: 42.2, high: 28.9, total: 59.4, source: 'met-norway-locationforecast',
    validTime: new Date(CURRENT_TIME).toISOString(), modelUpdatedAt: payload.properties.meta.updated_at, fetchedAt: CURRENT_TIME,
  });
  assert.equal(actual.cloudCover, 59.4);
  assert.notEqual(actual.cloudLayers.total, actual.cloudLayers.low + actual.cloudLayers.mid + actual.cloudLayers.high);
});

test('missing and malformed cloud layers stay unknown instead of creating a clear lower sky', () => {
  assert.equal(normalizeMetCurrent(metFixture(), COORDINATES, 'Europe/Berlin', CURRENT_TIME).cloudLayers, null);
  for (const invalid of [null, undefined, '', ' ', false, true, [], {}, -1, 101, NaN, Infinity]) {
    const payload = metFixture();
    Object.assign(payload.properties.timeseries[0].data.instant.details, {
      cloud_area_fraction_low: invalid, cloud_area_fraction_medium: invalid, cloud_area_fraction_high: invalid,
    });
    assert.equal(normalizeMetCurrent(payload, COORDINATES, 'Europe/Berlin', CURRENT_TIME).cloudLayers, null);
  }
  const partial = metFixture();
  partial.properties.timeseries[0].data.instant.details.cloud_area_fraction_high = 100;
  const layers = normalizeMetCurrent(partial, COORDINATES, 'Europe/Berlin', CURRENT_TIME).cloudLayers;
  assert.equal(layers.low, null);
  assert.equal(layers.mid, null);
  assert.equal(layers.high, 100);
});

test('independent model layers survive the combined cache without replacing observed cloud totals or condition', async t => {
  const met = metFixture(), records = new Map();
  Object.assign(met.properties.timeseries[0].data.instant.details, {
    cloud_area_fraction: 80, cloud_area_fraction_low: 0, cloud_area_fraction_medium: 0, cloud_area_fraction_high: 80,
  });
  const harness = weatherHarness(t, {
    bright: brightSkyFixture({ cloud_cover: 100, icon: 'cloudy' }), met,
    cache: {
      match: async request => records.get(request.url)?.clone() || null,
      put: async (request, response) => { records.set(request.url, response.clone()); },
    },
  });
  const first = await (await harness.request()).json();
  assert.equal(first.weatherMeta.source, 'dwd-bright-sky');
  assert.equal(first.weatherMeta.cloudCover, 100);
  assert.equal(first.current.cloud, 100);
  assert.equal(first.current.condition.code, 1009);
  assert.equal(first.weatherMeta.cloudLayers.source, 'met-norway-locationforecast');
  assert.equal(first.weatherMeta.cloudLayers.total, 80);
  assert.equal(first.weatherMeta.cloudLayers.low, 0);
  assert.equal(first.forecast.forecastday[0].day.cloudLayers.total, 80);
  assert.equal(first.forecast.forecastday[1].day.cloudLayers, undefined, 'a date without samples does not borrow current layer evidence');
  assert.equal(harness.requests.find(url => url.hostname === 'api.met.no').pathname, '/weatherapi/locationforecast/2.0/complete');
  await Promise.all(harness.pending);
  const networkCalls = harness.calls.length;
  const cached = await harness.request();
  assert.equal(cached.headers.get('X-Weather-Cache'), 'HIT');
  assert.deepEqual((await cached.json()).weatherMeta.cloudLayers, first.weatherMeta.cloudLayers);
  assert.equal(harness.calls.length, networkCalls);
});

test('MET current selection uses the closest valid temperature and time, not the first array entry', () => {
  const payload = metFixture([
    { time: new Date(CURRENT_TIME - 6 * 60 * 60_000).toISOString(), temperature: 1 },
    { time: new Date(CURRENT_TIME + 60 * 60_000).toISOString(), temperature: 20 },
    { time: new Date(CURRENT_TIME - 60 * 60_000).toISOString(), temperature: 3 },
    { time: new Date(CURRENT_TIME - 5 * 60_000).toISOString(), temperature: null },
    { time: new Date(CURRENT_TIME - 10 * 60_000).toISOString(), temperature: 7 },
    { time: 'invalid', temperature: 30 },
  ]);
  const current = normalizeMetCurrent(payload, COORDINATES, 'Europe/Berlin', CURRENT_TIME);
  assert.equal(current.temperature, 7);
  assert.equal(current.validAt, CURRENT_TIME - 10 * 60_000);
  assert.equal(current.fetchedAt, CURRENT_TIME);
  assert.equal(current.forecastUpdatedAt, payload.properties.meta.updated_at);
  assert.equal(normalizeMetCurrent(metFixture([{ time: 'invalid', temperature: 7 }]), COORDINATES, 'Europe/Berlin', CURRENT_TIME), null);
  assert.equal(normalizeMetCurrent(metFixture([{ time: new Date(CURRENT_TIME + 11 * 60_000).toISOString(), temperature: 7 }]), COORDINATES, 'Europe/Berlin', CURRENT_TIME), null);
});

test('stale DWD observations fall back to fresh MET without claiming a new observation', async t => {
  const harness = weatherHarness(t, { bright: brightSkyFixture({ timestamp: new Date(CURRENT_TIME - 6 * 60 * 60_000).toISOString() }) });
  const response = await harness.request();
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.current.temp_c, 8);
  assert.equal(payload.weatherMeta.source, 'met-norway-locationforecast');
  assert.equal(payload.current.last_updated_epoch, CURRENT_TIME / 1000);
});

test('missing DWD cloud cover uses real fresh MET with field attribution while retaining DWD observations', async t => {
  const harness = weatherHarness(t, { bright: brightSkyFixture({ cloud_cover: null }) });
  const payload = await (await harness.request()).json();
  assert.equal(payload.current.temp_c, 7);
  assert.equal(payload.current.cloud, 75);
  assert.equal(payload.current.condition.text, 'Partly cloudy');
  assert.equal(payload.weatherMeta.cloudCover, 75);
  assert.deepEqual(payload.weatherMeta.fieldSources.cloudCover, { source: 'met-norway-locationforecast', time: new Date(CURRENT_TIME).toISOString() });
});

test('unknown cloud cover stays null when no fresh fallback exists, rather than clearing overcast skies', async t => {
  const harness = weatherHarness(t, { bright: brightSkyFixture({ cloud_cover: null }), met: null });
  const payload = await (await harness.request()).json();
  assert.equal(payload.current.cloud, null);
  assert.equal(payload.weatherMeta.cloudCover, null);
  assert.equal(payload.current.condition.text, 'Overcast');
});

test('merged cloud measurements update only sky conditions and retain precipitation or visibility hazards', async t => {
  for (const [icon, cloud, code] of [['clear-night', 100, 3], ['cloudy', 0, 0], ['partly-cloudy-day', 75, 2],
    ['rain', 100, 63], ['fog', 0, 45], ['thunderstorm', 0, 95]]) {
    await t.test(`${icon} with ${cloud}% fallback cloud`, async t => {
      const harness = weatherHarness(t, {
        bright: brightSkyFixture({ cloud_cover: null, icon }),
        met: metFixture(Array.from({ length: 5 }, (_, index) => ({
          time: new Date(CURRENT_TIME + index * 86400000).toISOString(), temperature: 8, cloud,
        }))),
      });
      const payload = await (await harness.request()).json();
      assert.equal(payload.weatherMeta.weatherCode, code);
      assert.equal(payload.current.cloud, cloud);
      assert.equal(payload.current.temp_c, 7, 'merging the sky must preserve the DWD observation');
      assert.equal(payload.current.last_updated_epoch, (CURRENT_TIME - 30 * 60_000) / 1000);
      assert.deepEqual(payload.weatherMeta.fieldSources.cloudCover, {
        source: 'met-norway-locationforecast', time: new Date(CURRENT_TIME).toISOString(),
      });
      if (code <= 3) {
        assert.deepEqual(payload.weatherMeta.fieldSources.weatherCode, {
          source: 'met-norway-locationforecast', time: new Date(CURRENT_TIME).toISOString(), derivedFrom: 'cloudCover',
        });
      } else assert.equal(payload.weatherMeta.fieldSources.weatherCode, undefined, 'hazards retain their original source');
    });
  }
});

test('unusable provider timestamps return a temporary error instead of invented current weather', async t => {
  const harness = weatherHarness(t, {
    bright: brightSkyFixture({ timestamp: new Date(CURRENT_TIME + 11 * 60_000).toISOString() }),
    met: metFixture([{ time: new Date(CURRENT_TIME - 121 * 60_000).toISOString(), temperature: 8 }]),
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
  }, expires: new Date(CURRENT_TIME + 20 * 60_000).toUTCString() });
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

test('MET provider cache honors Expires across five-minute combined-cache misses and refetches after expiry', async t => {
  const records = new Map();
  const cache = {
    match: async request => {
      const url = new URL(request.url);
      if (url.hostname !== 'met-forecast-cache.hundesalon-nika.internal') return null;
      assert.match(url.pathname, /^\/v3\//);
      return records.get(request.url)?.clone() || null;
    },
    put: async (request, response) => {
      if (new URL(request.url).hostname === 'met-forecast-cache.hundesalon-nika.internal') {
        assert.equal(response.headers.get('Cache-Control'), 'max-age=1200');
        records.set(request.url, response.clone());
      }
    },
  };
  const harness = weatherHarness(t, { cache, expires: new Date(CURRENT_TIME + 20 * 60_000).toUTCString() });
  assert.equal((await harness.request()).status, 200);
  await Promise.all(harness.pending);
  Date.now = () => CURRENT_TIME + 6 * 60_000;
  assert.equal((await harness.request()).status, 200);
  assert.equal(harness.calls.filter(host => host === 'api.met.no').length, 1);
  Date.now = () => CURRENT_TIME + 21 * 60_000;
  assert.equal((await harness.request()).status, 200);
  assert.equal(harness.calls.filter(host => host === 'api.met.no').length, 2);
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

test('MET Norway timeseries maps to the fallback weather metadata', () => {
  const payload = {
    properties: {
      timeseries: [
        {
          time: '2026-07-28T16:00:00Z',
          data: {
            instant: {
              details: {
                air_pressure_at_sea_level: 1021.7,
                air_temperature: 24.4,
                cloud_area_fraction: 5.5,
                relative_humidity: 36.5,
                wind_from_direction: 302.4,
                wind_speed: 2.7,
              },
            },
            next_1_hours: {
              summary: { symbol_code: 'clearsky_day' },
              details: { precipitation_amount: 0 },
            },
          },
        },
      ],
    },
  };

  const current = normalizeMetCurrent(payload, COORDINATES, 'Europe/Berlin', Date.parse('2026-07-28T16:00:00Z'));
  assert.equal(current.source, 'met-norway-locationforecast');
  assert.equal(current.weatherCode, 0);
  assert.equal(current.temperature, 24.4);
  assert.equal(current.windSpeedKph, 9.72);
  assert.equal(current.isDay, 1);
  assert.equal(current.pressureMmHg, 766);
});

test('provider condition tokens map to WMO-compatible weather codes', () => {
  assert.equal(weatherCodeFromBrightSky('partly-cloudy-night', 50), 2);
  assert.equal(weatherCodeFromBrightSky('thunderstorm', 100), 95);
  assert.equal(weatherCodeFromMetSymbol('heavyrainshowersandthunder_day', 100), 95);
  assert.equal(weatherCodeFromMetSymbol('snowshowers_night', 100), 85);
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
         assert.match(new URL(request.url).pathname, /^\/v15\//);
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

test('a named location consumes one rate-limit allowance before reading cached weather', async () => {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  let upstreamCalls = 0;
  let limiterWrites = 0;
  globalThis.fetch = async url => {
    upstreamCalls += 1;
    assert.equal(new URL(url).searchParams.get('q'), 'Leipzig');
    return Response.json({
      features: [{ geometry: { coordinates: [12.3731, 51.3397] }, properties: { name: 'Leipzig' } }],
    });
  };
  globalThis.caches = {
    default: {
      match: async request =>
        new URL(request.url).hostname === 'rate-limit.hundesalon-nika.internal'
          ? null
          : Response.json(cachedWeatherFixture()),
      put: async (request, response) => {
        assert.equal(new URL(request.url).hostname, 'rate-limit.hundesalon-nika.internal');
        assert.equal(await response.text(), '1');
        limiterWrites += 1;
      },
    },
  };

  try {
    const response = await onRequest({
      request: new Request('https://hundesalon-nika.com/api/weather?location=Leipzig&timezone=Europe/Berlin'),
    });
    assert.equal(response.status, 200);
    assert.equal(upstreamCalls, 1);
    assert.equal(limiterWrites, 1);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
});

test('weather forecast returns today plus four future dates and preserves partial provider data', async t => {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  const originalNow = Date.now;
  const now = Date.parse('2026-11-03T06:00:00Z');
  Date.now = () => now;
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
    Date.now = originalNow;
  });

  for (const days of [6, 5, 4, 2]) {
    await t.test(`${days} available days`, async () => {
      const timeseries = Array.from({ length: days }, (_, index) => ({
        time: `2026-11-${String(3 + index).padStart(2, '0')}T06:00:00Z`,
        data: {
          instant: {
            details: {
              air_pressure_at_sea_level: 1013.25,
              air_temperature: 10 + index,
              cloud_area_fraction: 20,
              relative_humidity: 60,
              wind_speed: 3,
            },
          },
          next_1_hours: {
            summary: { symbol_code: 'clearsky_day' },
            details: { precipitation_amount: 0 },
          },
        },
      }));
      // An incomplete extra day must not produce a fabricated forecast tile.
      timeseries.push({ time: '2026-11-09T12:00:00Z', data: { instant: { details: {} } } });
      let providerCalls = 0;
      globalThis.fetch = async url => {
        providerCalls += 1;
        return new URL(url).hostname === 'api.met.no'
          ? Response.json({ properties: { timeseries } })
          : new Response(null, { status: 503 });
      };
      globalThis.caches = {
        default: {
          match: async request => {
            if (new URL(request.url).hostname === 'weather-cache.hundesalon-nika.internal') {
               assert.match(new URL(request.url).pathname, /^\/v15\//);
            }
            return null;
          },
          put: async () => {},
        },
      };

      const response = await onRequest({
        request: new Request('https://hundesalon-nika.com/api/weather?latitude=51.3397&longitude=12.3731&timezone=Europe/Berlin&lang=ru'),
      });
      assert.equal(response.status, 200);
      const payload = await response.json();
      assert.deepEqual(
        payload.forecast.forecastday.map(day => day.date),
        ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'].slice(0, days)
      );
      assert.deepEqual(
        payload.forecast.forecastday.map(day => day.day.maxtemp_c),
        [10, 11, 12, 13, 14].slice(0, days)
      );
      assert.equal(payload.forecastStatus, days >= 5 ? 'complete' : 'partial');
      assert.equal(providerCalls, days >= 5 ? 2 : 3);
    });
  }
});

test('MET failure or an empty successful response uses real Bright Sky forecast hours and preserves DWD current observations', async t => {
  for (const [failure, met] of [
    ['503', null],
    ['timeout', new globalThis.DOMException('Mocked provider timeout', 'AbortError')],
    ['empty 200', metFixture([])],
  ]) {
    await t.test(failure, async t => {
      const harness = weatherHarness(t, { met, brightForecast: brightSkyForecastFixture() });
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
      assert.match(day.condition.icon, /\/day\//);
      assert.match(night.condition.icon, /\/night\//);
      assert.equal(night.totalprecip_mm, undefined);
      const hours = payload.forecast.forecastday[0].hour;
      assert.deepEqual(hours.map(hour => hour.time), ['2026-11-03 13:00', '2026-11-03 19:00']);
      assert.deepEqual(hours.map(hour => [hour.temp_c, hour.wind_kph, hour.precipitationRateMmPerHour]), [
        [10, 12, 0.4],
        [14, 18, 0.6],
      ]);
      const backup = harness.requests.filter(url => url.pathname === '/weather');
      assert.equal(backup.length, 1);
      assert.equal(backup[0].searchParams.get('date'), '2026-11-03');
      assert.equal(backup[0].searchParams.get('last_date'), '2026-11-08');
      assert.equal(backup[0].searchParams.get('tz'), 'Europe/Berlin');
      assert.equal(backup[0].searchParams.get('units'), 'dwd');
      assert.equal(backup[0].searchParams.get('max_dist'), '50000');
      assert.equal(harness.requests.filter(url => url.pathname === '/current_weather').length, 1);
    });
  }
});

test('hourly MET forecast keeps repeated local hours distinct and leaves gaps in the coarse forecast', async t => {
  const firstTime = '2026-10-25T00:00:00Z';
  const secondTime = '2026-10-25T01:00:00Z';
  const coarseTime = '2026-10-25T06:00:00Z';
  const temperatureOnlyTime = '2026-10-25T12:00:00Z';
  const met = metFixture([
    { time: coarseTime, temperature: 7 },
    { time: secondTime, temperature: 4 },
    { time: firstTime, temperature: 0 },
    { time: temperatureOnlyTime, temperature: 6, cloud: null },
    { time: secondTime, temperature: 3 },
  ]);
  const [coarse, second, first, temperatureOnly] = met.properties.timeseries.map(row => row.data);
  delete coarse.next_1_hours;
  delete temperatureOnly.next_1_hours;
  coarse.next_6_hours = {
    summary: { symbol_code: 'heavyrain' },
    details: { precipitation_amount: 12 },
  };
  second.next_1_hours = { summary: { symbol_code: 'sleet' }, details: { precipitation_amount: 0.5 } };
  first.next_1_hours.details = { precipitation_amount: 0 };
  Object.assign(first.instant.details, {
    relative_humidity: 82,
    wind_speed: 5,
    wind_speed_of_gust: 10,
    wind_from_direction: 120,
    air_pressure_at_sea_level: 1014,
    visibility: 7000,
  });
  const harness = weatherHarness(t, {
    bright: brightSkyFixture({ timestamp: firstTime }),
    now: Date.parse(firstTime) + 10 * 60_000,
    met,
  });
  const response = await harness.request();
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.provider.forecast, 'MET Norway');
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
  assert.match(hour[0].condition.icon, /\/night\//);
  assert.equal(hour[1].precipitationRateMmPerHour, 0.5);
  assert.equal(hour[1].precipitationKind, 'mixed');
  assert.equal(hour[2].weatherCode, 2, 'uses actual instantaneous cloud cover for a coarse sample');
  assert.equal(hour[2].precip_mm, null);
  assert.equal(hour[2].precipitationRateMmPerHour, null);
  assert.equal(hour[3].weatherCode, null, 'a temperature alone cannot establish clear weather');
  assert.equal(hour[3].condition, null);
  assert.equal(day.weatherCode, 65, 'the daily summary still uses the six-hour MET symbol');
});

test('unavailable forecast providers retain real current weather without inventing a daily temperature', async t => {
  const writes = [];
  const cooldowns = [];
  const harness = weatherHarness(t, { met: null, cache: {
    match: async () => null,
    put: async (request, response) => {
      const host = new URL(request.url).hostname;
      writes.push(host);
      if (host === 'met-forecast-cache.hundesalon-nika.internal') {
        cooldowns.push(await response.json());
      }
    },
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
  assert.deepEqual(cooldowns, [{ unavailable: true, expiresAt: CURRENT_TIME + 30_000 }]);
});

test('the backup forecast preserves fresh MET cloud attribution for a DWD current observation with unknown cloud cover', async t => {
  const harness = weatherHarness(t, {
    bright: brightSkyFixture({ cloud_cover: null }),
    met: metFixture([{ time: new Date(CURRENT_TIME).toISOString(), temperature: 8, cloud: 75 }]),
    brightForecast: brightSkyForecastFixture(),
  });
  const payload = await (await harness.request()).json();
  assert.equal(payload.current.temp_c, 7);
  assert.equal(payload.current.cloud, 75);
  assert.equal(payload.weatherMeta.source, 'dwd-bright-sky');
  assert.deepEqual(payload.weatherMeta.fieldSources.cloudCover, {
    source: 'met-norway-locationforecast', time: new Date(CURRENT_TIME).toISOString(),
  });
  assert.equal(payload.forecastStatus, 'complete');
  assert.equal(payload.provider.forecast, 'DWD via Bright Sky');
});

test('partial forecasts retain only real source days and are not cached as a healthy forecast', async t => {
  for (const provider of ['MET Norway', 'DWD via Bright Sky']) {
    await t.test(provider, async t => {
      const writes = [];
      const cooldowns = [];
      const harness = weatherHarness(t, {
        met: provider === 'MET Norway' ? metFixture([
          { time: '2026-11-03T12:00:00Z', temperature: 10 },
          { time: '2026-11-04T12:00:00Z', temperature: 11 },
        ]) : null,
        brightForecast: provider === 'DWD via Bright Sky' ? brightSkyForecastFixture(2) : null,
        expires: new Date(CURRENT_TIME + 20 * 60_000).toUTCString(),
        cache: { match: async () => null, put: async (request, response) => {
          const host = new URL(request.url).hostname;
          writes.push(host);
          if (host === 'met-forecast-cache.hundesalon-nika.internal') {
            cooldowns.push(await response.json());
          }
        } },
      });
      const response = await harness.request();
      assert.match(response.headers.get('Cache-Control'), /\bno-store\b/);
      const payload = await response.json();
      assert.equal(payload.forecastStatus, 'partial');
      assert.equal(payload.provider.forecast, provider);
      assert.equal(payload.weatherMeta.forecastProviderLabel, provider);
      assert.deepEqual(payload.forecast.forecastday.map(day => day.date), ['2026-11-03', '2026-11-04']);
      assert.deepEqual(payload.forecast.forecastday.map(day => day.day.maxtemp_c), provider === 'MET Norway' ? [10, 11] : [14, 15]);
      await Promise.all(harness.pending);
      assert.ok(!writes.includes('weather-cache.hundesalon-nika.internal'));
      assert.deepEqual(cooldowns, [{
        unavailable: true, expiresAt: CURRENT_TIME + (provider === 'MET Norway' ? 20 * 60_000 : 30_000),
      }]);
    });
  }
});

test('five MET dates with a missing target day use the complete backup forecast', async t => {
  const harness = weatherHarness(t, {
    met: metFixture([0, 2, 3, 4, 5].map(index => ({
      time: new Date(CURRENT_TIME + index * 24 * 60 * 60_000).toISOString(), temperature: 1 + index,
    }))),
    brightForecast: brightSkyForecastFixture(),
  });
  const payload = await (await harness.request()).json();
  assert.equal(payload.forecastStatus, 'complete');
  assert.equal(payload.provider.forecast, 'DWD via Bright Sky');
  assert.deepEqual(payload.forecast.forecastday.map(day => day.date), [
    '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07',
  ]);
  assert.equal(harness.requests.filter(url => url.pathname === '/weather').length, 1);
});

test('provider cache with future expiry still requires five valid consecutive target dates', async t => {
  for (const [coverage, entries] of [
    ['legacy malformed payload without an unavailable marker', null],
    ['empty', []],
    ['partial', [{ time: '2026-11-03T12:00:00Z', temperature: 1 }]],
    ['missing target day', [0, 2, 3, 4, 5].map(index => ({
      time: new Date(CURRENT_TIME + index * 24 * 60 * 60_000).toISOString(), temperature: 1,
    }))],
    ['only today plus three days', [0, 1, 2, 3].map(index => ({
      time: new Date(CURRENT_TIME + index * 24 * 60 * 60_000).toISOString(), temperature: 1,
    }))],
    ['invalid temperatures', [0, 1, 2, 3, 4].map(index => ({
      time: new Date(CURRENT_TIME + index * 24 * 60 * 60_000).toISOString(), temperature: null,
    }))],
  ]) {
    await t.test(coverage, async t => {
      const harness = weatherHarness(t, { cache: {
        match: async request => {
          const url = new URL(request.url);
          if (url.hostname !== 'met-forecast-cache.hundesalon-nika.internal') return null;
          assert.match(url.pathname, /^\/v3\//);
          return Response.json({ payload: entries === null ? {} : metFixture(entries), expiresAt: CURRENT_TIME + 20 * 60_000 });
        },
        put: async () => {},
      } });
      const payload = await (await harness.request()).json();
      assert.equal(payload.forecastStatus, 'complete');
      assert.equal(payload.provider.forecast, 'MET Norway');
      assert.deepEqual(payload.forecast.forecastday.map(day => day.day.maxtemp_c), [8, 9, 10, 11, 12]);
      assert.equal(harness.calls.filter(host => host === 'api.met.no').length, 1);
      assert.equal(harness.requests.filter(url => url.pathname === '/weather').length, 0);
    });
  }
});

test('an empty MET 200 stores only cooldown metadata and recovers after its advertised expiry', async t => {
  const records = new Map();
  let available = false;
  const harness = weatherHarness(t, {
    met: () => Response.json(available ? metFixture() : metFixture([]), {
      headers: { Expires: new Date(CURRENT_TIME + 20 * 60_000).toUTCString() },
    }),
    cache: {
      match: async request => records.get(request.url)?.clone() || null,
      put: async (request, response) => records.set(request.url, response.clone()),
    },
  });
  const degraded = await harness.request();
  assert.match(degraded.headers.get('Cache-Control'), /\bno-store\b/);
  assert.equal((await degraded.json()).forecastStatus, 'unavailable');
  await Promise.all(harness.pending);
  assert.ok([...records.keys()].every(key => new URL(key).hostname !== 'weather-cache.hundesalon-nika.internal'));
  const cooldown = [...records.entries()].find(([key]) => new URL(key).hostname === 'met-forecast-cache.hundesalon-nika.internal');
  assert.ok(cooldown);
  assert.deepEqual(await cooldown[1].clone().json(), { unavailable: true, expiresAt: CURRENT_TIME + 20 * 60_000 });

  available = true;
  Date.now = () => CURRENT_TIME + 60_000;
  const suppressed = await harness.request();
  assert.equal((await suppressed.json()).forecastStatus, 'unavailable');
  assert.equal(harness.calls.filter(host => host === 'api.met.no').length, 1);
  assert.equal(harness.requests.filter(url => url.pathname === '/weather').length, 2);

  Date.now = () => CURRENT_TIME + 20 * 60_000 + 1;
  const recovered = await harness.request();
  assert.equal(recovered.headers.get('X-Weather-Cache'), 'MISS');
  assert.equal((await recovered.json()).forecastStatus, 'complete');
  await Promise.all(harness.pending);
  assert.equal(harness.calls.filter(host => host === 'api.met.no').length, 2);
  const healthyCache = [...records.entries()].find(([key]) => new URL(key).hostname === 'weather-cache.hundesalon-nika.internal');
  assert.ok(healthyCache);
  assert.match(new URL(healthyCache[0]).pathname, /^\/v15\//);
  // The recovered model is 20 minutes + 1 ms old. Keep it only for the
  // remaining reserve window, with a five-minute soft refresh.
  assert.equal(healthyCache[1].headers.get('Cache-Control'), 'max-age=599');
  assert.equal((await healthyCache[1].clone().json()).weatherMeta.source, 'met-norway-locationforecast');

  const hit = await harness.request();
  assert.equal(hit.headers.get('X-Weather-Cache'), 'HIT');
  assert.equal((await hit.json()).forecastStatus, 'complete');
  assert.equal(harness.calls.filter(host => host === 'api.met.no').length, 2);
});

test('forecast days start at local today across a UTC date boundary and exclude other calendar days', async t => {
  const now = Date.parse('2026-11-03T23:30:00Z');
  const harness = weatherHarness(t, {
    now,
    bright: brightSkyFixture({ timestamp: new Date(now - 30 * 60_000).toISOString() }),
    met: metFixture([
      { time: new Date(now - 60 * 60_000).toISOString(), temperature: -99 },
      ...Array.from({ length: 5 }, (_, index) => ({
        time: new Date(now + index * 24 * 60 * 60_000).toISOString(), temperature: 10 + index,
      })),
      { time: new Date(now + 5 * 24 * 60 * 60_000).toISOString(), temperature: 99 },
    ]),
  });
  const payload = await (await harness.request()).json();
  const dates = payload.forecast.forecastday.map(day => day.date);
  assert.deepEqual(dates, ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']);
  assert.equal(new Set(dates).size, 5);
  assert.deepEqual(payload.forecast.forecastday.map(day => day.day.maxtemp_c), [10, 11, 12, 13, 14]);
  assert.equal(payload.forecastStatus, 'complete');
  assert.equal(payload.provider.forecast, 'MET Norway');
  assert.equal(harness.requests.filter(url => url.pathname === '/weather').length, 0);
});

test('forecast providers skip boolean, array, object and blank temperatures while retaining real zero temperatures', async t => {
  const entries = [false, [], {}, ' '].map(temperature => ({
    time: new Date(CURRENT_TIME).toISOString(), temperature,
  })).concat([0, '0', 5].map((temperature, index) => ({
    time: new Date(CURRENT_TIME + (index + 1) * 24 * 60 * 60_000).toISOString(), temperature,
  })));
  for (const provider of ['MET Norway', 'DWD via Bright Sky']) {
    await t.test(provider, async t => {
      const harness = weatherHarness(t, {
        met: provider === 'MET Norway' ? metFixture(entries) : null,
        brightForecast: provider === 'DWD via Bright Sky' ? { weather: entries.map(entry => ({
          timestamp: entry.time, temperature: entry.temperature, icon: 'cloudy',
        })) } : null,
      });
      const payload = await (await harness.request()).json();
      assert.equal(payload.current.temp_c, 7);
      assert.equal(payload.forecastStatus, 'partial');
      assert.equal(payload.provider.forecast, provider);
      assert.deepEqual(payload.forecast.forecastday.map(day => day.date), ['2026-11-04', '2026-11-05', '2026-11-06']);
      assert.deepEqual(payload.forecast.forecastday.map(day => [day.day.mintemp_c, day.day.maxtemp_c]), [[0, 0], [0, 0], [5, 5]]);
    });
  }
});

test('partial and invalid MET 200 responses retain first-call real data but only metadata during the advertised cooldown', async t => {
  for (const [coverage, initial, temperatures] of [
    ['partial', metFixture([
      { time: '2026-11-03T12:00:00Z', temperature: 10 },
      { time: '2026-11-04T12:00:00Z', temperature: 11 },
    ]), [10, 11]],
    ['invalid', {}, []],
  ]) {
    await t.test(coverage, async t => {
      const records = new Map();
      let available = false;
      const expiresAt = CURRENT_TIME + 20 * 60_000;
      const harness = weatherHarness(t, {
        met: () => Response.json(available ? metFixture() : initial, {
          headers: { Expires: new Date(expiresAt).toUTCString() },
        }),
        cache: {
          match: async request => records.get(request.url)?.clone() || null,
          put: async (request, response) => {
            if (new URL(request.url).hostname === 'met-forecast-cache.hundesalon-nika.internal') {
              records.set(request.url, response.clone());
            }
          },
        },
      });
      const first = await (await harness.request()).json();
      assert.deepEqual(first.forecast.forecastday.map(day => day.day.maxtemp_c), temperatures);
      assert.equal(first.forecastStatus, temperatures.length ? 'partial' : 'unavailable');
      await Promise.all(harness.pending);
      assert.equal(records.size, 1);
      assert.deepEqual(await [...records.values()][0].clone().json(), { unavailable: true, expiresAt });

      available = true;
      Date.now = () => CURRENT_TIME + 60_000;
      const suppressed = await harness.request();
      assert.match(suppressed.headers.get('Cache-Control'), /\bno-store\b/);
      const repeated = await suppressed.json();
      assert.equal(repeated.current.temp_c, 7);
      assert.equal(repeated.forecastStatus, 'unavailable');
      assert.deepEqual(repeated.forecast.forecastday, []);
      assert.equal(harness.calls.filter(host => host === 'api.met.no').length, 1);
      assert.equal(harness.requests.filter(url => url.pathname === '/weather').length, 2);

      Date.now = () => expiresAt + 1;
      const recovered = await (await harness.request()).json();
      assert.equal(recovered.forecastStatus, 'complete');
      assert.equal(recovered.provider.forecast, 'MET Norway');
      assert.equal(recovered.forecast.forecastday.length, 5);
      assert.equal(harness.calls.filter(host => host === 'api.met.no').length, 2);
    });
  }
});

test('MET failures honor retry headers or a 30-second default cooldown while backups continue and expiry permits recovery', async t => {
  for (const [failure, retryMs] of [
    ['503', 30_000], ['AbortError', 30_000],
    ['429 Retry-After', 120_000], ['invalid JSON with Expires', 20 * 60_000],
  ]) {
    await t.test(failure, async t => {
      const records = new Map();
      let available = false;
      const harness = weatherHarness(t, {
        met: () => {
          if (available) return Response.json(metFixture());
          if (failure === '503') return new globalThis.Response(null, { status: 503 });
          if (failure === '429 Retry-After') return new globalThis.Response(null, { status: 429, headers: { 'Retry-After': '120' } });
          if (failure === 'invalid JSON with Expires') {
            return new globalThis.Response('{', { headers: { Expires: new Date(CURRENT_TIME + retryMs).toUTCString() } });
          }
          throw new globalThis.DOMException('Mocked provider timeout', 'AbortError');
        },
        brightForecast: brightSkyForecastFixture(2),
        cache: {
          match: async request => records.get(request.url)?.clone() || null,
          put: async (request, response) => {
            if (new URL(request.url).hostname === 'met-forecast-cache.hundesalon-nika.internal') {
              records.set(request.url, response.clone());
            }
          },
        },
      });
      const first = await (await harness.request()).json();
      assert.equal(first.forecastStatus, 'partial');
      assert.equal(first.provider.forecast, 'DWD via Bright Sky');
      await Promise.all(harness.pending);
      assert.equal(records.size, 1);
      assert.deepEqual(await [...records.values()][0].clone().json(), { unavailable: true, expiresAt: CURRENT_TIME + retryMs });

      available = true;
      Date.now = () => CURRENT_TIME + retryMs - 1;
      const suppressed = await (await harness.request()).json();
      assert.equal(suppressed.forecastStatus, 'partial');
      assert.equal(suppressed.provider.forecast, 'DWD via Bright Sky');
      assert.equal(harness.calls.filter(host => host === 'api.met.no').length, 1);
      assert.equal(harness.requests.filter(url => url.pathname === '/weather').length, 2);

      Date.now = () => CURRENT_TIME + retryMs + 1;
      const recovered = await (await harness.request()).json();
      assert.equal(recovered.forecastStatus, 'complete');
      assert.equal(recovered.provider.forecast, 'MET Norway');
      assert.equal(recovered.forecast.forecastday.length, 5);
      assert.equal(harness.calls.filter(host => host === 'api.met.no').length, 2);
      assert.equal(harness.requests.filter(url => url.pathname === '/weather').length, 2);
    });
  }
});

test('observation freshness follows source time and newer model data replace a delayed station only after 30 minutes', async t => {
  for (const [minutes, expected, provider] of [[15, 'recent', 'dwd-bright-sky'], [16, 'current', 'dwd-bright-sky'],
    [30, 'current', 'dwd-bright-sky'], [31, 'recent', 'met-norway-locationforecast'], [45, 'delayed', 'dwd-bright-sky']]) {
    await t.test(String(minutes), async t => {
      const stationTime = new Date(CURRENT_TIME - minutes * 60_000).toISOString();
      const harness = weatherHarness(t, { bright: brightSkyFixture({ timestamp: stationTime }),
        met: minutes === 45 ? null : metFixture() });
      const response = await harness.request();
      const data = await response.json();
      assert.equal(data.weatherMeta.source, provider);
      assert.equal(data.weatherMeta.freshness, expected);
      assert.equal(response.headers.get('X-Weather-Freshness'), expected);
      assert.equal(data.weatherMeta.time, provider === 'dwd-bright-sky' ? stationTime : new Date(CURRENT_TIME).toISOString());
      if (minutes === 31) assert.equal(data.weatherMeta.observedAt, undefined);
    });
  }
});

test('outage reserve revalidates after five minutes, never relabels or renews an old report', async t => {
  const records = new Map();
  let outage = false;
  const harness = weatherHarness(t, {
    bright: () => outage ? new Response(null, { status: 503 }) : Response.json(brightSkyFixture({ timestamp: new Date(CURRENT_TIME).toISOString() })),
    met: () => outage ? new Response(null, { status: 503 }) : Response.json(metFixture()),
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

test('sparse fourth-day MET hours are supplemented without delaying a valid current reading', async t => {
  const met = metFixture();
  const fourth = met.properties.timeseries[4];
  delete fourth.data.next_1_hours;
  fourth.data.next_6_hours = { summary: { symbol_code: 'heavyrain' }, details: { precipitation_amount: 18 } };
  const last = metFixture([{ time: '2026-11-07T18:00:00Z', temperature: 2 }]);
  met.properties.timeseries.push(last.properties.timeseries[0]);
  const records = new Map();
  let resolveBackup;
  const slow = new Promise(resolve => { resolveBackup = resolve; });
  const harness = weatherHarness(t, {
    met, brightForecast: () => slow,
    cache: {
      match: async request => records.get(request.url)?.clone(),
      put: async (request, response) => records.set(request.url, response),
    },
  });
  const primary = await (await harness.request()).json();
  assert.equal(primary.forecastStatus, 'complete');
  assert.equal(primary.provider.forecast, 'MET Norway');
  assert.equal(primary.forecast.forecastday[4].hour[0].precip_mm, null);
  const backup = brightSkyForecastFixture();
  backup.weather.push({ timestamp: '2026-11-07T15:00:00Z', temperature: 6, icon: 'rain', precipitation: 1.5 });
  resolveBackup(Response.json(backup));
  await Promise.all(harness.pending);
  const hit = await harness.request();
  assert.equal(hit.headers.get('X-Weather-Cache'), 'HIT');
  const result = await hit.json();
  assert.equal(result.provider.forecast, 'MET Norway + DWD via Bright Sky');
  const days = result.forecast.forecastday;
  assert.deepEqual(days.slice(0, 4), primary.forecast.forecastday.slice(0, 4));
  assert.deepEqual(days[4].day, primary.forecast.forecastday[4].day);
  assert.deepEqual(days[4].hour.map(hour => hour.temp_c), [14, 6, 2]);
  assert.equal(days[4].hour[1].source, 'brightsky');
  assert.equal(days[4].hour[1].precipitationRateMmPerHour, 1.5);
  assert.equal(harness.requests.filter(url => url.pathname === '/weather').length, 1);
});

test('supplementing a coarse day never fabricates hourly rainfall when the optional station forecast fails', async t => {
  const met = metFixture();
  const last = met.properties.timeseries[4].data;
  delete last.next_1_hours;
  last.next_6_hours = { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 6 } };
  const harness = weatherHarness(t, { met, brightForecast: new Error('Station unavailable') });
  const payload = await (await harness.request()).json();
  await Promise.all(harness.pending);
  assert.equal(payload.provider.forecast, 'MET Norway');
  assert.equal(payload.forecast.forecastday[4].hour.length, 1);
  assert.equal(payload.forecast.forecastday[4].hour[0].precip_mm, null);
  assert.equal(harness.requests.filter(url => url.pathname === '/weather').length, 1);
});

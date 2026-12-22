import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { onRequest } from '../functions/api/weather.js';
import { bulletinNames, loadStationClouds, readStationStream, stationCloudRecord } from '../functions/_lib/weather-synop.js';
import { decodeCloudPixel, loadCloudSatellite } from '../functions/_lib/weather-satellite.js';
import { resolveCloudAppearance } from '../assets/js/weather-cloud-motion.js';
import { resolveWeatherSceneFallback, weatherTimeLabel } from '../3d-weather-codrops-main/src/weather-lifecycle.mjs';
import { headerWeatherRainOptions } from '../assets/js/header-weather-rain-integration.js';

const now = Date.parse('2026-12-16T13:00:00Z');
const coords = { latitude: 51.68, longitude: 7.82 };
const field = { source: 'dwd-bright-sky', time: new Date(now).toISOString(), wmoStationId: '10424', stationDistanceMeters: 12451 };
const name = stamp => 'Z__C_EDZW_' + stamp + '00_bda01%2Csynop_bufr_GER_999999_999999__MW_182.geojson.gz';

function station(base, second, n = 8) {
  const values = { blockNumber: 10, stationNumber: 424, year: 2026, month: 12, day: 16, hour: 13, minute: 0, cloudCoverTotal: 100 };
  const props = { abbreviated_heading: 'ISND06 EDZW 161300' };
  const add = (shortname, value, unit) => { props['data_' + Object.keys(props).length] = { shortname, value, unit }; };
  add('wigosLocalIdentifierCharacter', '10424');
  for (const [k,v] of Object.entries(values)) add(k, v);
  add('heightOfBaseOfCloud', base, 'm');
  add('cloudAmount', n + ' OKTAS');
  add('heightOfBaseOfCloud', base, 'm');
  add('cloudAmount', '8 OKTAS');
  add('heightOfBaseOfCloud', second, 'm');
  return props;
}

test('bulletin publication may straddle midnight. Ignore paths, foreign URLs and distant times', () => {
  const time = Date.parse('2026-12-17T00:00Z');
  const early = name('202612162357'), late = name('202612170002');
  const index = [late, early, '../' + early, 'https://other.invalid/' + early, name('202612170030')]
    .map((file, i) => '<a href="' + file + '">obs</a> ' + (i + 1) * 1000).join('\n');
  assert.deepEqual(bulletinNames(index, time), [early,late]);
});

test('selection follows WMO and station time through streamed gzip, skipping unrelated reports', async () => {
  const row = properties => JSON.stringify({ type: 'Feature', properties }, null, 3);
  const bytes = gzipSync('{"features":[' + [row(station(10550,11400)).replaceAll('10424', '10425').replace('424,','425,'),
    row(station(10550,11400))].join(',\n') + ']}\n');
  const body = new globalThis.ReadableStream({ start(c) {
    for (let i=0; i<bytes.length; i+=9) c.enqueue(bytes.slice(i, i+9));
    c.close();
  } });
  const result = await readStationStream(body, '10424', now);
  assert.equal(result.baseMeters, 10550);
  assert.deepEqual(result.layers.map(item => item.baseMeters), [10550,11400]);
  assert.equal(stationCloudRecord(station(2000,2100), '10424', now + 600000), null);
  assert.equal(stationCloudRecord(station(2000,2100), '10425', now), null);
  assert.equal(stationCloudRecord(station(null,null), '10424', now), null);
});

test('old, distant and unidentified reports and upstream outages cannot invent cloud layers', async t => {
  const stub = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  for (const extra of [{stationDistanceMeters: 30000}, {time: new Date(now-3600000).toISOString()}, {wmoStationId:'../'}]) {
    assert.equal(await loadStationClouds({...field,...extra}, now), null);
  }
  assert.equal(stub.mock.calls.length, 0);
  assert.equal(await loadStationClouds(field, now), null);
  assert.equal(stub.mock.calls.length, 1);
});

function satelliteSample(url, stamp, warning = '', top = [207, 241, 0]) {
  const layer = url.pathname.includes('mtg_fd') ? 'rgb_cloudtype' : 'cth';
  if (url.searchParams.get('request') === 'GetCapabilities') {
    return new Response('<Layer><Name>' + layer + '</Name><Dimension name="time" default="' + stamp + '"/></Layer>',
      { headers: { 'Content-Type': 'text/xml' } });
  }
  const [RED_BAND, GREEN_BAND, BLUE_BAND] = layer === 'cth' ? top : [214, 82, 144];
  return Response.json({ features: [{ properties: { RED_BAND, GREEN_BAND, BLUE_BAND } }] }, { headers: { warning } });
}

test('the weather endpoint cross-checks the station and satellite before changing a current sky', async t => {
  t.mock.method(Date, 'now', () => now);
  const stamp = new Date(now).toISOString();
  const report = gzipSync(JSON.stringify({ type: 'Feature', properties: station(10550, 11400) }, null, 2) + '\n');
  let top, tau, client, cover = 100;
  const secret = 'fixture-only-not-a-real-credential';
  t.mock.method(globalThis, 'fetch', async (href, options) => {
    const url = new URL(href);
    if (url.hostname === 'api.brightsky.dev' && url.pathname === '/current_weather') {
      return Response.json({
        weather: { timestamp: stamp, temperature: 12, source_id: 7, icon: 'cloudy', cloud_cover: cover,
          relative_humidity: 65, fallback_source_ids: { cloud_cover: 8 } },
        sources: [{ id: 7, station_name: 'Local' },
          { id: 8, station_name: 'Werl', wmo_station_id: '10424', distance: 12451 }],
      });
    }
    if (url.hostname === 'opendata.dwd.de') {
      return url.pathname.endsWith('.gz') ? new Response(report)
        : new Response('<a href="' + name('202612161303') + '">obs</a> 5000');
    }
    if (url.hostname === 'view.eumetsat.int') return satelliteSample(url, stamp, '', top);
    if (url.hostname === 'api.dataplatform.knmi.nl' && tau) {
      assert.equal(options.headers.Authorization, secret);
      client = options.headers['User-Agent'];
      return Response.json(cppSample({ tau }));
    }
    return new Response(null, { status: 503 });
  });
  const request = async () => {
    const response = await onRequest({ env: { KNMI_WMS_API_KEY: secret }, request: new Request(
      'https://hundesalon-nika.com/api/weather?latitude=51.68&longitude=7.82&timezone=Europe/Berlin') });
    assert.equal(response.status, 200);
    return response.json();
  };
  const high = await request();
  assert.equal(high.weatherMeta.fieldSources.humidity.stationName, 'Local');
  assert.equal(high.weatherMeta.fieldSources.cloudCover.stationName, 'Werl');
  assert.equal(high.current.condition.skyProfile, 'thin-high');
  assert.equal(resolveCloudAppearance(high).stratus, 0);
  tau = '0.420000';
  const thin = await request();
  assert.match(client, /^HundesalonNikaWeather\//);
  assert.equal(thin.weatherMeta.skyOpticalThickness, .42);
  tau = '4.000000';
  const thick = await request();
  assert.equal(thick.weatherMeta.skyOpticalThickness, 4);
  assert.equal(thick.current.condition.skyProfile, 'high');
  assert.ok(resolveCloudAppearance(thin).opacity < resolveCloudAppearance(thick).opacity);
  top = [124, 35, 50];
  const conflict = await request();
  assert.ok(conflict.weatherMeta.satelliteClouds.top.topKm < 5);
  assert.equal(conflict.current.condition.skyProfile, undefined);
  assert.equal(resolveCloudAppearance(conflict).stratus, 1);
  cover = 60;
  assert.equal((await request()).weatherMeta.cloudObservation, undefined);
});

test('Cloud Type RGB is qualitative and daylight-only. Reject substituted or expired WMS frames', async t => {
  let stamp = new Date(now - 600000).toISOString(), warning = '';
  const calls = t.mock.method(globalThis, 'fetch', async href => satelliteSample(new URL(href), stamp, warning));
  const result = await loadCloudSatellite(coords,true,now);
  assert.ok(result.top.topKm > 9);
  assert.equal(result.type.thinIceSignal,true);
  assert.equal(result.type.opticalThickness,undefined);
  calls.mock.resetCalls();
  assert.equal((await loadCloudSatellite(coords,false,now)).type,null);
  assert.equal(calls.mock.calls.length,2);
  warning='99 Nearest value used: time=2026-12-16T11:00:00Z ISO8601';
  assert.equal(await loadCloudSatellite(coords,true,now),null);
  warning=''; stamp='2026-12-16T11:00:00Z';
  assert.equal(await loadCloudSatellite(coords,true,now),null);
});

test('Werl low and high layers both preserve 100 percent, but only the lower deck fills the header', () => {
  function sample(base, skyProfile) {
    return { current: { cloud:100, condition:{ text:'Overcast',code:1009,skyProfile } }, weatherMeta:{
      cloudObservation:stationCloudRecord(station(base,11400), '10424', now),skyProfile,
      cloudLayers:{source:'met-norway-locationforecast',low:.8,mid:0,high:1.6,total:2.3,validTime:new Date(now).toISOString()},
    } };
  }
  const low = sample(1440), high = sample(10550,'high'), ice = sample(10550,'thin-high');
  const deck = resolveCloudAppearance(low), veil = resolveCloudAppearance(high);
  assert.equal(deck.coverage,100);
  assert.equal(veil.coverage,100);
  assert.equal(deck.stratus,1);
  assert.equal(veil.stratus,0);
  assert.deepEqual(veil.bandCoverage,[0,0,100]);
  assert.ok(resolveCloudAppearance(ice).opacity < veil.opacity);
  assert.equal(resolveWeatherSceneFallback(high).overcast,false);
  assert.equal(resolveWeatherSceneFallback(low).overcast,true);
  high.weatherMeta.appearanceTimeMs=now+86400000;
  assert.equal(resolveCloudAppearance(high).stratus,1);
  assert.equal(resolveWeatherSceneFallback(high).overcast,true);
  low.current.condition={code:1183,text:'Rain'};
  assert.equal(resolveCloudAppearance(low).condition,'rain');
});

test('positive radar affects current rain strength only. Zero, old echoes and forecast remain independent', t => {
  t.mock.method(Date,'now',()=>now);
  const radarObservation={source:'dwd-radar',time:new Date(now-300000).toISOString(),precipitationMm:.4,intervalSeconds:300};
  const data = {current:{condition:{code:1183,text:'Rain'}}, weatherMeta:{weatherCode:61, radarObservation, precipitationRateMmPerHour:1}};
  const options = forecast => headerWeatherRainOptions(null,forecast,data);
  assert.ok(Math.abs(options().precipitationMm - 4.8)<.001);
  assert.equal(options({ day:data.current, forecastHour:{precipitationRateMmPerHour:2} }).precipitationMm,2);
  radarObservation.precipitationMm=0;
  assert.equal(options().precipitationMm,1);
  radarObservation.precipitationMm=1;
  radarObservation.time=new Date(now-1000000).toISOString();
  assert.equal(options().precipitationMm,1);
});

// Compact MTG-CPP GetFeatureInfo response, one time per layer.
function cppSample({ tau = '0.420000', angle = '76.669998', height = '10751.000000', mask = 'cloudy (1)' } = {}) {
  const values = { cot: tau, cth: height, cldmask: mask, sunz: angle };
  return Object.entries(values).map(([variablename, value]) => ({
    variablename, units: variablename === 'cth' ? 'm' : variablename === 'sunz' ? 'degrees' : '1',
    point: { SRS: 'EPSG:4326', coords: '7.820000,51.680000' },
    data: { '2026-12-16T12:50:00Z': value },
  }));
}

test('MTG-CPP numerical column requires matching place, time, daylight and a valid cloud mask', () => {
  const read = rows => decodeCloudPixel(rows, 51.68, 7.82, now);
  const data = cppSample();
  assert.equal(read(data).opticalThickness, .42);
  assert.equal(read(data).topMeters, 10751);
  assert.equal(read(data).solarZenithDeg, 76.669998);
  assert.equal(read(cppSample({ angle: 'nodata' })).solarZenithDeg, null);
  assert.equal(read(cppSample({ angle: '181' })).solarZenithDeg, null);
  assert.equal(read(cppSample({ angle: '84' })).solarZenithDeg, 84);
  assert.equal(read(cppSample({ angle: '84.000000' })).opticalThickness, null);
  assert.equal(read(cppSample({ angle: '84.029999', tau: '-0.010000', height: 'nodata', mask: 'clear (0)' })).opticalThickness, null);
  assert.equal(read(cppSample({ tau: 'nodata' })).opticalThickness, null);
  assert.equal(read(cppSample({ tau: '0' })).opticalThickness, null);
  assert.equal(read(cppSample({ tau: '0', mask: 'clear (0)', height: 'nodata' })).opticalThickness, 0);
  assert.equal(read(cppSample({ mask: 'nodata' })), null);
  assert.equal(decodeCloudPixel(data, 51.72, 7.82, now), null);
  assert.equal(decodeCloudPixel(data, 51.68, 7.82, now + 20 * 60_000 + 1), null);
  assert.equal(decodeCloudPixel(data, 51.68, 7.82, now - 11 * 60_000), null);
  data[0].data = { '2026-12-16T12:40:00Z': '0.420000' };
  assert.equal(read(data), null);
});

test('labels distinguish a model, delayed station and saved outage response from live observations', () => {
  const weatherMeta = { observedAt: now, fetchedAt: now };
  const label = (extra, age = 0) => weatherTimeLabel({ weatherMeta, ...extra }, 'ru', 'Обновлено', now + age);
  assert.equal(label({}), 'Обновлено');
  assert.equal(label({}, 30 * 60_000 + 1), 'Задержка');
  assert.equal(label({ reserve: true }), 'Резерв');
  assert.equal(label({ stale: true }), 'Задержка');
  assert.equal(label({ weatherMeta: { validAt: now, source: 'met-norway-locationforecast' } }), 'Расчёт на');
  for (const locale of ['de', 'uk', 'en']) assert.ok(weatherTimeLabel({ reserve: true }, locale, '', now));
});

test('SYNOP reuse is by exact station and time, independent of language or user coordinates', async t => {
  const saved = new Map();
  const reports = {
    read: async key => saved.get(key.url),
    write: (key, value) => saved.set(key.url, value),
  };
  const report = gzipSync(JSON.stringify({ type: 'Feature', properties: station(10550, 11400) }, null, 2) + '\n');
  const calls = t.mock.method(globalThis, 'fetch', async url => url.endsWith('.gz') ? new Response(report)
    : new Response('<a href="' + name('202612161303') + '">obs</a> 5000'));
  const first = await loadStationClouds(field, now, reports);
  assert.equal(first.baseMeters, 10550);
  assert.equal(saved.size, 1);
  assert.equal(calls.mock.calls.length, 2);
  calls.mock.mockImplementation(async () => { throw Error('unavailable'); });
  const nearby = { ...field, stationDistanceMeters: 9830, time: '2026-12-16T14:00:00+01:00' };
  assert.deepEqual(await loadStationClouds(nearby, now, reports), first);
  assert.equal(await loadStationClouds({ ...field, stationDistanceMeters: 40000 }, now, reports), null);
  assert.equal(await loadStationClouds(field, now + 60 * 60_000, reports), null);
  assert.equal(calls.mock.calls.length, 2);
  assert.equal(await loadStationClouds({ ...field, wmoStationId: '10425' }, now, reports), null);
  assert.equal(await loadStationClouds({ ...field, time: '2026-12-16T12:30:00Z' }, now, reports), null);
  assert.equal(calls.mock.calls.length, 4);
  assert.equal(saved.size, 1);
});

test('night uses simultaneous MSG mask and height, never daylight optics or a substituted time', async t => {
  let clear = false;
  const stamp = '2026-12-16T12:45:00.000Z';
  const calls = t.mock.method(globalThis, 'fetch', async href => {
    const url = new URL(href);
    if (url.searchParams.get('request') === 'GetCapabilities') {
      return new Response(['clm', 'cth'].map(name =>
        '<Layer><Name>' + name + '</Name><Dimension name="time" default="' + stamp + '"/></Layer>').join(''),
      { headers: { 'Content-Type': 'text/xml' } });
    }
    const bands = clear ? [[0, 0, 0], [0, 192, 0]] : [[103, 47, 0], [255, 255, 255]];
    return Response.json({ features: bands.map(([RED_BAND, GREEN_BAND, BLUE_BAND]) =>
      ({ properties: { RED_BAND, GREEN_BAND, BLUE_BAND } })) });
  });
  const result = await loadCloudSatellite(coords, false, now);
  assert.equal(calls.mock.calls.length, 2);
  assert.equal(new URL(calls.mock.calls[1].arguments[0]).searchParams.get('layers'), 'msg_fes:cth,msg_fes:clm');
  assert.equal(result.mask.cloudy, true);
  assert.equal(result.top.time, result.mask.time);
  assert.ok(result.top.topKm > 0 && result.top.topKm < 3);
  assert.equal(result.pixel, undefined);
  clear = true;
  const empty = await loadCloudSatellite(coords, false, now);
  assert.equal(empty.mask.cloudy, false);
  assert.equal(empty.top, null);
});

test('absent or blank WMS key skips KNMI without disabling EUMETSAT', async t => {
  const requests = [];
  const stamp = new Date(now).toISOString();
  t.mock.method(globalThis, 'fetch', async href => {
    const url = new URL(href);
    requests.push(url.hostname);
    return satelliteSample(url, stamp);
  });
  const cacheCalls = [];
  const reports = { read: key => cacheCalls.push(key), write: key => cacheCalls.push(key) };
  for (const key of [undefined, '', '  ']) {
    const result = await loadCloudSatellite(coords, true, now, 'Weather', reports, key);
    assert.ok(result.top.topKm > 9);
    assert.ok(result.type);
    assert.equal(result.pixel, undefined);
  }
  assert.ok(requests.length > 0);
  assert.ok(requests.every(host => host === 'view.eumetsat.int'));
  assert.equal(cacheCalls.length, 0);
});

test('registered WMS uses one private header only and the same cell for nearby places', async t => {
  const values = new Map(), requests = [];
  const reports = {
    read: key => values.get(key.url),
    write: (key, value) => values.set(key.url, value),
  };
  const secret = 'fixture-only-not-a-real-credential';
  t.mock.method(globalThis, 'fetch', async (href, options) => {
    const url = new URL(href);
    requests.push({ url, options });
    if (url.hostname.endsWith('knmi.nl')) return Response.json(cppSample());
    return new Response(null, { status: 503 });
  });
  const query = (point, minutes) => loadCloudSatellite(point, true, now + minutes * 60_000, 'Weather', reports, secret);
  const a = await query(coords, 0);
  assert.equal(a.pixel.opticalThickness, .42);
  assert.deepEqual((await query({ latitude: 51.6801, longitude: 7.8199 }, 5)).pixel, a.pixel);
  const wms = requests.filter(r => r.url.hostname.endsWith('knmi.nl'));
  assert.equal(wms.length, 1);
  assert.equal(wms[0].url.origin, 'https://api.dataplatform.knmi.nl');
  assert.equal(wms[0].options.redirect, 'manual');
  assert.equal(wms[0].options.headers.Authorization, secret);
  assert.ok(requests.every(r => !r.url.href.includes(secret)));
  assert.ok(requests.every(r => r === wms[0] || !r.options.headers.Authorization));
  assert.equal(JSON.stringify([a, ...values.entries()]).includes(secret), false);
  await query(coords, 10);
  assert.equal(requests.filter(r => r.url.hostname.endsWith('knmi.nl')).length, 2);
});

test('KNMI quota pauses all cells, respects Retry-After and never switches identities', async t => {
  const values = new Map(), hosts = [];
  const reports = { read: key => values.get(key.url), write: (key, value) => values.set(key.url, value) };
  t.mock.method(globalThis, 'fetch', async href => {
    const url = new URL(href);
    if (url.hostname.endsWith('knmi.nl')) {
      hosts.push(url.hostname);
      return new Response(null, { status: 429, headers: { 'Retry-After': '1200' } });
    }
    return satelliteSample(url, new Date(now).toISOString());
  });
  const query = minutes => loadCloudSatellite({ ...coords, longitude: 7.82 + minutes * .01 }, true,
    now + minutes * 60_000, 'Weather', reports, 'fixture-only');
  assert.ok((await query(0)).top);
  assert.equal((await query(15)).pixel, undefined);
  assert.deepEqual(hosts, ['api.dataplatform.knmi.nl']);
  await query(20);
  assert.deepEqual(hosts, ['api.dataplatform.knmi.nl', 'api.dataplatform.knmi.nl']);
});

test('KNMI keeps the final valid pixel but waits for quota renewal across cells', async t => {
  const values = new Map();
  const reports = { read: key => values.get(key.url), write: (key, value) => values.set(key.url, value) };
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async href => {
    if (new URL(href).hostname !== 'api.dataplatform.knmi.nl') return new Response(null, { status: 503 });
    requests++;
    return Response.json(cppSample(), { headers: {
      'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': String(now / 1000 + 3000),
    } });
  });
  const point = (minutes, lon = coords.longitude) => loadCloudSatellite({ ...coords, longitude: lon }, true,
    now + minutes * 60_000, 'Weather', reports, 'fixture-only');
  assert.equal((await point(0)).pixel.opticalThickness, .42);
  assert.equal((await point(11)).pixel.opticalThickness, .42);
  assert.equal((await point(31))?.pixel, undefined);
  await point(49, 8);
  assert.equal(requests, 1);
  await point(50, 8);
  assert.equal(requests, 2);
});

test('KNMI respects the longer delay and bounds malformed reset times', async t => {
  const values = new Map();
  const reports = { read: key => values.get(key.url), write: (key, value) => values.set(key.url, value) };
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async href => {
    if (!new URL(href).hostname.endsWith('knmi.nl')) return new Response(null, { status: 503 });
    requests++;
    return new Response(null, { status: 429, headers: {
      'Retry-After': requests === 1 ? '900' : '60', 'X-RateLimit-Remaining': '0',
      'X-RateLimit-Reset': requests === 1 ? String(now / 1000 + 120) : '9999999999',
    } });
  });
  const point = minutes => loadCloudSatellite({ ...coords, longitude: 8 + minutes * .01 }, true,
    now + minutes * 60_000, 'Weather', reports, 'fixture-only');
  await point(0);
  await point(14);
  assert.equal(requests, 1);
  await point(15);
  await point(24);
  assert.equal(requests, 2);
  await point(25);
  assert.equal(requests, 3);
});

test('KNMI backs off across new locations during successive server outages', async t => {
  const values = new Map();
  let requests = 0;
  const reports = { read: key => values.get(key.url), write: (key, value) => values.set(key.url, value) };
  t.mock.method(globalThis, 'fetch', async href => {
    if (new URL(href).hostname.endsWith('knmi.nl')) requests++;
    return new Response(null, { status: 502 });
  });
  const point = (index, seconds) => loadCloudSatellite({ ...coords, longitude: 7.8 + index * .02 }, true,
    now + seconds * 1000, 'Weather', reports, 'fixture-only');
  await point(0, 0);
  await point(1, 59);
  assert.equal(requests, 1);
  await point(2, 61);
  await point(3, 125);
  assert.equal(requests, 2);
  await point(4, 182);
  assert.equal(requests, 3);
});

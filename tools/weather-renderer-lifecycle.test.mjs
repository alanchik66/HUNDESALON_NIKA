import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { parse } from 'espree';
import postcss from 'postcss';
import * as cloudMotion from '../assets/js/weather-cloud-motion.js';
import { normalizePrecipitationBearing, snowPrecipitationProfile } from '../assets/js/weather-precipitation-motion.js';
import { applyHeaderWeatherOrbAtmosphere } from '../assets/js/weather-solar-time.js';
import {
  createWeatherController, createForecastTileSceneRef, forecastSlotForPeriod, renderWeatherForecastTile, renderWeatherCardRim, forecastPeriodLabel,
  resolveWeatherSearchSelection, createRetryableModuleLoader, createRecoverableScene, currentSatelliteFrames, WEATHER_REFRESH_INTERVAL_MS,
  HEADER_WEATHER_RECOVERY_STYLES, resolveWeatherLocationNotice, renderWeatherLocationProgress, renderHeaderWeatherDropdown,
  resolveWeatherSceneFallback, renderWeatherSceneFallback,
  resolveForecastCloudCover, buildForecastSlots, hasCompleteForecast, resolveForecastNoonMs, resolveForecastSceneMeta,
  buildForecastSceneContext, weatherCurrentTimestamp, isCurrentWeatherFresh, parseWeatherCurrentTime, formatWeatherObservationTime, weatherTimeLabel,
  weatherSceneSolarReady, buildForecastHourEntries, forecastSlotForHour, formatWeatherForecastHour, forecastHourAnchor,
  forecastHourUnavailableLabel, describeWeatherWind, renderWeatherWindReading,
} from '../3d-weather-codrops-main/src/weather-lifecycle.mjs';

test('the complete authored weather module graph shares the shell cache revision', async () => {
  const shell = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const version = shell.match(/WEATHER_WIDGET_ASSET_VERSION = '([^']+)'/)[1];
  for (const name of ['header-preview', 'header-dropdown', 'widget', 'scene']) {
    const source = await readFile(new URL(`../3d-weather-codrops-main/src/${name}.mjs`, import.meta.url), 'utf8');
    const dependencies = [...source.matchAll(/['"]\.\/(weather-service|weather-lifecycle|scene)\.mjs([^'"]*)['"]/g)];
    assert.equal(dependencies.length, name === 'scene' ? 2 : 3, name);
    for (const [, dependency, query] of dependencies) {
      assert.equal(new URLSearchParams(query.slice(1)).get('v'), version, `${name} -> ${dependency}`);
    }
  }
});

const sourceDirectory = new URL('../3d-weather-codrops-main/src/', import.meta.url);

test('standalone forecast portals take their rain peak and wind from the pictured daytime period', async () => {
  const source = await readFile(new URL('scene.mjs', sourceDirectory), 'utf8');
  const statement = parse(source, { ecmaVersion: 'latest', sourceType: 'module', range: true }).body
    .find(node => node.type === 'FunctionDeclaration' && node.id.name === 'forecastPortalWeather');
  const render = new Function('forecastSlotForPeriod', 'resolveForecastSceneMeta',
    `return (${source.slice(...statement.range)});`)(forecastSlotForPeriod, resolveForecastSceneMeta);
  const condition = { code: 1240, text: 'Rain showers' };
  const slot = {
    date: '2026-12-11',
    day: {
      maxtemp_c: 13, weatherCode: 82, condition, wind_degree: 180, maxwind_kph: 44, totalprecip_mm: 80,
      periods: {
        day: { temp_c: 12, weatherCode: 81, condition, avgwind_kph: 18, maxwind_kph: 24,
          gust_kph: 36, verticalWindMps: -2 },
        night: { temp_c: 5, weatherCode: 82, condition, wind_degree: 90, gust_kph: 56 },
      },
    },
    hour: [
      { is_day: 1, wind_degree: 270, wind_kph: 18, weatherCode: 81, condition, precipitationRateMmPerHour: 14 },
      { is_day: 0, wind_degree: 90, wind_kph: 44, weatherCode: 82, condition, precipitationRateMmPerHour: 38 },
    ],
  };
  const weather = render(slot, { name: 'Leipzig', tz_id: 'Europe/Berlin' });
  assert.equal(weather.current.temp_c, 12);
  assert.deepEqual([weather.current.wind_kph, weather.current.wind_degree, weather.current.gust_kph,
    weather.current.verticalWindMps], [18, 270, 36, -2]);
  assert.equal(weather.weatherMeta.weatherCode, 81);
  assert.equal(weather.weatherMeta.rainDensityTier, 3);
  assert.equal(weather.weatherMeta.precipitationRateMmPerHour, undefined);
  const mildDay = render({ ...slot, hour: [{ ...slot.hour[0], precipitationRateMmPerHour: 2 }, slot.hour[1]] });
  assert.equal(mildDay.weatherMeta.rainDensityTier, 2, 'the stronger nighttime shower does not raise the daytime density');
});

const payload = (name, timeMs = Date.now()) => {
  const dates = Array.from({ length: 5 }, (_, index) => new Date(timeMs + index * 86400000).toISOString().slice(0, 10));
  return {
    current: { temp_c: 7, last_updated_epoch: Math.floor(timeMs / 1000) }, location: { name, tz_id: 'UTC', localtime: `${dates[0]} 00:00` },
    forecast: { forecastday: dates.map((date, index) => ({ date, day: { maxtemp_c: 9 + index, mintemp_c: 4 + index, condition: { code: 1000, text: 'Clear' } } })) },
  };
};
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const settle = () => new Promise(resolve => setImmediate(resolve));

test('current freshness follows observation or model valid time, never retrieval time or cache age alone', () => {
  const now = Date.parse('2026-11-05T21:05:00Z');
  const data = minutes => ({ current: { last_updated_epoch: (now - minutes * 60000) / 1000 },
    weatherMeta: { fetchedAt: now }, cacheSavedAt: now });
  assert.equal(isCurrentWeatherFresh(data(31), now), true, 'normal station publication lag is not a five-minute expiry');
  assert.equal(isCurrentWeatherFresh(data(120), now), true);
  assert.equal(isCurrentWeatherFresh(data(120 + 1 / 60000), now), false);
  assert.equal(isCurrentWeatherFresh(data(-10), now), true);
  assert.equal(isCurrentWeatherFresh(data(-10 - 1 / 60000), now), false);
  assert.equal(isCurrentWeatherFresh({ current: {}, weatherMeta: { fetchedAt: now } }, now), false);
  assert.equal(isCurrentWeatherFresh({ current: { last_updated_epoch: true } }, now), false);
  assert.equal(weatherCurrentTimestamp({ weatherMeta: { observedAt: 0, fetchedAt: now } }), 0);
  assert.equal(weatherCurrentTimestamp({ weatherMeta: { validAt: now - 60000, fetchedAt: now } }), now - 60000);
  assert.equal(weatherCurrentTimestamp({ weatherMeta: { time: '2026-11-05T22:00:00+01:00' } }), Date.parse('2026-11-05T21:00:00Z'));
});

test('provider wall times use the supplied offset and reject invalid timestamps instead of inventing now or noon', () => {
  assert.equal(parseWeatherCurrentTime('2026-11-05T21:30', 3600), Date.parse('2026-11-05T20:30:00Z'));
  assert.equal(parseWeatherCurrentTime('2026-11-05T21:30Z'), Date.parse('2026-11-05T21:30:00Z'));
  assert.equal(parseWeatherCurrentTime('2026-11-05T21:30:00.1234567+01:00'), Date.parse('2026-11-05T20:30:00.123Z'));
  assert.equal(parseWeatherCurrentTime('2026-10-25T02:30', 7200), Date.parse('2026-10-25T00:30:00Z'));
  assert.equal(parseWeatherCurrentTime('2026-10-25T02:30', 3600), Date.parse('2026-10-25T01:30:00Z'));
  for (const value of [undefined, null, '', false, 123, 'invalid', '2026-11-05', '2026-02-30T12:00', '2026-11-05T24:00', '2026-11-05T12:00+25:00']) {
    assert.equal(parseWeatherCurrentTime(value, 3600), null, String(value));
  }
  assert.equal(parseWeatherCurrentTime('2026-11-05T21:30'), null, 'a missing zone and offset cannot silently use the browser zone');
  assert.equal(parseWeatherCurrentTime('2026-11-05T21:30', true), null);
});

test('the observation label remains fixed across fetch clock changes in each locale and uses the source IANA zone', () => {
  const observedAt = Date.parse('2026-11-05T20:30:00Z');
  for (const locale of ['ru', 'uk', 'de', 'en']) {
    const weather = { current: { last_updated_epoch: observedAt / 1000 }, location: { tz_id: 'Europe/Berlin', localtime: '2026-11-05 22:05' } };
    assert.equal(formatWeatherObservationTime(weather, locale), '21:30');
    weather.location.localtime = '2026-11-05 22:06';
    weather.weatherMeta = { fetchedAt: Date.parse('2026-11-05T21:06:00Z') };
    assert.equal(formatWeatherObservationTime(weather, locale), '21:30');
    weather.location.tz_id = 'Asia/Tokyo';
    assert.equal(formatWeatherObservationTime(weather, locale), '05:30');
  }
  assert.equal(formatWeatherObservationTime({ location: { localtime: '2026-11-05 22:05' }, weatherMeta: { fetchedAt: Date.now() } }), null);
  assert.equal(formatWeatherObservationTime({ current: { last_updated_epoch: observedAt / 1000 }, location: { tz_id: 'Invalid/Zone' } }), null);
});

async function solarAtmosphereHarness() {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const names = ['getHeaderWeatherFiniteNumber', 'getHeaderWeatherCloudCover', 'getHeaderWeatherConditionCode', 'resolveHeaderWeatherOrbAtmosphere'];
  const declarations = names.map(name => {
    const declaration = source.match(new RegExp(`  function ${name}\\([^]*?\\n  \\}`));
    assert.ok(declaration, name);
    return declaration[0];
  }).join('\n');
  return new Function('clampHeaderWeatherValue', 'getHeaderWeatherConditionText', `${declarations}; return { resolveHeaderWeatherOrbAtmosphere };`)(
    (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value)), host => (host.text || '').toLowerCase()
  );
}

test('live cloud cover attenuates solar light in cloudy scenes and explicit clear sky stays unobstructed', async () => {
  const { resolveHeaderWeatherOrbAtmosphere: resolve } = await solarAtmosphereHarness();
  let previous = 1;
  for (let cloudCover = 0; cloudCover <= 100; cloudCover += 1) {
    const atmosphere = resolve({ __weatherCurrentMeta: { cloudCover, weatherCode: 1003 }, text: 'Partly cloudy' });
    assert.ok(atmosphere.sunTransmission >= 0 && atmosphere.sunTransmission <= previous, `cover ${cloudCover}`);
    previous = atmosphere.sunTransmission;
  }
  assert.deepEqual(resolve({ __weatherCurrentMeta: { cloudCover: 25, weatherCode: 1000 }, text: 'Sunny' }),
    { clearSky: true, alpha: 0, starCloudCover: 0, sunTransmission: 1 });
  assert.ok(resolve({ __weatherCurrentMeta: { cloudCover: 25, weatherCode: 1000 }, text: 'Mainly clear' }).sunTransmission < 1);
  for (const [cloudCover, minimum, maximum] of [[0, 0.999, 1], [80, 0.05, 0.1], [90, 0.02, 0.04], [100, 0.01, 0.02]]) {
    const transmission = resolve({ __weatherCurrentMeta: { cloudCover, weatherCode: 3 }, text: 'Overcast' }).sunTransmission;
    assert.ok(transmission >= minimum && transmission <= maximum, `${cloudCover}% cover -> ${transmission}`);
  }
});

test('unknown cloud cover uses weather codes or localized labels while observed zero remains authoritative', async () => {
  const { resolveHeaderWeatherOrbAtmosphere: resolve } = await solarAtmosphereHarness();
  for (const code of [3, 1009, 45, 48, 1030, 61, 95, 1183]) {
    assert.ok(resolve({ __weatherCurrentMeta: { cloudCover: null, weatherCode: code } }).sunTransmission < 0.03, `code ${code}`);
  }
  for (const text of ['Overcast', 'Bedeckt', 'Пасмурно', 'Похмуро', 'Rain', 'Regen', 'Дождь', 'Дощ', 'Fog', 'Nebel', 'Туман']) {
    assert.ok(resolve({ text }).sunTransmission < 0.03, text);
  }
  const observedClear = resolve({ __weatherCurrentMeta: { cloudCover: 0, weatherCode: 3 }, dataset: { weatherCloud: '100' }, text: 'Overcast' });
  assert.equal(observedClear.sunTransmission, 1);
  assert.equal(resolve({ __weatherCurrentMeta: { cloudCover: null, weatherCode: 0 } }).sunTransmission, 1);
});

test('foreground clouds obscure locally without fading the complete Sun or Moon in clear gaps', () => {
  for (const variant of ['preview', 'dropdown']) {
    const classes = new Set([`weather-orb-overlay--${variant}`, 'is-sun']);
    const values = new Map();
    const overlay = {
      classList: { contains: value => classes.has(value), remove: value => classes.delete(value), toggle: (value, enabled) => enabled ? classes.add(value) : classes.delete(value) },
      style: { setProperty: (key, value) => values.set(key, value), removeProperty: key => values.delete(key) },
    };
    applyHeaderWeatherOrbAtmosphere(overlay, { alpha: 0, sunTransmission: 0.02485 });
    assert.equal(values.get('--orb-sun-transmission'), '1');
    applyHeaderWeatherOrbAtmosphere(overlay, { alpha: 0, sunTransmission: 0 });
    assert.equal(values.get('--orb-sun-transmission'), '1', 'sky coverage is not a measurement of opacity at the disc');
    classes.delete('is-sun');
    classes.add('is-moon');
    applyHeaderWeatherOrbAtmosphere(overlay, { alpha: 0.4, sunTransmission: 0.015 });
    assert.equal(values.has('--orb-sun-transmission'), false);
    assert.equal(values.get('--orb-moon-transmission'), '1', 'foreground cloud pixels provide the lunar occlusion');
    applyHeaderWeatherOrbAtmosphere(overlay, { alpha: 0, sunTransmission: 1 });
    assert.equal(values.get('--orb-moon-transmission'), '1', 'a clear Moon retains its original opacity and detail');
  }
});

test('the specific preview Moon opacity retains cloud transmission instead of overriding the shared rule', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const pending = [parse(source, { ecmaVersion: 'latest', sourceType: 'script' })];
  let template;
  while (pending.length) {
    const node = pending.pop();
    if (node.type === 'VariableDeclarator' && node.id?.name === 'HEADER_WEATHER_TRANSPARENT_STYLES') {
      template = node.init;
      break;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) pending.push(...value.filter(item => item?.type));
      else if (value?.type) pending.push(value);
    }
  }
  assert.equal(template?.type, 'TemplateLiteral');
  const css = postcss.parse(template.quasis.map(quasi => quasi.value.cooked).join('0'));
  const selectors = [
    '.weather-orb-overlay.is-moon.is-visible',
    '.weather-header-preview .weather-orb-stack--preview-back .weather-orb-overlay.is-moon.is-visible',
    ":host([data-weather-variant='header']) .weather-header-preview .weather-orb-stack--preview-back .weather-orb-overlay.is-moon.is-visible",
  ];
  for (const selector of selectors) {
    let opacity;
    css.walkRules(rule => {
      if (rule.selectors.includes(selector)) rule.walkDecls('opacity', declaration => { opacity = declaration; });
    });
    assert.ok(opacity?.important, selector);
    assert.match(opacity.value, /var\(--orb-crossfade-opacity, 1\)/);
    assert.match(opacity.value, /var\(--orb-moon-transmission, 1\)/, 'a higher specificity preview rule must not restore full moonlight');
    const evaluate = transmission => new Function(`return ${opacity.value
      .replace(/var\(--orb-crossfade-opacity, 1\)/g, '0.62')
      .replace(/var\(--orb-moon-transmission, 1\)/g, String(transmission))
      .replace(/var\(--orb-moon-satellite-transmission, 1\)/g, '1')
      .replace(/\bmin\(/g, 'Math.min(')
      .replace(/^calc\((.*)\)$/, '$1')};`)();
    assert.equal(evaluate(1), 0.62, 'clear skies preserve the original lunar opacity');
    assert.ok(evaluate(0.015) < 0.01, 'dense cloud cover obscures the Moon in both selector contexts');
  }
});

async function solarBootstrapHarness(loadModule) {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const names = ['stopHeaderWeatherSunScene', 'stopHeaderWeatherMoonTimelineSync', 'stopHeaderWeatherOrbRender', 'updateHeaderWeatherSunSceneGeo', 'mountHeaderWeatherSunScene', 'setHeaderWeatherOrbSource'];
  const declarations = names.map(name => {
    const found = source.match(new RegExp(`  (?:async )?function ${name}\\([^]*?\\n  \\}`));
    assert.ok(found, name);
    return found[0];
  }).join('\n');
  const online = new Map();
  const visibility = new Map();
  const target = listeners => ({ addEventListener: (name, callback) => listeners.set(name, callback), removeEventListener: name => listeners.delete(name) });
  const events = [];
  const canvas = { dataset: {} };
  Object.defineProperty(canvas, 'hidden', { get: () => canvas.isHidden, set: value => { canvas.isHidden = value; events.push(['canvas-hidden', value]); } });
  const video = { dataset: {}, pause() {} };
  const image = { decode: async () => {}, hidden: true };
  const classes = new Set();
  const overlay = {
    isConnected: true, dataset: {},
    classList: { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name), add: name => classes.add(name), remove: name => classes.delete(name) },
    style: { setProperty() {}, removeProperty() {} },
    querySelector: tag => ({ canvas, video, img: image })[tag],
  };
  const api = new Function('window', 'document', 'loadHeaderWeatherSunSceneModule', 'getHeaderWeatherNowMs', 'console',
    `${declarations}; return { mount: mountHeaderWeatherSunScene, setSource: setHeaderWeatherOrbSource, update: updateHeaderWeatherSunSceneGeo, stop: stopHeaderWeatherSunScene };`)(
    target(online), { ...target(visibility), hidden: false }, loadModule, () => 1793828340000, { error() {} }
  );
  const scene = {
    setGeoState: value => events.push(['geo', value]), resize: () => events.push(['resize']),
    stop: () => events.push(['stop']), dispose: () => events.push(['dispose']),
  };
  return { ...api, overlay, canvas, image, scene, events, online, visibility };
}

test('solar loading applies the latest forecast or Now appearance after delayed import and texture readiness', async () => {
  const imported = deferred();
  const ready = deferred();
  const calls = [];
  const h = await solarBootstrapHarness(() => imported.promise);
  const configuration = geoState => ({ type: 'header-sun', assetsModuleBase: '/assets', sunTextureUrl: '/sun.jpg', geoState });
  const first = { latitude: 51, longitude: 6, timeMs: 1000, appearanceTimeMs: 10000 };
  const second = { ...first, appearanceTimeMs: 20000 };
  const third = { ...first, appearanceTimeMs: 30000 };
  const current = { ...first, timeMs: 2000, appearanceTimeMs: null };
  const mounting = h.mount(h.overlay, configuration(first));
  h.setSource(h.overlay, 'sun', configuration(second));
  h.update(h.overlay, third);
  assert.equal(h.overlay.__sunScene, undefined);
  assert.equal(h.overlay.__sunLatestAssetConfig.geoState, third, 'pending scenes retain direct coordinate/context updates');
  imported.resolve({ mountHeaderWeatherSunScene: (canvas, options) => { calls.push({ canvas, options }); return ready.promise; } });
  await settle();
  assert.equal(calls[0].options.geoState, third, 'the import must start the renderer with the newest available context');
  h.setSource(h.overlay, 'sun', configuration(current));
  h.update(h.overlay, current);
  assert.equal(h.overlay.dataset.sunScene, 'loading');
  calls[0].options.onStateChange('ready');
  ready.resolve(h.scene);
  await mounting;
  assert.deepEqual(h.events.filter(event => event[0] === 'geo'), [['geo', current]], 'returning to Now during texture loading cannot keep an old forecast noon');
  const applied = h.events.findIndex(event => event[0] === 'geo');
  const revealed = h.events.findLastIndex(event => event[0] === 'canvas-hidden' && event[1] === false);
  assert.ok(applied >= 0 && applied < revealed, 'the latest context is applied before the ready canvas is revealed');
  h.stop(h.overlay);
  assert.equal(h.overlay.__sunLatestAssetConfig, undefined);
});

test('solar import recovery uses the latest context and disposal prevents a queued resume from reviving it', async () => {
  const calls = [];
  let loads = 0;
  let h;
  h = await solarBootstrapHarness(async () => {
    loads += 1;
    if (loads === 1) throw Error('Temporary import failure');
    return { mountHeaderWeatherSunScene: async (canvas, options) => { calls.push({ canvas, options }); return h.scene; } };
  });
  const first = { type: 'header-sun', assetsModuleBase: '/assets', sunTextureUrl: '/sun.jpg',
    geoState: { latitude: 51, longitude: 6, timeMs: 1000, appearanceTimeMs: 10000 } };
  const current = { ...first, geoState: { ...first.geoState, timeMs: 2000, appearanceTimeMs: null } };
  await h.mount(h.overlay, first);
  assert.equal(h.overlay.dataset.sunScene, 'failed');
  h.setSource(h.overlay, 'sun', current);
  assert.equal(loads, 1, 'the normal failure cooldown remains active');
  h.online.get('online')();
  await settle();
  assert.equal(loads, 2);
  assert.equal(calls[0].options.geoState, current.geoState, 'online recovery must not close over the original forecast config');
  assert.equal(h.events.findLast(event => event[0] === 'geo')[1], current.geoState);
  const queuedResume = h.online.get('online');
  h.overlay.dataset.sunScene = 'failed';
  h.stop(h.overlay);
  assert.equal(h.online.size, 0);
  assert.equal(h.visibility.size, 0);
  queuedResume();
  await settle();
  assert.equal(loads, 2, 'a stopped overlay has no retained asset config for a late resume');
});

test('a solar scene resolving after cancellation is disposed without retaining a previous daily appearance', async () => {
  const ready = deferred();
  const h = await solarBootstrapHarness(async () => ({ mountHeaderWeatherSunScene: () => ready.promise }));
  const pending = h.mount(h.overlay, { type: 'header-sun', assetsModuleBase: '/assets', sunTextureUrl: '/sun.jpg',
    geoState: { latitude: 51, longitude: 6, appearanceTimeMs: 10000 } });
  await settle();
  h.stop(h.overlay);
  ready.resolve(h.scene);
  await pending;
  assert.equal(h.overlay.__sunScene, undefined);
  assert.equal(h.overlay.__sunLatestAssetConfig, undefined);
  assert.deepEqual(h.events.filter(event => event[0] === 'dispose'), [['dispose']]);
  assert.equal(h.events.some(event => event[0] === 'geo'), false);
});

test('the active solar import retains the exact thrown error until stopped', async () => {
  const imported = deferred();
  const h = await solarBootstrapHarness(() => imported.promise);
  const pending = h.mount(h.overlay, { assetsModuleBase: '/assets', sunTextureUrl: '/sun.jpg' });
  const failure = new SyntaxError('Module evaluation failed');
  imported.reject(failure);
  await pending;
  assert.equal(h.overlay.__sunSceneError, failure, 'diagnostics need the original native error rather than a replacement message');
  assert.equal(h.overlay.dataset.sunScene, 'failed');
  h.stop(h.overlay);
  assert.equal(h.overlay.__sunSceneError, undefined);
});

test('a new solar attempt clears its preceding error before importing and leaves a successful retry clean', async () => {
  const retryImport = deferred();
  const failure = new Error('Temporary module failure');
  let attempts = 0;
  const h = await solarBootstrapHarness(() => ++attempts === 1 ? Promise.reject(failure) : retryImport.promise);
  const configuration = { assetsModuleBase: '/assets', sunTextureUrl: '/sun.jpg' };
  await h.mount(h.overlay, configuration);
  assert.equal(h.overlay.__sunSceneError, failure);
  const retry = h.mount(h.overlay, configuration);
  assert.equal(h.overlay.__sunSceneError, undefined, 'a pending retry cannot display the preceding attempt error');
  retryImport.resolve({ mountHeaderWeatherSunScene: async () => h.scene });
  await retry;
  assert.equal(h.overlay.__sunScene, h.scene);
  assert.equal(h.overlay.__sunSceneError, undefined);
  h.stop(h.overlay);
});

test('obsolete and disposed solar failures cannot replace the current diagnostic error', async () => {
  const oldImport = deferred(), currentImport = deferred();
  let attempts = 0;
  const h = await solarBootstrapHarness(() => ++attempts === 1 ? oldImport.promise : currentImport.promise);
  const configuration = { assetsModuleBase: '/assets', sunTextureUrl: '/sun.jpg' };
  const old = h.mount(h.overlay, configuration);
  const current = h.mount(h.overlay, configuration);
  const currentFailure = new Error('Current module failure');
  currentImport.reject(currentFailure);
  await current;
  oldImport.reject(new Error('Obsolete module failure'));
  await old;
  assert.equal(h.overlay.__sunSceneError, currentFailure, 'an old failed import must not overwrite a later failure');
  assert.equal(h.overlay.dataset.sunScene, 'failed');
  h.stop(h.overlay);
  assert.equal(h.overlay.__sunSceneError, undefined);
  const disposedImport = deferred();
  const disposed = await solarBootstrapHarness(() => disposedImport.promise);
  const pending = disposed.mount(disposed.overlay, configuration);
  disposed.stop(disposed.overlay);
  disposedImport.reject(new Error('Failure after disposal'));
  await pending;
  assert.equal(disposed.overlay.__sunSceneError, undefined, 'a stopped attempt cannot repopulate the cleared error');
});

test('solar state and surface readiness exclusively preserve the recovery image before and after mount resolves', async () => {
  for (const state of ['ready', 'lost', 'failed']) {
    for (const surfaceFirst of [false, true]) {
      const imported = deferred(), decoded = deferred();
      const h = await solarBootstrapHarness(() => imported.promise);
      h.image.decode = () => decoded.promise;
      const pending = h.mount(h.overlay, { assetsModuleBase: '/assets', sunTextureUrl: '/sun.jpg' });
      if (surfaceFirst) {
        decoded.resolve();
        await settle();
        assert.equal(h.image.hidden, true, 'the recovery image stays hidden while the renderer is loading');
      }
      imported.resolve({ mountHeaderWeatherSunScene: async (canvas, options) => {
        options.onStateChange(state);
        return h.scene;
      } });
      await pending;
      assert.equal(h.overlay.dataset.sunScene, state);
      assert.equal(h.image.hidden, state === 'ready' || !surfaceFirst, `${state}: mount completion preserves the latest callback visibility`);
      decoded.resolve();
      await settle();
      assert.equal(h.image.hidden, state === 'ready', `${state}: a delayed original texture is visible only for recovery`);
      h.stop(h.overlay);
    }
  }
});

test('selected forecast solar atmosphere is independent of current cloud cover without changing the live data', async () => {
  const { resolveHeaderWeatherOrbAtmosphere: resolve } = await solarAtmosphereHarness();
  const current = { __weatherCurrentMeta: { cloudCover: 100, weatherCode: 3 }, text: 'Overcast' };
  const before = JSON.stringify(current);
  assert.equal(resolve(current).sunTransmission, 0.015);
  assert.equal(resolve(current, { condition: { code: 1000, text: 'Sunny' } }).sunTransmission, 1);
  assert.ok(resolve(current, { condition: { code: 1009, text: 'Overcast' } }).sunTransmission < 0.03);
  assert.ok(resolve(current, { avgcloud: 8, condition: { code: 1009, text: 'Overcast' } }).sunTransmission < 0.03,
    'a low daily mean cannot expose a bright solar disc in the selected overcast scene');
  assert.equal(resolve(current, { cloud: 0, condition: { code: 1009 } }).sunTransmission, 1, 'measured forecast zero is retained');
  assert.equal(resolve(current, { avgcloud: 100, condition: { code: 1000 } }).sunTransmission, 1, 'a clear forecast does not inherit cloud dimming from a daily average');
  assert.equal(JSON.stringify(current), before, 'forecast presentation cannot mutate current observations or text');
});

test('forecast cloud observations preserve zero, prefer day data and average only valid hourly observations', () => {
  assert.equal(resolveForecastCloudCover({ day: { cloud: 0, avgcloud: 80 }, hour: [{ cloud: 100 }] }), 0);
  assert.equal(resolveForecastCloudCover({ day: { avgcloud: 80 } }), 80);
  assert.equal(resolveForecastCloudCover({ day: {}, hour: [{ cloud: 0 }, { cloud: 80 }, { cloud: null }, { cloud: '' }, { cloud: 'invalid' }] }), 40);
  assert.equal(resolveForecastCloudCover({ day: { condition: { code: 1009 } }, hour: [{ cloud: null }] }), null, 'conditions are not cloud measurements');
});

test('all forecast scene projections stop inheriting current cloud cover', async () => {
  for (const entry of ['header-preview', 'header-dropdown', 'widget']) {
    const source = await readFile(new URL(`../3d-weather-codrops-main/src/${entry}.mjs`, import.meta.url), 'utf8');
    const declaration = source.match(/weatherForForecastDay = ([^]*?),\n  weatherStatistics =/);
    assert.ok(declaration, entry);
    const project = new Function('resolveForecastCloudCover', 'resolveForecastNoonMs', 'resolveForecastSceneMeta', `return (${declaration[1]});`)(
      resolveForecastCloudCover, resolveForecastNoonMs, resolveForecastSceneMeta
    );
    const current = { current: { cloud: 100, condition: { code: 1009 } }, location: { localtime: '2026-11-04 10:00' } };
    const clearDay = { date: '2026-11-05', day: { avgtemp_c: 12, condition: { code: 1000 } } };
    assert.equal(project(current, clearDay).current.cloud, null, entry);
    assert.equal(project(current, { ...clearDay, day: { ...clearDay.day, cloud: 0 } }).current.cloud, 0, entry);
    assert.equal(project(current, { ...clearDay, day: { ...clearDay.day, avgcloud: 80 } }).current.cloud, 80, entry);
    assert.equal(project(current, { ...clearDay, hour: [{ cloud: 20 }, { cloud: 80 }] }).current.cloud, 50, entry);
    assert.equal(current.current.cloud, 100, 'current measurements are untouched');
  }
});

test('the dropdown selects its forecast atmosphere through the mounted pure helper and keeps preview observations intact', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const declaration = source.match(/  function resolveHeaderWeatherDropdownAtmosphere\([^]*?\n  \}/);
  const selectedDeclaration = source.match(/  function resolveHeaderWeatherSelectedForecast\([^]*?\n  \}/);
  assert.ok(declaration);
  assert.ok(selectedDeclaration);
  const { resolveHeaderWeatherOrbAtmosphere: resolve } = await solarAtmosphereHarness();
  const selectAtmosphere = new Function('resolveHeaderWeatherOrbAtmosphere', `${selectedDeclaration[0]}; ${declaration[0]};
    return (host, current) => resolveHeaderWeatherDropdownAtmosphere(host, current, resolveHeaderWeatherSelectedForecast(host));`)(resolve);
  const current = { __weatherCurrentMeta: { cloudCover: 100, weatherCode: 3 }, text: 'Overcast' };
  const hourTime = Date.parse('2026-11-05T06:00:00Z');
  const days = [
    null,
    { date: '2026-11-04', day: { maxtemp_c: null, mintemp_c: 3, cloud: 100 } },
    {
      date: '2026-11-05',
      day: { maxtemp_c: 8, mintemp_c: 3, cloud: 100, condition: { code: 1009 } },
      hour: [{ appearanceTimeMs: hourTime, cloud: 0, temp_c: 6, condition: { code: 1000 } }],
    },
    { date: '2026-11-06', day: { maxtemp_c: 10, mintemp_c: 4, condition: { code: 1003 } }, hour: [{ cloud: 20 }, { cloud: 80 }] },
    { date: '2026-11-04', day: { maxtemp_c: 9, mintemp_c: 3, condition: { code: 1000 } } },
  ];
  current.__weatherWidgetInstance = {
    getState: () => ({ weather: { current: { temp_c: 7 }, forecast: { forecastday: days } } }),
    getForecastCloudCover: resolveForecastCloudCover,
    getForecastSlots: (data, _, options) => buildForecastSlots(data, Date.parse('2026-11-03T12:00:00Z'), options),
    getForecastSlotForHour: (slots, timeMs) => forecastSlotForHour(buildForecastHourEntries(slots), timeMs),
  };
  const pills = [{}, ...['2026-11-04', '2026-11-05', '2026-11-06'].map(forecastDate => ({ dataset: { forecastDate } }))];
  let selected = pills[0];
  let selectedHour = null;
  current.shadowRoot = {
    querySelector(selector) {
      if (selector === '.weather-header-dropdown__forecast-pill.is-active') return selected;
      if (selector === '.weather-header-dropdown[data-forecast-hour-time]') return selectedHour;
      return null;
    },
  };
  const observations = resolve(current);
  assert.equal(selectAtmosphere(current, observations), observations, 'Now reuses live observations');
  selected = pills[1];
  assert.equal(selectAtmosphere(current, observations).sunTransmission, 1, 'clear forecast does not inherit current 100% cloud');
  selected = pills[2];
  assert.ok(selectAtmosphere(current, observations).sunTransmission < 0.03);
  selectedHour = { dataset: { forecastHourTime: String(hourTime) } };
  assert.equal(selectAtmosphere(current, observations).sunTransmission, 1, 'a clear hour takes precedence over the overcast day');
  selectedHour = null;
  selected = pills[3];
  assert.equal(selectAtmosphere(current, observations).sunTransmission, 0.26125, 'hourly average drives the same solar model');
  selected = { dataset: { forecastDate: '2026-11-07' }, disabled: true };
  assert.equal(selectAtmosphere(current, observations), observations, 'an unavailable slot never projects invented forecast weather');
  assert.equal(current.__weatherCurrentMeta.cloudCover, 100);
  assert.equal(current.text, 'Overcast');
});

test('forecast class changes immediately update solar atmosphere through the existing observed lifecycle', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const start = source.indexOf('    const observer = new MutationObserver', source.indexOf('  function bindHeaderWeatherState('));
  const marker = '    host.__weatherStateObserver = observer;';
  const end = source.indexOf(marker, start) + marker.length;
  assert.ok(start > 0 && end > start);
  const calls = [];
  let callback;
  const observations = new Map();
  class Observer {
    constructor(handler) { callback = handler; }
    observe(target, options) { observations.set(target, options); }
  }
  let retained = true;
  const host = { shadowRoot: {}, dataset: {}, hasAttribute: name => retained && name === 'data-weather-panel-retained' };
  const names = ['applyHeaderWeatherPressureCopy', 'syncHeaderWeatherExpandedState', 'syncHeaderWeatherToggleArrow', 'scheduleHeaderWeatherOrbSync', 'scheduleHeaderWeatherReadingsSync', 'syncHeaderWeatherAttribution', 'applyHeaderWeatherLocationSearchCopy', 'bindHeaderWeatherDropdownScrollState', 'scheduleHeaderWeatherAreaLocationLabelRestore', 'syncHeaderWeatherCachedOrbPhase'];
  const functions = Object.fromEntries(names.map(name => [name, () => calls.push(name)]));
  new Function('environment', `const { host, MutationObserver, ${names.join(', ')} } = environment; ${source.slice(start, end)}`)({ host, MutationObserver: Observer, ...functions });
  assert.ok(observations.get(host.shadowRoot).attributeFilter.includes('class'));
  assert.ok(observations.get(host.shadowRoot).attributeFilter.includes('aria-expanded'));
  assert.deepEqual(observations.get(host), { attributes: true, attributeFilter: ['data-weather-panel-retained'] });
  assert.equal(host.__weatherStateObserver instanceof Observer, true, 'existing unmount cleanup owns this observer');
  callback([{ type: 'attributes', attributeName: 'class', target: { matches: selector => selector === '.weather-header-dropdown__forecast-pill' } }]);
  assert.deepEqual(calls, ['syncHeaderWeatherCachedOrbPhase'], 'every weather layer updates immediately on the same cached frame');
  calls.length = 0;
  callback([{ type: 'attributes', attributeName: 'class', target: { matches: () => false } }]);
  assert.deepEqual(calls, [], 'solar classes and arrow animations cannot trigger an observer loop');
  const changed = [{ type: 'attributes', attributeName: 'data-weather-panel-retained', target: host }];
  callback(changed);
  assert.deepEqual(calls, [], 'do not wake the header during the closing transition');
  retained = false;
  host.dataset.weatherExpanded = 'true';
  callback(changed);
  assert.deepEqual(calls, [], 'a quick reopen must not restart the hidden header');
  host.dataset.weatherExpanded = 'false';
  callback(changed);
  assert.deepEqual(calls, ['syncHeaderWeatherCachedOrbPhase'], 'restore the current sky on release without waiting for a clock tick');
});

async function removedOrbHarness() {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const names = ['clearHeaderWeatherOrbResources', 'setHeaderWeatherOrbSource', 'stopHeaderWeatherOrbRender', 'stopHeaderWeatherMoonTimelineSync', 'stopHeaderWeatherSunScene', 'unmountHeaderWeatherWidget'];
  const declarations = names.map(name => {
    const found = source.match(new RegExp(`  function ${name}\\([^]*?\\n  \\}`));
    assert.ok(found, name);
    return found[0];
  }).join('\n');
  const start = source.indexOf('    const observer = new MutationObserver', source.indexOf('  function bindHeaderWeatherState('));
  const marker = '    host.__weatherStateObserver = observer;';
  const end = source.indexOf(marker, start) + marker.length;
  const live = new Set(), online = new Set(), visibility = new Set(), cancelled = [];
  let callback, connected = [];
  const host = { dataset: {}, removeAttribute() {}, classList: { remove() {} }, shadowRoot: { querySelectorAll: () => connected } };
  const noops = ['applyHeaderWeatherPressureCopy', 'syncHeaderWeatherExpandedState', 'syncHeaderWeatherToggleArrow', 'scheduleHeaderWeatherOrbSync', 'scheduleHeaderWeatherReadingsSync', 'syncHeaderWeatherAttribution', 'applyHeaderWeatherLocationSearchCopy', 'bindHeaderWeatherDropdownScrollState', 'scheduleHeaderWeatherAreaLocationLabelRestore', 'syncHeaderWeatherDropdownAtmosphere', 'invalidateHeaderWeatherLocationRequest', 'stopHeaderWeatherToggleArrowAnimation', 'resetHeaderWeatherPreviewLayoutState', 'emitHeaderWeatherEvent'];
  const environment = {
    host, getHeaderWeatherHost: () => host,
    headerWeatherRainIntegration: undefined, pendingHeaderWeatherRain: new Map(),
    window: { removeEventListener: (type, handler) => online.delete(handler) },
    document: { removeEventListener: (type, handler) => visibility.delete(handler), body: { classList: { remove() {} } } },
    cancelAnimationFrame: value => cancelled.push(value), clearHeaderWeatherOrbCanvas() {},
    MutationObserver: class { constructor(handler) { callback = handler; } observe() {} disconnect() { this.disconnected = true; } },
    ...Object.fromEntries(noops.map(name => [name, () => {}])),
  };
  const api = new Function('environment', `const { ${Object.keys(environment).join(', ')} } = environment; ${declarations}
    ${source.slice(start, end)} return { clear: clearHeaderWeatherOrbResources, unmount: unmountHeaderWeatherWidget };`)(environment);
  const orb = (role = 'sun') => {
    const classes = new Set(['weather-orb-overlay']);
    const canvas = { hidden: false };
    const image = { dataset: {}, hidden: false };
    const video = { dataset: { currentSrc: '/orb.webm' }, pause() { this.paused = true; }, removeAttribute() {}, load() {}, cancelVideoFrameCallback(value) { cancelled.push(value); } };
    const node = { isConnected: true, dataset: { orbKind: role }, hidden: false,
      matches: selector => selector === '.weather-orb-overlay', querySelectorAll: () => [],
      querySelector: selector => ({ video, canvas, img: image })[selector],
      classList: { remove: name => classes.delete(name), toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) },
      style: { removeProperty() {} }, __orbFrameScheduler: 'video', __orbFrameHandle: 42,
    };
    if (role === 'sun') {
      const scene = { running: true, disposed: 0, dispose() { this.running = false; this.disposed++; live.delete(this); } };
      node.__sunScene = scene;
      node.__sunSceneMountToken = 'current';
      node.__sunSceneResume = () => {};
      online.add(node.__sunSceneResume); visibility.add(node.__sunSceneResume); live.add(scene);
      node.__sunSceneResizeObserver = { disconnect() { this.disconnected = true; } };
      node.scene = scene;
    } else node.__moonTimelineRaf = 41;
    connected.push(node);
    return node;
  };
  return { ...api, host, orb, live, online, visibility, cancelled,
    mutate: mutations => callback(mutations), detachAll() { for (const node of connected) node.isConnected = false; connected = []; } };
}

test('removed root and nested celestial overlays release their actual solar, lunar and video lifecycles once', async () => {
  const h = await removedOrbHarness();
  const rootSun = h.orb(), nestedMoon = h.orb('moon');
  rootSun.isConnected = nestedMoon.isConnected = false;
  const removed = { isConnected: false, querySelectorAll: () => [nestedMoon] };
  h.mutate([{ type: 'childList', removedNodes: [rootSun, removed, { isConnected: false }] }]);
  assert.equal(h.live.size, 0);
  assert.equal(rootSun.scene.running, false);
  assert.equal(rootSun.scene.disposed, 1);
  assert.equal(rootSun.__sunScene, null);
  assert.equal(rootSun.__sunSceneMountToken, null);
  assert.equal(h.online.size, 0);
  assert.equal(h.visibility.size, 0, 'detached scenes cannot remain reachable through window/document resume listeners');
  assert.equal(nestedMoon.__moonTimelineRaf, null);
  assert.ok(h.cancelled.includes(41));
  assert.ok(h.cancelled.includes(42));
  assert.equal(nestedMoon.querySelector('video').paused, true);
  h.clear(rootSun); h.clear(removed);
  assert.equal(rootSun.scene.disposed, 1, 'duplicate removal records and unmount cleanup stay idempotent');
  const emptied = h.orb();
  emptied.isConnected = false;
  emptied.querySelector = () => null;
  h.mutate([{ type: 'childList', removedNodes: [emptied] }]);
  assert.equal(emptied.scene.disposed, 1, 'React may remove the media children before the recorded orb subtree is cleaned');
  assert.equal(h.live.size, 0);
});

test('connected overlays moved within the document keep running while subsequent real removals do not accumulate contexts', async () => {
  const h = await removedOrbHarness();
  const moved = h.orb();
  h.mutate([{ type: 'childList', removedNodes: [moved, { isConnected: true, querySelectorAll: () => [moved] }] }]);
  assert.equal(moved.scene.running, true);
  assert.equal(h.live.size, 1);
  moved.isConnected = false;
  h.mutate([{ type: 'childList', removedNodes: [moved] }]);
  for (let index = 0; index < 4; index++) {
    const next = h.orb();
    assert.equal(h.live.size, 1, 'only the current menu owns a live solar scene');
    next.isConnected = false;
    h.mutate([{ type: 'childList', removedNodes: [next] }]);
    assert.equal(h.live.size, 0);
  }
});

test('widget unmount snapshots celestial overlays before React removes them and cleans them after the observer disconnects', async () => {
  const h = await removedOrbHarness();
  const sun = h.orb(), moon = h.orb('moon');
  const observer = h.host.__weatherStateObserver;
  h.host.__weatherWidgetInstance = { unmount() { observer.disconnect(); h.detachAll(); } };
  h.unmount();
  assert.equal(observer.disconnected, true);
  assert.equal(h.host.shadowRoot.querySelectorAll('.weather-orb-overlay').length, 0);
  assert.equal(h.live.size, 0, 'captured references release the detached renderer even without mutation delivery');
  assert.equal(sun.scene.disposed, 1);
  assert.equal(moon.__moonTimelineRaf, null);
  assert.equal(h.online.size, 0);
  assert.equal(h.visibility.size, 0);
  h.unmount();
  assert.equal(sun.scene.disposed, 1);
});

test('weather controller refreshes full data, deduplicates and preserves the last successful payload on failure', async () => {
  const requests = [];
  const controller = createWeatherController({
    initialLocation: { latitude: 51.3, longitude: 12.4 }, now: () => 1234,
    service: { getCurrentWeather(location, options) { const request = deferred(); requests.push({ ...request, location, options }); return request.promise; } },
  });
  const first = controller.refresh();
  assert.equal(controller.refresh(), first);
  await settle();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.forceRefresh, true);
  const weather = payload('Device location');
  requests[0].resolve(weather);
  assert.equal(await first, weather);
  assert.equal(controller.getState().lastUpdatedAt, 1234);
  const failed = controller.refresh();
  await settle();
  requests[1].reject(new Error('Offline'));
  await assert.rejects(failed, /Offline/);
  assert.equal(controller.getState().weather, weather);
  assert.equal(controller.getState().lastUpdatedAt, 1234);
  assert.equal(controller.getState().loading, false);
  const stale = controller.refresh();
  await settle();
  requests[2].resolve({ ...payload('Old cache'), stale: true });
  await assert.rejects(stale, /stale/);
  assert.equal(controller.getState().weather, weather);
  assert.equal(controller.getState().lastUpdatedAt, 1234);
});

test('manual locations win over old requests and disposal prevents late state writes', async () => {
  const requests = [];
  const controller = createWeatherController({ initialLocation: 'Old city', service: {
    getCurrentWeather(location) { const request = deferred(); requests.push({ ...request, location }); return request.promise; },
  } });
  const old = controller.refresh();
  const location = { latitude: 48.1, longitude: 11.6, accuracy: 8 };
  const manual = controller.setLocation(location);
  await settle();
  const selected = payload('Selected city');
  requests[1].resolve(selected);
  assert.equal(await manual, selected);
  requests[0].resolve(payload('Old city'));
  assert.equal(await old, false);
  assert.equal(controller.getState().weather, selected);
  assert.equal(controller.getState().location, location);
  let writes = 0;
  controller.subscribe(() => { writes += 1; });
  const pending = controller.refresh();
  await settle();
  controller.dispose();
  const before = writes;
  requests[2].resolve(payload('Late update'));
  assert.equal(await pending, false);
  assert.equal(writes, before);
  assert.equal(controller.getState().weather, selected);
});

test('a slow device lookup cannot replace a manual choice and stale startup never looks fresh', async () => {
  const geo = deferred();
  const controller = createWeatherController({ useGeolocation: true, service: {
    getCurrentLocation: () => geo.promise, getCurrentWeather: async location => payload(location),
  } });
  const initial = controller.refresh();
  const selected = await controller.setLocation('Manual city');
  geo.resolve({ latitude: 1, longitude: 2 });
  assert.equal(await initial, false);
  assert.equal(controller.getState().weather, selected);
  const staleController = createWeatherController({ service: { getCurrentWeather: async () => ({ ...payload('Cache'), stale: true }) } });
  await assert.rejects(staleController.refresh(), /stale/);
  assert.equal(staleController.getState().weather.location.name, 'Cache');
  assert.equal(staleController.getState().lastUpdatedAt, 0);
  assert.equal(WEATHER_REFRESH_INTERVAL_MS, 300000);
});

test('module imports retry with unique URLs and a rejected batch can recover on a later call', async () => {
  const urls = [];
  let broken = true;
  const load = createRetryableModuleLoader('https://site.test/scene.mjs?v=release', async url => {
    urls.push(url);
    if (broken) throw new Error('Network error');
    return { default: 'Scene' };
  }, async () => {});
  await assert.rejects(load(), /Network/);
  assert.equal(urls.length, 3);
  broken = false;
  assert.deepEqual(await load(), { default: 'Scene' });
  assert.equal(new Set(urls).size, 4, 'a browser-cached failed module URL must not be reused');
  assert.equal(new URL(urls[3]).searchParams.get('v'), 'release');
});

test('the actual Sun and clock loaders retain absolute versioned URLs, failed retries and fulfilled promise caching', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const block = source.slice(source.indexOf('  let headerWeatherSunSceneModulePromise'), source.indexOf('  function updateHeaderWeatherSunSceneGeo'));
  const importExpression = 'import(/* webpackIgnore: true */ ';
  assert.equal(block.split(importExpression).length - 1, 4, 'actual import boundaries include the separate optional rain helper without invoking it from the astronomy loader');
  for (const shellScript of [null, { src: 'https://site.test/assets/js/site-shell.js?v=release%26variant' }]) {
    const requests = [], attempts = new Map();
    const api = new Function('document', 'window', 'WEATHER_WIDGET_ASSET_VERSION', 'importModule', `${block.replaceAll(importExpression, 'importModule(')}
      return [loadHeaderWeatherSunSceneModule, loadHeaderWeatherSolarClockModule];`)(
      { querySelector: () => shellScript }, { location: { href: 'https://site.test/ru/nashi-uslugi' } }, 'fallback-version', async value => {
        const url = new URL(value);
        requests.push(url);
        const count = (attempts.get(url.pathname) || 0) + 1;
        attempts.set(url.pathname, count);
        if (count === 1) throw new TypeError('Temporary module load failure');
        return url.pathname.endsWith('/header-weather-sky-motion.js')
          ? { skyClock: { path: url.pathname } } : { path: url.pathname };
      });
    for (const [index, load] of api.entries()) {
      const failed = load();
      assert.equal(load(), failed, 'concurrent callers share the actual pending import');
      await assert.rejects(failed, /Temporary module load failure/);
      const fulfilled = load();
      const value = await fulfilled;
      assert.equal(load(), fulfilled, 'an imported module remains cached for subsequent mounts');
      const pathname = `/assets/js/${index ? 'header-weather-sky-motion' : 'header-weather-sun-scene'}.js`;
      const [first, retry] = requests.filter(request => request.pathname === pathname);
      assert.equal(value.path, pathname);
      assert.equal(first.pathname, pathname);
      assert.equal(retry.origin, 'https://site.test');
      assert.equal(retry.searchParams.get('v'), shellScript ? 'release&variant' : 'fallback-version');
      assert.equal(first.searchParams.has('weather-retry'), false);
      assert.equal(retry.searchParams.get('weather-retry'), '1', 'native URLSearchParams serializes the integer retry');
    }
    assert.equal(requests.length, 5);
    assert.ok(requests.some(request => request.pathname === '/assets/js/weather-solar-time.js'),
      'a failed sky helper still attempts the shared clock fallback');
  }
});

test('the shared astronomical clock remains available when the optional sky module cannot load', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const block = source.slice(source.indexOf('  let headerWeatherSunSceneModulePromise'), source.indexOf('  function updateHeaderWeatherSunSceneGeo'));
  const requests = [], clock = { solarPosition: () => ({ elevationDeg: 12 }) };
  const load = new Function('document', 'window', 'WEATHER_WIDGET_ASSET_VERSION', 'importModule', `
    ${block.replaceAll('import(/* webpackIgnore: true */ ', 'importModule(')}
    return loadHeaderWeatherSolarClockModule;`)(
    { querySelector: () => null }, { location: { href: 'https://site.test/ru/' } }, 'release', async value => {
      requests.push(value);
      if (value.includes('header-weather-sky-motion.js')) throw new TypeError('Sky helper unavailable');
      return clock;
    });
  assert.equal(await load(), clock);
  assert.equal(await load(), clock);
  assert.equal(requests.length, 2, 'a fulfilled fallback clock stays usable without a request loop');
});

test('a managed header requires a real location instead of fetching the default city', async () => {
  let requests = 0;
  const controller = createWeatherController({ requireLocation: true, fallbackLocation: 'Leipzig', service: {
    getCurrentWeather: async () => { requests += 1; return payload('Device'); },
    getCurrentLocation: async () => ({ latitude: 48.1, longitude: 11.6 }),
  } });
  await assert.rejects(controller.refresh(), /location is required/);
  assert.equal(requests, 0);
  assert.equal(controller.getState().lastUpdatedAt, 0);
  assert.equal(controller.getState().loading, false);
  assert.equal(controller.getState().error, null);
  assert.equal(controller.getState().geoStatus, 'pending');
  await controller.currentLocation();
  assert.equal(requests, 1, 'the existing retry action must actually request device coordinates');
  assert.equal(controller.getState().weather.location.name, 'Device');
});

test('GPS status stays separate from weather failures and resolves into the existing localized notice', async () => {
  const controller = createWeatherController({ requireLocation: true, service: { getCurrentWeather: async () => payload('Device') } });
  const copy = { locationPermissionDenied: 'Denied', locationTimeout: 'Timed out', locationUnavailable: 'Unavailable', loadError: 'Weather error' };
  assert.equal(resolveWeatherLocationNotice(controller.getState(), copy), null);
  for (const [status, expected] of [['denied', 'Denied'], ['timeout', 'Timed out'], ['unavailable', 'Unavailable']]) {
    controller.setLocationStatus({ status });
    assert.equal(resolveWeatherLocationNotice(controller.getState(), copy), expected);
    assert.equal(controller.getState().error, null);
    controller.setLocationStatus({ status: 'pending' });
    assert.equal(resolveWeatherLocationNotice(controller.getState(), copy), null);
  }
  await controller.setLocation({ latitude: 48.1, longitude: 11.6 });
  assert.equal(controller.getState().geoStatus, null);
  controller.dispose();
  controller.setLocationStatus({ status: 'denied' });
  assert.equal(controller.getState().geoStatus, null);
});

test('header status styles contain the notice and do not style or intercept any form controls', () => {
  const css = postcss.parse(HEADER_WEATHER_RECOVERY_STYLES);
  const rules = new Map();
  css.walkRules(rule => rules.set(rule.selector, new Map(rule.nodes.filter(node => node.type === 'decl').map(node => [node.prop, node.value]))));
  const state = [...rules].find(([selector]) => selector.endsWith('.weather-header-state--recovery'))[1];
  assert.equal(state.get('overflow'), 'hidden');
  assert.equal(state.get('height'), '100%');
  assert.equal(state.get('pointer-events'), 'none');
  const deviceAction = [...rules].find(([selector]) => selector.endsWith('.weather-header-state__geolocation'))[1];
  assert.equal(deviceAction.get('pointer-events'), 'auto', 'only the explicit recovery action is interactive');
  assert.equal(deviceAction.get('min-height'), '24px');
  assert.equal([...rules.keys()].some(selector => selector.includes('weather-location-selector')), false);
  assert.ok([...rules.keys()].filter(selector => selector.includes('weather-header-state')).every(selector => selector.includes(':host([data-weather-variant=\'header\']) .weather-header-preview .weather-header-state--recovery')));
});

test('the visual recovery model uses condition codes across locales and leaves missing astronomy/day flags neutral', () => {
  const weather = (code, text = 'Локализованное условие', is_day) => ({ current: { condition: { code, text }, is_day }, location: { localtime: '2026-11-04 21:30' } });
  assert.equal(resolveWeatherSceneFallback(null), null, 'loading must not invent weather');
  for (const [code, kind] of [[1000, 'clear'], [1009, 'cloudy'], [1030, 'foggy'], [1195, 'rainy'], [1225, 'snowy'], [1276, 'stormy']]) {
    const model = resolveWeatherSceneFallback(weather(code));
    assert.equal(model.kind, kind);
    assert.equal(model.night, null, 'a local time string alone cannot determine the day or night across Earth');
    assert.equal(model.overcast, code === 1009);
    assert.equal(model.clouds, kind !== 'clear');
  }
  assert.equal(resolveWeatherSceneFallback(weather(1000, 'Clear', 1)).night, false, 'a valid provider flag remains usable without astronomy');
  assert.equal(resolveWeatherSceneFallback(weather(1000, 'Clear', '0')).night, true);
  for (const [weatherCode, kind] of [[61, 'rainy'], [73, 'snowy'], [95, 'stormy'], [99, 'stormy']]) {
    const cloudy = weather(1009, 'Overcast');
    const model = resolveWeatherSceneFallback({ ...cloudy, weatherMeta: { weatherCode } });
    assert.equal(model.kind, kind);
    assert.ok(model.precipitation && !model.overcast);
    assert.equal(resolveWeatherSceneFallback({ current: { weatherCode } }).kind, kind);
  }
  assert.equal(resolveWeatherSceneFallback(weather(1003)).orb, true, 'partly cloudy keeps the celestial body');
  assert.equal(resolveWeatherSceneFallback(weather(undefined, 'Light rain', 1)).kind, 'rainy');
});

test('recovery renders current weather without controls and retains only one header celestial overlay', () => {
  const jsx = (type, props, key) => ({ type, props, key });
  const loading = { type: 'sonar' };
  assert.equal(renderWeatherSceneFallback(jsx, {}, loading), loading);
  const weatherData = { current: { condition: { code: 1003 }, is_day: 1 } };
  const header = renderWeatherSceneFallback(jsx, { weatherData, embedded: true, variant: 'header-panel' }, loading);
  assert.equal(header.props['aria-hidden'], true);
  assert.equal(header.props.children.length, 1);
  assert.equal(header.props.children[0].key, 'clouds');
  assert.equal(header.props.children[0].props.children.length, 3);
  const standalone = renderWeatherSceneFallback(jsx, { weatherData, variant: 'default' }, loading);
  assert.deepEqual(standalone.props.children.map(child => child.key), ['orb', 'clouds']);
  weatherData.current.condition.code = 1195;
  const rain = renderWeatherSceneFallback(jsx, { weatherData }, loading);
  assert.deepEqual(rain.props.children.map(child => child.key), ['clouds', 'precipitation']);
  assert.equal(rain.props['data-weather-fallback-kind'], 'rainy');
  assert.equal(rain.props.children.some(child => ['button', 'input', 'a'].includes(child.type)), false);
  const css = postcss.parse(HEADER_WEATHER_RECOVERY_STYLES);
  const keyframes = [];
  css.walkAtRules('keyframes', rule => keyframes.push(rule.params));
  for (const effect of ['Rain', 'SnowTurn', 'Lightning', 'OrbGlow']) assert.ok(keyframes.includes(`weatherRecovery${effect}`));
  assert.equal(keyframes.includes('weatherRecoveryCloudDrift'), false, 'cloud drift uses the shared continuous field');
  assert.equal(typeof header.props.children[0].props.ref, 'function', 'fallback cloud movement follows the mounted element lifecycle');
  assert.match(HEADER_WEATHER_RECOVERY_STYLES, /url\('\/assets\/images\/weather\/cloud-cumulus-natural\.webp'\) center \/ contain/);
});

for (const filename of ['header-preview.mjs', 'header-dropdown.mjs', 'widget.mjs']) {
  for (const locale of ['de', 'en', 'ru', 'uk']) {
    test(`${filename}/${locale}: GPS shows location progress and permits recovery through the existing dropdown`, async () => {
      const source = await readFile(new URL(filename, sourceDirectory), 'utf8');
      const start = source.indexOf('function WeatherApp(');
      const end = source.indexOf('\nvar ReactDOM', start);
      const copyStart = source.indexOf('  localeCopy = ') + '  localeCopy = '.length;
      const copyEnd = source.indexOf(',\n  conditionCodeLabels = ', copyStart);
      const copy = new Function(`return (${source.slice(copyStart, copyEnd)});`)();
      const states = [];
      const refs = [];
      const effects = [];
      let stateIndex;
      let refIndex;
      let registerEffects = true;
      const React = {
        useState(initial) {
          const index = stateIndex++;
          if (!(index in states)) states[index] = initial;
          return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
        },
        useRef(initial) { const index = refIndex++; return refs[index] ||= { current: initial }; },
        useEffect: effect => { if (registerEffects) effects.push(effect); },
        useMemo: factory => factory(),
      };
      let requests = 0;
      const controller = createWeatherController({ requireLocation: true, locale, service: { getCurrentWeather: async () => {
        requests += 1;
        return {
          ...payload('Device'), location: { name: 'Device', localtime: '2026-11-03 08:00' },
          current: { temp_c: 7, feelslike_c: 6, wind_kph: 3, humidity: 70, condition: { text: 'Cloudy', code: 1006 } },
          forecast: { forecastday: [{ date: '2026-11-03', day: { maxtemp_c: 9, mintemp_c: 4, condition: { text: 'Cloudy' } } }] },
        };
      } } });
      const jsx = (type, props) => ({ type, props });
      const statisticsStart = source.indexOf('  weatherStatistics = ') + '  weatherStatistics = '.length;
      const statisticsEnd = source.indexOf(';\nfunction WeatherApp(', statisticsStart);
      const statistics = new Function('describeWeatherWind', `return (${source.slice(statisticsStart, statisticsEnd)});`)(describeWeatherWind);
      const App = new Function('React', 'jsxRuntime', 'localeCopy', 'resolveWeatherLocationNotice', 'Scene3D', 'LocationSearch', 'weatherForForecastDay', 'weatherStatistics', 'translateCondition', 'formatRegion', 'formatLocation', 'formatLocalTime', 'formatForecastDate', 'buildForecastSlots', 'formatWeatherObservationTime', 'localeTags', 'createForecastTileSceneRef', 'forecastSlotForPeriod', 'renderWeatherForecastTile', 'renderWeatherCardRim', 'forecastPeriodLabel', 'useHeaderWeatherPanelPresence',
        'buildForecastHourEntries', 'forecastSlotForHour', 'formatWeatherForecastHour', 'forecastHourAnchor', 'forecastHourUnavailableLabel', 'HourRuler', 'renderWeatherWindReading', 'renderWeatherLocationProgress', 'renderHeaderWeatherDropdown', `return (${source.slice(start, end)});`)(
        React, { jsx, jsxs: jsx, Fragment: 'Fragment' }, copy, resolveWeatherLocationNotice, 'Scene', 'Search', value => value,
        statistics, () => 'Cloudy', () => '', location => location.name, () => '08:00', value => value, buildForecastSlots, formatWeatherObservationTime, { de: 'de-DE', en: 'en-GB', ru: 'ru-RU', uk: 'uk-UA' },
        createForecastTileSceneRef, forecastSlotForPeriod, renderWeatherForecastTile, renderWeatherCardRim, forecastPeriodLabel,
        (_react, expanded) => ({ panelPresent: expanded, panelSceneReady: expanded }),
        buildForecastHourEntries, forecastSlotForHour, formatWeatherForecastHour, forecastHourAnchor, forecastHourUnavailableLabel, 'HourRuler', renderWeatherWindReading, renderWeatherLocationProgress, renderHeaderWeatherDropdown
      );
      const render = () => {
        stateIndex = 0; refIndex = 0;
        return App({ embedded: true, variant: 'header', locale, fallbackLocation: '', useGeolocation: false, managedRefresh: true, runtimeController: controller });
      };
      const find = (tree, predicate) => {
        if (!tree || typeof tree !== 'object') return null;
        if (predicate(tree)) return tree;
        for (const child of [tree.props?.children].flat(Infinity)) { const found = find(child, predicate); if (found) return found; }
        return null;
      };
      const isDeviceAction = node => node.type === 'button' && node.props?.className?.split(' ').includes('weather-header-state__geolocation');
      const findTrigger = tree => find(tree, node => node.props?.className?.startsWith('weather-header-trigger'));
      const findClose = tree => find(tree, node => node.props?.className === 'weather-header-dropdown__close');
      const findSearch = tree => find(tree, node => node.type === 'Search');
      const previousWindow = globalThis.window;
      globalThis.window = { addEventListener() {}, removeEventListener() {} };
      try {
        render();
        const cleanups = effects.map(effect => effect());
        registerEffects = false;
        await settle();
        let tree = render();
        assert.equal(requests, 0, 'no default-city request may run while the shell is acquiring GPS');
        assert.equal(controller.getState().error, null);
        const preview = find(tree, node => node.props?.className === 'weather-header-preview');
        assert.equal(preview.props['aria-busy'], true);
        assert.equal(find(preview, node => node.props?.['data-weather-location-progress'] === ''), null);
        assert.equal(findSearch(tree), null, 'pending front header must contain no search or GPS form');
        assert.equal(find(tree, isDeviceAction), null, 'pending acquisition must not offer another request');
        assert.equal(find(tree, node => node.props?.className === 'weather-header-state__spinner'), null);
        for (const [status, key] of [['denied', 'locationDeniedStatus'], ['timeout', 'locationTimeoutStatus'], ['unavailable', 'locationUnavailableStatus']]) {
          controller.setLocationStatus({ status });
          tree = render();
          const notice = find(tree, node => node.props?.className === 'weather-header-state__notice').props.children;
          assert.equal(find(tree, node => node.props?.['data-weather-location-progress'] === ''), null);
          assert.equal(notice, copy[locale][key]);
          if (status === 'denied') {
            const menuGuidance = {
              de: /Ort suchen/u,
              en: /choose a place/u,
              ru: /выберите город/u,
              uk: /виберіть місто/u,
            };
            assert.match(notice, menuGuidance[locale], 'a denied header must explain the available manual location action');
            assert.ok(notice.includes(copy[locale].currentLocation), 'denied guidance names the visible device action');
          }
          assert.ok(find(tree, node => node.props?.className?.includes('weather-header-state--recovery')));
          assert.equal(findSearch(tree), null, 'terminal status must not add a front header form');
          const deviceAction = find(tree, isDeviceAction);
          assert.ok(deviceAction, 'terminal GPS status offers an immediate explicit request');
          assert.equal(deviceAction.props.type, 'button');
          assert.equal(deviceAction.props.children, copy[locale].currentLocation);
          assert.equal(deviceAction.props.title, copy[locale].locationPermissionDenied);
          assert.equal(typeof deviceAction.props.onClick, 'function');
          assert.ok(deviceAction.props.className.split(' ').includes('weather-location-selector__current'), 'the managed shell reuses its native device action');
          const recoveryTrigger = findTrigger(tree);
          assert.ok(recoveryTrigger, 'the existing weather menu must remain reachable before the first successful weather load');
          assert.equal(find(recoveryTrigger, isDeviceAction), null, 'the device action must not be nested in or blocked by the weather menu trigger');
          assert.equal(recoveryTrigger.props['aria-expanded'], false);
          assert.equal(recoveryTrigger.props['aria-label'], copy[locale].openDetails);
          recoveryTrigger.props.onClick();
          tree = render();
          const selector = findSearch(tree);
          assert.ok(selector, 'the same dropdown search and GPS selector must recover a terminal location failure');
          assert.equal(selector.props.isLoading, false, 'terminal status must not leave search or GPS disabled');
          assert.equal(selector.props.copy.currentLocation, copy[locale].currentLocation);
          for (const className of ['weather-header-dropdown__hero', 'weather-header-dropdown__forecast-list', 'weather-header-dropdown__details-head', 'weather-header-dropdown__details-grid']) {
            assert.equal(find(tree, node => node.props?.className === className), null, `${className} needs real weather data`);
          }
          const close = findClose(tree);
          assert.ok(close, 'the existing close control remains available without a weather hero');
          assert.equal(close.props['aria-label'], copy[locale].closeDetails);
          const dialog = find(tree, node => node.props?.role === 'dialog');
          assert.equal(dialog.props.children[0], close, 'the button stays outside the scrolling panel');
          assert.equal(dialog.props.children[1].props.className, 'weather-header-dropdown');
          controller.setLocationStatus({ status: 'pending' });
          tree = render();
          assert.equal(findTrigger(tree).props['aria-expanded'], true, 'retry leaves the open menu available');
          assert.equal(findSearch(tree).props.isLoading, false, 'waiting for GPS leaves manual city search enabled');
          assert.equal(find(tree, isDeviceAction), null, 'pending GPS offers no duplicate front-header request');
          const controls = find(tree, node => node.props?.className === 'weather-header-dropdown__toolbar');
          const pendingNotice = find(controls, node => node.props?.['data-weather-location-progress'] === '');
          assert.equal(pendingNotice.props.role, 'status');
          assert.equal(pendingNotice.props.children, copy[locale].locating);
          assert.equal(find(tree, node => node.props?.className === 'weather-header-preview').props['aria-busy'], true);
          findClose(tree).props.onClick();
          tree = render();
          assert.equal(findSearch(tree), null, 'the close action works while GPS is pending');
          assert.equal(findTrigger(tree).props['aria-expanded'], false, 'the closed menu can reopen while GPS is pending');
        }
        assert.equal(requests, 0, 'terminal GPS statuses must not fabricate weather for a fallback city');
        controller.setLocationStatus({ status: 'denied' });
        tree = render();
        findTrigger(tree).props.onClick();
        tree = render();
        findClose(tree).props.onClick();
        tree = render();
        assert.equal(findSearch(tree), null, 'the close action works before any weather has loaded');
        findTrigger(tree).props.onClick();
        tree = render();
        const manual = findSearch(tree).props.onLocationChange('Selected city');
        tree = render();
        assert.equal(findTrigger(tree).props['aria-expanded'], true, 'loading the selected city keeps the open menu');
        assert.equal(findSearch(tree).props.isLoading, true, 'loading weather prevents competing manual submissions');
        assert.ok(findClose(tree), 'the menu stays dismissible while weather loads');
        assert.equal(find(tree, isDeviceAction), null, 'loading weather offers no duplicate front-header request');
        const loadingPreview = find(tree, node => node.props?.className === 'weather-header-preview');
        assert.equal(loadingPreview.props['aria-busy'], true);
        assert.equal(find(loadingPreview, node => node.props?.children === copy[locale].loading), null);
        await manual;
        assert.equal(controller.getState().location, 'Selected city');
        tree = render();
        assert.equal(findTrigger(tree).props['aria-expanded'], true, 'the loaded forecast stays in the already open menu');
        assert.equal(findSearch(tree).props.isLoading, false, 'the loaded full dropdown restores the location selector');
        for (const className of ['weather-header-dropdown__hero', 'weather-header-dropdown__forecast-list', 'weather-header-dropdown__details-head', 'weather-header-dropdown__details-grid']) {
          assert.ok(find(tree, node => node.props?.className === className), `${className} is retained after successful weather loading`);
        }
        assert.equal(find(tree, node => node.props?.className?.includes('weather-header-state--recovery')), null);
        assert.equal(find(tree, isDeviceAction), null, 'successful weather has no redundant recovery button');
        const details = find(tree, node => node.props?.className === 'weather-header-dropdown__details-grid');
        assert.equal(details.props.children.length, 6);
        for (const metric of details.props.children) {
          const [label, reading, rim] = metric.props.children;
          assert.equal(label.type, 'span');
          assert.equal(reading.type, 'strong');
          assert.equal(rim.props.className, 'weather-forecast-card__rim');
          assert.equal(rim.props['aria-hidden'], true);
          assert.equal(rim.props.children.length, 2);
          assert.ok(rim.props.children.every(segment => segment.props.className === 'weather-forecast-card__rim-segment'));
        }
        for (const cleanup of cleanups) cleanup?.();
      } finally {
        if (previousWindow === undefined) delete globalThis.window;
        else globalThis.window = previousWindow;
        controller.dispose();
      }
    });
  }

  test(`${filename}: mounted API refreshes complete payloads and changes location without remounting`, async () => {
    const source = await readFile(new URL(filename, sourceDirectory), 'utf8');
    const marker = '  mountWeatherWidget = ';
    const start = source.indexOf(marker) + marker.length;
    const end = source.indexOf(',\n  unmountWeatherWidget = ', start);
    assert.ok(start >= marker.length && end > start);
    let renders = 0;
    let disposed = 0;
    let rendered;
    const calls = [];
    const host = { dataset: {}, shadowRoot: {} };
    const root = { render: tree => { renders += 1; rendered = tree; }, unmount: () => { disposed += 1; } };
    const forecastProjection = (data, day) => ({ data, day });
    const mount = new Function('createWeatherController', 'weatherService', 'resolveHost', 'prepareShadowRoot', 'mountedWidgets', 'ReactDOM', 'jsxRuntime', 'React', 'WeatherApp', 'resolveForecastCloudCover', 'buildForecastSlots', 'weatherForForecastDay', 'resolveForecastNoonMs', 'buildForecastSceneContext', 'formatWeatherObservationTime', 'weatherTimeLabel', 'forecastSlotForPeriod',
      'buildForecastHourEntries', 'forecastSlotForHour', `return (${source.slice(start, end)});`)(
      createWeatherController,
      { getCurrentWeather: async (location, options) => { calls.push({ location, options }); return payload(String(calls.length)); } },
      () => host, () => ({}), new WeakMap(), { createRoot: () => root },
      { jsx: (type, props) => ({ type, props }) }, { StrictMode: 'StrictMode' }, () => {}, resolveForecastCloudCover, buildForecastSlots, forecastProjection, resolveForecastNoonMs, buildForecastSceneContext, formatWeatherObservationTime, weatherTimeLabel, forecastSlotForPeriod,
      buildForecastHourEntries, forecastSlotForHour
    );
    const initial = { latitude: 48.1, longitude: 11.6 };
    const beforeMidnight = Date.parse('2026-12-01T22:59:50Z');
    let clockTime = beforeMidnight;
    let phase = 'unavailable';
    const clockWeather = { current: {}, location: { tz_id: 'Europe/Berlin' } };
    const api = mount(host, { initialLocation: initial, managedRefresh: true, now: () => clockTime, getSolarPhase: () => ({ phase }) });
    assert.equal(api.getForecastCloudCover, resolveForecastCloudCover, 'mounted consumers share the exact pure forecast cloud resolver');
    assert.deepEqual(api.getForecastSlots(clockWeather, beforeMidnight), buildForecastSlots(clockWeather, beforeMidnight),
      'the shell and cards must resolve the same valid forecast day');
    assert.equal(api.getForecastSlotForPeriod, forecastSlotForPeriod);
    assert.equal(api.getForecastWeather, forecastProjection, 'the scene and labels share the same forecast projection');
    assert.equal(api.getForecastNoonMs, resolveForecastNoonMs, 'the shell uses the same timezone-safe forecast sampling time');
    assert.equal(api.getForecastSceneContext, buildForecastSceneContext, 'the shell reuses the shared forecast presentation contract');
    assert.equal(api.observationTime, formatWeatherObservationTime, 'all entrypoints expose the same provider timestamp formatter');
    assert.equal(api.observationLabel, weatherTimeLabel);
    assert.equal(rendered.props.children.props.managedRefresh, true);
    assert.equal(api.getState().lastUpdatedAt, 0, 'mount itself is not evidence of fresh weather');
    const full = await api.refresh();
    assert.equal(full.forecast.forecastday.length, 5);
    assert.equal(api.getState().weather, full);
    assert.equal(calls[0].location, initial);
    const manual = { latitude: 50.2, longitude: 8.7 };
    const next = await api.setLocation(manual);
    assert.equal(api.getState().weather, next);
    assert.equal(api.getState().location, manual);
    assert.equal(calls[1].location, manual);
    assert.equal(renders, 1, 'location changes must preserve the mounted dropdown state');
    if (filename === 'header-preview.mjs' || filename === 'widget.mjs') {
      assert.equal(rendered.props.children.props.clockTimeMs, beforeMidnight);
      assert.equal(api.getForecastSlots(clockWeather)[0].date, '2026-12-02', 'default to the shared clock, not the device date');
      api.syncClock(clockTime + 1000);
      assert.equal(renders, 1, 'ticks in the same minute and phase do not rerender');
      phase = 'night';
      api.syncClock(clockTime + 1000);
      assert.equal(renders, 2, 'the astronomical phase can settle before the minute changes');
      clockTime += 20000;
      api.syncClock(clockTime);
      assert.equal(rendered.props.children.props.clockTimeMs, clockTime);
      assert.equal(api.getForecastSlots(clockWeather)[0].date, '2026-12-03', 'the forecast advances at the location midnight');
      assert.equal(api.getForecastSlots(clockWeather, beforeMidnight)[0].date, '2026-12-02', 'explicit frame timestamps remain authoritative');
      assert.equal(renders, 3);
    }
    api.unmount();
    assert.equal(disposed, 1);
    const rendersAfterUnmount = renders;
    api.syncClock?.(clockTime + 60000);
    assert.equal(renders, rendersAfterUnmount, 'late clock ticks cannot revive an unmounted widget');
    await assert.rejects(api.refresh(), /unmounted/);
  });

  test(`${filename}: the existing location button requests fresh GPS and never falls back to IP`, async () => {
    const source = await readFile(new URL(filename, sourceDirectory), 'utf8');
    const marker = '  LocationSearch = ';
    const start = source.indexOf(marker) + marker.length;
    const end = source.indexOf(',\n  installModulePreloadPolyfill = ', start);
    let success;
    let failure;
    let options;
    let writes = 0;
    let ipRequests = 0;
    const effects = [];
    const React = {
      useState: value => [value, () => { writes += 1; }], useRef: value => ({ current: value }),
      useEffect: effect => effects.push(effect),
    };
    const changes = [];
    const errors = [];
    const jsx = (type, props) => ({ type, props });
    const Search = new Function('React', 'jsxRuntime', 'weatherService', 'window', 'navigator', 'console', `return (${source.slice(start, end)});`)(
      React, { jsx, jsxs: jsx }, { getApproximateLocationByIp: () => { ipRequests += 1; throw Error('Must not use IP'); } },
      { isSecureContext: true }, { geolocation: { getCurrentPosition: (yes, no, settings) => { success = yes; failure = no; options = settings; } } }, { error() {} }
    );
    const tree = Search({ onLocationChange: value => changes.push(value), onLocationError: value => errors.push(value), isLoading: false, compact: true, copy: { locationPermissionDenied: 'Denied' } });
    const find = node => {
      if (!node || typeof node !== 'object') return null;
      if (node.type === 'button' && node.props.className?.includes('weather-location-selector__current')) return node;
      for (const child of [node.props?.children].flat(Infinity)) { const found = find(child); if (found) return found; }
      return null;
    };
    const current = find(tree);
    assert.ok(current, 'the existing GPS control must remain reachable');
    assert.equal(current.props.disabled, false, 'a terminal location notice must allow a fresh GPS attempt');
    const cleanup = effects[0]();
    const request = current.props.onClick();
    assert.equal(options.enableHighAccuracy, true);
    assert.equal(options.maximumAge, 0);
    success({ coords: { latitude: 48.1, longitude: 11.6 } });
    await request;
    assert.deepEqual(changes, [{ latitude: 48.1, longitude: 11.6 }]);
    const denied = current.props.onClick();
    failure({ code: 1 });
    await denied;
    assert.deepEqual(errors, ['Denied']);
    assert.equal(ipRequests, 0);
    const unmounted = current.props.onClick();
    cleanup();
    const before = writes;
    success({ coords: { latitude: 1, longitude: 2 } });
    await unmounted;
    assert.equal(writes, before, 'late GPS results must not update an unmounted selector');
    assert.equal(changes.length, 1);
  });
}

function forecastHoursBinding(source, name, next) {
  const marker = '  ' + name + ' = ';
  const start = source.indexOf(marker);
  const end = source.indexOf(',\n  ' + next + ' = ', start);
  assert.ok(start >= 0 && end > start);
  return 'const ' + source.slice(start, end) + ';';
}

test('service cache is fresh for five minutes and stale fallback never gains a new timestamp', async () => {
  const source = await readFile(new URL('weather-service.mjs', sourceDirectory), 'utf8');
  const marker = '    getCurrentWeather: ';
  const start = source.indexOf(marker) + marker.length;
  const end = source.indexOf(',\n    searchLocations:', start);
  let clock = 1000000;
  let calls = 0;
  const requestOptions = [];
  let offline = false;
  const storage = new Map();
  const weather = payload('Actual location', clock);
  const getWeather = new Function('Pn', 'Z', 'localStorage', 'Date', 'un', 'qn', 'Wn', 'pn', 'Jn', 'Yn', 'kn', 'On', 'X', 'hasCompleteForecast', 'isCurrentWeatherFresh', 'WEATHER_REFRESH_INTERVAL_MS', 'currentSatelliteFrames', forecastHoursBinding(source, 'openMeteoHoursReady', 'Gn') + `return (${source.slice(start, end)});`)(
    query => ({ query }), value => value || 'en',
    { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }, { now: () => clock }, true,
    async (location, options) => { calls += 1; requestOptions.push(options); if (offline) throw Error('Offline'); return weather; }, async value => value,
    false, null, null, () => false, () => false, () => Error('Unavailable'), hasCompleteForecast, isCurrentWeatherFresh, WEATHER_REFRESH_INTERVAL_MS, currentSatelliteFrames
  );
  await getWeather('48.1,11.6');
  const saved = [...storage.values()][0];
  assert.deepEqual(JSON.parse(saved).data.forecast, weather.forecast);
  assert.equal(JSON.parse(saved).expiresAt - JSON.parse(saved).savedAt, 300000);
  clock += 299999;
  assert.equal((await getWeather('48.1,11.6')).stale, false);
  assert.equal(calls, 1);
  await getWeather('48.1,11.6', { forceRefresh: true });
  assert.equal(calls, 2, 'explicit refresh must bypass a fresh local cache');
  assert.equal(requestOptions.at(-1).forceRefresh, true, 'the HTTP adapter must receive the explicit revalidation flag');
  const lastSaved = [...storage.values()][0];
  clock += 300001;
  offline = true;
  assert.equal((await getWeather('48.1,11.6')).stale, true);
  assert.equal([...storage.values()][0], lastSaved);
  clock += 172800000;
  await assert.rejects(getWeather('48.1,11.6'), /Offline/);
});

test('a recently saved cache cannot rejuvenate an expired observation and invalid network data cannot replace it', async () => {
  const source = await readFile(new URL('weather-service.mjs', sourceDirectory), 'utf8');
  const marker = '    getCurrentWeather: ';
  const start = source.indexOf(marker) + marker.length;
  const end = source.indexOf(',\n    searchLocations:', start);
  let clock = Date.parse('2026-11-05T21:05:00Z');
  let calls = 0;
  let response = payload('Real place', clock);
  response.current.last_updated_epoch = (clock - 119 * 60000) / 1000;
  response.weatherMeta = { fetchedAt: clock };
  const storage = new Map();
  const getWeather = new Function('Pn', 'Z', 'localStorage', 'Date', 'un', 'qn', 'Wn', 'pn', 'Jn', 'Yn', 'kn', 'On', 'X', 'hasCompleteForecast', 'isCurrentWeatherFresh', 'WEATHER_REFRESH_INTERVAL_MS', 'currentSatelliteFrames', forecastHoursBinding(source, 'openMeteoHoursReady', 'Gn') + `return (${source.slice(start, end)});`)(
    query => ({ query }), value => value || 'en',
    { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }, { now: () => clock }, true,
    async () => { calls += 1; return response; }, async value => value,
    false, null, null, () => false, () => false, () => Error('Unavailable'), hasCompleteForecast, isCurrentWeatherFresh, WEATHER_REFRESH_INTERVAL_MS, currentSatelliteFrames
  );
  assert.notEqual((await getWeather('48.1,11.6')).stale, true);
  const saved = [...storage.values()][0];
  clock += 120000;
  const expired = await getWeather('48.1,11.6');
  assert.equal(calls, 2, 'observation expiry forces a request before the five-minute local cache TTL');
  assert.equal(expired.stale, true, 'an old server response can only leave the existing offline snapshot visible as stale');
  assert.equal(expired.current.last_updated_epoch, response.current.last_updated_epoch);
  assert.equal([...storage.values()][0], saved, 'fetching an expired observation must not rewrite savedAt or expiresAt');
  response = payload('Recovered place', clock);
  assert.notEqual((await getWeather('48.1,11.6')).stale, true);
  assert.equal(calls, 3);
  assert.equal(JSON.parse([...storage.values()][0]).savedAt, clock);
});

test('partial forecasts update current weather without poisoning the last complete cache and recover on refresh', async () => {
  const source = await readFile(new URL('weather-service.mjs', sourceDirectory), 'utf8');
  const marker = '    getCurrentWeather: ';
  const start = source.indexOf(marker) + marker.length;
  const end = source.indexOf(',\n    searchLocations:', start);
  let clock = Date.parse('2026-11-04T12:00:00Z');
  let response = payload('Current place', clock);
  let offline = false;
  const storage = new Map();
  const getWeather = new Function('Pn', 'Z', 'localStorage', 'Date', 'un', 'qn', 'Wn', 'pn', 'Jn', 'Yn', 'kn', 'On', 'X', 'hasCompleteForecast', 'isCurrentWeatherFresh', 'WEATHER_REFRESH_INTERVAL_MS', 'currentSatelliteFrames', forecastHoursBinding(source, 'openMeteoHoursReady', 'Gn') + `return (${source.slice(start, end)});`)(
    query => ({ query }), value => value || 'en',
    { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }, { now: () => clock }, true,
    async () => { if (offline) throw Error('Offline'); return response; }, async value => value,
    false, null, null, () => false, () => false, () => Error('Unavailable'), hasCompleteForecast, isCurrentWeatherFresh, WEATHER_REFRESH_INTERVAL_MS, currentSatelliteFrames
  );
  storage.set('hn_weather_resilience_v5:en:48.1,11.6', JSON.stringify({
    savedAt: clock, expiresAt: clock + WEATHER_REFRESH_INTERVAL_MS, data: payload('Before wind profile', clock),
  }));
  const current = await getWeather('48.1,11.6');
  assert.equal(current.location.name, 'Current place', 'an old cache must not mask a newly available wind profile');
  const [key, completeSnapshot] = [...storage].find(([name]) => name.startsWith('hn_weather_resilience_v6:'));
  const partial = { ...response, current: { ...response.current, temp_c: 11 }, forecast: { forecastday: response.forecast.forecastday.slice(0, 1) }, forecastStatus: 'partial' };
  response = partial;
  const actual = await getWeather('48.1,11.6', { forceRefresh: true });
  assert.equal(actual.current.temp_c, 11, 'fresh current observations remain usable during forecast failure');
  assert.equal(actual.forecast.forecastday.length, 1, 'the service must not manufacture future weather');
  assert.equal(storage.get(key), completeSnapshot, 'partial results cannot replace the complete forecast');
  clock += 30000;
  response = payload('Recovered place', clock);
  const recovered = await getWeather('48.1,11.6', { forceRefresh: true });
  assert.equal(hasCompleteForecast(recovered, clock), true);
  assert.equal(JSON.parse(storage.get(key)).savedAt, clock);
  storage.set(key, JSON.stringify({ savedAt: clock, expiresAt: clock + 600000, data: partial }));
  offline = true;
  await assert.rejects(getWeather('48.1,11.6'), /Offline/, 'even a fresh poisoned cache cannot bless one day as a complete forecast');
});

test('a complete cache saved before midnight retains real remaining days offline without creating the next day', async () => {
  const source = await readFile(new URL('weather-service.mjs', sourceDirectory), 'utf8');
  const marker = '    getCurrentWeather: ';
  const start = source.indexOf(marker) + marker.length;
  const end = source.indexOf(',\n    searchLocations:', start);
  let clock = Date.parse('2026-11-04T23:59:00Z');
  const weather = payload('Same place', clock);
  const storage = new Map();
  let offline = false;
  const getWeather = new Function('Pn', 'Z', 'localStorage', 'Date', 'un', 'qn', 'Wn', 'pn', 'Jn', 'Yn', 'kn', 'On', 'X', 'hasCompleteForecast', 'isCurrentWeatherFresh', 'WEATHER_REFRESH_INTERVAL_MS', 'currentSatelliteFrames', forecastHoursBinding(source, 'openMeteoHoursReady', 'Gn') + `return (${source.slice(start, end)});`)(
    query => ({ query }), value => value || 'en',
    { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }, { now: () => clock }, true,
    async () => { if (offline) throw Error('Offline'); return weather; }, async value => value,
    false, null, null, () => false, () => false, () => Error('Unavailable'), hasCompleteForecast, isCurrentWeatherFresh, WEATHER_REFRESH_INTERVAL_MS, currentSatelliteFrames
  );
  await getWeather('48.1,11.6');
  const [key, saved] = [...storage.entries()][0];
  clock += 120000;
  offline = true;
  const cached = await getWeather('48.1,11.6', { forceRefresh: true });
  assert.equal(cached.stale, true);
  const slots = buildForecastSlots(cached, clock);
  assert.deepEqual(slots.map(day => day.date), ['2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09']);
  assert.deepEqual(slots.map(day => day.available), [true, true, true, false]);
  assert.equal(slots[3].day, undefined, 'the new fourth day has no fabricated temperatures');
  assert.equal(storage.get(key), saved);
});

for (const provider of ['same-origin', 'weatherapi']) {
  test(`${provider}: async normalization persists a complete payload that survives reload offline`, async () => {
    const source = await readFile(new URL('weather-service.mjs', sourceDirectory), 'utf8');
    const marker = '    getCurrentWeather: ';
    const start = source.indexOf(marker) + marker.length;
    const end = source.indexOf(',\n    searchLocations:', start);
    const storage = new Map();
    let clock = 1000000;
    const weather = payload('Exact device location', clock);
    let offline = false;
    let requests = 0;
    const request = async () => { requests += 1; if (offline) throw Error('Offline'); return weather; };
    const createService = () => new Function('Pn', 'Z', 'localStorage', 'Date', 'un', 'qn', 'Wn', 'pn', 'Jn', 'Yn', 'kn', 'On', 'X', 'hasCompleteForecast', 'isCurrentWeatherFresh', 'WEATHER_REFRESH_INTERVAL_MS', 'currentSatelliteFrames', forecastHoursBinding(source, 'openMeteoHoursReady', 'Gn') + `return (${source.slice(start, end)});`)(
      query => ({ query }), value => value || 'en',
      { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }, { now: () => clock },
      provider === 'same-origin', request, async value => { await Promise.resolve(); return { ...value, normalized: true }; },
      provider === 'weatherapi', request, null, () => false, () => false, () => Error('Unavailable'), hasCompleteForecast, isCurrentWeatherFresh, WEATHER_REFRESH_INTERVAL_MS, currentSatelliteFrames
    );
    const initial = await createService()('48.1,11.6', { forceRefresh: true });
    assert.equal(initial.normalized, true);
    const [key, serialized] = [...storage.entries()][0];
    const cached = JSON.parse(serialized);
    assert.deepEqual(cached.data.current, weather.current);
    assert.deepEqual(cached.data.forecast, weather.forecast);
    assert.equal(cached.data.normalized, true);
    offline = true;
    clock += 300001;
    const afterReload = await createService()('48.1,11.6');
    assert.equal(afterReload.stale, true);
    assert.equal(afterReload.fromCache, true);
    assert.deepEqual(afterReload.forecast, weather.forecast);
    assert.equal(storage.get(key), serialized, 'offline use must not rewrite old data with a fresh timestamp');
    assert.equal(requests, 2);
    storage.set(key, JSON.stringify({ savedAt: clock, expiresAt: clock + 600000, data: {} }));
    await assert.rejects(createService()('48.1,11.6'), /Offline/, 'legacy Promise-shaped cache entries must not be treated as valid weather');
  });
}

test('normalization uses a supplied location label and exact coordinates without waiting for reverse geocoding', async () => {
  const source = await readFile(new URL('weather-service.mjs', sourceDirectory), 'utf8');
  const binding = (name, next) => {
    const marker = `  ${name} = `;
    const start = source.indexOf(marker) + marker.length;
    return source.slice(start, source.indexOf(`,\n  ${next} = `, start));
  };
  const merge = new Function(`return (${binding('Un', 'Wn')});`)();
  let reverseCalls = 0;
  const normalize = new Function('Un', '$', 'Hn', `return (${binding('Wn', 'windBearing')});`)(
    merge, async () => { reverseCalls += 1; return { name: 'Reverse city' }; }, async () => null
  );
  const weather = { ...payload('Provider city'), location: { lat: 48, lon: 11 } };
  const exact = { latitude: 48.123456, longitude: 11.654321, name: 'Known district' };
  const { method } = await globalWeatherBindings();
  const request = new Function('Pn', 'Z', 'localStorage', 'Date', 'un', 'qn', 'Wn', 'Un',
    'hasCompleteForecast', 'isCurrentWeatherFresh', 'WEATHER_REFRESH_INTERVAL_MS', 'currentSatelliteFrames',
    forecastHoursBinding(source, 'openMeteoHoursReady', 'Gn') + `return (${method('getCurrentWeather')});`)(
    explicitMeta => ({ query: '48.123456,11.654321', explicitMeta }), locale => locale,
    undefined, Date, true, async () => weather, normalize, merge,
    () => true, () => true, WEATHER_REFRESH_INTERVAL_MS, currentSatelliteFrames
  );
  const normalized = await request(exact);
  assert.equal(reverseCalls, 0);
  assert.equal(normalized.location.name, exact.name);
  assert.equal(normalized.location.lat, exact.latitude);
  assert.equal(normalized.location.lon, exact.longitude);
  assert.equal(normalized.current, weather.current);
  assert.equal(normalized.forecast, weather.forecast);
  await normalize(weather, { explicitMeta: { ...exact, name: '' } });
  assert.equal(reverseCalls, 1, 'unlabelled coordinates retain the existing lookup path');
});

async function openMeteoNormalizer() {
  const source = await readFile(new URL('weather-service.mjs', sourceDirectory), 'utf8');
  const marker = '  Kn = ';
  const start = source.indexOf(marker) + marker.length;
  const end = source.indexOf(',\n  qn = ', start);
  const condition = { text: 'Cloudy', code: 1006 };
  const number = value => Number(value);
  return new Function('Gn', 'J', 'Y', 'Cn', 'Tn', 'wn', 'Bn', 'zn', 'Rn', 'Dn', 'En', 'parseWeatherCurrentTime', 'windBearing', forecastHoursBinding(source, 'attachOpenMeteoHours', 'openMeteoHoursReady') + `return (${source.slice(start, end)});`)(
    () => null, number, number, number, number, number, () => condition, Date.parse, value => value, () => 'N', number, parseWeatherCurrentTime, normalizePrecipitationBearing
  );
}

test('normalization preserves an unknown cloud percentage and the provider condition', async () => {
  const normalize = await openMeteoNormalizer();
  for (const cloud of [null, undefined, 0, 77.4]) {
    const weather = normalize('Device', { latitude: 48.1, longitude: 11.6 }, { utc_offset_seconds: 3600,
      current: { temperature_2m: 7, cloud_cover: cloud, weather_code: 3, time: '2026-11-03T08:00' } });
    assert.equal(weather.current.cloud, cloud == null ? null : Math.round(cloud));
    assert.equal(weather.current.condition.text, 'Cloudy');
  }
});

test('the direct model fallback retains validAt and rejects malformed current reports without synthetic values', async () => {
  const normalize = await openMeteoNormalizer();
  const current = { temperature_2m: 7, weather_code: 3, time: '2026-11-05T21:30' };
  const weather = normalize('Public city', { latitude: 51.23, longitude: 6.78 }, {
    utc_offset_seconds: 3600, timezone: 'Europe/Berlin', current,
  });
  assert.equal(weather.current.last_updated_epoch, Date.parse('2026-11-05T20:30:00Z') / 1000);
  assert.equal(weather.weatherMeta.validAt, Date.parse('2026-11-05T20:30:00Z'));
  assert.equal(weather.weatherMeta.observedAt, undefined, 'model validity is not a station observation');
  assert.equal(weather.weatherMeta.source, 'open-meteo');
  for (const time of [undefined, '', 'invalid', '2026-02-30T12:00']) {
    assert.throws(() => normalize('Public city', {}, { utc_offset_seconds: 3600, current: { ...current, time },
      daily: { time: ['2026-11-05'] } }), /Invalid current weather/, 'daily noon cannot substitute for current time');
  }
  for (const temperature_2m of [undefined, null, '', true, {}]) {
    assert.throws(() => normalize('Public city', {}, { utc_offset_seconds: 3600, current: { ...current, temperature_2m } }), /Invalid current weather/);
  }
  for (const weather_code of [undefined, null, '', false, []]) {
    assert.throws(() => normalize('Public city', {}, { utc_offset_seconds: 3600, current: { ...current, weather_code },
      daily: { time: ['2026-11-05'], weather_code: [3] } }), /Invalid current weather/, 'a daily code cannot substitute for a missing current condition');
  }
  const zero = normalize('Public city', {}, { utc_offset_seconds: 3600, current: { ...current, temperature_2m: 0, weather_code: 0 } });
  assert.equal(zero.current.temp_c, 0, 'real zero is not missing data');
});

test('forced same-origin requests require HTTP revalidation instead of accepting a stale-while-revalidate answer', async () => {
  const source = await readFile(new URL('weather-service.mjs', sourceDirectory), 'utf8');
  const marker = '  qn = ', start = source.indexOf(marker) + marker.length, end = source.indexOf(',\n  Jn = ', start);
  const calls = [];
  const request = new Function('axios', 'dn', `return (${source.slice(start, end)});`)(
    { get: async (url, options) => { calls.push({ url, options }); return { data: { current: {} } }; } }, '/api'
  );
  await request('51.23,6.78', { forceRefresh: true });
  assert.equal(calls[0].options.headers['Cache-Control'], 'no-cache');
  assert.equal(calls[0].options.params.location, '51.23,6.78');
  await request('51.23,6.78');
  assert.equal(calls[1].options.headers, undefined, 'ordinary requests retain normal HTTP caching');
});

test('public loader retries the first failed import instead of keeping its rejected promise', async () => {
  const source = (await readFile(new URL('loader.mjs', sourceDirectory), 'utf8')).replace('import(target.href)', 'importModule(target.href)');
  const urls = [];
  const widget = { mountWeatherWidget: (...args) => args, unmountWeatherWidget() {} };
  const window = { setTimeout: callback => callback(), location: { href: 'https://site.test/' } };
  runInNewContext(source, {
    window, document: { currentScript: { src: 'https://site.test/src/loader.mjs?v=release' } }, URL,
    importModule: async url => { urls.push(url); if (urls.length === 1) throw new Error('Transient'); return widget; },
  });
  const first = window.Weather3DWidget.load();
  assert.equal(window.Weather3DWidget.load(), first);
  assert.equal(await first, widget);
  assert.equal(urls.length, 2);
  assert.notEqual(urls[0], urls[1]);
  assert.deepEqual(await window.Weather3DWidget.mountWeatherWidget('host', { managedRefresh: true }), ['host', { managedRefresh: true }]);
});

function recoveryHarness(props = {}) {
  const timers = new Map();
  const listeners = new Map();
  let next = 0;
  const events = { addEventListener: (name, handler) => listeners.set(name, handler), removeEventListener: name => listeners.delete(name) };
  const environment = {
    window: { ...events, setTimeout: (callback, delay) => { const id = ++next; timers.set(id, { callback, delay }); return id; }, clearTimeout: id => timers.delete(id) },
    document: { ...events, hidden: false },
  };
  class Component {
    constructor(props) { this.props = props; }
    setState(update, callback) { this.state = { ...this.state, ...(typeof update === 'function' ? update(this.state) : update) }; callback?.(); }
  }
  let lazy = 0;
  const React = { Component, lazy: load => ({ load, id: ++lazy }), Suspense: 'Suspense' };
  const Boundary = createRecoverableScene(React, (type, props, key) => ({ type, props, key }), async () => ({ default: 'Scene' }), environment);
  const weather = payload('Retained city');
  const fallback = { type: 'existing-scene-fallback' };
  const boundary = new Boundary({ fallback, weatherData: weather, ...props });
  boundary.node = events;
  boundary.componentDidMount();
  const fire = delay => {
    const entry = [...timers].find(([, timer]) => timer.delay === delay);
    assert.ok(entry, `missing ${delay}ms timer`);
    timers.delete(entry[0]); entry[1].callback();
  };
  return { boundary, Boundary, timers, listeners, environment, weather, fallback, fire };
}

function recoveryVisuals(boundary) {
  const tree = boundary.render(), children = [tree.props.children].flat();
  const primary = children.find(child => child?.props?.['data-weather-renderer'] === 'primary');
  const cloudField = children.find(child => child?.props?.['data-weather-cloud-field'] !== undefined);
  const fallback = children.find(child => child !== cloudField && child?.props?.['data-weather-fallback-kind']);
  return { tree, primary, cloudField, fallback, scene: primary?.props.children.props.children };
}

test('blizzard ground sits behind snow, survives recovery and disappears for ordinary snow', () => {
  for (const variant of ['header', 'header-panel']) {
    const { boundary } = recoveryHarness({ embedded: true, variant });
    const layers = (current, weatherMeta) => {
      boundary.props = { ...boundary.props, weatherData: { current, weatherMeta } };
      return boundary.render().props.children.filter(Boolean);
    };
    const ground = child => child.props?.['data-weather-layer'] === 'snow-dunes';
    const heavy = { condition: { code: 1225, text: 'Heavy snow' } };
    const blowing = { ...heavy, precipitationForm: 'blizzard' };
    const first = layers(blowing);
    assert.ok(first.some(ground));
    assert.ok(first.findIndex(ground) < first.findIndex(child => child.props?.['data-weather-renderer'] === 'primary'));
    boundary.lost({ target: {} });
    assert.equal(layers(blowing).find(ground).props.ref, first.find(ground).props.ref);
    assert.ok(layers({ condition: { code: 1117 } }).some(ground));
    assert.ok(layers({}, { precipitationKind: 'blizzard' }).some(ground));
    assert.ok(layers({}, { weatherCode: 1117 }).some(ground));
    assert.ok(!layers(heavy).some(ground));
    assert.ok(!layers({ condition: { code: 1000 } }).some(ground));
    boundary.componentWillUnmount();
  }
});

test('screen cloud refs refresh when selected forecast wind or layer evidence changes', () => {
  const { boundary, weather } = recoveryHarness({ embedded: true, variant: 'header-panel' });
  const forecastCloudLayers = {
    low: 25, mid: 60, high: 0, total: 70, source: 'met-norway-locationforecast',
    aggregation: 'available-instants-mean', validFrom: '2026-12-11T08:00:00Z', validThrough: '2026-12-11T16:00:00Z',
  };
  const weatherMeta = {
    appearanceTimeMs: Date.parse('2026-12-11T12:00:00Z'), forecastCloudLayers,
    cloudWindLayers: [{ heightMetres: 850, speedKph: 10, directionDegrees: 270 }, null, null],
  };
  const screenRef = meta => boundary.screenCloudRef({ ...weather, weatherMeta: meta });
  const first = screenRef(weatherMeta);
  assert.equal(screenRef({ ...weatherMeta, forecastCloudLayers: { ...forecastCloudLayers } }), first);
  assert.equal(screenRef({ ...weatherMeta, cloudSurfaceWind: { speedKph: 10, directionDegrees: 90 } }), first);
  const differentWind = { ...weatherMeta, cloudWindLayers: [weatherMeta.cloudWindLayers[0], null,
    { heightMetres: 7000, speedKph: 10, directionDegrees: 90 }] };
  const withWind = screenRef(differentWind);
  assert.notEqual(withWind, first);
  assert.notEqual(screenRef({ ...differentWind, forecastCloudLayers: { ...forecastCloudLayers, mid: 20 } }), withWind);
  const missing = { ...weatherMeta, cloudWindLayers: [null, null, null] };
  const withoutWind = screenRef(missing);
  assert.notEqual(screenRef({ ...missing, cloudSurfaceWind: { speedKph: 35, directionDegrees: 90 } }), withoutWind);
  boundary.componentWillUnmount();
});

test('header startup retains one real cloud field and renders only a healthy Canvas across weather updates', () => {
  const h = recoveryHarness({ embedded: true, variant: 'header-panel' });
  const initial = recoveryVisuals(h.boundary);
  assert.equal(initial.tree.props['data-weather-scene-owner'], 'loading');
  assert.equal(initial.fallback, undefined);
  assert.equal(initial.primary.props['data-weather-visible'], 'false');
  assert.equal(initial.primary.props.style.opacity, 0);
  const sceneType = initial.scene.type;
  initial.scene.props.onSceneReady(h.weather);
  const ready = recoveryVisuals(h.boundary);
  assert.equal(ready.tree.props['data-weather-scene-owner'], 'primary');
  assert.equal(ready.primary.props.style.opacity, 1); assert.equal(ready.fallback, undefined);
  assert.equal(ready.cloudField.props['data-weather-cloud-appearance'], 'broken');
  assert.equal(ready.scene.props.externalClouds, true, 'the native field is the only header cloud renderer');
  assert.equal(ready.cloudField.props.children[0].props.ref, initial.cloudField.props.children[0].props.ref);
  const refreshed = payload('Refreshed city'); h.boundary.props.weatherData = refreshed;
  const update = recoveryVisuals(h.boundary);
  assert.equal(update.primary.props.style.opacity, 1, 'an ordinary weather-object update retains the healthy canvas');
  assert.equal(update.scene.type, sceneType); assert.equal(update.fallback, undefined);
  initial.scene.props.onSceneReady(h.weather);
  assert.equal(h.boundary.state.readyWeather, h.weather, 'stale weather cannot claim readiness for the refreshed report');
  update.scene.props.onSceneReady(refreshed);
  assert.equal(h.boundary.state.readyWeather, refreshed);
  h.boundary.componentWillUnmount(); assert.equal(h.timers.size, 0); assert.equal(h.listeners.size, 0);
});

test('overcast retains one moving cloud field over its diffuse surface during WebGL recovery', () => {
  for (const [variant, condition] of [
    ['header', { code: 3 }],
    ['header-panel', { code: 1009, text: 'Overcast' }],
    ['default', { text: 'Пасмурно' }],
  ]) {
    const h = recoveryHarness({ embedded: variant !== 'default', variant });
    h.weather.current.cloud = 100;
    h.weather.current.condition = condition;
    const initial = recoveryVisuals(h.boundary);
    assert.equal(initial.tree.props['data-weather-scene-owner'], 'fallback');
    assert.equal(initial.primary.props.style.opacity, 0);
    assert.equal(initial.scene.props.externalClouds, true);
    assert.equal(initial.cloudField.props['data-weather-overcast-deck'], '');
    assert.deepEqual(initial.cloudField.props.children.map(child => child.props.className),
      ['weather-scene-recovery__overcast-surface', 'weather-scene-recovery__clouds']);
    assert.equal(initial.cloudField.props.children[0].props.ref, undefined);
    assert.equal(typeof initial.cloudField.props.children[1].props.ref, 'function');
    assert.deepEqual(initial.fallback.props.children, []);
    initial.scene.props.onSceneReady(h.weather);
    const ready = recoveryVisuals(h.boundary);
    assert.equal(ready.tree.props['data-weather-scene-owner'], 'primary');
    assert.equal(ready.primary.props.style.opacity, 1);
    assert.equal(ready.cloudField.props.children[0].props.className, initial.cloudField.props.children[0].props.className);
    assert.equal(ready.fallback, undefined);
    assert.equal(ready.cloudField.props.children[1].props.ref, initial.cloudField.props.children[1].props.ref);
    h.boundary.lost({ target: {} });
    const lost = recoveryVisuals(h.boundary);
    assert.equal(lost.cloudField.props.children[0].props.className, 'weather-scene-recovery__overcast-surface');
    assert.equal(lost.primary.props.style.opacity, 0);
    assert.deepEqual(lost.fallback.props.children, []);
    h.boundary.componentWillUnmount();
  }
});

test('context loss and retry retain one visible recovery owner until a new healthy generation is ready', () => {
  const h = recoveryHarness({ embedded: true, variant: 'header-panel' });
  const initial = recoveryVisuals(h.boundary);
  const initialReady = initial.scene.props.onSceneReady;
  initialReady(h.weather); const canvas = {};
  h.boundary.lost({ target: canvas }); h.boundary.restored({ target: canvas });
  let view = recoveryVisuals(h.boundary);
  assert.equal(view.tree.props['data-weather-scene-owner'], 'fallback');
  assert.equal(view.primary.props.style.opacity, 0); assert.ok(view.fallback);
  initialReady(h.weather); assert.equal(recoveryVisuals(h.boundary).primary.props.style.opacity, 0);
  view.scene.props.onSceneReady(h.weather);
  assert.equal(recoveryVisuals(h.boundary).tree.props['data-weather-scene-owner'], 'primary');
  h.boundary.setState(h.Boundary.getDerivedStateFromError(new Error('GPU failed'))); h.boundary.componentDidCatch();
  assert.equal(recoveryVisuals(h.boundary).tree.props['data-weather-scene-owner'], 'fallback');
  h.fire(1000); view = recoveryVisuals(h.boundary);
  assert.ok(view.fallback, 'retry must not clear its native image before a healthy frame');
  assert.equal(view.primary.props.style.opacity, 0);
  view.scene.props.onSceneReady(h.weather);
  const ready = recoveryVisuals(h.boundary);
  assert.equal(ready.fallback, undefined);
  assert.equal(ready.cloudField.props.children[0].props.ref, initial.cloudField.props.children[0].props.ref);
  h.boundary.componentWillUnmount(); assert.equal(h.timers.size, 0); assert.equal(h.listeners.size, 0);
});

test('native recovery prioritizes the astronomical clock over stale API day flags and never invents fixed local hours', () => {
  const weather = { current: { condition: { code: 1009 }, is_day: 1 }, location: { localtime: '2026-11-07 21:32' } };
  assert.equal(resolveWeatherSceneFallback(weather, { getSolarPhase: () => ({ phase: 'night', starOpacity: 1 }), now: () => 123 }).night, true);
  weather.current.is_day = 0;
  assert.equal(resolveWeatherSceneFallback(weather, { getSolarPhase: () => ({ phase: 'day', starOpacity: 0 }) }).night, false);
  delete weather.current.is_day;
  assert.equal(resolveWeatherSceneFallback(weather, { getSolarPhase: () => ({ phase: 'unavailable' }) }).night, null);
  assert.match(HEADER_WEATHER_RECOVERY_STYLES, /weather-scene-recovery--night \.weather-scene-recovery__cloud\s*\{/);
});

test('native recovery calculates selected polar and antimeridian skies from their own UTC time and valid coordinates', async () => {
  assert.equal(await weatherSceneSolarReady, true);
  const weather = { current: { condition: { code: 1009 }, is_day: 1 }, location: { lat: '78.2232', lon: '15.6469' },
    weatherMeta: { appearanceTimeMs: Date.parse('2026-12-21T12:00:00Z') } };
  assert.equal(resolveWeatherSceneFallback(weather, { getSolarPhase: () => ({ phase: 'day', starOpacity: 0 }) }).night, true,
    'a forecast noon during polar night cannot inherit the current callback or its projected forced-day flag');
  weather.location = { lat: 0, lon: 179.9 }; weather.current.is_day = 0;
  weather.weatherMeta.appearanceTimeMs = Date.parse('2026-06-21T00:00:00Z');
  assert.equal(resolveWeatherSceneFallback(weather).night, false, 'UTC midnight at the antimeridian is local solar daytime');
  delete weather.weatherMeta.appearanceTimeMs;
  assert.equal(resolveWeatherSceneFallback(weather, { now: () => Date.parse('2026-06-21T00:00:00Z') }).night, false,
    'the existing clock calculator handles current weather when no callback is available');
  weather.weatherMeta.appearanceTimeMs = Date.parse('2026-12-21T12:00:00Z');
  for (const lat of [null, '', false, [], 91, Infinity]) {
    weather.location = { lat, lon: 15 };
    assert.equal(resolveWeatherSceneFallback(weather).night, null, 'malformed coordinates cannot create a fictional forecast day');
  }
});

test('non-header loading retains its native image while the mounted primary is instantly hidden, including context loss', () => {
  const h = recoveryHarness(), initial = recoveryVisuals(h.boundary);
  assert.ok(initial.fallback); assert.equal(initial.primary.props.style.opacity, 0);
  assert.equal(initial.primary.props.style.display, undefined, 'Canvas keeps layout while hidden');
  const rules = postcss.parse(HEADER_WEATHER_RECOVERY_STYLES), hidden = [];
  rules.walkRules(rule => { if (rule.selector.includes("[data-weather-visible='false']")) rule.walkDecls(decl => hidden.push(decl)); });
  assert.ok(hidden.some(decl => decl.prop === 'opacity' && decl.value === '0' && decl.important));
  assert.ok(hidden.some(decl => decl.prop === 'transition' && decl.value === 'none' && decl.important), 'loss must hide immediately rather than crossfade two cloud renderers');
  initial.scene.props.onSceneReady(h.weather);
  assert.equal(recoveryVisuals(h.boundary).fallback, undefined);
  h.boundary.lost({ target: {} });
  const lost = recoveryVisuals(h.boundary); assert.ok(lost.fallback); assert.equal(lost.primary.props.style.opacity, 0);
  h.boundary.componentWillUnmount(); assert.equal(h.timers.size, 0); assert.equal(h.listeners.size, 0);
});

test('optional solar-clock settlement refreshes only mounted recovery and leaves healthy/disposed owners alone', async () => {
  const pending = recoveryHarness(), disposed = recoveryHarness(), healthy = recoveryHarness();
  let pendingRefresh = 0, disposedRefresh = 0, healthyRefresh = 0;
  pending.boundary.forceUpdate = () => { pendingRefresh++; };
  disposed.boundary.forceUpdate = () => { disposedRefresh++; };
  healthy.boundary.forceUpdate = () => { healthyRefresh++; };
  disposed.boundary.componentWillUnmount();
  recoveryVisuals(healthy.boundary).scene.props.onSceneReady(healthy.weather);
  await weatherSceneSolarReady; await Promise.resolve();
  assert.equal(pendingRefresh, 1, 'late astronomy corrects a mounted native recovery once without polling');
  assert.equal(disposedRefresh, 0); assert.equal(healthyRefresh, 0);
  pending.boundary.componentWillUnmount(); healthy.boundary.componentWillUnmount();
  for (const owner of [pending, disposed, healthy]) { assert.equal(owner.timers.size, 0); assert.equal(owner.listeners.size, 0); }
});

test('scene errors isolate the fallback, retry with a new lazy type and retain weather data', () => {
  const h = recoveryHarness();
  const previous = h.boundary.state.Scene;
  h.boundary.setState(h.Boundary.getDerivedStateFromError(new Error('GL failed')));
  h.boundary.componentDidCatch();
  assert.equal(recoveryVisuals(h.boundary).fallback.props['data-weather-fallback-kind'], 'cloudy');
  assert.equal(h.boundary.props.weatherData, h.weather);
  h.fire(1000);
  assert.notEqual(h.boundary.state.Scene, previous);
  assert.equal(recoveryVisuals(h.boundary).scene.props.weatherData, h.weather);
  h.boundary.componentWillUnmount();
  assert.equal(h.timers.size, 0);
  assert.equal(h.listeners.size, 0);
});

test('context restoration gets time to recover, while a persistently lost context triggers bounded recovery', () => {
  const h = recoveryHarness();
  const canvas = {};
  let restorationAllowed = false;
  h.boundary.lost({ target: canvas, preventDefault: () => { restorationAllowed = true; } });
  assert.equal(restorationAllowed, true);
  assert.equal(recoveryVisuals(h.boundary).fallback.props['data-weather-fallback-kind'], 'cloudy', 'a lost context must show weather immediately without unmounting its recovering canvas');
  h.boundary.restored({ target: canvas });
  assert.equal(h.timers.size, 0);
  assert.equal(h.boundary.state.error, null);
  assert.equal(h.boundary.state.contextLost, false);
  h.boundary.lost({ target: canvas });
  h.fire(5000);
  assert.equal(recoveryVisuals(h.boundary).fallback.props['data-weather-fallback-kind'], 'cloudy');
  h.fire(1000);
  for (const delay of [4000, 12000]) {
    h.boundary.setState({ error: new Error('Still unavailable') });
    h.boundary.componentDidCatch();
    h.fire(delay);
  }
  h.boundary.setState({ error: new Error('Stop automatic retries') });
  h.boundary.componentDidCatch();
  assert.equal(h.timers.size, 0);
  h.listeners.get('online')();
  assert.equal(h.boundary.state.error, null);
  h.boundary.componentWillUnmount();
});

test('lazy suspension and permanent GPU failure retain animated current weather after bounded retries', () => {
  const h = recoveryHarness();
  const pending = recoveryVisuals(h.boundary).primary.props.children;
  assert.equal(pending.type, 'Suspense');
  assert.equal(pending.props.fallback, null, 'a single DOM recovery layer covers nested asset suspension');
  assert.equal(recoveryVisuals(h.boundary).fallback.props['data-weather-fallback-kind'], 'cloudy');
  for (const delay of [1000, 4000, 12000]) {
    h.boundary.setState({ error: new Error('WebGL unavailable') });
    h.boundary.componentDidCatch();
    h.fire(delay);
  }
  h.boundary.setState({ error: new Error('Still unavailable') });
  h.boundary.componentDidCatch();
  h.boundary.props.weatherData = { current: { condition: { code: 1225 }, is_day: 1 } };
  assert.equal(recoveryVisuals(h.boundary).fallback.props['data-weather-fallback-kind'], 'snowy', 'fallback follows refreshed weather instead of retaining its first condition');
  assert.equal(h.timers.size, 0);
  h.boundary.componentWillUnmount();
});

test('a delayed scene stays mounted under weather recovery until the current frame is ready', () => {
  const h = recoveryHarness();
  const initial = recoveryVisuals(h.boundary);
  const lazy = initial.scene.type;
  const ready = initial.scene.props.onSceneReady;
  assert.equal(initial.fallback.props['data-weather-fallback-kind'], 'cloudy');
  assert.equal(recoveryVisuals(h.boundary).scene.type, lazy, 'waiting must not remount the suspended Canvas');
  ready(h.weather);
  assert.equal(recoveryVisuals(h.boundary).fallback, undefined, 'a healthy first frame hides the recovery layer');
  const canvas = {};
  h.boundary.lost({ target: canvas });
  ready(h.weather);
  assert.equal(h.boundary.state.readyWeather, null, 'pre-loss readiness cannot hide recovery');
  h.boundary.restored({ target: canvas });
  ready(h.weather);
  assert.equal(h.boundary.state.readyWeather, null, 'the previous context generation is stale after restoration');
  recoveryVisuals(h.boundary).scene.props.onSceneReady(h.weather);
  assert.equal(recoveryVisuals(h.boundary).fallback, undefined);
  h.boundary.props.weatherData = null;
  h.boundary.props.weatherData = { current: { condition: { code: 1195 } } };
  assert.equal(recoveryVisuals(h.boundary).fallback, undefined, 'new weather retains its already healthy renderer without a native placeholder');
  assert.equal(recoveryVisuals(h.boundary).primary.props.style.opacity, 1);
  ready(h.weather);
  assert.notEqual(h.boundary.state.readyWeather, h.boundary.props.weatherData);
  h.boundary.componentWillUnmount();
});

test('scene readiness comes from a rendered frame inside asset Suspense and never a lost context', async () => {
  const source = await readFile(new URL('scene.mjs', sourceDirectory), 'utf8');
  const start = source.indexOf('  SceneReady = ') + '  SceneReady = '.length;
  const end = source.indexOf(',\n  useVisibleSun', start);
  assert.ok(end > start);
  let frameCallback;
  const React = { useRef: value => ({ current: value }), useEffect: callback => callback() };
  let requests = 0;
  const Ready = new Function('React', 'P', 'N', `return (${source.slice(start, end)});`)(
    React, callback => { frameCallback = callback; }, select => select({ invalidate: () => { requests++; } })
  );
  const weatherData = { current: { condition: { code: 1009 } } };
  const calls = [];
  Ready({ weatherData, onSceneReady: value => calls.push(value), recoveryVersion: 0 });
  assert.equal(requests, 1, 'a static scene schedules its first frame when assets mount');
  let lost = true;
  let invalidations = 0;
  const state = { gl: { getContext: () => ({ isContextLost: () => lost }), info: { render: { frame: 0 } } }, invalidate: () => { invalidations += 1; } };
  frameCallback(state);
  assert.equal(calls.length, 0);
  lost = false;
  frameCallback(state);
  assert.equal(calls.length, 0, 'mounting assets alone is not proof of a rendered frame');
  assert.equal(invalidations, 1, 'demand mode must be guaranteed one following frame without replacing its render loop');
  state.gl.info.render.frame = 1;
  frameCallback(state);
  frameCallback(state);
  assert.deepEqual(calls, [weatherData]);
  Ready({ weatherData, onSceneReady: value => calls.push(value), recoveryVersion: 1 });
  assert.equal(requests, 2, 'renderer recovery must not depend on a continuous loop');
  frameCallback(state);
  state.gl.info.render.frame++;
  frameCallback(state);
  assert.deepEqual(calls, [weatherData, weatherData]);
  const suspense = source.slice(source.indexOf('fallback: null,', source.indexOf('  Scene3D = ')));
  assert.match(suspense, /children: \[\s*\(0, jsxRuntime\.jsx\)\(SceneReady,/);
});

test('embedded header Canvas skips scroll measurement while retaining native size observation', async () => {
  const source = await readFile(new URL('scene.mjs', sourceDirectory), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', range: true });
  const declaration = ast.body.filter(node => node.type === 'VariableDeclaration')
    .flatMap(node => node.declarations).find(node => node.id.name === 'Scene3D');
  assert.ok(declaration);
  const jsx = (type, props) => ({ type, props });
  let native = false, night = false;
  const dependencies = {
    React: {
      useRef: value => ({ current: value }), useState: value => [value, () => {}],
      useCallback: callback => callback, useEffect() {}, useMemo: callback => callback(), Suspense: 'Suspense',
    },
    jsxRuntime: { jsx, jsxs: jsx, Fragment: 'Fragment' },
    useHeaderNativeRain: () => native,
    cloudMotion, weatherConditionType: text => ({ Rain: 'rainy', Snow: 'snowy', Thunderstorm: 'stormy' })[text],
    resolveWeatherScenePhase: () => ({ phase: night ? 'night' : 'day', starOpacity: night ? 1 : 0 }),
    resolveWeatherSceneLightPosition: () => [0, 30, 50],
    useVisibleSun: () => false,
    createDecorativeSceneEvents: new Function(`${source.match(/function createDecorativeSceneEvents\(\) \{[^]*?\n\}/)[0]} return createDecorativeSceneEvents;`)(),
    f: 'Canvas', AnimationFrameLimiter: 'Limiter', SceneReady: 'Ready', SceneBackground: 'Background',
    A: 'Sky', S: 'Stars', WeatherIcon: 'Icon', ForecastPortals: 'Forecast',
    ScenePostprocessing: 'Postprocessing', E: 'Controls',
  };
  const Scene = new Function('dependencies', `
    const { ${Object.keys(dependencies).join(', ')} } = dependencies;
    return (${source.slice(...declaration.init.range)});
  `)(dependencies);
  for (const [embedded, variant, header] of [
    [true, 'header', true], [true, 'header-panel', true],
    [false, 'default', false], [true, 'default', false], [false, 'header', false],
  ]) {
    const tree = Scene({ weatherData: { location: { localtime: '2026-11-21T12:00' } }, embedded, variant });
    const canvas = tree.props.children[0];
    assert.equal(canvas.type, 'Canvas');
    if (header) {
      assert.deepEqual(canvas.props.resize, { scroll: false }, 'only scroll listeners are disabled; native ResizeObserver options remain at their defaults');
      assert.equal(canvas.props.events().enabled, false, 'decorative header scenes must not intercept pointer events');
    } else {
      assert.equal(canvas.props.resize, undefined, 'standalone scenes retain Canvas default measurement');
    }
    assert.equal(canvas.props.style.width, '100%');
    assert.equal(canvas.props.style.height, '100%', 'the Canvas still follows its container size');
    assert.deepEqual(canvas.props.dpr, [1, 2]);
  }
  function continuous(text, code, externalClouds = true, variant = 'header') {
    const weatherData = { current: { condition: { text, code } } };
    const tree = Scene({ weatherData, embedded: true, variant, externalClouds });
    return tree.props.children[0].props.children[0].props.continuous;
  }
  assert.equal(continuous('Clear', 1000, false), false);
  assert.equal(continuous('Overcast', 1009), false);
  assert.equal(continuous('Partly cloudy', 1003), false);
  assert.equal(continuous('Partly cloudy', 1003, false), true, 'internal clouds need frames');
  assert.equal(continuous('Rain', 1183), true);
  native = 'rain';
  assert.equal(continuous('Rain', 1183), false);
  assert.equal(continuous('Thunderstorm', 1273), true, 'lightning remains animated during native rain');
  assert.equal(continuous('Snow', 1210), true);
  native = 'mixed';
  assert.equal(continuous('Snow', 1210), false);
  night = true;
  assert.equal(continuous('Clear', 1000), true, 'preview stars remain animated');
  assert.equal(continuous('Clear', 1000, true, 'header-panel'), false, 'the panel has no WebGL star layer');
});

test('weather frame limiter pauses hidden scenes and resumes one preserved timeline', async t => {
  const source = await readFile(new URL('scene.mjs', sourceDirectory), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', range: true });
  const declaration = ast.body.filter(node => node.type === 'VariableDeclaration')
    .flatMap(node => node.declarations).find(node => node.id.name === 'AnimationFrameLimiter');
  assert.ok(declaration);
  const create = ({ intersection = true, mutation = true, hidden = false, hiddenHeader = false, hasTopRow = true, siteLoading = false, precipitation = false, reduced = false, continuous = true, weatherMotion = false } = {}) => {
    const frames = new Map(), documentListeners = new Map(), windowListeners = new Map(), refs = [];
    let frameId = 0, invalidations = 0, cleanup, intersectionCallback, observed, disconnected = false;
    let headerStateCallback, headerStateTarget, headerStateOptions, headerStateDisconnected = false;
    const headerStateTargets = [];
    const headerTopRow = {};
    const header = { querySelector: () => hasTopRow ? headerTopRow : null };
    const host = { closest: () => header, dataset: {}, hasAttribute: () => false };
    const canvas = { isConnected: true, dataset: { weatherPrecipitationMotion: precipitation ? 'active' : undefined }, closest: () => null, getRootNode: () => ({ host }) };
    const bodyClasses = new Set(hiddenHeader ? ['hide-header'] : []);
    const entranceClasses = new Set(siteLoading ? ['site-loading'] : []);
    const document = {
      hidden,
      body: { classList: { contains: name => bodyClasses.has(name) } },
      documentElement: { classList: { contains: name => entranceClasses.has(name) } },
      addEventListener: (type, callback) => documentListeners.set(type, callback),
      removeEventListener: type => documentListeners.delete(type),
    };
    const window = {
      matchMedia: query => ({ matches: reduced && query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} }),
      requestAnimationFrame: callback => { frames.set(++frameId, callback); return frameId; },
      cancelAnimationFrame: id => frames.delete(id),
      addEventListener: (type, callback) => windowListeners.set(type, callback),
      removeEventListener: type => windowListeners.delete(type),
    };
    const Observer = intersection ? class {
      constructor(callback) { intersectionCallback = callback; }
      observe(target) { observed = target; }
      disconnect() { disconnected = true; }
    } : undefined;
    const HeaderStateObserver = mutation ? class {
      constructor(callback) { headerStateCallback = callback; }
      observe(target, options) { headerStateTarget ||= target; headerStateOptions ||= options; headerStateTargets.push(target); }
      disconnect() { headerStateDisconnected = true; }
    } : undefined;
    const React = {
      useRef: value => { const ref = { current: value }; refs.push(ref); return ref; },
      useEffect: effect => { cleanup = effect(); },
    };
    const Limiter = new Function('React', 'N', 'window', 'document', 'IntersectionObserver', 'MutationObserver',
      `return (${source.slice(...declaration.init.range)});`)(
      React, () => ({ invalidate: () => { invalidations += 1; }, gl: { domElement: canvas } }), window, document, Observer, HeaderStateObserver
    );
    Limiter({ targetFps: 30, continuous, weatherMotion });
    return {
      frames, document, canvas, host, header, headerTopRow, documentListeners, windowListeners, headerStateTargets,
      get invalidations() { return invalidations; }, get last() { return refs[0].current.last; },
      get observed() { return observed; }, get disconnected() { return disconnected; },
      get headerStateTarget() { return headerStateTarget; }, get headerStateOptions() { return headerStateOptions; },
      get headerStateDisconnected() { return headerStateDisconnected; },
      headerHidden(value) { if (value) bodyClasses.add('hide-header'); else bodyClasses.delete('hide-header'); headerStateCallback?.(); },
      entranceLoading(value) { if (value) entranceClasses.add('site-loading'); else entranceClasses.delete('site-loading'); headerStateCallback?.(); },
      headerMutation: () => headerStateCallback?.(),
      intersect: (isIntersecting, intersectionRatio = isIntersecting ? 1 : 0) => intersectionCallback?.([{ isIntersecting, intersectionRatio }]),
      visibility: value => { document.hidden = value; documentListeners.get('visibilitychange')?.(); },
      pageshow: () => windowListeners.get('pageshow')?.(),
      dispose: () => cleanup(),
      fire(timestamp) {
        assert.equal(frames.size, 1, 'one active limiter frame');
        const [id, callback] = [...frames][0];
        frames.delete(id);
        callback(timestamp);
      },
    };
  };

  await t.test('an empty header repaints once on reveal without a standing RAF', () => {
    const h = create({ continuous: false, siteLoading: true });
    assert.equal(h.invalidations, 0);
    h.entranceLoading(false);
    h.headerMutation();
    h.intersect(true);
    assert.equal(h.invalidations, 1);
    h.visibility(true);
    h.visibility(false);
    assert.equal(h.invalidations, 2);
    h.intersect(false);
    h.intersect(true);
    assert.equal(h.invalidations, 3);
    h.pageshow();
    assert.equal(h.invalidations, 4);
    assert.equal(h.frames.size, 0);
    h.dispose();
    h.headerMutation();
    assert.equal(h.invalidations, 4);
  });

  await t.test('moving internal clouds follow changing refresh rates without an extra timer', () => {
    const h = create({ weatherMotion: true });
    let count = 0, time = 0;
    for (const hz of [60, 120, 48, 144, 30, 240]) {
      for (let i = 0; i < 10; i++) {
        time += 1000 / hz;
        h.fire(time);
        assert.equal(h.invalidations, ++count);
        assert.equal(h.frames.size, 1);
      }
    }
    h.dispose();
  });

  await t.test('active precipitation follows the display, reduced motion stays at most 30 Hz, and both pause in the background', () => {
    for (const hz of [24, 30, 48, 60, 75, 90, 120, 144, 165, 240]) {
      for (const reduced of [false, true]) {
        const h = create({ precipitation: true, reduced });
        const expected = reduced ? Math.min(hz, 30) : hz;
        for (let tick = 0; tick < hz; tick++) {
          const previous = h.invalidations;
          h.fire(Math.round(tick * 1000 / hz));
          if (hz % expected === 0) assert.equal(h.invalidations - previous, Number(tick % (hz / expected) === 0));
        }
        assert.equal(h.invalidations, expected, `${hz} Hz, reduced=${reduced}`);
        h.intersect(false);
        assert.equal(h.frames.size, 0);
        h.intersect(true);
        assert.equal(h.frames.size, 1);
        h.visibility(true);
        assert.equal(h.frames.size, 0);
        h.visibility(false);
        h.fire(5000);
        assert.equal(h.invalidations, expected + 1);
        h.dispose();
      }
    }
  });

  await t.test('offscreen headers stop frames, preserve their clock and resume without duplicates', () => {
    const h = create();
    assert.equal(h.observed, h.headerTopRow, 'the actual weather row owns visibility instead of a remaining header sliver');
    h.fire(16);
    assert.equal(h.invalidations, 0);
    h.fire(34);
    assert.equal(h.invalidations, 1);
    assert.equal(h.last, 34);
    const staleTick = [...h.frames.values()][0];
    h.intersect(false);
    assert.equal(h.frames.size, 0);
    h.pageshow();
    staleTick(1000);
    assert.equal(h.frames.size, 0, 'an offscreen pageshow or cancelled tick cannot restart rendering');
    assert.equal(h.last, 34, 'suspending a header must not reset its animation timestamp');
    h.intersect(true, 0);
    assert.equal(h.frames.size, 0, 'zero-area intersections remain suspended');
    h.intersect(true);
    h.intersect(true);
    h.pageshow();
    assert.equal(h.frames.size, 1);
    assert.equal(h.last, 34, 'resume schedules work without changing animation phase');
    h.fire(1000);
    assert.equal(h.invalidations, 2, 'a long pause resumes with one invalidation rather than catch-up frames');
    assert.equal(h.last, 1000);
    h.visibility(true);
    assert.equal(h.frames.size, 0);
    assert.equal(h.last, 1000);
    h.visibility(false);
    h.pageshow();
    assert.equal(h.frames.size, 1);
    h.dispose();
  });

  await t.test('a hide-header class suspends even positive header intersections and cleans up its observer', () => {
    const h = create({ hiddenHeader: true });
    assert.equal(h.frames.size, 0);
    assert.equal(h.headerStateTarget, h.document.body);
    assert.deepEqual(h.headerStateOptions, { attributes: true, attributeFilter: ['class'] });
    h.intersect(true, .1);
    h.pageshow();
    assert.equal(h.frames.size, 0, 'a partially visible header sliver cannot override explicit hiding');
    h.headerHidden(false);
    h.headerMutation();
    h.intersect(true);
    assert.equal(h.frames.size, 1);
    h.fire(40);
    assert.equal(h.invalidations, 1);
    h.headerHidden(true);
    assert.equal(h.frames.size, 0, 'the body class mutation cancels the pending frame immediately');
    assert.equal(h.last, 40);
    h.headerHidden(false);
    assert.equal(h.frames.size, 1);
    assert.equal(h.last, 40, 'restoring the header preserves its timestamp');
    h.dispose();
    assert.equal(h.headerStateDisconnected, true);
    assert.equal(h.disconnected, true);
    h.headerHidden(false);
    h.headerMutation();
    h.intersect(true);
    assert.equal(h.frames.size, 0, 'late observer delivery after cleanup cannot revive the scene');
  });

  await t.test('the shared entrance pauses the weather Canvas and restores its existing timeline', () => {
    const h = create({ siteLoading: true });
    assert.deepEqual(h.headerStateTargets, [h.document.body, h.document.documentElement, h.host]);
    h.intersect(true);
    h.pageshow();
    assert.equal(h.frames.size, 0, 'a visible weather row stays paused behind the opaque entrance');
    h.entranceLoading(false);
    h.headerMutation();
    assert.equal(h.frames.size, 1, 'the root class mutation resumes exactly one frame');
    h.fire(40);
    assert.equal(h.invalidations, 1);
    h.entranceLoading(true);
    assert.equal(h.frames.size, 0);
    assert.equal(h.last, 40);
    h.entranceLoading(false);
    assert.equal(h.frames.size, 1);
    assert.equal(h.last, 40, 'revealing the site does not reset the scene animation timestamp');
    h.fire(1000);
    assert.equal(h.invalidations, 2, 'resume renders once without catch-up work');
    h.dispose();
    h.entranceLoading(false);
    assert.equal(h.frames.size, 0);
    assert.equal(h.headerStateDisconnected, true);
  });

  await t.test('without IntersectionObserver document visibility and connection still bound rendering', () => {
    const h = create({ intersection: false, mutation: false, hasTopRow: false });
    h.fire(40);
    assert.equal(h.invalidations, 1);
    h.visibility(true);
    h.pageshow();
    assert.equal(h.frames.size, 0);
    h.visibility(false);
    h.visibility(false);
    h.pageshow();
    assert.equal(h.frames.size, 1);
    h.canvas.isConnected = false;
    h.fire(80);
    assert.equal(h.invalidations, 1);
    assert.equal(h.frames.size, 0, 'detached scenes cannot keep a background loop');
    h.canvas.isConnected = true;
    h.pageshow();
    assert.equal(h.frames.size, 1);
    h.dispose();
  });

  await t.test('initially hidden and disposed scenes cannot be revived by late callbacks', () => {
    const h = create({ hidden: true });
    assert.equal(h.frames.size, 0);
    h.visibility(false);
    const staleTick = [...h.frames.values()][0];
    const visibility = h.documentListeners.get('visibilitychange');
    const pageshow = h.windowListeners.get('pageshow');
    h.dispose();
    assert.equal(h.disconnected, true);
    assert.equal(h.headerStateDisconnected, true);
    assert.equal(h.documentListeners.size, 0);
    assert.equal(h.windowListeners.size, 0);
    assert.equal(h.frames.size, 0);
    visibility();
    pageshow();
    h.intersect(true);
    staleTick(1000);
    assert.equal(h.frames.size, 0);
    assert.equal(h.invalidations, 0);
    assert.equal(h.last, 0);
  });
});

test('header panels retain their established cloud composition on mobile and desktop', async () => {
  const source = await readFile(new URL('scene.mjs', sourceDirectory), 'utf8');
  const start = source.indexOf('  WeatherIcon = ') + '  WeatherIcon = '.length;
  const end = source.indexOf('\nj(k);', start);
  assert.ok(end > start);
  const jsx = (type, props) => ({ type, props });
  const Icon = new Function('jsxRuntime', 'weatherConditionType', 'isPartlyCloudy', 'WeatherClouds', 'WeatherRain', 'WeatherSnow', 'WeatherLightning', 'LegacySunPlaceholder', 'LegacyMoonPlaceholder', 'y', 'CloudMotionContext', 'cloudMotion', `return ${source.slice(start, end)}`)(
    { jsx, jsxs: jsx, Fragment: 'Fragment' }, text => text === 'Snow' ? 'snowy' : 'rainy', () => false, 'Clouds', 'Rain', 'Snow', 'Lightning', 'Sun', 'Moon', 'Text', { Provider: 'WindProvider' }, cloudMotion
  );
  const previous = globalThis.window;
  try {
    for (const [width, variant, compact, baseRainCount] of [[430, 'header-panel', false, 800], [899, 'header-panel', false, 800], [900, 'header-panel', false, 800], [1440, 'header-panel', false, 800], [430, 'default', false, 800], [1440, 'header', true, 220]]) {
      globalThis.window = { innerWidth: width };
      for (const [code, density] of [[undefined, .83], [1189, .83], [1153, .38], [1183, .62], [1195, 1.15]]) {
        const props = { weatherData: { current: { condition: { text: 'Rain', code } }, location: { localtime: '2026-11-04T09:00' } }, variant, showConditionLabel: false };
        const tree = Icon(props);
        assert.equal(tree.type, 'WindProvider');
        const children = tree.props.children.props.children[0].props.children;
        assert.equal(children[0].props.compact, compact, `${width}/${variant} clouds`);
        assert.equal(children[1].props.count, Math.round(baseRainCount * density), `${width}/${variant}/${code} rain`);
        assert.ok(children[1].props.count > 0 && children[1].props.count <= Math.round(baseRainCount * 1.15), 'condition density stays within the precipitation instance budget');
        const external = Icon({ ...props, externalClouds: true }).props.children.props.children[0].props.children;
        assert.deepEqual(external, [null, children[1]], 'the DOM sky replaces only the clouds');
      }
      const snow = Icon({ weatherData: { current: { condition: { text: 'Snow', code: 1210 } } }, variant, externalClouds: true, showConditionLabel: false });
      assert.equal(snow.props.children.props.children[0].props.children[1].type, 'Snow');
    }
    const nativeFallback = Icon({
      weatherData: { current: { condition: { text: 'Rain', code: 1189 } } },
      variant: 'header-panel', externalRain: true, showConditionLabel: false,
    });
    assert.equal(nativeFallback.props.children.props.children[0].props.children[1], false,
      'external rain replaces the scene fallback');
  } finally { globalThis.window = previous; }
});

test('cloud compositions retain their layers within the shared renderer instance budget', async () => {
  const source = await readFile(new URL('scene.mjs', sourceDirectory), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', range: true });
  const declarations = ast.body.filter(node => node.type === 'VariableDeclaration').flatMap(node => node.declarations);
  const component = name => {
    const declaration = declarations.find(node => node.id.name === name);
    assert.ok(declaration, name);
    return new Function('jsxRuntime', 'h', 'd', 'cumulusTexture', 'deckTexture', 'WeatherCloudLayer', 'React', 'P', 'WeatherRain', 'cloudMotion', 'CloudMotionContext', `return (${source.slice(...declaration.init.range)});`)(
      { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }, 'CloudRenderer', 'Lambert', 'cloud-cumulus-hd.webp', 'cloud-deck-hd.webp', 'CloudLayer', { useRef: () => ({ current: null }), useContext: () => ({}) }, () => {}, 'Rain', cloudMotion, {}
    );
  };
  const Clouds = component('WeatherClouds'), Lightning = component('WeatherLightning');
  const layers = tree => !tree || typeof tree !== 'object' ? [] : tree.type === 'CloudLayer' ? [tree] : [tree.props?.children].flat().flatMap(child => layers(child));
  const previous = globalThis.window;
  try {
    for (const width of [375, 1440]) {
      globalThis.window = { innerWidth: width };
      const full = layers(Clouds({}));
      assert.equal(full.length, 6);
      assert.equal(full.reduce((total, layer) => total + layer.props.segments, 0), 132);
      assert.deepEqual(full.map(layer => layer.props.position), [[-5, 4, -2], [6, 3.5, -1], [0, 5.5, -3], [-8, 3, -4], [8, 6, -2], [-2, 2.5, -5]]);
      const storm = layers(Lightning({}));
      assert.equal(storm.length, 9);
      assert.equal(storm.reduce((total, layer) => total + layer.props.segments, 0), 180);
      for (const compact of [false, true]) {
        const externalStorm = Lightning({ compact, externalClouds: true });
        assert.equal(layers(externalStorm).length, 0);
        assert.equal(externalStorm.props.children[1].type, 'Rain');
        assert.equal(externalStorm.props.children[2].type, 'pointLight');
      }
    }
  } finally { globalThis.window = previous; }
});

async function locationSearchHarness(filename) {
  const source = await readFile(new URL(filename, sourceDirectory), 'utf8');
  const marker = '  LocationSearch = ', start = source.indexOf(marker) + marker.length;
  const end = source.indexOf(',\n  installModulePreloadPolyfill = ', start);
  const states = [], refs = [], effects = [], timers = new Map(), changes = [], errors = [];
  let stateIndex, refIndex, effectIndex, timerId = 0, success, failure;
  const results = new Map();
  const React = {
    useState(initial) { const index = stateIndex++; if (!(index in states)) states[index] = initial; return [states[index], value => { states[index] = value; }]; },
    useRef(initial) { const index = refIndex++; return refs[index] ||= { current: initial }; },
    useEffect(callback) { effects[effectIndex++] = callback; },
  };
  const jsx = (type, props) => ({ type, props });
  const Search = new Function('React', 'jsxRuntime', 'weatherService', 'window', 'navigator', 'console', 'resolveWeatherSearchSelection', `return (${source.slice(start, end)});`)(
    React, { jsx, jsxs: jsx }, { searchLocations: async query => results.get(query) || [] },
    { isSecureContext: true, setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id; }, clearTimeout: id => timers.delete(id) },
    { geolocation: { getCurrentPosition(yes, no) { success = yes; failure = no; } } }, { error() {} }, resolveWeatherSearchSelection
  );
  let tree;
  function render() { stateIndex = refIndex = effectIndex = 0; tree = Search({ onLocationChange: value => changes.push(value), onLocationError: value => errors.push(value), isLoading: false }); return tree; }
  const find = predicate => {
    const visit = node => { if (!node || typeof node !== 'object') return; if (predicate(node)) return node; for (const child of [node.props?.children].flat(Infinity)) { const found = visit(child); if (found) return found; } };
    const found = visit(tree); assert.ok(found, 'expected location control'); return found;
  };
  render(); effects[0]();
  return { changes, errors, results, render, find,
    async input(value) { find(node => node.type === 'input').props.onChange({ target: { value } }); render(); effects[1](); },
    async flush() { const pending = [...timers.values()]; timers.clear(); await Promise.all(pending.map(callback => callback())); render(); },
    gps: () => find(node => node.type === 'button' && node.props.className?.includes('__current')).props.onClick(),
    resolveGps: coords => success({ coords }), rejectGps: error => failure(error),
  };
}

for (const filename of ['header-preview.mjs', 'header-dropdown.mjs', 'widget.mjs']) {
  test(`${filename}: a new query cannot submit an old suggestion and its own results keep exact coordinates/timezone`, async () => {
    const h = await locationSearchHarness(filename);
    const berlin = { name: 'Berlin', label: 'Berlin, Germany', query: 'Berlin, Germany', latitude: 52.52, longitude: 13.405, timezone: 'Europe/Berlin' };
    const sydney = { name: 'Sydney', label: 'Sydney, Australia', query: 'Sydney, Australia', latitude: -33.8688, longitude: 151.2093, timezone: 'Australia/Sydney' };
    h.results.set('Berlin', [berlin]); await h.input('Berlin'); await h.flush();
    h.results.set('Sydney', [sydney]); await h.input('Sydney');
    await h.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.deepEqual(h.changes, [], 'unresolved text cannot submit the previous city or silently fall back to another place');
    await h.input('Sydney'); await h.flush();
    await h.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.equal(h.changes[0], sydney, 'matching fetched results preserve their full selected metadata');
  });

  test(`${filename}: manual selection invalidates late GPS results and permission errors`, async () => {
    for (const denied of [false, true]) {
      const h = await locationSearchHarness(filename), city = { name: 'Tokyo', label: 'Tokyo, Japan', query: 'Tokyo, Japan', latitude: 35.6762, longitude: 139.6503, timezone: 'Asia/Tokyo' };
      h.results.set('Tokyo', [city]); await h.input('Tokyo'); await h.flush();
      const gps = h.gps(); h.render();
      await h.find(node => node.type === 'button' && node.props.className === 'weather-location-selector__suggestion').props.onClick();
      if (denied) h.rejectGps({ code: 1 }); else h.resolveGps({ latitude: 51.16, longitude: 6.87 });
      await gps;
      assert.deepEqual(h.changes, [city]); assert.deepEqual(h.errors, []);
    }
  });

  test(`${filename}: provider wall-clock hours do not depend on the browser timezone or its DST gaps`, async () => {
    const source = await readFile(new URL(filename, sourceDirectory), 'utf8');
    const marker = '  formatLocalTime = ', start = source.indexOf(marker) + marker.length, end = source.indexOf(',\n  formatForecastDate = ', start);
    const format = new Function('localeTags', `return (${source.slice(start, end)});`)({ en: 'en', de: 'de', ru: 'ru', uk: 'uk' });
    const oldZone = process.env.TZ;
    try {
      for (const zone of ['Europe/Berlin', 'America/Los_Angeles', 'Australia/Sydney', 'Pacific/Kiritimati']) {
        process.env.TZ = zone;
        for (const locale of ['en', 'de', 'ru', 'uk']) {
          assert.equal(format('2026-03-29T02:30:00', locale), '02:30', `${zone}/${locale} DST gap`);
          assert.equal(format('2026-11-07 00:05', locale), '00:05');
        }
      }
      for (const value of [null, '', 'bad', '2026-11-07 24:00', '2026-11-07 23:60']) assert.equal(format(value, 'en'), '');
    } finally { if (oldZone === undefined) delete process.env.TZ; else process.env.TZ = oldZone; }
  });
}

async function globalWeatherBindings() {
  const source = await readFile(new URL('weather-service.mjs', sourceDirectory), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', range: true });
  const declarations = ast.body.filter(node => node.type === 'VariableDeclaration').flatMap(node => node.declarations);
  const code = name => { const node = declarations.find(node => node.id.name === name); assert.ok(node, name); return source.slice(...node.init.range); };
  const fail = () => Object.assign(Error('Location not found'), { code: 'LOCATION_NOT_FOUND' });
  const coordinateNumber = new Function(`return (${code('coordinateNumber')});`)();
  const Fn = new Function('coordinateNumber', 'xn', 'X', `return (${code('Fn')});`)(coordinateNumber, new Function(`return (${code('xn')});`)(), fail);
  const firstText = new Function(`return (${code('Q')});`)();
  const Pn = new Function('coordinateNumber', 'Fn', 'Nn', 'jn', 'X', 'Q', `return (${code('Pn')});`)(coordinateNumber, Fn, value => value.trim(), () => '', fail, firstText);
  const method = name => {
    const property = declarations.find(node => node.id.name === 'weatherService').init.properties.find(node => node.key.name === name);
    assert.ok(property, name); return source.slice(...property.value.range);
  };
  const addressFilterBindings = source.match(/const FORECAST_SEARCH_ADDRESS_TYPES = [^]*?function isForecastSearchAddress\([^]*?\n\}/)[0];
  const isForecastSearchAddress = new Function(`${addressFilterBindings} return isForecastSearchAddress;`)();
  return { source, code, method, Pn, Fn, isForecastSearchAddress };
}

test('global coordinate inputs reject missing and out-of-range values before network while retaining zero, poles and the antimeridian', async () => {
  const { Pn, Fn } = await globalWeatherBindings();
  for (const bad of [null, '', ' ', false, true, [], {}, NaN, Infinity]) {
    assert.throws(() => Pn({ latitude: bad, longitude: 0 }), /Location/);
    assert.throws(() => Pn({ latitude: 0, longitude: bad }), /Location/);
  }
  for (const [latitude, longitude] of [[0, 0], [90, 180], [-90, -180], [0, -180], [0, 180]]) {
    assert.deepEqual(Fn(`${latitude},${longitude}`), { latitude, longitude });
    const state = Pn({ latitude: String(latitude), longitude, timezone: 'UTC' });
    assert.equal(state.query, `${latitude},${longitude}`); assert.equal(state.explicitMeta.latitude, latitude); assert.equal(state.explicitMeta.longitude, longitude);
  }
  assert.deepEqual(Fn('+90,+180'), { latitude: 90, longitude: 180 });
  for (const input of ['91,0', '0,181', '-91,-181', '90.001,180', '-90,-180.001']) assert.throws(() => Pn(input), /Location/);
  assert.equal(Pn('Sydney').query, 'Sydney');
});

test('the weather request uses only the selected IANA hint and preserves the server coordinate timezone', async () => {
  const { code, method, Pn } = await globalWeatherBindings(), requests = [];
  const axios = { get: async (url, options) => { requests.push({ url, options }); return { data: { current: true } }; } };
  const qn = new Function('axios', 'dn', `return (${code('qn')});`)(axios, '/api');
  await qn('35.6762,139.6503', { timezone: 'Asia/Tokyo', forceRefresh: true });
  assert.equal(requests[0].options.params.timezone, 'Asia/Tokyo');
  await qn('0,0'); assert.equal('timezone' in requests[1].options.params, false);
  const Jn = new Function('axios', 'fn', 'pn', 'Intl', `return (${code('Jn')});`)(axios, 'https://weather.example', 'public-key', { DateTimeFormat() { throw Error('browser timezone must not be read'); } });
  await Jn('35.6762,139.6503'); assert.equal('tz' in requests[2].options.params, false);
  const merge = new Function(`return (${code('Un')});`)();
  const weather = { location: { lat: 1, lon: 1, tz_id: 'Australia/Sydney' }, weatherMeta: { timezone: 'Australia/Sydney' } };
  const actual = merge(weather, { latitude: 0, longitude: 0, timezone: 'Asia/Tokyo' });
  assert.equal(actual.location.lat, 0); assert.equal(actual.location.lon, 0);
  assert.equal(actual.location.tz_id, 'Australia/Sydney'); assert.equal(actual.weatherMeta.timezone, 'Australia/Sydney');
  const calls = [];
  const request = new Function('Pn', 'Z', 'localStorage', 'Date', 'un', 'qn', 'Wn', 'pn', 'Jn', 'Yn', 'kn', 'On', 'X', 'hasCompleteForecast', 'isCurrentWeatherFresh', 'WEATHER_REFRESH_INTERVAL_MS', 'currentSatelliteFrames', `const openMeteoHoursReady = ${code('openMeteoHoursReady')}; return (${method('getCurrentWeather')});`)(
    Pn, value => value, undefined, Date, true,
    async (query, options) => { calls.push({ query, options }); return payload('Selected place'); }, async value => value,
    false, null, null, () => false, () => false, () => Error('location'), hasCompleteForecast, isCurrentWeatherFresh, WEATHER_REFRESH_INTERVAL_MS, currentSatelliteFrames
  );
  await request({ latitude: 35.6762, longitude: 139.6503, timezone: 'Asia/Tokyo' }, { locale: 'en', forceRefresh: true, timezone: 'Europe/Berlin' });
  assert.equal(calls[0].options.timezone, 'Asia/Tokyo');
  await request({ latitude: 0, longitude: 0 }, { locale: 'en', forceRefresh: true, timezone: 'Europe/Berlin' });
  assert.equal(calls[1].options.timezone, '', 'coordinates without a selected IANA hint request server auto-timezone');
  await assert.rejects(request('91,181'), /Location/);
  assert.equal(calls.length, 2, 'invalid coordinate literals cannot reach the network');
});

test('all geocoder rows reject absent or invalid coordinates and retain real zero/pole/antimeridian results', async () => {
  const { code, isForecastSearchAddress } = await globalWeatherBindings();
  const coordinateNumber = new Function(`return (${code('coordinateNumber')});`)();
  const label = new Function(`return (${code('An')});`)(), query = new Function(`return (${code('jn')});`)();
  const firstText = new Function(`return (${code('Q')});`)();
  const openMeteo = new Function('coordinateNumber', 'An', 'jn', `return (${code('_mapOpenMeteoSearchRow')});`)(coordinateNumber, label, query);
  const photon = new Function('coordinateNumber', 'isForecastSearchAddress', `return (${code('_mapPhotonSearchRow')});`)(coordinateNumber, isForecastSearchAddress);
  const nominatim = new Function('coordinateNumber', 'Q', 'isForecastSearchAddress', `return (${code('_mapNominatimSearchRow')});`)(coordinateNumber, firstText, isForecastSearchAddress);
  const maps = [
    (latitude, longitude) => openMeteo({ latitude, longitude, name: 'Place' }, 'Place'),
    (latitude, longitude) => photon({ geometry: { coordinates: [longitude, latitude] }, properties: { name: 'Place' } }),
    (latitude, longitude) => nominatim({ lat: latitude, lon: longitude, address: { city: 'Place' } }),
  ];
  for (const map of maps) {
    for (const bad of [undefined, null, '', ' ', false, true, [], {}, NaN, Infinity]) {
      assert.equal(map(bad, 0), null); assert.equal(map(0, bad), null);
    }
    for (const [latitude, longitude] of [[91, 0], [-91, 0], [0, 181], [0, -181]]) assert.equal(map(latitude, longitude), null);
    for (const [latitude, longitude] of [[0, 0], [90, 180], [-90, -180]]) {
      const row = map(String(latitude), String(longitude));
      assert.equal(row.latitude, latitude); assert.equal(row.longitude, longitude);
    }
  }
  const fetch = new Function('_searchLanguages', 'axios', 'mn', '_mapOpenMeteoSearchRow', `return (${code('_fetchOpenMeteoSearch')});`)(
    () => ['en'], { get: async () => ({ data: { results: [{ name: 'Invalid', latitude: null, longitude: null }, { name: 'Zero', latitude: 0, longitude: 0, timezone: 'Etc/GMT' }] } }) }, 'https://geocoder.example', openMeteo
  );
  const rows = await fetch('Place', 'en');
  assert.equal(rows.length, 1); assert.equal(rows[0].name, 'Zero'); assert.equal(rows[0].latitude, 0); assert.equal(rows[0].longitude, 0);
});

test('the header and its frame loop use the reported snowfall even with a localized label', async () => {
  const source = await readFile(new URL('scene.mjs', sourceDirectory), 'utf8');
  const start = source.indexOf('function sceneHasHail(');
  const end = source.indexOf('function useScenePrecipitation(', start);
  assert.ok(start >= 0 && end > start);
  const classify = new Function('classifyCondition', 'snowPrecipitationProfile',
    source.slice(start, end) + '\nreturn weatherConditionType;')(
    text => text === 'Thunderstorm' ? 'stormy' : 'cloudy', snowPrecipitationProfile);
  const effect = (code, text, precipitationForm) => {
    const weather = { current: { condition: { code, text }, precipitationForm } };
    return classify(text, weather, cloudMotion.resolveCloudAppearance(weather));
  };
  for (const text of ['Сильный снег', 'Сильний сніг', 'Starker Schneefall', 'Heavy snow']) {
    assert.equal(effect(1225, text), 'snowy');
  }
  assert.equal(effect(1213, 'Снег'), 'snowy');
  assert.equal(effect(73, 'Снег'), 'snowy');
  assert.equal(effect(1009, 'Пасмурно', 'wet-snow'), 'snowy');
  assert.equal(effect(1009, 'Пасмурно'), 'cloudy');
  assert.equal(effect(1183, 'Дождь'), 'rainy');
  assert.equal(effect(1276, 'Thunderstorm', 'hail'), 'stormy');
});

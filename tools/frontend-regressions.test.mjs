import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { parse } from 'espree';
import postcss from 'postcss';
import { applyHeaderWeatherOrbAtmosphere, applyHeaderWeatherStars, calculateSolarDay, resolveHeaderWeatherStarLayers, solarPhase, solarPosition, solarPresentation } from '../assets/js/weather-solar-time.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('currency motion reads a deduplicated icon batch before writing styles', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  const body = ast.body.find(node => node.expression?.callee?.id?.name === 'siteShellBootstrap')?.expression.callee.body.body;
  const names = [
    'EURO_ICON_SELECTOR', 'independentEuroMotionObserver', 'randomizeEuroIconMotion',
    'randomizeIndependentEuroIcons', 'initIndependentEuroMotion',
  ];
  const declarations = names.map(name => {
    const node = body?.find(item => item.type === 'VariableDeclaration' && item.declarations.some(value => value.id.name === name));
    assert.ok(node, `Missing currency motion declaration ${name}`);
    return source.slice(node.start, node.end);
  }).join('\n');
  const operations = [];
  const assertReadBatchBeforeWrites = (ids, message) => {
    const firstWrite = operations.findIndex(operation => operation.startsWith('write:'));
    assert.deepEqual(operations.slice(0, firstWrite), ids.map(id => `read:${id}`), message);
    assert.ok(operations.slice(firstWrite).every(operation => operation.startsWith('write:')), message);
    ids.forEach(id => assert.ok(operations.includes(`write:${id}`), `Missing initialized styles for ${id}`));
  };
  class Icon {
    constructor(id, duration, ready = false) {
      this.id = id;
      this.duration = duration;
      this.nodeType = 1;
      this.dataset = ready ? { nikaEuroMotion: 'ready' } : {};
      this.properties = new Map();
      this.style = {
        removeProperty: key => { operations.push(`write:${id}`); this.properties.delete(key); },
        setProperty: (key, value) => { operations.push(`write:${id}`); this.properties.set(key, value); },
      };
    }
    matches() { return true; }
    querySelectorAll() { return []; }
  }
  const first = new Icon('first', '3.5s');
  const second = new Icon('second', 'invalid');
  const ready = new Icon('ready', '8s', true);
  const makeRoot = icons => ({ nodeType: 1, matches: () => false, querySelectorAll: () => icons });
  const document = makeRoot([first, second, ready]);
  document.body = document;
  let observerCallback;
  const observations = [];
  const context = {
    document, HTMLElement: Icon, randomBetween: (min, max) => (min + max) / 2,
    getComputedStyle: icon => {
      operations.push(`read:${icon.id}`);
      return { animationDuration: icon.duration };
    },
    MutationObserver: class {
      constructor(callback) { observerCallback = callback; }
      observe(target, options) { observations.push({ target, options }); }
    },
  };
  runInNewContext(`${declarations}\nglobalThis.currencyMotion = { randomizeIndependentEuroIcons, initIndependentEuroMotion };`, context);
  const api = context.currencyMotion;
  api.randomizeIndependentEuroIcons(document, first, makeRoot([second, first]));
  assertReadBatchBeforeWrites(['first', 'second'], 'overlapping roots are deduplicated and every layout/style read precedes every write');
  assert.equal(first.properties.get('--euro-spin-delay'), '-1.75s');
  assert.equal(second.properties.get('--euro-spin-delay'), '-2.45s', 'invalid durations retain the fallback');
  assert.equal(first.dataset.nikaEuroMotion, 'ready');
  assert.equal(second.dataset.nikaEuroMotion, 'ready');
  assert.equal(ready.properties.size, 0, 'already initialized icons are neither measured nor changed');

  operations.length = 0;
  api.initIndependentEuroMotion();
  api.initIndependentEuroMotion();
  assert.deepEqual(operations, [], 'repeated initialization leaves ready icons untouched');
  assert.equal(observations.length, 1);
  assert.equal(observations[0].target, document.body);
  assert.equal(observations[0].options.childList, true);
  assert.equal(observations[0].options.subtree, true);

  const third = new Icon('third', '4s');
  const fourth = new Icon('fourth', '6s');
  observerCallback([
    { addedNodes: [makeRoot([third]), { nodeType: 3 }] },
    { addedNodes: [makeRoot([fourth, third]), third, ready] },
  ]);
  assertReadBatchBeforeWrites(['third', 'fourth'], 'one observer delivery batches all added subtrees before mutating their icons');
});

async function solarShellDeclarations(names) {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  const body = ast.body.find(node => node.expression?.callee?.id?.name === 'siteShellBootstrap')?.expression.callee.body.body;
  return names.map(name => {
    const node = body?.find(item => item.type === 'FunctionDeclaration' && item.id.name === name);
    assert.ok(node, `Missing solar integration function ${name}`);
    return source.slice(node.start, node.end);
  }).join('\n');
}

test('weather loading masks pending celestial canvases and uses the shared full-surface scene', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const shell = parse(source, { ecmaVersion: 'latest', sourceType: 'script' }).body
    .find(node => node.expression?.callee?.id?.name === 'siteShellBootstrap').expression.callee.body.body;
  const template = shell.filter(node => node.type === 'VariableDeclaration').flatMap(node => node.declarations)
    .find(node => node.id.name === 'HEADER_WEATHER_TRANSPARENT_STYLES').init;
  const styles = postcss.parse(template.quasis.map(quasi => quasi.value.cooked).join('0'));
  const masks = [];
  styles.walkRules(rule => {
    if (rule.selector.includes("[data-moon-scene='loading']") && rule.selector.trim().endsWith('.weather-orb-overlay__canvas')) masks.push(rule);
  });
  assert.equal(masks.length, 1, 'the shared loader retains one mask for unprepared celestial surfaces');
  const mask = masks[0];
  for (const variant of ['preview', 'dropdown']) {
    assert.ok(mask.selector.includes(`.weather-orb-overlay--${variant}`), variant + ' pending Canvas stays masked');
  }
  assert.ok(mask.selector.includes('.is-visible:not([hidden])'), 'inactive orbs cannot hold a surface pending');
  for (const kind of ['moon', 'sun']) {
    assert.ok(mask.selector.includes(`.is-${kind}:is([data-${kind}-scene='loading'], [data-${kind}-scene='paused'])`));
  }
  assert.doesNotMatch(mask.selector, /data-(?:moon|sun)-scene=['"](?:ready|failed|lost|recovery)['"]/);
  const visibility = mask.nodes.find(node => node.prop === 'visibility');
  assert.equal(visibility.value, 'hidden'); assert.equal(visibility.important, true);
  assert.equal(mask.nodes.some(node => node.prop === 'display'), false, 'Canvas remains measurable for its real first paint');
  assert.doesNotMatch(template.quasis.map(quasi => quasi.value.cooked).join('0'), /weatherHeaderStarfall|--weather-starfall-content/);
  const prepare = shell.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'prepareHeaderWeatherLoadingState');
  assert.match(source.slice(prepare.start, prepare.end), /startHeaderWeatherMeteorScenes\(host\)/);
  const load = shell.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'loadHeaderWeatherMeteorModules');
  const entry = source.slice(load.start, load.end);
  assert.match(entry, /weather-meteor-scene\.js/);
  assert.match(entry, /weather-loading-scene\.js/);
  assert.match(entry, /searchParams\.set\('v', version\)/);
});

for (const [variant, formatter, lineClass] of [
  ['preview', 'applyHeaderWeatherConditionTypography', 'weather-header-card__condition-line'],
  ['dropdown', 'applyHeaderWeatherDropdownConditionTypography', 'weather-header-dropdown__condition-line'],
]) {
test(`unchanged ${variant} condition lines do not retrigger the readings observer`, async () => {
  const declarations = await solarShellDeclarations([
    'buildHeaderWeatherConditionLineTexts', formatter,
  ]);
  class Element {
    constructor() {
      this.nodeType = 1;
      this.className = '';
      this.childNodes = [];
      this.replacements = 0;
      this.properties = new Map();
      this.classList = { contains: name => this.className.split(/\s+/).includes(name) };
      this.style = {
        setProperty: (key, value) => this.properties.set(key, value),
        removeProperty: key => this.properties.delete(key),
      };
    }
    get children() { return this.childNodes.filter(node => node.nodeType === 1); }
    get textContent() { return this.childNodes.length ? this.childNodes.map(node => node.textContent).join('') : this.text || ''; }
    set textContent(value) { this.text = value; this.childNodes = []; }
    replaceChildren(...nodes) {
      this.replacements += 1;
      this.text = '';
      this.childNodes = nodes;
      this.onMutation?.();
    }
  }
  const document = { documentElement: { lang: 'ru' }, createElement: () => new Element() };
  const apply = new Function('document', 'HTMLElement', 'getHeaderWeatherConditionPlainText',
    `${declarations}; return ${formatter};`)(
    document, Element, node => node.textContent
  );
  const condition = new Element();
  condition.textContent = 'лёгкий дождь';
  apply(condition, 'лёгкий дождь');
  assert.equal(condition.replacements, 1, 'initial unformatted content is normalized');
  assert.deepEqual(condition.children.map(node => node.textContent), ['ЛЁГКИЙ', 'ДОЖДЬ']);
  assert.ok(condition.children.every(node => node.classList.contains(lineClass)));
  const initialNodes = [...condition.childNodes];

  condition.properties.set('display', 'block');
  apply(condition, '  ЛЁГКИЙ   ДОЖДЬ  ');
  assert.equal(condition.replacements, 1, 'identical normalized lines preserve DOM and emit no childList mutations');
  assert.deepEqual(condition.childNodes, initialNodes);
  assert.equal(condition.properties.get('display'), 'flex', 'typography styles still refresh on a reused DOM');

  const pendingSynchronizations = [];
  condition.onMutation = () => pendingSynchronizations.push(() => apply(condition, 'сильный снег'));
  apply(condition, 'сильный снег');
  assert.equal(condition.replacements, 2, 'a real weather change updates the condition');
  assert.deepEqual(condition.children.map(node => node.textContent), ['СИЛЬНЫЙ', 'СНЕГ']);
  assert.equal(pendingSynchronizations.length, 1, 'the changed condition produces one observed DOM update');
  pendingSynchronizations.shift()();
  assert.equal(pendingSynchronizations.length, 0, 'the observer follow-up does not schedule itself again');
  assert.equal(condition.replacements, 2);
  condition.onMutation = null;

  condition.children[0].className = 'foreign-condition-line';
  apply(condition, 'сильный снег');
  assert.equal(condition.replacements, 3, 'foreign markup with the same text is rebuilt');
  condition.childNodes.push({ nodeType: 3, textContent: ' ' });
  apply(condition, 'сильный снег');
  assert.equal(condition.replacements, 4, 'stray text nodes cannot pass the existing-lines guard');
  assert.equal(condition.childNodes.length, 2);
});
}

async function sunSceneVmDeclarations() {
  let source = await readFile(path.join(root, 'assets/js/header-weather-sun-scene.js'), 'utf8');
  const excluded = parse(source, { ecmaVersion: 'latest', sourceType: 'module' }).body.filter(node =>
    node.type === 'ImportDeclaration' || (node.type === 'VariableDeclaration' && node.declarations.some(item =>
      item.init?.type === 'AwaitExpression' || item.id.name === 'SUN_RECOVERY_MODULE_URL')));
  for (const node of excluded.sort((left, right) => right.start - left.start)) source = source.slice(0, node.start) + source.slice(node.end);
  return source.replace(/^export /gm, '');
}

test('solar clock imports share the deployed version, coalesce, and retry a failed module URL', async () => {
  const declaration = (await solarShellDeclarations(['loadHeaderWeatherSolarClockModule']))
    .replaceAll('import(/* webpackIgnore: true */ ', 'importModule(');
  const create = new Function('resolveHeaderWeatherSunSceneModuleUrl', 'window', 'importModule', `
    let headerWeatherSolarClockModulePromise = null, headerWeatherSolarClockModuleRetry = 0;
    ${declaration}; return loadHeaderWeatherSolarClockModule;
  `);
  const urls = [], module = { solarPhase };
  const load = create(() => 'https://hundesalon-nika.com/assets/js/header-weather-sun-scene.js?v=release%26one',
    { location: { href: 'https://hundesalon-nika.com/ru/' } }, url => {
      urls.push(new URL(url));
      return urls.length <= 2 ? Promise.reject(new Error('temporary network failure')) : Promise.resolve({ skyClock: module });
    });
  await assert.rejects(load(), /temporary network failure/);
  const second = load(), coalesced = load();
  assert.equal(second, coalesced);
  assert.equal(await second, module);
  assert.equal(urls.length, 3);
  assert.equal(urls[0].pathname, '/assets/js/header-weather-sky-motion.js');
  assert.equal(urls[1].pathname, '/assets/js/weather-solar-time.js');
  assert.equal(urls[2].pathname, '/assets/js/header-weather-sky-motion.js');
  assert.ok(urls.every(url => url.searchParams.get('v') === 'release&one'));
  assert.equal(urls[2].searchParams.get('weather-retry'), '1');
});

test('the satellite module retries a temporary failure once per minute and shares the retry', async () => {
  const declaration = (await solarShellDeclarations(['getHeaderWeatherSatelliteModule']))
    .replaceAll('import(/* webpackIgnore: true */ ', 'importModule(');
  const create = new Function('resolveHeaderWeatherSunSceneModuleUrl', 'Date', 'importModule',
    'let headerWeatherSatelliteCloudModulePromise = null, headerWeatherSatelliteRetryAt = 0; ' +
      declaration + '; return getHeaderWeatherSatelliteModule;');
  let time = 1000;
  const urls = [];
  const result = {};
  const load = create(() => 'https://weather.test/header-weather-sun-scene.js?v=release', { now: () => time }, async url => {
    urls.push(new URL(url));
    if (urls.length === 1) throw new Error('Temporary outage');
    return result;
  });
  assert.equal(await load(), null);
  time += 59_999;
  assert.equal(await load(), null);
  assert.equal(urls.length, 1);
  time += 1;
  const pending = load();
  assert.equal(load(), pending);
  assert.equal(await pending, result);
  assert.equal(urls.length, 2);
  assert.equal(urls[1].searchParams.get('v'), 'release');
  assert.ok(urls[1].searchParams.has('weather-retry'));
});

test('current satellite clouds use the projected lunar direction and clear for forecast scenes', async () => {
  const declaration = (await solarShellDeclarations(['getHeaderWeatherSatelliteModule', 'syncHeaderWeatherSatelliteClouds']))
    .replaceAll('import(/* webpackIgnore: true */ ', 'importModule(');
  const create = new Function('resolveHeaderWeatherSunSceneModuleUrl', 'document', 'syncHeaderWeatherAttribution', 'importModule',
    'let headerWeatherSatelliteCloudModulePromise = null, headerWeatherSatelliteRetryAt = 0; ' +
      declaration + '; return syncHeaderWeatherSatelliteClouds;');
  const frames = [], imports = [];
  const sync = create(() => 'https://preview.hundesalon-nika.com/assets/js/header-weather-sun-scene.js?v=preview',
    { hidden: false }, () => {}, async url => {
      imports.push(new URL(url));
      return { syncHeaderWeatherSatelliteClouds: async (...args) => { frames.push(args); } };
    });
  const overlay = { isConnected: true };
  const location = { latitude: 51.32, longitude: 12.42, appearanceTimeMs: null };
  const moon = { active: true, sky: { azimuthDeg: 193, elevationDeg: 40 } };
  sync({}, overlay, location, moon, true, false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(imports[0]?.pathname, '/assets/js/header-weather-satellite-clouds.js');
  assert.equal(imports[0].searchParams.get('v'), 'preview');
  assert.deepEqual(frames[0], [overlay, location, moon.sky, true, { daylight: false }]);
  const forecast = { ...location, appearanceTimeMs: Date.parse('2026-11-22T20:00:00Z') };
  sync({}, overlay, forecast, moon, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(frames[1], [overlay, forecast, moon.sky, false, { daylight: true }]);
  assert.equal(imports.length, 1);
});

test('the header retains sunset light and the end-of-day surface timeline until civil twilight ends', async () => {
  const declarations = await solarShellDeclarations([
    'resolveHeaderWeatherOrbPresentation', 'resolveHeaderWeatherStarOpacity',
  ]);
  let now = Date.parse('2026-11-05T17:07:00+01:00');
  const api = new Function('parseHeaderWeatherCoordinates', 'getHeaderWeatherNowMs', 'resolveHeaderWeatherOrbFixedLayout',
    'clampHeaderWeatherValue', 'HEADER_WEATHER_MOON_VIDEO_DURATION_SEC', 'HEADER_WEATHER_SUN_VIDEO_DURATION_SEC', `
    ${declarations}; return { presentation: resolveHeaderWeatherOrbPresentation, stars: resolveHeaderWeatherStarOpacity };
  `)(value => value ? { latitude: 51.23, longitude: 6.78 } : null, () => now,
    (kind, variant) => ({ kind, variant }), (value, low, high) => Math.max(low, Math.min(high, value)), 100, 100);
  const today = {
    date: '2026-11-05', source: 'api', sunrise: Date.parse('2026-11-05T07:32:44+01:00'),
    sunset: Date.parse('2026-11-05T17:00:11+01:00'), civilTwilightBegin: Date.parse('2026-11-05T06:57:27+01:00'),
    civilTwilightEnd: Date.parse('2026-11-05T17:35:28+01:00'),
  };
  const host = { dataset: { weatherLocation: '51.23,6.78' }, __weatherSolarClock: { solarPhase, solarPresentation } };
  const astro = { locationMeta: { latitude: 51.23, longitude: 6.78 }, today,
    yesterday: { sunset: today.sunset - 86400000 }, tomorrow: { sunrise: today.sunrise + 86400000 } };
  const sunset = api.presentation(host, astro);
  assert.equal(host.dataset.weatherSolarPhase, 'sunset');
  assert.equal(sunset.sun.active, true);
  assert.ok(sunset.sun.opacity > .9);
  assert.equal(sunset.moon.active, false, 'seven minutes after sunset is still the early civil-twilight scene');
  assert.equal(api.stars(sunset), 0);
  assert.equal(sunset.sun.timeline.dayProgress, 1, 'afterglow must not reset the solar surface to its sunrise endpoint');
  now = today.civilTwilightEnd + 1;
  const night = api.presentation(host, astro);
  assert.equal(night.sun.active, false);
  assert.equal(night.moon.active, true);
  assert.equal(api.stars(night), 1);
  host.__weatherSolarClock = null;
  assert.equal(api.presentation(host, astro), night, 'a transient module failure keeps the last validated presentation');
  const unavailable = api.presentation({ dataset: {} }, null);
  assert.equal(unavailable.phase, 'unavailable');
  assert.equal(unavailable.sun.active || unavailable.moon.active, false, 'unknown astronomy must not invent a fixed-hour day or night');
  assert.equal(api.stars(unavailable), 0, 'an unavailable model must not invent night stars');
});

test('foreground clouds occlude the discs without making the whole Sun or Moon transparent in cloud gaps', () => {
  for (const kind of ['sun', 'moon']) {
    for (const preview of [true, false]) {
      const properties = new Map();
      const classes = new Set([`is-${kind}`, ...(preview ? ['weather-orb-overlay--preview'] : []), ...(kind === 'sun' ? ['is-header-sun'] : [])]);
      const overlay = {
        style: { setProperty: (name, value) => properties.set(name, value), removeProperty: name => properties.delete(name) },
        classList: {
          contains: name => classes.has(name), remove: name => classes.delete(name),
          toggle: (name, active) => active ? classes.add(name) : classes.delete(name),
        },
      };
      for (const sunTransmission of [1, 0.26125, 0.015, NaN]) {
        applyHeaderWeatherOrbAtmosphere(overlay, { mode: 'overcast', alpha: 0.3, sunTransmission });
        assert.equal(Number(properties.get(`--orb-${kind}-transmission`)), 1,
          `${kind} ${preview ? 'preview' : 'popup'} must retain its silhouette behind local cloud pixels`);
        assert.equal(properties.has(`--orb-${kind === 'sun' ? 'moon' : 'sun'}-transmission`), false);
      }
      if (kind === 'sun') {
        properties.set('--orb-sun-transmission', '0.05');
        applyHeaderWeatherOrbAtmosphere(overlay, { mode: 'fog', alpha: .3 });
        assert.equal(properties.get('--orb-sun-transmission'), '0.05', 'an atmosphere-only refresh must not flash the fog-attenuated source back to full brightness');
        applyHeaderWeatherOrbAtmosphere(overlay, { mode: 'cloudy', alpha: .3 });
        assert.equal(properties.get('--orb-sun-transmission'), '1', 'ordinary cloud gaps regain the full source when fog clears');
      }
    }
  }
});

test('fog keeps its own visibility context instead of cloud coverage or another forecast day', async () => {
  const declarations = await solarShellDeclarations(['resolveHeaderWeatherOrbAtmosphere', 'getHeaderWeatherFiniteNumber', 'clampHeaderWeatherValue']);
  const resolve = new Function('getHeaderWeatherConditionText', 'getHeaderWeatherConditionCode', 'getHeaderWeatherCloudCover',
    `${declarations}; return resolveHeaderWeatherOrbAtmosphere;`)(host => host.text, host => host.code, host => host.cloud);
  const current = { current: { vis_km: .75 } };
  const host = { code: 45, text: 'Clear', cloud: 0, __weatherWidgetInstance: { getState: () => ({ weather: current }) } };
  for (const code of [45, 48, 1030, 1135, 1147]) {
    host.code = code;
    for (const cloud of [0, 40, 100, null]) {
      host.cloud = cloud;
      const atmosphere = resolve(host);
      assert.equal(atmosphere.mode, 'fog', 'an authoritative fog code survives a stale clear label and zero cloud cover');
      assert.equal(atmosphere.visibilityKm, .75, 'cloud area cannot manufacture fog visibility');
    }
  }
  for (const visibility of [.18, 1.5]) {
    const forecast = resolve(host, { condition: { code: 48, text: 'Fog' }, cloud: 0, avgvis_km: visibility });
    assert.equal(forecast.mode, 'fog');
    assert.equal(forecast.visibilityKm, visibility, 'the selected forecast owns its visibility');
  }
  for (const visibility of [undefined, null, '', 0, -1, NaN, Infinity]) {
    const forecast = resolve(host, { condition: { code: 45, text: 'Fog' }, cloud: 0, avgvis_km: visibility });
    assert.equal(forecast.visibilityKm, null, 'missing forecast visibility must not borrow current visibility or mean opaque zero');
  }
  host.__weatherWidgetData = current; delete host.__weatherWidgetInstance;
  assert.equal(resolve(host).visibilityKm, .75, 'the retained data snapshot also supports recovery');
  host.code = 0; host.text = 'Clear'; host.cloud = 0;
  assert.equal(resolve(host).alpha, 0, 'a reported visibility alone cannot turn clear weather into fog');
  for (const code of [0, 1000]) {
    for (const staleLabel of ['Fog', 'Rain']) {
      host.code = code; host.text = staleLabel;
      assert.equal(resolve(host).alpha, 0, 'an authoritative clear code wins over a stale weather label');
      assert.equal(resolve(host).clearSky, true);
    }
  }
  host.code = 0; host.text = 'Mainly clear';
  assert.equal(resolve(host).clearSky, true, 'raw WMO 0 takes precedence over the mainly-clear label');

  host.code = 1; host.text = 'Mainly clear'; host.cloud = 25;
  const mainlyClear = resolve(host);
  assert.equal(mainlyClear.mode, 'partly');
  assert.equal(mainlyClear.starCloudCover, .25, 'WMO 1 retains the measured cloud cover');
  host.text = 'Fog';
  assert.deepEqual(resolve(host), mainlyClear, 'raw WMO 1 also discards stale fog');
  host.code = 1000; host.text = 'Mainly clear';
  assert.deepEqual(resolve(host), mainlyClear, 'normalized code 1000 retains the mainly-clear label');
});

test('weather atmosphere reads one live widget snapshot before stale header metadata during refresh', async () => {
  const declarations = await solarShellDeclarations(['getHeaderWeatherConditionCode', 'getHeaderWeatherCloudCover', 'getHeaderWeatherFiniteNumber', 'clampHeaderWeatherValue']);
  const read = new Function(`${declarations}; return host => [getHeaderWeatherConditionCode(host), getHeaderWeatherCloudCover(host)];`)();
  let current = { weatherMeta: { weatherCode: 0, cloudCover: 0 }, current: { condition: { code: 1000 }, cloud: 0 } };
  const host = { __weatherCurrentMeta: { weatherCode: 48, cloudCover: 100 }, dataset: { weatherCode: '48', weatherCloud: '100' },
    __weatherWidgetInstance: { getState: () => ({ weather: current }) } };
  assert.deepEqual(read(host), [0, 0], 'an accepted clear snapshot must clear the previous fog even before the header cache is repainted');
  current = { weatherMeta: { weatherCode: 45, cloudCover: 10 }, current: { condition: { code: 1030 }, cloud: 10 } };
  host.__weatherCurrentMeta = { weatherCode: 0, cloudCover: 0 };
  assert.deepEqual(read(host), [45, 10], 'new fog also wins over a retained clear header');
  current = { current: { condition: { code: 1135 }, cloud: 30 } };
  assert.deepEqual(read(host), [1135, 30], 'a fallback provider without extra metadata still owns its live current values');
  host.__weatherWidgetData = current; delete host.__weatherWidgetInstance;
  assert.deepEqual(read(host), [1135, 30], 'the retained coherent weather snapshot supports recovery');
  delete host.__weatherWidgetData;
  assert.deepEqual(read(host), [0, 0], 'the original metadata fallback remains available before a weather snapshot exists');
});

test('weather sources remain one native disclosure across locale and observation updates', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const code = source.slice(source.indexOf('  function syncWeatherSourceDisclosure('),
    source.indexOf('  function syncHeaderWeatherAttribution('));
  const tree = { activeElement: null };
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; }
    get firstElementChild() { return this.children[0]; }
    get lastElementChild() { return this.children.at(-1); }
    getRootNode() { return tree; }
    getAttribute(name) { return this[name]; }
    append(...items) { items.forEach(item => this.appendChild(item)); }
    appendChild(item) { this.insertBefore(item, null); }
    insertBefore(item, before) {
      item.remove();
      item.parent = this;
      this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, item);
    }
    remove() {
      if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
      if (tree.activeElement === this) tree.activeElement = null;
    }
    contains(node) { return this.children.includes(node); }
    focus() { tree.activeElement = this; }
    addEventListener(name, callback) { this[name] = callback; }
  }
  const body = new Element('div');
  body.querySelector = selector => body.children.find(item => '.' + item.className === selector);
  const render = runInNewContext(code + '\nsyncWeatherSourceDisclosure', {
    document: { createElement: tag => new Element(tag) },
    getHeaderWeatherScrollableDropdownContainer: node => node.parent,
  });
  const a = { label: 'DWD', url: 'https://www.dwd.de/copyright' };
  const b = { label: 'GeoNames', url: 'https://www.geonames.org/' };
  render(body, 'ru', [a, b]);
  const details = body.firstElementChild;
  const summary = details.firstElementChild;
  const list = details.lastElementChild;
  assert.equal(details.tag, 'details');
  assert.equal(summary.tag, 'summary');
  const label = summary.firstElementChild;
  assert.equal(label.tag, 'span');
  assert.equal(label.className, 'weather-header-attribution__label');
  assert.equal(label.textContent, 'Источники и лицензии');
  assert.ok(!details.open);
  body.scrollTop = 0;
  body.getBoundingClientRect = () => ({ top: 200, bottom: 600 });
  details.getBoundingClientRect = () => ({ top: 550, bottom: 950 });
  details.open = true;
  details.toggle();
  assert.ok(body.scrollTop > 0 && body.scrollTop <= 350, 'opening reveals links and keeps the button visible');
  const focused = list.lastElementChild;
  focused.focus();
  for (const [locale, title] of [['de', 'Quellen und Lizenzen'], ['en', 'Sources and licenses'], ['uk', 'Джерела та ліцензії']]) {
    render(body, locale, [{ ...a, label: 'DWD Radar · 12:15' }, b]);
    assert.equal(body.children.length, 1);
    assert.equal(details.open, true);
    assert.equal(summary.firstElementChild, label);
    assert.equal(label.textContent, title);
    assert.equal(list.firstElementChild.textContent, 'DWD Radar · 12:15');
    assert.equal(list.lastElementChild, focused);
    assert.equal(focused.rel, 'noopener noreferrer');
    assert.equal(focused.target, '_blank');
  }
  render(body, 'ru', [b]);
  assert.equal(list.children.length, 1);
  assert.equal(tree.activeElement, focused);
  render(body, 'ru', [a]);
  assert.equal(tree.activeElement, summary);
});

test('header stars respond to cloud breaks, twilight, Moon glare and selected forecasts', async t => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  const shell = ast.body.find(node => node.expression?.callee?.id?.name === 'siteShellBootstrap').expression.callee.body.body;
  const constants = ['WEATHER_WIDGET_ASSET_VERSION']
    .map(name => {
      const node = shell.filter(item => item.type === 'VariableDeclaration').flatMap(item => item.declarations)
        .find(item => item.id.name === name);
      assert.ok(node, `Missing Moon asset constant ${name}`);
      return `const ${source.slice(node.start, node.end)};`;
    }).join('\n');
  const declarations = await solarShellDeclarations([
    'renderHeaderWeatherOrbOverlay', 'resolveHeaderWeatherStarOpacity', 'resolveHeaderWeatherOrbAtmosphere',
    'resolveHeaderWeatherDropdownAtmosphere', 'resolveHeaderWeatherSelectedForecast',
    'syncHeaderWeatherPrecipitation', 'syncRegionalCloudMarker', 'getHeaderWeatherConditionCode',
    'getHeaderWeatherCloudCover', 'getHeaderWeatherFiniteNumber', 'clampHeaderWeatherValue',
  ]);
  const initialize = new Function('deps', `
    const { resolveHeaderWeatherOrbPresentation, getHeaderWeatherConditionText, applyHeaderWeatherTextReadability,
      getHeaderWeatherWidgetBasePath, getHeaderWeatherAssetsBasePath, getHeaderWeatherNowMs,
      resolveHeaderWeatherOrbFixedLayout, applyHeaderWeatherOrbCrossfade, applyHeaderWeatherOrbLayout,
      setHeaderWeatherOrbSource, ensureHeaderWeatherStarsBackLayer,
      applyHeaderWeatherSkyBackdrop,
      ensureHeaderWeatherOrbStack, syncHeaderWeatherPreviewLayerOrder, resolveHeaderWeatherDropdownSceneContext,
      ensureHeaderWeatherDropdownStarsBackLayer, enforceHeaderWeatherToggleArrow, scheduleHeaderWeatherMenuPlacement,
      syncHeaderWeatherShootingStars, syncHeaderWeatherUnifiedReadings, scheduleHeaderWeatherReadingsSync,
      syncHeaderWeatherLiveClock, syncHeaderWeatherCloudBandLayout, syncHeaderWeatherRainLayer, syncHeaderWeatherSatelliteClouds, currentRegionalCloud, document, window } = deps;
    ${constants}\n${declarations}; return { renderHeaderWeatherOrbOverlay, syncHeaderWeatherPrecipitation };
  `);
  const noop = () => {};
  const createHarness = ({ cloud = 0, code = 1000, starOpacity = 1, selectedForecast = null,
    forecastKind = 'moon', visibilityKm, sky, panelReady = true, viewportWidth = 390, regional = null } = {}) => {
    const element = () => {
      const properties = new Map(), classes = new Set();
      return {
        properties, classes, isConnected: false,
        style: {
          getPropertyValue: name => properties.get(name) ?? '',
          setProperty: (name, value) => properties.set(name, value),
          removeProperty: name => properties.delete(name),
        },
        classList: {
          toggle(name, active) { if (active) classes.add(name); else classes.delete(name); },
          remove(...names) { names.forEach(name => classes.delete(name)); },
        },
      };
    };
    const container = () => ({ ...element(), dataset: {}, stars: element(), stack: { moon: {} } });
    const preview = container(), hero = container(), scene = element(), header = element(), mobileNav = element();
    const samples = [], rain = [], weather = { current: { vis_km: visibilityKm } };
    hero.querySelector = () => scene;
    const dropdown = { ...element(), stars: element(), querySelector: () => hero,
      hasAttribute: name => name === 'data-weather-panel-scene' && panelReady };
    const timeline = { nightProgress: 0.4, videoDurationSec: 458.233333 };
    const presentation = { starOpacity, dominantKind: 'moon', moon: { active: true, timeline, dropdownLayout: { variant: 'dropdown' } } };
    const host = {
      ...element(),
      isConnected: true,
      dataset: { weatherMounted: 'true', weatherExpanded: 'true', weatherCloud: String(cloud), weatherCode: String(code) },
      presentation, selectedForecast,
      hasAttribute: () => false,
      closest: selector => ['.header', 'header.header'].includes(selector) ? header : null,
      shadowRoot: { querySelector: selector => ({
        '.weather-header-preview': preview, '.weather-header-dropdown': dropdown,
        '.weather-header-dropdown[data-weather-panel-scene]': panelReady ? dropdown : null,
        '.weather-header-trigger': { getAttribute: () => 'true' },
        '.weather-header-dropdown__forecast-pill.is-active': host.selectedForecast
          ? { dataset: { forecastDate: host.selectedForecast.date } } : null,
      })[selector] || null },
      __weatherWidgetInstance: {
        getState: () => ({ weather }),
        getForecastSlots: () => host.selectedForecast ? [host.selectedForecast] : [],
        getForecastCloudCover: day => day.cloudCover,
        syncClock: timeMs => samples.push(timeMs),
      },
    };
    host.__weatherSolarClock = {
      resolveHeaderWeatherStarLayers, applyHeaderWeatherStars,
      applyHeaderWeatherOrbAtmosphere: (orb, atmosphere) => { orb.atmosphere = atmosphere; },
      withSkyPresentation: sky ? () => ({ ...presentation, ...sky }) : undefined,
    };
    const { renderHeaderWeatherOrbOverlay, syncHeaderWeatherPrecipitation } = initialize({
      resolveHeaderWeatherOrbPresentation: (_host, _astro, timeMs) => { samples.push(timeMs); return presentation; },
      getHeaderWeatherConditionText: () => '', applyHeaderWeatherTextReadability: noop,
      getHeaderWeatherWidgetBasePath: () => '/3d-weather-codrops-main',
      getHeaderWeatherAssetsBasePath: () => '/assets/js', getHeaderWeatherNowMs: () => 1000,
      resolveHeaderWeatherOrbFixedLayout: (kind, variant) => ({ kind, variant }),
      applyHeaderWeatherOrbCrossfade: (orb, part) => { orb.part = part; },
      applyHeaderWeatherOrbLayout: (orb, layout) => { orb.layout = layout; },
      setHeaderWeatherOrbSource: (orb, kind, config) => { orb.kind = kind; orb.config = config; },
      applyHeaderWeatherSkyBackdrop: (container, palette) => { container.backdrop = palette; },
      ensureHeaderWeatherStarsBackLayer: box => box.stars, ensureHeaderWeatherOrbStack: box => box.stack,
      syncHeaderWeatherPreviewLayerOrder: noop,
      resolveHeaderWeatherDropdownSceneContext: (_host, _presentation, geoState, data) => ({
        forecast: !!host.selectedForecast,
        presentation: host.selectedForecast ? { ...presentation, dominantKind: forecastKind } : presentation,
        geoState: { ...geoState, appearanceTimeMs: host.selectedForecast ? 2000 : null },
        selected: data === weather ? host.selectedForecast : null,
      }),
      ensureHeaderWeatherDropdownStarsBackLayer: box => box.stars, enforceHeaderWeatherToggleArrow: noop,
      scheduleHeaderWeatherMenuPlacement: noop, syncHeaderWeatherShootingStars: noop, syncHeaderWeatherUnifiedReadings: noop,
      scheduleHeaderWeatherReadingsSync: noop, syncHeaderWeatherCloudBandLayout: noop,
      syncHeaderWeatherLiveClock: (_host, timeMs) => samples.push(timeMs),
      syncHeaderWeatherRainLayer: (region, options) => { rain.push([region, options]); },
      syncHeaderWeatherSatelliteClouds: (_, orb, geoState) => { orb.satelliteAppearanceTimeMs = geoState.appearanceTimeMs; },
      currentRegionalCloud: () => regional,
      document: { querySelector: () => null, getElementById: id => id === 'mobile-nav' ? mobileNav : null },
      window: { addEventListener: noop, innerWidth: viewportWidth },
    });
    return { host, preview, dropdown, hero, header, mobileNav, timeline, samples, rain, weather,
      render: () => {
        syncHeaderWeatherPrecipitation(host);
        renderHeaderWeatherOrbOverlay(host, null, { latitude: 51.2, longitude: 6.8 });
      } };
  };
  const assertLayer = (layer, variant, opacity, visible) => {
    assert.equal(layer.properties.get(`--${variant}-stars-opacity`), opacity);
    assert.equal(layer.properties.get('display'), visible ? 'block' : 'none');
    assert.equal(layer.classes.has('is-night-sky'), visible);
    assert.equal(layer.classes.has('is-day-sky'), false);
  };
  const assertDropdown = (ui, opacity, visible) => {
    assertLayer(ui.dropdown.stars, 'dropdown', opacity, visible);
    assert.equal(ui.dropdown.properties.get('--dropdown-stars-opacity'), opacity,
      'native stars in the sibling hero must inherit opacity from the common dropdown ancestor');
  };
  await t.test('the same regional observation reaches the homepage and current widget, but not a forecast', () => {
    const regional = { observedAt: '2026-12-29T11:00:00Z', fraction: .7, topKm: 5 };
    const ui = createHarness({ cloud: 50, code: 1006, regional });
    const fallback = createHarness({ cloud: 50, code: 1006 });
    ui.render();
    fallback.render();
    assert.equal(ui.preview.dataset.weatherRegionalCloudAt, regional.observedAt);
    assert.equal(ui.hero.dataset.weatherRegionalCloudAt, regional.observedAt);
    assert.equal(fallback.preview.dataset.weatherRegionalCloudAt, undefined);
    assert.equal(fallback.hero.dataset.weatherRegionalCloudAt, undefined);
    assert.equal(ui.preview.stack.moon.atmosphere, ui.hero.stack.moon.atmosphere);
    assert.ok(ui.preview.stack.moon.atmosphere.sunTransmission < fallback.preview.stack.moon.atmosphere.sunTransmission);
    ui.host.selectedForecast = { date: '2026-12-31', cloudCover: 25 };
    ui.render();
    assert.equal(ui.preview.dataset.weatherRegionalCloudAt, regional.observedAt);
    assert.equal(ui.hero.dataset.weatherRegionalCloudAt, undefined);
  });
  await t.test('native star scenes consume the renderer opacity through their CSS cascade', () => {
    const template = shell.filter(item => item.type === 'VariableDeclaration').flatMap(item => item.declarations)
      .find(item => item.id.name === 'HEADER_WEATHER_TRANSPARENT_STYLES')?.init;
    assert.equal(template?.type, 'TemplateLiteral');
    const styles = postcss.parse(template.quasis.map(quasi => quasi.value.cooked).join('0'));
    for (const [ancestor, variable] of [
      ['.weather-header-preview__stars-back', '--preview-stars-opacity'],
      ['.weather-header-dropdown', '--dropdown-stars-opacity'],
    ]) {
      const selector = `${ancestor} .weather-app__stars-scene--header-panel`;
      const bindings = [];
      styles.walkRules(rule => {
        if (!rule.selectors.some(value => value.includes(ancestor) && value.endsWith('.weather-app__stars-scene--header-panel'))) return;
        rule.walkDecls('opacity', declaration => {
          assert.equal(declaration.value, `var(${variable}, 0)`, `${rule.selector} must not override live star attenuation`);
          assert.equal(declaration.important, true, 'native canvas inline opacity must not bypass the weather state');
          if (rule.selectors.includes(selector)) bindings.push(declaration);
        });
      });
      assert.equal(bindings.length, 1, `${selector} must bind its native star scene to the renderer opacity`);
    }
  });
  await t.test('the entering desktop panel gets its sky color before heavy weather layers start', () => {
    const palette = { phase: 'night', opacity: .3 };
    const ui = createHarness({ panelReady: false, viewportWidth: 1440, sky: { backdrop: palette } });
    ui.render();
    assert.equal(ui.dropdown.backdrop, palette);
    assert.equal(ui.hero.stack.moon.kind, undefined);
    assert.equal(ui.rain.some(([region]) => region === ui.hero), false);
    assert.equal(ui.preview.stack.moon.kind, 'moon');
  });

  await t.test('mobile keeps the current weather scene untouched until the expanded panel is ready', () => {
    const ui = createHarness({ panelReady: false });
    ui.render();
    assert.equal(ui.preview.stack.moon.kind, undefined);
    assert.equal(ui.hero.stack.moon.kind, undefined);
    assert.deepEqual(ui.rain, []);
    assert.deepEqual(ui.samples, []);
  });

  await t.test('a clear night keeps both star layers fully visible and passes the live Moon renderer its shared UTC geometry', () => {
    const ui = createHarness();
    ui.render();
    assertLayer(ui.preview.stars, 'preview', '1.000', true);
    assertDropdown(ui, '1.000', true);
    assert.deepEqual(ui.samples, [1000, 1000, 1000]);
    assert.deepEqual(ui.rain.map(([region]) => region), [ui.preview, ui.hero]);
    assert.ok(ui.rain.every(([, options]) => options.weather === ui.weather));
    assert.deepEqual(ui.preview.stack.moon.config.geoState, ui.hero.stack.moon.config.geoState, 'current preview and dropdown sample the same UTC and coordinates');
    for (const moon of [ui.preview.stack.moon, ui.hero.stack.moon]) {
      assert.equal(moon.kind, 'moon');
      assert.equal(moon.config.type, 'header-moon');
      assert.equal(moon.config.sources, undefined, 'Moon phase must not use a baked mission video');
      assert.equal(moon.config.timelineBase, undefined, 'night-progress video seeking cannot drive physical lunar illumination');
      assert.equal(moon.config.geoState.timeMs, 1000);
      assert.equal(moon.part.active, true);
    }
  });
  await t.test('clouds dim faint stars first and only dry current conditions can suggest local breaks', () => {
    const partial = createHarness({ cloud: 50, code: 1006 });
    partial.render();
    assertLayer(partial.preview.stars, 'preview', '0.250', true);
    assertDropdown(partial, '0.250', true);
    assert.ok(Number(partial.preview.stars.properties.get('--preview-bright-stars-opacity')) > 0.5);
    const dense = createHarness({ cloud: 100, code: 1009 });
    dense.render();
    assertLayer(dense.preview.stars, 'preview', '0.000', false);
    assertDropdown(dense, '0.000', false);
    assert.equal(dense.preview.stack.moon.kind, 'moon', 'clouds attenuate the existing Moon renderer instead of replacing its asset');
    assert.equal(dense.preview.stack.moon.atmosphere.sunTransmission, 0.015);
    const dry = createHarness({ cloud: 100, code: 1009, visibilityKm: 16.7 });
    dry.render();
    assertLayer(dry.preview.stars, 'preview', '0.000', true);
    assertDropdown(dry, '0.000', true);
    assert.equal(dry.preview.stars.properties.get('--preview-bright-stars-opacity'), '0.220');
    for (const code of [45, 61]) {
      const blocked = createHarness({ cloud: 100, code, visibilityKm: 16.7 });
      blocked.render();
      assertLayer(blocked.preview.stars, 'preview', '0.000', false);
      assertDropdown(blocked, '0.000', false);
    }
  });
  await t.test('twilight preserves the solar model weight and applies the visibility threshold after cloud attenuation', () => {
    const dusk = createHarness({ starOpacity: 0.4 });
    dusk.render();
    assertLayer(dusk.preview.stars, 'preview', '0.400', true);
    assertDropdown(dusk, '0.400', true);
    const attenuated = createHarness({ cloud: 90, code: 1009, starOpacity: 0.4 });
    attenuated.render();
    assertLayer(attenuated.preview.stars, 'preview', '0.004', true);
    assertDropdown(attenuated, '0.004', true);
  });
  await t.test('a high bright Moon dims faint stars and dawn removes them before bright stars', () => {
    const sky = {
      sun: { sky: { valid: true, elevationDeg: -60, north: -.5, east: 0, up: -Math.sqrt(.75) } },
      moon: { sky: { valid: true, elevationDeg: 60, north: .5, east: 0, up: Math.sqrt(.75) } },
    };
    const moonlit = createHarness({ sky });
    moonlit.render();
    const moonlitFaint = Number(moonlit.preview.stars.properties.get('--preview-stars-opacity'));
    const moonlitBright = Number(moonlit.preview.stars.properties.get('--preview-bright-stars-opacity'));
    assert.ok(moonlitFaint < 0.5 && moonlitBright > moonlitFaint);
    const dawn = createHarness({ sky: { sun: { sky: { elevationDeg: -9 } } } });
    dawn.render();
    assertLayer(dawn.preview.stars, 'preview', '0.063', true);
    assert.ok(Number(dawn.preview.stars.properties.get('--preview-bright-stars-opacity')) > 0.3);
    const day = createHarness({ starOpacity: 0 });
    day.render();
    assertLayer(day.preview.stars, 'preview', '0.000', false);
  });
  await t.test('selected forecasts use their own cloud atmosphere without changing current-night stars', () => {
    const selectedForecast = { date: '2026-11-06', available: true, cloudCover: 100, day: { condition: { code: 1009 } } };
    const ui = createHarness({ selectedForecast });
    ui.render();
    assertLayer(ui.preview.stars, 'preview', '1.000', true);
    assertDropdown(ui, '0.000', false);
    assert.equal(ui.rain.find(([region]) => region === ui.preview)[1].forecast, undefined);
    assert.equal(ui.rain.find(([region]) => region === ui.hero)[1].forecast, selectedForecast);
    assert.equal(ui.preview.stack.moon.satelliteAppearanceTimeMs, null);
    assert.equal(ui.hero.stack.moon.satelliteAppearanceTimeMs, 2000, 'satellite overlay receives forecast identity and skips current data');
    ui.host.selectedForecast = { ...selectedForecast, cloudCover: 0, day: { condition: { code: 1000 } } };
    ui.render();
    assertDropdown(ui, '1.000', true);
    const day = createHarness({ selectedForecast: ui.host.selectedForecast, forecastKind: 'sun' });
    day.render();
    assertLayer(day.preview.stars, 'preview', '1.000', true);
    assertDropdown(day, '0.000', false);
  });
  await t.test('only the header and weather menu use sky backgrounds, leaving site navigation on its own theme', () => {
    const ui = createHarness();
    const current = { phase: 'noon' }, forecast = { phase: 'evening' };
    Object.assign(ui.host.__weatherSolarClock, {
      withSkyPresentation(presentation, geoState) {
        return { ...presentation, backdrop: geoState.appearanceTimeMs ? forecast : current };
      },
    });
    ui.render();
    assert.equal(ui.header.backdrop, current);
    assert.equal(ui.mobileNav.backdrop, undefined);
    assert.equal(ui.dropdown.backdrop, current);
    assert.equal(ui.preview.backdrop, undefined, 'the old compact panel no longer paints a second color layer');

    ui.host.selectedForecast = { date: '2026-11-06', available: true, cloudCover: 0, day: { condition: { code: 1000 } } };
    ui.render();
    assert.equal(ui.header.backdrop, current);
    assert.equal(ui.mobileNav.backdrop, undefined);
    assert.equal(ui.dropdown.backdrop, forecast);
  });
});

test('the three solar days are calculated locally and never disclose a chosen or device location', async () => {
  const declaration = await solarShellDeclarations(['resolveHeaderWeatherAstro']);
  const cache = new Map(), fetched = [], calculated = [];
  const today = { date: '2026-11-05', source: 'api', sunrise: 100, sunset: 200 };
  const clock = { calculateSolarDay: (...args) => { calculated.push(args); return calculateSolarDay(...args); } };
  const now = Date.parse('2026-11-05T16:07:00Z');
  const resolve = new Function('deps', `
    const { loadHeaderWeatherSolarClockModule, getHeaderWeatherLocationLabel, resolveHeaderWeatherLocationMeta,
      resolveHeaderWeatherTimeZone, getHeaderWeatherDateInTimeZone, headerWeatherAstroCache,
      fetchHeaderWeatherAstroDay, shiftHeaderWeatherDate, Date, HEADER_WEATHER_ASTRO_CACHE_TTL } = deps;
    ${declaration}; return resolveHeaderWeatherAstro;
  `)({
    loadHeaderWeatherSolarClockModule: async () => clock, getHeaderWeatherLocationLabel: () => '51.23,6.78',
    resolveHeaderWeatherLocationMeta: async () => ({ latitude: 51.23, longitude: 6.78, timezone: 'Europe/Berlin' }),
    resolveHeaderWeatherTimeZone: () => 'Europe/Berlin', getHeaderWeatherDateInTimeZone: () => '2026-11-05',
    headerWeatherAstroCache: cache,
    fetchHeaderWeatherAstroDay: async (meta, date, module) => {
      fetched.push({ meta, date, module });
      if (date !== today.date) throw new Error('adjacent day unavailable');
      return today;
    },
    shiftHeaderWeatherDate: (date, shift) => new globalThis.Date(globalThis.Date.parse(date) + shift * 86400000).toISOString().slice(0, 10),
    Date: { now: () => now }, HEADER_WEATHER_ASTRO_CACHE_TTL: 12 * 60 * 60 * 1000,
  });
  const host = {};
  const result = await resolve(host);
  assert.deepEqual([result.yesterday, result.today, result.tomorrow].map(d => d.date),
    ['2026-11-04', '2026-11-05', '2026-11-06']);
  assert.ok(result.today.sunrise < now && result.today.sunrise < result.today.sunset);
  assert.equal(calculated.length, 3);
  assert.ok(calculated.every(args => args[1] === 'Europe/Berlin'));
  assert.equal([...cache.values()][0].expiresAt, now + 12 * 60 * 60 * 1000);
  assert.equal(await resolve(host), result);
  const device = await resolve({ dataset: { weatherGeoSource: 'gps' } });
  assert.equal(device.today.source, 'calculated');
  assert.equal(calculated.length, 3, 'identical place and date reuse the local calculation');
  assert.equal(fetched.length, 0, 'coordinates must stay out of any external astronomy service');
  assert.deepEqual(calculated.slice(-3).map(args => args.slice(2)), [[51.23, 6.78], [51.23, 6.78], [51.23, 6.78]]);
});

test('cached solar phases advance through failed or pending network refreshes without retrying services', async () => {
  const declarations = await solarShellDeclarations([
    'syncHeaderWeatherCachedOrbPhase', 'syncHeaderWeatherOrbOverlay',
    'resolveHeaderWeatherOrbPresentation',
  ]);
  let now = Date.parse('2026-11-05T17:07:00+01:00');
  let gate = null, release;
  const calls = { clock: 0, astro: 0, current: 0, scheduled: 0 }, rendered = [];
  const today = {
    source: 'api', sunrise: Date.parse('2026-11-05T07:32:44+01:00'),
    sunset: Date.parse('2026-11-05T17:00:11+01:00'),
    civilTwilightEnd: Date.parse('2026-11-05T17:35:28+01:00'),
  };
  const astro = { locationMeta: { latitude: 51.23, longitude: 6.78 }, today };
  let api;
  const coordinates = value => value === '51.23,6.78' ? astro.locationMeta
    : value === '0,0' ? { latitude: 0, longitude: 0 } : null;
  api = new Function('deps', `
    const { isHeaderWeatherCoordinateSelectionApplied, parseHeaderWeatherCoordinates,
      syncHeaderWeatherClockWithServers, resolveHeaderWeatherAstro, resolveHeaderWeatherCurrent,
      resolveHeaderWeatherTimeZone, renderHeaderWeatherOrbOverlay, scheduleHeaderWeatherOrbSync,
      getHeaderWeatherNowMs, resolveHeaderWeatherOrbFixedLayout, clampHeaderWeatherValue, syncHeaderWeatherPrecipitation } = deps;
    const HEADER_WEATHER_MOON_VIDEO_DURATION_SEC = 100, HEADER_WEATHER_SUN_VIDEO_DURATION_SEC = 10;
    ${declarations};
    return { full: syncHeaderWeatherOrbOverlay, cached: syncHeaderWeatherCachedOrbPhase,
      presentation: resolveHeaderWeatherOrbPresentation };
  `)({
    isHeaderWeatherCoordinateSelectionApplied: host => host.applied !== false,
    parseHeaderWeatherCoordinates: coordinates,
    syncHeaderWeatherClockWithServers: async () => { calls.clock++; if (gate) await gate; },
    resolveHeaderWeatherAstro: async () => { calls.astro++; throw new Error('astronomy unavailable'); },
    resolveHeaderWeatherCurrent: async () => { calls.current++; throw new Error('weather unavailable'); },
    resolveHeaderWeatherTimeZone: () => 'Europe/Berlin',
    syncHeaderWeatherPrecipitation: () => {},
    renderHeaderWeatherOrbOverlay: (host, events, geo) => {
      rendered.push({ presentation: api.presentation(host, events), events, geo });
    },
    scheduleHeaderWeatherOrbSync: () => { calls.scheduled++; },
    getHeaderWeatherNowMs: () => now,
    resolveHeaderWeatherOrbFixedLayout: () => ({}),
    clampHeaderWeatherValue: (value, low, high) => Math.max(low, Math.min(high, value)),
  });
  const host = { isConnected: true, shadowRoot: {}, __weatherSolarClock: { solarPhase, solarPresentation },
    dataset: { weatherMounted: 'true', weatherLocation: '51.23,6.78' },
    __weatherAstroSnapshot: { location: '51.23,6.78', data: astro } };
  await api.full(host);
  assert.deepEqual(calls, { clock: 1, astro: 1, current: 1, scheduled: 0 });
  assert.equal(rendered.at(-1).events, astro, 'failed refreshes retain the last astronomy for this location');
  const initialOpacity = rendered.at(-1).presentation.sun.opacity;
  for (let tick = 0; tick < 12; tick++) {
    now += 5000;
    api.cached(host);
  }
  assert.ok(rendered.at(-1).presentation.sun.opacity < initialOpacity, 'sunset opacity follows time between network refreshes');
  assert.deepEqual(calls, { clock: 1, astro: 1, current: 1, scheduled: 0 }, 'cached ticks never retry failed services');

  gate = new Promise(resolve => { release = resolve; });
  const pending = api.full(host);
  assert.equal(host.__weatherOrbSyncInFlight, true);
  now = today.civilTwilightEnd + 1;
  api.cached(host);
  assert.equal(rendered.at(-1).presentation.phase, 'night', 'a pending network request cannot freeze the local sky transition');
  assert.equal(rendered.at(-1).presentation.moon.active, true);
  assert.equal(host.__weatherOrbSyncPending, undefined, 'cached rendering must not queue a second network refresh');
  release();
  await pending;
  assert.deepEqual(calls, { clock: 2, astro: 2, current: 2, scheduled: 0 });

  host.dataset.weatherLocation = '0,0';
  api.cached(host);
  assert.equal(rendered.at(-1).events, null, 'old-location astronomy must not leak into a new location');
  assert.deepEqual(rendered.at(-1).geo, { latitude: 0, longitude: 0 });
  const count = rendered.length;
  host.isConnected = false;
  api.cached(host);
  host.isConnected = true;
  host.dataset.weatherMounted = 'false';
  api.cached(host);
  host.dataset.weatherMounted = 'true';
  host.applied = false;
  api.cached(host);
  host.applied = true;
  host.__weatherSolarClock = null;
  api.cached(host);
  assert.equal(rendered.length, count, 'detached, unmounted, unready and unapplied hosts do not render');
  assert.deepEqual(calls, { clock: 2, astro: 2, current: 2, scheduled: 0 });
});

test('the one-second phase timer pauses when hidden and is cleaned up independently of the minute refresh', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  const body = ast.body.find(node => node.expression?.callee?.id?.name === 'siteShellBootstrap').expression.callee.body.body;
  const constant = name => body.flatMap(node => node.declarations || []).find(node => node.id.name === name)?.init.value;
  assert.equal(constant('HEADER_WEATHER_ASTRO_REFRESH_INTERVAL'), 60000, 'the full network refresh retains its original minute cadence');
  assert.equal(constant('HEADER_WEATHER_SOLAR_PHASE_REFRESH_INTERVAL'), 1000);
  const begin = source.indexOf('    host.__weatherSolarPhaseRefreshId = window.setInterval(');
  const endToken = '    }, HEADER_WEATHER_SOLAR_PHASE_REFRESH_INTERVAL);';
  const end = source.indexOf(endToken, begin);
  assert.ok(begin >= 0 && end > begin, 'the independent phase timer must be installed');
  let tick, cadence, rendered = 0;
  const host = {}, document = { hidden: true }, cleared = [];
  const window = { setInterval: (callback, interval) => { tick = callback; cadence = interval; return 42; },
    clearInterval: id => cleared.push(id) };
  new Function('window', 'host', 'syncVisibleFrame', `
    const HEADER_WEATHER_SOLAR_PHASE_REFRESH_INTERVAL = 1000;
    ${source.slice(begin, end + endToken.length)};
  `)(window, host, () => { if (!document.hidden) rendered++; });
  assert.equal(cadence, 1000);
  tick();
  assert.equal(rendered, 0);
  document.hidden = false;
  tick();
  assert.equal(rendered, 1);
  const cleanup = body.find(node => node.id?.name === 'unmountHeaderWeatherWidget').body.body
    .find(node => node.type === 'IfStatement' && node.test.type === 'MemberExpression'
      && node.test.property.name === '__weatherSolarPhaseRefreshId');
  assert.ok(cleanup, 'unmount must clear the independently installed phase timer');
  new Function('window', 'host', source.slice(cleanup.start, cleanup.end))(window, host);
  assert.deepEqual(cleared, [42]);
  assert.equal(host.__weatherSolarPhaseRefreshId, null);
});

test('social card DOM headings cannot select arbitrary icon URLs or inherited reel providers', async () => {
  const source = await readFile(path.join(root, 'assets/js/social-page.js'), 'utf8');
  const begin = source.indexOf("  'use strict';");
  const end = source.indexOf('\n  const tileVideos =');
  assert.ok(begin >= 0 && end > begin, 'run the actual card initialization before unrelated video controls');
  const imageSources = [];
  const element = (tagName, textContent = '') => {
    const attributes = new Map();
    const node = {
      tagName, textContent, className: '', dataset: {}, children: [], listeners: new Map(),
      setAttribute: (name, value) => attributes.set(name, String(value)),
      getAttribute: name => attributes.get(name) ?? null,
      removeAttribute: name => attributes.delete(name),
      appendChild(child) {
        child.remove();
        child.parent = this;
        this.children.push(child);
        return child;
      },
      append(...children) { children.forEach(child => this.appendChild(child)); },
      replaceChildren(...children) {
        this.children.forEach(child => { child.parent = null; });
        this.children = [];
        this.append(...children);
      },
      remove() {
        if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
        this.parent = null;
      },
      cloneNode() {
        const clone = element(tagName, this.textContent);
        attributes.forEach((value, name) => clone.setAttribute(name, value));
        return clone;
      },
      closest: () => node.parent,
      querySelector(selector) {
        const descendants = this.children.flatMap(child => [child, ...child.descendants()]);
        return descendants.find(child => selector === 'h3' ? child.tagName === 'h3'
          : selector === 'a[href]' && child.tagName === 'a' && child.getAttribute('href')) || null;
      },
      descendants() { return this.children.flatMap(child => [child, ...child.descendants()]); },
      addEventListener(type, listener) { this.listeners.set(type, listener); },
      focus() {},
    };
    node.classList = { add: value => { node.className += ` ${value}`; } };
    for (const property of ['src', 'href']) {
      Object.defineProperty(node, property, {
        get: () => node.getAttribute(property),
        set: value => {
          if (tagName === 'img' && property === 'src') imageSources.push(value);
          node.setAttribute(property, value);
        },
      });
    }
    return node;
  };
  const grid = element('div');
  const headings = ['Instagram', ' Facebook ', 'TikTok', 'WhatsApp', 'Telegram', 'Viber', 'YouTube',
    'constructor', '__proto__', 'toString', '../../private', 'Instagram/../../private',
    'https://outside.invalid/icon', 'Unknown provider'];
  const cards = headings.map(title => {
    const card = element('div');
    const link = element('a');
    link.setAttribute('href', 'https://outside.invalid/profile');
    card.append(element('h3', title), link);
    grid.append(card);
    return card;
  });
  const document = {
    documentElement: { lang: 'en' },
    querySelector: selector => selector === '.social-card--instagram' ? cards[0] : null,
    querySelectorAll: selector => selector === '.social-grid .social-card' ? [...grid.children] : [],
    createElement: element,
  };
  const window = { location: { href: 'https://hundesalon-nika.com/en/social' }, addEventListener() {} };
  new Function('document', 'window', source.slice(begin, end))(document, window);

  const allowedIcons = new Set(['instagram', 'facebook', 'tiktok', 'whatsapp', 'telegram', 'viber', 'youtube']
    .map(name => `/assets/images/icons/${name}.png`));
  assert.equal(imageSources.length, allowedIcons.size);
  assert.ok(imageSources.every(url => allowedIcons.has(url)), 'DOM text must never become an image path');
  for (const card of cards.slice(7)) {
    assert.equal(card.dataset.socialNetwork, undefined, 'unknown/prototype headings must not become reel providers');
    assert.equal(card.dataset.socialEmbedActive, undefined);
    assert.equal(card.descendants().filter(node => ['iframe', 'img'].includes(node.tagName)).length, 0);
  }
  const carousels = cards.slice(0, 3).map((card, index) => {
    const network = ['instagram', 'facebook', 'tiktok'][index];
    const nodes = card.descendants();
    const frame = nodes.find(node => node.tagName === 'iframe');
    assert.equal(card.dataset.socialNetwork, network);
    assert.equal(card.dataset.socialEmbedActive, 'false');
    assert.equal(nodes.find(node => node.tagName === 'img').src, `/assets/images/icons/${network}.png`);
    assert.equal(frame.hidden, true);
    assert.equal(frame.getAttribute('src'), null);
    assert.equal(frame.getAttribute('srcdoc'), null);
    nodes.filter(node => ['‹', '›'].includes(node.textContent)).forEach(button => button.listeners.get('click')());
    assert.equal(frame.getAttribute('src'), null, 'offline carousel navigation must preserve opt-in');
    return { card, frame, activate: nodes.find(node => node.dataset.socialEmbedAction === 'activate') };
  });
  carousels[1].activate.listeners.get('click')();
  assert.equal(carousels[1].card.dataset.socialEmbedActive, 'true');
  assert.match(carousels[1].frame.src, /^https:\/\/www\.facebook\.com\/plugins\/video\.php\?/);
  for (const index of [0, 2]) assert.equal(carousels[index].frame.getAttribute('src'), null);
});

test('mobile social and music icons reverse their rollout without losing toggle state', async t => {
  const source = await readFile(path.join(root, 'assets/js/main.js'), 'utf8');
  const controls = source.slice(source.indexOf('  let activeMusicPanel'), source.indexOf('  [pageHeader, pageTopRow, socialBar]'));
  const initialize = new Function('ui', `
    const { socialIconsToggle, socialIconsList, socialPlayerToggle, socialServicePicker,
      socialSpotifyPanel, socialMusicMenu, allMusicPanels, socialBar, localStorage, document, window,
      requestAnimationFrame, cancelAnimationFrame } = ui;
    ${controls}
    return { close: closeSocialIconsUI, closeMusic: closeAllMusicUI };
  `);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const createHarness = ({ mobile = true, reducedMotion = false, supported = true, supportsPlaybackRateUpdate = true, currentTime,
    savedMotion, storageBlocked = false } = {}) => {
    const mutations = [];
    const classList = () => {
      const values = new Set();
      return { add: value => { mutations.push(['class:add', value]); values.add(value); },
        remove: value => { mutations.push(['class:remove', value]); values.delete(value); }, contains: value => values.has(value) };
    };
    const node = parent => {
      const attributes = new Map();
      const element = {
        parent, attributes, listeners: [], children: [], dataset: {}, classList: classList(), hidden: true, inert: true,
        style: { removeProperty() {} }, setAttribute: (key, value) => { mutations.push(['attribute', key, value]); attributes.set(key, value); },
        getAttribute: key => attributes.get(key),
        appendChild(child) { child.parent = this; this.children.push(child); },
        addEventListener(type, handler) { this.listeners.push({ type, handler }); },
        closest: () => parent,
        contains(target) { for (let item = target; item; item = item.parent) if (item === this) return true; return false; },
      };
      for (const property of ['hidden', 'inert']) {
        let value = element[property];
        Object.defineProperty(element, property, { get: () => value, set(next) { mutations.push([property, next]); value = next; } });
      }
      return element;
    };
    const group = count => {
      const wrap = node();
      const toggle = node(wrap);
      toggle.setAttribute('aria-expanded', 'false');
      const list = node(wrap);
      list.setAttribute('aria-hidden', 'true');
      const styleFlushes = [];
      Object.defineProperty(list, 'offsetWidth', {
        get() {
          styleFlushes.push({ hidden: list.hidden, open: list.classList.contains('is-open') });
          return 44;
        },
      });
      const animations = Array.from({ length: count }, (_, index) => {
        const endTime = 1800 + index * 120;
        let resolve;
        let reject;
        const finished = new Promise((onResolve, onReject) => { resolve = onResolve; reject = onReject; });
        return {
          animationName: 'social-icon-rollout', currentTime: currentTime ?? endTime, playbackRate: 1, playCount: 0,
          effect: { getComputedTiming: () => ({ endTime }) }, finished,
          ...(supportsPlaybackRateUpdate ? { updatePlaybackRate(rate) { this.playbackRate = rate; } } : {}),
          play() {
            this.playCount += 1;
            if (this.playbackRate > 0 && this.currentTime >= endTime) this.currentTime = 0;
          },
          cancel() { reject(new Error('Animation cancelled')); },
          finish() { resolve(); },
        };
      });
      const links = animations.map(animation => Object.assign(node(list), {
        getAnimations: supported ? () => list.classList.contains('is-open') ? [animation, { animationName: 'social-icon-idle-wave' }] : [] : undefined,
      }));
      list.querySelectorAll = () => links;
      return { wrap, toggle, list, links, animations, styleFlushes, listAttributes: list.attributes };
    };
    const social = group(8);
    const music = group(2);
    const socialBar = node();
    const stored = new Map(savedMotion ? [['nika-social-icon-motion', savedMotion]] : []);
    const storageAccess = [];
    const localStorage = {
      getItem: key => { storageAccess.push(['get', key]); if (storageBlocked) throw new Error('Storage blocked'); return stored.get(key) ?? null; },
      setItem: (key, value) => { storageAccess.push(['set', key]); if (storageBlocked) throw new Error('Storage blocked'); stored.set(key, value); },
    };
    const mobileMedia = { matches: mobile };
    const reducedMedia = { matches: reducedMotion };
    const panels = music.links.map((link, index) => {
      const id = index ? 'social-apple-panel' : 'social-spotify-panel';
      link.dataset.panel = id;
      const iframe = node();
      iframe.dataset.lazySrc = `https://example.test/${id}`;
      const panel = node();
      panel.querySelector = () => iframe;
      return Object.assign(panel, { id, iframe });
    });
    const documentListeners = [];
    const createdElements = [];
    const document = {
      body: { dataset: new Proxy({}, { set(target, key, value) { mutations.push(['body:data', key, value]); target[key] = value; return true; } }) },
      getElementById: id => panels.find(panel => panel.id === id),
      documentElement: { lang: 'ru', dataset: {} },
      createElement: tag => { createdElements.push(tag); return node(); },
      querySelectorAll: selector => selector === '.social-service-btn' ? music.links : [social.wrap, social.list],
      addEventListener: (type, handler, options) => documentListeners.push({
        type, handler, capture: options === true || options?.capture === true,
      }),
    };
    const frames = new Map();
    let nextFrame = 0;
    const close = initialize({
      socialIconsToggle: social.toggle, socialIconsList: social.list, socialPlayerToggle: music.toggle,
      socialServicePicker: music.list, socialSpotifyPanel: panels[0], socialMusicMenu: null, allMusicPanels: panels,
      socialBar, localStorage,
      document, window: {
        matchMedia: query => query === '(max-width: 900px)' ? mobileMedia : reducedMedia, addEventListener() {},
      },
      requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
      cancelAnimationFrame: frame => frames.delete(frame),
    });
    return {
      ...social, music, panels, documentData: document.body.dataset, close: close.close, closeMusic: close.closeMusic,
      stored, storageAccess, createdElements, addedControls: socialBar.children, mutations,
      click: (target = social.toggle, { stopAtTarget = false } = {}) => {
        let propagationStopped = false;
        const event = { target, preventDefault() {}, stopPropagation() { propagationStopped = true; } };
        documentListeners.filter(listener => listener.type === 'click' && listener.capture).forEach(listener => listener.handler(event));
        for (let item = target; item && !propagationStopped; item = item.parent) {
          item.listeners?.filter(listener => listener.type === 'click').forEach(listener => listener.handler(event));
        }
        if (stopAtTarget) event.stopPropagation();
        if (!propagationStopped) {
          documentListeners.filter(listener => listener.type === 'click' && !listener.capture).forEach(listener => listener.handler(event));
        }
      },
      escape: () => documentListeners.filter(listener => listener.type === 'keydown').forEach(listener => listener.handler({ key: 'Escape' })),
      enter: target => target.listeners.filter(listener => listener.type === 'pointerenter').forEach(listener => listener.handler({ target })),
      render: () => { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback()); },
    };
  };

  await t.test('repeated native-scroll closes leave normalized social and music DOM untouched', () => {
    const ui = createHarness();
    ui.close();
    ui.closeMusic();
    ui.mutations.length = 0;
    for (let count = 0; count < 20; count += 1) { ui.close(); ui.closeMusic(); }
    assert.deepEqual(ui.mutations, [], 'closed controls must not invalidate attributes, classes or body data on each scroll frame');
    ui.click();
    ui.render();
    ui.close();
    assert.equal(ui.list.hidden, true);
    assert.equal(ui.list.inert, true);
    assert.equal(ui.toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(ui.list.getAttribute('aria-hidden'), 'true');
    ui.click(ui.music.toggle);
    ui.render();
    ui.click(ui.music.links[0]);
    assert.equal(ui.panels[0].hidden, false, 'the service was actually opened before closing');
    ui.closeMusic();
    assert.ok(ui.panels.every(panel => panel.hidden && panel.getAttribute('aria-hidden') === 'true'));
    assert.equal(ui.documentData.spotifyPanelOpen, 'false');
  });

  await t.test('mobile icon groups animate automatically under reduced motion without preference UI or storage access', async () => {
    for (const options of [
      { reducedMotion: true },
      { reducedMotion: true, savedMotion: 'system' },
      { reducedMotion: true, savedMotion: 'full' },
      { reducedMotion: true, savedMotion: 'system', storageBlocked: true },
    ]) {
      for (const name of ['social', 'music']) {
        const ui = createHarness(options);
        const group = name === 'music' ? ui.music : ui;
        ui.click(group.toggle);
        ui.render();
        assert.equal(group.list.classList.contains('is-open'), true);
        ui.click(group.toggle);
        assert.equal(group.list.hidden, false, 'automatic mobile motion must wait for retraction');
        assert.equal(group.list.inert, true);
        const endTime = 1800 + (group.animations.length - 1) * 120;
        assert.ok(group.animations.every(animation => animation.playbackRate === -1 && animation.currentTime === endTime));
        group.animations.slice(0, -1).forEach(animation => animation.finish());
        await settle();
        assert.equal(group.list.hidden, false);
        group.animations.at(-1).finish();
        await settle();
        assert.equal(group.list.hidden, true);
        assert.deepEqual(ui.createdElements, [], 'icon motion adds no new interface');
        assert.deepEqual(ui.addedControls, []);
        assert.deepEqual(ui.storageAccess, [], 'obsolete full/system preference is neither read nor written');
        assert.equal(ui.stored.get('nika-social-icon-motion'), options.savedMotion);
      }
    }
  });

  await t.test('automatic reduced-motion mobile groups resume the same Safari timeline after outside dismissal', async () => {
    for (const name of ['social', 'music']) {
      const ui = createHarness({ reducedMotion: true, savedMotion: 'system', storageBlocked: true, supportsPlaybackRateUpdate: false });
      const group = name === 'music' ? ui.music : ui;
      ui.click(group.toggle);
      ui.render();
      ui.click({}, { stopAtTarget: true });
      assert.equal(group.list.hidden, false);
      assert.ok(group.animations.every(animation => animation.playbackRate === -1));
      group.animations.forEach(animation => { animation.currentTime = 1300; });
      ui.click(group.toggle);
      assert.equal(group.list.inert, false);
      assert.equal(group.toggle.getAttribute('aria-expanded'), 'true');
      assert.ok(group.animations.every(animation => animation.playbackRate === 1 && animation.currentTime === 1300));
      group.animations.forEach(animation => animation.finish());
      await settle();
      assert.equal(group.list.hidden, false, 'stale closing completion cannot hide the resumed mobile rollout');
      assert.deepEqual(ui.storageAccess, []);
      assert.deepEqual(ui.createdElements, []);
    }
  });

  await t.test('full retraction remains visible and inert until every icon finishes', async () => {
    const ui = createHarness();
    ui.click();
    ui.render();
    ui.click();
    assert.equal(ui.list.hidden, false);
    assert.equal(ui.list.classList.contains('is-open'), true);
    assert.equal(ui.list.inert, true);
    assert.equal(ui.listAttributes.get('aria-hidden'), 'true');
    assert.equal(ui.toggle.getAttribute('aria-expanded'), 'false');
    assert.ok(ui.animations.every(animation => animation.currentTime === 2640 && animation.playbackRate === -1));
    ui.animations.slice(0, -1).forEach(animation => animation.finish());
    await settle();
    assert.equal(ui.list.hidden, false, 'the last icon still has to return to the source');
    ui.animations.at(-1).finish();
    await settle();
    assert.equal(ui.list.hidden, true);
    assert.equal(ui.list.classList.contains('is-open'), false);
  });

  await t.test('reopening preserves a partial reversal and ignores its stale completion', async () => {
    const ui = createHarness();
    ui.click();
    ui.render();
    ui.click();
    ui.animations.forEach(animation => { animation.currentTime = 2100; });
    ui.click();
    assert.equal(ui.toggle.getAttribute('aria-expanded'), 'true');
    assert.equal(ui.list.inert, false);
    assert.equal(ui.listAttributes.get('aria-hidden'), 'false');
    assert.ok(ui.animations.every(animation => animation.playbackRate === 1 && animation.currentTime === 2100), 'play must not rewind early icons to zero');
    ui.animations.forEach(animation => animation.finish());
    await settle();
    assert.equal(ui.list.hidden, false);
    assert.equal(ui.list.classList.contains('is-open'), true);
  });

  for (const name of ['social', 'music']) {
    await t.test(`${name} flushes the unhidden reset state before every fresh opening`, () => {
      const ui = createHarness();
      const group = name === 'music' ? ui.music : ui;
      ui.click(group.toggle);
      assert.deepEqual(group.styleFlushes, [{ hidden: false, open: false }]);
      assert.equal(group.list.classList.contains('is-open'), false, 'the first open waits for its frame');
      ui.render();
      if (name === 'music') ui.closeMusic();
      else ui.close();
      ui.click(group.toggle);
      assert.deepEqual(group.styleFlushes, [
        { hidden: false, open: false },
        { hidden: false, open: false },
      ]);
      ui.render();
      assert.equal(group.list.classList.contains('is-open'), true);
    });

    await t.test(`${name} commits a new reset after closing and reopening before the first frame`, () => {
      const ui = createHarness();
      const group = name === 'music' ? ui.music : ui;
      ui.click(group.toggle);
      ui.click(group.toggle);
      assert.equal(group.list.hidden, true);
      ui.click(group.toggle);
      assert.deepEqual(group.styleFlushes, [
        { hidden: false, open: false },
        { hidden: false, open: false },
      ]);
      ui.render();
      assert.equal(group.list.hidden, false);
      assert.equal(group.list.classList.contains('is-open'), true);
      assert.equal(group.toggle.getAttribute('aria-expanded'), 'true');
    });

    await t.test(`${name} retracts until every Safari animation without updatePlaybackRate finishes`, async () => {
      const ui = createHarness({ supportsPlaybackRateUpdate: false });
      const group = name === 'music' ? ui.music : ui;
      assert.ok(group.animations.every(animation => !('updatePlaybackRate' in animation)));
      ui.click(group.toggle);
      ui.render();
      ui.click(group.toggle);
      assert.equal(group.list.hidden, false);
      assert.equal(group.list.inert, true);
      assert.equal(group.toggle.getAttribute('aria-expanded'), 'false');
      const endTime = 1800 + (group.animations.length - 1) * 120;
      assert.ok(group.animations.every(animation => animation.playbackRate === -1 && animation.currentTime === endTime));
      group.animations.slice(0, -1).forEach(animation => animation.finish());
      await settle();
      assert.equal(group.list.hidden, false, 'the last Safari animation must finish before hiding');
      group.animations.at(-1).finish();
      await settle();
      assert.equal(group.list.hidden, true);
    });

    await t.test(`${name} resumes Safari playbackRate animations from the same partial closing time`, async () => {
      const ui = createHarness({ supportsPlaybackRateUpdate: false });
      const group = name === 'music' ? ui.music : ui;
      ui.click(group.toggle);
      ui.render();
      ui.click(group.toggle);
      group.animations.forEach(animation => { animation.currentTime = 1300; });
      ui.click(group.toggle);
      assert.equal(group.list.hidden, false);
      assert.equal(group.list.inert, false);
      assert.equal(group.toggle.getAttribute('aria-expanded'), 'true');
      assert.ok(group.animations.every(animation => animation.playbackRate === 1 && animation.currentTime === 1300));
      assert.equal(group.styleFlushes.length, 1, 'resuming a partial reversal must not restart the reset state');
      group.animations.forEach(animation => animation.finish());
      await settle();
      assert.equal(group.list.hidden, false, 'stale closing completion cannot hide the resumed Safari rollout');
    });
  }

  await t.test('outside clicks retract in capture and repeated clicks do not restart closing', async () => {
    const ui = createHarness();
    ui.click();
    ui.render();
    ui.click({}, { stopAtTarget: true });
    assert.equal(ui.list.hidden, false, 'outside dismissal waits for the return animation');
    assert.equal(ui.list.inert, true);
    assert.equal(ui.toggle.getAttribute('aria-expanded'), 'false');
    assert.ok(ui.animations.every(animation => animation.playbackRate === -1 && animation.playCount === 1));
    ui.animations.forEach(animation => { animation.currentTime = 1400; });
    ui.click({});
    ui.escape();
    assert.equal(ui.list.hidden, false);
    assert.ok(ui.animations.every(animation => animation.currentTime === 1400 && animation.playCount === 1), 'repeat dismissal must preserve the closing timeline');
    ui.animations.forEach(animation => animation.finish());
    await settle();
    assert.equal(ui.list.hidden, true);
  });

  await t.test('internal clicks stay open and Escape uses the same graceful dismissal', async () => {
    const ui = createHarness();
    ui.click({ parent: ui.toggle });
    ui.render();
    ui.click(ui.list);
    ui.click(ui.links[0]);
    ui.click({ parent: ui.links[0] });
    assert.equal(ui.toggle.getAttribute('aria-expanded'), 'true');
    assert.equal(ui.list.inert, false);
    assert.ok(ui.animations.every(animation => animation.playCount === 0));
    ui.escape();
    assert.equal(ui.list.hidden, false);
    assert.equal(ui.list.inert, true);
    assert.ok(ui.animations.every(animation => animation.playbackRate === -1));
    ui.animations.forEach(animation => animation.finish());
    await settle();
    assert.equal(ui.list.hidden, true);
  });

  await t.test('an outside close can reopen before its stale completion', async () => {
    const ui = createHarness({ currentTime: 800 });
    ui.click();
    ui.render();
    ui.click({});
    ui.animations.forEach(animation => { animation.currentTime = 400; });
    ui.click();
    assert.equal(ui.toggle.getAttribute('aria-expanded'), 'true');
    assert.equal(ui.list.inert, false);
    assert.ok(ui.animations.every(animation => animation.playbackRate === 1 && animation.currentTime === 400));
    ui.animations.forEach(animation => animation.finish());
    await settle();
    assert.equal(ui.list.hidden, false);
  });

  await t.test('a close during the opening rollout starts from the current shared time', async () => {
    const ui = createHarness({ currentTime: 450 });
    ui.click();
    ui.render();
    ui.click();
    assert.ok(ui.animations.every(animation => animation.currentTime === 450 && animation.playbackRate === -1));
    ui.close();
    ui.click();
    ui.render();
    await settle();
    assert.equal(ui.list.hidden, false, 'cancelled close promises cannot hide a newer opening');
    assert.equal(ui.toggle.getAttribute('aria-expanded'), 'true');
  });

  await t.test('music repeat toggles reverse and resume the same two-icon timeline', async () => {
    const ui = createHarness();
    ui.click({ parent: ui.music.toggle });
    ui.render();
    assert.equal(ui.music.list.hidden, false);
    assert.equal(ui.music.list.inert, false);
    ui.click(ui.music.toggle);
    assert.equal(ui.music.list.hidden, false);
    assert.equal(ui.music.list.inert, true);
    assert.equal(ui.music.toggle.getAttribute('aria-expanded'), 'false');
    assert.ok(ui.music.animations.every(animation => animation.currentTime === 1920 && animation.playbackRate === -1));
    ui.music.animations.forEach(animation => { animation.currentTime = 1300; });
    ui.click(ui.music.toggle);
    assert.equal(ui.music.list.inert, false);
    assert.equal(ui.music.toggle.getAttribute('aria-expanded'), 'true');
    assert.ok(ui.music.animations.every(animation => animation.currentTime === 1300 && animation.playbackRate === 1));
    ui.music.animations.forEach(animation => animation.finish());
    await settle();
    assert.equal(ui.music.list.hidden, false, 'stale retraction completion cannot hide the reopened picker');
  });

  await t.test('music outside capture reverses once and completes after both icons return', async () => {
    const ui = createHarness();
    ui.click(ui.music.toggle);
    ui.render();
    ui.click({}, { stopAtTarget: true });
    assert.equal(ui.music.list.hidden, false);
    assert.equal(ui.music.list.inert, true);
    ui.music.animations.forEach(animation => { animation.currentTime = 900; });
    ui.click({});
    ui.escape();
    assert.ok(ui.music.animations.every(animation => animation.currentTime === 900 && animation.playCount === 1));
    ui.music.animations[0].finish();
    await settle();
    assert.equal(ui.music.list.hidden, false);
    ui.music.animations[1].finish();
    await settle();
    assert.equal(ui.music.list.hidden, true);
    assert.equal(ui.music.list.classList.contains('is-open'), false);
  });

  await t.test('switching social and music keeps the previous group retracting and inert', async () => {
    const ui = createHarness();
    ui.click(ui.music.toggle);
    ui.render();
    ui.enter(ui.wrap);
    assert.equal(ui.music.list.hidden, false);
    assert.equal(ui.music.list.inert, true);
    ui.click();
    ui.render();
    assert.equal(ui.list.inert, false);
    assert.equal(ui.music.list.hidden, false, 'opening social must not interrupt music retraction');
    ui.music.animations.forEach(animation => { animation.currentTime = 800; });
    ui.enter(ui.music.wrap);
    ui.click(ui.music.toggle);
    assert.equal(ui.music.list.inert, false);
    assert.equal(ui.list.inert, true);
    assert.equal(ui.list.hidden, false);
    assert.ok(ui.music.animations.every(animation => animation.playbackRate === 1 && animation.currentTime === 800));
    ui.animations.forEach(animation => animation.finish());
    await settle();
    assert.equal(ui.list.hidden, true);
    assert.equal(ui.music.list.hidden, false);
  });

  await t.test('each service opens only its lazy iframe while the picker retracts', async () => {
    for (const serviceIndex of [0, 1]) {
      const ui = createHarness();
      assert.ok(ui.panels.every(panel => !panel.iframe.getAttribute('src')));
      ui.click(ui.music.toggle);
      ui.render();
      assert.ok(ui.panels.every(panel => !panel.iframe.getAttribute('src')), 'opening the chooser does not load players');
      ui.click({ parent: ui.music.links[serviceIndex] });
      const selected = ui.panels[serviceIndex];
      assert.equal(ui.music.list.hidden, false);
      assert.equal(ui.music.list.inert, true);
      assert.equal(selected.hidden, false);
      assert.equal(selected.iframe.getAttribute('src'), selected.iframe.dataset.lazySrc);
      assert.equal(ui.panels[1 - serviceIndex].iframe.getAttribute('src'), undefined);
      ui.render();
      assert.equal(selected.classList.contains('is-open'), true);
      assert.equal(ui.documentData.spotifyPanelOpen, 'true');
      ui.click(selected);
      assert.equal(selected.hidden, false, 'clicks inside the active player stay inside');
      ui.music.animations.forEach(animation => animation.finish());
      await settle();
      assert.equal(ui.music.list.hidden, true);
      assert.equal(selected.hidden, false, 'picker completion must not hide the selected lazy player');
      assert.equal(selected.classList.contains('is-open'), true);
      assert.equal(ui.documentData.spotifyPanelOpen, 'true');
      ui.click({}, { stopAtTarget: true });
      assert.equal(selected.hidden, true);
      assert.equal(ui.documentData.spotifyPanelOpen, 'false');
      assert.ok(ui.music.animations.every(animation => animation.playCount === 1));
    }
  });

  await t.test('music without WAAPI closes immediately and desktop retains bubbling outside clicks', () => {
    const unsupported = createHarness({ supported: false });
    unsupported.click(unsupported.music.toggle);
    unsupported.render();
    unsupported.click({}, { stopAtTarget: true });
    assert.equal(unsupported.music.list.hidden, true);
    assert.equal(unsupported.music.list.inert, true);
    const ui = createHarness({ mobile: false });
    ui.click(ui.music.toggle);
    ui.render();
    ui.click({}, { stopAtTarget: true });
    assert.equal(ui.music.list.hidden, false, 'desktop keeps its existing bubble listener');
    ui.click({});
    assert.equal(ui.music.list.hidden, true);
    const service = createHarness({ mobile: false });
    service.click(service.music.toggle);
    service.render();
    service.click(service.music.links[0]);
    assert.equal(service.music.list.hidden, true);
    assert.equal(service.panels[0].hidden, false);
  });

  await t.test('desktop, unsupported WAAPI and an unstarted rollout close immediately', () => {
    for (const options of [{ mobile: false }, { mobile: false, reducedMotion: true, savedMotion: 'full' }, { supported: false }, { currentTime: 0 }]) {
      const ui = createHarness(options);
      ui.click();
      ui.render();
      ui.click();
      assert.equal(ui.list.hidden, true, JSON.stringify(options));
      assert.equal(ui.list.inert, true);
      assert.equal(ui.toggle.getAttribute('aria-expanded'), 'false');
      assert.ok(ui.animations.every(animation => animation.playbackRate === 1));
      assert.deepEqual(ui.storageAccess, []);
      assert.deepEqual(ui.createdElements, []);
    }
    for (const options of [{ mobile: false }, { mobile: false, reducedMotion: true, savedMotion: 'system' }]) {
      const ui = createHarness(options);
      ui.click();
      ui.render();
      ui.click({}, { stopAtTarget: true });
      assert.equal(ui.list.hidden, true, 'outside clicks keep the immediate fallback');
      assert.equal(ui.list.inert, true);
      assert.equal(ui.toggle.getAttribute('aria-expanded'), 'false');
    }
    const beforeFirstFrame = createHarness();
    beforeFirstFrame.click();
    beforeFirstFrame.click();
    beforeFirstFrame.render();
    assert.equal(beforeFirstFrame.list.hidden, true, 'a pending opening frame must not reopen an immediate close');
  });
});

test('header shooting stars use one eligible night layer and stop with their host', async t => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const meteorSource = await readFile(path.join(root, 'assets/js/weather-meteor-scene.js'), 'utf8');
  const declaration = source.match(/  function syncHeaderWeatherShootingStars\(host\) \{[\s\S]*?\n  \}/)[0];
  const initialize = new Function('window', 'document', 'randomBetween', `${meteorSource.replace('export function createMeteorScene', 'function createMeteorScene')}\n${declaration}\nreturn host => { host.__weatherMeteorModules = { createMeteorScene }; return syncHeaderWeatherShootingStars(host); };`);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const createHarness = ({ reduced = false, night = true, hidden = false, empty = false, width = 390, ratio = 0.5 } = {}) => {
    const timers = new Map();
    const animations = [];
    let timerId = 0;
    const media = matches => ({
      matches, listeners: new Set(),
      addEventListener(type, handler) { this.listeners.add(handler); },
      removeEventListener(type, handler) { this.listeners.delete(handler); },
      change(value) { this.matches = value; this.listeners.forEach(handler => handler()); },
    });
    const reducedQuery = media(reduced);
    const rect = (left, top, rectWidth, height) => ({ left, top, right: left + rectWidth, bottom: top + height, width: rectWidth, height });
    const stage = getBoundingClientRect => ({
      isConnected: true, getBoundingClientRect, children: [],
      appendChild(element) { this.children.push(element); element.parentElement = this; },
    });
    const header = stage(() => rect(0, 0, width, 180));
    const previewStage = stage(() => rect(0, 0, width, 78));
    const dropdownStage = stage(() => rect(14, 190, width - 28, 154));
    const dropdownBox = { getBoundingClientRect: () => rect(14, 190, width - 28, 400),
      querySelector: selector => selector === '.weather-header-dropdown__hero' ? dropdownStage : null };
    const layer = dropdown => {
      const result = {
        isConnected: true, night, style: { display: 'block' }, children: [],
        classList: { contains: name => name === 'is-night-sky' && result.night },
        closest: selector => selector === '.weather-header-dropdown' ? (dropdown ? dropdownBox : null)
          : selector === '.weather-header-preview' ? (dropdown ? null : previewStage) : null,
        getBoundingClientRect: dropdown ? dropdownBox.getBoundingClientRect : header.getBoundingClientRect,
        appendChild(element) { this.children.push(element); element.parentElement = this; },
      };
      return result;
    };
    const preview = layer(false);
    const dropdown = layer(true);
    const host = {
      isConnected: true, dataset: { weatherMounted: 'true', weatherExpanded: 'false' },
      shadowRoot: { querySelector: selector => empty ? null : selector.includes('dropdown') ? dropdown : preview },
    };
    const document = {
      hidden, querySelector: () => header,
      createElement() {
        const properties = new Map();
        const element = {
          style: { setProperty: (key, value) => properties.set(key, value) }, properties, attributes: new Map(),
          setAttribute(key, value) { this.attributes.set(key, value); },
          remove() { const list = this.parentElement?.children; const index = list?.indexOf(this); if (index >= 0) list.splice(index, 1); },
          animate(frames, options) {
            let resolve;
            let reject;
            const animation = {
              element: this, frames, options, cancelled: false,
              finished: new Promise((onResolve, onReject) => { resolve = onResolve; reject = onReject; }),
              cancel() { this.cancelled = true; reject(new Error('Cancelled')); }, finish() { resolve(); },
            };
            animations.push(animation);
            return animation;
          },
        };
        return element;
      },
    };
    const sync = initialize({
      innerWidth: width, innerHeight: 700,
      matchMedia: query => { assert.equal(query, '(prefers-reduced-motion: reduce)'); return reducedQuery; },
      setTimeout: (handler, delay) => { timers.set(++timerId, { handler, delay }); return timerId; },
      clearTimeout: id => timers.delete(id),
    }, document, (min, max) => min + (max - min) * ratio);
    return {
      host, preview, dropdown, previewStage, dropdownStage, document, timers, animations, reducedQuery, sync: () => sync(host),
      runTimer() { const [id, timer] = timers.entries().next().value; timers.delete(id); timer.handler(); },
    };
  };

  await t.test('repeated synchronization cannot overlap stars and pauses are randomized in bounds', async () => {
    const ui = createHarness();
    ui.sync();
    ui.sync();
    assert.equal(ui.timers.size, 1);
    const firstDelay = [...ui.timers.values()][0].delay;
    assert.ok(firstDelay >= 4500 && firstDelay <= 9500);
    ui.runTimer();
    assert.equal(ui.previewStage.children.length, 1);
    assert.equal(ui.animations.length, 1);
    assert.ok(ui.animations[0].options.duration >= 260 && ui.animations[0].options.duration <= 780);
    const duration = ui.animations[0].options.duration;
    assert.equal(ui.animations[0].element.properties.get('--shooting-star-duration'), duration.toFixed(2) + 'ms');
    const flare = parseFloat(ui.animations[0].element.properties.get('--shooting-star-flare-size'));
    assert.ok(flare > 4.6 && flare < 8, 'an ordinary meteor keeps a compact halo');
    assert.equal(ui.animations[0].options.easing, 'linear');
    const frames = ui.animations[0].frames;
    const motionFrames = frames.filter(frame => frame.transform);
    assert.deepEqual(motionFrames.map(frame => frame.offset), [0, 1]);
    assert.equal(motionFrames[0].easing, 'linear', 'opacity easing must not change travel speed');
    assert.match(motionFrames[0].transform, /scale\(1\)/);
    assert.match(motionFrames[1].transform, /scale\(1\)/);
    const light = frames.filter(frame => 'opacity' in frame);
    const peak = light[2].opacity;
    assert.ok(peak > 0.4 && peak < 0.8, 'ordinary meteors stay dimmer than a flare');
    assert.deepEqual(light.map(frame => frame.opacity), [0, 0.34 * peak, peak, 0.42 * peak, 0.1 * peak, 0]);
    assert.ok(frames.filter(frame => 'opacity' in frame && frame.offset < 1).every(frame => frame.easing === 'ease-in-out'));
    ui.sync();
    assert.equal(ui.timers.size, 0, 'an active meteor owns the next interval');
    ui.animations[0].finish();
    await settle();
    assert.equal(ui.previewStage.children.length, 0);
    assert.equal(ui.timers.size, 1);
    const nextDelay = [...ui.timers.values()][0].delay;
    assert.ok(nextDelay >= 28000 && nextDelay <= 68000);
    ui.host.__weatherShootingStars.dispose();
  });

  await t.test('all directions stay inside mobile and desktop header or dropdown bounds', () => {
    for (const width of [280, 1440]) {
      for (const inDropdown of [false, true]) {
        for (const expectedAngle of [0, 45, 89.99, 90, 135, 180, 225, 270, 270.01, 315, 359.99]) {
          const ui = createHarness({ width, ratio: expectedAngle / 360 });
          if (inDropdown) {
            ui.preview.night = false;
            ui.host.dataset.weatherExpanded = 'true';
          }
          const layer = inDropdown ? ui.dropdownStage : ui.previewStage;
          const bounds = layer.getBoundingClientRect();
          ui.sync();
          ui.runTimer();
          assert.equal(ui.animations.length, 1, `${width}px, ${expectedAngle}deg`);
          const { element, frames } = ui.animations[0];
          assert.equal(element.parentElement, layer);
          const length = parseFloat(element.properties.get('--shooting-star-length'));
          const originX = bounds.left + parseFloat(element.style.left) + length * 0.9;
          const originY = bounds.top + parseFloat(element.style.top) + 11;
          for (const frame of frames.filter(keyframe => keyframe.transform)) {
            const [, x, y, angle, scale] = frame.transform.match(/translate3d\(([-\d.]+)px, ([-\d.]+)px, 0\) rotate\(([-\d.]+)deg\) scale\(([-\d.]+)\)/);
            assert.equal(Number(angle), expectedAngle);
            const radians = Number(angle) * Math.PI / 180;
            for (const localX of [Math.min(-0.9 * length, -11), Math.max(0.1 * length, 11)]) {
              for (const localY of [-11, 11]) {
                const px = originX + Number(x) + (localX * Math.cos(radians) - localY * Math.sin(radians)) * Number(scale);
                const py = originY + Number(y) + (localX * Math.sin(radians) + localY * Math.cos(radians)) * Number(scale);
                assert.ok(px >= bounds.left + 5.9 && px <= bounds.right - 5.9 && py >= bounds.top + 5.9 && py <= bounds.bottom - 5.9, `${width}px, ${angle}deg: ${px}, ${py}`);
              }
            }
          }
          ui.host.__weatherShootingStars.dispose();
        }
      }
    }
  });

  await t.test('each night surface puts the meteor ahead of the celestial disks', async () => {
    for (const inDropdown of [false, true]) {
      for (const ratio of [0.1, 0.7]) {
        const ui = createHarness({ ratio });
        if (inDropdown) {
          ui.preview.night = false;
          ui.host.dataset.weatherExpanded = 'true';
        }
        const gate = inDropdown ? ui.dropdown : ui.preview;
        const target = inDropdown ? ui.dropdownStage : ui.previewStage;
        ui.sync();
        ui.runTimer();
        assert.equal(ui.animations.length, 1);
        const meteor = ui.animations[0].element;
        assert.equal(meteor.parentElement, target);
        assert.equal(meteor.attributes.get('data-weather-meteor-depth'), 'front');
        assert.ok(meteor.className.includes('--foreground'));
        assert.equal(ui.preview.children.length + ui.dropdown.children.length
          + ui.previewStage.children.length + ui.dropdownStage.children.length, 1);
        ui.sync();
        assert.equal(ui.timers.size, 0);
        gate.night = false;
        ui.sync();
        await settle();
        assert.equal(ui.animations[0].cancelled, true);
        assert.equal(target.children.length, 0, 'loss of the original night gate cancels foreground too');
        assert.equal(ui.timers.size, 0);
        ui.host.__weatherShootingStars.dispose();
      }
    }
  });

  await t.test('heads, trails and haloes vary with apparent brightness while strong bursts stay rare', () => {
    const ranks = [0.08, 0.4, 0.75, 0.95, 0.98, 0.995];
    const samples = ranks.map(ratio => {
      const ui = createHarness({ ratio });
      ui.sync();
      ui.runTimer();
      const properties = ui.animations[0].element.properties;
      const read = name => parseFloat(properties.get('--shooting-star-' + name));
      const sample = ['head-long', 'head-short', 'trail-width', 'flare-size', 'flash', 'length'].map(read);
      ui.host.__weatherShootingStars.dispose();
      return sample;
    });
    for (const index of [0, 1, 2, 3]) {
      assert.equal(new Set(samples.map(sample => sample[index])).size, ranks.length);
      assert.ok(samples.every((sample, row) => row === 0 || sample[index] > samples[row - 1][index]));
    }
    assert.equal(samples.filter(([, , , , flash]) => flash > 0.7).length, 1);
    assert.ok(samples[0][2] < 1 && samples.at(-1)[2] > 2.8);
    assert.ok(samples[0][3] < 5 && samples.at(-1)[3] < 16);
    assert.ok(new Set(samples.map(([, , , , , length]) => length)).size > 3);
  });

  await t.test('the head and trail have one short bloom, not repeated flashing', () => {
    const css = meteorSource.slice(meteorSource.indexOf('.weather-header-shooting-star {'), meteorSource.indexOf('\n`;'));
    assert.doesNotMatch(css, /infinite|alternate/);
    assert.match(css, /animation: weatherShootingStarGlint var\(--shooting-star-duration, 520ms\) linear both/);
    assert.match(css, /animation: weatherShootingStarTrail var\(--shooting-star-duration, 520ms\) linear both/);
    assert.match(css, /38% \{ opacity: var\(--shooting-star-flash, 0\.25\)/);
    assert.match(css, /52% \{ opacity: 0;/);
    assert.match(css, /\.weather-header-shooting-star--foreground \{\s*z-index: 11 !important;/);
  });

  await t.test('replacing a foreground stage cancels its detached meteor before scheduling another', async () => {
    const ui = createHarness({ ratio: 0.1 });
    ui.sync();
    ui.runTimer();
    assert.equal(ui.previewStage.children.length, 1);
    ui.animations[0].element.isConnected = false;
    ui.sync();
    await settle();
    assert.equal(ui.animations[0].cancelled, true);
    assert.equal(ui.previewStage.children.length, 0);
    assert.equal(ui.timers.size, 1, 'the old completion callback cannot add a second timer');
    ui.host.__weatherShootingStars.dispose();
  });

  await t.test('day, hidden pages and missing layers never spawn', () => {
    for (const options of [{ night: false }, { hidden: true }, { empty: true }]) {
      const ui = createHarness(options);
      ui.sync();
      assert.equal(ui.timers.size, 0, JSON.stringify(options));
      assert.equal(ui.animations.length, 0);
      ui.host.__weatherShootingStars.dispose();
    }
  });

  await t.test('night shooting stars run at full duration regardless of system motion preference', async () => {
    for (const width of [280, 1440]) {
      const ui = createHarness({ reduced: true, width });
      ui.sync();
      assert.equal(ui.timers.size, 1);
      ui.runTimer();
      assert.equal(ui.previewStage.children.length, 1);
      assert.ok(ui.animations[0].options.duration >= 260 && ui.animations[0].options.duration <= 780);
      ui.reducedQuery.change(false);
      ui.reducedQuery.change(true);
      assert.equal(ui.animations[0].cancelled, false, 'changing the system preference cannot interrupt a star');
      assert.equal(ui.reducedQuery.listeners.size, 0);
      ui.host.__weatherShootingStars.dispose();
      await settle();
      assert.equal(ui.previewStage.children.length, 0);
      assert.equal(ui.timers.size, 0);
    }
  });

  await t.test('day, hidden pages and unmount cancel active stars without rescheduling', async () => {
    for (const state of ['day', 'hidden', 'disconnected', 'unmounted', 'dispose']) {
      const ui = createHarness();
      ui.sync();
      ui.runTimer();
      const controller = ui.host.__weatherShootingStars;
      if (state === 'day') ui.preview.night = false;
      if (state === 'hidden') ui.document.hidden = true;
      if (state === 'disconnected') ui.host.isConnected = false;
      if (state === 'unmounted') ui.host.dataset.weatherMounted = 'false';
      if (state === 'dispose') controller.dispose();
      else ui.sync();
      await settle();
      assert.equal(ui.animations[0].cancelled, true, state);
      assert.equal(ui.previewStage.children.length, 0);
      assert.equal(ui.timers.size, 0, 'cancelled animation completion cannot restart the scheduler');
      controller.dispose();
      assert.equal(ui.reducedQuery.listeners.size, 0);
    }
  });

  await t.test('open dropdown eligibility and lifecycle changes cancel stale animation callbacks', async () => {
    const ui = createHarness({ ratio: 0.9 });
    ui.host.dataset.weatherExpanded = 'true';
    ui.sync();
    ui.runTimer();
    assert.equal(ui.dropdownStage.children.length, 1);
    assert.equal(ui.previewStage.children.length, 0);
    ui.host.dataset.weatherExpanded = 'false';
    ui.sync();
    assert.equal(ui.animations[0].cancelled, true);
    await settle();
    assert.equal(ui.timers.size, 1, 'only the replacement timer survives cancellation');
    ui.runTimer();
    assert.equal(ui.previewStage.children.length, 1);
    ui.reducedQuery.change(true);
    await settle();
    assert.equal(ui.timers.size, 0);
    assert.equal(ui.previewStage.children.length, 1, 'system motion preference no longer changes eligibility');
    ui.reducedQuery.change(false);
    assert.equal(ui.animations[1].cancelled, false);
    ui.animations[1].finish();
    await settle();
    assert.equal(ui.timers.size, 1);
    ui.host.__weatherShootingStars.dispose();
    await settle();
    assert.equal(ui.timers.size, 0);
    assert.equal(ui.reducedQuery.listeners.size, 0);
  });
});

test('language switching keeps the current published page, query and section', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const routes = source.match(/  const LOCALIZED_ROUTES = new Set\(\[[\s\S]*?\n  \]\);/)[0];
  const functions = source.slice(source.indexOf('  function getLocalizedRoute('), source.indexOf('  function createHeaderMarkup('));
  const languages = ['de', 'en', 'ru', 'uk'];
  const build = runInNewContext(`${routes}\n${functions}\nbuildLanguageUrl`, { URL, SUPPORTED_LANGS: languages });

  for (const sourceLang of languages) {
    const files = await readdir(path.join(root, sourceLang), { recursive: true });
    const pages = files.filter(file => file.endsWith('.html')).map(file => file.split(path.sep).join('/'));
    const cases = new Map([['', ''], ['blog', 'blog/blog.html'], ['blog/index.html', 'blog/blog.html'], ['unknown', 'index.html']]);
    for (const file of pages) {
      cases.set(file, file);
      const clean = file.slice(0, -'.html'.length);
      cases.set(clean, clean);
    }
    for (const [currentRoute, expected] of cases) {
      const currentUrl = new URL(`https://hundesalon-nika.com/${sourceLang}/${currentRoute}?ref=test#section`);
      const context = {
        currentUrl, currentRoute, langIndex: 0,
        pathParts: currentUrl.pathname.split('/').filter(Boolean),
        hasTrailingSlash: currentUrl.pathname.endsWith('/'),
      };
      for (const lang of languages) {
        assert.equal(build(context, lang), `https://hundesalon-nika.com/${lang}/${expected}?ref=test#section`);
      }
    }
  }
});

test('localized burger menus expose promotions while keeping booking in the header', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const copyDeclaration = source.match(/  const HEADER_COPY = \{[\s\S]*?\n  \};/)[0];
  const rendererDeclaration = source.match(/  function createHeaderMarkup\(context\) \{[\s\S]*?\n  \}/)[0];
  const previewOrigin = 'http://127.0.0.1:5502';
  const location = { origin: previewOrigin };
  const dataset = { disabledSections: '' };
  const { copy, renderHeader } = runInNewContext(`${copyDeclaration}\n${rendererDeclaration}\n({ copy: HEADER_COPY, renderHeader: createHeaderMarkup });`, {
    WEATHER_WIDGET_ASSET_VERSION: 'test',
    window: { location }, document: { documentElement: { dataset } },
  });

  for (const [locale, promotionsLabel] of Object.entries({ ru: 'АКЦИИ', uk: 'АКЦІЇ', de: 'AKTIONEN', en: 'PROMOTIONS' })) {
    for (const currentRoute of ['index.html', 'blog/blog.html']) {
      const context = {
        currentLang: locale, pageLang: locale, currentRoute, copy: copy[locale],
        mediaLibraryCopy: { mediaLibrary: 'Media' }, menuA11y: { openMenu: 'Menu', expandGallery: 'Gallery' },
        weatherWidgetCopy: { ariaLabel: 'Weather' },
      };
      delete dataset.disabledSections;
      assert.doesNotMatch(renderHeader(context), /class="mobile-nav-link--promotions"/);
      dataset.disabledSections = '';
      const markup = renderHeader(context);
      const mobileNav = markup.match(/<nav id="mobile-nav"[^>]*>([\s\S]*?)<\/nav>/)[1];
      const mobileNavContent = mobileNav.match(/^\s*<div class="mobile-nav__content">([\s\S]*)<\/div>\s*$/)?.[1];
      assert.ok(mobileNavContent, 'all menu content scrolls inside the stationary outer panel');
      const header = markup.match(/<header class="header">([\s\S]*?)<\/header>/)[1];
      const prefix = currentRoute.startsWith('blog/') ? '../' : '';
      const logo = header.match(/<div class="logo">\s*<a ([^>]+)>/)?.[1];
      assert.equal(logo?.match(/\bhref="([^"]+)"/)?.[1], prefix || './', 'the logo uses the locale homepage');
      assert.ok(copy[locale].home, 'the home label is localized');
      assert.equal(logo.match(/\baria-label="([^"]+)"/)?.[1], `HUNDESALON_NIKA · ${copy[locale].home}`);
      assert.ok(header.includes(`src="${prefix}../assets/images/brand/logo-ui.webp"`), 'the logo asset resolves from this depth');
      const promotion = mobileNavContent.match(/<a href="([^"]*promotions\.html)"([^>]*)>([\s\S]*?)<\/a>/);
      assert.ok(promotion, `${locale}/${currentRoute}: promotions link exists`);
      assert.equal(promotion[1], `${prefix}promotions.html`, 'promotion keeps the localized destination');
      assert.match(promotion[2], /\bmobile-nav-link--promotions\b/);
      const promotionLabel = promotion[3].match(/<span>([^<]*)<\/span>/)?.[1];
      assert.equal(promotionLabel, promotionsLabel, 'localized label is retained in its text span');
      assert.match(promotion[3], /<img[^>]*src="[^"]*\/icons\/clash-royale\.png"[^>]*alt=""[^>]*aria-hidden="true"/);
      const destinations = [...mobileNavContent.matchAll(/<a href="([^"]+)"/g)].map(item => item[1]);
      assert.deepEqual(destinations.slice(0, 7), [
        'nashi-uslugi.html', 'prays-list.html', 'shop.html', 'kontakty.html',
        'galereya.html', 'do-i-posle.html', 'promotions.html',
      ].map(route => `${prefix}${route}`), 'services and results precede the central promotion');
      assert.deepEqual(destinations.slice(7), [
        'o-nas.html', 'vvedenie.html', 'social.html', 'reyting.html',
        'blog/blog.html', 'partnerstvo.html', 'documents.html',
      ].map(route => `${prefix}${route}`), 'localized lower rows follow the requested left/right pairs');
      assert.equal(destinations.length, 14, 'all locales expose the same complete menu');
      const socialMenu = mobileNavContent.match(/<a href="[^"]*social\.html"[^>]*>([^<]+)<\/a>/);
      assert.equal(socialMenu[1], copy[locale].socialsMenu, 'navigation uses its compact localized social label');
      assert.doesNotMatch(mobileNav, /onlayn-bronirovanie\.html/);
      assert.ok(header.includes(`href="${prefix}onlayn-bronirovanie.html" class="header-online-btn online-order-pill"`), `${locale}/${currentRoute}: header booking remains available`);
      assert.ok(header.includes(`>${copy[locale].booking}</span></a>`));

      location.origin = 'https://hundesalon-nika.com';
      const canonicalMenu = renderHeader(context).match(/<nav id="mobile-nav"[^>]*>([\s\S]*?)<\/nav>/)[1];
      location.origin = previewOrigin;
      assert.deepEqual([...canonicalMenu.matchAll(/<a href="([^"]+)"/g)].map(item => item[1]), [
        'nashi-uslugi', 'prays-list', 'shop', 'kontakty', 'galereya', 'do-i-posle', 'promotions',
        'o-nas', 'vvedenie', 'social', 'reyting', 'blog/blog', 'partnerstvo', 'documents',
      ].map(route => `${prefix}${route}`), `${locale}/${currentRoute}: each live menu target is directly canonical`);
    }
    const socialPage = await readFile(path.join(root, locale, 'social.html'), 'utf8');
    assert.doesNotMatch(socialPage, /id="promotions"|data-promotion-id/);
  }
});

test('burger menu restores its invoker after pointer or keyboard Escape without stealing navigation focus', async t => {
  const source = await readFile(path.join(root, 'assets/js/main.js'), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  const block = ast.body
    .filter(node => node.expression?.callee?.property?.name === 'addEventListener'
      && node.expression.arguments[0]?.value === 'DOMContentLoaded')
    .flatMap(node => node.expression.arguments[1]?.body?.body || [])
    .find(node => node.type === 'IfStatement' && source.slice(node.test.start, node.test.end) === 'burger && mobileNav && overlay');
  assert.ok(block, 'execute the actual burger initialization and event handlers');

  const createHarness = () => {
    const document = new globalThis.EventTarget();
    const frames = [], timers = [];
    class MenuElement extends globalThis.EventTarget {
      constructor(name) {
        super();
        this.name = name;
        this.children = [];
        this.dataset = {};
        this.scrollTop = 0;
        this.attributes = new Map();
        this.focusCalls = [];
        this.style = { setProperty() {}, top: '' };
        const classes = new Set();
        this.classList = {
          add: value => classes.add(value), remove: value => classes.delete(value),
          contains: value => classes.has(value),
          toggle: (value, active) => active ? classes.add(value) : classes.delete(value),
        };
      }
      setAttribute(name, value) { this.attributes.set(name, String(value)); }
      getAttribute(name) { return this.attributes.get(name); }
      appendChild(child) { this.children.push(child); return child; }
      querySelectorAll() { return this.children; }
      querySelector() { return this.children[0] || null; }
      closest(selector) { return selector === 'a[href]' && this.attributes.has('href') ? this : null; }
      contains(element) { return element === this || this.children.includes(element); }
      getBoundingClientRect() { return { bottom: 80 }; }
      focus(options) {
        this.focusCalls.push(options);
        if (this !== document.body) document.activeElement = this;
      }
      get inert() { return this.isInert || false; }
      set inert(value) {
        this.isInert = value;
        if (value && this.contains(document.activeElement)) document.activeElement = document.body;
      }
    }
    document.createElement = tag => new MenuElement(tag);
    document.body = new MenuElement('body');
    document.activeElement = document.body;
    document.documentElement = { scrollTop: 0 };
    const burger = new MenuElement('burger'), mobileNav = new MenuElement('menu');
    const overlay = new MenuElement('overlay'), scrollRoot = new MenuElement('scroll');
    const firstLink = new MenuElement('first-link'), header = new MenuElement('header');
    firstLink.setAttribute('href', '/ru/kontakty.html');
    mobileNav.children.push(firstLink);
    burger.closest = () => header;
    const requestAnimationFrame = callback => frames.push(callback);
    const window = Object.assign(new globalThis.EventTarget(), {
      innerWidth: 375, innerHeight: 800, scrollY: 0, requestAnimationFrame,
      setTimeout: callback => timers.push(callback),
      clearTimeout: id => { timers[id - 1] = null; },
    });
    runInNewContext(source.slice(block.start, block.end), {
      document, window, HTMLElement: MenuElement, Element: MenuElement, burger, mobileNav, overlay,
      scrollRoot, mobileNavScroll: new MenuElement('menu-scroll'), mobileNavScrollbar: null,
      getVisibleHeaderBottom: () => 80, requestAnimationFrame,
      menuA11y: { openMenu: 'Open menu', closeMenu: 'Close menu' },
    });
    const flush = () => {
      while (frames.length) frames.shift()();
      while (timers.length) timers.shift()?.();
    };
    const open = () => {
      // A pointer click deliberately does not focus the button, as in Safari.
      burger.dispatchEvent(new Event('click'));
      flush();
      assert.equal(document.activeElement.name, 'first-link');
      assert.equal(mobileNav.inert, false);
    };
    const escape = () => {
      const event = new Event('keydown');
      Object.defineProperty(event, 'key', { value: 'Escape' });
      document.dispatchEvent(event);
      flush();
      assert.equal(mobileNav.inert, true);
      assert.equal(burger.getAttribute('aria-expanded'), 'false');
    };
    return { document, burger, mobileNav, firstLink, open, escape, flush };
  };

  for (const activation of ['pointer', 'keyboard']) {
    await t.test(`${activation} opening returns focus to the burger after Escape`, () => {
      const ui = createHarness();
      if (activation === 'keyboard') ui.burger.focus();
      ui.open();
      ui.escape();
      assert.equal(ui.document.activeElement.name, 'burger');
      assert.equal(ui.burger.focusCalls.at(-1).preventScroll, true);
    });
  }
  await t.test('link activation keeps restoreFocus false while closing the inert menu', () => {
    const ui = createHarness();
    ui.open();
    const event = new Event('click');
    Object.defineProperty(event, 'target', { value: ui.firstLink });
    ui.mobileNav.dispatchEvent(event);
    ui.flush();
    assert.equal(ui.mobileNav.inert, true);
    assert.equal(ui.burger.focusCalls.length, 0, 'native navigation must not be interrupted by returning to the opener');
    assert.equal(ui.document.activeElement.name, 'body');
  });
});

test('legacy promotions bookmarks preserve locale and do not reopen a hidden section', async () => {
  const source = await readFile(path.join(root, 'assets/js/social-page.js'), 'utf8');
  const handler = source.match(/const openLegacyPromotions = \(\) => \{[\s\S]*?\n  \};/)[0];
  for (const lang of ['de','en','ru','uk']) {
    for (const extension of ['', '.html']) {
      for (const disabledSections of [undefined, 'reviews promotions', '']) {
        let next, replaced;
        const href = `https://hundesalon-nika.com/${lang}/social${extension}?source=old#promotions`;
        const window = { location: { href, replace: url => { next = url; } }, history: { replaceState: (_s,_t,url) => { replaced = url; } } };
        runInNewContext(handler + '\nopenLegacyPromotions()', { URL, window, document: { documentElement: { dataset: { disabledSections } } } });
        if (disabledSections === '') assert.equal(next, href.replace('/social','/promotions').replace('#promotions',''));
        else {
          assert.equal(next, undefined);
          assert.equal(replaced, href.replace('#promotions',''));
        }
      }
    }
  }
});

test('static preview 501 uses local Functions fallback without reporting false success', async () => {
  const source = await readFile(path.join(root, 'assets/js/page-modules.js'), 'utf8');
  const body = source.match(/const submitSendmailForm = async \(form, submitBtn\) => \{([\s\S]*?)\n  \};/)[1];
  const classes = new Set();
  const status = { classList: { add: value => classes.add(value), contains: value => classes.has(value) }, setAttribute() {}, focus() {} };
  const calls = [];
  const form = { querySelectorAll: () => [], appendChild() {}, reset() { assert.fail('must preserve unsaved data'); } };
  const button = { textContent: 'Save', disabled: false };
  const run = new Function('document', 'window', 'formCopy', 'pageLang', 'getSendmailEndpoints', 'getLocalCloudflareSendmailUrl', 'getLocalCloudflarePageUrl', 'LOCAL_SENDMAIL_PROBE_TIMEOUT_MS', 'FormData', 'fetch', `return async (form, submitBtn) => {${body}}`)(
    { createElement: () => status },
    { AbortController, setTimeout, clearTimeout, requestAnimationFrame: callback => callback() },
    { sending: { ru: 'sending' }, localFunctionsRequired: { ru: url => `not saved: ${url}` } },
    'ru', () => ['/sendmail', 'http://127.0.0.1:8788/sendmail'], () => 'http://127.0.0.1:8788/sendmail', () => 'http://127.0.0.1:8788/ru/prays-list.html', 4500,
    class { delete() {} },
    async endpoint => {
      calls.push(endpoint);
      if (calls.length === 1) return { status: 501, ok: false, json: async () => { throw new Error('HTML'); } };
      throw new Error('local Functions not running');
    }
  );
  assert.equal(await run(form, button), false);
  assert.equal(calls.length, 2);
  assert.match(status.textContent, /not saved: http:\/\/127.0.0.1:8788/);
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, 'Save');
});

test('full care clears included extras and restores their availability after switching', async () => {
  const source = await readFile(path.join(root, 'assets/js/price-page.js'), 'utf8');
  const body = source.match(/const syncIncludedAdditionalServices = \(additionalServices, selectedPrimaryServices\) => \{([\s\S]*?)\n  \};/)[1];
  const services = Array.from({ length: 6 }, (_, index) => ({ id: String(index), index }));
  const options = services.map(service => {
    const input = { value: service.id, checked: true, disabled: false };
    return { hidden: false, input, querySelector: () => input };
  });
  const hint = { textContent: '' };
  const sync = new Function('modalAdditionalServiceOptions', 'modalAdditionalServiceHint', 'locale', 'NAIL_TRIM_SERVICE_INDEXES', 'DESHEDDING_ADDITIONAL_SERVICE_INDEX', 'additionalServices', 'selectedPrimaryServices', body);
  const run = primary => sync({ querySelectorAll: () => options }, hint, { fullCareIncludedHint: 'included', additionalServicesHint: 'optional' }, new Set([0]), 5, services, primary);
  run([{ key: 'full-groom', includesNailTrim: true }]);
  for (const index of [0, 4, 5]) {
    assert.equal(options[index].hidden, true);
    assert.equal(options[index].input.disabled, true);
    assert.equal(options[index].input.checked, false);
  }
  for (const index of [1, 2, 3]) assert.equal(options[index].input.checked, true);
  assert.equal(hint.textContent, 'included');
  run([]);
  assert.ok(options.every(option => !option.hidden && !option.input.disabled));
  assert.equal(options[4].input.checked, false, 'do not silently re-add a paid extra');
  assert.equal(hint.textContent, 'optional');
});

test('booking title remains readable inside narrow viewports', async () => {
  const styles = await readFile(path.join(root, 'assets/css/page-modules.css'), 'utf8');

  assert.match(styles, /\.booking-container \.booking-title \{[\s\S]*?max-width: 100%/);
  assert.match(styles, /\.booking-container \.booking-title \{[\s\S]*?overflow-wrap: anywhere/);
  assert.match(styles, /@media \(width <= 480px\) \{[\s\S]*?font-size: clamp\(1\.35rem, 6\.4vw, 1\.7rem\)/);
});

test('analytics ignores malformed Microsoft Clarity project IDs', async () => {
  const source = await readFile(path.join(root, 'assets/js/analytics.js'), 'utf8');
  const env = await readFile(path.join(root, 'config/env.js'), 'utf8');

  assert.match(source, /const isClarityProjectId = value => \/\^\[a-z0-9\]\{6,24\}\$\/i/);
  assert.match(source, /if \(!isClarityProjectId\(id\) \|\| window\.__hundesalonClarityReady\)/);
  assert.match(env, /export const MS_CLARITY_ID = ''/);
  assert.doesNotMatch(env, /efbb2b19-7440-48bf-bc3a-166725c69d1b/);
});

async function headerGeoRequestHarness({ secure = true, available = true, aborted = false } = {}) {
  const declarations = await solarShellDeclarations(['hasValidHeaderWeatherCoordinates', 'resolveHeaderWeatherBrowserGeoCoords']);
  const calls = [], statuses = [], watches = [];
  const geolocation = {
    getCurrentPosition(success, error, options) { calls.push({ success, error, options }); },
    watchPosition() { watches.push('watch'); },
  };
  const now = Date.parse('2026-11-08T12:00:00Z');
  const resolve = new Function('navigator', 'window', 'Date', 'HEADER_WEATHER_GEO_TIMEOUT',
    `${declarations}; return resolveHeaderWeatherBrowserGeoCoords;`)(
    { geolocation: available ? geolocation : null }, { isSecureContext: secure }, { now: () => now }, 12000
  );
  const controller = new AbortController();
  if (aborted) controller.abort();
  const result = resolve({ signal: controller.signal, onStatus: value => statuses.push(value) });
  const point = { coords: { latitude: 51.681212, longitude: 7.820555, accuracy: 3 }, timestamp: now };
  return { calls, statuses, watches, result, controller, point, now };
}

test('geolocation leaves the permission prompt to the browser and never starts a watch', async () => {
  const h = await headerGeoRequestHarness();
  assert.deepEqual(h.statuses, ['pending']);
  assert.deepEqual(h.calls[0].options, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
  h.calls[0].success(h.point);
  assert.deepEqual(await h.result, { latitude: 51.68, longitude: 7.82, source: 'gps', updatedAt: h.now });
  assert.equal(h.calls.length, 1);
  assert.equal(h.watches.length, 0);
});

test('geolocation preserves fix time in milliseconds for both browser timestamp units', async () => {
  for (const scale of [1, 1000]) {
    const h = await headerGeoRequestHarness();
    h.calls[0].success({ ...h.point, timestamp: (h.now - 1000) * scale });
    assert.equal((await h.result).updatedAt, h.now - 1000);
  }
});

test('geolocation rejects expired, future and missing timestamps without another request', async () => {
  for (const offset of [-300001, 60001, NaN]) {
    const h = await headerGeoRequestHarness();
    h.calls[0].success({ ...h.point, timestamp: h.now + offset });
    assert.equal(await h.result, null);
    assert.deepEqual(h.statuses, ['pending', 'unavailable']);
    assert.equal(h.calls.length, 1);
    assert.equal(h.watches.length, 0);
  }
});

test('geolocation rejects invalid values instead of refining with a tracking request', async () => {
  for (const latitude of [null, 91, '51.34', NaN]) {
    const h = await headerGeoRequestHarness();
    h.calls[0].success({ ...h.point, coords: { latitude, longitude: 7 } });
    h.calls[0].success(h.point);
    assert.equal(await h.result, null);
    assert.equal(h.watches.length, 0);
  }
});

test('geolocation still returns a rounded coarse fix without a background watch', async () => {
  const h = await headerGeoRequestHarness();
  h.calls[0].success({ ...h.point, coords: { ...h.point.coords, accuracy: 1700 } });
  assert.equal((await h.result).longitude, 7.82);
  assert.equal(h.watches.length, 0);
  assert.deepEqual(h.statuses, ['pending', 'none']);
});

test('geolocation abort ignores a late callback and pre-abort avoids the native call', async () => {
  const h = await headerGeoRequestHarness();
  h.controller.abort();
  h.calls[0].success(h.point);
  h.calls[0].error({ code: 1 });
  assert.equal(await h.result, null);
  assert.deepEqual(h.statuses, ['pending']);
  const cancelled = await headerGeoRequestHarness({ aborted: true });
  assert.equal(await cancelled.result, null);
  assert.equal(cancelled.calls.length, 0);
});

test('geolocation does not prompt in an insecure or unsupported browser', async () => {
  for (const config of [{ secure: false }, { available: false }]) {
    const h = await headerGeoRequestHarness(config);
    assert.equal(await h.result, null);
    assert.equal(h.calls.length, 0);
    assert.deepEqual(h.statuses, ['unsupported']);
  }
});

test('one request per consent, even for native timeouts and permission denial', async () => {
  for (const [code, status] of [[1, 'denied'], [2, 'unavailable'], [3, 'timeout']]) {
    const h = await headerGeoRequestHarness();
    h.calls[0].error({ code });
    h.calls[0].success(h.point);
    assert.equal(await h.result, null);
    assert.deepEqual(h.statuses, ['pending', status]);
    assert.equal(h.calls.length, 1);
    assert.equal(h.watches.length, 0);
  }
});

test('weather coordinates distinguish a real zero point from missing or invalid input worldwide', async () => {
  const declarations = await solarShellDeclarations(['hasValidHeaderWeatherCoordinates', 'parseHeaderWeatherCoordinates']);
  const api = new Function(`${declarations}; return { valid: hasValidHeaderWeatherCoordinates, parse: parseHeaderWeatherCoordinates };`)();
  for (const [latitude, longitude] of [[0, 0], [90, 180], [-90, -180], [0, 179.999], ['0', '0']]) {
    assert.equal(api.valid(latitude, longitude), true, `${latitude},${longitude}`);
  }
  for (const value of [null, undefined, '', ' ', true, false, {}, NaN, Infinity]) {
    assert.equal(api.valid(value, 0), false);
    assert.equal(api.valid(0, value), false);
  }
  assert.equal(api.valid(90.001, 0), false);
  assert.equal(api.valid(0, -180.001), false);
  assert.deepEqual(api.parse('0,0'), { latitude: 0, longitude: 0 });
  assert.equal(api.parse(',0'), null);
});

test('selected weather timezone supersedes the previous city and never uses the computer timezone', async () => {
  const declarations = await solarShellDeclarations(['normalizeHeaderWeatherTimeZone', 'resolveHeaderWeatherTimeZone']);
  const resolve = new Function('window', 'getHeaderWeatherNowMs', `${declarations}; return resolveHeaderWeatherTimeZone;`)(
    { Intl }, () => Date.parse('2026-11-07T10:00:00Z'));
  const host = { __weatherTimeZone: 'Europe/Berlin', __weatherCurrentMeta: { timezone: 'Australia/Sydney' },
    __weatherWidgetInstance: { getState: () => ({ weather: { location: { tz_id: 'Asia/Tokyo' } } }) } };
  assert.equal(resolve(host, { timezone: 'America/New_York' }), 'Asia/Tokyo');
  for (const timeZone of ['Pacific/Kiritimati', 'Pacific/Chatham', 'Asia/Kathmandu', 'Etc/GMT+12']) {
    host.__weatherWidgetInstance.getState = () => ({ weather: { location: { tz_id: timeZone } } });
    assert.equal(resolve(host), timeZone);
  }
  assert.equal(resolve({}, { timezone: 'Bad/Zone' }), 'UTC', 'unknown metadata must not invent a Berlin location');
});

test('named geocoding validates provider fields before conversion and retries a missing result', async () => {
  const declarations = await solarShellDeclarations(['hasValidHeaderWeatherCoordinates', 'resolveHeaderWeatherLocationMeta']);
  const cache = new Map(), queries = [];
  let validResponse = true;
  const resolve = new Function('deps', `const { normalizeHeaderWeatherLocationKey, headerWeatherLocationCache,
    parseHeaderWeatherCoordinates, document, window, HEADER_WEATHER_GEOCODE_ENDPOINT, fetch, URL,
    normalizeHeaderWeatherGermanStateLabel, normalizeHeaderWeatherTimeZone, HEADER_WEATHER_LOCATION_CACHE_TTL } = deps;
    ${declarations}; return resolveHeaderWeatherLocationMeta;`)({
    normalizeHeaderWeatherLocationKey: value => value.trim().toLowerCase(), headerWeatherLocationCache: cache,
    parseHeaderWeatherCoordinates: () => null, document: { documentElement: { lang: 'ru' } }, URL,
    window: { location: { origin: 'https://preview.invalid' } },
    HEADER_WEATHER_GEOCODE_ENDPOINT: '/api/weather?forecast_contract=four-day-v3&lookup=places',
    fetch: async url => {
      assert.equal(new URL(url).origin, 'https://preview.invalid');
      assert.equal(new URL(url).searchParams.get('lookup'), 'places');
      const language = new URL(url).searchParams.get('language'); queries.push(language);
      const result = validResponse && language === 'en'
        ? { latitude: 0, longitude: 0, name: 'Ocean point', timezone: 'Etc/GMT' }
        : { latitude: null, longitude: '', name: 'Invalid point' };
      return { ok: true, json: async () => ({ results: [result] }) };
    },
    normalizeHeaderWeatherGermanStateLabel: value => value,
    normalizeHeaderWeatherTimeZone: value => value || null, HEADER_WEATHER_LOCATION_CACHE_TTL: 60000,
  });
  const point = await resolve('Ocean point');
  assert.equal(point.latitude, 0);
  assert.equal(point.longitude, 0);
  assert.equal(point.timezone, 'Etc/GMT');
  assert.deepEqual(queries, ['ru', 'en']);
  validResponse = false;
  assert.equal(await resolve('Another point'), null);
  assert.equal(cache.has('another point'), false, 'an unavailable result must remain retryable');
  validResponse = true;
  assert.equal((await resolve('Another point')).timezone, 'Etc/GMT');
});

test('header weather requests resolve unknown point timezones on the server', async () => {
  const declaration = await solarShellDeclarations(['fetchHeaderWeatherCurrent']);
  const urls = [];
  const request = new Function('deps', `const { URL, window, HEADER_WEATHER_CURRENT_ENDPOINT,
    normalizeHeaderWeatherTimeZone, getHeaderWeatherPressureLang, fetch, getHeaderWeatherTimestampMs,
    getHeaderWeatherNowMs, getHeaderWeatherFiniteNumber, resolveHeaderWeatherTimeZone } = deps;
    ${declaration}; return fetchHeaderWeatherCurrent;`)({
    URL, window: { location: { origin: 'https://preview.invalid' } }, HEADER_WEATHER_CURRENT_ENDPOINT: '/api/weather',
    normalizeHeaderWeatherTimeZone: value => value || null, getHeaderWeatherPressureLang: () => 'ru',
    fetch: async url => { urls.push(new URL(url)); return { ok: true, json: async () => ({ weatherMeta: { timezone: 'Australia/Sydney' } }) }; },
    getHeaderWeatherTimestampMs: () => null, getHeaderWeatherNowMs: () => 100,
    getHeaderWeatherFiniteNumber: value => Number.isFinite(value) ? value : null,
    resolveHeaderWeatherTimeZone: () => 'Europe/Berlin',
  });
  await request({}, { latitude: -33.86785, longitude: 151.20732, timezone: null });
  await request({}, { latitude: 27.7172, longitude: 85.324, timezone: 'Asia/Kathmandu' });
  assert.equal(urls[0].searchParams.get('timezone'), 'auto');
  assert.equal(urls[1].searchParams.get('timezone'), 'Asia/Kathmandu');
});

test('header current metadata reuses the accepted fresh widget snapshot before its older independent cache', async () => {
  const declaration = await solarShellDeclarations(['resolveHeaderWeatherCurrent']);
  const fresh = { time: '2026-11-07T11:00:00Z', cloudCover: 100, weatherCode: 3 };
  const older = { time: '2026-11-07T10:30:00Z', cloudCover: 75, weatherCode: 2 };
  const weather = { weatherMeta: fresh, stale: false };
  const host = { __weatherWidgetInstance: { getState: () => ({ weather }) } };
  const cache = new Map([['51.16,6.87:51.1600:6.8700', { value: older, expiresAt: Date.now() + 60000 }]]);
  let applied = true, geocodes = 0, fetches = 0;
  const resolve = new Function('deps', `const { getHeaderWeatherLocationLabel, resolveHeaderWeatherLocationMeta,
    normalizeHeaderWeatherLocationKey, headerWeatherCurrentCache, fetchHeaderWeatherCurrent,
    HEADER_WEATHER_CURRENT_CACHE_TTL, isHeaderWeatherCoordinateSelectionApplied, isHeaderWeatherCurrentMetaFresh } = deps;
    ${declaration}; return resolveHeaderWeatherCurrent;`)({
    getHeaderWeatherLocationLabel: () => '51.16,6.87',
    resolveHeaderWeatherLocationMeta: async () => { geocodes++; return { latitude: 51.16, longitude: 6.87 }; },
    normalizeHeaderWeatherLocationKey: value => value, headerWeatherCurrentCache: cache,
    fetchHeaderWeatherCurrent: async () => { fetches++; return fresh; }, HEADER_WEATHER_CURRENT_CACHE_TTL: 60000,
    isHeaderWeatherCoordinateSelectionApplied: () => applied,
    isHeaderWeatherCurrentMetaFresh: meta => meta === fresh,
  });
  assert.equal(await resolve(host), fresh, 'a newer accepted observation must not be overridden by an older API cache');
  assert.equal(geocodes, 0);
  assert.equal(fetches, 0);
  weather.stale = true;
  assert.equal(await resolve(host), older, 'offline/stale widget data must retain the existing server recovery path');
  weather.stale = false;
  applied = false;
  assert.equal(await resolve(host), older, 'a pending selection cannot reuse another location snapshot');
  applied = true;
  weather.weatherMeta = older;
  cache.clear();
  assert.equal(await resolve(host), fresh, 'missing or expired widget metadata still uses the server lookup');
  assert.equal(fetches, 1);
});

test('submitting a place requires a current unique search result', async () => {
  const { resolveWeatherSearchSelection: find } = await import('../3d-weather-codrops-main/src/weather-lifecycle.mjs');
  const first = { name: 'Sakhara', label: 'Sakhara, Woblast Brest, Belarus' };
  const second = { name: 'Sakhara', label: 'Sakhara, Russia' };
  assert.equal(find('Sakhara', [first, second], 'Sakhara'), null);
  assert.equal(find('Sakhara, Russia', [first, second], 'Sakhara, Russia'), second);
  assert.equal(find('Sydney', [first], 'Sakhara'), null);
  assert.equal(find('Sakhara', [first], 'Sakhara'), first);
  assert.equal(find('52.005633, 23.742367', [], ''), '52.005633, 23.742367');
});

test('a manual point change clears the previous astronomy, readings and region only when committed', async () => {
  const declarations = await solarShellDeclarations(['selectHeaderWeatherManualLocation', 'resetHeaderWeatherReadingsState',
    'invalidateHeaderWeatherLocationRequest', 'hasValidHeaderWeatherCoordinates']);
  const calls = [];
  const update = new Function('deps', `const { parseHeaderWeatherCoordinates, refreshHeaderWeatherWidgetData } = deps;
    ${declarations}; return selectHeaderWeatherManualLocation;`)({
    parseHeaderWeatherCoordinates: () => ({ latitude: 0, longitude: 0 }),
    refreshHeaderWeatherWidgetData: async (host, options) => {
      calls.push({ host, options });
      assert.equal(host.dataset.weatherRegionLabel, 'Old region');
      assert.equal(host.__weatherPressureMmHg, 761);
      options.commitLocation();
      return true;
    },
  });
  const host = { isConnected: true, dataset: { weatherMounted: 'true', weatherLocation: '0,0',
    weatherRegionLabel: 'Old region', weatherResolvedLocationLabel: 'Old city' },
    __weatherWidgetInstance: { setLocation() {} }, __weatherPressureMmHg: 761, __weatherHumidityValue: '76%',
    __weatherCurrentMeta: {}, __weatherTimeZone: 'Europe/Berlin', __weatherAstroSnapshot: {}, __weatherSolarPresentation: {} };
  assert.equal(await update(host, '0,0'), true);
  assert.equal(calls.length, 1);
  assert.equal(host.__weatherPressureMmHg, undefined);
  assert.equal(host.__weatherHumidityValue, undefined);
  for (const key of ['__weatherCurrentMeta', '__weatherTimeZone', '__weatherAstroSnapshot', '__weatherSolarPresentation']) assert.equal(host[key], null);
  assert.equal(host.dataset.weatherRegionLabel, undefined);
  assert.equal(host.dataset.weatherResolvedLocationLabel, undefined);
});

test('coordinate location labels synchronize the menu title, preserve its other content, and recover after rerender', async () => {
  const declarations = await solarShellDeclarations(['restoreHeaderWeatherAreaLocationLabel', 'syncHeaderWeatherPublicLocationLabel']);
  const node = (selector, textContent) => ({
    selector, textContent, dataset: {}, attrs: {},
    matches(value) { return selector === value; },
    setAttribute(key, value) { this.attrs[key] = value; },
    removeAttribute(key) { delete this.attrs[key]; },
  });
  for (const lang of ['ru', 'uk', 'de', 'en']) {
    const preview = node('.weather-header-card__location', '51.21, 6.77');
    const picker = node('.weather-location-selector__city', '51.21, 6.77');
    const hero = node('.weather-header-dropdown__hero-title > strong', '51.21, 6.77');
    const eyebrow = node('.weather-header-dropdown__eyebrow', 'Location caption');
    const date = node('.weather-header-dropdown__hero-meta', '20:35 · Nordrhein-Westfalen');
    const nodes = [preview, picker, hero, eyebrow, date];
    const host = { dataset: { weatherLocation: '51.21, 6.77', weatherLocale: lang }, shadowRoot: {
      querySelectorAll: selector => nodes.filter(item => selector.split(',').map(part => part.trim()).includes(item.selector)),
    } };
    let layouts = 0;
    const api = new Function('deps', `const { formatHeaderWeatherCityDistrictDisplayLabel, scheduleHeaderWeatherMenuPlacement,
      isHeaderWeatherTextManualLocation, getHeaderWeatherLocationLabel, resetHeaderWeatherReadingsState,
      scheduleHeaderWeatherReadingsSync, isHeaderWeatherCoordinateSelectionApplied, parseHeaderWeatherCoordinates,
      getHeaderWeatherLocationStatusCopy } = deps; ${declarations}; return { sync: syncHeaderWeatherPublicLocationLabel };`)({
      formatHeaderWeatherCityDistrictDisplayLabel: value => value, scheduleHeaderWeatherMenuPlacement: () => { layouts++; },
      isHeaderWeatherTextManualLocation: h => h.dataset.weatherManualLocation === 'true', getHeaderWeatherLocationLabel: h => h.dataset.weatherLocation,
      resetHeaderWeatherReadingsState() {}, scheduleHeaderWeatherReadingsSync() {}, isHeaderWeatherCoordinateSelectionApplied: () => true,
      parseHeaderWeatherCoordinates: () => ({ latitude: 51.21, longitude: 6.77 }), getHeaderWeatherLocationStatusCopy: (h, state) => `${h.dataset.weatherLocale}:${state}`,
    });
    api.sync(host);
    assert.deepEqual([preview, picker, hero].map(item => item.textContent), ['', '', `${lang}:resolving`]);
    assert.equal(preview.attrs['aria-label'], undefined, 'the compact card also omits a pending location announcement');
    host.dataset.weatherGeoPending = 'true'; api.sync(host);
    assert.deepEqual([preview, picker, hero].map(item => item.textContent), ['', '', ''], 'the menu toolbar owns the active GPS notice');
    delete host.dataset.weatherGeoPending;
    host.dataset.weatherAreaState = 'unavailable'; api.sync(host);
    assert.equal(hero.textContent, `${lang}:unavailable`);
    host.dataset.weatherResolvedLocationLabel = 'Düsseldorf - Benrath'; api.sync(host);
    assert.deepEqual([preview, picker, hero].map(item => item.textContent), Array(3).fill('Düsseldorf - Benrath'));
    assert.equal(hero.attrs['aria-label'], 'Düsseldorf - Benrath');
    hero.textContent = '51.21, 6.77'; api.sync(host);
    assert.equal(hero.textContent, 'Düsseldorf - Benrath', 'React refresh cannot leave its coordinate fallback in the title');
    const unchanged = layouts; api.sync(host); assert.equal(layouts, unchanged, 'unchanged labels do not create placement loops');
    assert.equal(eyebrow.textContent, 'Location caption'); assert.equal(date.textContent, '20:35 · Nordrhein-Westfalen');
    host.dataset.weatherManualLocation = 'true'; host.dataset.weatherLocation = 'Tokyo'; hero.textContent = 'Tokyo'; api.sync(host);
    assert.equal(hero.textContent, 'Tokyo', 'a manual named location remains authoritative');
  }
});

test('a city without region metadata clears both rendered copies of the old region', async () => {
  const declaration = await solarShellDeclarations(['syncHeaderWeatherPreciseLocationMeta']);
  const nodes = [{ textContent: 'Sydney · New South Wales' }, { textContent: 'Sydney · New South Wales' }];
  const sync = new Function('deps', `const { isHeaderWeatherTextManualLocation, isHeaderWeatherCoordinateSelectionApplied,
    getHeaderWeatherLocationLabel, resolveHeaderWeatherLocationMeta, restoreHeaderWeatherAreaLocationLabel,
    syncHeaderWeatherPublicLocationLabel, resolveHeaderWeatherTimeZone, buildHeaderWeatherMetaText, syncHeaderWeatherAttribution,
    isHeaderWeatherManualCoordinateLocation, getHeaderWeatherSelectedRegion } = deps;
    ${declaration}; return syncHeaderWeatherPreciseLocationMeta;`)({
    isHeaderWeatherTextManualLocation: () => false, isHeaderWeatherCoordinateSelectionApplied: () => true,
    isHeaderWeatherManualCoordinateLocation: () => false,
    getHeaderWeatherLocationLabel: () => '35.6895,139.69171',
    resolveHeaderWeatherLocationMeta: async () => ({ label: 'Tokyo', regionLabel: null }),
    restoreHeaderWeatherAreaLocationLabel() {}, syncHeaderWeatherPublicLocationLabel() {},
    resolveHeaderWeatherTimeZone: () => 'Asia/Tokyo',
    buildHeaderWeatherMetaText: (zone, region) => `${zone}${region ? ` · ${region}` : ''}`, syncHeaderWeatherAttribution() {},
  });
  const host = { dataset: { weatherRegionLabel: 'New South Wales' }, shadowRoot: { querySelectorAll: () => nodes } };
  await sync(host);
  assert.equal(host.dataset.weatherRegionLabel, undefined);
  assert.deepEqual(nodes.map(node => node.textContent), ['Asia/Tokyo', 'Asia/Tokyo']);
});

test('manual city readings update formatter values without replacing the device weather cache', async () => {
  const declaration = await solarShellDeclarations(['syncHeaderWeatherUnifiedReadings', 'writeHeaderWeatherReadingsCache']);
  const readings = { humidity: '55%', pressure: '768', condition: '', temp: 18 };
  const rendered = [];
  const sync = new Function('deps', `const { isHeaderWeatherCoordinateSelectionApplied, resolveHeaderWeatherReadings,
    applyHeaderWeatherDropdownReadings, applyHeaderWeatherPreviewReadings, syncHeaderWeatherAttribution,
    HTMLElement, isHeaderWeatherDropdownForecastSelected, applyHeaderWeatherDropdownConditionTypography,
    normalizeHeaderWeatherCelsiusUnits, applyHeaderWeatherTextReadability, parseHeaderWeatherNumericToken,
    readHeaderWeatherReadingsCache, refreshHeaderWeatherPreviewValues } = deps;
    ${declaration}; return syncHeaderWeatherUnifiedReadings;`)({
    isHeaderWeatherCoordinateSelectionApplied: () => true, resolveHeaderWeatherReadings: () => readings,
    applyHeaderWeatherDropdownReadings() {}, applyHeaderWeatherPreviewReadings() {}, syncHeaderWeatherAttribution() {},
    HTMLElement: class {}, isHeaderWeatherDropdownForecastSelected: () => false,
    applyHeaderWeatherDropdownConditionTypography() {}, normalizeHeaderWeatherCelsiusUnits() {}, applyHeaderWeatherTextReadability() {},
    parseHeaderWeatherNumericToken: Number,
    readHeaderWeatherReadingsCache() { assert.fail('manual city must not access the device readings cache'); },
    refreshHeaderWeatherPreviewValues: host => rendered.push([host.__weatherPressureMmHg, host.__weatherHumidityValue]),
  });
  const host = { dataset: { weatherManualLocation: 'true' }, shadowRoot: { querySelector: () => null },
    __weatherPressureMmHg: 761, __weatherHumidityValue: '76%' };
  sync(host);
  assert.equal(host.__weatherPressureMmHg, 768);
  assert.equal(host.__weatherHumidityValue, '55%');
  assert.deepEqual(rendered, [[768, '55%']], 'the new formatter values must reach the rendered preview in the same update');
});

test('header weather preview skips layout reads while retaining other preview size fallbacks', async () => {
  const declaration = await solarShellDeclarations(['refreshHeaderWeatherPreviewValues']);
  const fn = parse(declaration, { ecmaVersion: 'latest', sourceType: 'script' }).body[0];
  const hydration = fn.body.body.find(node => node.type === 'ExpressionStatement'
    && node.expression.type === 'CallExpression'
    && node.expression.callee.name === 'hydrateHeaderWeatherReadingsFromCache');
  assert.ok(hydration, 'The geometry decision must precede hydration in the actual function');
  const prefix = declaration.slice(fn.start, hydration.start);
  class Element {
    constructor(height, forbidGeometry = false) {
      this.height = height;
      this.forbidGeometry = forbidGeometry;
      this.reads = 0;
    }
    getBoundingClientRect() {
      this.reads++;
      assert.equal(this.forbidGeometry, false, 'An explicit header variant must not read trigger geometry');
      return { height: this.height };
    }
  }
  const refreshPrefix = new Function('HTMLElement', prefix
    + 'return { compactPreview, previewTempSizePx }; } return refreshHeaderWeatherPreviewValues;')(Element);
  const cases = [
    { label: 'explicit header', variant: 'header', height: 300, forbidGeometry: true, compact: true, size: 22, reads: 0 },
    { label: 'other compact preview', variant: 'header-panel', height: 92, compact: true, size: 22, reads: 1 },
    { label: 'other full preview', variant: 'header-panel', height: 93, compact: false, size: 34, reads: 1 },
    { label: 'rounded compact boundary', variant: 'default', height: 92.49, compact: true, size: 22, reads: 1 },
    { label: 'rounded full boundary', variant: 'default', height: 92.5, compact: false, size: 34, reads: 1 },
    { label: 'missing trigger', variant: 'default', compact: false, size: 34, reads: 0 },
  ];
  for (const fixture of cases) {
    const trigger = fixture.height === undefined ? null : new Element(fixture.height, fixture.forbidGeometry);
    const host = { dataset: { weatherVariant: fixture.variant }, shadowRoot: {
      querySelector: selector => selector === '.weather-header-trigger' ? trigger : null,
    } };
    assert.deepEqual(refreshPrefix(host), { compactPreview: fixture.compact, previewTempSizePx: fixture.size }, fixture.label);
    assert.equal(trigger?.reads || 0, fixture.reads, fixture.label + ': geometry read count');
  }
  assert.equal(refreshPrefix(null), undefined, 'A missing host keeps the existing early return');
  assert.equal(refreshPrefix({ dataset: { weatherVariant: 'header' }, shadowRoot: null }), undefined,
    'A missing shadow root keeps the existing early return');
});

test('reference pressure layout cannot prevent humidity from updating after a city change', async () => {
  const declarations = await solarShellDeclarations(['refreshHeaderWeatherPreviewValues', 'updateHeaderWeatherHumidityValue']);
  class Element {
    constructor(textContent = '') { this.textContent = textContent; this.childElementCount = 0; }
  }
  const pressureValue = new Element('762'), humidityValue = new Element('73%');
  const pressure = Object.assign(new Element(), { dataset: { weatherPressureLayout: 'reference' }, lastElementChild: pressureValue });
  const humidity = Object.assign(new Element(), { lastElementChild: humidityValue });
  const metrics = { querySelector: selector => selector.includes('pressure') ? pressure : selector.includes('humidity') ? humidity : null };
  const rootNode = { querySelector: selector => selector.includes('right-column') ? metrics : selector.includes('feels-layout') ? {} : null };
  const refresh = new Function('deps', `const { HTMLElement, hydrateHeaderWeatherReadingsFromCache,
    applyHeaderWeatherFeelsLikePreview, ensureHeaderWeatherCollapsedFeelsFallback, ensureHeaderWeatherPreviewMetricsVisible,
    applyHeaderWeatherConditionTypography, isHeaderWeatherDropdownForecastSelected, getHeaderWeatherConditionPlainText,
    applyHeaderWeatherDropdownConditionTypography, formatHeaderWeatherPressureValue } = deps;
    ${declarations}; return refreshHeaderWeatherPreviewValues;`)({
    HTMLElement: Element, hydrateHeaderWeatherReadingsFromCache() {}, applyHeaderWeatherFeelsLikePreview() {},
    ensureHeaderWeatherCollapsedFeelsFallback() {}, ensureHeaderWeatherPreviewMetricsVisible() {},
    applyHeaderWeatherConditionTypography() {}, isHeaderWeatherDropdownForecastSelected: () => false,
    getHeaderWeatherConditionPlainText: () => '', applyHeaderWeatherDropdownConditionTypography() {},
    formatHeaderWeatherPressureValue: (_host, value) => `${value} мм`,
  });
  const host = { dataset: { weatherVariant: 'header' }, shadowRoot: rootNode,
    __weatherPressureMmHg: 769, __weatherHumidityValue: '55%' };
  refresh(host);
  assert.equal(pressureValue.textContent, '769');
  assert.equal(humidityValue.textContent, '55%');
  host.__weatherHumidityValue = '0%';
  refresh(host);
  assert.equal(humidityValue.textContent, '0%');
});

test('home pages render one testimonial section with three localized cards', async () => {
  const testimonials = JSON.parse(await readFile(path.join(root, 'data/testimonials.json'), 'utf8'));
  const renderer = await readFile(path.join(root, 'assets/js/testimonials.js'), 'utf8');

  for (const locale of ['de', 'en', 'ru', 'uk']) {
    const html = await readFile(path.join(root, locale, 'index.html'), 'utf8');
    assert.equal((html.match(/id="testimonials"/g) || []).length, 1, `${locale} must have one testimonial host`);
    assert.doesNotMatch(html, /class="reviews section reveal"/, `${locale} must not keep the duplicate reviews block`);
    assert.match(html, /testimonials\.js\?v=20260919-reviews-dedup/);
    assert.equal(
      testimonials.filter(item => item.language === locale).length,
      3,
      `${locale} must provide three testimonials`
    );
  }

  assert.match(renderer, /testimonial-card__avatar/);
  assert.match(renderer, /testimonials\.json\?v=20260919-reviews-dedup/);
});

test('price sections follow content height without empty viewport reserves', async () => {
  const styles = (await Promise.all(['page-modules', 'price-booking-flow'].map(name =>
    readFile(path.join(root, 'assets/css', name + '.css'), 'utf8')
  ))).join('\n');

  assert.match(
    styles,
    /\.container\.page-offset-top > \.price-categories-grid\[data-price-categories\] \{\s*margin-top: 0;/
  );
  assert.match(
    styles,
    /body\.price-page \.container\.page-offset-top \{[\s\S]*?display: grid;[\s\S]*?gap: var\(--price-page-gap\);/
  );
  assert.match(
    styles,
    /\.price-page-hero\[data-price-hero\] \{[^}]*align-content: start;[^}]*min-height: 0;/
  );
  assert.match(
    styles,
    /\.price-size-section:is\([\s\S]*?\[data-price-section='cats-animals'\][\s\S]*?min-height: 0;[^}]*padding-bottom: 56px;/
  );

  for (const locale of ['de', 'en', 'ru', 'uk']) {
    const html = await readFile(path.join(root, locale, 'prays-list.html'), 'utf8');
    assert.equal(
      (html.match(/page-modules\.css\?v=20261027-search-selects/g) || []).length,
      3,
      `${locale} must load the latest price-page stylesheet version`
    );
  }
});

test('every localized price page keeps selection and booking inside one modal', async () => {
  for (const locale of ['de', 'en', 'ru', 'uk']) {
    const html = await readFile(path.join(root, locale, 'prays-list.html'), 'utf8');
    const modals = [...html.matchAll(/<div\b[^>]*class="([^"]*)"[^>]*>/g)]
      .filter(match => match[1].split(/\s+/).includes('modal'));
    assert.equal(modals.length, 1, `${locale}: only one booking overlay`);
    assert.match(modals[0][0], /id="booking-modal"/);
    assert.match(modals[0][0], /data-price-booking-flow/);
    assert.equal((html.match(/id="booking-form"/g) || []).length, 1);
    assert.equal((html.match(/data-booking-price-selection/g) || []).length, 1);
    assert.match(html, /price-booking-flow\.css\?v=20261027-unified-booking/);
  }
});

test('price cards equalize within responsive content grids', async () => {
  const styles = (await Promise.all(['page-modules', 'price-booking-flow'].map(name =>
    readFile(path.join(root, 'assets/css', name + '.css'), 'utf8')
  ))).join('\n');
  const source = await readFile(path.join(root, 'assets/js/price-page.js'), 'utf8');

  assert.match(
    styles,
    /\[data-price-section='cats-animals'\] \.price-size-section__title \{[\s\S]*?font-size: clamp\(0\.72rem, 3\.4vw, 1\.05rem\);[\s\S]*?white-space: nowrap;/
  );
  assert.match(
    styles,
    /\[data-price-section='small'\][\s\S]*?grid-template-rows: auto auto auto;/
  );
  assert.match(styles, /\[data-price-section='cats-animals'\] \{[\s\S]*?grid-template-rows: auto minmax\(0, 1fr\);/);
  assert.match(
    styles,
    /> \.price-size-section__cards \{[\s\S]*?grid-auto-rows: 1fr;[\s\S]*?align-items: stretch;/
  );
  assert.match(
    styles,
    /\) \.price-card \{[\s\S]*?grid-template-rows: auto auto minmax\(0, 1fr\) auto;[\s\S]*?align-self: stretch;[\s\S]*?height: 100%;/
  );
  assert.match(
    styles,
    /\.price-card__title \{[\s\S]*?font-size: clamp\(1\.44rem, 1\.2vw \+ 0\.72rem, 1\.8rem\);/
  );
  assert.match(styles, /--price-ui-gap: clamp\(0\.52rem, 0\.7vw, 0\.7rem\);/);
  assert.match(styles, /--price-ui-pad: clamp\(0\.74rem, 1\.05vw, 0\.96rem\);/);
  assert.match(
    styles,
    /\.container\.page-offset-top \.price-card\[data-price-card-expanded='false'\] \{\s*padding-bottom: calc\(var\(--price-ui-pad\) - var\(--price-ui-gap\)\);/
  );
  assert.match(styles, /\[data-price-section='cats-animals'\] \.price-card__top \{\s*min-height: 5\.25rem;/);
  assert.match(styles, /min-height: 10rem;/);
  assert.match(styles, /min-height: 36px;/);
  assert.doesNotMatch(source, /giant-dog reference/);
  assert.doesNotMatch(source, /catAnimalCards\.forEach\(card => card\.style\.setProperty\('min-height'/);

  for (const locale of ['de', 'en', 'ru', 'uk']) {
    const html = await readFile(path.join(root, locale, 'prays-list.html'), 'utf8');
    assert.equal(
      (html.match(/page-modules\.css\?v=20261027-search-selects/g) || []).length,
      3,
      `${locale} must load the equal compact card stylesheet version`
    );
    assert.match(html, /price-page\.js\?v=20261027-unified-booking/);
  }
});

test('express deshedding is an add-on for every non-wire dog coat', async () => {
  const [coatGroups, pricePage, russianData, locales] = await Promise.all([
    readFile(path.join(root, 'assets/js/price-page-coat-groups.js'), 'utf8'),
    readFile(path.join(root, 'assets/js/price-page.js'), 'utf8'),
    readFile(path.join(root, 'assets/js/price-page-ru-data.js'), 'utf8'),
    readFile(path.join(root, 'assets/js/price-page-locales.js'), 'utf8'),
  ]);

  assert.match(coatGroups, /const serviceOrder = \['puppy-intro', 'full-groom', 'hygiene', 'trimming'\];/);
  assert.doesNotMatch(coatGroups, /coatTariff\.deshedding/);
  assert.match(russianData, /key: 'deshedding'[\s\S]*?Экспресс-линька \/ удаление подшёрстка[\s\S]*?30 € \/ 30 мин\./);
  assert.match(locales, /Express deshedding \/ undercoat removal/);
  assert.match(pricePage, /small: \[0, 1, 2, 3, 4, 5\]/);
  assert.match(pricePage, /medium: \[0, 2, 4, 5\]/);
  assert.match(pricePage, /if \(category\.coatType === 'wire'\) allowedIndexes\.delete\(DESHEDDING_ADDITIONAL_SERVICE_INDEX\);/);
});

async function cookieHarness({ stored = null, blocked = false, loadEnv, navigator = {}, lang = 'de' } = {}) {
  const [cookieSource, analyticsSource] = await Promise.all([
    readFile(path.join(root, 'assets/js/cookie-consent.js'), 'utf8'),
    readFile(path.join(root, 'assets/js/analytics.js'), 'utf8'),
  ]);
  const listeners = new Map();
  const trackingScripts = [];
  let banner;
  let settings;
  let onMutation;
  let footer = null;
  let shopFooter = null;
  let writes = 0;
  let timeOffset = 0;
  const createElement = () => ({
    events: {},
    setAttribute() {},
    addEventListener(type, handler) { this.events[type] = handler; },
    querySelector() { return this; },
    focus() { document.activeElement = this; },
    contains(node) { return node === this; },
    remove() { if (banner === this) banner = null; },
  });
  const document = {
    documentElement: { lang },
    readyState: 'complete',
    cookie: '',
    addEventListener() {},
    querySelector: selector => selector === '.footer-legal' ? footer : selector === '.shop-footer' ? shopFooter : null,
    createElement,
    body: { appendChild(element) { banner = element; } },
    head: { appendChild: script => trackingScripts.push(script) },
  };
  const window = {
    navigator,
    location: new URL('https://hundesalon-nika.com'),
    addEventListener: (type, handler) => listeners.set(type, handler),
    dispatchEvent: event => listeners.get(event.type)?.(event),
    setTimeout() {},
    clearTimeout() {},
    loadEnv,
  };
  const context = {
    document, window, URL,
    Date: class extends Date { static now() { return Date.now() + timeOffset; } },
    MutationObserver: class { constructor(cb) { onMutation = cb; } observe() {} },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    localStorage: {
      getItem: () => stored,
      setItem(key, value) {
        writes++;
        if (blocked) throw new Error('Storage is unavailable');
        stored = value;
      },
      removeItem() { writes++; stored = null; },
    },
  };
  // The VM cannot import the site's browser module. Exercise both fallback and delayed config.
  const source = loadEnv ? analyticsSource.replace('await import(envUrl)', 'await window.loadEnv(envUrl)') : analyticsSource;
  runInNewContext(source, context);
  runInNewContext(cookieSource, context);
  return {
    document, window, trackingScripts,
    get banner() { return banner; },
    get writes() { return writes; },
    mountFooter() {
      footer = { after(button) { settings = button; } };
      onMutation();
    },
    mountShop() {
      shopFooter = { appendChild(button) { settings = button; } };
      onMutation();
      return settings;
    },
    reopen() { settings.events.click(); },
    choose(cookieChoice) { banner.events.click({ target: { dataset: { cookieChoice } } }); },
    sync(value) {
      stored = value;
      listeners.get('storage')({ key: value === null ? null : 'hundesalon_cookie_consent' });
    },
    advance(days) {
      timeOffset += days * 86400000;
      listeners.get('pageshow')();
    },
  };
}

test('cookie settings regain focus only when the visitor opened them', async () => {
  const page = await cookieHarness();
  const opener = page.mountShop();
  page.banner.focus();
  page.choose('necessary');
  assert.notEqual(page.document.activeElement, opener);
  page.reopen();
  page.choose('necessary');
  assert.equal(page.document.activeElement, opener);
});

test('cookie choices remain usable when browser storage rejects writes', async () => {
  for (const choice of ['accept', 'necessary']) {
    const actions = await cookieHarness({ blocked: true });
    const { window, trackingScripts } = actions;
    assert.equal(trackingScripts.length, 0, 'tracking must wait for consent');
    assert.doesNotThrow(() => actions.choose(choice));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(actions.banner, null, `${choice} must dismiss the banner`);
    assert.equal(window.__hundesalonCookieConsent.analytics, choice === 'accept');
    assert.equal(trackingScripts.length, choice === 'accept' ? 1 : 0);
    if (choice === 'accept') assert.match(trackingScripts[0].src, /googletagmanager\.com/);
    actions.mountFooter();
    actions.reopen();
    actions.choose('necessary');
    assert.equal(window.hundesalonTrackAdsConversion(), false);
  }
});

test('cookie consent rejects malformed, old and expired records and syncs storage clearing', async () => {
  const page = await cookieHarness();
  const valid = { essential: true, analytics: true, decidedAt: new Date().toISOString(), version: 2 };
  for (const stored of ['{', ...[
    { ...valid, version: 1 }, { ...valid, analytics: 1 }, { ...valid, essential: false },
    { ...valid, decidedAt: '2021-01-01' }, { ...valid, decidedAt: '2999-01-01T00:00:00.000Z' },
  ].map(value => JSON.stringify(value))]) {
    page.sync(stored);
    assert.ok(page.banner);
    assert.equal(page.window.__hundesalonCanMeasure(), false);
  }
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.trackingScripts.length, 0);
  page.sync(JSON.stringify(valid));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.banner, null);
  assert.equal(page.window.hundesalonTrackAdsConversion(), true);
  page.sync(null);
  assert.equal(page.window.hundesalonTrackAdsConversion(), false);
  assert.ok(page.banner);
  page.sync(JSON.stringify(valid));
  page.advance(179);
  assert.equal(page.window.__hundesalonCanMeasure(), true);
  page.advance(2);
  assert.equal(page.window.__hundesalonCanMeasure(), false);
  assert.ok(page.banner);
});

test('cookie withdrawal during environment loading prevents tag injection', async () => {
  let release;
  const page = await cookieHarness({ loadEnv: () => new Promise(resolve => { release = resolve; }) });
  page.choose('accept');
  assert.equal(page.banner, null);
  page.mountFooter();
  page.reopen();
  page.choose('necessary');
  release({ MS_CLARITY_ID: 'test123' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.trackingScripts.length, 0);
  assert.equal(page.window.hundesalonTrackAdsConversion(), false);
});

test('cookie withdrawal stops queued and loaded trackers, and reuses tags on renewed consent', async () => {
  const page = await cookieHarness({ loadEnv: () => ({ MS_CLARITY_ID: 'test123', GA_MEASUREMENT_ID: 'G-TEST' }) });
  const { window, trackingScripts } = page;
  page.mountFooter();
  page.choose('accept');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(trackingScripts.length, 2);
  assert.equal(window.hundesalonTrackAdsConversion(), true);
  const gtag = window.gtag;
  page.reopen();
  page.choose('necessary');
  gtag('event', 'conversion');
  assert.equal(window.hundesalonTrackAdsConversion(), false);
  assert.equal(window['ga-disable-G-TEST'], true);
  assert.equal(window.dataLayer.length, 1);
  assert.equal(window.dataLayer[0][2].analytics_storage, 'denied');
  assert.equal(window.clarity.q.at(-1)[0], 'stop');
  trackingScripts[0].onload();
  const clarity = [];
  window.clarity = (...args) => clarity.push(args);
  page.reopen();
  page.choose('accept');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(trackingScripts.length, 2);
  assert.equal(window['ga-disable-G-TEST'], false);
  assert.equal(window.dataLayer.filter(args => args[0] === 'js').length, 1);
  assert.equal(window.hundesalonTrackAdsConversion(), true);
  page.sync(JSON.stringify({ ...window.__hundesalonCookieConsent, analytics: false }));
  assert.equal(clarity.at(-2)[1].analytics_Storage, 'denied');
  assert.equal(clarity.at(-1)[0], 'stop');
  assert.equal(window.dataLayer.at(-1)[2].ad_storage, 'denied');
  assert.equal(window.hundesalonTrackAdsConversion(), false);
});

test('cookie settings reopen inside the standalone shop footer in all locales', async () => {
  for (const lang of ['de', 'en', 'ru', 'uk']) {
    const page = await cookieHarness({ lang });
    page.choose('necessary');
    const settings = page.mountShop();
    assert.equal(settings.type, 'button');
    page.reopen();
    assert.match(page.banner.innerHTML, /data-cookie-choice="accept"/);
    page.choose('necessary');
    assert.equal(page.banner, null);
    page.reopen();
    assert.match(page.banner.innerHTML, /data-cookie-choice="necessary"/);
  }
});

test('cookie consent honors GPC and DNT without persisting or accepting an override', async () => {
  const grant = JSON.stringify({ essential: true, analytics: true, decidedAt: new Date().toISOString(), version: 2 });
  for (const [lang, navigator, stored, close] of [
    ['de', { globalPrivacyControl: true }, null, 'Schließen'],
    ['en', { doNotTrack: '1' }, grant, 'Close'],
    ['ru', { globalPrivacyControl: true }, grant, 'Закрыть'],
    ['uk', { doNotTrack: '1' }, null, 'Закрити'],
  ]) {
    const page = await cookieHarness({ lang, navigator, stored });
    assert.ok(!page.banner);
    assert.equal(page.window.__hundesalonCookieConsent.analytics, false);
    page.mountFooter();
    page.reopen();
    assert.match(page.banner.innerHTML, /GPC.*DNT/);
    assert.ok(page.banner.innerHTML.includes(close));
    assert.doesNotMatch(page.banner.innerHTML, /data-cookie-choice="accept"/);
    page.choose('accept');
    page.choose('close');
    page.sync(grant);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(page.writes, 0);
    assert.equal(page.trackingScripts.length, 0);
    assert.equal(page.window.hundesalonTrackAdsConversion(), false);
  }
});

test('cookie consent releases only the failed tracker queue and retries after a new grant', async () => {
  const page = await cookieHarness({ loadEnv: () => ({ MS_CLARITY_ID: 'test123', GA_MEASUREMENT_ID: 'G-TEST' }) });
  const { window, trackingScripts } = page;
  const other = { event: 'unrelated' };
  window.dataLayer = [other];
  page.mountFooter();
  page.choose('accept');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(window.hundesalonTrackAdsConversion(), true);
  const queue = window.clarity.q;
  trackingScripts[0].onerror();
  assert.deepEqual(window.dataLayer, [other]);
  assert.equal(window.hundesalonTrackAdsConversion(), false);
  assert.equal(window.__hundesalonAnalyticsReady, false);
  assert.equal(window.__hundesalonClarityReady, true);
  assert.ok(queue.length > 0);
  trackingScripts[1].onerror();
  assert.equal(queue.length, 0);
  assert.equal(window.__hundesalonClarityReady, false);
  page.reopen();
  page.choose('necessary');
  page.reopen();
  page.choose('accept');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(trackingScripts.length, 4);
  assert.equal(trackingScripts[0].src, trackingScripts[2].src);
  assert.equal(trackingScripts[1].src, trackingScripts[3].src);
  trackingScripts[0].onerror();
  trackingScripts[1].onerror();
  assert.equal(window.__hundesalonClarityReady, true);
  assert.equal(window.hundesalonTrackAdsConversion(), true);
  trackingScripts[3].onerror();
  assert.equal(window.__hundesalonClarityReady, false);
  assert.equal(window.hundesalonTrackAdsConversion(), true);
});

test('opening up the weather scene leaves the private lunar buffer untouched', async () => {
  const declarations = await solarShellDeclarations(['releaseHeaderWeatherSceneClip']);
  const release = new Function(`${declarations}; return releaseHeaderWeatherSceneClip;`)();
  const element = (properties, hierarchy = []) => {
    const styles = new Map(Object.entries(properties));
    return {
      styles,
      closest: selector => selector.split(', ').some(part => hierarchy.includes(part)) ? {} : null,
      style: {
        setProperty: (name, value) => styles.set(name, value),
        removeProperty: name => styles.delete(name),
      },
    };
  };
  const scene = element({ 'clip-path': 'inset(10%)' });
  const weatherCanvas = element({ 'clip-path': 'inset(10%)' });
  const moons = ['preview', 'dropdown'].map(() => {
    const hierarchy = ['.weather-orb-overlay.is-moon'];
    return {
      overlay: element({ overflow: 'hidden' }, hierarchy),
      canvas: element({ transform: 'none' }, hierarchy),
    };
  });
  const host = {
    shadowRoot: {
      querySelectorAll: selector => selector.includes('canvas')
        ? [weatherCanvas, ...moons.map(moon => moon.canvas)]
        : [scene, ...moons.map(moon => moon.overlay)],
    },
  };
  release(host);
  assert.equal(scene.styles.get('clip-path'), 'none');
  assert.equal(weatherCanvas.styles.get('clip-path'), 'none');
  for (const { overlay, canvas } of moons) {
    assert.equal(overlay.styles.get('overflow'), 'hidden');
    assert.equal(canvas.styles.get('transform'), 'none');
  }
});

test('header Sun and Moon retain their base scales and anchors through the sky positioning module', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  const bootstrap = ast.body.find(node =>
    node.type === 'ExpressionStatement' &&
    node.expression.type === 'CallExpression' &&
    node.expression.callee.type === 'FunctionExpression' &&
    node.expression.callee.id?.name === 'siteShellBootstrap'
  )?.expression.callee;
  assert.ok(bootstrap, 'site-shell.js must declare the siteShellBootstrap IIFE');
  const declarations = bootstrap.body.body;
  const styleTemplate = declarations
    .filter(item => item.type === 'VariableDeclaration')
    .flatMap(item => item.declarations)
    .find(item => item.id?.name === 'HEADER_WEATHER_TRANSPARENT_STYLES')?.init;
  assert.equal(styleTemplate?.type, 'TemplateLiteral');
  const styles = postcss.parse(styleTemplate.quasis.map(quasi => quasi.value.cooked).join('0'));
  const sunSizeRules = [];
  styles.walkRules(rule => {
    if (rule.selectors.some(selector => /^\.weather-orb-overlay--(?:preview|dropdown)\.is-sun$/.test(selector)) &&
      rule.nodes.some(node => node.type === 'decl' && ['width', 'height'].includes(node.prop))) sunSizeRules.push(rule);
  });
  assert.equal(sunSizeRules.length, 1, 'a mobile override must not enlarge only the preview Sun');
  assert.deepEqual(sunSizeRules[0].selectors, ['.weather-orb-overlay--preview.is-sun', '.weather-orb-overlay--dropdown.is-sun']);
  for (const property of ['width', 'height']) {
    assert.equal(sunSizeRules[0].nodes.find(node => node.prop === property)?.value, 'clamp(68px, 14vw, 92px)');
  }
  const declaration = name => {
    const node = declarations.find(item => item.type === 'FunctionDeclaration' && item.id?.name === name);
    assert.ok(node, `siteShellBootstrap must declare function ${name}`);
    return source.slice(node.start, node.end);
  };
  const constants = [
    'HEADER_WEATHER_SUN_DISC_FRACTION',
    'HEADER_WEATHER_MOON_DISC_FRACTION',
    'HEADER_WEATHER_MOON_DIAMETER_RATIO',
    'HEADER_WEATHER_MOON_SIZE_FACTOR',
    'HEADER_WEATHER_ORB_PREVIEW_ANCHOR',
    'HEADER_WEATHER_MOON_PREVIEW_ANCHOR',
    'HEADER_WEATHER_SUN_PREVIEW_ANCHOR',
    'HEADER_WEATHER_MOON_PREVIEW_LAYOUT',
    'HEADER_WEATHER_MOON_DROPDOWN_LAYOUT',
    'HEADER_WEATHER_SUN_PREVIEW_LAYOUT',
    'HEADER_WEATHER_SUN_DROPDOWN_LAYOUT',
  ].map(name => {
    const node = declarations
      .filter(item => item.type === 'VariableDeclaration' && item.kind === 'const')
      .flatMap(item => item.declarations)
      .find(item => item.id.type === 'Identifier' && item.id.name === name);
    assert.ok(node, `siteShellBootstrap must declare const ${name}`);
    return `const ${source.slice(node.start, node.end)};`;
  }).join('\n');
  const fixed = new Function(`${constants}\n${declaration('resolveHeaderWeatherOrbFixedLayout')}\nreturn resolveHeaderWeatherOrbFixedLayout;`)();
  const diameterRatio = new Function(`${constants}
    return HEADER_WEATHER_MOON_SIZE_FACTOR * HEADER_WEATHER_MOON_DISC_FRACTION / HEADER_WEATHER_SUN_DISC_FRACTION;`)();
  assert.ok(Math.abs(diameterRatio - .8) < 1e-12, 'visible lunar diameter is 80% of the photosphere');
  const { applySkyPosition: apply } = await import('../assets/js/header-weather-sky-motion.js');
  const positions = ['--orb-left', '--orb-top', '--orb-offset-x', '--orb-offset-y'];
  const createOrb = (variant, kind) => {
    const values = new Map([['left', '50%'], ['top', '50%'], ...positions.map(name => [name, 'stale'])]);
    const writes = [];
    return {
      dataset: { orbRole: kind },
      setAttribute() {},
      querySelector: () => null,
      classList: { contains: name => name === `weather-orb-overlay--${variant}` },
      closest: () => null,
      style: {
        setProperty(name, value) { values.set(name, value); writes.push(name); },
        removeProperty: name => values.delete(name),
      },
      values, writes,
    };
  };
  const expectedScale = fixed('moon', 'preview').scale.toFixed(3);
  assert.equal(fixed('moon', 'dropdown').scale, fixed('moon', 'preview').scale);
  assert.equal(fixed('moon', 'dropdown').objectPosition, fixed('moon', 'preview').objectPosition);
  const anchor = layout => ({ left: layout.left, offsetX: layout.offsetX, offsetY: layout.offsetY });
  const originalAnchor = { left: 68, offsetX: -3, offsetY: -4 };
  assert.deepEqual(anchor(fixed('moon', 'preview')), originalAnchor);
  assert.deepEqual(anchor(fixed('moon', 'dropdown')), originalAnchor);
  assert.deepEqual(anchor(fixed('sun', 'dropdown')), originalAnchor);
  assert.deepEqual(anchor(fixed('sun', 'preview')), { left: 68, offsetX: 3, offsetY: -8 });
  assert.equal(fixed('sun', 'preview').scale, fixed('sun', 'dropdown').scale, 'equal CSS sizes must produce equal rendered solar sizes');

  for (const variant of ['preview', 'dropdown']) {
    const moon = createOrb(variant, 'moon');
    apply(moon, { left: -500, top: 'invalid', scale: 9, offsetX: 99, offsetY: 99 }, fixed);
    assert.equal(moon.values.get('--orb-scale-visible'), expectedScale, `${variant}: stale model scale must not replace the fixed moon scale`);
    assert.equal(moon.dataset.orbPositionLocked, variant);
    for (const name of positions) assert.equal(moon.values.has(name), false, `${variant}: ${name} must be controlled by CSS`);
    assert.equal(moon.values.get('left'), '50%');
    assert.equal(moon.values.get('top'), '50%');
    assert.equal(moon.writes.some(name => positions.includes(name)), false);

    apply(moon, null, fixed);
    assert.equal(moon.values.get('--orb-scale-visible'), expectedScale);
    for (const name of positions) assert.equal(moon.values.has(name), false, 'cached layouts retain CSS-controlled base positions');
    positions.forEach(name => moon.values.set(name, 'stale-again')); moon.dataset.orbLayoutKey = 'obsolete';
    apply(moon, null, fixed);
    for (const name of positions) assert.equal(moon.values.has(name), false, 'layout invalidation clears stale inline positions');
  }

  for (const variant of ['preview', 'dropdown']) {
    const sun = createOrb(variant, 'sun');
    const expectedSunScale = fixed('sun', variant).scale.toFixed(3);
    apply(sun, { left: 23, top: 41, scale: 0.7, offsetX: 4, offsetY: -2 }, fixed);
    assert.equal(sun.values.get('--orb-scale-visible'), expectedSunScale);
    assert.equal(sun.dataset.orbPositionLocked, variant);
    for (const name of positions) assert.equal(sun.values.has(name), false, `${variant}: Sun must retain its own fixed CSS anchor`);
    apply(sun, null, fixed);
    assert.equal(sun.values.get('--orb-scale-visible'), expectedSunScale, 'missing model coordinates must not reset the rendered solar scale');
    for (const name of positions) assert.equal(sun.values.has(name), false);
    positions.forEach(name => sun.values.set(name, 'stale-again')); sun.dataset.orbLayoutKey = 'obsolete';
    apply(sun, null, fixed);
    for (const name of positions) assert.equal(sun.values.has(name), false, 'Sun layout invalidation clears stale inline positions');
  }
});

test('both header Moon views paint a compact halo only after the lunar disk is ready', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const moonRules = [...source.matchAll(/^[^\n{}]*\.weather-orb-overlay[^\n{}]*\.is-moon\b[^{]*\{([^}]+)\}/gm)];
  assert.ok(moonRules.length > 0);
  for (const [, declarations] of moonRules) {
    assert.doesNotMatch(declarations, /\bfilter:[^;]*\b(?:drop-shadow|blur)\(/);
  }
  const overlayRule = source.match(/\.weather-orb-overlay\.is-header-moon\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.match(overlayRule, /filter: none !important;/);
  assert.doesNotMatch(overlayRule, /background-image|clip-path/);
  const canvasRule = source.match(/\.weather-orb-overlay\.is-moon\.is-header-moon \.weather-orb-overlay__canvas\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.match(canvasRule, /display: none !important;/);
  const imageRule = source.match(/\.weather-orb-overlay\.is-moon\.is-header-moon \.weather-orb-overlay__image:not\(\[hidden\]\)\s*\{([\s\S]*?)\n\}/)?.[1];
  for (const property of ['-webkit-clip-path', 'clip-path']) {
    assert.ok(imageRule.split('\n').some(line => line.trim() === property + ': circle(50%) !important;'));
  }
  const halos = [...source.matchAll(/([^\n{}]*\.weather-orb-overlay\.is-header-moon[^\n{}]*::before)\s*\{([^}]+)\}/g)];
  assert.equal(halos.length, 1);
  assert.match(halos[0][1], /\[data-moon-scene='ready'\]/);
  assert.match(halos[0][2], /inset: 14% !important;/);
  assert.match(halos[0][2], /radial-gradient\(circle closest-side,[^;]+transparent 100%\)/);
  assert.doesNotMatch(source, /\.weather-orb-overlay\.is-moon\.is-visible::before\s*\{/);
  const declaration = source.match(/  function lockHeaderWeatherMainTemperatureTypography\([^)]*\) \{[\s\S]*?\n  \}/)[0];
  class Element {
    constructor(classes) {
      this.classes = new Set(classes.split(' '));
      this.values = new Map([['opacity', '0.91'], ['filter', 'contrast(2)']]);
      this.priorities = new Map();
      this.style = { setProperty: (name, value, priority) => {
        this.values.set(name, value);
        this.priorities.set(name, priority);
      }, removeProperty: name => { this.values.delete(name); this.priorities.delete(name); } };
    }
  }
  const previewMoon = new Element('weather-orb-overlay--preview is-moon');
  const dropdownMoon = new Element('weather-orb-overlay--dropdown is-moon');
  const sun = new Element('weather-orb-overlay--dropdown is-sun');
  const nodes = [previewMoon, dropdownMoon, sun];
  const shadowRoot = {
    querySelector: () => null,
    querySelectorAll: selector => nodes.filter(node => selector.split(',').some(part =>
      [...part.matchAll(/\.([\w-]+)/g)].every(([, name]) => node.classes.has(name))
    )),
  };
  const apply = new Function('HTMLElement', `${declaration}\nreturn lockHeaderWeatherMainTemperatureTypography;`)(Element);
  apply({ shadowRoot, dataset: { weatherVariant: 'header' } });
  for (const moon of [previewMoon, dropdownMoon]) {
    assert.equal(moon.values.has('opacity'), false, 'Moon opacity belongs to the live sky/crossfade instead of a fixed inline value');
    assert.equal(moon.values.has('filter'), false, 'Moon color correction belongs to the raster');
    assert.equal(moon.priorities.has('opacity'), false);
    assert.equal(moon.priorities.has('filter'), false);
  }
  assert.equal(sun.values.get('opacity'), '0.91');
  assert.equal(sun.values.get('filter'), 'contrast(2)');
});

test('weather menu publishes a transition even when the widget updated its dataset first', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const declaration = source.match(/  function syncHeaderWeatherExpandedState\([^)]*\) \{[\s\S]*?\n  \}/)[0];
  const active = new Set(), events = [], focused = [], frames = new Map(), startingStates = [], refreshed = [];
  let nextFrame = 0;
  const viewport = { innerWidth: 390,
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
    getComputedStyle: () => ({ get transform() { startingStates.push(header.hasAttribute('data-weather-curtain-open')); return 'none'; } }),
  };
  const paintFrame = () => {
    const queued = [...frames.values()];
    frames.clear();
    queued.forEach(callback => callback());
  };
  const body = { classList: {
    contains: value => active.has(value),
    toggle: (value, force) => force ? active.add(value) : active.delete(value),
  } };
  const sync = new Function(
    'document', 'window', 'emitHeaderWeatherEvent', 'syncHeaderWeatherDropdownPlacement',
    'applyHeaderWeatherSkyBackdrop',
    'syncHeaderWeatherShootingStars', 'syncHeaderWeatherToggleArrow',
    'scheduleHeaderWeatherReadingsSync', 'syncHeaderWeatherCachedOrbPhase',
    `${declaration}\nreturn syncHeaderWeatherExpandedState;`,
  )({ body, activeElement: body }, viewport,
    (type, expanded) => events.push([type, expanded]), () => {}, () => {}, () => {}, () => {},
    target => refreshed.push(['readings', target]), target => refreshed.push(['orb', target]));
  const attributes = new Map();
  const element = selector => ({
    isConnected: true,
    getAttribute: () => host.dataset.weatherExpanded,
    focus: options => focused.push([selector, options.preventScroll]),
    contains: () => false,
    hasAttribute: attribute => attributes.get(selector)?.has(attribute) || false,
    setAttribute: attribute => element(selector).toggleAttribute(attribute, true),
    toggleAttribute: (attribute, enabled) => {
      if (!attributes.has(selector)) attributes.set(selector, new Set());
      const current = attributes.get(selector);
      if (enabled) current.add(attribute); else current.delete(attribute);
    },
  });
  const header = element('header');
  const host = { ...element('host'), dataset: { weatherExpanded: 'true' },
    closest: () => header, shadowRoot: { querySelector: element },
  };
  sync(host);
  sync(host);
  assert.equal(frames.size, 1, 'repeated updates schedule one opening');
  assert.equal(header.hasAttribute('data-weather-curtain-open'), false);
  paintFrame();
  assert.deepEqual(startingStates, [false], 'the browser resolves the starting style before either target changes');
  assert.equal(host.hasAttribute('data-weather-curtain-open'), true);
  assert.equal(header.hasAttribute('data-weather-curtain-open'), true);
  assert.equal(attributes.get('.weather-header-preview').has('inert'), true);
  host.dataset.weatherExpanded = 'false';
  sync(host);
  assert.equal(host.hasAttribute('data-weather-curtain-open'), false);
  assert.equal(header.hasAttribute('data-weather-curtain-open'), false);
  assert.equal(attributes.get('.weather-header-preview').has('inert'), false);
  assert.deepEqual(events, [['site-shell:weather-toggle', true], ['site-shell:weather-toggle', false]]);
  assert.deepEqual(focused, [['.weather-header-trigger', true]], 'opening focus waits until the render settles');

  host.dataset.weatherExpanded = 'true';
  sync(host);
  host.dataset.weatherExpanded = 'false';
  sync(host);
  paintFrame();
  assert.equal(header.hasAttribute('data-weather-curtain-open'), false, 'a pending opening cannot resurrect the curtain');
  assert.deepEqual(refreshed, [['readings', host], ['orb', host]], 'only closing a visible curtain refreshes the preview');
});

test('a late curtain timer keeps the exiting panel while its opacity is still changing', async () => {
  const { useHeaderWeatherPanelPresence } = await import('../3d-weather-codrops-main/src/weather-lifecycle.mjs');
  const hostAttributes = new Set(['data-weather-curtain-open', 'data-weather-curtain-armed']);
  const timers = new Map(), writes = [], delays = [];
  let handle = 0, onAttribute, cleanup, opacity = '0.2', stateIndex = 0;
  const host = {
    matches: selector => selector === '.header-weather-widget',
    hasAttribute: attribute => hostAttributes.has(attribute),
    setAttribute: attribute => hostAttributes.add(attribute),
    removeAttribute: attribute => hostAttributes.delete(attribute),
  };
  const view = {
    matchMedia: () => ({ matches: true }),
    getComputedStyle: () => ({
      opacity,
      getPropertyValue: name => name === '--weather-curtain-duration' ? '1150ms' : '',
    }),
    setTimeout: (callback, delay) => { timers.set(++handle, callback); delays.push(delay); return handle; },
    clearTimeout: id => timers.delete(id),
    MutationObserver: class {
      constructor(callback) { onAttribute = callback; }
      observe() {}
      disconnect() {}
    },
  };
  const panel = { ownerDocument: { defaultView: view }, getRootNode: () => ({ host }),
    addEventListener() {}, removeEventListener() {},
  };
  const React = {
    useState(initial) {
      if (initial === 0) return [initial, () => assert.fail('closed panel must not tick')];
      const state = stateIndex++;
      return [true, value => writes.push([state, value])];
    },
    useEffect: run => assert.equal(run(), undefined, 'no minute timer while closing'),
    useLayoutEffect: run => { cleanup = run(); },
  };
  const state = useHeaderWeatherPanelPresence(React, false, { current: panel });
  assert.equal(state.panelPresent, true);
  host.removeAttribute('data-weather-curtain-open');
  onAttribute();
  timers.get(1)();
  assert.deepEqual(delays, [1300, 150]);
  assert.deepEqual(writes, []);
  assert.equal(host.hasAttribute('data-weather-curtain-armed'), true);
  opacity = '0';
  timers.get(2)();
  assert.deepEqual(writes, [[1, false], [0, false]]);
  assert.equal(host.hasAttribute('data-weather-curtain-armed'), false);
  cleanup();
});

test('mobile weather menu uses the visual viewport with the header collapsed', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const declaration = source.match(/  function syncHeaderWeatherDropdownPlacement\([^)]*\) \{[\s\S]*?\n  \}/)[0];
  const frameStyle = new Map(), panelStyle = new Map();
  const style = values => ({
    getPropertyValue: name => values.get(name),
    setProperty: (name, value) => values.set(name, value),
  });
  const parent = { offsetHeight: 80, getBoundingClientRect: () => ({ top: 65, height: 80 }) };
  const dropdown = { parentElement: { offsetParent: parent, style: style(frameStyle) }, style: style(panelStyle) };
  const row = { getBoundingClientRect: () => ({ width: 390, height: 40, bottom: 194 }) };
  const headerProperties = new Map(), headerAttributes = new Set();
  const header = { ...row, offsetHeight: 184, querySelectorAll: () => [row],
    hasAttribute: name => headerAttributes.has(name), setAttribute: name => headerAttributes.add(name),
    style: { getPropertyValue: name => headerProperties.get(name),
      setProperty: (name, value) => headerProperties.set(name, value) },
  };
  const host = { closest: () => header, shadowRoot: { querySelector: () => dropdown } };
  const window = {
    innerWidth: 390, visualViewport: { offsetTop: 24, height: 500 },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
  };
  const sync = new Function('window', `${declaration}\nreturn syncHeaderWeatherDropdownPlacement;`)(window);
  sync(host);
  // The frame leaves 16px above the panel and the panel leaves 10px below.
  assert.equal(frameStyle.get('top'), '-25.00px');
  assert.equal(panelStyle.get('max-height'), '474.00px');
  window.visualViewport.height = 330; // keyboard opens without changing viewport width
  sync(host);
  assert.equal(frameStyle.get('top'), '-25.00px');
  assert.equal(panelStyle.get('max-height'), '304.00px');
  window.visualViewport.height = 500;
  assert.equal(headerProperties.get('--weather-curtain-distance'), '184px');

  window.innerWidth = 1440;
  sync(host);
  assert.equal(frameStyle.get('top'), '145.00px');
  assert.equal(panelStyle.get('max-height'), 'min(78dvh, 304.00px)');
});

test('weather menu arrow stays inside its pill and animates only actual expanded-state changes', async t => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const names = ['ensureHeaderWeatherToggleArrowBase', 'stopHeaderWeatherToggleArrowAnimation', 'playHeaderWeatherToggleArrowAnimation', 'syncHeaderWeatherToggleArrow'];
  const declarations = names.map(name => source.match(new RegExp(`  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`))[0]).join('\n');
  const constants = ['HEADER_WEATHER_TOGGLE_ARROW_CLOSED', 'HEADER_WEATHER_TOGGLE_ARROW_OPEN']
    .map(name => source.match(new RegExp(`  const ${name} = [^;]+;`))[0]).join('\n');
  const initialize = new Function('document', 'getComputedStyle', `${constants}\n${declarations}\nreturn { sync: syncHeaderWeatherToggleArrow, stop: stopHeaderWeatherToggleArrowAnimation };`);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const createHarness = ({ expanded = false, values = {} } = {}) => {
    const properties = new Map([
      ['position', ['absolute', 'important']], ['right', ['-9.906px', 'important']],
      ['bottom', ['-1px', 'important']], ['transform', ['rotate(0deg)', 'important']],
    ]);
    const classes = new Set();
    const animations = [];
    const icon = {
      dataset: { arrowBaseReady: 'true' }, textContent: '⌄',
      style: { setProperty: (name, value, priority = '') => properties.set(name, [value, priority]), removeProperty: name => properties.delete(name) },
      classList: { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) }, setAttribute() {},
      animate(frames, options) {
        let resolve;
        let reject;
        const animation = {
          frames, options, cancelled: false,
          finished: new Promise((onResolve, onReject) => { resolve = onResolve; reject = onReject; }),
          cancel() { this.cancelled = true; reject(new Error('Cancelled')); }, finish() { resolve(); },
        };
        animations.push(animation);
        return animation;
      },
    };
    const trigger = { getAttribute: () => String(expanded) };
    const host = {
      isConnected: true, dataset: { weatherMounted: 'true', weatherExpanded: String(expanded) },
      shadowRoot: { querySelector: selector => selector === '.weather-header-trigger' ? trigger : icon },
    };
    const document = { hidden: false };
    const api = initialize(document, () => ({ getPropertyValue: name => values[name] || '' }));
    return {
      host, icon, document, properties, classes, animations, stop: () => api.stop(host), sync: () => api.sync(host),
      setExpanded(value) { expanded = value; host.dataset.weatherExpanded = String(value); },
    };
  };

  await t.test('initial synchronization migrates old offsets without changing the glyph size or starting a spin', () => {
    for (const expanded of [false, true]) {
      const ui = createHarness({ expanded });
      ui.sync();
      assert.equal(ui.properties.get('position')[0], 'relative');
      assert.equal(ui.properties.get('flex')[0], '0 0 7.906px');
      assert.equal(ui.properties.get('align-self')[0], 'center');
      assert.equal(ui.properties.get('width')[0], '7.906px');
      assert.equal(ui.properties.get('height')[0], '7.906px');
      for (const edge of ['left', 'right', 'top', 'bottom']) assert.equal(ui.properties.get(edge)[0], 'auto');
      assert.equal(ui.properties.has('transform'), false, 'inline transforms must not freeze the CSS bounce');
      assert.equal(ui.properties.get('opacity')[1], '');
      assert.equal(ui.classes.has('is-open'), expanded);
      ui.sync();
      assert.equal(ui.animations.length, 0);
    }
  });

  await t.test('open and close spin in opposite directions once and preserve the CSS orientation', async () => {
    const ui = createHarness();
    ui.sync();
    ui.setExpanded(true);
    ui.sync();
    ui.sync();
    assert.equal(ui.animations.length, 1);
    assert.deepEqual(ui.animations[0].frames, [{ rotate: '0deg' }, { rotate: '1080deg' }]);
    assert.equal(ui.animations[0].options.duration, 1800);
    assert.equal(ui.properties.get('--arrow-rotate')[0], 'rotate(0deg)');
    ui.setExpanded(false);
    ui.sync();
    assert.equal(ui.animations[0].cancelled, true);
    assert.deepEqual(ui.animations[1].frames, [{ rotate: '0deg' }, { rotate: '-1080deg' }]);
    assert.equal(ui.properties.get('--arrow-rotate')[0], 'rotate(90deg)');
    await settle();
    assert.equal(ui.host.__weatherToggleArrowAnimation, ui.animations[1], 'stale cancellation cannot clear a newer spin');
    ui.animations[1].finish();
    await settle();
    assert.equal(ui.host.__weatherToggleArrowAnimation, null);
    ui.sync();
    assert.equal(ui.animations.length, 2);
  });

  await t.test('the weather arrow reads shared timing, easing and turn tokens', async () => {
    for (const [duration, turns, expectedMs, expectedDegrees] of [['2.4s', '4', 2400, 1440], ['650ms', '2', 650, 720], ['invalid', '-1', 1800, 1080]]) {
      const ui = createHarness({ values: {
        '--site-arrow-activation-duration': duration,
        '--site-arrow-activation-turn-count': turns,
        '--site-arrow-activation-easing': 'ease-in-out',
      } });
      ui.sync(); ui.setExpanded(true); ui.sync();
      assert.equal(ui.animations[0].options.duration, expectedMs);
      assert.equal(ui.animations[0].options.easing, 'ease-in-out');
      assert.equal(ui.animations[0].frames[1].rotate, `${expectedDegrees}deg`);
      assert.ok(ui.animations[0].frames.every(frame => !('transform' in frame)), 'spin must compose with the independent CSS bounce');
      ui.stop();
      await settle();
    }
  });

  await t.test('hidden, disconnected and unmounted hosts cancel active spins without replaying them', async () => {
    for (const state of ['hidden', 'disconnected', 'unmounted']) {
      const ui = createHarness();
      ui.sync(); ui.setExpanded(true); ui.sync();
      if (state === 'hidden') ui.document.hidden = true;
      if (state === 'disconnected') ui.host.isConnected = false;
      if (state === 'unmounted') ui.host.dataset.weatherMounted = 'false';
      ui.sync();
      await settle();
      assert.equal(ui.animations[0].cancelled, true);
      assert.equal(ui.host.__weatherToggleArrowAnimation, null);
      ui.document.hidden = false; ui.host.isConnected = true; ui.host.dataset.weatherMounted = 'true';
      ui.sync();
      assert.equal(ui.animations.length, 1);
    }
    const unmount = source.match(/  function unmountHeaderWeatherWidget\(\) \{[\s\S]*?\n  \}/)[0];
    assert.match(unmount, /stopHeaderWeatherToggleArrowAnimation\(host\)/);
  });

  await t.test('missing WAAPI preserves the arrow state and CSS bounce without throwing', () => {
    const ui = createHarness();
    ui.icon.animate = undefined;
    ui.sync(); ui.setExpanded(true);
    assert.doesNotThrow(ui.sync);
    assert.equal(ui.classes.has('is-open'), true);
    assert.equal(ui.properties.get('--arrow-rotate')[0], 'rotate(0deg)');
    assert.equal(ui.animations.length, 0);
  });
});

test('header Sun preserves CSS geometry while rendering native retina and pinch-zoom pixels in one scaling pass', async () => {
  const runnable = await sunSceneVmDeclarations();
  const context = {
    solarPosition,
    performance: { now: () => 0 },
    THREE: { MathUtils: { degToRad: value => value * Math.PI / 180 }, Clock: class {},
      Color: class { setRGB(r, g, b) { Object.assign(this, { r, g, b }); } },
      Vector2: class { constructor(x, y) { this.x = x; this.y = y; } } },
    window: { devicePixelRatio: 3, visualViewport: { scale: 1, addEventListener() {}, removeEventListener() {} }, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {} },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
  };
  const Scene = runInNewContext(`${runnable}\nHeaderWeatherSunScene;`, context);

  for (const [dpr, zoom] of [[1, 1], [2, 1], [3, 1], [3, 2], [3, 5]]) {
    context.window.devicePixelRatio = dpr;
    context.window.visualViewport.scale = zoom;
    const canvas = { clientWidth: 100, clientHeight: 60, dataset: {} };
    const scene = new Scene(canvas);
    let pixelRatio;
    let cssDimensions;
    scene.renderer = {
      setPixelRatio: value => { pixelRatio = value; },
      getPixelRatio: () => pixelRatio,
      setSize: (width, height, updateStyle) => {
        cssDimensions = [width, height, updateStyle];
        canvas.width = Math.floor(width * pixelRatio);
        canvas.height = Math.floor(height * pixelRatio);
      },
    };
    let view;
    scene.camera = { updateProjectionMatrix() {}, setViewOffset: (...values) => { view = values; } };
    scene.resize();
    const expectedRatio = Math.min(dpr * zoom, 1024 / 100);
    assert.equal(pixelRatio, expectedRatio);
    assert.deepEqual(cssDimensions, [100, 60, false], 'setSize must receive CSS dimensions rather than already multiplied backing dimensions');
    assert.equal(canvas.width, Math.floor(100 * expectedRatio));
    assert.equal(canvas.height, Math.floor(60 * expectedRatio));
    assert.equal(scene.camera.aspect, 100 / 60);
    assert.equal(scene.viewportOverscan, 2.25);
    assert.deepEqual(view, [100 / 2.25, 60 / 2.25, (100 / 2.25 - 100) / 2, (60 / 2.25 - 60) / 2, 100, 60]);
  }
});

test('header Sun advances at physical hourly speed from absolute UTC and retains phase after remount', async () => {
  const runnable = await sunSceneVmDeclarations();
  const context = {
    solarPosition,
    performance: { now: () => 0 },
    THREE: { MathUtils: { degToRad: value => value * Math.PI / 180 }, Clock: class {},
      Color: class { setRGB(r, g, b) { Object.assign(this, { r, g, b }); } },
      Vector2: class { constructor(x, y) { this.x = x; this.y = y; } } },
    window: { visualViewport: { addEventListener() {}, removeEventListener() {} }, addEventListener() {}, removeEventListener() {} },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
  };
  const { Scene, epoch, rate } = runInNewContext(`${runnable}\n({ Scene: HeaderWeatherSunScene, epoch: SOLAR_MODEL_EPOCH_MS, rate: solarRotationRateDegPerDay });`, context);
  const scene = new Scene({ dataset: {} });
  scene.reducedMotion = true;
  scene.sunMesh = { rotation: { y: 0 } };
  scene.updateAnimation(epoch);
  const start = scene.sunMesh.rotation.y;
  const later = epoch + 3600000;
  scene.updateAnimation(later);
  const expected = rate(0) * Math.PI / 180 / 24;
  assert.ok(Math.abs(scene.sunMesh.rotation.y - start - expected) < 1e-10);
  assert.ok(expected > 0.009 && expected < 0.01, 'an hour is about half a degree rather than two artificial full turns');
  assert.equal(scene.solarDaysUniform.value, 1 / 24);
  const remounted = new Scene({ dataset: {} });
  remounted.sunMesh = { rotation: {} };
  remounted.updateAnimation(later);
  assert.equal(remounted.sunMesh.rotation.y, scene.sunMesh.rotation.y);
  assert.equal(remounted.solarDaysUniform.value, scene.solarDaysUniform.value);
  assert.doesNotThrow(() => Scene.prototype.updateAnimation.call({ sunMesh: null }, later));
});

test('both celestial bootstraps pass the shared live server clock without using cached observations or forecast noon as UTC', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const pending = [parse(source, { ecmaVersion: 'latest', sourceType: 'script' })];
  const clocks = [];
  let appearanceCallback;
  while (pending.length) {
    const node = pending.pop();
    if (node.type === 'Property' && node.key?.name === 'getTimeMs') clocks.push(node.value);
    if (node.type === 'Property' && node.key?.name === 'onAppearanceChange') appearanceCallback = node.value;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) pending.push(...value.filter(item => item?.type));
      else if (value?.type) pending.push(value);
    }
  }
  assert.equal(clocks.length, 2, 'Sun and Moon mounts each receive the same shared clock for their preview/dropdown consumers');
  assert.ok(clocks.every(node => node.type === 'Identifier' && node.name === 'getHeaderWeatherNowMs'));
  let correctedTime = Date.parse('2026-03-20T06:00:00Z');
  const liveClock = () => correctedTime;
  const rendererClock = new Function('getHeaderWeatherNowMs', `return (${source.slice(clocks[0].start, clocks[0].end)});`)(liveClock);
  assert.equal(rendererClock, liveClock, 'the renderer receives a live callback rather than a sampled weather timestamp');
  assert.equal(rendererClock(), correctedTime);
  correctedTime += 3600000;
  assert.equal(rendererClock(), correctedTime);
  assert.ok(appearanceCallback, 'the shared mount must synchronize native image recovery and its halo');
  const writes = new Map();
  const mountToken = {};
  const overlay = { __sunSceneMountToken: mountToken, dataset: {}, style: { setProperty: (name, value) => writes.set(name, value) } };
  const applyAppearance = new Function('overlay', 'mountToken', `return (${source.slice(appearanceCallback.start, appearanceCallback.end)});`)(overlay, mountToken);
  const appearance = { recoveryFilter: 'grayscale(1)', glowRgb: '255 255 255', elevationDeg: 14.8081 };
  applyAppearance(appearance);
  assert.equal(writes.get('--orb-sun-recovery-filter'), 'grayscale(1)');
  assert.equal(writes.get('--orb-sun-glow-rgb'), '255 255 255');
  assert.equal(overlay.dataset.sunElevation, '14.808', 'the DOM diagnostic must expose finite geometric elevation in degrees');
  for (const elevationDeg of [undefined, NaN, Infinity]) {
    applyAppearance({ ...appearance, elevationDeg });
    assert.equal(overlay.dataset.sunElevation, 'unknown', 'missing astronomy must not expose a misleading numeric diagnostic');
  }
  applyAppearance(appearance);
  overlay.__sunSceneMountToken = null;
  applyAppearance({ recoveryFilter: 'stale', glowRgb: 'stale', elevationDeg: -.8 });
  assert.equal(writes.get('--orb-sun-recovery-filter'), 'grayscale(1)', 'a disposed renderer cannot write recovery styles after remount');
  assert.equal(writes.get('--orb-sun-glow-rgb'), '255 255 255');
  assert.equal(overlay.dataset.sunElevation, '14.808', 'a stale callback cannot overwrite the current renderer diagnostic');
});

test('weather server time preserves UTC across browser timezones and avoids the localized root redirect', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  const bootstrap = ast.body.find(node => node.type === 'ExpressionStatement' &&
    node.expression.type === 'CallExpression' && node.expression.callee.id?.name === 'siteShellBootstrap')?.expression.callee;
  assert.ok(bootstrap, 'the clock helpers must remain in the shared site shell');
  const declaration = name => {
    const node = bootstrap.body.body.find(item => item.type === 'FunctionDeclaration' && item.id?.name === name);
    assert.ok(node, `siteShellBootstrap must declare clock helper ${name}`);
    return source.slice(node.start, node.end);
  };
  const expected = Date.UTC(2026, 10, 4, 15, 6, 39, 771);
  const naive = '2026-11-04T15:06:39.7718954';
  let clientNow, clientTick;
  const requests = [];
  const parsedInputs = [];
  class ClientDate extends Date {
    static now() { return clientNow; }
    static parse(value) {
      // Model strict portable input support, without assuming an observed
      // parsing failure in any particular browser engine.
      parsedInputs.push(value);
      const fraction = value.match(/\.(\d+)/)?.[1];
      if ((fraction && fraction.length !== 3) || /[+-]\d{4}$/.test(value)) return NaN;
      return Date.parse(value);
    }
  }
  const helpers = new Function('window', 'fetch', 'Date', 'performance', `
    ${declaration('parseHeaderWeatherServerTimestamp')}
    ${declaration('getHeaderWeatherTimeSources')}
    ${declaration('fetchHeaderWeatherSourceTimeMs')}
    return { parse: parseHeaderWeatherServerTimestamp, sources: getHeaderWeatherTimeSources, fetchTime: fetchHeaderWeatherSourceTimeMs };
  `)({ location: { origin: 'https://example.com' } }, async (url, options) => {
    requests.push({ url: new URL(url), options });
    clientNow = expected + 100;
    clientTick = 400;
    return { ok: true, headers: { get: name => name === 'date' ? new Date(expected).toUTCString() : null },
      json: async () => ({ dateTime: naive, utc_datetime: '2026-11-04T15:06:39.7718954+00:00' }) };
  }, ClientDate, { now: () => clientTick });
  const sources = helpers.sources();
  assert.equal(sources[0].id, 'origin-date-header');
  assert.equal(sources[0].url, 'https://example.com/site.webmanifest', 'same-origin time must use a static route without the root language redirect');
  assert.equal(sources[0].mode, 'same-origin');
  for (const item of sources.filter(item => item.type === 'json-field')) assert.equal(item.timeZone, 'UTC');
  const previousTimeZone = process.env.TZ;
  try {
    for (const timeZone of ['UTC', 'Europe/Berlin', 'America/New_York']) {
      process.env.TZ = timeZone;
      if (timeZone === 'Europe/Berlin') assert.notEqual(Date.parse(naive), expected, 'the fixture must reproduce the former one-hour CET parsing error');
      assert.equal(helpers.parse(naive, 'UTC'), expected, `${timeZone}: a timezone-less TimeAPI UTC value must remain UTC`);
      assert.equal(helpers.parse('2026-11-04T15:06', 'UTC'), Date.UTC(2026, 10, 4, 15, 6));
      assert.equal(helpers.parse('2026-11-04T15:06:39.1', 'UTC'), Date.UTC(2026, 10, 4, 15, 6, 39, 100));
      assert.equal(helpers.parse('2026-11-04T15:06:39.12', 'UTC'), Date.UTC(2026, 10, 4, 15, 6, 39, 120));
      for (const explicit of ['2026-11-04T15:06:39.771Z', '2026-11-04T16:06:39.771+01:00', '2026-11-04T11:06:39.771-0400']) {
        assert.equal(helpers.parse(explicit, 'UTC'), expected, 'explicit zone offsets must not receive a second UTC suffix');
      }
      assert.equal(helpers.parse(naive), Date.parse(naive), 'UTC normalization must apply only to a source explicitly marked UTC');
      for (const item of sources) {
        clientNow = expected - 100;
        clientTick = 200;
        const sample = await helpers.fetchTime(item);
        assert.equal(sample.timeMs, expected + 100 - (item.type === 'date-header' ? 771 : 0), `${timeZone}: UTC is estimated at receipt with monotonic RTT compensation`);
        assert.equal(sample.tickMs, 400);
        const request = requests.at(-1);
        assert.ok(request.url.searchParams.has('_ts'));
        assert.equal(request.options.cache, 'no-store');
        assert.equal(request.options.credentials, 'omit');
      }
    }
  } finally {
    if (previousTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimeZone;
  }
  assert.equal(helpers.parse(expected, 'UTC'), expected);
  assert.equal(helpers.parse(Math.floor(expected / 1000), 'UTC'), Math.floor(expected / 1000) * 1000);
  assert.equal(helpers.parse(0, 'UTC'), 0);
  assert.equal(helpers.parse(new Date(expected).toUTCString(), 'UTC'), expected - 771);
  assert.ok(parsedInputs.includes('2026-11-04T15:06:39.771Z'), 'extended API precision must be truncated to portable milliseconds before Date.parse');
  assert.ok(parsedInputs.includes('2026-11-04T15:06:39.100Z'));
  assert.ok(parsedInputs.includes('2026-11-04T15:06:39.120Z'), 'short fractional values must preserve their instant while being padded');
  assert.ok(parsedInputs.includes('2026-11-04T11:06:39.771-04:00'), 'basic numeric offsets must become the portable colonized form');
  for (const invalid of [null, undefined, NaN, Infinity, '', 'not-a-time', '04/11/2026 15:06:39', '2026-11-04', {}, []]) {
    assert.ok(Number.isNaN(helpers.parse(invalid, 'UTC')), 'unsupported timestamps must fail rather than silently shift the solar clock');
  }
});

async function serverClockHarness() {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const body = parse(source, { ecmaVersion: 'latest', sourceType: 'script' }).body
    .find(node => node.expression?.callee?.id?.name === 'siteShellBootstrap').expression.callee.body.body;
  const names = ['headerWeatherServerClock', 'headerWeatherServerTimeSyncedAt', 'headerWeatherServerTimeSyncPromise',
    'HEADER_WEATHER_TIME_SYNC_INTERVAL', 'HEADER_WEATHER_TIME_SYNC_TIMEOUT', 'HEADER_WEATHER_MAX_CLOCK_DRIFT_MS'];
  const variables = body.filter(node => node.type === 'VariableDeclaration' && node.declarations.some(item => names.includes(item.id.name)))
    .map(node => source.slice(node.start, node.end)).join('\n');
  const declarations = await solarShellDeclarations(['getHeaderWeatherNowMs', 'getHeaderWeatherTimeSources',
    'withHeaderWeatherTimeout', 'parseHeaderWeatherServerTimestamp', 'fetchHeaderWeatherSourceTimeMs', 'syncHeaderWeatherClockWithServers']);
  const base = Date.UTC(2026, 10, 6, 12), clock = { wall: base, tick: 1000, replyTime: base };
  const timers = new Map(), requests = [];
  const reply = (time = clock.replyTime, age = null) => ({ ok: true,
    headers: { get: name => name === 'date' ? new Date(time).toUTCString() : name === 'age' ? age : null },
    json: async () => ({ utc_datetime: new Date(time).toISOString(), dateTime: new Date(time).toISOString() }) });
  let respond = async () => reply();
  class ClientDate extends Date { static now() { return clock.wall; } }
  const api = new Function('Date', 'performance', 'fetch', 'window', `${variables}\n${declarations};
    return { now: getHeaderWeatherNowMs, sync: syncHeaderWeatherClockWithServers,
      fetchTime: fetchHeaderWeatherSourceTimeMs, sources: getHeaderWeatherTimeSources,
      state: () => ({ clock: headerWeatherServerClock, syncedAt: headerWeatherServerTimeSyncedAt }) };`)(
    ClientDate, { now: () => clock.tick }, (url, options) => { requests.push({ url, options }); return respond(url, options); },
    { location: { origin: 'https://clock.example' },
      setTimeout(callback, milliseconds) { const id = timers.size + 1; timers.set(id, { callback, milliseconds }); return id; },
      clearTimeout: id => timers.delete(id) });
  return { ...api, base, clock, reply, requests, timers, respond: callback => { respond = callback; } };
}

test('server UTC anchors to monotonic elapsed time and ignores later device-clock corrections', async () => {
  const h = await serverClockHarness();
  assert.equal(h.now(), h.base, 'before a successful sync only the local clock is available');
  await h.sync(true); assert.equal(h.now(), h.base);
  h.clock.tick += 1000; h.clock.wall += 24 * 3600000;
  assert.equal(h.now(), h.base + 1000);
  h.clock.tick += 1500; h.clock.wall -= 48 * 3600000;
  assert.equal(h.now(), h.base + 2500, 'an OS wall-clock jump cannot move astronomy or solar palette after synchronization');
  assert.equal(h.timers.size, 0);
});

test('repeat server synchronization slews forward and backward without a time discontinuity', async t => {
  for (const correction of [10000, -10000]) await t.test(`${correction}ms correction`, async () => {
    const h = await serverClockHarness(); await h.sync(true);
    h.clock.tick += 1800000; const before = h.now(); h.clock.replyTime = before + correction;
    await h.sync(); assert.equal(h.now(), before, 'normal resync must not snap visible sky positions');
    let previous = h.now();
    for (let seconds = 1; seconds <= 200; seconds++) {
      h.clock.tick += 1000; const next = h.now(), step = next - previous;
      assert.ok(step >= 950 && step <= 1050, 'UTC remains monotonic at normal speed within50ms/s correction'); previous = next;
    }
    assert.equal(h.now(), before + 200000 + correction); assert.equal(h.timers.size, 0);
  });
});

test('sync cadence uses monotonic elapsed time while resume forces a fresh immediate UTC anchor', async () => {
  const h = await serverClockHarness(); await h.sync(true);
  h.clock.wall += 8 * 3600000; h.clock.replyTime += 8 * 3600000;
  await h.sync(); assert.equal(h.requests.length, 1, 'wall-clock jumps must not trigger the ordinary half-hour cadence');
  assert.equal(h.now(), h.base, 'this models Windows performance.now pausing during sleep');
  await h.sync(true); assert.equal(h.requests.length, 2); assert.equal(h.now(), h.base + 8 * 3600000, 'visibility resume must not take160hours to slew an8hour sleep gap');
  h.clock.tick += 1800000; h.clock.replyTime += 1800000;
  await h.sync(); assert.equal(h.requests.length, 3);
});

test('ordinary synchronization coalesces requests and a forced resume supersedes an older pending sample', async () => {
  const h = await serverClockHarness(), replies = [];
  h.respond(() => new Promise(resolve => replies.push(resolve)));
  const old = h.sync(), same = h.sync(); assert.equal(h.requests.length, 1);
  const fresh = h.sync(true); assert.equal(h.requests.length, 2, 'resume starts a new request instead of trusting a pre-sleep response');
  replies[1](h.reply(h.base)); await fresh; assert.equal(h.now(), h.base);
  replies[0](h.reply(h.base - 60000)); await Promise.all([old, same]);
  assert.equal(h.now(), h.base, 'late old responses cannot overwrite the resumed server anchor'); assert.equal(h.timers.size, 0);
});

test('a failed resynchronization retains the last valid monotonic clock instead of returning to device time', async () => {
  const h = await serverClockHarness(); await h.sync(true);
  h.clock.tick += 4000; h.clock.wall -= 3600000; h.respond(async () => { throw new Error('offline'); });
  await h.sync(true); assert.equal(h.now(), h.base + 4000);
  assert.equal(h.requests.length, 2, 'one same-origin time source per attempt');
  for (const { url } of h.requests) assert.equal(new URL(url).origin, 'https://clock.example');
  assert.equal(h.timers.size, 0);
});

test('source samples compensate monotonic RTT and HTTP cache Age independently of the device clock', async () => {
  const h = await serverClockHarness();
  h.respond(async () => { h.clock.tick += 200; h.clock.wall += 3600000; return h.reply(h.base - 60000, '60'); });
  const sample = await h.fetchTime(h.sources()[0]);
  assert.equal(sample.timeMs, h.base + 100); assert.equal(sample.tickMs, 1200);
  assert.ok(h.requests[0].url.startsWith('https://clock.example/site.webmanifest?'));
  for (const age of ['-1', '1.5', 'NaN', 'Infinity', '9007199254740992']) {
    h.respond(async () => h.reply(h.base, age));
    await assert.rejects(h.fetchTime(h.sources()[0]), /invalid Age/);
  }
});

test('the actual visibility handler forces server synchronization after a suspended tab returns', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const begin = source.indexOf('    host.__weatherAstroVisibilityHandler = () => {');
  const end = source.indexOf('\n    };', begin);
  assert.ok(begin >= 0 && end > begin); const calls = [], host = {}, document = { hidden: true };
  new Function('host', 'document', 'stopHeaderWeatherToggleArrowAnimation', 'syncHeaderWeatherClockWithServers',
    'syncVisibleFrame', 'scheduleHeaderWeatherOrbSync', 'refreshHeaderWeatherLifecycle', source.slice(begin, end + 7))(
    host, document, () => {}, async force => { calls.push(force); }, () => {}, () => {}, async () => {});
  host.__weatherAstroVisibilityHandler(); assert.deepEqual(calls, []);
  document.hidden = false; host.__weatherAstroVisibilityHandler(); assert.deepEqual(calls, [true]);
});

test('weather locale animation retains its requested timing under system reduced motion', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const declaration = source.match(/    const playWeatherLocaleSwitchAnimation = async durationMs => \{[\s\S]*?\n    \};/)[0];
  const durations = [];
  const classes = new Set();
  let host = { animate: (frames, options) => { durations.push(options.duration); return { finished: Promise.resolve() }; } };
  const play = new Function('getHeaderWeatherHost', 'wait', 'window', `${declaration}\nreturn playWeatherLocaleSwitchAnimation;`)(
    () => host,
    duration => { durations.push(duration); return Promise.resolve(); },
    { matchMedia: () => ({ matches: true }) }
  );
  await play(900);
  host = { classList: { add: value => classes.add(value), remove: value => classes.delete(value) } };
  await play(900);
  assert.deepEqual(durations, [900, 900]);
  assert.equal(classes.size, 0, 'the fallback still clears its temporary switching state');
});

test('booking slots use the salon timezone for foreign visitors across DST changes', async () => {
  const source = await readFile(path.join(root, 'assets/js/price-booking.js'), 'utf8');
  const previousTimeZone = process.env.TZ;
  const timing = { safeBlockMinutes: 60, slotStepMinutes: 30 };

  try {
    for (const timeZone of ['Europe/Berlin', 'America/New_York', 'Asia/Tokyo']) {
      process.env.TZ = timeZone;
      const window = { PricePageCatalog: { categories: [] } };
      runInNewContext(source, { window, Intl, Date });
      const catalog = window.PriceBookingCatalog.build('de');

      for (const [date, offset] of [
        ['2026-03-27', '+01:00'], ['2026-03-30', '+02:00'],
        ['2026-10-23', '+02:00'], ['2026-10-26', '+01:00'],
      ]) {
        const busy = [{ start: `${date}T09:00:00${offset}`, end: `${date}T10:00:00${offset}` }];
        const slots = catalog.getAvailableStartTimes(date, timing, busy, {
          calendarConfigured: true,
          now: new Date('2026-01-01T00:00:00Z'),
        });
        assert.equal(slots[0], '10:00', `${timeZone}, ${date}: occupied salon slots must stay unavailable`);
        assert.equal(slots.includes('09:00'), false);
        assert.equal(slots.includes('09:30'), false);
      }

      for (const date of ['2026-03-29', '2026-10-25']) {
        assert.equal(catalog.getAvailableStartTimes(date, timing, [], {
          calendarConfigured: true, now: new Date('2026-01-01T00:00:00Z'),
        }).length, 0, `${timeZone}, ${date}: DST Sundays remain closed`);
      }

      const currentDay = catalog.getAvailableStartTimes('2026-10-26', timing, [], {
        calendarConfigured: true,
        now: new Date('2026-10-26T08:10:00Z'),
      });
      assert.equal(currentDay[0], '09:30', `${timeZone}: only future salon slots may be selected`);
      assert.equal(catalog.getAvailableStartTimes('2026-02-30', timing, [], {
        calendarConfigured: true, now: new Date('2026-01-01T00:00:00Z'),
      }).length, 0, 'invalid calendar dates must not normalize to another day');
    }
  } finally {
    if (previousTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimeZone;
  }
});

test('content header clearance stays stable through header visibility animations', async t => {
  const source = await readFile(path.join(root, 'assets/js/main.js'), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  const callback = ast.body.find(node => node.expression?.callee?.object?.name === 'document' &&
    node.expression.callee.property?.name === 'addEventListener' && node.expression.arguments[0]?.value === 'DOMContentLoaded')?.expression.arguments[1];
  const body = callback?.body?.body;
  assert.ok(Array.isArray(body), 'the actual main callback must be tested');
  const names = new Set(['reservedHeaderHeight', 'reservedHeaderViewportWidth', 'syncContentTopOffsets']);
  const declarations = body.filter(node => node.type === 'VariableDeclaration' &&
    node.declarations.some(declaration => names.has(declaration.id.name)));
  assert.ok(declarations.some(node => node.declarations.some(declaration => declaration.id.name === 'syncContentTopOffsets')));
  const actualCode = declarations.map(node => source.slice(node.start, node.end)).join('\n');
  const initialize = new Function('document', 'window', 'getVisibleHeaderBottom', `
    ${actualCode}
    return syncContentTopOffsets;
  `);
  const createHarness = (width, { height = 220, present = true, visibleBottom = height } = {}) => {
    const values = new Map(), writes = [];
    const state = { visibleBottom, safeArea: '24px', present };
    const header = { offsetHeight: height };
    const bases = { '--section-top-offset-base': '148px', '--hero-top-offset-base': '86px' };
    const document = {
      documentElement: { style: {
        getPropertyValue: name => values.get(name) || '',
        setProperty(name, value) { writes.push([name, value]); values.set(name, value); },
      } },
      querySelector(selector) {
        assert.equal(selector, 'header.header');
        return state.present ? header : null;
      },
    };
    const window = {
      innerWidth: width,
      getComputedStyle: () => ({
        getPropertyValue: name => name === '--safe-top-offset' ? state.safeArea : bases[name] || '',
      }),
    };
    return { header, state, values, writes, bases, window, sync: initialize(document, window, () => state.visibleBottom) };
  };
  const offsets = harness => Object.fromEntries(harness.values);

  for (const width of [375, 820, 1440]) {
    await t.test(`${width}px: hiding and revealing a fixed-height header does not move content`, () => {
      const harness = createHarness(width);
      harness.sync();
      const initial = offsets(harness);
      for (const visibleBottom of [220, 170, 22, 0]) {
        harness.state.visibleBottom = visibleBottom;
        harness.sync();
        assert.deepEqual(offsets(harness), initial, `visible bottom ${visibleBottom} must not change flow clearance`);
      }
    });
  }

  await t.test('an actual weather/header height resize still updates content while the header is hidden', () => {
    const harness = createHarness(1440, { visibleBottom: 0 });
    harness.sync();
    const previous = offsets(harness);
    harness.header.offsetHeight += 80;
    harness.sync();
    for (const name of ['--section-top-offset-dynamic', '--hero-top-offset-dynamic']) {
      assert.ok(parseFloat(harness.values.get(name)) >= parseFloat(previous[name]) + 80,
        `${name} must follow real layout growth even when visible bottom stays zero`);
    }
  });

  await t.test('a missing or zero-height header uses the CSS base offsets', () => {
    for (const options of [{ present: false }, { height: 0 }]) {
      const harness = createHarness(1440, { ...options, visibleBottom: 220 });
      harness.sync();
      assert.deepEqual(offsets(harness), {
        '--section-top-offset-dynamic': harness.bases['--section-top-offset-base'],
        '--hero-top-offset-dynamic': harness.bases['--hero-top-offset-base'],
      });
    }
  });

  await t.test('a one-pixel header oscillation keeps content offsets and performs no root writes', () => {
    const harness = createHarness(390, { height: 184 });
    harness.sync();
    const initial = offsets(harness), writes = harness.writes.length;
    assert.deepEqual(initial, { '--section-top-offset-dynamic': '203px', '--hero-top-offset-dynamic': '199px' });
    for (const height of [183, 184, 185, 183, 184]) {
      harness.header.offsetHeight = height; harness.sync();
      assert.deepEqual(offsets(harness), initial); assert.equal(harness.writes.length, writes);
    }
  });

  await t.test('a persistent two-pixel change is compared with the last reserved height', () => {
    const harness = createHarness(390, { height: 184 });
    harness.sync(); harness.header.offsetHeight = 183; harness.sync();
    harness.header.offsetHeight = 182; harness.sync();
    assert.deepEqual(offsets(harness), { '--section-top-offset-dynamic': '201px', '--hero-top-offset-dynamic': '197px' });
  });

  await t.test('a viewport width change accepts a one-pixel header resize', () => {
    const harness = createHarness(390, { height: 184 });
    harness.sync(); harness.window.innerWidth = 500; harness.header.offsetHeight = 183; harness.sync();
    assert.deepEqual(offsets(harness), { '--section-top-offset-dynamic': '202px', '--hero-top-offset-dynamic': '198px' });
  });

  await t.test('real two-pixel growth and shrinkage both update content clearance', () => {
    for (const [height, section, hero] of [[186, '205px', '201px'], [182, '201px', '197px']]) {
      const harness = createHarness(390, { height: 184 });
      harness.sync(); harness.header.offsetHeight = height; harness.sync();
      assert.equal(harness.values.get('--section-top-offset-dynamic'), section);
      assert.equal(harness.values.get('--hero-top-offset-dynamic'), hero);
    }
  });

  await t.test('missing and zero-height headers clear the prior reservation before returning', () => {
    for (const missing of [true, false]) {
      const harness = createHarness(390, { height: 184 });
      harness.sync();
      if (missing) harness.state.present = false; else harness.header.offsetHeight = 0;
      harness.sync();
      assert.deepEqual(offsets(harness), { '--section-top-offset-dynamic': '148px', '--hero-top-offset-dynamic': '86px' });
      harness.state.present = true; harness.header.offsetHeight = 183; harness.sync();
      assert.deepEqual(offsets(harness), { '--section-top-offset-dynamic': '202px', '--hero-top-offset-dynamic': '198px' });
    }
  });

  await t.test('unchanged normal and fallback offsets do not call root style setters again', () => {
    for (const height of [184, 0]) {
      const harness = createHarness(390, { height });
      harness.sync(); const writes = harness.writes.length;
      harness.sync(); harness.sync();
      assert.equal(harness.writes.length, writes);
    }
  });

  await t.test('CSS base changes still apply while a minor header fluctuation is ignored', () => {
    const harness = createHarness(390, { height: 184 });
    harness.sync(); harness.header.offsetHeight = 183;
    harness.bases['--section-top-offset-base'] = '260px'; harness.bases['--hero-top-offset-base'] = '230px';
    harness.sync();
    assert.deepEqual(offsets(harness), { '--section-top-offset-dynamic': '260px', '--hero-top-offset-dynamic': '230px' });
  });

  await t.test('safe-area clearance remains added once by CSS rather than duplicated in the dynamic values', async () => {
    const harness = createHarness(375);
    harness.sync();
    const initial = offsets(harness);
    harness.state.safeArea = '44px';
    harness.sync();
    assert.deepEqual(offsets(harness), initial);
    const css = postcss.parse(await readFile(path.join(root, 'assets/css/style.css'), 'utf8'));
    for (const property of ['--section-top-offset', '--hero-top-offset']) {
      const declaration = css.nodes.find(node => node.type === 'rule' && node.selector === ':root')
        ?.nodes.find(node => node.type === 'decl' && node.prop === property);
      assert.ok(declaration, `${property} must retain its CSS consumer`);
      assert.equal((declaration.value.match(/var\(--safe-top-offset\)/g) || []).length, 1);
      assert.match(declaration.value, /\+\s*var\(--safe-top-offset\)/);
    }
  });
});

test('theme initialization and toggling work when browser storage is blocked', async () => {
  const source = await readFile(path.join(root, 'assets/js/main.js'), 'utf8');
  const themeCode = source.split('/* ========== THEME TOGGLE ========== */')[1].split('  const scrollRoot =')[0];
  const classes = new Set();
  let toggle;
  const window = new globalThis.EventTarget();
  let label;
  const document = {
    documentElement: { dataset: {} },
    getElementById: () => ({
      textContent: '',
      setAttribute: (name, value) => { label = value; },
      addEventListener: (type, handler) => { toggle = handler; },
    }),
    body: { classList: {
      add: value => classes.add(value),
      contains: value => classes.has(value),
      toggle: (value, active) => active ? classes.add(value) : classes.delete(value),
    } },
  };
  const storage = {
    getItem() { throw new Error('Storage read denied'); },
    setItem() { throw new Error('Storage write denied'); },
  };
  const initialize = new Function('window', 'document', 'localStorage', 'getThemeToggleLabel', `${themeCode}\nreturn true;`);
  assert.equal(initialize(window, document, storage, light => light ? 'Dark theme' : 'Light theme'), true);
  assert.equal(label, 'Light theme');
  assert.doesNotThrow(() => toggle());
  assert.equal(classes.has('light'), true);
  assert.equal(label, 'Dark theme');
  assert.equal(document.documentElement.dataset.theme, 'light');

  const restored = Object.assign(new Event('pageshow'), { persisted: true });
  window.dispatchEvent(restored);
  assert.equal(classes.has('light'), true, 'blocked storage retains the visible theme');
  storage.getItem = () => 'dark';
  window.dispatchEvent(restored);
  assert.equal(document.documentElement.dataset.theme, 'dark');
  assert.equal(classes.has('light'), false);
  assert.equal(label, 'Light theme');
  storage.getItem = () => 'light';
  window.dispatchEvent(restored);
  assert.equal(document.documentElement.dataset.theme, 'light');
  assert.equal(classes.has('light'), true);
  assert.equal(label, 'Dark theme');
});

test('blocked preference storage does not stop shell setup or language navigation', async () => {
  const source = await readFile(path.join(root, 'assets/js/site-shell.js'), 'utf8');
  const declaration = name => source.match(new RegExp(`  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`))[0];
  const storage = {
    getItem() { throw new Error('Storage read denied'); },
    setItem() { throw new Error('Storage write denied'); },
  };
  const window = { navigator: { languages: ['ru-RU'] }, location: { href: 'https://hundesalon-nika.com/de/index.html' }, addEventListener() {} };
  const common = `${declaration('extractSupportedLang')}\n${declaration('rememberPreferredLanguage')}`;
  const preferred = new Function('SUPPORTED_LANGS', 'localStorage', 'window', `${common}\n${declaration('resolvePreferredLaunchLanguage')}\nreturn resolvePreferredLaunchLanguage();`);
  assert.equal(preferred(['de', 'en', 'ru', 'uk'], storage, window), 'ru');

  let headerInitialized = false;
  const context = { currentLang: 'de', pageLang: 'de' };
  const helpers = {
    resolvePageContext: () => context,
    getLaunchLanguageRedirectUrl: () => null,
    initIndependentEuroMotion() {},
    standardizePageHeader: () => { headerInitialized = true; },
    hardenHeaderA11y() {}, syncHeaderWeatherWidget() {}, fitHomeLabelToLogo() {},
    getVisibleHeaderBottom() {}, initHeaderAdaptiveLayout() {},
  };
  const initialize = new Function('localStorage', 'window', 'document', ...Object.keys(helpers), `${common}\n${declaration('init')}\nreturn init();`);
  assert.equal(initialize(storage, window, {}, ...Object.values(helpers)).currentLang, 'de');
  assert.equal(headerInitialized, true);

  const navigateBody = source.match(/const navigateToLanguage = async \(\) => \{([\s\S]*?)\n      \};/)[1];
  assert.doesNotMatch(navigateBody, /mountHeaderWeatherWidget|remountWeatherPreviewForLanguage/);
  const navigate = new Function('localStorage', 'window', 'closeLangDropdown', 'item', 'buildLanguageUrl', 'context', 'playWeatherLocaleSwitchAnimation', `${common}\nreturn async () => {${navigateBody}};`)(
    storage, window, () => {}, { getAttribute: () => 'en' }, () => '/en/index.html', context,
    async () => {},
  );
  await navigate();
  assert.equal(window.location.href, '/en/index.html');
});

test('weather requests stay on the selected origin, including static previews', async () => {
  const sources = await Promise.all(['assets/js/site-shell.js', '3d-weather-codrops-main/src/weather-service.mjs']
    .map(file => readFile(path.join(root, file), 'utf8')));
  for (const source of sources) {
    assert.doesNotMatch(source, /installHeaderWeatherLocalApiBridge|geocoding-api\.open-meteo\.com|api\.met\.no/);
    const paths = [...source.matchAll(/['"](\/api\/weather(?:\?[^'"]*)?)['"]/g)].map(match => match[1]);
    for (const lookup of ['places', 'reverse']) {
      const endpoint = paths.find(p => p.includes('lookup=' + lookup));
      assert.ok(endpoint, lookup);
      for (const origin of ['http://127.0.0.1:5500', 'http://127.0.0.1:8796', 'https://preview.invalid', 'https://hundesalon-nika.com']) {
        const url = new URL(endpoint, origin);
        assert.equal(url.origin, origin);
        assert.equal(url.searchParams.get('lookup'), lookup);
      }
    }
  }
  assert.doesNotMatch(sources[0], /HEADER_WEATHER_PUBLIC_API_ORIGIN|__headerWeatherLocalApiBridgeInstalled/);
});

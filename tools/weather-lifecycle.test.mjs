import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createWeatherController, formatWeatherObservationTime } from '../3d-weather-codrops-main/src/weather-lifecycle.mjs';

const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
const declaration = name => {
  const match = source.match(new RegExp(`  (?:async )?function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?\\n  \\}`));
  assert.ok(match, `Missing weather lifecycle function: ${name}`);
  return match[0];
};
const functions = [
  'weatherCityPreference',
  'hasValidHeaderWeatherCoordinates', 'parseHeaderWeatherCoordinates', 'getHeaderWeatherGeoAccuracy', 'setHeaderWeatherGeoStatus',
  'beginHeaderWeatherDeviceRequest', 'commitHeaderWeatherDeviceLocation',
  'resolveHeaderWeatherBrowserGeoCoords', 'restoreHeaderWeatherDeviceLocation',
  'showWeatherLocationChoice', 'selectHeaderWeatherManualLocation', 'invalidateHeaderWeatherLocationRequest',
  'isHeaderWeatherManualCoordinateLocation', 'isHeaderWeatherTextManualLocation',
  'isHeaderWeatherCoordinateSelectionApplied',
  'resetHeaderWeatherReadingsState',
  'refreshHeaderWeatherLifecycle', 'refreshHeaderWeatherWidgetData',
];
const constants = [
  'HEADER_WEATHER_WIDGET_REFRESH_INTERVAL', 'HEADER_WEATHER_GEO_TIMEOUT', 'HEADER_WEATHER_GEO_TARGET_ACCURACY_METERS',
  'HEADER_WEATHER_TIME_SYNC_INTERVAL', 'HEADER_WEATHER_ASTRO_REFRESH_INTERVAL',
  'HEADER_WEATHER_SOLAR_PHASE_REFRESH_INTERVAL',
];
const settle = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
const fiveMinutes = 5 * 60 * 1000;

function readingsHarness(locale) {
  class ReadingNode {
    constructor(text = '') { this.setParts([text]); }
    setParts(parts) {
      for (const part of this.childNodes || []) part.parentNode = null;
      this.childNodes = parts.map(text => ({ nodeType: 3, nodeValue: String(text), parentNode: this }));
    }
    get textContent() { return this.childNodes.map(part => part.nodeValue).join(''); }
    set textContent(text) { this.setParts([text]); }
    matches() { return false; }
    querySelector() { return null; }
  }
  const labels = {
    ru: ['Ощущается', 'Ветер', 'Влажность', 'Видимость', 'Давление', 'Порывы'],
    uk: ['Відчувається', 'Вітер', 'Вологість', 'Видимість', 'Атмосферний тиск', 'Пориви'],
    de: ['Gefühlt', 'Wind', 'Luftfeuchte', 'Sichtweite', 'Druck', 'Böen'],
    en: ['Feels like', 'Wind', 'Humidity', 'Visibility', 'Pressure', 'Gusts'],
  }[locale];
  const unit = ['ru', 'uk'].includes(locale) ? 'мм рт. ст.' : 'mmHg';
  const native = ['1°C', '14 km/h', '68%', '8 km', `755 ${unit}`, '11 km/h'];
  const cards = labels.map((text, index) => {
    const label = new ReadingNode(text);
    const value = new ReadingNode(native[index]);
    return { label, value, querySelector: selector => selector === 'span' ? label : selector === 'strong' ? value : null };
  });
  const chips = [new ReadingNode(`${labels[0]}: 1°C`), new ReadingNode(`${labels[1]}: 14 km/h`), new ReadingNode(`${labels[2]}: 68%`)];
  chips.forEach((chip, index) => {
    const [, number, unitPart] = native[index].match(/^(-?\d+)(.*)$/u);
    chip.setParts([labels[index], ': ', number, unitPart]);
  });
  const hero = { temperature: new ReadingNode('6,4'), condition: new ReadingNode('Renderer condition'), updated: new ReadingNode('') };
  const liveMeta = new ReadingNode('12:30');
  let liveTime = '22:05';
  hero.updated.setParts(['Updated', ':', ' ', '12:30']);
  hero.updated.matches = selector => selector.includes('.weather-header-dropdown__hero-copy > span');
  const pills = [{}, { dataset: { forecastDate: '2026-11-04' } }, { dataset: { forecastDate: '2026-11-05' } }];
  let active = 0;
  const cacheWrites = [];
  const previews = [];
  const h = harness([
    'getHeaderWeatherPressureLang', 'getHeaderWeatherPressureUnitText', 'formatHeaderWeatherPressureValue',
    'getHeaderWeatherReadingCopy', 'getHeaderWeatherFiniteNumber', 'parseHeaderWeatherNumericToken',
    'formatHeaderWeatherCelsiusText', 'convertHeaderWeatherHpaToMmHg', 'getHeaderWeatherObservationTime', 'buildHeaderWeatherReadingsFromMeta',
    'formatHeaderWeatherVisibility', 'resolveHeaderWeatherReadings', 'isHeaderWeatherDropdownForecastSelected',
    'updateHeaderWeatherTextParts', 'applyHeaderWeatherDropdownReadings', 'syncHeaderWeatherUnifiedReadings',
    'refreshHeaderWeatherPreviewValues', 'rewriteHeaderWeatherTimeText', 'syncHeaderWeatherLiveClock',
  ], {
    HTMLElement: ReadingNode, normalizeLangCode: value => value, HEADER_WEATHER_CELSIUS_SUFFIX: '°C',
    hydrateHeaderWeatherReadingsFromCache() {}, isHeaderWeatherCurrentMetaFresh: () => true,
    resolveHeaderWeatherConditionLabel: () => 'Observed condition',
    getHeaderWeatherConditionPlainText: node => node?.textContent || '',
    applyHeaderWeatherDropdownConditionTypography: (node, text) => { node.textContent = text; },
    extractHeaderWeatherReadingsFromHost: () => ({
      temp: 6, condition: 'Renderer condition', meta: '', feels: native[0], wind: native[1],
      humidity: native[2], visibility: native[3], pressure: native[4], gusts: native[5], source: 'widget-preview',
    }),
    applyHeaderWeatherPreviewReadings: (host, readings) => { previews.push(readings); },
    normalizeHeaderWeatherHumidityValue: value => value,
    writeHeaderWeatherReadingsCache: (host, values) => { cacheWrites.push(values); },
    normalizeHeaderWeatherCelsiusUnits() {}, applyHeaderWeatherTextReadability() {},
    applyHeaderWeatherFeelsLikePreview() {}, ensureHeaderWeatherCollapsedFeelsFallback() {},
    ensureHeaderWeatherPreviewMetricsVisible() {}, syncHeaderWeatherMetaWidthToEyebrow() {},
    getHeaderWeatherNowMs: () => Date.now(), resolveHeaderWeatherTimeZone: () => 'Europe/Berlin',
    formatHeaderWeatherLiveTime: () => liveTime,
    formatHeaderWeatherLiveWeekday: () => '', stripHeaderWeatherWeekdayTokens: text => text,
  });
  h.host.__weatherLocale = locale;
  h.host.__weatherWidgetInstance = { observationTime: formatWeatherObservationTime };
  h.host.__weatherCurrentMeta = {
    temperature: 6.4, apparentTemperature: 3.2, windSpeedKph: 7.4, humidity: 63,
    visibilityMeters: 4500, gustKph: 10.2, pressureMmHg: 754.2, surfacePressure: 1005.4, source: 'observed-provider', observedAt: Date.parse('2026-11-05T20:30:00Z'),
  };
  h.host.shadowRoot = {
    querySelector: selector => ({
      '.weather-header-dropdown__forecast-pill.is-active': pills[active],
      '.weather-header-dropdown__hero-temp span': hero.temperature,
      '.weather-header-dropdown__hero-copy strong': hero.condition,
      '.weather-header-dropdown__hero-copy span': hero.condition,
      '.weather-header-dropdown__hero-copy > span': hero.updated,
    })[selector] || null,
    querySelectorAll: selector => selector.startsWith('.weather-header-card__meta,') ? [liveMeta] : ({
      '.weather-header-dropdown__forecast-pill': pills,
      '.weather-header-dropdown__hero-chips > span': chips,
      '.weather-header-dropdown__detail-card': cards,
    })[selector] || [],
  };
  return { ...h, cards, chips, hero, liveMeta, unit, cacheWrites, previews, select: index => { active = index; }, setLiveTime: value => { liveTime = value; } };
}

for (const locale of ['ru', 'uk', 'de', 'en']) {
  test(`${locale}: current hero and all six details share observations while forecast days retain their native values`, () => {
    const h = readingsHarness(locale);
    const labels = h.cards.map(card => card.label);
    const values = h.cards.map(card => card.value);
    const humidityNode = h.chips[2].childNodes[2];
    const timestampNode = h.hero.updated.childNodes[3];
    const expected = ['3°C', '7 km/h', '63%', '5 km', `754 ${h.unit}`, '10 km/h'];
    h.context.syncHeaderWeatherUnifiedReadings(h.host);
    assert.deepEqual(h.cards.map(card => card.value.textContent), expected);
    assert.equal(h.hero.temperature.textContent, '6');
    assert.equal(h.hero.condition.textContent, 'Observed condition');
    assert.match(h.chips[2].textContent, /63%$/);
    assert.equal(h.chips[2].childNodes[2], humidityNode, 'the API overlay must retain the React-owned humidity text node');
    assert.equal(humidityNode.parentNode, h.chips[2]);
    assert.equal(h.host.__weatherReadingsSnapshot.visibility, '5 km');
    assert.equal(h.host.__weatherReadingsSnapshot.gusts, '10 km/h');
    assert.equal(h.host.__weatherPressureMmHg, 754);
    assert.ok(h.cacheWrites.some(value => value.pressureMmHg === 754));
    assert.equal(h.context.applyHeaderWeatherDropdownReadings(h.host, h.host.__weatherReadingsSnapshot), false, 'reapplying the same snapshot must preserve DOM and units');
    h.context.applyHeaderWeatherDropdownReadings(h.host, { ...h.host.__weatherReadingsSnapshot, meta: '13:10' });
    assert.equal(h.hero.updated.childNodes[3], timestampNode, 'the mixed updated label and timestamp must remain React-owned');
    assert.equal(timestampNode.nodeValue, '13:10');
    assert.equal(h.hero.condition.textContent, 'Observed condition', 'timestamp selection must not select a nested condition span');
    assert.equal(h.hero.updated.hidden, false);
    const unknownTime = { ...h.host.__weatherReadingsSnapshot, meta: '' };
    assert.equal(h.context.applyHeaderWeatherDropdownReadings(h.host, unknownTime), true);
    assert.equal(h.hero.updated.hidden, true, 'missing source time must hide the previous Updated label');
    assert.equal(h.context.applyHeaderWeatherDropdownReadings(h.host, unknownTime), false, 'hiding the same missing timestamp is idempotent');
    h.context.applyHeaderWeatherDropdownReadings(h.host, h.host.__weatherReadingsSnapshot);
    assert.equal(h.hero.updated.hidden, false, 'a valid provider timestamp restores the label');
    assert.equal(h.hero.updated.childNodes[3], timestampNode);
    assert.equal(timestampNode.nodeValue, '21:30');

    const forecast = ['6°C', '21 km/h', '74%', '10 km', `757 ${h.unit}`, '28 km/h'];
    h.select(2);
    h.cards.forEach((card, index) => { card.value.textContent = forecast[index]; });
    h.hero.temperature.textContent = '9';
    h.hero.condition.textContent = 'Forecast condition';
    humidityNode.nodeValue = '74';
    timestampNode.nodeValue = '12:00';
    h.context.syncHeaderWeatherUnifiedReadings(h.host);
    h.context.refreshHeaderWeatherPreviewValues(h.host);
    h.context.syncHeaderWeatherLiveClock(h.host);
    assert.deepEqual(h.cards.map(card => card.value.textContent), forecast);
    assert.equal(h.hero.temperature.textContent, '9');
    assert.equal(h.hero.condition.textContent, 'Forecast condition', 'the extra typography sync must also respect the selected day');
    assert.match(h.chips[2].textContent, /74%$/, 'a native React write to its retained numeric node must become visible');
    assert.equal(timestampNode.nodeValue, '12:00', 'live clock must not replace the selected forecast timestamp');
    assert.equal(h.previews.at(-1).humidity, '63%', 'the navigation preview remains current while a forecast is selected');

    h.select(0);
    h.context.syncHeaderWeatherUnifiedReadings(h.host);
    assert.deepEqual(h.cards.map(card => card.value.textContent), expected);
    assert.equal(h.hero.condition.textContent, 'Observed condition');
    h.context.syncHeaderWeatherLiveClock(h.host);
    assert.equal(h.hero.updated.childNodes[3], timestampNode);
    assert.equal(timestampNode.nodeValue, '21:30', 'Updated remains the source observation time');
    assert.equal(h.liveMeta.textContent, '22:05');
    h.setLiveTime('22:06');
    h.context.syncHeaderWeatherLiveClock(h.host);
    assert.equal(h.liveMeta.textContent, '22:06', 'the navigation wall clock continues to advance independently');
    assert.equal(timestampNode.nodeValue, '21:30', 'a clock tick cannot make an old observation look newly measured');
    assert.equal(h.host.__weatherPressureMmHg, 754, 'forecast pressure must never replace or reconvert the current pressure cache');
    h.cards.forEach((card, index) => {
      assert.equal(card.label, labels[index]);
      assert.equal(card.value, values[index]);
    });

    const localized = { ...h.host.__weatherReadingsSnapshot,
      feels: '3,5°C', wind: '7,5 km/h', visibility: '4,5 km', pressure: `754,5 ${h.unit}`, gusts: '10,5 km/h',
    };
    assert.equal(h.context.applyHeaderWeatherDropdownReadings(h.host, localized), true);
    assert.deepEqual(h.cards.map(card => card.value.textContent), ['3,5°C', '7,5 km/h', '63%', '4,5 km', `754,5 ${h.unit}`, '10,5 km/h']);
    assert.equal(h.context.applyHeaderWeatherDropdownReadings(h.host, localized), false, 'decimal commas and mmHg are already formatted and must be idempotent');
  });
}

test('visibility and gust observations retain legitimate zero and use current widget data when provider metadata is unknown', () => {
  const h = readingsHarness('en');
  h.host.__weatherCurrentMeta.visibilityMeters = null;
  h.host.__weatherCurrentMeta.gustKph = undefined;
  let readings = h.context.resolveHeaderWeatherReadings(h.host);
  assert.equal(readings.visibility, '8 km');
  assert.equal(readings.gusts, '11 km/h');
  h.host.__weatherCurrentMeta.visibilityMeters = 240;
  assert.equal(h.context.resolveHeaderWeatherReadings(h.host).visibility, '240 m');
  h.host.__weatherCurrentMeta.visibilityMeters = 0;
  h.host.__weatherCurrentMeta.gustKph = 0;
  readings = h.context.resolveHeaderWeatherReadings(h.host);
  assert.equal(readings.visibility, '0 m');
  assert.equal(readings.gusts, '0 km/h');
  h.context.applyHeaderWeatherDropdownReadings(h.host, readings);
  assert.equal(h.cards[3].value.textContent, '0 m');
  assert.equal(h.cards[5].value.textContent, '0 km/h');
});

test('supplemental visibility and gusts come from the mounted current weather state without inventing missing measurements', () => {
  const h = readingsHarness('en');
  const query = h.host.shadowRoot.querySelector;
  h.host.shadowRoot.querySelector = selector => selector === '.weather-header-card__temperature-value'
    ? { textContent: '6' } : query(selector);
  let current = { vis_km: 4.5, gust_kph: 10.5 };
  h.host.__weatherWidgetInstance = { getState: () => ({ weather: { current } }) };
  vm.runInContext(declaration('extractHeaderWeatherReadingsFromHost'), h.context);
  let readings = h.context.extractHeaderWeatherReadingsFromHost(h.host);
  assert.equal(readings.visibility, '5 km');
  assert.equal(readings.gusts, '11 km/h');
  current = { vis_km: .17 };
  assert.equal(h.context.extractHeaderWeatherReadingsFromHost(h.host).visibility, '170 m');
  current = { vis_km: 0, gust_kph: 0 };
  readings = h.context.extractHeaderWeatherReadingsFromHost(h.host);
  assert.equal(readings.visibility, '0 m');
  assert.equal(readings.gusts, '0 km/h');
  current = { vis_km: null };
  readings = h.context.extractHeaderWeatherReadingsFromHost(h.host);
  assert.equal(readings.visibility, null);
  assert.equal(readings.gusts, null);
});

test('observed hPa is converted once before reaching detail values and the current pressure cache', () => {
  const h = readingsHarness('uk');
  h.host.__weatherCurrentMeta.pressureMmHg = null;
  h.host.__weatherCurrentMeta.surfacePressure = 1013.25;
  h.context.syncHeaderWeatherUnifiedReadings(h.host);
  h.context.syncHeaderWeatherUnifiedReadings(h.host);
  assert.equal(h.cards[4].value.textContent, '760 мм рт. ст.');
  assert.equal(h.host.__weatherReadingsSnapshot.pressure, '760 мм рт. ст.');
  assert.equal(h.host.__weatherPressureMmHg, 760);
  assert.deepEqual(h.cacheWrites.filter(value => value.pressureMmHg !== undefined).map(value => value.pressureMmHg), [760, 760]);
});

test('missing weather measurements stay unknown while real zero and negative values remain usable', () => {
  const context = vm.createContext({ clampHeaderWeatherValue: (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value)) });
  vm.runInContext(['getHeaderWeatherFiniteNumber', 'getHeaderWeatherConditionCode', 'getHeaderWeatherCloudCover'].map(declaration).join('\n'), context);
  for (const value of [null, undefined, '', '  ', 'invalid']) {
    assert.equal(context.getHeaderWeatherFiniteNumber(value), null);
    const host = { __weatherWidgetData: { current: { cloud: value, condition: { code: value } } } };
    assert.equal(context.getHeaderWeatherCloudCover(host), null);
    assert.equal(context.getHeaderWeatherConditionCode(host), null);
  }
  assert.equal(context.getHeaderWeatherFiniteNumber(-4), -4);
  assert.equal(context.getHeaderWeatherFiniteNumber('0'), 0);
  assert.equal(context.getHeaderWeatherCloudCover({ dataset: { weatherCloud: '0' } }), 0);
  assert.equal(context.getHeaderWeatherConditionCode({ dataset: { weatherCode: '0' } }), 0);
});
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

function harness(extraFunctions = [], overrides = {}) {
  let now = 1700000000000;
  let sequence = 0;
  const timers = new Map();
  const clock = {
    now: () => now,
    setTimeout: (callback, delay) => { const id = ++sequence; timers.set(id, { callback, at: now + delay }); return id; },
    clearTimeout: id => timers.delete(id),
    setInterval: (callback, delay) => { const id = ++sequence; timers.set(id, { callback, at: now + delay, delay }); return id; },
    clearInterval: id => timers.delete(id),
    advance: async delay => {
      const until = now + delay;
      for (;;) {
        const next = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        const [id, timer] = next;
        now = timer.at;
        if (timer.delay) timer.at += timer.delay;
        else timers.delete(id);
        timer.callback();
        await settle();
      }
      now = until;
      await settle();
    },
    timers,
  };
  const document = Object.assign(new globalThis.EventTarget(), { hidden: false, body: { classList: { remove() {} } } });
  const window = Object.assign(new globalThis.EventTarget(), clock, { isSecureContext: true, AbortController });
  const requests = [];
  const unexpected = [];
  const storage = {
    getItem: key => unexpected.push(['read', key]),
    setItem: (key, value) => unexpected.push(['write', key, value]),
    removeItem: key => unexpected.push(['remove', key]),
  };
  Object.assign(window, { localStorage: storage, sessionStorage: storage });
  const context = vm.createContext({
    window, document, localStorage: storage, sessionStorage: storage,
    getHeaderWeatherPressureLang: () => 'en',
    navigator: {
      onLine: true,
      permissions: { query: async () => { unexpected.push('permission'); return { state: 'granted' }; } },
      geolocation: {
        getCurrentPosition: (success, error, options) => requests.push({ success, error, options }),
        watchPosition: () => unexpected.push('watch'),
        clearWatch: () => unexpected.push('clearWatch'),
      },
    },
    Date: class extends Date { static now() { return now; } },
    headerWeatherCurrentCache: new Map(),
    resolveHeaderWeatherLocationMeta: async () => null,
     syncHeaderWeatherPublicLocationLabel() {}, syncHeaderWeatherOrbOverlay: async () => {}, syncHeaderWeatherPrecipitation() {},
    syncHeaderWeatherPreciseLocationMeta: async () => {}, syncHeaderWeatherUnifiedReadings() {},
    scheduleHeaderWeatherReadingsSync() {}, syncHeaderWeatherAttribution() {}, syncHeaderWeatherLiveClock() {},
    syncHeaderWeatherExpandedState() {}, releaseHeaderWeatherSceneClip() {},
    ...overrides,
  });
  vm.runInContext(`
    ${source.match(/  const weatherRights = \{[\s\S]*?\n  \};/)[0]}
    ${constants.map(name => source.match(new RegExp(`  const ${name} = [^\\n]+`))[0]).join('\n')}
    ${[...new Set([...functions, ...extraFunctions])].map(declaration).join('\n')}
  `, context);
  const host = { isConnected: true, dataset: { weatherMounted: 'true', weatherLocation: '51.34, 12.37', weatherGeoAccuracy: '10' }, classList: { remove() {} }, removeAttribute() {} };
  context.getHeaderWeatherHost = () => host;
  return { context, host, clock, window, document, requests, unexpected };
}

test('completed or cancelled GPS status preserves the loaded weather without another request', async () => {
  for (const status of ['none', 'aborted']) {
    const weather = { current: { temp_c: 7 }, forecast: { forecastday: [] } };
    let requests = 0;
    const controller = createWeatherController({ initialLocation: 'fixture-location', now: () => 12345, service: {
      getCurrentWeather: async () => { requests += 1; return weather; },
    } });
    await controller.refresh();
    const loaded = controller.getState();
    controller.setLocationStatus({ status: 'pending' });
    assert.equal(controller.getState().geoStatus, 'pending');
    controller.setLocationStatus({ status });
    assert.deepEqual(controller.getState(), loaded);
    assert.equal(controller.getState().weather, weather);
    assert.equal(requests, 1);
    controller.dispose();
  }
});

test('clearing GPS status does not cancel the loading state of an active weather request', async () => {
  for (const status of ['none', 'aborted']) {
    const response = deferred();
    const controller = createWeatherController({ initialLocation: 'fixture-location', service: {
      getCurrentWeather: () => response.promise,
    } });
    const request = controller.refresh();
    controller.setLocationStatus({ status: 'pending' });
    controller.setLocationStatus({ status });
    assert.equal(controller.getState().geoStatus, null);
    assert.equal(controller.getState().loading, true);
    response.resolve({ current: { temp_c: 7 }, forecast: { forecastday: [] } });
    await request;
    assert.equal(controller.getState().loading, false);
    controller.dispose();
  }
});

function position(h, overrides = {}) {
  return {
    coords: { latitude: 48.853421, longitude: 2.349857, accuracy: 6 },
    timestamp: h.clock.now(),
    ...overrides,
  };
}

function choiceHarness(lang = 'en') {
  const h = timerLifecycleHarness({ getHeaderWeatherPressureLang: () => lang });
  const dialogs = [];
  const root = h.host.shadowRoot;
  root.querySelector = selector => selector === 'dialog.weather-location-consent' ? dialogs[0] : null;
  root.closest = selector => selector === 'button.weather-location-selector__current' ? root : null;
  root.appendChild = dialog => dialogs.push(dialog);
  h.document.createElement = tag => {
    const node = Object.assign(new globalThis.EventTarget(), {
      tag, children: [],
      setAttribute(key, value) { this[key] = value; },
      append(...children) { this.children.push(...children); },
      appendChild(child) { this.children.push(child); },
      showModal() { this.open = true; },
      close() { this.open = false; this.dispatchEvent(new globalThis.Event('close')); },
      remove() { dialogs.splice(dialogs.indexOf(this), 1); },
      click() { this.dispatchEvent(new globalThis.Event('click')); },
    });
    return node;
  };
  h.host.dataset.weatherGeoSource = 'salon';
  h.host.dataset.weatherDataUpdatedAt = String(h.clock.now());
  h.context.bindHeaderWeatherState(h.host);
  const open = () => {
    const event = new globalThis.Event('click', { cancelable: true });
    root.dispatchEvent(event);
    assert.ok(event.defaultPrevented);
    assert.equal(dialogs.length, 1);
    const dialog = dialogs[0];
    assert.ok(dialog.open);
    const [heading, message, policy, allow, cancel] = dialog.children;
    assert.equal(dialog['aria-labelledby'], heading.id);
    assert.ok(heading.textContent && message.textContent);
    assert.match(message.textContent, /0[.,]01/);
    assert.equal(policy.href, '/' + lang + '/datenschutz#weather-sources');
    assert.equal(allow.type, 'button');
    assert.equal(cancel.type, 'button');
    assert.notEqual(allow.textContent, cancel.textContent);
    return { dialog, allow, cancel };
  };
  return { ...h, dialogs, open };
}

test('the device action needs a fresh affirmative choice even with browser permission', async () => {
  for (const lang of ['de', 'en', 'ru', 'uk']) {
    const h = choiceHarness(lang);
    const seen = [];
    h.host.__weatherWidgetInstance = {
      setLocation: async point => { seen.push(point); return { current: {}, forecast: {} }; },
    };
    const first = h.open();
    assert.equal(h.open().dialog, first.dialog);
    first.cancel.click();
    assert.equal(h.dialogs.length, 0);
    h.open().dialog.close();
    assert.equal(h.dialogs.length, 0);
    assert.equal(h.requests.length, 0);
    assert.equal(h.host.dataset.weatherGeoSource, 'salon');
    h.open().allow.click();
    assert.equal(h.dialogs.length, 0);
    assert.equal(h.requests.length, 1, 'one native request during the affirmative click');
    const request = h.requests[0];
    assert.deepEqual({ ...request.options }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
    assert.equal(h.host.dataset.weatherGeoPending, 'true');
    request.success(position(h));
    await settle();
    assert.equal(seen.length, 1);
    assert.deepEqual({ ...seen[0] }, { latitude: 48.85, longitude: 2.35, deviceSelection: true });
    const applied = h.context.parseHeaderWeatherCoordinates(h.host.dataset.weatherLocation);
    assert.deepEqual({ ...applied }, { latitude: 48.85, longitude: 2.35 });
    assert.equal(h.host.dataset.weatherGeoSource, 'gps');
    assert.equal(h.host.dataset.weatherGeoAccuracy, undefined);
    assert.equal(h.host.dataset.weatherGeoTargetMet, undefined);
    assert.equal(h.host.dataset.weatherGeoPending, 'false');
    assert.doesNotMatch(JSON.stringify(h.host.dataset), /48\.853421|2\.349857/);
    h.open().cancel.click();
    assert.equal(h.requests.length, 1);
    assert.deepEqual(h.unexpected, []);
    h.context.unmountHeaderWeatherWidget();
    assert.equal(h.clock.timers.size, 0);
  }
});

test('pending device requests coalesce and late native callbacks cannot change the first result', async () => {
  const h = harness();
  const status = [];
  const seen = [];
  h.host.__weatherWidgetInstance = {
    setLocationStatus: event => status.push(event.status),
    setLocation: async point => { seen.push(point); return { current: {}, forecast: {} }; },
  };
  const first = h.context.restoreHeaderWeatherDeviceLocation(h.host);
  const second = h.context.restoreHeaderWeatherDeviceLocation(h.host);
  assert.equal(h.requests.length, 1);
  assert.deepEqual(status, ['pending']);
  h.requests[0].success(position(h));
  h.requests[0].error({ code: 1 });
  h.requests[0].success(position(h, { coords: { latitude: 0, longitude: 0 } }));
  await Promise.all([first, second]);
  assert.deepEqual(status, ['pending', 'none']);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].latitude, 48.85);
  assert.equal(h.host.__weatherGeoAbortController, null);
  assert.deepEqual(h.unexpected, []);
});

test('precise selection stays local, including two fixes on opposite sides of one rounded cell', async () => {
  const urls = [];
  const h = harness(['closestHeaderWeatherLocality', 'fetchHeaderWeatherReverseGeoMeta'], {
    URL, headerWeatherReverseGeoProxyUnavailable: false,
    HEADER_WEATHER_REVERSE_GEOCODE_PROXY_ENDPOINT: '/api/weather?lookup=reverse',
    getHeaderWeatherLanguageFallbacks: () => ['en'],
    buildHeaderWeatherDistrictLabel: () => null,
    normalizeHeaderWeatherGermanStateLabel: name => name,
    fetch: async url => {
      urls.push(url);
      return { ok: true, json: async () => ({
        payload: { precision: 'city', label: 'Centre', provider: 'geonames' },
        nearby: [
          { name: 'Centre', latitude: 51.68, longitude: 7.82 },
          { name: 'East', latitude: 51.68, longitude: 7.826 },
        ],
      }) };
    },
  });
  h.window.location = { origin: 'https://local.test' };
  const lookup = (point, fix) => h.context.fetchHeaderWeatherReverseGeoMeta(point.latitude, point.longitude, fix);
  for (const [longitude, expected] of [[7.821234, 'Centre'], [7.824321, 'East']]) {
    const pending = h.context.resolveHeaderWeatherBrowserGeoCoords({
      signal: new AbortController().signal, onStatus() {}, resolveArea: lookup,
    });
    h.requests.at(-1).success(position(h, { coords: { latitude: 51.680231, longitude } }));
    const point = await pending;
    assert.equal((await point.area).locationLabel, expected);
    assert.equal(point.longitude, 7.82);
    assert.doesNotMatch(JSON.stringify(point), /7\.821234|7\.824321|51\.680231/);
  }
  assert.equal(urls.length, 2);
  assert.equal(urls[0], urls[1]);
  assert.match(urls[0], /lat=51\.68&lon=7\.82&lang=en&nearby=1$/);
  assert.equal(h.context.closestHeaderWeatherLocality([
    { name: 'West', latitude: 0, longitude: -179.999 },
    { name: 'East', latitude: 0, longitude: 179.85 },
  ], { latitude: 0, longitude: 179.998 }).name, 'West');
});

test('a point without a nearby town does not disable reverse lookup for the next fix', async () => {
  let count = 0;
  const h = harness(['closestHeaderWeatherLocality', 'fetchHeaderWeatherReverseGeoMeta'], {
    URL, headerWeatherReverseGeoProxyUnavailable: false,
    HEADER_WEATHER_REVERSE_GEOCODE_PROXY_ENDPOINT: '/api/weather?lookup=reverse',
    getHeaderWeatherLanguageFallbacks: () => ['de'],
    buildHeaderWeatherDistrictLabel: () => null,
    normalizeHeaderWeatherGermanStateLabel: name => name,
    fetch: async () => ++count === 1 ? { status: 404 } :
      { ok: true, json: async () => ({ precision: 'city', label: 'Hamm' }) },
  });
  h.window.location = { origin: 'https://local.test' };
  assert.equal(await h.context.fetchHeaderWeatherReverseGeoMeta(0, 0), null);
  assert.equal((await h.context.fetchHeaderWeatherReverseGeoMeta(51.68, 7.82)).locationLabel, 'Hamm');
  assert.equal(count, 2);
});

test('a replacement widget can finish the initial permission request exactly once', async () => {
  const h = harness();
  const calls = [];
  h.host.__weatherWidgetInstance = { setLocation: () => calls.push('old') };
  const lookup = h.context.beginHeaderWeatherDeviceRequest(h.host);
  const old = h.context.restoreHeaderWeatherDeviceLocation(h.host, lookup);
  h.host.__weatherWidgetInstance = { setLocation: () => calls.push('current') };
  const current = h.context.restoreHeaderWeatherDeviceLocation(h.host, lookup);
  h.requests[0].success(position(h));
  await Promise.all([old, current]);
  assert.deepEqual(calls, ['current']);
  assert.equal(h.requests.length, 1);
  assert.equal(h.host.dataset.weatherGeoSource, 'gps');
});

test('one-shot GPS accepts only valid fresh measurements and normalizes WebKit timestamps', async () => {
  for (const [offset, scale, valid] of [
    [-300001, 1, false], [-300000, 1, true], [60000, 1, true], [60001, 1, false],
    [-300001, 1000, false], [0, 1000, true], [60001, 1000, false],
  ]) {
    const h = harness();
    const seen = [];
    h.host.__weatherWidgetInstance = { setLocation: async point => { seen.push(point); return { current: {}, forecast: {} }; } };
    const operation = h.context.restoreHeaderWeatherDeviceLocation(h.host);
    h.requests[0].success(position(h, { timestamp: (h.clock.now() + offset) * scale }));
    await operation;
    assert.equal(seen.length, Number(valid), 'offset ' + offset + ', scale ' + scale);
    if (!valid) assert.equal(h.host.dataset.weatherLocation, '51.34, 12.37');
    assert.equal(h.host.dataset.weatherGeoPending, 'false');
    assert.deepEqual(h.unexpected, []);
  }
  for (const [latitude, longitude] of [[91, 0], [0, -181], [NaN, 0], [null, 8], [0, Infinity]]) {
    const h = harness();
    const operation = h.context.restoreHeaderWeatherDeviceLocation(h.host);
    h.requests[0].success(position(h, { coords: { latitude, longitude } }));
    await operation;
    assert.equal(h.host.dataset.weatherGeoError, 'unavailable');
    assert.equal(h.host.dataset.weatherLocation, '51.34, 12.37');
    assert.deepEqual(h.unexpected, []);
  }
});

test('native error codes disclose no message and retry requires another confirmation', async () => {
  for (const [code, status] of [[1, 'denied'], [2, 'unavailable'], [3, 'timeout'], [77, 'unavailable']]) {
    const h = choiceHarness();
    const statuses = [];
    h.host.__weatherWidgetInstance = { setLocationStatus: value => statuses.push(value) };
    const before = h.host.dataset.weatherDataUpdatedAt;
    h.open().allow.click();
    h.requests[0].error({ code, message: 'private browser message' });
    await settle();
    assert.equal(h.host.dataset.weatherGeoError, status);
    assert.equal(h.host.dataset.weatherGeoPending, 'false');
    assert.equal(h.host.dataset.weatherLocation, '51.34, 12.37');
    assert.equal(h.host.dataset.weatherDataUpdatedAt, before);
    assert.equal(statuses.at(-1).status, status);
    assert.doesNotMatch(JSON.stringify([statuses, h.host.dataset]), /private browser message/);
    h.open().cancel.click();
    assert.equal(h.requests.length, 1);
    h.open().allow.click();
    assert.equal(h.requests.length, 2);
    h.requests[1].error({ code: 2 });
    await settle();
    assert.deepEqual(h.unexpected, []);
    h.context.unmountHeaderWeatherWidget();
  }
});

test('unsupported, insecure and synchronously failing browser APIs keep the working location', async () => {
  for (const mode of ['unsupported', 'insecure', 'throws']) {
    const h = harness();
    if (mode === 'unsupported') delete h.context.navigator.geolocation;
    if (mode === 'insecure') h.window.isSecureContext = false;
    if (mode === 'throws') h.context.navigator.geolocation.getCurrentPosition = () => { throw new Error('Browser policy'); };
    await h.context.restoreHeaderWeatherDeviceLocation(h.host);
    assert.equal(h.host.dataset.weatherGeoPending, 'false');
    assert.equal(h.host.dataset.weatherLocation, '51.34, 12.37');
    assert.equal(h.requests.length, 0);
    assert.deepEqual(h.unexpected, []);
  }
});

test('a late device response cannot overwrite a manual selection or a disposed lifecycle', async () => {
  for (const manual of [true, false]) {
    const h = timerLifecycleHarness();
    const seen = [];
    h.host.__weatherWidgetInstance = { setLocation: async point => { seen.push(point); return { current: {}, forecast: {} }; } };
    const operation = h.context.restoreHeaderWeatherDeviceLocation(h.host);
    const request = h.requests[0];
    if (manual) {
      await h.context.selectHeaderWeatherManualLocation(h.host, { latitude: 52.5197, longitude: 13.4059, name: 'Berlin' });
    } else h.context.unmountHeaderWeatherWidget();
    await operation;
    const before = { ...h.host.dataset };
    request.success(position(h));
    await settle();
    assert.deepEqual(h.host.dataset, before);
    assert.equal(seen.length, Number(manual));
    if (manual) {
      assert.equal(h.host.dataset.weatherGeoSource, 'manual');
      assert.deepEqual([seen[0].latitude, seen[0].longitude], [52.52, 13.41]);
    }
    assert.equal(h.requests.length, 1);
    assert.deepEqual(h.unexpected, []);
    assert.equal(h.clock.timers.size, 0);
  }
});

test('full header weather refresh occurs at five minutes, deduplicates overlap, and preserves timestamp after error', async () => {
  const pending = deferred();
  const h = harness();
  h.host.dataset.weatherDataUpdatedAt = String(h.clock.now());
  let requests = 0;
  h.host.__weatherWidgetInstance = { refresh: () => { requests += 1; return pending.promise; } };
  await h.clock.advance(fiveMinutes - 1);
  const earlyRefresh = h.context.refreshHeaderWeatherLifecycle(h.host);
  await settle();
  assert.equal(requests, 0);
  await earlyRefresh;
  await h.clock.advance(1);
  const first = h.context.refreshHeaderWeatherLifecycle(h.host);
  const second = h.context.refreshHeaderWeatherLifecycle(h.host);
  await settle();
  assert.equal(requests, 1);
  pending.resolve({ current: {}, forecast: {} });
  assert.equal(await first, true);
  assert.equal(await second, true);
  const successfulAt = h.host.dataset.weatherDataUpdatedAt;
  await h.clock.advance(fiveMinutes);
  h.host.__weatherWidgetInstance.refresh = async () => { throw new Error('offline'); };
  assert.equal(await h.context.refreshHeaderWeatherLifecycle(h.host), false);
  assert.equal(h.host.dataset.weatherDataUpdatedAt, successfulAt);
  assert.equal(h.host.dataset.weatherRefreshing, 'false');
});

test('missing refresh API and superseded payloads do not claim fresh weather', async () => {
  const h = harness();
  h.host.__weatherWidgetInstance = {};
  assert.equal(await h.context.refreshHeaderWeatherWidgetData(h.host), false);
  h.host.__weatherWidgetInstance.refresh = async () => false;
  assert.equal(await h.context.refreshHeaderWeatherWidgetData(h.host), false);
  assert.equal(h.host.dataset.weatherDataUpdatedAt, undefined);
  const pending = deferred();
  h.host.__weatherWidgetInstance.refresh = () => pending.promise;
  const operation = h.context.refreshHeaderWeatherWidgetData(h.host);
  h.context.invalidateHeaderWeatherLocationRequest(h.host);
  h.host.dataset.weatherManualLocation = 'true';
  pending.resolve({ current: {}, forecast: {} });
  assert.equal(await operation, false);
  assert.equal(h.host.dataset.weatherDataUpdatedAt, undefined);
});

test('an asynchronous initial header load waits five minutes before refresh and another location cannot borrow its timestamp', async () => {
  const h = harness();
  const initialAt = h.clock.now();
  let requests = 0;
  let state = { weather: null, location: '51.34, 12.37', lastUpdatedAt: 0 };
  h.host.__weatherWidgetInstance = {
    getState: () => state,
    refresh: async () => { requests += 1; return { current: {}, forecast: {} }; },
  };
  // mount returned with no payload; React's initial request succeeds afterwards.
  await h.clock.advance(1000);
  state = { weather: { current: {}, forecast: {} }, location: '51.34, 12.37', lastUpdatedAt: h.clock.now() };
  await h.clock.advance(fiveMinutes - 1);
  await h.context.refreshHeaderWeatherLifecycle(h.host);
  assert.equal(requests, 0);
  assert.equal(h.host.dataset.weatherDataUpdatedAt, String(initialAt + 1000));
  await h.clock.advance(1);
  await h.context.refreshHeaderWeatherLifecycle(h.host);
  assert.equal(requests, 1);
  // The old initial payload cannot mark a new, failed coordinate selection fresh.
  h.host.dataset.weatherLocation = '48.85, 2.35';
  delete h.host.dataset.weatherDataUpdatedAt;
  h.host.__weatherWidgetInstance.refresh = async () => false;
  await h.context.refreshHeaderWeatherLifecycle(h.host);
  assert.equal(h.host.dataset.weatherDataUpdatedAt, undefined);
});

test('changing coordinates updates the existing widget and preserves its visible expanded state', async () => {
  const h = harness();
  const seen = [];
  h.host.dataset.weatherExpanded = 'true';
  h.host.__weatherCurrentMeta = { timezone: 'Europe/Berlin' };
  h.host.__weatherTimeZone = 'Europe/Berlin';
  h.host.__weatherReadingsSnapshot = { humidity: 80 };
  h.host.__weatherWidgetInstance = { setLocation: async coords => { seen.push(coords); return { current: {}, forecast: {} }; } };
  assert.equal(await h.context.selectHeaderWeatherManualLocation(h.host, '52.5197, 13.4059'), true);
  assert.deepEqual([seen[0].latitude, seen[0].longitude], [52.52, 13.41]);
  assert.equal(h.host.dataset.weatherGeoSource, 'manual');
  assert.equal(h.requests.length, 0);
  assert.equal(h.host.dataset.weatherExpanded, 'true');
  assert.equal(h.host.dataset.weatherDataUpdatedAt, String(h.clock.now()));
  assert.equal(h.host.__weatherCurrentMeta, null);
  assert.equal(h.host.__weatherTimeZone, null);
  assert.equal(h.host.__weatherReadingsSnapshot, undefined, 'the new location cannot borrow readings from the previous city');
});

test('late full weather completion after unmount cannot alter freshness', async () => {
  const h = harness();
  const pending = deferred();
  h.host.__weatherWidgetInstance = { refresh: () => pending.promise };
  const operation = h.context.refreshHeaderWeatherWidgetData(h.host);
  h.host.__weatherLifecycleGeneration = 1;
  h.host.dataset.weatherMounted = 'false';
  h.host.__weatherWidgetInstance = null;
  pending.resolve({ current: {}, forecast: {} });
  assert.equal(await operation, false);
  assert.equal(h.host.dataset.weatherDataUpdatedAt, undefined);
});

test('late supplemental weather metadata cannot overwrite a later manual location', async () => {
  const pending = deferred();
  const h = harness(['syncHeaderWeatherOrbOverlay'], {
    syncHeaderWeatherClockWithServers: async () => {}, resolveHeaderWeatherAstro: async () => null,
    resolveHeaderWeatherCurrent: () => pending.promise, resolveHeaderWeatherTimeZone: () => 'Europe/Berlin',
  });
  h.host.shadowRoot = {};
  const previous = { temperature: 10 };
  h.host.__weatherCurrentMeta = previous;
  const operation = h.context.syncHeaderWeatherOrbOverlay(h.host);
  await settle();
  h.context.invalidateHeaderWeatherLocationRequest(h.host);
  h.host.dataset.weatherLocation = '48.85, 2.35';
  h.host.__weatherTimeZone = 'Europe/Paris';
  pending.resolve({ temperature: 99 });
  await operation;
  assert.equal(h.host.__weatherCurrentMeta, previous);
  assert.equal(h.host.__weatherTimeZone, 'Europe/Paris');
});

test('an unverified default city is not reverse geocoded or presented as the device location', async () => {
  const h = harness(['isHeaderWeatherManualCoordinateLocation', 'isHeaderWeatherTextManualLocation', 'getHeaderWeatherLocationLabel', 'syncHeaderWeatherPublicLocationLabel'], {
    getHeaderWeatherLocationStatusCopy: () => 'Location unavailable', scheduleHeaderWeatherMenuPlacement() {},
  });
  const node = { textContent: 'Leipzig - Zentrum', dataset: {}, setAttribute() {} };
  h.host.shadowRoot = { querySelector: () => node, querySelectorAll: () => [node] };
  delete h.host.dataset.weatherLocation;
  h.host.dataset.weatherFallbackLocation = '51.340632, 12.374733';
  h.host.dataset.weatherResolvedLocationLabel = 'Leipzig - Zentrum';
  h.host.dataset.weatherAreaState = 'unavailable';
  assert.equal(h.context.getHeaderWeatherLocationLabel(h.host), '');
  h.context.syncHeaderWeatherPublicLocationLabel(h.host);
  assert.equal(node.textContent, 'Location unavailable');
  assert.equal(node.dataset.weatherLocationState, 'unavailable');
});

test('only an explicitly saved city survives a visit, never device coordinates', () => {
  const h = harness();
  const choose = h.context.weatherCityPreference;
  const data = new Map();
  h.window.localStorage = {
    getItem: key => data.get(key), setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key),
  };
  const city = { manual: true, name: 'Hamm', latitude: 51.681212, longitude: 7.820555, accuracy: 37 };
  assert.equal(choose(), null);
  for (const bad of [{ manual: false }, { deviceSelection: true }, { latitude: 92 }, { name: '' }]) {
    assert.equal(choose('save', { ...city, ...bad }), null);
    assert.equal(data.size, 0);
  }
  choose('save', city);
  assert.deepEqual({ ...choose() }, { manual: true, name: 'Hamm', latitude: 51.68, longitude: 7.82 });
  const [key, value] = [...data.entries()][0];
  assert.equal(key, 'nika.weather.city.v1');
  assert.doesNotMatch(value, /681212|820555|accuracy/);
  data.set(key, JSON.stringify({ ...city, expires: 1 }));
  assert.equal(choose(), null);
  assert.equal(data.size, 0);
  choose('save', city);
  assert.equal(choose('clear'), null);
  assert.equal(data.size, 0);
  h.window.localStorage = null;
  assert.equal(choose(), undefined);
  assert.equal(choose('save', city), undefined);
});

function startupHarness(savedCity) {
  let options;
  const h = harness(['mountHeaderWeatherWidget'], {
    prepareHeaderWeatherLoadingState() {},
    getHeaderWeatherNowMs: Date.now,
    loadHeaderWeatherWidgetLoader: async () => ({
      mountWeatherWidget: async (host, config) => { options = config; host.isConnected = false; },
    }),
  });
  if (savedCity) h.window.localStorage.getItem = () => JSON.stringify(savedCity);
  delete h.host.dataset.weatherLocation;
  h.host.dataset.weatherMounted = 'false';
  const operation = h.context.mountHeaderWeatherWidget('ru');
  return { ...h, operation, config: () => options };
}

test('entry starts one fresh high-accuracy fix before the widget loads, even with a saved city', async () => {
  for (const saved of [null, { name: 'Berlin', manual: true, latitude: 52.52, longitude: 13.41, expires: 1700000060000 }]) {
    const h = startupHarness(saved);
    assert.equal(h.requests.length, 1);
    assert.deepEqual({ ...h.requests[0].options }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
    h.requests[0].success(position(h));
    await h.operation;
    assert.deepEqual({ ...h.config().initialLocation }, { latitude: 48.85, longitude: 2.35, deviceSelection: true });
    assert.equal(h.config().fallbackLocation, '');
    assert.equal(h.config().useGeolocation, false);
    assert.equal(h.config().managedRefresh, true);
    assert.equal(h.host.dataset.weatherGeoSource, 'gps');
    assert.equal(h.host.dataset.weatherGeoPending, 'false');
    assert.equal(h.host.__weatherGeoAbortController, null);
    assert.equal(h.host.__weatherSavedCity?.name, saved?.name);
    assert.deepEqual(h.unexpected, saved ? [] : [['read', 'nika.weather.city.v1']]);
    assert.equal(h.clock.timers.size, 0);
  }
});

test('refusal falls back to the saved city or labelled salon without another request', async () => {
  for (const saved of [null, { name: 'Berlin', manual: true, latitude: 52.52, longitude: 13.41, expires: 1700000060000 }]) {
    const h = startupHarness(saved);
    h.requests[0].error({ code: 1 });
    await h.operation;
    assert.equal(h.host.dataset.weatherGeoError, 'denied');
    assert.equal(h.host.dataset.weatherGeoSource, saved ? 'manual' : 'salon');
    if (saved) assert.equal(h.config().initialLocation.name, saved.name);
    else assert.equal(h.config().initialLocation, '51.34, 12.37');
    assert.equal(h.requests.length, 1);
    assert.equal(h.clock.timers.size, 0);
  }
});

test('an unanswered permission prompt does not block the widget or defeat later manual selection', async () => {
  for (const manual of [true, false]) {
    const h = startupHarness();
    await settle();
    await h.clock.advance(1200);
    await h.operation;
    assert.equal(h.config().initialLocation, '51.34, 12.37');
    assert.equal(h.host.dataset.weatherGeoPending, 'true');
    h.host.isConnected = true;
    h.host.dataset.weatherMounted = 'true';
    h.host.__weatherWidgetInstance = { setLocation: async () => ({ current: {}, forecast: {} }) };
    const pending = h.context.restoreHeaderWeatherDeviceLocation(h.host, h.host.__weatherGeoResolvePromise);
    if (manual) await h.config().onLocationSelect({ name: 'Berlin', latitude: 52.52, longitude: 13.41 });
    h.requests[0].success(position(h));
    await pending;
    assert.equal(h.requests.length, 1);
    assert.equal(h.host.dataset.weatherGeoSource, manual ? 'manual' : 'gps');
    assert.equal(h.host.dataset.weatherGeoPending, 'false');
  }
});

test('weather menu has no reset control and all privacy notices explain the entry request', async () => {
  assert.doesNotMatch(source, /weather-location-reset|Reset to Leipzig|Zurück zu Leipzig|Вернуться к Лейпцигу|Повернутися до Лейпцига/);
  assert.match(source, /group\.hidden = button\.hidden;/);
  for (const locale of ['de', 'en', 'ru', 'uk']) {
    const html = await readFile(new URL('../' + locale + '/datenschutz.html', import.meta.url), 'utf8');
    const weather = html.split('id="weather-sources"')[1].split('</h3>').slice(0, 2).join('');
    assert.match(weather, /0[.,]01°/);
    assert.match(weather, /beim Öffnen|when you open|при открытии|під час відкриття/i);
    assert.doesNotMatch(weather, /Rückkehr zu Leipzig|resetting to Leipzig|вернитесь к Лейпцигу|повернувшись до Лейпцига/i);
  }
});

test('a one-time location is committed only after the weather request succeeds', async () => {
  const h = harness();
  const response = deferred();
  const seen = [];
  h.host.__weatherWidgetInstance = { setLocation: point => { seen.push(point); return response.promise; } };
  const operation = h.context.restoreHeaderWeatherDeviceLocation(h.host);
  h.requests[0].success(position(h));
  await settle();
  assert.equal(seen.length, 1);
  assert.equal(h.host.dataset.weatherLocation, '51.34, 12.37');
  assert.equal(h.host.dataset.weatherDataUpdatedAt, undefined);
  response.resolve({ current: {}, forecast: {} });
  assert.equal(await operation, true);
  const retained = h.host.dataset.weatherLocation;
  assert.deepEqual({ ...h.context.parseHeaderWeatherCoordinates(retained) }, { latitude: 48.85, longitude: 2.35 });
  const timestamp = h.host.dataset.weatherDataUpdatedAt;
  await h.clock.advance(1000);
  h.host.__weatherWidgetInstance.setLocation = async () => { throw new Error('Weather unavailable'); };
  const failedWeather = h.context.restoreHeaderWeatherDeviceLocation(h.host);
  h.requests[1].success(position(h, { coords: { latitude: 51.507351, longitude: -0.127758 } }));
  assert.equal(await failedWeather, false);
  const denied = h.context.restoreHeaderWeatherDeviceLocation(h.host);
  h.requests[2].error({ code: 1 });
  await denied;
  assert.equal(h.host.dataset.weatherLocation, retained);
  assert.equal(h.host.dataset.weatherDataUpdatedAt, timestamp);
  assert.equal(h.requests.length, 3);
  assert.deepEqual(h.unexpected, []);
});

test('an explicit offline location cannot publish an unconfirmed cached forecast', async () => {
  const controller = createWeatherController({
    requireLocation: true,
    service: { getCurrentWeather: async () => ({ stale: true, current: {}, forecast: { forecastday: [] } }) },
  });
  await assert.rejects(controller.setLocation({ latitude: 52.01, longitude: 23.77, manual: true }), /stale weather/);
  assert.equal(controller.getState().weather, null);
  assert.equal(controller.getState().location, null);
  await assert.rejects(controller.refresh(), /Device location is required/);
  controller.dispose();
});

test('a failed location change retains old displayed weather and blocks supplemental requests for the pending city', async () => {
  const requests = { location: 0, readings: 0, clock: 0 };
  const h = harness([
    'getHeaderWeatherLocationLabel', 'syncHeaderWeatherPreciseLocationMeta',
    'syncHeaderWeatherPublicLocationLabel', 'syncHeaderWeatherUnifiedReadings', 'syncHeaderWeatherOrbOverlay',
  ], {
    resolveHeaderWeatherLocationMeta: async () => { requests.location += 1; return null; },
    resolveHeaderWeatherReadings: () => { requests.readings += 1; return null; },
    syncHeaderWeatherClockWithServers: async () => { requests.clock += 1; },
  });
  const previousWeather = { current: { temp_c: 7 }, forecast: { forecastday: [] } };
  const state = { weather: previousWeather, location: { latitude: 51.34, longitude: 12.37 } };
  h.host.__weatherWidgetInstance = {
    getState: () => state,
    setLocation: async () => { throw new Error('New city weather unavailable'); },
  };
  const node = { textContent: 'Previous city' };
  h.host.shadowRoot = { querySelector: () => node };
  h.host.dataset.weatherManualLocation = 'true';
  h.host.dataset.weatherGeoSource = 'manual';
  h.host.dataset.weatherLocation = '48.85, 2.35';
  h.host.dataset.weatherResolvedLocationLabel = 'Pending city';
  const previousReadings = { temp: 7 };
  h.host.__weatherReadingsSnapshot = previousReadings;
  assert.equal(await h.context.refreshHeaderWeatherWidgetData(h.host, { coords: { latitude: 48.85, longitude: 2.35 } }), false);
  await h.context.syncHeaderWeatherPreciseLocationMeta(h.host);
  h.context.syncHeaderWeatherPublicLocationLabel(h.host);
  h.context.syncHeaderWeatherUnifiedReadings(h.host);
  await h.context.syncHeaderWeatherOrbOverlay(h.host);
  assert.deepEqual(requests, { location: 0, readings: 0, clock: 0 });
  assert.equal(node.textContent, 'Previous city');
  assert.equal(h.host.__weatherReadingsSnapshot, previousReadings);
  assert.equal(state.weather, previousWeather);
  assert.equal(h.host.dataset.weatherLocation, '48.85, 2.35');
  // The same selection can retry; its supplements resume after full weather succeeds.
  state.location = { latitude: 48.85, longitude: 2.35 };
  assert.equal(h.context.isHeaderWeatherCoordinateSelectionApplied(h.host), true);
  await h.context.syncHeaderWeatherPreciseLocationMeta(h.host);
  h.context.syncHeaderWeatherUnifiedReadings(h.host);
  assert.deepEqual(requests, { location: 1, readings: 1, clock: 0 });
});

function timerLifecycleHarness(overrides = {}) {
  const noops = Object.fromEntries([
    'applyHeaderWeatherLocationSearchCopy', 'bindHeaderWeatherOutsideDismiss', 'bindHeaderWeatherDropdownScrollState',
    'bindHeaderWeatherScrollContainment', 'syncHeaderWeatherToggleArrow', 'bindHeaderWeatherReadingsObserver',
    'scheduleHeaderWeatherOrbSync', 'syncHeaderWeatherCachedOrbPhase', 'stopHeaderWeatherToggleArrowAnimation', 'resetHeaderWeatherPreviewLayoutState', 'emitHeaderWeatherEvent',
    'clearHeaderWeatherOrbResources',
  ].map(name => [name, () => {}]));
  const h = harness(['bindHeaderWeatherState', 'unmountHeaderWeatherWidget'], {
    ...noops, MutationObserver: class { observe() {} disconnect() {} },
    syncHeaderWeatherClockWithServers: async () => {},
    ...overrides,
  });
  h.host.shadowRoot = new globalThis.EventTarget();
  return h;
}

test('the five-minute heartbeat refreshes weather without repeating the device lookup', async () => {
  const h = timerLifecycleHarness();
  const initial = deferred();
  const periodic = deferred();
  const requestTimes = [];
  const weather = () => ({ current: {}, location: { tz_id: 'UTC' }, forecast: { forecastday: Array.from({ length: 5 }, (_, index) => ({
    date: new Date(h.clock.now() + index * 86400000).toISOString().slice(0, 10), day: { maxtemp_c: 9, mintemp_c: 4 },
  })) } });
  const controller = createWeatherController({ initialLocation: h.host.dataset.weatherLocation, now: h.clock.now, service: {
    getCurrentWeather: () => {
      requestTimes.push(h.clock.now());
      return requestTimes.length === 1 ? initial.promise : periodic.promise;
    },
  } });
  h.host.__weatherWidgetInstance = controller;
  const armedAt = h.clock.now();
  const initialDelay = 12000;
  h.host.dataset.weatherGeoSource = 'gps';
  h.context.bindHeaderWeatherState(h.host);
  const first = controller.refresh();
  await settle();
  await h.clock.advance(initialDelay);
  initial.resolve(weather());
  await first;
  assert.equal(controller.getState().lastUpdatedAt, armedAt + initialDelay);
  for (const [target, event] of [[h.document, 'visibilitychange'], [h.window, 'pageshow'], [h.window, 'online']]) target.dispatchEvent(new globalThis.Event(event));
  await settle();
  assert.equal(requestTimes.length, 1, 'resume events retain the freshness guard');
  await h.clock.advance(fiveMinutes - initialDelay - 1);
  assert.equal(requestTimes.length, 1);
  assert.equal(h.requests.length, 0);
  await h.clock.advance(1);
  assert.equal(h.requests.length, 0);
  assert.deepEqual(requestTimes, [armedAt, armedAt + fiveMinutes]);
  periodic.resolve(weather());
  await settle();
  assert.equal(h.host.dataset.weatherDataUpdatedAt, String(armedAt + fiveMinutes));
  await h.clock.advance(14000);
  assert.deepEqual(requestTimes, [armedAt, armedAt + fiveMinutes]);
  assert.equal(h.requests.length, 0);
  assert.deepEqual(h.unexpected, []);
  controller.dispose();
  h.context.unmountHeaderWeatherWidget();
  assert.equal(h.clock.timers.size, 0);
});

test('duplicate periodic ticks during a pending user location request refresh only the retained weather', async () => {
  const response = deferred();
  const h = harness();
  h.host.dataset.weatherDataUpdatedAt = String(h.clock.now());
  let requests = 0;
  h.host.__weatherWidgetInstance = { refresh: () => { requests += 1; return response.promise; } };
  const device = h.context.restoreHeaderWeatherDeviceLocation(h.host);
  const resume = h.context.refreshHeaderWeatherLifecycle(h.host);
  const tick = h.context.refreshHeaderWeatherLifecycle(h.host, true);
  const duplicate = h.context.refreshHeaderWeatherLifecycle(h.host, true);
  assert.equal(requests, 1);
  assert.equal(h.requests.length, 1);
  response.resolve({ current: {}, forecast: {} });
  await Promise.all([tick, duplicate]);
  assert.equal(h.host.dataset.weatherGeoPending, 'true');
  h.requests[0].error({ code: 3 });
  await Promise.all([resume, device]);
  assert.equal(requests, 1);
  assert.equal(h.requests.length, 1);
  assert.deepEqual(h.unexpected, []);
});

test('forced periodic ticks coalesce with an actual weather request already in flight', async () => {
  const response = deferred();
  const h = harness();
  let requests = 0;
  h.host.__weatherWidgetInstance = { refresh: () => { requests += 1; return response.promise; } };
  const ongoing = h.context.refreshHeaderWeatherLifecycle(h.host);
  const tick = h.context.refreshHeaderWeatherLifecycle(h.host, true);
  const duplicate = h.context.refreshHeaderWeatherLifecycle(h.host, true);
  assert.equal(requests, 1);
  response.resolve({ current: {}, forecast: {} });
  await Promise.all([ongoing, tick, duplicate]);
  assert.equal(requests, 1, 'completion of the shared request must not trigger an extra forced request');
});

test('a failed heartbeat is not repeated when a pending user location request times out', async () => {
  let response = deferred();
  const h = timerLifecycleHarness();
  const originalTimestamp = String(h.clock.now());
  h.host.dataset.weatherDataUpdatedAt = originalTimestamp;
  let requests = 0;
  h.host.__weatherWidgetInstance = { refresh: () => { requests += 1; return response.promise; }, unmount() {} };
  h.context.bindHeaderWeatherState(h.host);
  const device = h.context.restoreHeaderWeatherDeviceLocation(h.host);
  await h.clock.advance(300000);
  assert.equal(requests, 1);
  response.reject(new Error('offline during full request'));
  await settle();
  await h.clock.advance(14000);
  assert.equal(h.requests.length, 1);
  h.requests[0].error({ code: 3 });
  await device;
  assert.equal(requests, 1);
  assert.deepEqual(h.unexpected, []);
  assert.equal(h.host.dataset.weatherDataUpdatedAt, originalTimestamp, 'failure cannot advance freshness');
  response = deferred();
  const retry = h.context.refreshHeaderWeatherLifecycle(h.host, true);
  assert.equal(requests, 2, 'a later explicit refresh can retry after the failed heartbeat');
  response.resolve({ current: {}, forecast: {} });
  await retry;
  assert.equal(h.host.dataset.weatherDataUpdatedAt, String(h.clock.now()));
  h.context.unmountHeaderWeatherWidget();
  assert.equal(h.clock.timers.size, 0);
});

test('resume and forced ticks share a failed request and retain the previous freshness timestamp', async () => {
  const response = deferred();
  const h = harness();
  const originalTimestamp = String(h.clock.now() - 300000);
  h.host.dataset.weatherDataUpdatedAt = originalTimestamp;
  let requests = 0;
  h.host.__weatherWidgetInstance = { refresh: () => { requests += 1; return response.promise; } };
  const resume = h.context.refreshHeaderWeatherLifecycle(h.host);
  const tick = h.context.refreshHeaderWeatherLifecycle(h.host, true);
  assert.equal(requests, 1);
  response.reject(new Error('temporary full weather failure'));
  assert.equal(await tick, false);
  assert.equal(h.host.dataset.weatherDataUpdatedAt, originalTimestamp);
  assert.equal(await resume, false);
  assert.equal(requests, 1);
  assert.equal(h.requests.length, 0);
  assert.equal(h.host.dataset.weatherDataUpdatedAt, originalTimestamp, 'the failed parallel request cannot bless the old payload');
});

test('a periodic weather refresh preserves a previous geolocation denial without requesting permission again', async () => {
  const h = harness();
  const denied = h.context.restoreHeaderWeatherDeviceLocation(h.host);
  h.requests[0].error({ code: 1 });
  await denied;
  h.host.dataset.weatherDataUpdatedAt = String(h.clock.now());
  let weatherRequests = 0;
  h.host.__weatherWidgetInstance = { refresh: async () => { weatherRequests += 1; return { current: {}, forecast: {} }; } };
  await h.context.refreshHeaderWeatherLifecycle(h.host, true);
  assert.equal(weatherRequests, 1, 'weather at the retained coordinates remains refreshable');
  assert.equal(h.requests.length, 1, 'the heartbeat must not repeat a denied native permission request');
});

test('forced requests respect entry visibility and identity guards while superseded responses cannot update freshness', async () => {
  for (const change of [
    h => { h.host.dataset.weatherMounted = 'false'; },
    h => { h.host.isConnected = false; },
    h => { h.context.navigator.onLine = false; },
    h => { h.document.hidden = true; },
  ]) {
    let requests = 0;
    const h = harness();
    h.host.__weatherWidgetInstance = { refresh: async () => { requests += 1; return { current: {}, forecast: {} }; } };
    change(h);
    assert.equal(await h.context.refreshHeaderWeatherLifecycle(h.host, true), false);
    assert.equal(requests, 0, 'an inactive entry cannot start a full request');
    assert.equal(h.requests.length, 0);
    assert.deepEqual(h.unexpected, []);
  }
  for (const [name, change, supersedes] of [
    ['unmounted', h => { h.host.dataset.weatherMounted = 'false'; }, true],
    ['disconnected', h => { h.host.isConnected = false; }, true],
    ['disposed generation', h => { h.host.__weatherLifecycleGeneration = 1; }, true],
    ['manual selection', h => { h.host.__weatherLocationGeneration = 1; h.host.dataset.weatherManualLocation = 'true'; }, true],
    ['changed coordinates', h => { h.host.dataset.weatherLocation = '48.85, 2.35'; }, true],
    ['offline', h => { h.context.navigator.onLine = false; }, false],
    ['hidden', h => { h.document.hidden = true; }, false],
  ]) {
    for (const initialForce of [false, true]) {
      const response = deferred();
      let applied = 0;
      const h = harness([], { syncHeaderWeatherUnifiedReadings: () => { applied += 1; } });
      const originalTimestamp = String(h.clock.now() - 1000);
      h.host.dataset.weatherDataUpdatedAt = originalTimestamp;
      let requests = 0;
      h.host.__weatherWidgetInstance = { refresh: () => { requests += 1; return response.promise; } };
      const resume = h.context.refreshHeaderWeatherLifecycle(h.host, initialForce);
      const tick = h.context.refreshHeaderWeatherLifecycle(h.host, true);
      const duplicate = h.context.refreshHeaderWeatherLifecycle(h.host, true);
      assert.equal(requests, 1, 'the full request legitimately starts before the selection changes');
      change(h);
      response.resolve({ current: {}, forecast: {} });
      await Promise.all([resume, tick, duplicate]);
      assert.equal(requests, 1, `${name}: duplicate events must not start another full request (force=${initialForce})`);
      assert.equal(h.host.dataset.weatherDataUpdatedAt, supersedes ? originalTimestamp : String(h.clock.now()), `${name}: only the retained selection may advance freshness`);
      assert.equal(applied, supersedes ? 0 : 1, `${name}: a superseded response cannot overwrite readings`);
    }
  }
});

test('visible, bfcache and online resume refresh overdue data once and unmount removes lifecycle listeners', async () => {
  const h = timerLifecycleHarness();
  let requests = 0;
  let pending = deferred();
  h.host.__weatherWidgetInstance = { refresh: () => { requests += 1; return pending.promise; }, unmount() {} };
  h.host.dataset.weatherDataUpdatedAt = String(h.clock.now());
  h.host.dataset.weatherGeoSource = 'gps';
  h.context.bindHeaderWeatherState(h.host);
  h.document.hidden = true;
  await h.clock.advance(900000);
  assert.equal(requests, 0);
  h.document.hidden = false;
  for (const [target, event] of [[h.document, 'visibilitychange'], [h.window, 'pageshow'], [h.window, 'online']]) target.dispatchEvent(new globalThis.Event(event));
  await settle();
  assert.equal(requests, 1);
  pending.resolve({ current: {}, forecast: {} });
  await settle();
  h.context.navigator.onLine = false;
  await h.clock.advance(600000);
  assert.equal(requests, 1);
  h.context.navigator.onLine = true;
  pending = deferred();
  h.window.dispatchEvent(new globalThis.Event('online'));
  await settle();
  assert.equal(requests, 2);
  pending.resolve({ current: {}, forecast: {} });
  await settle();
  h.context.unmountHeaderWeatherWidget();
  assert.equal(h.clock.timers.size, 0);
  h.host.dataset.weatherMounted = 'true';
  h.host.__weatherWidgetInstance = { refresh: async () => { requests += 1; return {}; } };
  await h.clock.advance(600000);
  for (const [target, event] of [[h.document, 'visibilitychange'], [h.window, 'pageshow'], [h.window, 'online']]) target.dispatchEvent(new globalThis.Event(event));
  await settle();
  assert.equal(requests, 2);
  assert.equal(h.requests.length, 0);
  assert.deepEqual(h.unexpected, []);
});

test('the widget starts its meteor loader with a silent busy marker', () => {
  const node = () => ({ dataset: {}, style: {}, children: [], innerHTML: '',
    appendChild(child) { this.children.push(child); },
    querySelector(selector) {
      if (selector.startsWith('style[')) return this.children.find(child => child.dataset.headerWeatherTransparent === 'true') || null;
      if (selector === '[data-weather-widget-root]') return this.children.find(child => child.dataset.weatherWidgetRoot === 'true') || null;
      return selector === '.weather-header-preview' && this.innerHTML.includes('weather-header-preview') ? this : null;
    },
  });
  const root = node();
  const host = { dataset: {}, attachShadow: () => { host.shadowRoot = root; return root; } };
  const initializedHosts = [];
  const context = vm.createContext({
    document: { createElement: node }, HEADER_WEATHER_TRANSPARENT_STYLES: 'shared weather CSS',
    startHeaderWeatherMeteorScenes: target => initializedHosts.push(target),
  });
  vm.runInContext(declaration('prepareHeaderWeatherLoadingState'), context);
  context.prepareHeaderWeatherLoadingState(host);
  context.prepareHeaderWeatherLoadingState(host);
  assert.deepEqual(initializedHosts, [host, host], 'each preparation delegates the same host to the idempotent scene initializer');
  assert.equal(root.children.length, 2, 'the same style and renderer root are reused');
  assert.equal(host.dataset.weatherVariant, 'header');
  const container = root.querySelector('[data-weather-widget-root]');
  assert.doesNotMatch(container.innerHTML, /<input|<button|<form|data-weather-location-progress|>[^<]+</);
  assert.match(container.innerHTML, /aria-busy="true"/);
});

test('ordinary URLs keep the weather scene live without changing the user motion preference', () => {
  const context = vm.createContext({ startHeaderWeatherMeteorScenes() {} });
  vm.runInContext(declaration('prepareHeaderWeatherLoadingState'), context);
  for (const [hostname, search] of [
    ['preview.hundesalon-nika.com', ''],
    ['127.0.0.1', ''],
    ['hundesalon-nika.com', ''],
    ['preview.hundesalon-nika.com', '?scroll-fps=2'],
    ['preview.hundesalon-nika.com', '?weather-motion=full'],
  ]) {
    const system = { matches: true };
    const matchMedia = () => system;
    const view = { location: { hostname, search }, matchMedia };
    const existing = { querySelector: () => existing };
    const host = { ownerDocument: { defaultView: view }, dataset: {}, shadowRoot: existing };
    context.prepareHeaderWeatherLoadingState(host);
    const policy = view.__nikaWeatherMotionMedia;
    assert.equal('weatherFullMotion' in host.dataset, true);
    assert.equal(policy.matches, false);
    assert.equal(view.matchMedia, matchMedia);
    assert.equal(system.matches, true);
    system.matches = false;
    context.prepareHeaderWeatherLoadingState(host);
    assert.equal(view.__nikaWeatherMotionMedia, policy);
    assert.equal(policy.matches, false);
  }
});

test('weather startup begins during the sonar without waiting for page load, idle time or device coordinates', async () => {
  let started = 0;
  const h = harness(['syncHeaderWeatherWidget'], { normalizeLangCode: value => value, unmountHeaderWeatherWidget() {} });
  h.host.dataset.weatherMounted = 'false';
  h.context.mountHeaderWeatherWidget = () => { started += 1; h.host.dataset.weatherMounted = 'loading'; };
  h.context.syncHeaderWeatherWidget('ru');
  h.context.syncHeaderWeatherWidget('ru');
  assert.equal(started, 1);
  assert.equal(h.clock.timers.size, 0);

  const loading = deferred();
  const steps = [];
  const mount = harness(['mountHeaderWeatherWidget'], {
    prepareHeaderWeatherLoadingState: () => steps.push('sonar'),
    loadHeaderWeatherWidgetLoader: () => { steps.push('modules'); return loading.promise; },
  });
  mount.host.dataset.weatherMounted = 'false';
  const operation = mount.context.mountHeaderWeatherWidget('ru');
  assert.deepEqual(steps, ['sonar', 'modules']);
  assert.equal(mount.requests.length, 0);
  assert.deepEqual(mount.unexpected, []);
  mount.host.isConnected = false;
  loading.resolve({});
  return mount.clock.advance(1500).then(() => operation).then(() => {
    assert.equal(mount.clock.timers.size, 0);
    assert.equal(mount.host.__weatherWidgetInstance, undefined);
  });
});

test('the open widget expires each satellite frame without polling or replacing the forecast', async () => {
  let at = Date.parse('2026-12-17T11:44:59Z');
  const timers = new Map();
  const forecast = { forecastday: [] };
  const weather = {
    current: { temp_c: 9, condition: { skyProfile: 'thin-high' } }, forecast,
    weatherMeta: { cloudCover: 88, skyProfile: 'thin-high', skyOpticalThickness: 0.6,
      satelliteClouds: { mask: { time: '2026-12-17T11:15:00Z' }, pixel: { time: '2026-12-17T11:20:00Z' } } },
  };
  const c = createWeatherController({
    initialLocation: 'Hamm', service: { getCurrentWeather: async () => weather }, now: () => at,
    schedule: (fn, delay) => { timers.set(fn, delay); return fn; }, cancelSchedule: fn => timers.delete(fn),
  });
  const fire = ms => {
    const fn = [...timers.keys()].find(key => timers.get(key) === ms);
    assert.ok(fn);
    timers.delete(fn);
    at += ms;
    fn();
  };
  await c.refresh();
  fire(1001);
  assert.deepEqual(Object.keys(c.getState().weather.weatherMeta.satelliteClouds), ['pixel']);
  assert.equal(c.getState().weather.weatherMeta.skyOpticalThickness, 0.6);
  fire(300000);
  const result = c.getState().weather;
  assert.equal(result.weatherMeta.satelliteClouds, undefined);
  assert.equal(result.weatherMeta.skyOpticalThickness, undefined);
  assert.equal(result.weatherMeta.skyProfile, undefined);
  assert.equal(result.current.condition.skyProfile, undefined);
  assert.equal(result.weatherMeta.cloudCover, 88);
  assert.equal(result.forecast, forecast);
  assert.ok(weather.weatherMeta.satelliteClouds.pixel);
  c.dispose();
  assert.equal(timers.size, 0);
});

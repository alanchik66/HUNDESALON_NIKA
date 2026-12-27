import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parse } from 'espree';
import {
  buildForecastSlots, resolveForecastCloudCover, resolveForecastNoonMs, resolveForecastSceneMeta, resolveForecastTileWeather,
  forecastTileSceneProps, buildForecastSceneContext, formatWeatherObservationTime, weatherTimeLabel, forecastPeriodLabel, forecastSlotForPeriod,
  renderWeatherForecastTile, buildForecastHourEntries, forecastSlotForHour, forecastHourAnchor, formatWeatherForecastHour,
  weatherHourIcon, createWeatherHourRuler, describeWeatherWind, renderWeatherWindReading, renderWeatherLocationProgress, renderWeatherSceneFallback,
} from '../3d-weather-codrops-main/src/weather-lifecycle.mjs';
import * as cloudMotion from '../assets/js/weather-cloud-motion.js';
import { headerWeatherRainOptions } from '../assets/js/header-weather-rain-integration.js';
import { hailParticleDiameter, hailScreenDiameter, normalizePrecipitationWind, precipitationFallTrack, precipitationTerminalMps,
  rainExposureSeconds, reducedRainSpeedRatio } from '../assets/js/weather-precipitation-motion.js';
import { solarPosition } from '../assets/js/weather-solar-time.js';

const { resolveCloudAppearance, cloudWind } = cloudMotion;
const filenames = ['widget.mjs', 'header-preview.mjs', 'header-dropdown.mjs'];
const locales = ['ru', 'uk', 'de', 'en'];

test('wind compass points toward the wind source and keeps missing direction distinct from north and calm', () => {
  const cases = [
    [0, 'n', 'Северный ветер'], [90, 'e', 'Восточный ветер'],
    [180, 's', 'Южный ветер'], [270, 'w', 'Западный ветер'],
    [315, 'nw', 'Северо-западный ветер'], [360, 'n', 'Северный ветер'],
  ];
  for (const [heading, sector, label] of cases) {
    const wind = describeWeatherWind({ wind_kph: 27, wind_degree: heading }, 'ru');
    assert.deepEqual([wind.sector, wind.bearing, wind.label], [sector, heading % 360, label]);
  }
  assert.equal(describeWeatherWind({ wind_kph: 27, wind_degree: 90 }, 'de').short, 'O');
  assert.equal(describeWeatherWind({ wind_kph: 27, wind_degree: 90 }, 'uk').label, 'Східний вітер');
  assert.equal(describeWeatherWind({ wind_kph: 27, wind_degree: 90 }, 'en').label, 'East wind');
  for (const invalid of [undefined, null, '', ' ', false, -1, 361, Infinity]) {
    const wind = describeWeatherWind({ wind_kph: 27, wind_degree: invalid }, 'ru');
    assert.equal(wind.sector, 'unavailable');
    assert.equal(wind.bearing, undefined);
  }
  assert.equal(describeWeatherWind({ wind_kph: 0, wind_degree: 180 }, 'ru').sector, 'calm');
});

test('the expanded wind reading keeps speed and a localized accessible compass together', () => {
  const element = (type, props) => ({ type, props });
  const wind = describeWeatherWind({ wind_kph: 27, wind_degree: 270 }, 'ru');
  const reading = renderWeatherWindReading({ jsx: element, jsxs: element }, wind, '27 km/h', true);
  const [speed, compass] = reading.props.children;
  assert.equal(speed.props.children, '27 km/h');
  assert.equal(compass.props.role, 'img');
  assert.equal(compass.props['aria-label'], 'Западный ветер');
  assert.equal(compass.props['data-weather-wind-bearing'], 270);
  const [dial, point] = compass.props.children;
  assert.equal(dial.type, 'svg');
  assert.equal(dial.props['aria-hidden'], 'true');
  assert.equal(dial.props.children.find(child => child.type === 'g').props.transform, 'rotate(270 12 12)');
  assert.equal(point.props.children, 'Западный ветер');
  const needle = dial.props.children.find(child => child.type === 'g');
  const facets = needle.props.children.props.children;
  assert.ok(new Set(facets.map(child => child.props.fill)).size >= 4);
  assert.ok(facets.some(child => child.props.fill === '#DD0311' && child.props.fillOpacity === .78));
  const diagonal = describeWeatherWind({ wind_kph: 27, wind_degree: 225 }, 'ru');
  const diagonalReading = renderWeatherWindReading({ jsx: element, jsxs: element }, diagonal, '27 km/h', true);
  assert.equal(diagonalReading.props.children[1].props.children[1].props.children, 'Юго-западный ветер');

  for (const speedKph of [0, 27]) {
    const unknownBearing = describeWeatherWind({ wind_kph: speedKph }, 'ru');
    const compassWithoutBearing = renderWeatherWindReading({ jsx: element, jsxs: element }, unknownBearing, '0 km/h');
    const icon = compassWithoutBearing.props.children[1].props.children[0];
    assert.ok(icon.props.children.every(child => child.type !== 'g'));
  }
});

test('the wind needle takes the short arc across north and stops animating with reduced motion', () => {
  const jsx = (type, props) => ({ type, props });
  let reduced = false;
  const animations = [];
  const needle = {
    ownerDocument: { defaultView: { matchMedia: () => ({ matches: reduced }) } },
    animate(frames) {
      const animation = {
        frames,
        effect: { getComputedTiming: () => ({ progress: .5 }) },
        cancel() { this.cancelled = true; },
      };
      animations.push(animation);
      return animation;
    },
  };
  const pointTo = bearing => {
    const reading = renderWeatherWindReading({ jsx, jsxs: jsx }, describeWeatherWind({ wind_kph: 27, wind_degree: bearing }, 'ru'), '27 km/h', true);
    const dial = reading.props.children[1].props.children[0];
    const outer = dial.props.children.find(child => child.type === 'g');
    assert.equal(outer.props.transform, `rotate(${bearing} 12 12)`);
    outer.props.children.props.ref(needle);
  };
  pointTo(357.5);
  pointTo(8.5);
  assert.deepEqual(animations[0].frames.map(frame => frame.transform), ['rotate(-11deg)', 'rotate(0deg)']);
  pointTo(27);
  assert.equal(animations[0].cancelled, true);
  assert.equal(animations[1].frames[0].transform, 'rotate(-24deg)');
  reduced = true;
  pointTo(42.4);
  assert.equal(animations[1].cancelled, true);
  assert.equal(animations.length, 2);
});

test('hourly icons distinguish the complete day, night and precipitation set', async () => {
  const cases = {
    sun: { code: 1000 }, moon: { code: 1000, night: true },
    'partly-day': { code: 1003 }, 'partly-night': { code: 1003, night: true },
    cloudy: { code: 1006 }, overcast: { code: 1009 }, fog: { code: 1135 },
    rain: { code: 1183 }, drizzle: { code: 1153 }, downpour: { code: 1195 },
    freezing: { code: 1198 }, mixed: { code: 1069, wmo: 68 }, snow: { code: 1213 },
    'wet-snow': { code: 1213, text: 'мокрый снег' }, blizzard: { code: 1117 },
    hail: { code: 1237, wmo: 89 }, storm: { code: 1273, wmo: 95 },
    'storm-hail': { code: 1273, wmo: 96 },
  };
  for (const [icon, { code, wmo, night, text }] of Object.entries(cases)) {
    assert.equal(weatherHourIcon({ condition: { code, text }, weatherCode: wmo, is_day: night ? 0 : 1 }), icon);
    const root = '../assets/images/weather/hourly/';
    const [still, motion] = await Promise.all([
      readFile(new URL(`${root}${icon}.svg`, import.meta.url), 'utf8'),
      readFile(new URL(`${root}motion/${icon}.svg`, import.meta.url), 'utf8'),
    ]);
    assert.match(still, /<(?:linear|radial)Gradient\b/);
    assert.match(motion, /<animate(?:Transform)?\b|\banimation\s*:/);
  }
  assert.equal(weatherHourIcon({ condition: { code: 9999 } }), null);
});

test('hourly code 67 respects explicit sleet while preserving freezing rain', () => {
  const sample = { weatherCode: 67, condition: { code: 1183 } };
  for (const [precipitationKind, icon] of [['mixed', 'mixed'], ['sleet', 'mixed'], ['wet-snow', 'wet-snow']]) {
    assert.equal(weatherHourIcon({ ...sample, precipitationKind }), icon);
    assert.equal(weatherHourIcon({ ...sample, precipitationForm: precipitationKind }), icon);
  }
  assert.equal(weatherHourIcon(sample), 'freezing');
  assert.equal(weatherHourIcon({ ...sample, precipitationKind: 'mixed', precipitationForm: 'freezing-rain' }), 'freezing');
  assert.equal(weatherHourIcon({ ...sample, weatherCode: 66, precipitationKind: 'mixed' }), 'freezing');
});

test('hourly rain uses this hour’s rate or weather code, never probability or a longer accumulation', () => {
  const cloudy = { weatherCode: 3, condition: { code: 1009 }, is_day: 0 };
  const icon = fields => weatherHourIcon({ ...cloudy, ...fields });
  assert.equal(icon({ precip_mm: .4, precipitationIntervalSeconds: 3600 }), 'rain');
  assert.equal(icon({ precipitationRateMmPerHour: '0.1' }), 'rain');
  assert.equal(icon({ precip_mm: 8 }), 'downpour');
  for (const [weatherCode, expected] of [[51, 'drizzle'], [61, 'rain'], [63, 'rain'], [80, 'downpour'], [82, 'downpour']]) {
    assert.equal(icon({ weatherCode, precip_mm: null }), expected);
  }
  for (const precip_mm of [null, 0, -1, '', 'not measured', false]) {
    assert.equal(icon({ precip_mm, chance_of_rain: 100, pop: 1, totalprecip_mm: 9 }), 'overcast');
  }
  assert.equal(icon({ precip_mm: 4, precipitationIntervalSeconds: 21600 }), 'overcast');
  assert.equal(icon({ precip_mm: 1, weatherCode: 73 }), 'snow');
  assert.equal(icon({ precip_mm: 1, precipitationKind: 'snow' }), 'snow');
  assert.equal(icon({ precip_mm: 1, condition: { code: 1279 } }), 'snow');
  assert.equal(icon({ precip_mm: 1, weatherCode: 68 }), 'mixed');
  assert.equal(icon({ precip_mm: 1, weatherCode: 89 }), 'hail');
});

test('a cloudy hour projects its own precipitation into the menu and tile without changing the observation', () => {
  const cloudy = { timeMs: 1000, weatherCode: 3, condition: { code: 1009, text: 'Overcast' }, cloud: 96 };
  for (const [fields, icon, sky, rain] of [
    [{ precip_mm: .4, precipitationIntervalSeconds: 3600 }, 'rain', 'rain', 'rain'],
    [{ precipitationRateMmPerHour: 8 }, 'downpour', 'rain', 'rain'],
    [{ precipitationKind: 'drizzle' }, 'drizzle', 'rain', 'drizzle'],
    [{ precipitationKind: 'snow', precip_mm: 1 }, 'snow', 'snow', 'none'],
    [{ precip_mm: 0, chance_of_rain: 100 }, 'overcast', 'overcast', 'none'],
    [{ precip_mm: 4, precipitationIntervalSeconds: 21600 }, 'overcast', 'overcast', 'none'],
  ]) {
    const hour = { ...cloudy, ...fields };
    const slot = forecastSlotForHour([hour], hour.timeMs);
    const tile = forecastTileSceneProps(slot);
    const menu = headerWeatherRainOptions(null, slot);
    assert.equal(weatherHourIcon(hour), icon);
    assert.equal(tile['data-forecast-weather'], sky);
    assert.equal(tile['data-forecast-cloud'], 96);
    assert.equal(menu.kind, rain);
    if (icon === 'rain') assert.equal(menu.precipitationMm, .4);
    if (icon === 'downpour') assert.equal(tile['data-forecast-rain-tier'], 3);
    assert.equal(hour.weatherCode, 3);
    assert.equal(hour.condition.code, 1009);
    assert.equal(headerWeatherRainOptions(null, null, { current: hour, weatherMeta: hour }).kind, 'none');
  }
});

test('the live ruler stays within the current local day and respects offsets and missing hours', () => {
  const date = '2026-10-25';
  const times = ['00:00', '01:00', '02:00'].map(time => ({ date, timeMs: Date.parse(date + 'T' + time + ':00Z') }));
  const anchor = (items, ms) => forecastHourAnchor(items, date, ms, { current: true });
  const late = times[0].timeMs + 45 * 60_000;
  assert.equal(anchor(times, late), times[0].timeMs);
  assert.equal(anchor(times, late + 3600000), times[1].timeMs, 'second occurrence of 02:45 in Berlin');
  assert.equal(anchor(times.slice(1), late), times[1].timeMs);
  assert.equal(anchor(times, times[2].timeMs + 3600000), null);
  assert.equal(anchor([], late), null);
  assert.equal(forecastHourAnchor(times, date, late), times[1].timeMs, 'daily selections still use the nearest sample');
});

test('all forecast hours offer an inline icon with a lazily loaded still fallback away from the selected slot', () => {
  const illustrations = [], targets = [];
  const element = (type, props) => {
    if (props['data-forecast-hour'] != null) targets.push(props);
    if (props.className === 'weather-hour-ruler__illustration') illustrations.push(props.children);
    return { type, props };
  };
  const React = {
    useMemo: create => create(), useRef: current => ({ current }),
    useState: create => [create(), () => {}],
    useId: () => 'hourly-title', useEffect() {}, useLayoutEffect() {},
  };
  const render = createWeatherHourRuler(React, { jsx: element, jsxs: element });
  const start = Date.UTC(2026, 11, 11);
  const entries = Array.from({ length: 10 }, (_, index) => ({
    date: '2026-12-11', timeMs: start + index * 3_600_000, temp_c: 5, wind_kph: 18, wind_degree: 270,
    ...(index === 0 ? { condition: { code: 1009 }, precip_mm: .4, is_day: 0 } : { condition: { code: 1183 } }),
  }));
  const props = { entries, initialTimeMs: start, locale: 'ru', timeZone: 'Europe/Berlin', conditionLabel: () => 'Дождь' };
  const initial = render(props);
  const styles = initial.props.children[0].props.children;
  assert.doesNotMatch(styles, /\.weather-hour-ruler__hour\[(?:data-hour-anchor|aria-pressed)/, 'the selected hour must not become a tile');
  const heading = initial.props.children[1].props.children[0];
  const toggle = heading.props.children.props;
  assert.match(text(heading), /Сегодня/);
  assert.equal(toggle['aria-expanded'], true);
  const details = initial.props.children[2].props;
  assert.equal(toggle['aria-controls'], details.id);
  assert.equal(details.inert, false);
  assert.equal(toggle.children[0].type, 'img');
  assert.match(toggle.children[0].props.src, /chevron-down\.png$/);
  assert.match(styles, /__toggle > img\s*\{[^}]*rotate\(-90deg\)[^}]*transform var\(--hour-fold\)/);
  assert.match(styles, /__toggle\[aria-expanded='true'\] > img\s*\{\s*transform: rotate\(0deg\)/);
  assert.match(styles, /__details\s*\{[^}]*height var\(--hour-fold\)/);
  assert.match(styles, /prefers-reduced-motion: reduce[^}]*__details[^}]*transition: none/);
  assert.ok(targets.every(hour => !hour['aria-pressed']), 'an open ruler does not replace current observations');
  assert.equal(illustrations.length, entries.length);
  assert.match(targets[0]['aria-label'], /11 декабря.*01:00.*5°.*Дождь/);
  for (const [index, [image, host]] of illustrations.entries()) {
    assert.equal(host.props['data-hour-icon'], 'rain');
    assert.equal(host.props['data-hour-rain-tier'], 1);
    assert.equal(host.props['data-hour-wind-kph'], 18);
    assert.equal(host.props['data-hour-wind-degree'], 270);
    assert.match(image.props.src, /\/hourly\/overcast\.svg/);
    assert.equal(image.props.width, 32);
    assert.equal(image.props.height, 32);
    assert.equal(image.props.loading, index <= 2 ? 'eager' : 'lazy');
  }

  targets.length = illustrations.length = 0;
  const folded = render({ ...props, expanded: false });
  assert.equal(folded.props['data-collapsed'], '');
  const foldedToggle = folded.props.children[1].props.children[0].props.children.props;
  const foldedDetails = folded.props.children[2].props;
  assert.equal(foldedToggle['aria-expanded'], false);
  assert.equal(foldedToggle['aria-controls'], foldedDetails.id);
  assert.equal(foldedDetails.inert, true);
  assert.equal(foldedDetails['aria-hidden'], true);
  assert.deepEqual(foldedDetails.children.map(child => child.props.className),
    ['weather-hour-ruler__viewport', 'weather-hour-ruler__navigation']);
  assert.equal(illustrations.length, 0);
  targets.length = 0;
  const overnight = [
    { ...entries[0], timeMs: start + 22 * 3600000 },
    { ...entries[1], date: '2026-12-12', timeMs: start + 23 * 3600000 },
  ];
  const strip = render({ ...props, entries: overnight, initialTimeMs: overnight[1].timeMs, onReset() {} });
  assert.match(text(strip.props.children[1]), /12 дек/);
  assert.equal(targets.at(-2)['data-hour-boundary'], undefined);
  assert.equal(targets.at(-1)['data-hour-boundary'], '');
  assert.doesNotMatch(styles, /\[data-hour-boundary\]::before/, 'midnight is shown as a date, without a divider');

  assert.doesNotMatch(styles, /\.weather-hour-ruler__day[^{]*\{[^}]*display:\s*none/, 'a narrow strip still identifies the day');

  const extended = Array.from({ length: 120 }, (_, i) => ({ ...entries[0], timeMs: start + i * 3600000 }));
  targets.length = illustrations.length = 0;
  render({ entries: extended, initialTimeMs: extended[80].timeMs, locale: 'ru', timeZone: 'Europe/Berlin' });
  assert.equal(targets.length, 120);
  assert.ok(targets.every(hour => hour['aria-label']));
  assert.equal(illustrations.length, 21);
  assert.ok(targets[80].children && !targets[0].children);
});

test('browsing hours with arrows, drag and scroll keeps the current sky until explicit selection', () => {
  const jsx = (type, props) => ({ type, props });
  const React = {
    useMemo: create => create(), useRef: current => ({ current }),
    useState: create => [create(), () => {}],
    useId: () => 'hours', useEffect() {}, useLayoutEffect() {},
  };
  const render = createWeatherHourRuler(React, { jsx, jsxs: jsx });
  const start = Date.UTC(2026, 11, 22, 18);
  const entries = Array.from({ length: 10 }, (_, index) => ({
    date: index < 6 ? '2026-12-22' : '2026-12-23', timeMs: start + index * 3600000, temp_c: 3,
  }));
  const selected = [];
  const row = render({ entries, initialTimeMs: start, locale: 'ru', timeZone: 'UTC',
    onSelect: entry => selected.push(entry.timeMs) });
  const [viewport, nav] = row.props.children[2].props.children;
  const actions = viewport.props;
  const strip = actions.ref.current = {
    clientWidth: 250, scrollWidth: 500, scrollLeft: 0,
    style: { getPropertyValue: () => '50px' },
    firstElementChild: { children: entries.map(() => ({ getBoundingClientRect: () => ({ width: 50 }) })) },
    scrollBy({ left }) { this.scrollLeft += left; },
    setPointerCapture() {}, setAttribute() {}, removeAttribute() {},
  };
  nav.props.children[2].props.onClick();
  assert.equal(strip.scrollLeft, 50);
  const pointer = { pointerType: 'mouse', pointerId: 7, button: 0, buttons: 1, clientX: 180, currentTarget: strip };
  actions.onPointerDown(pointer);
  actions.onPointerMove({ ...pointer, clientX: 30 });
  actions.onPointerUp(pointer);
  actions.onScroll();
  assert.equal(strip.scrollLeft, 200);
  const hour = actions.children.props.children[6].props;
  hour.onClick({ detail: 1 });
  assert.deepEqual(selected, [], 'drag must not turn into a forecast click');
  actions.onPointerDown(pointer);
  actions.onPointerUp(pointer);
  hour.onClick({ detail: 1 });
  assert.deepEqual(selected, [entries[6].timeMs]);
});

test('a snow tile keeps its local atmospheric sample and distinguishes liquid rate from daily amount', () => {
  const fields = day => forecastTileSceneProps({ available: true, day });
  const sample = { weatherCode: 75, temp_c: 0, surfacePressure: 890, totalprecip_mm: 80 };
  const heavy = fields(sample);
  assert.equal(heavy['data-forecast-precipitation-form'], 'heavy-snow');
  assert.equal(heavy['data-forecast-surface-pressure'], 890);
  assert.equal(heavy['data-forecast-temperature'], 0);
  assert.equal(heavy['data-forecast-rate'], undefined);
  assert.equal(fields({ ...sample, precipitationRateMmPerHour: .8 })['data-forecast-rate'], .8);
  assert.equal(fields({ ...sample, surfacePressure: null, pressure_mb: 950 })['data-forecast-surface-pressure'], undefined);
});

test('hourly rain projects terminal speed while preserving wind direction and gentler motion', async () => {
  const source = await readFile(new URL('../3d-weather-codrops-main/src/weather-lifecycle.mjs', import.meta.url), 'utf8');
  const ast = parse(source, { sourceType: 'module', ecmaVersion: 'latest', range: true });
  const required = new Set(['hourlyRainUnitsPerMetre', 'hourlyPrecipitationStops',
    'hourlyParticleWind', 'hourlyFlightCurve', 'planHourlyParticle']);
  const code = ast.body.filter(node => required.has(node.id?.name ?? node.declarations?.[0]?.id?.name))
    .map(node => source.slice(...node.range)).join('\n');
  const plan = new Function('normalizePrecipitationWind', 'precipitationFallTrack', 'precipitationTerminalMps', 'rainExposureSeconds', 'reducedRainSpeedRatio',
    'hailParticleDiameter', 'hailScreenDiameter', `${code}\nreturn planHourlyParticle;`)(normalizePrecipitationWind, precipitationFallTrack,
    precipitationTerminalMps, rainExposureSeconds, reducedRainSpeedRatio, hailParticleDiameter, hailScreenDiameter);
  const flight = (kind, { gentle = false, direction = 0, speed = 0, solid = false } = {}) => {
    const drop = { kind, solid };
    const host = { dataset: { hourWindKph: speed, hourWindDegree: direction } };
    plan({ host, gentle, tier: 1, elapsed: 0, random: () => .5 }, drop);
    const travel = ([first, , last]) => last.reduce((sum, term) => sum + term, 0) - first[0];
    return { ...drop, speed: .5 * travel(drop.yCurve) / drop.duration, cross: travel(drop.xCurve) };
  };
  const rain = flight('rain');
  assert.ok(rain.duration > .14 && rain.duration < .15);
  assert.ok(Math.abs(rain.speed - 86.25) < .01);
  assert.ok(rain.scale >= 1.25, 'the drop diameter must exceed one CSS pixel at 32px');
  assert.ok(rain.trail > 2 && rain.trail <= 11);
  assert.ok(flight('drizzle').trail > 0 && flight('drizzle').trail < rain.trail);
  assert.equal(flight('rain', { gentle: true }).trail, 0);
  assert.ok(flight('drizzle').speed < rain.speed * .4);
  assert.ok(flight('heavy-rain').speed > rain.speed * 1.3);
  assert.ok(flight('rain', { gentle: true }).speed < rain.speed);
  assert.ok(flight('rain', { direction: 270, speed: 18 }).cross > 0);
  assert.ok(flight('rain', { direction: 90, speed: 18 }).cross < 0);
  for (const kind of ['snow', 'heavy-snow', 'wet-snow', 'hail']) {
    const solid = flight(kind, { solid: true });
    assert.ok(Math.abs(solid.speed - 15 * precipitationTerminalMps(kind)) < .01);
    assert.ok(flight(kind, { solid: true, gentle: true }).speed < solid.speed);
  }
  assert.ok(flight('rain', { direction: 270, speed: 80 }).cross > flight('rain', { direction: 270, speed: 36 }).cross);
  for (const kind of ['rain', 'hail']) {
    const drop = { kind, solid: kind === 'hail', mass: .9 };
    const state = { host: { dataset: { hourWindKph: 22, hourWindDegree: 270 } }, tier: 1, elapsed: 0, random: () => .6 };
    const starts = new Set();
    for (let pass = 0; pass < 6; pass++) {
      plan(state, drop);
      starts.add(Math.round(drop.xCurve[0][0]));
      state.elapsed += drop.duration;
    }
    assert.ok(starts.size > 4, 'each flight must be able to leave its original lane');
    if (kind === 'hail') {
      const { scale, duration } = drop;
      state.host.dataset.hourHailMm = '35';
      plan(state, drop);
      assert.ok(drop.scale > scale && drop.duration < duration);
    }
  }
});

test('fallback redistributes drops on invisible iteration boundaries and increases snowfall density', () => {
  const particles = (code, extra) => renderWeatherSceneFallback((type, props) => props, {
    layer: 'effects', weatherData: { current: { condition: { code }, ...extra } },
  }).children[0].children;
  for (const code of [1183, 1264]) {
    const first = particles(code)[0];
    let position = first.style['--rain-x'];
    const currentTarget = { style: { setProperty(key, value) { assert.equal(key, '--rain-x'); position = value; } } };
    first.onAnimationIteration({ currentTarget, animationName: 'weatherRecoverySnowTurn' });
    assert.equal(position, first.style['--rain-x']);
    first.onAnimationIteration({ currentTarget, animationName: 'weatherRecoveryRain' });
    assert.notEqual(position, first.style['--rain-x']);
  }
  const maximum = list => Math.max(...list.map(drop => parseFloat(drop.style['--rain-size'])));
  assert.ok(maximum(particles(1264)) < maximum(particles(1264, { hailDiameterMm: 35 })));
  assert.ok(particles(1225).length >= 2 * particles(1213).length);
  assert.ok(particles(1117).length >= particles(1225).length);
});

test('hourly cloud artwork advances with its wind and returns upstream only while transparent', async () => {
  const source = await readFile(new URL('../3d-weather-codrops-main/src/weather-lifecycle.mjs', import.meta.url), 'utf8');
  const ast = parse(source, { sourceType: 'module', ecmaVersion: 'latest', range: true });
  const node = ast.body.find(item => item.type === 'FunctionDeclaration' && item.id.name === 'startHourlyCloudDrift');
  const start = new Function(`${source.slice(...node.range)}; return startHourlyCloudDrift;`)();
  function cloud(band) {
    return {
      classList: { contains: value => value === band },
      animate: (frames, timing) => ({ frames, timing }),
      cloneNode: () => cloud(band),
      removeAttribute() {}, setAttribute() {}, after() {},
    };
  }
  const hourWind = (low, middle = low, speed = 27) => ({
    hourWindKph: '120', hourWindDegree: '90',
    hourCloudWindLayers: JSON.stringify([
      { heightMetres: 850, speedKph: speed, directionDegrees: low },
      { heightMetres: 3000, speedKph: speed, directionDegrees: middle },
      null,
    ]),
  });
  const [near, repeat, far] = start([cloud('near'), cloud('far')], hourWind(270, 90), cloudMotion);
  const coordinates = frame => frame.transform.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const from = coordinates(near.frames[0]);
  const to = coordinates(near.frames.at(-1));
  assert.deepEqual(from, [-2.5, 0]);
  assert.deepEqual(to, [2.5, 0]);
  assert.equal(near.frames[0].opacity, 0);
  assert.equal(near.frames.at(-1).opacity, 0);
  assert.ok(near.frames.find(frame => frame.offset > .5).opacity === 1);
  assert.ok(near.frames.findLast(frame => frame.offset < .5).opacity === 1);
  assert.equal(repeat.timing.delay, -near.timing.duration / 2);
  assert.ok(far.timing.duration > near.timing.duration * 3);
  assert.ok(coordinates(far.frames[0])[0] > coordinates(far.frames.at(-1))[0], 'the farther cloud follows its separate easterly wind');
  const [east] = start([cloud('near')], hourWind(90), cloudMotion);
  assert.ok(coordinates(east.frames[0])[0] > coordinates(east.frames.at(-1))[0]);
  const [north] = start([cloud('near')], hourWind(0), cloudMotion);
  assert.deepEqual(coordinates(north.frames[0]), [0, 1.8]);
  assert.deepEqual(coordinates(north.frames.at(-1)), [0, -1.8]);
  for (const data of [{ hourWindKph: '27', hourWindDegree: '90' }, hourWind(null), hourWind(90, 90, 0), { hourCloudWindLayers: '{' }]) {
    assert.deepEqual(start([cloud('near')], data, cloudMotion), []);
  }
});

function binding(source, name, nextName) {
  const marker = `  ${name} = `;
  const start = source.indexOf(marker);
  const end = source.indexOf(`,\n  ${nextName} = `, start);
  assert.ok(start >= 0 && end > start, `Cannot find ${name}`);
  return source.slice(start + marker.length, end);
}

function jsxBlock(source, className, nextClassName) {
  const position = source.indexOf(`className: \`${className}\``);
  const start = source.lastIndexOf('(0, jsxRuntime.jsxs)(`div`, {', position);
  const next = source.indexOf(`className: \`${nextClassName}\``, position);
  const end = source.lastIndexOf('(0, jsxRuntime.', next);
  assert.ok(position >= 0 && start >= 0 && next > position && end > start, `Cannot find ${className} JSX`);
  return source.slice(start, end).trim().replace(/,$/, '');
}

function text(node) {
  if (node === null || node === undefined || node === false) return '';
  if (Array.isArray(node)) return node.map(text).join('');
  return typeof node === 'object' ? text(node.props?.children) : String(node);
}

function hasJsxClass(node, className) {
  const props = node.type === 'CallExpression' ? node.arguments[1] : null;
  return props?.type === 'ObjectExpression' && props.properties.some(property =>
    property.key?.name === 'className' && property.value.type === 'TemplateLiteral' &&
    property.value.quasis[0]?.value.cooked === className);
}

function findSourceNode(source, matches) {
  const pending = [parse(source, { ecmaVersion: 'latest', sourceType: 'module', range: true })];
  while (pending.length) {
    const node = pending.pop();
    if (matches(node)) return node;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) pending.push(...value.filter(child => child && typeof child.type === 'string'));
      else if (value && typeof value.type === 'string') pending.push(value);
    }
  }
  assert.fail('Cannot find the requested weather source node');
}

function jsxCallForClass(source, className) {
  const node = findSourceNode(source, node => hasJsxClass(node, className));
  return source.slice(node.start, node.end);
}

async function harness(filename) {
  const source = await readFile(new URL(`../3d-weather-codrops-main/src/${filename}`, import.meta.url), 'utf8');
  const copy = new Function(`return (${binding(source, 'localeCopy', 'conditionCodeLabels')});`)();
  const localeTags = new Function(`return (${binding(source, 'localeTags', 'formatCountry')});`)();
  const formatDate = new Function('localeTags', `return (${binding(source, 'formatForecastDate', 'translateCondition')});`)(localeTags);
  const formatTime = new Function('localeTags', `return (${binding(source, 'formatLocalTime', 'formatForecastDate')});`)(localeTags);
  const project = new Function('resolveForecastSceneMeta',
    `return (${binding(source, 'weatherForForecastDay', 'weatherStatistics')});`)(resolveForecastSceneMeta);
  const title = jsxCallForClass(source, 'weather-header-dropdown__hero-title');
  const condition = jsxBlock(source, 'weather-header-dropdown__hero-copy', 'weather-header-dropdown__hero-chips');
  const observedTime = source.match(/observedTime = (.+),\r?\n\s+le = /)?.[1];
  assert.ok(observedTime, 'observation time binding must be present');
  const locationHeading = source.match(/locationHeading = (.+),\r?\n/)?.[1];
  assert.ok(locationHeading, 'the selected forecast source must have a heading');
  const render = new Function('Q', '$', 'u', 'U', 'B', 'de', 'ce', 'jsxRuntime', 'formatForecastDate', 'formatLocalTime', 'formatWeatherObservationTime', 'weatherTimeLabel', 'localeTags', 'salonForecast', 'forecastPeriodLabel', 'hourlySlot', 'forecastTimeZone', 'formatWeatherForecastHour',
    `const controller = { getState: () => ({}) };
    const observedTime = (${observedTime}), locationHeading = (${locationHeading}); return { title: (${title}), condition: (${condition}) };`);
  const jsx = (type, props, key) => ({ type, props, key });
  return {
    source, copy, localeTags, formatDate, formatTime, project,
    render(data, selected, locale, salonForecast = false) {
      const weather = project(data, selected);
      return render(selected, weather, locale, copy[locale], selected ? 3 : null, 'Region', weather.current.condition.text,
        { jsx, jsxs: jsx, Fragment: 'Fragment' }, formatDate, formatTime, formatWeatherObservationTime,
        (data, lang, fallback) => weatherTimeLabel(data, lang, fallback, Date.parse('2026-11-04T20:45:00Z')), localeTags, salonForecast, forecastPeriodLabel,
        selected?.forecastHour ? selected : null, weather.location.tz_id || weather.location.timezone, formatWeatherForecastHour);
    },
  };
}

function weather() {
  return {
    current: { temp_c: 7, is_day: 0, last_updated_epoch: Date.parse('2026-11-04T20:30:00Z') / 1000, condition: { code: 1000, text: 'Current clear' } },
    location: { name: 'Current place', tz_id: 'Europe/Berlin', localtime: '2026-11-04 22:39' },
    weatherMeta: { observedAt: Date.parse('2026-11-04T20:30:00Z'), fetchedAt: Date.parse('2026-11-04T21:39:00Z') },
    forecast: { forecastday: ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'].map((date, index) => ({
      date, day: { maxtemp_c: 10 + index, mintemp_c: 3, condition: { code: 1009, text: `Forecast ${date}` } },
    })) },
  };
}

for (const filename of filenames) {
  test(`${filename}: the current forecast identifies whether its location is the salon or the device`, async () => {
    const h = await harness(filename);
    for (const locale of locales) {
      const salon = text(h.render(weather(), null, locale, true).title.props.children[0]);
      const device = text(h.render(weather(), null, locale).title.props.children[0]);
      assert.equal(salon, { ru: 'Салон в Лейпциге', uk: 'Салон у Лейпцигу', en: 'Salon in Leipzig', de: 'Salon in Leipzig' }[locale]);
      assert.equal(device, h.copy[locale].headerLabel);
    }
  });

  test(`${filename}: all localized current clocks stay 24-hour through midnight without a stale AM/PM marker`, async () => {
    const h = await harness(filename);
    for (const locale of locales) {
      assert.equal(h.formatTime('2026-11-04 22:05', locale), '22:05', locale);
      assert.equal(h.formatTime('2026-11-05 00:05', locale), '00:05', locale);
      const data = weather();
      data.location.localtime = '2026-11-04 22:05';
      assert.ok(text(h.render(data, null, locale).title.props.children[2]).startsWith('22:05'), locale);
      assert.doesNotMatch(text(h.render(data, null, locale).title), /\b(?:AM|PM)\b/u, locale);
    }
  });

  test(`${filename}: daily hero identifies the selected full date in all four languages without a fake update time`, async () => {
    const h = await harness(filename);
    const data = weather();
    const original = structuredClone(data);
    const selected = buildForecastSlots(data, Date.parse('2026-11-04T21:39:00Z'))[3];
    for (const locale of locales) {
      const view = h.render(data, selected, locale);
      const [eyebrow, place, meta] = view.title.props.children;
      const expectedDate = new Intl.DateTimeFormat(h.localeTags[locale], {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
      }).format(new Date(2026, 10, 8));
      assert.equal(eyebrow.props.children, h.copy[locale].forecast, locale);
      assert.equal(place.props.children, data.location.name);
      assert.equal(text(meta), `${expectedDate} · ${forecastPeriodLabel(locale, 'day')}`, locale);
      assert.match(text(meta), /2026/);
      assert.ok(!text(meta).includes('12:00'), 'daily calendar date is not a forecast observation at noon');
      assert.equal(view.condition.props.children[0].props.children, selected.day.condition.text);
      const updated = view.condition.props.children[1];
      assert.equal(updated.props.hidden, true);
      assert.equal(updated.props.children, '', 'the retained node must not contain a fictional Updated 12:00 label');
      assert.ok(!text([view.title, view.condition]).includes(`${h.copy[locale].updated}:`));
      assert.equal(h.formatDate(selected.date, locale), new Intl.DateTimeFormat(h.localeTags[locale], { weekday: 'long' }).format(new Date(2026, 10, 8)), 'tile weekday uses its full localized name');

      const current = h.render(data, null, locale);
      assert.equal(current.title.props.children[0].props.children, h.copy[locale].headerLabel);
      assert.ok(text(current.title.props.children[2]).startsWith(h.formatTime(data.location.localtime, locale)));
      assert.equal(current.condition.props.children[1].props.hidden, false);
      assert.equal(text(current.condition.props.children[1]), `${h.copy[locale].updated}: 21:30`, 'Updated uses the observation, not the live local clock');
      const later = structuredClone(data);
      later.location.localtime = '2026-11-04 22:40';
      later.weatherMeta.fetchedAt += 60000;
      assert.equal(text(h.render(later, null, locale).condition.props.children[1]), text(current.condition.props.children[1]), 'a new clock or fetch time is not a new observation');
    }
    assert.deepEqual(data, original, 'display context must not alter current observations or the provider forecast');
  });

  test(`${filename}: mounted consumers share the exact selected weather projection and slot resolver`, async () => {
    const h = await harness(filename);
    const mount = h.source.indexOf('  mountWeatherWidget = ');
    const start = h.source.indexOf('    let l = {', mount);
    const end = h.source.indexOf('    return (mountedWidgets.set', start);
    assert.ok(mount >= 0 && start > mount && end > start, 'mounted API must be present');
    const renderTimeMs = Date.parse('2026-11-04T21:39:00Z');
    const api = new Function('n', 'c', 'runtimeController', 'resolveForecastCloudCover', 'resolveForecastNoonMs', 'buildForecastSceneContext', 'buildForecastSlots', 'weatherForForecastDay', 'formatWeatherObservationTime', 'weatherTimeLabel', 'mountedWidgets', 'syncClock', 'now', 'weatherService', 'forecastSlotForPeriod', 'buildForecastHourEntries', 'forecastSlotForHour',
      `${h.source.slice(start, end)}; return l;`)(
      { shadowRoot: {}, dataset: {} }, {}, {}, resolveForecastCloudCover, resolveForecastNoonMs, buildForecastSceneContext, buildForecastSlots, h.project, formatWeatherObservationTime, weatherTimeLabel, new WeakMap(), () => {}, () => renderTimeMs, {}, forecastSlotForPeriod,
      buildForecastHourEntries, forecastSlotForHour
    );
    assert.equal(api.getForecastWeather, h.project);
    assert.equal(api.getForecastSlotForPeriod, forecastSlotForPeriod);
    assert.equal(api.getForecastNoonMs, resolveForecastNoonMs);
    assert.equal(api.getForecastSceneContext, buildForecastSceneContext);
    assert.equal(api.observationTime, formatWeatherObservationTime);
    assert.equal(api.observationLabel, weatherTimeLabel);
    assert.equal(api.getForecastNoonMs('2026-11-08', 'Europe/Berlin'), Date.parse('2026-11-08T11:00:00Z'));
    const data = weather();
    const todayHour = Date.parse('2026-11-04T22:00:00Z');
    data.forecast.forecastday[0].hour = [{ appearanceTimeMs: todayHour, temp_c: 6, is_day: 0 }];
    const cards = api.getForecastSlots(data, renderTimeMs);
    assert.deepEqual(cards, buildForecastSlots(data, renderTimeMs));
    assert.deepEqual(cards.map(slot => slot.date), ['2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']);
    const timeline = api.getForecastSlots(data, renderTimeMs, { includeToday: true });
    assert.deepEqual(timeline.slice(1), cards);
    assert.equal(api.getForecastSlotForHour(timeline, todayHour).date, '2026-11-04');
    const shell = await shellContextHarness();
    const host = {
      __weatherWidgetInstance: api,
      shadowRoot: { querySelector: selector => selector === '.weather-header-dropdown[data-forecast-hour-time]'
        ? { dataset: { forecastHourTime: String(todayHour) } } : null },
    };
    const hourly = shell.selected(host, data, renderTimeMs);
    assert.equal(hourly.forecastHour.timeMs, todayHour, 'today remains selectable without an active daily tile');
    assert.equal(hourly.day.temp_c, 6);
    const selected = cards[3];
    const projected = api.getForecastWeather(data, selected);
    assert.equal(api.observationTime(data, 'ru-RU'), '21:30');
    assert.equal(projected.current.condition, selected.day.condition);
    assert.equal(projected.current.temp_c, selected.day.maxtemp_c);
    assert.equal(api.getForecastWeather(data, null), data);
    assert.equal(api.getForecastWeather(data, { date: selected.date, available: false }), data);
    assert.equal(data.current.condition.text, 'Current clear');
    const exactTime = Date.parse('2026-11-08T04:00:00Z');
    const withHour = [{ ...selected, hour: [{ appearanceTimeMs: exactTime, temp_c: 3, is_day: 0 }] }];
    assert.deepEqual(api.getForecastSlotForHour(withHour, exactTime), forecastSlotForHour(buildForecastHourEntries(withHour), exactTime));
    assert.equal(api.getForecastSlotForHour(withHour, exactTime + 3600000), null, 'a missing hour must not show a neighboring forecast');
  });

  test(`${filename}: missing observation time stays hidden instead of presenting the fetch or current clock`, async () => {
    const h = await harness(filename);
    const data = weather();
    delete data.weatherMeta.observedAt;
    delete data.current.last_updated_epoch;
    for (const locale of locales) {
      const updated = h.render(data, null, locale).condition.props.children[1];
      assert.equal(updated.props.hidden, true, locale);
      assert.equal(text(updated), '', locale);
    }
  });
}

for (const filename of filenames) {
  test(`${filename}: visible forecast hero and compact chips display localized missing data without zero-valued placeholders`, async () => {
    const h = await harness(filename);
    const start = h.source.indexOf('  weatherStatistics = ');
    const end = h.source.indexOf(';\nfunction WeatherApp(', start);
    const statistics = new Function('describeWeatherWind', `return (${h.source.slice(start + '  weatherStatistics = '.length, end)});`)(describeWeatherWind);
    const hero = jsxCallForClass(h.source, 'weather-header-dropdown__hero-chips');
    const compact = jsxCallForClass(h.source, 'weather-header-card__chips');
    const render = new Function('jsxRuntime', 'U', 'd', '$', 'oe', 'currentStatistics', 'renderWeatherWindReading', `return { hero: (${hero}), compact: (${compact}) };`);
    const jsx = (type, props) => ({ type, props });
    const data = weather();
    const selected = { date: '2026-11-07', day: { temp_c: 13, maxwind_kph: 18, condition: { code: 1000 } } };
    for (const locale of locales) {
      const copy = h.copy[locale], projected = h.project(data, selected);
      const snowy = h.project(data, { ...selected, day: { ...selected.day, avgvis_km: .24 } });
      const suffix = locale === 'ru' || locale === 'uk' ? ' м' : ' m';
      assert.equal(statistics(snowy, copy, locale)[3].value, '240' + suffix);
      assert.equal(statistics(projected, copy, locale)[3].value, copy.dataUnavailable);
      assert.equal(statistics({ current: { vis_km: 0 } }, copy, locale)[3].value, '0' + suffix);
      assert.equal(statistics({ current: { vis_km: 1 } }, copy, locale)[3].value, '1 km');
      const view = render({ jsx, jsxs: jsx }, copy, data, projected, statistics(projected, copy, locale), statistics(data, copy, locale), renderWeatherWindReading);
      assert.deepEqual(view.hero.props.children.map(text), [`${copy.feels}: ${copy.dataUnavailable}`, `${copy.wind}: 18 km/h`, `${copy.humidity}: ${copy.dataUnavailable}`]);
      assert.deepEqual(view.compact.props.children.map(text), [`${copy.feels}${copy.dataUnavailable}`, `${copy.wind}${copy.dataUnavailable}—`]);
      const measured = h.project(data, { ...selected, day: { ...selected.day, feelslike_c: 0, maxwind_kph: 0, avghumidity: 0 } });
      const measuredView = render({ jsx, jsxs: jsx }, copy, data, measured, statistics(measured, copy, locale), statistics(data, copy, locale), renderWeatherWindReading);
      assert.deepEqual(measuredView.hero.props.children.map(text), [`${copy.feels}: 0°C`, `${copy.wind}: 0 km/h`, `${copy.humidity}: 0%`]);
    }
  });

  test(`${filename}: forecast appearance uses selected local noon while retaining the real observation metadata`, async () => {
    const h = await harness(filename);
    const data = weather();
    const original = structuredClone(data);
    const selected = buildForecastSlots(data, Date.parse('2026-11-04T21:39:00Z'))[3];
    const projected = h.project(data, selected);
    assert.equal(projected.weatherMeta.appearanceTimeMs, Date.parse('2026-11-08T11:00:00Z'));
    assert.equal(projected.weatherMeta.observedAt, data.weatherMeta.observedAt);
    assert.equal(projected.current.last_updated_epoch, data.current.last_updated_epoch);
    assert.deepEqual(data, original);
  });

  test(`${filename}: missing forecast effects never reuse live cloud, wind or precipitation`, async () => {
    const h = await harness(filename);
    const data = weather();
    Object.assign(data.current, { cloud: 96, wind_kph: 35, wind_degree: 234, precip_mm: 6 });
    Object.assign(data.weatherMeta, {
      cloudCover: 96, cloudLayers: { low: 96 }, windSpeedKph: 35, windDirection: 234,
      precipitation: 6, precipitationKind: 'rain', precipitationRateMmPerHour: 36,
    });
    const original = structuredClone(data);
    const day = { date: '2026-11-07', day: { maxtemp_c: 13, condition: { code: 1003, text: 'Partly cloudy' } } };
    const projected = h.project(data, day);

    assert.equal(projected.weatherMeta.cloudCover, null);
    assert.equal(projected.weatherMeta.cloudLayers, null);
    assert.equal(projected.weatherMeta.precipitationKind, undefined);
    assert.equal(projected.weatherMeta.precipitationRateMmPerHour, undefined);
    assert.equal(resolveCloudAppearance(projected).measured, false);
    assert.equal(resolveCloudAppearance(projected).coverage, 40, 'infer clouds from the chosen condition when its coverage is missing');
    assert.deepEqual(cloudWind(projected), { speed: null, degree: null });
    assert.equal(Number(projected.current.precip_mm ?? 0), 0);
    assert.equal(h.project(data, { ...day, day: { ...day.day, avgcloud: 0 } }).weatherMeta.cloudCover, 0);
    assert.deepEqual(data, original);
  });
}

for (const filename of filenames) {
  test(`${filename}: every 3D scene receives the corrected clock and shared solar phase through mount and app props`, async () => {
    const { source } = await harness(filename);
    const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
    const app = ast.body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'WeatherApp');
    const calls = [];
    const pending = [ast];
    while (pending.length) {
      const node = pending.pop();
      if (node.type === 'CallExpression' && ['WeatherApp', 'Scene3D'].includes(node.arguments[0]?.name)) calls.push(node);
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) pending.push(...value.filter(child => child && typeof child.type === 'string'));
        else if (value && typeof value.type === 'string') pending.push(value);
      }
    }
    const correctedClock = () => Date.parse('2026-11-04T21:39:00Z');
    const sharedPhase = { dominantKind: 'moon', starOpacity: 1 };
    const getSolarPhase = () => sharedPhase;
    const mountCall = calls.find(node => node.arguments[0].name === 'WeatherApp');
    const mountProps = new Function('t', 'i', 'r', 'runtimeController', 'now', 'timeMs', `return (${source.slice(mountCall.arguments[1].start, mountCall.arguments[1].end)});`)(
      { now: correctedClock, getSolarPhase }, '100%', 'header', {}, correctedClock, correctedClock()
    );
    const bindApp = new Function('options', 'DEFAULT_LOCATION', `const ${source.slice(app.params[0].start, app.params[0].end)} = options; return { now, getSolarPhase };`);
    const appProps = bindApp(mountProps, 'Leipzig');
    assert.equal(appProps.now, correctedClock);
    assert.equal(appProps.getSolarPhase, getSolarPhase);
    assert.equal(bindApp({}, 'Leipzig').now, Date.now, 'standalone mounting keeps a working native-clock default');
    const sceneCalls = calls.filter(node => node.arguments[0].name === 'Scene3D');
    assert.equal(sceneCalls.length, 3, 'header, dropdown and standalone scenes must all share the clock path');
    for (const call of sceneCalls) {
      const props = new Function('Z', 'd', '$', '_', 'e', 'l', 'j', 'N', 'F', 'now', 'getSolarPhase', `return (${source.slice(call.arguments[1].start, call.arguments[1].end)});`)(
        null, weather(), weather(), false, true, 'header-panel', () => {}, () => {}, () => {}, appProps.now, appProps.getSolarPhase
      );
      assert.equal(props.now(), correctedClock());
      assert.equal(props.getSolarPhase(), sharedPhase);
    }
  });
}

test('the only hourly strip is the first body row above geolocation in every forecast panel', async () => {
  for (const filename of filenames) {
    const { source } = await harness(filename);
    const body = findSourceNode(source, node => hasJsxClass(node, 'weather-header-dropdown__body'));
    const rows = body.arguments[1].properties.find(property => property.key?.name === 'children').value.elements;
    assert.equal(rows[0].type, 'LogicalExpression', filename);
    assert.equal(rows[0].left.name, 'd', 'today does not need a selected forecast day in ' + filename);
    const anchor = findSourceNode(source, node => node.type === 'VariableDeclarator' && node.id.name === 'hourAnchor');
    const resolve = new Function('Q', 'hourEntries', 'forecastWindow', 'now', 'forecastHourAnchor', '$',
      'return (' + source.slice(anchor.init.start, anchor.init.end) + ');');
    const now = () => Date.parse('2026-12-22T23:45:00Z');
    const today = { date: '2026-12-23', timeMs: Date.parse('2026-12-22T23:00:00Z') };
    const next = { date: '2026-12-24', timeMs: today.timeMs + 86400000 };
    const slots = [{ date: today.date }, { date: next.date }];
    assert.equal(resolve(null, [today, next], slots, now, forecastHourAnchor), today.timeMs);
    assert.equal(resolve(null, [next], slots, now, forecastHourAnchor), null);
    assert.equal(resolve(next, [today, next], slots, now, forecastHourAnchor), next.timeMs);
    assert.equal(rows[0].right.alternate.arguments[0].name, 'HourRuler', filename);
    assert.ok(hasJsxClass(rows[1], 'weather-header-dropdown__toolbar'), filename);
    assert.equal(source.slice(body.start, body.end).match(/\(HourRuler,/g)?.length, 1, filename);
  }
});

test('geolocation leaves the weather panel and manual city search available in all entry variants', async () => {
  const jsx = (type, props) => ({ type, props });
  for (const filename of filenames) {
    const { source, copy } = await harness(filename);
    const slice = node => source.slice(node.start, node.end);
    const recovery = findSourceNode(source, node => node.type === 'VariableDeclarator' && node.id.name === 'canRecover');
    const panel = findSourceNode(source, node => node.type === 'LogicalExpression' && node.right.callee?.name === 'renderHeaderWeatherDropdown');
    const canRenderPanel = new Function('d', 'R', 'geoPending', '_', 'y', 'panelPresent',
      `const canRecover = ${slice(recovery.init)}; return (${slice(panel.left)});`);
    const renderToolbar = new Function('options', 'renderWeatherLocationProgress', `
      const { jsxRuntime, U, LocationSearch, K, q, O, _, geoPending, y, u } = options;
      return (${jsxCallForClass(source, 'weather-header-dropdown__toolbar')});`);

    assert.equal(canRenderPanel(null, true, true, true, null, true), true, filename);
    assert.equal(canRenderPanel(null, true, false, true, null, true), true, 'Keep an open panel during the city request');
    assert.equal(canRenderPanel(weather(), true, true, true, null, true), true, 'Keep access to the prior forecast');
    const [title, search, progress] = renderToolbar({
      jsxRuntime: { jsx, jsxs: jsx }, U: copy.ru, LocationSearch: 'LocationSearch',
      K: () => {}, q: () => {}, O: '', _: true, geoPending: true, y: null, u: 'ru',
    }, renderWeatherLocationProgress).props.children;
    assert.equal(title.props.children, copy.ru.forecast);
    assert.equal(search.type, 'LocationSearch');
    assert.equal(search.props.isLoading, false, filename);
    assert.equal(progress.props.role, 'status', filename);
  }
});

test('all entry variants expose the same forecast calendar and hero text', async () => {
  const entries = await Promise.all(filenames.map(harness));
  const data = weather();
  const selected = buildForecastSlots(data, Date.parse('2026-11-04T21:39:00Z'))[3];
  for (const locale of locales) {
    const views = entries.map(h => h.render(data, selected, locale));
    for (const view of views.slice(1)) assert.deepEqual(view, views[0], locale);
  }
});

test('vertical gestures over the sky and details use the same scroll owner at each height', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const getOwner = source.match(/  function getHeaderWeatherScrollableDropdownContainer\(startNode\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(getOwner);
  const body = {};
  const panel = { clientHeight: 640, scrollHeight: 912, querySelector: key => key === '.weather-header-dropdown__body' ? body : null };
  class Target {
    closest(key) { return key === '.weather-header-dropdown' ? panel : null; }
  }
  const owner = new Function('Element', getOwner + '; return getHeaderWeatherScrollableDropdownContainer;')(Target);
  const sky = new Target();
  assert.equal(owner(sky), panel);
  panel.scrollHeight = panel.clientHeight;
  assert.equal(owner(sky), body);
  panel.scrollHeight++;
  assert.equal(owner(sky), body);
  assert.equal(owner(null), null);
});

test('weather menu routes wheel events to the hour ruler and contains vertical scrolling elsewhere', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const bind = source.match(/  function bindHeaderWeatherScrollContainment\(host\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(bind);
  const handlers = new Map();
  const panel = { scrollTop: 0 };
  class Target {
    constructor(inRuler = true) { this.inRuler = inRuler; }
    closest(selector) {
      return selector === '.weather-header-dropdown' || this.inRuler && selector === '.weather-hour-ruler__viewport' ? this : null;
    }
  }
  const host = { dataset: { weatherExpanded: 'true' }, shadowRoot: { addEventListener: (name, callback) => handlers.set(name, callback) } };
  new Function('host', 'Element', 'getHeaderWeatherScrollableDropdownContainer', `${bind}; bindHeaderWeatherScrollContainment(host);`)(
    host, Target, () => panel);
  const send = (type, options) => {
    const event = {
      target: new Target(), ...options,
      preventDefault() { this.prevented = true; },
      stopPropagation() { this.stopped = true; },
    };
    handlers.get(type)(event);
    return event;
  };
  const touch = (type, clientX, clientY) => send(type, { touches: [{ clientX, clientY }] });
  assert.equal(send('wheel', { deltaX: 45, deltaY: 3 }).prevented, undefined);
  assert.equal(send('wheel', { deltaX: 0, deltaY: 15 }).prevented, undefined);
  assert.equal(panel.scrollTop, 0);
  assert.equal(send('wheel', { deltaX: 0, deltaY: 15, target: new Target(false) }).prevented, true);
  assert.equal(panel.scrollTop, 15);
  touch('touchstart', 100, 100);
  assert.equal(touch('touchmove', 80, 98).prevented, undefined);
  assert.equal(touch('touchmove', 60, 75).prevented, undefined);
  send('touchend', {});
  touch('touchstart', 100, 100);
  assert.equal(touch('touchmove', 99, 85).prevented, true);
  assert.equal(panel.scrollTop, 30);
});

test('forecast art follows the daily condition and stays neutral when the condition is unknown', () => {
  const visual = (condition, available = true) => resolveForecastTileWeather({
    available, day: { condition, avgcloud: 100, weatherCode: 0 },
  });
  assert.equal(visual({ code: 1273, text: 'Thunderstorm with snow' }), 'storm');
  assert.equal(visual({ code: 1009, text: 'Light rain' }), 'overcast');
  assert.equal(visual({ code: 1273, text: 'Thunderstorm with hail' }), 'storm');
  assert.equal(visual({ code: 1003, text: 'Переменная облачность' }), 'partly-cloudy');
  assert.equal(visual({ text: 'Mainly clear' }), 'partly-cloudy');
  assert.equal(visual({ code: 1000, text: 'Mainly clear' }), 'partly-cloudy');
  assert.equal(visual({ code: 1000, text: 'Clear sky' }), 'clear');
  assert.equal(visual({ text: 'Drizzle' }), 'rain');
  assert.equal(visual({ code: null, text: '' }), undefined);
  assert.equal(visual({ code: 1000 }, false), undefined);
  assert.deepEqual(forecastTileSceneProps({ available: false }), {});
  assert.deepEqual(forecastTileSceneProps({
    available: true, day: { condition: { code: 1003 }, maxwind_kph: 0, totalprecip_mm: 0 },
    hour: [{ cloud: 25 }, { cloud: 45 }],
  }), {
    'data-forecast-weather': 'partly-cloudy',
    'data-forecast-cloud': 35,
    'data-forecast-wind': 0,
    'data-forecast-direction': undefined,
    'data-forecast-gust': undefined,
    'data-forecast-vertical-wind': undefined,
    'data-forecast-precipitation': 0,
    'data-forecast-precipitation-form': undefined,
  });
});

function sourceBlock(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, `Cannot extract ${startMarker.trim()}`);
  return source.slice(start, end);
}

test('shell renders the committed observation timestamp with its own readings', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const observation = sourceBlock(source, '  function getHeaderWeatherObservationTime(', '\n  function extractHeaderWeatherReadingsFromHost(');
  const readings = sourceBlock(source, '  function buildHeaderWeatherReadingsFromMeta(', '\n  function updateHeaderWeatherTextParts(');
  const h = new Function('resolveHeaderWeatherTimeZone', 'getHeaderWeatherPressureLang', 'getHeaderWeatherFiniteNumber',
    'convertHeaderWeatherHpaToMmHg', 'resolveHeaderWeatherConditionLabel', 'formatHeaderWeatherCelsiusText',
    'formatHeaderWeatherPressureValue', 'hydrateHeaderWeatherReadingsFromCache', 'isHeaderWeatherTextManualLocation',
    'extractHeaderWeatherReadingsFromHost', 'isHeaderWeatherCurrentMetaFresh', 'normalizeHeaderWeatherHumidityValue',
    `${observation}\n${readings}; return { time: getHeaderWeatherObservationTime, readings: resolveHeaderWeatherReadings };`)(
    host => host.timeZone, () => 'ru', value => value === undefined ? null : Number(value),
    () => null, () => 'Clear', value => `${value}°C`, (_host, value) => String(value),
    () => {}, () => false, host => host.widgetReadings, () => true, () => null
  );
  const data = weather();
  data.weatherMeta.temperature = 7;
  const host = {
    timeZone: 'Europe/Berlin',
    __weatherWidgetInstance: { getState: () => ({ weather: data }), observationTime: formatWeatherObservationTime },
    __weatherCurrentMeta: { ...data.weatherMeta, temperature: 5, observedAt: Date.parse('2026-11-04T20:00:00Z') },
    widgetReadings: { temp: 7, meta: '22:39', humidity: '75%' },
  };
  assert.equal(h.time(host), '21:30');
  assert.equal(h.readings(host).meta, '21:30');
  assert.equal(h.readings(host).temp, 7, 'a stale metadata response cannot overwrite the committed readings');
  data.weatherMeta.visibilityMeters = 170;
  assert.equal(h.readings(host).visibility, '170 м');
  data.weatherMeta.observedAt = Date.parse('2026-11-04T20:45:00Z');
  assert.equal(h.readings(host).meta, '21:45', 'a new observation can advance Updated independently of the widget clock');
  delete data.weatherMeta.observedAt;
  assert.equal(h.readings(host).meta, '', 'fetch time must not supply an observation label');
  const fallback = { __weatherWidgetInstance: { observationTime: formatWeatherObservationTime }, __weatherWidgetData: data };
  data.weatherMeta.observedAt = Date.parse('2026-11-04T20:30:00Z');
  assert.equal(h.time(fallback), '21:30', 'mounted consumers may use their real cached weather data');
  assert.equal(h.time({}), '', 'an unmounted widget must not invent a current time');
});

async function shellContextHarness() {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const selected = sourceBlock(source, '  function resolveHeaderWeatherSelectedForecast(', '\n  function resolveHeaderWeatherDropdownAtmosphere(');
  const context = sourceBlock(source, '  function resolveHeaderWeatherDropdownSceneContext(', '\n  async function resolveHeaderWeatherLocationMeta(');
  return new Function('resolveHeaderWeatherTimeZone', `${selected}\n${context}
    return { selected: resolveHeaderWeatherSelectedForecast, context: resolveHeaderWeatherDropdownSceneContext };`)(
    host => host.timeZone ?? 'Europe/Berlin'
  );
}

function contextHost(project, { date = '2026-11-08', disabled = false } = {}) {
  const data = weather();
  const original = structuredClone(data);
  const slots = buildForecastSlots(data, Date.parse('2026-11-04T21:39:00Z'));
  const active = { disabled, dataset: date === null ? {} : { forecastDate: date } };
  const calls = [];
  const host = {
    timeZone: data.location.tz_id,
    __weatherWidgetData: { current: { condition: { text: 'Stale fallback must not win' } } },
    __weatherWidgetInstance: {
      getState: () => ({ weather: data }),
      getForecastNoonMs: resolveForecastNoonMs,
      getForecastSceneContext: buildForecastSceneContext,
      getForecastSlots(input) {
        assert.equal(input, data);
        return slots;
      },
      getForecastWeather(input, selected) {
        assert.equal(input, data);
        calls.push(selected);
        return project(input, selected);
      },
    },
    shadowRoot: { querySelector: selector => selector === '.weather-header-dropdown__forecast-pill.is-active' ? active : null },
  };
  return { host, data, original, slots, active, calls };
}

function currentScene() {
  return {
    presentation: {
      dominantKind: 'moon',
      sun: { active: false, opacity: 0, previewLayout: { x: 10 }, dropdownLayout: { x: 20 }, timeline: { dayProgress: 0 } },
      moon: { active: true, opacity: 1, previewLayout: { x: 30 }, dropdownLayout: { x: 40 }, timeline: { nightProgress: .5 } },
    },
    geoState: { latitude: 51.2, longitude: 6.8, timeMs: Date.parse('2026-11-04T21:39:00Z') },
  };
}

test('shell selects a real available forecast by calendar date rather than tile index or stale host data', async () => {
  const h = await shellContextHarness();
  const entry = await harness('header-dropdown.mjs');
  const fixture = contextHost(entry.project);
  fixture.slots.unshift({ date: '2026-11-08', available: false, day: { condition: { text: 'Unavailable duplicate' } } });
  const selected = h.selected(fixture.host);
  assert.equal(selected, fixture.slots.at(-1));
  assert.equal(selected.day.condition.text, 'Forecast 2026-11-08');
  assert.deepEqual(fixture.data, fixture.original);
  fixture.active.disabled = true;
  assert.equal(h.selected(fixture.host), null);
  fixture.active.disabled = false;
  fixture.active.dataset.forecastDate = '2026-11-09';
  assert.equal(h.selected(fixture.host), undefined, 'an absent real forecast must not reuse an adjacent tile');
});

test('shell daily context changes a nighttime dropdown to daytime without mutating current weather, geometry or its UTC clock', async () => {
  const h = await shellContextHarness();
  const entry = await harness('header-dropdown.mjs');
  const fixture = contextHost(entry.project);
  const { presentation, geoState } = currentScene();
  const originalPresentation = structuredClone(presentation);
  const originalGeoState = structuredClone(geoState);
  const context = h.context(fixture.host, presentation, geoState);
  assert.equal(context.forecast, true);
  assert.equal(context.selected, fixture.slots[3], 'all forecast effects can use the same selected day');
  assert.equal(context.presentation.dominantKind, 'sun');
  assert.equal(context.presentation.sun.active, true);
  assert.equal(context.presentation.sun.opacity, 1);
  assert.equal(context.presentation.moon.active, false);
  assert.equal(context.presentation.moon.opacity, 0);
  assert.equal(context.geoState.appearanceTimeMs, Date.parse('2026-11-08T11:00:00Z'));
  assert.equal(context.geoState.timeMs, geoState.timeMs, 'forecast colour cannot replace the live animation time');
  assert.equal(context.presentation.sun.dropdownLayout, presentation.sun.dropdownLayout);
  assert.equal(context.presentation.moon.previewLayout, presentation.moon.previewLayout);
  assert.deepEqual(presentation, originalPresentation, 'the current preview presentation is shared read-only');
  assert.deepEqual(geoState, originalGeoState);
  assert.deepEqual(fixture.data, fixture.original, 'selecting a scene cannot upload a forecast as current weather');
  assert.deepEqual(fixture.calls, [fixture.slots[3]], 'reuse the existing pure projection rather than remounting the widget');
});

test('shell projects the committed forecast with the current scene time', async () => {
  const h = await shellContextHarness();
  const entry = await harness('header-dropdown.mjs');
  const { host, data } = contextHost(entry.project);
  const { presentation, geoState } = currentScene();
  const committed = structuredClone(data);
  committed.forecast.forecastday[4].day.condition.text = 'Committed forecast';
  Object.assign(host.__weatherWidgetInstance, {
    getState() { assert.fail('the scene already has the committed weather payload'); },
    getForecastSlots(payload, timeMs) {
      assert.equal(payload, committed);
      assert.equal(timeMs, geoState.timeMs);
      return buildForecastSlots(payload, timeMs);
    },
    getForecastWeather(payload, selected) {
      assert.equal(payload, committed);
      assert.equal(selected.day.condition.text, 'Committed forecast');
      return entry.project(payload, selected);
    },
  });

  const context = h.context(host, presentation, geoState, committed);
  assert.equal(context.forecast, true);
  assert.equal(context.selected.day.condition.text, 'Committed forecast');
  assert.equal(context.geoState.timeMs, geoState.timeMs);
});

test('Now, disabled, missing and invalid forecast contexts retain original presentation and geo identities', async () => {
  const h = await shellContextHarness();
  const entry = await harness('header-dropdown.mjs');
  const cases = [
    { label: 'Now', options: { date: null } },
    { label: 'disabled slot', options: { disabled: true } },
    { label: 'unavailable forecast', alter: fixture => { fixture.slots[3].available = false; } },
    { label: 'missing date', options: { date: '2026-11-09' } },
    { label: 'missing mounted projection', alter: fixture => { delete fixture.host.__weatherWidgetInstance.getForecastWeather; } },
    { label: 'missing mounted scene helper', alter: fixture => { delete fixture.host.__weatherWidgetInstance.getForecastSceneContext; } },
    { label: 'projection returned current', alter: fixture => { fixture.host.__weatherWidgetInstance.getForecastWeather = () => fixture.data; } },
    { label: 'invalid timezone', alter: fixture => { fixture.host.timeZone = 'Invalid/Timezone'; } },
    { label: 'invalid date', alter: fixture => {
      fixture.active.dataset.forecastDate = '2026-02-30';
      fixture.slots.push({ ...fixture.slots[3], date: '2026-02-30' });
    } },
  ];
  for (const { label, options, alter } of cases) {
    const fixture = contextHost(entry.project, options);
    alter?.(fixture);
    const { presentation, geoState } = currentScene();
    const context = h.context(fixture.host, presentation, geoState);
    assert.equal(context.forecast, false, label);
    assert.equal(context.selected, undefined, label);
    assert.equal(context.presentation, presentation, label);
    assert.equal(context.geoState, geoState, label);
    assert.deepEqual(fixture.data, fixture.original, label);
  }
});

test('shared forecast scene helper validates its representative time and preserves the original scene on unavailable input', () => {
  const { presentation, geoState } = currentScene();
  const original = structuredClone({ presentation, geoState });
  for (const [projected, date, timeZone] of [
    [null, '2026-11-07', 'Europe/Berlin'],
    [undefined, '2026-11-07', 'Europe/Berlin'],
    [{ current: { is_day: 1 } }, '2026-02-30', 'Europe/Berlin'],
    [{ current: { is_day: 1 } }, '2026-11-07', 'Invalid/Timezone'],
  ]) {
    const context = buildForecastSceneContext(projected, date, presentation, geoState, timeZone);
    assert.equal(context.forecast, false);
    assert.equal(context.presentation, presentation);
    assert.equal(context.geoState, geoState);
  }
  for (const isDay of [1, 0]) {
    const projected = { current: { is_day: isDay } };
    const context = buildForecastSceneContext(projected, '2026-11-07', presentation, geoState, 'Europe/Berlin');
    assert.equal(context.forecast, true);
    assert.equal(context.presentation.dominantKind, isDay ? 'sun' : 'moon');
    assert.equal(context.presentation.sun.active, isDay === 1);
    assert.equal(context.presentation.sun.opacity, isDay);
    assert.equal(context.presentation.moon.active, isDay === 0);
    assert.equal(context.presentation.moon.opacity, 1 - isDay);
    assert.equal(context.presentation.sun.timeline, presentation.sun.timeline);
    assert.equal(context.presentation.moon.dropdownLayout, presentation.moon.dropdownLayout);
    assert.equal(context.geoState.timeMs, geoState.timeMs);
    assert.equal(context.geoState.appearanceTimeMs, Date.parse('2026-11-07T11:00:00Z'));
    assert.deepEqual(projected, { current: { is_day: isDay } });
  }
  assert.deepEqual({ presentation, geoState }, original);
});

test('forecast noon resolves local calendar dates through DST, leap days and UTC year rollover', async () => {
  const fixtures = [
    ['Europe/Berlin', '2026-11-04', '2026-11-04T11:00:00Z'],
    ['Europe/Berlin', '2026-07-15', '2026-07-15T10:00:00Z'],
    ['Europe/Berlin', '2026-03-28', '2026-03-28T11:00:00Z'],
    ['Europe/Berlin', '2026-03-29', '2026-03-29T10:00:00Z'],
    ['Europe/Berlin', '2026-10-24', '2026-10-24T10:00:00Z'],
    ['Europe/Berlin', '2026-10-25', '2026-10-25T11:00:00Z'],
    ['Europe/Berlin', '2026-12-31', '2026-12-31T11:00:00Z'],
    ['Europe/Berlin', '2027-01-01', '2027-01-01T11:00:00Z'],
    ['Europe/Berlin', '2028-02-29', '2028-02-29T11:00:00Z'],
    ['Pacific/Kiritimati', '2027-01-01', '2026-12-31T22:00:00Z'],
    ['Asia/Kathmandu', '2026-11-04', '2026-11-04T06:15:00Z'],
    ['Asia/Tokyo', '2026-11-04', '2026-11-04T03:00:00Z'],
    ['Asia/Kolkata', '2026-11-04', '2026-11-04T06:30:00Z'],
    ['Australia/Sydney', '2026-11-04', '2026-11-04T01:00:00Z'],
    ['Pacific/Chatham', '2026-11-04', '2026-11-03T22:15:00Z'],
    ['Pacific/Pago_Pago', '2026-11-04', '2026-11-04T23:00:00Z'],
  ];
  const observedAt = Date.parse('2026-11-04T20:30:00Z');
  for (const [timeZone, date, expected] of fixtures) {
    assert.equal(resolveForecastNoonMs(date, timeZone), Date.parse(expected), `${timeZone} ${date}`);
    const meta = resolveForecastSceneMeta({ observedAt, cloudCover: 96 }, { date }, timeZone);
    assert.equal(meta.appearanceTimeMs, Date.parse(expected), `${timeZone} ${date}`);
    assert.equal(meta.observedAt, observedAt);
    assert.equal(meta.cloudCover, null);
  }
  for (const date of [null, undefined, '', '2026-2-03', '2026-02-29', '2026-02-30', '2026-13-01', '2026-11-04T12:00:00Z']) {
    assert.equal(resolveForecastNoonMs(date, 'Europe/Berlin'), null, String(date));
  }
  assert.equal(resolveForecastNoonMs('2026-11-04', 'Invalid/Timezone'), null);
  const unknownZone = resolveForecastSceneMeta({ observedAt }, { date: '2026-11-04' }, 'Invalid/Timezone');
  assert.equal(unknownZone.appearanceTimeMs, null);
  assert.equal(unknownZone.observedAt, observedAt);
  for (const zone of [undefined, null, '', ' ', false, 0]) assert.equal(resolveForecastNoonMs('2026-11-04', zone), null, `missing zone ${String(zone)} cannot use the browser timezone`);
});

async function solarContextHarness() {
  const source = await readFile(new URL('../assets/js/header-weather-sun-scene.js', import.meta.url), 'utf8');
  const math = sourceBlock(source, 'const TAU = ', '\nfunction resolveSolarPixelRatio(').replace(/export /g, '');
  const state = sourceBlock(source, '  setGeoState(next) {', '\n  async init() {');
  const animation = sourceBlock(source, '  updateAnimation(', '\n  renderFrame() {');
  let tick = 0;
  const api = new Function('THREE', 'solarPosition', 'performance', `${math}\nclass SolarContext { ${state}\n${animation} }
    return { Scene: SolarContext, elevation: solarElevationDegrees, color: solarColorForElevation,
      surfaceColor: solarSurfaceColorForElevation, angle: solarRotationAngle, epoch: SOLAR_MODEL_EPOCH_MS };`)(
    { MathUtils: { degToRad: degrees => degrees * Math.PI / 180 } }, solarPosition, { now: () => tick }
  );
  api.finishBlend = () => { tick += 1200; };
  return api;
}

function solarScene(h, options) {
  const scene = Object.create(h.Scene.prototype);
  const color = { r: 1, g: 1, b: 1 };
  Object.defineProperty(color, 'setRGB', { value(r, g, b) { Object.assign(this, { r, g, b }); return this; } });
  const sharedColor = { value: color };
  Object.assign(scene, {
    options, geoState: {}, sunMesh: { rotation: { y: 0 } },
    solarDaysUniform: { value: 0 },
    solarColorUniform: sharedColor,
    solarSurfaceColorUniform: sharedColor,
    prominenceStates: [{}, {}, {}], prominenceUniform: { value: new Float32Array(12) },
    updateOpticalGeometry() {},
    solarSpotStrengthUniform: { value: 0 }, ghostStrengthUniform: { value: 0 },
    flareMesh: { material: { uniforms: { uTime: { value: 0 } } } },
  });
  scene.setGeoState(options.geoState);
  return scene;
}

test('forecast noon controls colour and lens reflections while rotation and flare animation keep advancing on live UTC', async () => {
  const h = await solarContextHarness();
  let liveUtc = Date.parse('2026-11-04T21:39:00Z');
  const appearanceTimeMs = Date.parse('2026-11-07T11:00:00Z');
  const geoState = { latitude: 51.2, longitude: 6.8, timeMs: liveUtc, sunTransmission: 1 };
  const appearances = [];
  const scene = solarScene(h, { getTimeMs: () => liveUtc, geoState: { ...geoState, appearanceTimeMs },
    onAppearanceChange: appearance => appearances.push(appearance) });
  const preview = solarScene(h, { getTimeMs: () => liveUtc, geoState });
  const expectedElevation = h.elevation(appearanceTimeMs, geoState.latitude, geoState.longitude);
  const liveElevation = () => h.elevation(liveUtc, geoState.latitude, geoState.longitude);
  const assertLiveMotion = () => {
    assert.equal(scene.sunMesh.rotation.y, h.angle(liveUtc));
    assert.equal(scene.solarDaysUniform.value, (liveUtc - h.epoch) / 86400000);
    assert.equal(scene.flareMesh.material.uniforms.uTime.value, ((liveUtc % 86400000) + 86400000) % 86400000 / 1000);
  };
  scene.updateAnimation(scene.getTimeMs());
  preview.updateAnimation(preview.getTimeMs());
  assert.ok(expectedElevation > 12 && liveElevation() < 0, 'the fixture must distinguish forecast daytime from the actual night');
  assertLiveMotion();
  assert.ok(scene.ghostStrengthUniform.value > 0 && scene.ghostStrengthUniform.value <= .075);
  assert.equal(preview.ghostStrengthUniform.value, 0, 'night stays dark while previewing clear daytime');
  assert.equal(scene.solarColorUniform, scene.solarSurfaceColorUniform, 'rays and photosphere use the same calibrated current palette');
  assert.deepEqual(scene.solarColorUniform.value, h.surfaceColor(expectedElevation));
  assert.deepEqual(scene.solarSurfaceColorUniform.value, h.surfaceColor(expectedElevation));
  assert.deepEqual(preview.solarColorUniform.value, h.surfaceColor(liveElevation()), 'the current preview keeps its live phase');
  assert.notDeepEqual(scene.solarColorUniform.value, preview.solarColorUniform.value);
  assert.equal(appearances.at(-1).elevationDeg, expectedElevation);
  const expectedGlow = Object.values(h.surfaceColor(expectedElevation)).map(channel => Math.round(255 *
    (channel <= .0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - .055))).join(' ');
  assert.equal(appearances.at(-1).glowRgb, expectedGlow, 'CSS glow follows the same representative daylight palette as the photosphere');
  const blue = h.surfaceColor(expectedElevation).b;
  const srgbBlue = blue <= .0031308 ? blue * 12.92 : 1.055 * blue ** (1 / 2.4) - .055;
  const recoveryWarmth = Math.max(0, Math.min(1, (1 - srgbBlue) / .93));
  assert.equal(Number(appearances.at(-1).recoveryFilter.match(/sepia\(([\d.]+)\)/)[1]), Number(recoveryWarmth.toFixed(3)), 'forecast recovery uses the same calibrated cream daylight as its actual surface');
  const firstRotation = scene.sunMesh.rotation.y;
  const firstFlareTime = scene.flareMesh.material.uniforms.uTime.value;
  const colorUniform = scene.solarColorUniform;
  const surfaceUniform = scene.solarSurfaceColorUniform;
  liveUtc += 20000;
  scene.updateAnimation(scene.getTimeMs());
  assertLiveMotion();
  assert.notEqual(scene.sunMesh.rotation.y, firstRotation);
  assert.equal(scene.flareMesh.material.uniforms.uTime.value, firstFlareTime + 20, 'forecast selection must not freeze optical animation');
  assert.deepEqual(scene.solarColorUniform.value, h.surfaceColor(expectedElevation));
  assert.equal(scene.solarColorUniform, colorUniform);
  assert.equal(scene.solarSurfaceColorUniform, surfaceUniform);
  scene.setGeoState(geoState);
  assert.equal(scene.geoState.appearanceTimeMs, null, 'returning to Now must clear the previous daily appearance sample');
  h.finishBlend();
  scene.updateAnimation(scene.getTimeMs());
  assertLiveMotion();
  for (const channel of ['r', 'g', 'b']) {
    assert.ok(Math.abs(scene.solarColorUniform.value[channel] - h.surfaceColor(liveElevation())[channel]) < 1e-12,
      'the completed interpolation must settle to the live palette within floating-point arithmetic');
    assert.ok(Math.abs(scene.solarSurfaceColorUniform.value[channel] - h.surfaceColor(liveElevation())[channel]) < 1e-12);
  }
  assert.equal(appearances.at(-1).elevationDeg, liveElevation());
});

test('solar appearance override accepts epoch zero but clears invalid samples instead of retaining a previous forecast', async () => {
  const h = await solarContextHarness();
  const liveUtc = Date.parse('2026-11-04T21:39:00Z');
  const scene = solarScene(h, { getTimeMs: () => liveUtc, geoState: { latitude: 0, longitude: 0, appearanceTimeMs: 0 } });
  assert.equal(scene.geoState.appearanceTimeMs, 0);
  assert.deepEqual(scene.solarColorUniform.value, h.surfaceColor(h.elevation(0, 0, 0)));
  for (const invalid of [undefined, null, NaN, Infinity, String(liveUtc)]) {
    scene.setGeoState({ appearanceTimeMs: liveUtc + 43200000 });
    scene.setGeoState({ appearanceTimeMs: invalid });
    assert.equal(scene.geoState.appearanceTimeMs, null, String(invalid));
    h.finishBlend(); scene.updateAnimation(scene.getTimeMs());
    assert.deepEqual(scene.solarColorUniform.value, h.surfaceColor(h.elevation(liveUtc, 0, 0)), String(invalid));
  }
});

test('the first rain module load replays one latest update for each connected weather scene', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const declarations = sourceBlock(source, '  let headerWeatherRainIntegration;', '\n  function loadHeaderWeatherSolarClockModule(');
  const sync = sourceBlock(source, '  function syncHeaderWeatherRainLayer(', '\n  function updateHeaderWeatherSunSceneGeo(')
    .replace('import(/* webpackIgnore: true */ target.href)', 'loadModule(target.href)');
  let resolveModule;
  const loading = new Promise(resolve => { resolveModule = resolve; });
  const imports = [], updates = [];
  const syncLayer = new Function('loadModule', 'resolveHeaderWeatherSunSceneModuleUrl',
    `${declarations}\n${sync}\nreturn syncHeaderWeatherRainLayer;`)(
    url => { imports.push(url); return loading; },
    () => 'https://weather.test/assets/js/header-weather-sun-scene.js?v=fixture'
  );
  const compact = { isConnected: true }, expanded = { isConnected: true }, closed = { isConnected: true };
  syncLayer(compact, { weather: 'initial' });
  syncLayer(expanded, { forecast: 'earlier day' });
  syncLayer(compact, { weather: 'latest weather' });
  syncLayer(expanded, { forecast: 'selected day' });
  syncLayer(closed, { forecast: 'closed panel' });
  closed.isConnected = false;
  assert.equal(imports.length, 1);
  assert.match(imports[0], /header-weather-rain-integration\.js\?v=fixture/);
  assert.deepEqual(updates, []);

  resolveModule({ syncHeaderWeatherRain: (region, options) => updates.push([region, options]) });
  await loading;
  assert.deepEqual(updates, [
    [compact, { weather: 'latest weather' }],
    [expanded, { forecast: 'selected day' }],
  ]);
});

test('compact and selected forecast precipitation can synchronize without an astronomy clock or coordinates', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const blocks = [
    sourceBlock(source, '  function syncHeaderWeatherPrecipitation(', '\n  function updateHeaderWeatherSunSceneGeo('),
    sourceBlock(source, '  function syncHeaderWeatherCachedOrbPhase(', '\n  function syncHeaderWeatherSatelliteClouds('),
  ];
  const updates = [], preview = {}, hero = {};
  const weather = { current: { condition: { text: 'Light rain' } } };
  const selected = { day: { condition: { text: 'Heavy rain' } } };
  const dropdown = { hasAttribute: () => true, querySelector: () => hero };
  const host = {
    isConnected: true,
    dataset: { weatherMounted: 'true', weatherExpanded: 'true' },
    hasAttribute: () => false,
    __weatherWidgetInstance: { getState: () => ({ weather }) },
    shadowRoot: { querySelector: selector => ({
      '.weather-header-preview': preview,
      '.weather-header-dropdown': dropdown,
      '.weather-header-trigger': { getAttribute: () => 'true' },
    })[selector] },
  };
  const syncCached = new Function('window', 'getHeaderWeatherNowMs', 'resolveHeaderWeatherSelectedForecast',
    'syncHeaderWeatherRainLayer', `${blocks.join('\n')}\nreturn syncHeaderWeatherCachedOrbPhase;`)(
    { innerWidth: 390 }, () => 123,
    (...args) => { assert.deepEqual(args, [host, weather, 123]); return selected; },
    (region, options) => updates.push([region, options])
  );
  assert.equal(syncCached(host), false, 'astronomy remains unavailable');
  assert.deepEqual(updates, [
    [preview, { host: null, weather }],
    [hero, { host: null, weather, forecast: selected }],
  ]);

  dropdown.hasAttribute = () => false;
  updates.length = 0;
  syncCached(host);
  assert.deepEqual(updates, [], 'mobile curtain retains the previous frame until the panel settles');
});

test('forecast period controls expose both temperatures as independently operable sibling buttons', () => {
  const jsx = (type, props, key) => ({ type, props, key });
  const calls = [];
  const slot = { date: '2026-12-03', available: true, day: {
    maxtemp_c: 8, mintemp_c: -2, condition: { code: 1009, text: 'Overcast' },
    periods: { night: { temp_c: -1.6, condition: { code: 1183, text: 'Light rain' } } },
  } };
  const makeTile = value => renderWeatherForecastTile({ jsx, jsxs: jsx }, {
    slot: value, weekday: 'четверг', locale: 'ru', period: 'night', active: true, artVisible: true,
    condition: 'Дождь', onToggle: () => calls.push('details'), onPeriodChange: period => calls.push(period),
  });
  const tile = makeTile(slot);
  const [detail, options] = tile.props.children;
  assert.equal(tile.props['aria-label'], 'Четверг');
  assert.equal(detail.type, 'button');
  assert.equal(detail.props['data-forecast-period'], 'night');
  assert.equal(detail.props['data-forecast-weather'], 'rain');
  assert.ok(detail.props.children.every(child => child.type !== 'button'));
  const [day, night] = options.props.children;
  assert.equal(day.props['aria-label'], 'День, 8°C');
  assert.equal(night.props['aria-label'], 'Ночь, -2°C');
  assert.equal(day.props['aria-pressed'], false);
  assert.equal(night.props['aria-pressed'], true);
  day.props.onClick();
  night.props.onClick();
  detail.props.onClick();
  assert.deepEqual(calls, ['day', 'night', 'details']);
  const unavailable = makeTile({ date: slot.date, available: false });
  assert.equal(unavailable.props.children[0].props.disabled, true);
  assert.ok(unavailable.props.children[1].props.children.every(button => button.props.disabled && !button.props['aria-pressed']));
});

test('night projection uses the same local calendar date and measured period when available', () => {
  const data = weather();
  const original = {
    ...buildForecastSlots(data, Date.parse('2026-11-04T21:39:00Z'))[3],
    day: {
      maxtemp_c: 9, mintemp_c: 1, totalprecip_mm: 12, cloud: 100, cloud_cover: 95, avgcloud: 83,
      weatherCode: 85, precipitationKind: 'mixed', condition: { code: 1009, text: 'Overcast' },
      periods: { night: { temp_c: 2, temp_f: 35.6, condition: { code: 1000, text: 'Clear' }, avgcloud: 4 } },
    },
  };
  const snapshot = structuredClone(original);
  const day = forecastSlotForPeriod(original, 'day');
  const night = forecastSlotForPeriod(original, 'night');
  assert.equal(day.day.temp_c, 9);
  assert.equal(day.day.totalprecip_mm, 12);
  assert.equal(resolveForecastCloudCover(day), 100);
  assert.equal(night.day.temp_c, 2);
  assert.equal(night.day.condition.code, 1000);
  assert.equal(night.day.weatherCode, 1000);
  assert.equal(night.day.precipitationKind, null);
  assert.equal(night.day.totalprecip_mm, null, 'the daily sum does not become a night value');
  assert.equal(forecastSlotForPeriod({ ...original, day: { ...original.day, periods: {} } }, 'night').day.temp_c, 1);
  assert.deepEqual(original, snapshot);
  const meta = resolveForecastSceneMeta(data.weatherMeta, night, 'Europe/Berlin');
  assert.equal(meta.appearanceTimeMs, Date.parse('2026-11-07T23:00:00Z'));
  assert.equal(meta.cloudCover, 4);
  const projected = { current: { is_day: 0 }, weatherMeta: meta };
  const context = buildForecastSceneContext(projected, night.date, {}, {}, 'Europe/Berlin');
  assert.equal(context.geoState.appearanceTimeMs, meta.appearanceTimeMs);
  assert.equal(context.presentation.moon.active, true);
  assert.equal(context.presentation.sun.active, false);
  assert.equal(buildForecastSceneContext(projected, night.date, {}, {}, 'Invalid/Timezone').forecast, false);
});

test('forecast preserves supplied half-hour instants across repeated local hours and leaves gaps unfilled', async () => {
  const firstTime = Date.parse('2026-10-25T00:00:00Z');
  const halfTime = Date.parse('2026-10-25T00:30:00Z');
  const repeatedTime = Date.parse('2026-10-25T01:00:00Z');
  const missingHalfTime = Date.parse('2026-10-25T01:30:00Z');
  const laterTime = Date.parse('2026-10-25T06:00:00Z');
  const later = { appearanceTimeMs: laterTime, temp_c: 10, is_day: 1, condition: { code: 1000, text: 'Clear' } };
  const repeated = {
    appearanceTimeMs: repeatedTime, time: '2026-10-25 02:00', temp_c: 6, is_day: 0,
    humidity: 84, wind_kph: 12, cloud: 91, precip_mm: 2, precipitationRateMmPerHour: 2,
    precipitationKind: 'rain', condition: { code: 1183, text: 'Rain' },
  };
  const halfHour = { ...repeated, appearanceTimeMs: halfTime, time: '2026-10-25 02:30', temp_c: 8.5 };
  const entries = buildForecastHourEntries([{
    date: '2026-10-25', available: true,
    hour: [later, repeated, halfHour, { ...repeated, appearanceTimeMs: undefined, time_epoch: firstTime / 1000 }, repeated],
  }]);
  assert.deepEqual(entries.map(hour => hour.timeMs), [firstTime, halfTime, repeatedTime, laterTime]);
  assert.deepEqual(entries.slice(0, 3).map(hour => formatWeatherForecastHour(hour, 'ru', 'Europe/Berlin')), ['02:00', '02:30', '02:00']);
  assert.equal(formatWeatherForecastHour(entries[0], 'en', 'Asia/Kolkata'), '05:30', 'an hourly UTC sample can also fall on a local half hour');
  assert.equal(forecastSlotForHour(entries, missingHalfTime), null);
  assert.equal(forecastSlotForHour(entries, repeatedTime + 3600000), null);
  const selectedHalf = forecastSlotForHour(entries, halfTime);
  assert.equal(selectedHalf.day.temp_c, 8.5);
  const selected = forecastSlotForHour(entries, repeatedTime);
  assert.equal(selected.period, 'night');
  assert.equal(selected.day.temp_c, 6);
  assert.equal(selected.day.avghumidity, 84);
  assert.equal(selected.day.totalprecip_mm, 2);

  for (const filename of filenames) {
    const h = await harness(filename);
    const source = weather();
    const projected = h.project(source, selected);
    assert.equal(projected.weatherMeta.appearanceTimeMs, repeatedTime);
    assert.equal(projected.weatherMeta.precipitationRateMmPerHour, 2);
    assert.equal(projected.current.condition.text, 'Rain');
    assert.equal(projected.current.wind_kph, 12);
    assert.equal(h.project(source, selectedHalf).current.temp_c, 8.5);
    assert.equal(buildForecastSceneContext(projected, selected.date, {}, {}, 'Europe/Berlin').geoState.appearanceTimeMs, repeatedTime);
    const { title, condition } = h.render(source, selected, 'ru');
    assert.match(text(title.props.children[2]), /· 02:00$/u);
    assert.equal(condition.props.children[1].props.hidden, true, 'a forecast hour is not a new weather observation');
    const halfView = h.render(source, selectedHalf, 'ru');
    assert.equal(halfView.title.props.children[1].props.children, source.location.name);
    assert.match(text(halfView.title.props.children[2]), /· 02:30$/u);
    assert.equal(halfView.condition.props.children[1].props.hidden, true);
    const currentView = h.render(source, null, 'ru');
    assert.equal(source.current.temp_c, 7);
    assert.equal(currentView.condition.props.children[0].props.children, 'Current clear');
    assert.equal(text(currentView.condition.props.children[1]), `${h.copy.ru.updated}: 21:30`);
  }
});

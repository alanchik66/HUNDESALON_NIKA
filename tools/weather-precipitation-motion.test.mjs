import assert from 'node:assert/strict';
import test from 'node:test';
import { snowObscuration, snowPerspective } from '../assets/js/weather-snowfield.js';
import {
  normalizePrecipitationWind, precipitationFallTrack, precipitationTerminalMps, projectPrecipitationTrack, samplePrecipitationVelocity,
  rainExposureSeconds, reducedRainSpeedRatio, blizzardFlakes, blizzardFlakeScale, blizzardGrainSize, prepareSnowGusts, sampleSnowGust, hailSizeMm, hailParticleDiameter, hailScreenDiameter,
  dryFlakes, wetFlakes, snowSize, snowTumble, snowPrecipitationProfile,
} from '../assets/js/weather-precipitation-motion.js';
import { renderWeatherSceneFallback, forecastSlotForPeriod, forecastTileSceneProps, resolveForecastSceneMeta } from '../3d-weather-codrops-main/src/weather-lifecycle.mjs';

const drop = { kind: 'rain', mass: .55, phase: 0 };
const windFrom = directionDegrees => normalizePrecipitationWind({ speedKph: 36, directionDegrees });

test('liquid exposure remains independent of the frame interval', () => {
  assert.equal(rainExposureSeconds(0), .018);
  assert.ok(Math.abs(rainExposureSeconds(.5) - .021) < 1e-10);
  assert.ok(Math.abs(rainExposureSeconds(1) - .024) < 1e-10);
});

test('liquid flight timing matches the rendered velocity and leaves wind and ice alone', () => {
  const west = windFrom(270);
  for (const [kind, still] of [['drizzle', 1.5], ['rain', 5.75], ['rain-shower', 7], ['heavy-rain', 7.95], ['freezing-rain', 4.25]]) {
    const particle = { kind, mass: .5, phase: 0 };
    const speed = precipitationTerminalMps(kind);
    const sample = samplePrecipitationVelocity(west, 0, particle);
    assert.ok(Math.abs(speed - still) < 1e-10);
    assert.ok(Math.abs(speed * reducedRainSpeedRatio - still * .72) < 1e-10);
    assert.equal(sample.fallMps, speed);
    assert.equal(sample.crossMps, 10);
    const track = precipitationFallTrack(west, particle, 2 / speed);
    assert.ok(Math.abs(track.at(-1).fall - 1) < 1e-10, 'still-air speed matches the projected path');
    const suspended = normalizePrecipitationWind({ verticalMps: still });
    assert.ok(Math.abs(samplePrecipitationVelocity(suspended, 0, particle).fallMps) < 1e-10);
  }
  for (const [kind, still] of [['snow', 1.1], ['wet-snow', 2], ['hail', 4.1 + .48 * (hailParticleDiameter(null, .5) - 5)]]) {
    assert.ok(Math.abs(precipitationTerminalMps(kind) - still) < 1e-10);
    assert.equal(samplePrecipitationVelocity(west, 0, { kind }).fallMps, precipitationTerminalMps(kind));
  }
});

test('wind from west moves right, east moves left and north brings particles closer', () => {
  const sample = degrees => samplePrecipitationVelocity(windFrom(degrees), 0, drop);
  assert.ok(sample(270).crossMps > 9);
  assert.ok(sample(90).crossMps < -9);
  assert.ok(sample(0).depthMps > 9);
  assert.ok(sample(180).depthMps < -9);
  assert.ok(Math.abs(sample(0).crossMps) < .001 && Math.abs(sample(180).crossMps) < .001);
  for (const degrees of [0, 90, 180, 270]) assert.ok(sample(degrees).fallMps > 0);
  const arctic = normalizePrecipitationWind({ speedKph: 36, directionDegrees: null });
  assert.equal(arctic.cross, 0);
  assert.equal(arctic.toward, 0);
});

test('only site pressure and a matching temperature adjust terminal speed', () => {
  const local = normalizePrecipitationWind({ surfacePressure: 800, temperatureC: 5 });
  const expected = Math.sqrt(1.225 / (80000 / (287.05 * 278.15)));
  const msl = normalizePrecipitationWind({ pressureMsl: 800, pressure_mb: 800, temperatureC: 5 });
  for (const kind of ['drizzle', 'rain', 'snow', 'wet-snow', 'hail']) {
    const base = precipitationTerminalMps(kind);
    assert.ok(Math.abs(precipitationTerminalMps(kind, .5, local) - base * expected) < 1e-10);
    assert.equal(samplePrecipitationVelocity(msl, 0, { kind }).fallMps, base);
    const track = precipitationFallTrack(local, { kind }, .25);
    assert.ok(Math.abs(track.at(-1).fall - 1) < 1e-10, 'the flight time applies density only once');
  }
  for (const value of [null, '', NaN, false, 0, -12, 101325]) {
    assert.equal(normalizePrecipitationWind({ surfacePressure: value, temperatureC: 0 }).terminalScale, 1);
  }
  assert.equal(normalizePrecipitationWind({ surfacePressure: 800 }).terminalScale, 1);
  assert.notEqual(normalizePrecipitationWind({ surfacePressure: 800, temperatureC: 0 }).terminalScale, 1);
});

test('gusts strengthen horizontal flow without fabricating a vertical wind', () => {
  const snow = { ...drop, kind: 'fluffy-snow' };
  const steady = normalizePrecipitationWind({ speedKph: 12, directionDegrees: 270 });
  const gusty = normalizePrecipitationWind({ speedKph: 12, gustKph: 68, directionDegrees: 270 });
  let strongest = 0;
  for (let step = 0; step < 100; step += 1) {
    const time = step * .14;
    const gust = samplePrecipitationVelocity(gusty, time, snow);
    const baseline = samplePrecipitationVelocity(steady, time, snow);
    assert.ok(gust.crossMps >= baseline.crossMps);
    assert.ok(gust.fallMps > 0);
    assert.equal(gust.fallMps, baseline.fallMps);
    strongest = Math.max(strongest, gust.crossMps - baseline.crossMps);
  }
  assert.ok(strongest > 8);
  assert.equal(gusty.verticalMps, null);
});

test('reported vertical velocity permits a pause or ascent independently of the compass bearing', () => {
  const risingAir = normalizePrecipitationWind({ speedKph: 16, directionDegrees: 90, verticalMps: 10 });
  const sinkingAir = normalizePrecipitationWind({ speedKph: 16, directionDegrees: 90, verticalMps: -5 });
  const rising = samplePrecipitationVelocity(risingAir, 0, drop);
  assert.ok(rising.crossMps < 0 && rising.fallMps < 0);
  assert.ok(samplePrecipitationVelocity(sinkingAir, 0, drop).fallMps > rising.fallMps);
});

test('light crystals, dense aggregates, wet snow and solid ice fall at distinct speeds', () => {
  const calm = normalizePrecipitationWind();
  const kinds = ['fluffy-snow', 'snow', 'heavy-snow', 'wet-snow', 'hail'];
  const falls = kinds.map(kind => samplePrecipitationVelocity(calm, 1, { ...drop, kind }).fallMps);
  for (let index = 1; index < falls.length; index += 1) assert.ok(falls[index] > falls[index - 1]);
  assert.equal(snowPrecipitationProfile({ code: 1225 }), 'heavy-snow');
  assert.equal(snowPrecipitationProfile({ text: 'мокрый снег' }), 'wet-snow');
  assert.equal(snowPrecipitationProfile({ code: 1117 }), 'blizzard');
});

test('hail size is independent of storm intensity, wind and liquid rate', () => {
  for (const weatherCode of [89, 90, 96, 99]) {
    const day = { weatherCode, gust_kph: 82, precipitationRateMmPerHour: 24 };
    assert.equal(hailSizeMm(day), null);
    const props = extra => forecastTileSceneProps({ available: true, day: { ...day, ...extra } });
    assert.equal(props({})['data-forecast-hail-mm'], undefined);
    assert.equal(props({ hailDiameterMm: 35 })['data-forecast-hail-mm'], 35);
  }
  assert.equal(hailSizeMm({ condition: { text: 'Гроза с крупным градом' } }), 25);
  assert.equal(hailSizeMm({ hailSizeMm: '10', largeHail: true }), 10);
  assert.equal(hailSizeMm({ hailSizeMm: -10 }), null);
  const diameters = [0, .25, .5, .75, 1].map(mass => hailParticleDiameter(null, mass));
  assert.equal(diameters[0], 5);
  assert.equal(diameters.at(-1), 10);
  assert.ok(hailScreenDiameter(diameters.at(-1), 1) < 2.4);
  assert.ok(hailParticleDiameter(35, .5) < 12);
  assert.equal(hailParticleDiameter(35, 1), 35);
  assert.ok(hailScreenDiameter(35, 1) > hailScreenDiameter(10, 1) * 2);
  const wind = windFrom(270);
  let previous = 0;
  for (const hailMm of [...diameters, 20, 35, 50, 90]) {
    const stone = { kind: 'hail', mass: .5, hailMm };
    const velocity = samplePrecipitationVelocity(wind, 2, stone);
    assert.ok(velocity.fallMps > previous);
    assert.equal(velocity.fallMps, precipitationTerminalMps('hail', .5, wind, hailMm));
    assert.ok(Math.abs(precipitationFallTrack(wind, stone, .2).at(-1).fall - 1) < 1e-10);
    previous = velocity.fallMps;
  }
});

test('blizzard perspective separates the cloud deck, suspended snow and nearby ridges', () => {
  for (const [width, height] of [[160, 81], [417, 159], [358, 706], [518, 556], [800, 448]]) {
    const { horizon, ceiling, relief } = snowPerspective(width, height);
    assert.ok(horizon - ceiling >= .22 && horizon < .9);
    assert.ok(relief <= width * .52 && relief <= height * .56);
    assert.ok(1 - relief * .55 / height > horizon, 'even the furthest relief is below the horizon');
  }
});

test('heavier blowing snow reduces scene contrast, preserving zero and missing visibility as different inputs', () => {
  const wind = windFrom(270);
  const low = snowObscuration(.17, 3.8, wind);
  const good = snowObscuration(2.2, 3.8, wind);
  assert.ok(low > good && low <= 1 && good > 0);
  assert.ok(snowObscuration(0, 0, wind) > snowObscuration(null, 0, wind));
  assert.equal(snowObscuration(null, null, wind), snowObscuration(-1, NaN, wind));
  assert.ok(snowObscuration(1, 5, wind) > snowObscuration(1, .2, wind));
  assert.ok(snowObscuration(1, 0, wind) > snowObscuration(1, 0, normalizePrecipitationWind()));
});

test('blizzard visibility uses the selected snowfall rate without borrowing the live rate or accumulation', () => {
  const project = selected => resolveForecastSceneMeta({ precipitationRateMmPerHour: 11 }, selected, 'Europe/Berlin');
  const day = { weatherCode: 75, precipitationKind: 'blizzard', totalprecip_mm: 25 };
  assert.equal(project({ day }).precipitationRateMmPerHour, null);
  assert.equal(project({ day: { ...day, precipitationRateMmPerHour: 0 } }).precipitationRateMmPerHour, 0);
  assert.equal(project({ day: { ...day, precipitationRateMmPerHour: 1.7 } }).precipitationRateMmPerHour, 1.7);
  assert.equal(project({ day, forecastHour: { ...day, precipitationRateMmPerHour: .8 } }).precipitationRateMmPerHour, .8);
});

test('projected precipitation belongs to the selected period, not the daily maximum', () => {
  const ordinary = { weatherCode: 96, condition: { text: 'Thunderstorm with hail' } };
  const slot = { available: true, date: '2026-12-17', day: {
    ...ordinary, largeHail: true, hailSizeMm: 40,
    periods: { day: { ...ordinary, hailDiameterMm: 35 }, night: ordinary },
  } };
  const day = forecastSlotForPeriod(slot, 'day'), night = forecastSlotForPeriod(slot, 'night');
  const project = selected => resolveForecastSceneMeta({ hailDiameterMm: 60 }, selected, 'Europe/Berlin');
  assert.equal(project(day).hailDiameterMm, 35);
  assert.equal(project(night).hailDiameterMm, undefined);
  assert.equal(forecastTileSceneProps(night)['data-forecast-hail-mm'], undefined);
  assert.equal(project({ day: { weatherCode: 75 } }).precipitationKind, 'heavy-snow');
  assert.equal(project({ day: { weatherCode: 75, precipitationKind: 'blizzard' } }).precipitationKind, 'blizzard');
});

test('blowing snow has distinct wind-worn silhouettes and more small grains than large ones', () => {
  const paths = new Set(blizzardFlakes.map(f => f.path));
  assert.equal(paths.size, blizzardFlakes.length);
  assert.ok(paths.size >= 8);
  for (const { path, clip } of blizzardFlakes) {
    assert.match(path, /^M[-.0-9 ]+(?:Q[-.0-9 ]+)+Z$/);
    assert.ok(path.match(/-?\d+\.\d+/g).every(value => Math.abs(Number(value)) < 2.2));
    assert.match(clip, /^polygon\([0-9%, ]+\)$/);
  }
  assert.ok(blizzardGrainSize(.5) < (blizzardGrainSize(0) + blizzardGrainSize(1)) / 2);
});

test('blizzard tumbling follows the individual phase without reversing steady settling', () => {
  const wind = windFrom(270);
  const flake = { kind: 'blizzard', mass: .25, phase: .8 };
  const speeds = Array.from({ length: 60 }, (_, i) => samplePrecipitationVelocity(wind, i / 30, flake).fallMps);
  assert.ok(Math.min(...speeds) > 0 && Math.max(...speeds) > Math.min(...speeds) * 1.2);
  assert.notEqual(speeds[0], samplePrecipitationVelocity(wind, 0, { ...flake, phase: 3 }).fallMps);
  assert.equal(speeds[30], samplePrecipitationVelocity(wind, 120 / 120, flake).fallMps);
});

test('blizzard recovery doubles coverage and playback with smaller crystals without changing heavy snow', () => {
  const effects = code => renderWeatherSceneFallback((type, props) => ({ type, props }), {
    layer: 'effects', weatherData: { current: { condition: { code }, wind_kph: 36, wind_degree: 270 } },
  }).props.children[0].props.children;
  const storm = effects(1117), heavy = effects(1225);
  assert.equal(storm.length, 2 * 34);
  assert.equal(heavy.length, 25);
  const first = storm[0].props.style;
  const mass = (1.8 - 1.4) / 1.6;
  const flight = 1.85 / precipitationTerminalMps('blizzard', mass, windFrom(270));
  assert.equal(first['--rain-duration'], Math.round(flight * 500) + 'ms');
  assert.ok(Number.parseFloat(first['--rain-size']) < 1.8 * 2.1 * .8);
  assert.ok(storm.every(({ props }) => props['data-crystal'] === 'grain'));
  assert.equal(new Set(storm.map(({ props }) => props.style['--snow-grain'])).size, blizzardFlakes.length);
  assert.equal(new Set(heavy.map(({ props }) => props.style['--snow-grain'])).size, dryFlakes.length);
  assert.equal(Number.parseFloat(heavy[0].props.style['--rain-size']), 1.8 * 1.8);
  assert.ok(storm.every(flake => flake.props['data-snow-gust'] === undefined), 'no second planar vortex in fallback CSS');
});

test('near-camera blizzard flakes stay within 3.6 CSS pixels even on the widest axis', () => {
  const bounds = { cameraZ: 5, radiusPerPixel: .001 };
  const flake = { mass: 1, spread: 1.16, z: 4.9 };
  for (const radius of [.038, .05]) {
    const size = blizzardFlakeScale(1, radius, flake, bounds);
    const diameter = size * radius * flake.spread / ((bounds.cameraZ - flake.z) * bounds.radiusPerPixel);
    assert.ok(Math.abs(diameter - 3.6) < 1e-8);
    assert.equal(blizzardFlakeScale(1, radius, { ...flake, z: 5 }, bounds), 0);
    const middle = blizzardFlakeScale(1, radius, { ...flake, z: -6 }, bounds);
    const projected = middle * radius * flake.spread / (11 * bounds.radiusPerPixel);
    assert.ok(Math.abs(projected - Math.min(3.6, .8 * radius * flake.spread / .011)) < 1e-8);
    assert.equal(blizzardFlakeScale(1, radius, { ...flake, z: -12 }, bounds), .8);
    assert.equal(blizzardFlakeScale(1, radius, flake, { radiusPerPixel: 0 }), .8);
  }
});

const gustsAt = (time, bearing = 270, aspect = 2, seed = 381, speedKph = 36) => {
  const wind = normalizePrecipitationWind({ speedKph, directionDegrees: bearing });
  const gusts = Array.from({ length: 7 }, () => ({}));
  return prepareSnowGusts(gusts, wind, time, aspect, snowPerspective(aspect, 1).horizon, seed);
};

test('blizzard gusts occupy several depths and stay broader than their lift', () => {
  for (const aspect of [.44, 1.8, 5]) {
    const { horizon } = snowPerspective(aspect, 1);
    const relief = 1 - horizon;
    const series = Array.from({ length: 100 }, (_, i) => gustsAt(i / 5, 270, aspect));
    const visible = gusts => gusts.filter(g => g.strength > .4 && g.x > 0 && g.x < aspect);
    assert.ok(series.some(frame => {
      const active = visible(frame);
      return active.length >= 4 && active.some(g => g.foot < horizon + relief * .18)
        && active.some(g => g.foot > horizon + relief * .52);
    }));
    for (const g of series.flatMap(visible)) {
      assert.ok(g.foot > horizon && g.foot < 1);
      assert.ok(g.width > 2.4 * g.height);
    }
    const heights = series.flatMap(visible).map(g => g.height);
    assert.ok(Math.max(...heights) > 2 * Math.min(...heights));
  }
});

test('gusts drift downwind in both axes, grow with wind and vanish in calm air', () => {
  assert.ok(gustsAt(0, 270, 2, 381, 0).every(g => g.strength === 0));
  for (const bearing of [0, 90, 180, 270]) {
    const start = gustsAt(1, bearing);
    const end = gustsAt(1.05, bearing);
    const weak = gustsAt(1, bearing, 2, 381, 4);
    let checked = 0;
    for (const [i, g] of start.entries()) {
      if (g.strength < .99 || end[i].strength < .99) continue;
      assert.ok(g.height > weak[i].height);
      if (bearing % 180) assert.ok((end[i].x - g.x) * (bearing === 270 ? 1 : -1) > 0);
      else assert.ok((end[i].foot - g.foot) * (bearing === 0 ? 1 : -1) > 0);
      checked++;
    }
    assert.ok(checked);
  }
});

test('individual gusts reappear in different places and re-seed only while invisible', () => {
  let prev = gustsAt(0);
  assert.deepEqual(prev, gustsAt(0));
  assert.notDeepEqual(prev, gustsAt(0, 270, 2, 382));
  const renewals = new Set();
  for (let frame = 1; frame <= 20 * 60; frame++) {
    const current = gustsAt(frame / 60);
    current.forEach((g, i) => {
      const last = prev[i];
      if (g.flow >= last.flow) return;
      assert.equal(last.strength + g.strength, 0);
      assert.notEqual(last.x, g.x);
      if (current.some(other => other.strength > .5)) renewals.add(i);
    });
    prev = current;
  }
  assert.equal(renewals.size, 7);
});

test('grains briefly curl back, settle and follow the same path at 30, 60 and 120 Hz', () => {
  const grain = { start: 0, rate: 1, loft: 1, phase: 0, offset: 0 };
  const crest = { ...gustsAt(1)[5], strength: 1, fold: 0 };
  const path = Array.from({ length: 101 }, (_, i) => sampleSnowGust({}, { ...crest, flow: i / 100 }, grain));
  assert.ok(path[0].y - Math.min(...path.map(p => p.y)) > crest.height * .6);
  assert.ok(path.some((p, i) => i && p.x < path[i - 1].x));
  assert.ok(path[97].x > path[2].x && path[97].y > path[55].y);
  assert.equal(path[0].alpha + path.at(-1).alpha, 0);
  let reference;
  for (const fps of [30, 60, 120]) {
    const trajectory = Array.from({ length: fps + 1 }, (_, i) =>
      sampleSnowGust({}, gustsAt(i / fps)[5], grain));
    const common = trajectory.filter((_, i) => i % (fps / 30) === 0);
    reference ??= common;
    assert.deepEqual(common, reference);
  }
});

test('explicit blizzard reports are recognized in all locales without reclassifying ordinary snow', () => {
  for (const day of [{ precipitationKind: 'blizzard' }, { weatherCode: 1117 },
    ...['Метель', 'Schneesturm', 'Хуртовина', 'Blizzard'].map(text => ({ condition: { text } }))]) {
    const props = forecastTileSceneProps({ available: true, day });
    assert.equal(props['data-forecast-weather'], 'snow');
    assert.equal(props['data-forecast-precipitation-form'], 'blizzard');
  }
  assert.equal(forecastTileSceneProps({ available: true, day: { weatherCode: 75, wind_kph: 55 } })['data-forecast-precipitation-form'], 'heavy-snow');
});

test('CSS paths reproduce the same crosswind, camera depth and fall sign', () => {
  const west = precipitationFallTrack(windFrom(270), drop, .8);
  const east = precipitationFallTrack(windFrom(90), drop, .8);
  assert.ok(west.every(leg => leg.cross > 0));
  assert.ok(east.every(leg => leg.cross < 0));
  assert.ok(Math.abs(west.at(-1).fall - 1) < 1e-10);
  assert.ok(precipitationFallTrack(windFrom(0), drop, .8).at(-1).depth > 0);
  assert.ok(precipitationFallTrack(windFrom(180), drop, .8).at(-1).depth < 0);
  assert.match(projectPrecipitationTrack(east).at(-1), /translate3d\(-/);
});

test('day and night use their own hourly bearings when daily data has no selected-period bearing', () => {
  const day = { condition: { code: 1183 }, wind_degree: 180, periods: {
    day: { gust_kph: 47, avgwind_kph: 17 }, night: { gust_kph: 32, avgwind_kph: 13 },
  } };
  const slot = { available: true, day, hour: [
    { is_day: 1, wind_degree: 260, wind_kph: 17 }, { is_day: 1, wind_degree: 280, wind_kph: 17 },
    { is_day: 0, wind_degree: 80, wind_kph: 13 }, { is_day: 0, wind_degree: 100, wind_kph: 13 },
  ] };
  const props = ['day', 'night'].map(period => forecastTileSceneProps(forecastSlotForPeriod(slot, period)));
  assert.deepEqual(props.map(value => Math.round(value['data-forecast-direction'])), [270, 90]);
  assert.deepEqual(props.map(value => value['data-forecast-gust']), [47, 32]);
  const opposing = { ...slot, hour: [{ is_day: 1, wind_degree: 90, wind_kph: 17 }, { is_day: 1, wind_degree: 270, wind_kph: 17 }] };
  assert.equal(forecastTileSceneProps(forecastSlotForPeriod(opposing, 'day'))['data-forecast-direction'], undefined);
});

test('steady wind skips gust oscillations while keeping the same turbulence and fall', t => {
  const west = windFrom(270);
  const phase = .3, time = 2.5;
  const expectedCross = west.cross * west.speedMps + Math.sin(time * 1.3 + phase) * .19;
  const expectedDepth = west.toward * west.speedMps + Math.cos(time * .93 + phase) * .19 * .38;
  const sin = t.mock.method(Math, 'sin', Math.sin);
  const sampled = samplePrecipitationVelocity(west, time, { kind: 'rain', phase });
  assert.equal(sin.mock.callCount(), 1);
  assert.equal(sampled.crossMps, expectedCross);
  assert.equal(sampled.depthMps, expectedDepth);
  assert.equal(sampled.fallMps, precipitationTerminalMps('rain'));
});

test('falling aggregates have varied contours, independent tumbling and mass-dependent wind response', () => {
  const shapes = [...dryFlakes, ...wetFlakes];
  assert.equal(new Set(shapes.map(s => s.path)).size, shapes.length);
  for (const shape of shapes) {
    assert.match(shape.path, /^M[.0-9 -]+Q[.0-9 Q-]+Z$/);
    assert.ok(shape.clip.match(/-?\d+%/g).every(value => parseInt(value, 10) >= 0 && parseInt(value, 10) <= 100));
  }
  const gust = normalizePrecipitationWind({ speedKph: 36, gustKph: 72, directionDegrees: 270 });
  for (const kind of ['snow', 'heavy-snow', 'wet-snow']) {
    const sample = (wind, mass) => samplePrecipitationVelocity(wind, 1, { kind, mass, phase: 0 });
    const extra = mass => sample(gust, mass).crossMps - sample(windFrom(270), mass).crossMps;
    assert.ok(extra(.1) > extra(.9) && extra(.9) > 0);
    assert.ok(sample(windFrom(90), .4).crossMps < 0 && sample(windFrom(270), .4).crossMps > 0);
    assert.ok(sample(gust, .1).fallMps < sample(gust, .9).fallMps);
    assert.equal(sample(gust, .7).fallMps, sample(windFrom(90), .7).fallMps);
    assert.notEqual(snowSize(kind, .5, 0), snowSize(kind, .5, 1));
    assert.notEqual(snowTumble(kind, .5, 0, 3), snowTumble(kind, .5, 1, 3));
  }
});

test('wet aggregates stay separate from mixed rain and snow during recovery', () => {
  const effects = precipitationKind => renderWeatherSceneFallback((type, props) => ({ type, props }), {
    layer: 'effects', weatherData: { current: { precipitationKind, condition: { code: 1213 } } },
  }).props.children[0].props.children;
  assert.ok(effects('wet-snow').every(({ props }) => props['data-crystal'] === 'wet'));
  const mix = effects('sleet');
  assert.ok(mix.some(({ props }) => props['data-crystal'] === 'wet'));
  assert.ok(mix.some(({ props }) => !props['data-crystal']));
  assert.ok(effects('heavy-snow').length > effects('snow').length);
});

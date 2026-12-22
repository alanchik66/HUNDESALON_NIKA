import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parse } from 'espree';
import * as astronomy from '../assets/js/weather-solar-time.js';
import { lunarLighting } from '../assets/js/weather-lunar-time.js';
import { withSkyPresentation, skyLane, solarMoonContrast, avoidSkyControl, applySkyPosition, applySkyPositions, skyOpticalCenter } from '../assets/js/header-weather-sky-motion.js';

const coordinates = { latitude: 51.23, longitude: 6.78 };
const presentation = day => ({ phase: day ? 'day' : 'night', starOpacity: day ? 0 : 1,
  sun: { opacity: day ? 1 : 0 }, moon: { opacity: day ? 0 : 1 } });

test('the clear Leipzig 16:00 forecast keeps a luminous disc until the final horizon crossing', () => {
  const geo = { latitude: 51.34, longitude: 12.37, appearanceTimeMs: Date.parse('2026-12-22T15:00:00Z') };
  const clear = withSkyPresentation(presentation(true), geo, astronomy, { clearSky: true });
  assert.ok(clear.sun.sky.elevationDeg < 0 && clear.sun.sky.elevationDeg > -.3);
  assert.ok(clear.sun.opacity > .98);
  const veiled = withSkyPresentation(presentation(true), geo, astronomy, { mode: 'overcast', starCloudCover: .99 });
  assert.equal(veiled.sun.opacity, 0);
  const after = withSkyPresentation(presentation(true), { ...geo, appearanceTimeMs: geo.appearanceTimeMs + 300000 }, astronomy);
  assert.equal(after.sun.opacity, 0);
  assert.equal(astronomy.solarDiscOpacity(-.833), 0);
  assert.ok(astronomy.solarDiscOpacity(-.57) > .45 && astronomy.solarDiscOpacity(-.57) < .55);
});

test('daytime Moon follows its own horizon and a below-horizon Moon remains an explicit boundary indicator', () => {
  const day = withSkyPresentation(presentation(true), { ...coordinates, timeMs: Date.parse('2026-11-06T11:00:00Z') }, astronomy);
  assert.equal(day.sun.active, true);
  assert.equal(day.moon.active, true);
  assert.ok(day.moon.opacity > 0 && day.moon.opacity < day.sun.opacity);
  const night = withSkyPresentation(presentation(false), { ...coordinates, timeMs: Date.parse('2026-11-06T18:00:00Z') }, astronomy);
  assert.equal(night.sun.active, false); assert.equal(night.moon.active, true);
  assert.equal(night.moon.isBoundaryIndicator, true);
  assert.equal(night.moon.sky.visible, false, 'the Moon has not risen in the real sky');
  assert.equal(night.moon.sky.horizonOpacity, 0);
  assert.equal(night.moon.opacity, .72);
  assert.equal(night.starOpacity, 1);
});

test('Hamm twilight lights the high deck from opposite horizons without showing a hidden Sun', () => {
  const hamm = { latitude: 51.68, longitude: 7.82 };
  const sky = { mode: 'overcast', starCloudCover: 1, lowCloudCover: 0, visibilityKm: 59.7 };
  function sample(utc, atmosphere = {}) {
    const timeMs = Date.parse(`2026-12-18T${utc}:00Z`);
    return withSkyPresentation(presentation(false), { ...hamm, timeMs }, astronomy, { ...sky, ...atmosphere });
  }
  const dawn = sample('07:12'), dusk = sample('15:38');
  assert.equal(dawn.sun.opacity, 0);
  assert.equal(dusk.sun.opacity, 0);
  const east = dawn.backdrop.twilight, west = dusk.backdrop.twilight;
  assert.ok(east.x < .5 && west.x > .5 && east.evening < west.evening);
  assert.ok(east.strength > .9 && west.strength > .9);
  for (const layer of [{ mode: 'fog' }, { mode: 'storm' }, { mode: 'rain' }, { mode: 'snow' },
    { lowCloudCover: 100 }, { visibilityKm: .25 }, { columnOpticalThickness: 25 }]) {
    assert.ok(sample('15:38', layer).backdrop.twilight.strength < .4 * west.strength);
  }
  assert.equal(sample('11:30').backdrop.twilight, null);
  assert.equal(sample('16:20').backdrop.twilight, null);
});

test('only nearby sunrise and sunset observations calibrate the light, never the ephemeris or another forecast', () => {
  const latitude = 51.68, longitude = 7.82;
  for (const [event, utc] of [['dayStart', '07:27'], ['dayEnd', '15:23']]) {
    const timeMs = Date.parse(`2026-12-18T${utc}:00Z`);
    const original = astronomy.solarPosition(timeMs, latitude, longitude);
    const adjust = time => astronomy.solarLightingPosition(original, timeMs, latitude, longitude, { [event]: time });
    const light = adjust(timeMs);
    assert.ok(Math.abs(light.elevationDeg + .833) < 1e-8);
    assert.equal(light.azimuthDeg, original.azimuthDeg);
    assert.equal(adjust(timeMs - 86400000), original);
    assert.equal(adjust(timeMs + 3600000), original);
    const view = presentation(true);
    view.sun.timeline = { [event]: timeMs };
    const geo = { latitude, longitude, timeMs };
    const current = withSkyPresentation(view, geo, astronomy);
    const forecast = withSkyPresentation(view, { ...geo, appearanceTimeMs: timeMs }, astronomy);
    assert.deepEqual(current.backdrop, astronomy.solarSkyBackdrop(light));
    assert.deepEqual(forecast.backdrop, astronomy.solarSkyBackdrop(original));
    assert.deepEqual(current.sun.sky, forecast.sun.sky);
  }
});

test('a direct Sun needs daylight at the selected time and a break in the overcast', () => {
  const hamm = { latitude: 51.68, longitude: 7.82, timeMs: Date.parse('2026-12-01T07:23:00Z') };
  const clear = withSkyPresentation(presentation(true), hamm, astronomy, { mode: 'clear', starCloudCover: 0 });
  assert.ok(clear.sun.active && clear.sun.sky.elevationDeg > 0);
  for (const atmosphere of [{ mode: 'overcast' }, { starCloudCover: 1 }]) {
    const cloudy = withSkyPresentation(presentation(true), hamm, astronomy, atmosphere);
    assert.equal(cloudy.sun.active, false);
    assert.equal(cloudy.sun.opacity, 0);
    assert.deepEqual(cloudy.sun.sky, clear.sun.sky);
    assert.deepEqual(cloudy.moon.sky, clear.moon.sky);
    assert.ok(cloudy.moon.daylightTransmission < clear.moon.daylightTransmission);
  }
  for (const utc of ['2026-12-01T07:10:00Z', '2026-12-01T15:25:00Z']) {
    assert.equal(withSkyPresentation(presentation(true), { ...hamm, timeMs: Date.parse(utc) }, astronomy).sun.opacity, 0);
  }
  const photoTime = { ...hamm, timeMs: Date.parse('2026-12-01T15:03:00Z') };
  const broken = withSkyPresentation(presentation(true), photoTime, astronomy, { mode: 'overcast', starCloudCover: .50 });
  assert.ok(broken.sun.active && broken.sun.sky.elevationDeg > 1, 'a broad label cannot hide the low Sun over measured broken cloud');
  assert.equal(broken.backdrop.phase, 'sunset');
  assert.equal(withSkyPresentation(presentation(true), photoTime, astronomy, { mode: 'overcast', starCloudCover: .98 }).sun.active, false);
  assert.equal(astronomy.solarDiscOpacity(-.834), 0);
  assert.ok(astronomy.solarDiscOpacity(-.8) > 0 && astronomy.solarDiscOpacity(-.8) < .02);
  const forecast = { ...hamm, appearanceTimeMs: Date.parse('2026-12-02T11:00:00Z') };
  const selected = { ...presentation(false), sun: { opacity: 1 } };
  assert.equal(withSkyPresentation(selected, forecast, astronomy, { mode: 'clear' }).sun.active, true);
  assert.equal(withSkyPresentation(selected, forecast, astronomy, { mode: 'overcast' }).sun.active, false);
});

test('the overcast morning Moon in Hamm is faint while the night keeps normal contrast', () => {
  const hamm = { latitude: 51.68, longitude: 7.82, timeMs: Date.parse('2026-12-02T08:26:00Z') };
  const overcast = { mode: 'overcast', starCloudCover: 1 };
  const clear = withSkyPresentation(presentation(true), hamm, astronomy, { mode: 'clear', starCloudCover: 0 }).moon;
  const cloudy = withSkyPresentation(presentation(true), hamm, astronomy, overcast).moon;
  assert.equal(cloudy.daylight, 1);
  assert.deepEqual(cloudy.sky, clear.sky);
  assert.ok(cloudy.active && cloudy.opacity * cloudy.daylightTransmission >= .03
    && cloudy.opacity * cloudy.daylightTransmission <= .05);

  const night = { ...hamm, timeMs: Date.parse('2026-12-02T02:00:00Z') };
  const clearNight = withSkyPresentation(presentation(false), night, astronomy).moon;
  const cloudyNight = withSkyPresentation(presentation(false), night, astronomy, overcast).moon;
  assert.equal(cloudyNight.daylight, 0);
  assert.deepEqual(cloudyNight, clearNight);
});

test('Moon contrast follows gradual solar elevation rather than the legacy solar crossfade', () => {
  const at = (elevationDeg, legacyMoonOpacity) => withSkyPresentation({ ...presentation(false), moon: { opacity: legacyMoonOpacity } },
    { ...coordinates, timeMs: Date.parse('2026-11-07T06:23:00Z') }, { ...astronomy,
      solarPosition: () => ({ elevationDeg, azimuthDeg: 115 }),
      moonPosition: () => ({ elevationDeg: 15, azimuthDeg: 130 }),
    }).moon.opacity;
  assert.equal(at(-6, 0), 1, 'a risen Moon keeps full contrast in a dark sky even after the old phase crossfade ends');
  assert.ok(Math.abs(at(12, 1) - .06) < 1e-12, 'a daylight Moon is a faint portrait, not a second bright source');
  let previous = 1;
  for (let step = 0; step <= 2400; step++) {
    const elevation = -8 + step * .01, value = at(elevation, 0);
    assert.equal(value, at(elevation, 1), 'solar phase weights must not determine lunar departure');
    assert.ok(value >= .06 - 1e-12 && value <= 1);
    assert.ok(value <= previous + 1e-12 && Math.abs(value - previous) < .001, 'sky contrast changes continuously');
    previous = value;
  }
});

test('daylight also dims a below-horizon portrait instead of bypassing sky contrast', () => {
  for (const moonElevation of [-20, -.3, 0, .3, 20]) {
    const at = elevationDeg => withSkyPresentation(presentation(elevationDeg > 0),
      { ...coordinates, timeMs: 1 }, { ...astronomy,
        solarPosition: () => ({ elevationDeg, azimuthDeg: 115 }),
        moonPosition: () => ({ elevationDeg: moonElevation, azimuthDeg: 260 }),
      });
    const day = at(25), night = at(-20);
    assert.ok(Math.abs(day.moon.opacity / night.moon.opacity - .06) < 1e-12);
    assert.ok(day.moon.active && day.moon.opacity <= .06 + 1e-12);
    assert.deepEqual(day.moon.sky, night.moon.sky, 'exposure cannot change the Moon\'s direction or horizon');
    assert.equal(day.moon.isBoundaryIndicator, moonElevation < 0);
  }
});

test('the waning Moon keeps rising through the photographed dawn and leaves on its own afternoon horizon', () => {
  const morning = ['2026-11-07T06:23:00Z', '2026-11-07T07:07:00Z'].map(value => {
    const timeMs = Date.parse(value), day = astronomy.calculateSolarDay('2026-11-07', 'Europe/Berlin', coordinates.latitude, coordinates.longitude);
    const phase = astronomy.solarPhase(timeMs, day, coordinates.latitude, coordinates.longitude);
    const base = astronomy.solarPresentation(phase, { today: day }, timeMs, () => ({}), 458, 24);
    return withSkyPresentation(base, { ...coordinates, timeMs }, astronomy);
  });
  assert.ok(morning[1].moon.sky.up > morning[0].moon.sky.up, 'the Moon really rises while this Sun rises');
  assert.ok(morning[0].moon.opacity > morning[1].moon.opacity && morning.every(value => value.moon.active && value.moon.opacity > .06),
    'the rising Moon remains present while daylight smoothly lowers its contrast');
  const afternoon = withSkyPresentation(presentation(true), { ...coordinates, timeMs: Date.parse('2026-11-07T15:00:00Z') }, astronomy);
  assert.equal(afternoon.sun.active, true);
  assert.equal(afternoon.moon.isBoundaryIndicator, true, 'its own horizon changes the Moon to a labelled rim marker before sunset');
  assert.equal(afternoon.moon.active, true);
});

test('lunar display crosses its own horizon continuously, preserving real altitude and keeping the Sun hidden at night', () => {
  for (const solarElevation of [-20, 25]) {
    let previous;
    for (let i = -200; i <= 200; i++) {
      const elevationDeg = i / 100;
      const clock = { ...astronomy, solarPosition: () => ({ elevationDeg: solarElevation, azimuthDeg: 20 }),
        moonPosition: () => ({ elevationDeg, azimuthDeg: 300 }) };
      const p = withSkyPresentation(presentation(solarElevation > 0), { ...coordinates, timeMs: 1 }, clock);
      assert.equal(p.moon.active, true);
      assert.equal(p.moon.isBoundaryIndicator, elevationDeg < 0);
      assert.equal(p.moon.sky.elevationDeg, elevationDeg);
      assert.equal(p.sun.active, solarElevation > 0);
      if (previous) {
        assert.ok(Math.abs(previous.opacity - p.moon.opacity) < .006);
        assert.ok(Math.hypot(previous.sky.x - p.moon.sky.x, previous.sky.y - p.moon.sky.y) < .001);
      }
      previous = p.moon;
    }
  }
});

test('forecast positions use the selected appearance timestamp and invalid coordinates hide both bodies', () => {
  const sampled = [], forecast = Date.parse('2026-11-09T11:00:00Z');
  const clock = { ...astronomy, solarPosition(time, ...args) { sampled.push(time); return astronomy.solarPosition(time, ...args); },
    moonPosition(time, ...args) { sampled.push(time); return astronomy.moonPosition(time, ...args); } };
  withSkyPresentation(presentation(true), { ...coordinates, timeMs: 123, appearanceTimeMs: forecast }, clock);
  assert.deepEqual(sampled, [forecast, forecast]);
  const hidden = withSkyPresentation(presentation(false), { latitude: NaN, longitude: 300, timeMs: forecast }, astronomy);
  assert.equal(hidden.sun.active, false); assert.equal(hidden.moon.active, false);
});

test('yesterday\'s long daylight cannot blank the next morning or flash bodies at the old cache boundary', () => {
  const yesterday = { ...astronomy.calculateSolarDay('2026-06-21', 'Europe/Berlin', coordinates.latitude, coordinates.longitude), source: 'api' };
  const oldBoundary = yesterday.sunset + 12 * 3600000;
  const samples = [oldBoundary - 1, oldBoundary + 1].map(timeMs => {
    const phase = astronomy.solarPhase(timeMs, yesterday, coordinates.latitude, coordinates.longitude);
    const base = astronomy.solarPresentation(phase, { today: yesterday }, timeMs, () => ({}), 458, 24);
    return withSkyPresentation(base, { ...coordinates, timeMs }, astronomy);
  });
  assert.ok(samples.every(sample => sample.sun.active && sample.sun.opacity > .99 && sample.starOpacity === 0));
  for (const kind of ['sun', 'moon']) {
    assert.ok(Math.abs(samples[0][kind].opacity - samples[1][kind].opacity) < 1e-6);
    assert.ok(Math.abs(samples[0][kind].sky.x - samples[1][kind].sky.x) < 1e-6);
  }
});

test('the compact sky lane reserves physical disc margins around weather readings', () => {
  const region = { left: 12, right: 363, top: 54, bottom: 132 };
  for (const radius of [16.8, 27.4]) {
    const lane = skyLane(region, { right: 166.5 }, { left: 287 }, radius);
    assert.ok(lane.left - radius >= 171.5);
    assert.ok(lane.right + radius <= 282);
    assert.ok(lane.right > lane.left);
    assert.ok(lane.bottom >= lane.top);
    assert.ok(lane.top - radius >= region.top);
    assert.ok(lane.bottom + radius <= region.bottom);
  }
  const collapsed = skyLane(region, { right: 270 }, { left: 280 }, 27.4);
  assert.equal(collapsed.left, collapsed.right);
  assert.ok(Number.isFinite(collapsed.left));
});

test('actual readings reserve the sky lane in both panels, including scaled ancestors', () => {
  for (const preview of [true, false]) for (const scale of [1, 2]) for (const overflow of [0, 12]) for (const [kind, size, factor] of [['sun', 68, .247], ['moon', 106, .255]]) {
    const h = motionHarness(), width = size * scale;
    const box = (left, top, w, height) => ({ left: 12 + left * scale, top: 54 + top * scale,
      right: 12 + (left + w) * scale, bottom: 54 + (top + height) * scale, width: w * scale, height: height * scale });
    h.region.clientWidth = 351;
    h.region.getBoundingClientRect = () => box(0, 0, 351, 120);
    h.region.classList.contains = name => preview && name === 'weather-header-preview';
    const left = box(0, 0, 154.45, 49), right = box(264, 0, 85, 120);
    const reads = new Map([
      [preview ? '.weather-header-card__title-block' : '.weather-header-dropdown__hero-title', left],
      [preview ? '.weather-header-card__temp-row' : '.weather-header-dropdown__hero-temp', box(0, 52, 100, 22)],
      [preview ? '.weather-header-card__metrics-panel' : '.weather-header-dropdown__close', right],
    ]);
    h.region.querySelector = selector => reads.has(selector) ? { selector, getBoundingClientRect: () => reads.get(selector) } : null;
    h.region.ownerDocument.createRange = () => {
      let selected;
      return { selectNodeContents(node) { selected = node; }, getBoundingClientRect() {
        const value = selected.getBoundingClientRect();
        return { ...value, right: value.right + (selected.selector.includes('title') ? overflow * scale : 0) };
      } };
    };
    h.overlay.dataset.orbRole = kind;
    h.overlay.getBoundingClientRect = () => ({ left: 220 + scale * parseFloat(h.styles.get('--orb-sky-x') || 0),
      top: 50 + scale * parseFloat(h.styles.get('--orb-sky-y') || 0), width, height: width });
    h.overlay.classList = { contains: () => !preview };
    for (const x of [0, .5, 1]) for (const y of [0, .5, 1]) {
      const part = { active: true, opacity: 1, sky: { x, y } }, original = structuredClone(part);
      applySkyPosition(h.overlay, part);
      const rect = h.overlay.getBoundingClientRect(), cx = rect.left + width / 2, radius = width * factor;
      assert.ok(cx - radius >= left.right + (overflow + 4.99) * scale && cx + radius <= right.left - 4.99 * scale,
        'reserve the actual overflowing glyphs, not just their smaller container');
      assert.equal(rect.width, width, 'clearance must preserve the texture and physical disc size');
      assert.deepEqual(part, original, 'composition cannot alter astronomical coordinates');
      assert.ok(Math.abs(skyOpticalCenter(h.overlay).x - (1 - x)) < .0001);
    }
    reads.set(preview ? '.weather-header-card__title-block' : '.weather-header-dropdown__hero-title', box(0, 0, 0, 0));
    applySkyPosition(h.overlay, { active: true, opacity: 1, sky: { x: 0, y: .5 } });
    assert.ok(h.overlay.getBoundingClientRect().left + width / 2 < left.right + width * factor + 5 * scale,
      'a hidden reading releases its space');
  }
});

test('a boundary Moon also fades under a superposed Sun and cannot reset its own glare suppression', () => {
  const h = motionHarness(), values = new Map();
  const moon = { ...h.overlay, dataset: { orbRole: 'moon', orbBelowHorizon: 'true' },
    style: { setProperty: (name, value) => values.set(name, value), getPropertyValue: name => values.get(name) || '' },
    getBoundingClientRect: () => { const sun = h.overlay.getBoundingClientRect(); return { left: sun.left - 19, top: sun.top - 19, width: 106, height: 106 }; },
  };
  const query = h.region.querySelector;
  h.region.querySelector = selector => selector === '[data-orb-role="moon"]' ? moon : query(selector);
  const view = h.overlay.ownerDocument.defaultView, computed = view.getComputedStyle;
  view.getComputedStyle = node => node === moon ? { translate: '0px 0px' } : computed(node);
  const sun = { active: true, opacity: 1, sky: { x: .5, y: .5 } };
  applySkyPosition(h.overlay, sun);
  assert.equal(values.get('--orb-moon-sun-contrast'), '0.0000', 'compressed chart overlap cannot create a false eclipse');
  applySkyPosition(moon, { active: true, opacity: .0432, isBoundaryIndicator: true, sky: { x: .5, y: .5 } });
  assert.equal(values.get('--orb-moon-sun-contrast'), '0.0000');
  applySkyPosition(h.overlay, { ...sun, active: false, opacity: 0 });
  assert.equal(values.get('--orb-moon-sun-contrast'), '1', 'night restores the independent lunar portrait');
});

test('desktop WebKit glyph ranges release blank metric space and optical frames reuse the measured lane', () => {
  const h = motionHarness();
  h.region.clientWidth = 300;
  h.region.getBoundingClientRect = () => ({ left: 139.1875, right: 439.1875, top: 5, bottom: 83, width: 300, height: 78 });
  const title = { left: 139.1875, right: 295.890625, top: 5, width: 156.703125, height: 44 };
  const metrics = { left: 312.1875, right: 437.1875, top: 9, width: 125, height: 70 };
  const glyphTitle = { ...title, right: 295.87549 };
  const glyphMetrics = { ...metrics, left: 368.302, width: 68.8855 };
  const boxes = new Map([['.weather-header-card__title-block', { box: title, glyph: glyphTitle }],
    ['.weather-header-card__metrics-panel', { box: metrics, glyph: glyphMetrics }]]);
  h.region.querySelector = selector => boxes.has(selector) ? { getBoundingClientRect: () => boxes.get(selector).box, glyph: boxes.get(selector).glyph } : null;
  let reads = 0;
  h.region.ownerDocument.createTreeWalker = (node, show) => {
    assert.equal(show, 4);
    const nodes = [{ textContent: 'readings', glyph: node.glyph }, { textContent: ' ' }];
    return { nextNode: () => nodes.shift() || null };
  };
  h.region.ownerDocument.createRange = () => {
    let selected;
    return { selectNodeContents(node) { selected = node; }, getClientRects() { reads++; return [selected.glyph]; } };
  };
  h.overlay.getBoundingClientRect = () => ({ left: 220 + parseFloat(h.styles.get('--orb-sky-x') || 0),
    top: 5 + parseFloat(h.styles.get('--orb-sky-y') || 0), width: 92, height: 92 });
  for (const kind of ['sun', 'moon']) {
    h.overlay.dataset.orbRole = kind;
    const radius = 92 * (kind === 'sun' ? .247 : .255);
    for (const x of [0, .5, 1]) {
      applySkyPosition(h.overlay, { active: true, opacity: 1, sky: { x, y: .5 } });
      const rect = h.overlay.getBoundingClientRect(), centre = rect.left + 46;
      assert.ok(centre - radius >= glyphTitle.right + 4.99 && centre + radius <= glyphMetrics.left - 4.99,
        'a 300px header has room between its painted labels despite the 125px metric container');
      const before = reads;
      for (let frame = 0; frame < 60; frame++) assert.ok(Math.abs(skyOpticalCenter(h.overlay).x - (1 - x)) < .0001);
      assert.equal(reads, before, 'optical animation must not remeasure text ranges on every frame');
    }
  }
});

test('the display sky is lifted gently without moving the top edge or changing azimuth', () => {
  for (const [height, radius] of [[78, 16.8], [78, 20.88], [164, 22.724], [220, 27.03]]) {
    const bounds = { left: 12, right: 363, top: 54, bottom: 54 + height };
    const lane = skyLane(bounds, null, null, radius);
    const oldTop = bounds.top + radius + 4, oldBottom = bounds.bottom - radius - 4;
    const lift = oldBottom - lane.bottom;
    assert.equal(lane.top, oldTop, 'the highest visible chart edge retains its complete-disc margin');
    assert.equal(lane.left, bounds.left + radius + 5);
    assert.equal(lane.right, bounds.right - radius - 5);
    assert.ok(lift >= 10 && lift <= 22, 'normal header and dropdown fields get a restrained visible lift');
    assert.ok(lane.bottom > lane.top, 'the lifted sky still has a vertical travel range');
    let previousY;
    for (let step = 0; step <= 1000; step++) {
      const y = step / 1000, currentY = lane.top + (lane.bottom - lane.top) * y;
      const oldY = oldTop + (oldBottom - oldTop) * y;
      assert.ok(currentY <= oldY && currentY - radius >= bounds.top && currentY + radius <= bounds.bottom);
      if (previousY !== undefined) assert.ok(currentY >= previousY && currentY - previousY < .2,
        'the whole placement range remains continuous, without a threshold jump');
      previousY = currentY;
    }
  }
});

test('a compressed lane fades a nearby daytime Moon without displacing its astronomical coordinates', () => {
  assert.equal(solarMoonContrast(10, 17, 27, 1), 0);
  assert.equal(solarMoonContrast(10, 17, 27, 0), 1);
  assert.equal(solarMoonContrast(10, 17, 27, .4), .6);
  assert.equal(solarMoonContrast(100, 17, 27, 1), 1);
  const samples = Array.from({ length: 100 }, (_, index) => solarMoonContrast(index, 17, 27, 1));
  assert.ok(samples.every((value, index) => !index || value >= samples[index - 1]));
  assert.ok(samples.every(value => Number.isFinite(value) && value >= 0 && value <= 1));
});

test('the projected disc clears the menu text with a continuous horizontal falloff', () => {
  const control = { left: 149, right: 225, top: 113, bottom: 127, width: 76, height: 14 };
  const near = avoidSkyControl(198, 105, 17, control);
  assert.equal(near.x, 198); assert.ok(near.y + 17 <= control.top - 3);
  const far = avoidSkyControl(290, 105, 17, control);
  assert.deepEqual(far, { x: 290, y: 105 });
  const samples = Array.from({ length: 800 }, (_, index) => avoidSkyControl(220 + index / 10, 105, 17, control));
  assert.ok(samples.slice(1).every((point, index) => Math.abs(point.y - samples[index].y) < .2));
  const tallIcon = { ...control, top: 95 };
  assert.ok(avoidSkyControl(200, 100, 27, tallIcon, 79).y >= 79, 'clearance cannot push a Moon disc into the header controls above the sky band');
});

function motionHarness() {
  let now = 1000;
  const writes = [], styles = new Map(), root = { children: [], append(node) { this.children.push(node); node.parentNode = this; } };
  const style = { setProperty(name, value) { styles.set(name, value); writes.push([name, value]); }, getPropertyValue(name) { return styles.get(name) || ''; } };
  const region = { classList: { contains: () => true }, ownerDocument: null,
    getBoundingClientRect: () => ({ left: 12, top: 54, right: 363, bottom: 132, width: 351, height: 78 }),
    querySelector: selector => selector === '.weather-header-card__title-block' ? { getBoundingClientRect: () => ({ right: 166.5 }) } : null,
    querySelectorAll: () => [], };
  const window = { performance: { now: () => now }, getComputedStyle: () => ({ translate: `${styles.get('--orb-sky-x') || '0px'} ${styles.get('--orb-sky-y') || '0px'}`, getPropertyValue: name => styles.get(name) || '' }),
    requestAnimationFrame() { throw new Error('Sky positions must reuse the existing clock, not add frames.'); },
    setInterval() { throw new Error('Sky positions must not create a clock or request data.'); } };
  const document = { defaultView: window, createElement: () => ({}) };
  region.ownerDocument = document;
  const children = [], attributes = new Map();
  const regionQuery = region.querySelector;
  region.append = node => children.push(node);
  region.querySelector = selector => children.find(node => `.${node.className}` === selector) || regionQuery(selector);
  const overlay = { dataset: { orbRole: 'sun' }, style, ownerDocument: document, closest: () => region, getRootNode: () => root,
    setAttribute: (name, value) => attributes.set(name, value), append: node => children.push(node),
    querySelector: selector => children.find(node => `.${node.className}` === selector) || null,
    getBoundingClientRect: () => ({ left: 220 + parseFloat(styles.get('--orb-sky-x') || 0), top: 50 + parseFloat(styles.get('--orb-sky-y') || 0), width: 68, height: 68 }) };
  return { overlay, region, writes, styles, root, children, attributes, advance: value => { now += value; } };
}

test('the panorama scales both painted discs by the same angle, independent of the halo and date', () => {
  const sun = motionHarness(), moon = motionHarness();
  const stack = { sun: sun.overlay, moon: moon.overlay };
  stack.moon.dataset.orbRole = 'moon';
  stack.moon.classList = { contains: name => name === 'weather-orb-overlay--dropdown' };
  const measure = () => {
    applySkyPositions(stack, null, null);
    return [sun, moon].map(h => Number(h.styles.get('--orb-disc-scale')));
  };
  assert.deepEqual(measure(), [1, 1], 'both discs share a nominal diameter until the lunar sample arrives');
  // JPL Horizons, quantity 13, Leipzig, 2026-12-22 15:00 UTC. No network in the test.
  const sample = lunarLighting(Date.parse('2026-12-22T15:00:00Z'), 51.34, 12.37);
  stack.moon.__moonScene = { getLightingState: () => sample };
  const [s, m] = measure();
  assert.ok(Math.abs(s / m - 1950.291 / 2001.846) < .001);
  assert.ok(Math.abs(s * 2 * astronomy.SOLAR_RADIUS_DEG - sample.sunAngularDiameterDeg) < .00001);
  const writes = sun.writes.length + moon.writes.length;
  assert.deepEqual(measure(), [s, m]);
  assert.equal(sun.writes.length + moon.writes.length, writes);
  Object.assign(sample, lunarLighting(Date.parse('2026-12-08T15:00:00Z'), 51.34, 12.37));
  const [s2, m2] = measure();
  assert.ok(m2 < s2, 'the Moon can also be the smaller disc');
  sample.moonAngularDiameterDeg = NaN;
  assert.equal(measure()[1], 1, 'a stale scale cannot persist after a missing observation');
  stack.moon.classList.contains = name => name === 'weather-orb-overlay--preview';
  sample.sunAngularDiameterDeg = .525;
  assert.equal(measure()[0], s2, 'the compact header uses its own layout');
});

test('the panoramic Sun meets the glow at the visible horizon, at either end of the day', () => {
  const geo = { latitude: 51.34, longitude: 12.37 };
  const dusk = withSkyPresentation(presentation(true),
    { ...geo, appearanceTimeMs: Date.parse('2026-12-22T15:00:00Z') }, astronomy);
  for (const scale of [1, 1.5]) {
    const h = motionHarness(), radius = 68 * .247 * scale;
    const rect = { left: 17, top: -25, width: 356 * scale, height: 151 * scale };
    rect.right = rect.left + rect.width;
    rect.bottom = rect.top + rect.height;
    h.region.clientWidth = 356;
    h.region.classList.contains = name => name === 'weather-header-dropdown__hero';
    h.region.getBoundingClientRect = () => rect;
    h.region.parentElement = { style: { getPropertyValue: name => name === '--weather-landmark-height' ? '113px' : '' } };
    const ridge = rect.bottom + 113 * scale;
    const center = axis => scale * (34 + parseFloat(h.styles.get('--orb-sky-' + axis) || 0));
    h.overlay.getBoundingClientRect = () => ({ left: center('x') - 34 * scale, top: center('y') - 34 * scale,
      width: 68 * scale, height: 68 * scale });
    const check = (part, x, height) => {
      applySkyPosition(h.overlay, part);
      assert.ok(Math.abs(center('x') - (rect.left + rect.width * x)) < .1);
      assert.ok(Math.abs((ridge - center('y')) / radius - height) < .1);
    };
    check(dusk.sun, dusk.backdrop.twilight.x, 1);
    for (const azimuthDeg of [128, 232]) {
      const hourAngleDeg = azimuthDeg < 180 ? -60 : 60;
      const at = elevationDeg => ({ sky: astronomy.projectSkyPosition({ elevationDeg, azimuthDeg }) });
      const glow = astronomy.solarTwilight({ elevationDeg: 0, azimuthDeg, hourAngleDeg });
      for (const height of [-1, 0, 1]) {
        check(at(astronomy.CLOCK_HORIZON_DEG + (height + 1) * astronomy.SOLAR_RADIUS_DEG), glow.x, height);
      }
      let last = ridge + 2 * radius;
      for (let i = -8; i <= 120; i++) {
        applySkyPosition(h.overlay, at(i / 10));
        assert.ok(center('y') <= last + .001, 'no reversed motion as the Sun clears the horizon');
        last = center('y');
      }
    }
    h.region.parentElement = null;
    applySkyPosition(h.overlay, dusk.sun);
    assert.ok(center('y') + radius <= rect.bottom, 'without a panorama preserve the original frame');
  }
});

test('visible discs gain an edge gap inside their text-safe lanes and repeated ticks preserve it', () => {
  for (const variant of ['preview', 'dropdown']) {
    const sun = motionHarness(), moon = motionHarness();
    const stack = { sun: sun.overlay, moon: moon.overlay };
    stack.moon.dataset.orbRole = 'moon';
    stack.moon.closest = () => sun.region;
    sun.region.classList.contains = name => variant === 'preview' && name === 'weather-header-preview';
    sun.region.querySelector = selector => {
      if (selector === '[data-orb-role="moon"]') return stack.moon;
      if (selector === '.weather-header-card__title-block') {
        return { getBoundingClientRect: () => ({ left: 12, right: 166.5, width: 154.5, height: 49 }) };
      }
      return null;
    };
    const sunPart = { active: true, opacity: 1, sky: { x: .48, y: .5 } };
    const moonPart = { active: true, opacity: .48, sky: { x: .52, y: .5 } };
    const sunRadius = 68 * .247, moonRadius = 68 * .255;
    const positions = () => [stack.sun, stack.moon].map(el => el.getBoundingClientRect().left + 34);
    applySkyPositions(stack, moonPart, sunPart);
    const [left, right] = positions();
    assert.ok(right - left - sunRadius - moonRadius >= 28);
    assert.ok(left - sunRadius >= (variant === 'preview' ? 166.5 : 12) + 4.99);
    assert.ok(right + moonRadius <= 363 - 4.99);
    assert.equal(moon.styles.get('--orb-moon-sun-contrast'), '1.0000');
    applySkyPositions(stack, moonPart, sunPart);
    assert.deepEqual(positions(), [left, right]);
    applySkyPositions(stack, moonPart, { ...sunPart, active: false, opacity: 0 });
    assert.ok(positions()[1] < right, 'a lone Moon returns to its projected position');
    assert.equal(moon.styles.get('--orb-moon-sun-contrast'), '1');
  }
});

test('continuous CSS positions retain the same base anchor and reuse the existing clock', () => {
  const h = motionHarness();
  const east = { sky: { x: 0, y: 1 } }, west = { sky: { x: 1, y: 1 } };
  applySkyPosition(h.overlay, east);
  const firstX = parseFloat(h.styles.get('--orb-sky-x'));
  const opticalGetter = h.overlay.__getWeatherSkyOpticalCenter;
  assert.equal(h.styles.get('--orb-sky-duration'), '0s');
  h.advance(1000); applySkyPosition(h.overlay, west);
  const lastX = parseFloat(h.styles.get('--orb-sky-x'));
  assert.ok(lastX > firstX + 50, 'east to west traverses the safe lane rather than rotating in place');
  assert.equal(h.styles.get('--orb-sky-duration'), '1s');
  assert.equal(h.overlay.__getWeatherSkyOpticalCenter, opticalGetter, 'clock ticks reuse the same optical getter');
  const readBounds = h.overlay.getBoundingClientRect;
  const lastBounds = readBounds();
  h.overlay.getBoundingClientRect = () => ({ ...lastBounds, left: lastBounds.left - (lastX - firstX) / 2 });
  assert.ok(Math.abs(opticalGetter().x - .5) < .0001, 'optics follow the rendered halfway Sun during its CSS transition, not the new target');
  h.overlay.getBoundingClientRect = readBounds;
  h.advance(1000); applySkyPosition(h.overlay, west);
  assert.equal(parseFloat(h.styles.get('--orb-sky-x')), lastX, 'repeated samples must not accumulate the CSS translation');
  assert.equal(h.root.children.length, 1);
  assert.match(h.root.children[0].textContent, /prefers-reduced-motion:reduce/u);
  h.advance(60000); applySkyPosition(h.overlay, east);
  assert.equal(h.styles.get('--orb-sky-duration'), '0s', 'resume snaps to the actual sky rather than replaying hidden time');
});

test('both physical discs keep their radius and azimuth while the lower sky stays above the widget edge',()=>{
  for(const variant of ['preview','dropdown'])for(const [kind,width,factor]of [['sun',68,.247],['moon',106,.255]]){
    const h=motionHarness(),bounds=variant==='preview'?{left:12,top:54,right:363,bottom:132,width:351,height:78}:{left:0,top:0,right:520,bottom:220,width:520,height:220};
    h.region.getBoundingClientRect=()=>bounds;
    h.region.querySelector=()=>null;
    h.overlay.dataset.orbRole=kind;
    h.overlay.classList={contains:()=>variant==='dropdown'};
    h.overlay.getBoundingClientRect=()=>({left:220+parseFloat(h.styles.get('--orb-sky-x')||0),top:50+parseFloat(h.styles.get('--orb-sky-y')||0),width,height:width});
    const radius=width*factor;
    for(const x of [0,1])for(const y of [0,1]){
      applySkyPosition(h.overlay,{active:true,opacity:1,sky:{x,y}});
      const rect=h.overlay.getBoundingClientRect(),cx=rect.left+width/2,cy=rect.top+width/2;
      assert.ok(Math.abs(cx-(x?bounds.right-radius-5:bounds.left+radius+5))<.001);
      if (y) assert.ok(cy < bounds.bottom-radius-4-1, 'the lower chart moves up instead of resting at the widget floor');
      else assert.ok(Math.abs(cy-(bounds.top+radius+4))<.001);
      assert.ok(cx-radius>=bounds.left&&cx+radius<=bounds.right);
      assert.ok(cy-radius>=bounds.top&&cy+radius<=bounds.bottom);
       const optical = skyOpticalCenter(h.overlay);
       assert.equal(optical.space, 'logical');
        assert.ok(Math.abs(optical.x - (1 - x)) < .0001);
       assert.ok(Math.abs(optical.y - y) < .0001, 'both layouts use the same sky axis, independent of local panel height');
    }
  }
});

test('visible weather controls keep both discs above their bounds without changing size or the optical axis', () => {
  for (const variant of ['preview', 'dropdown']) for (const [kind, width, factor] of [['sun', 68, .247], ['moon', 106, .255]]) {
    const h = motionHarness(), preview = variant === 'preview';
    const bounds = preview ? { left: 12, top: 54, right: 363, bottom: 132, width: 351, height: 78 }
      : { left: 0, top: 0, right: 520, bottom: 220, width: 520, height: 220 };
    let control = preview ? { left: 220, top: 122, right: 320, bottom: 132, width: 100, height: 10 }
      : { left: 20, top: 164, right: 500, bottom: 220, width: 480, height: 56 };
    const selector = preview ? '.weather-header-card__toggle' : '.weather-header-dropdown__hero-chips';
    h.region.getBoundingClientRect = () => bounds;
    h.region.classList.contains = name => preview && name === 'weather-header-preview';
    h.region.querySelector = query => query === selector ? { getBoundingClientRect: () => control } : null;
    h.overlay.dataset.orbRole = kind;
    h.overlay.classList = { contains: name => !preview && name === 'weather-orb-overlay--dropdown' };
    h.styles.set('--header-weather-cloud-rise', '80px');
    h.overlay.getBoundingClientRect = () => ({ left: 220 + parseFloat(h.styles.get('--orb-sky-x') || 0), top: 50 + parseFloat(h.styles.get('--orb-sky-y') || 0), width, height: width });
    for (const x of [0, .5, 1]) for (const y of [0, .5, 1]) {
      const part = { active: true, opacity: .72, sky: { x, y } }, before = structuredClone(part);
      applySkyPosition(h.overlay, part);
      assert.deepEqual(part, before);
      const rect = h.overlay.getBoundingClientRect(), radius = width * factor;
      assert.equal(rect.width, width); assert.equal(rect.height, width);
      assert.ok(rect.top + width / 2 - radius >= bounds.top - .001);
      assert.ok(rect.top + width / 2 + radius <= control.top + .001, `${variant}/${kind} must clear the visible control`);
      const optical = skyOpticalCenter(h.overlay);
      assert.ok(Math.abs(optical.x - (1 - x)) < .0001);
      assert.ok(Math.abs(optical.y - y) < .0001, 'both panels normalize optics in their control-safe frame');
    }
    applySkyPosition(h.overlay, { active: true, opacity: .72, sky: { x: .5, y: 1 } });
    const reservedBottom = h.overlay.getBoundingClientRect().top + width / 2;
    control = { ...control, width: 0, height: 0 };
    applySkyPosition(h.overlay, { active: true, opacity: .72, sky: { x: .5, y: 1 } });
    const rect = h.overlay.getBoundingClientRect();
    assert.ok(rect.top + width / 2 > reservedBottom + 1,
      'an unrendered control releases its reserved space while retaining the gentle sky lift');
  }
});

test('short control-safe frames preserve complete discs and their size before relaxing control clearance', () => {
  for (const variant of ['preview', 'dropdown']) for (const [kind, width, factor] of [['sun', 68, .247], ['moon', 106, .255]]) {
    const h = motionHarness(), preview = variant === 'preview', radius = width * factor;
    const bounds = preview ? { left: 12, top: 54, right: 363, bottom: 132, width: 351, height: 78 }
      : { left: 0, top: 0, right: 520, bottom: 220, width: 520, height: 220 };
    let availableHeight;
    const selector = preview ? '.weather-header-card__toggle' : '.weather-header-dropdown__hero-chips';
    h.region.getBoundingClientRect = () => bounds;
    h.region.classList.contains = name => preview && name === 'weather-header-preview';
    h.region.querySelector = query => query === selector ? { getBoundingClientRect: () => ({
      left: bounds.left, top: bounds.top + availableHeight, width: bounds.width, height: bounds.height - availableHeight,
    }) } : null;
    h.overlay.dataset.orbRole = kind;
    h.overlay.classList = { contains: name => !preview && name === 'weather-orb-overlay--dropdown' };
    h.overlay.getBoundingClientRect = () => ({ left: 220 + parseFloat(h.styles.get('--orb-sky-x') || 0), top: 50 + parseFloat(h.styles.get('--orb-sky-y') || 0), width, height: width });
    for (availableHeight of [radius * 2 + .25, radius * 2 - 12, 0]) {
      for (const x of [0, .5, 1]) for (const y of [0, .5, 1]) {
        const part = { active: true, opacity: .72, sky: { x, y } }, before = structuredClone(part);
        applySkyPosition(h.overlay, part);
        assert.deepEqual(part, before);
        const rect = h.overlay.getBoundingClientRect(), centreY = rect.top + width / 2;
        assert.equal(rect.width, width); assert.equal(rect.height, width);
        assert.ok(centreY - radius >= bounds.top - .001 && centreY + radius <= bounds.bottom + .001,
          `${variant}/${kind}: an undersized control gap must not push the disc out of the original widget`);
        if (availableHeight >= radius * 2) assert.ok(centreY + radius <= bounds.top + availableHeight + .001,
          'a gap wider than the diameter must contain the disc even without the normal 4px padding');
        const optical = skyOpticalCenter(h.overlay);
        assert.ok(Math.abs(optical.x - (1 - x)) < .0001);
        assert.ok(Math.abs(optical.y - y) < .0001);
      }
    }
  }
});

test('both Moon views keep localized accessibility and boundary state without visible captions or position changes', () => {
  for (const variant of ['preview', 'dropdown']) {
    const h = motionHarness(); h.overlay.dataset.orbRole = 'moon';
    h.region.classList.contains = name => variant === 'preview' && name === 'weather-header-preview';
    const below = { active: true, opacity: .72, isBoundaryIndicator: true, sky: { x: 1, y: .5 } };
    let position;
    for (const [lang, name, caption] of [['ru', 'Луна', 'Под горизонтом'], ['uk', 'Місяць', 'Під горизонтом'], ['de', 'Mond', 'Unter dem Horizont'], ['en', 'Moon', 'Below horizon']]) {
      applySkyPosition(h.overlay, below, null, lang);
      assert.equal(h.overlay.dataset.orbBelowHorizon, 'true');
      assert.equal(h.children.length, 0, 'a visible caption must never be created');
      assert.equal(h.attributes.get('role'), 'img');
      assert.equal(h.attributes.get('aria-label'), `${name} — ${caption}`);
      assert.equal(h.styles.get('--orb-moon-sun-contrast'), undefined, 'Moon updates cannot reset glare attenuation applied by the Sun');
      const actual = { rect: h.overlay.getBoundingClientRect(), optical: skyOpticalCenter(h.overlay) };
      if (position) assert.deepEqual(actual, position, 'localization cannot displace the physical portrait or optical axis');
      else position = actual;
      assert.equal(below.active, true); assert.equal(below.opacity, .72);
      h.advance(1000);
    }
    assert.doesNotMatch(h.root.children[0].textContent, /weather-orb-horizon-label|--orb-label-/u);
    applySkyPosition(h.overlay, { active: true, sky: { x: .9, y: .4 } }, null, 'ru');
    assert.equal(h.overlay.dataset.orbBelowHorizon, 'false'); assert.equal(h.children.length, 0);
    assert.equal(h.attributes.get('aria-label'), 'Луна');
  }
});

test('updating either mounted Moon view removes a stale caption without recreating it', () => {
  for (const variant of ['preview', 'dropdown']) {
    const h = motionHarness(); h.overlay.dataset.orbRole = 'moon';
    h.region.classList.contains = name => variant === 'preview' && name === 'weather-header-preview';
    const stale = { className: 'weather-orb-horizon-label', remove() { h.children.splice(h.children.indexOf(this), 1); } };
    h.children.push(stale);
    h.region.querySelectorAll = selector => selector === '.weather-orb-horizon-label' ? [...h.children] : [];
    const below = { active: true, isBoundaryIndicator: true, sky: { x: 1, y: .5 } };
    applySkyPosition(h.overlay, below, null, 'ru');
    assert.equal(h.children.length, 0); assert.equal(h.overlay.dataset.orbBelowHorizon, 'true');
    const position = h.overlay.getBoundingClientRect();
    applySkyPosition(h.overlay, below, null, 'ru');
    assert.equal(h.children.length, 0); assert.deepEqual(h.overlay.getBoundingClientRect(), position);
  }
});

test('cloud rise never moves either disc outside the visible widget in either panel', () => {
  const positions = Array.from({ length: 24 }, (_, index) => astronomy.projectSkyPosition({
    elevationDeg: 0, azimuthDeg: index * 15,
  }));
  positions.push(astronomy.projectSkyPosition({ elevationDeg: 90, azimuthDeg: 0 }));
  for (const variant of ['preview', 'dropdown']) for (const [kind, width, factor] of [['sun', 68, .247], ['moon', 106, .255]]) {
    const h = motionHarness();
    const bounds = variant === 'preview'
      ? { left: 12, top: 54, right: 363, bottom: 132, width: 351, height: 78 }
      : { left: 0, top: 0, right: 520, bottom: 220, width: 520, height: 220 };
    h.region.getBoundingClientRect = () => bounds;
    h.region.classList.contains = name => variant === 'preview' && name === 'weather-header-preview';
    h.overlay.dataset.orbRole = kind;
    h.overlay.classList = { contains: name => variant === 'dropdown' && name === 'weather-orb-overlay--dropdown' };
    h.overlay.getBoundingClientRect = () => ({ left: 220 + parseFloat(h.styles.get('--orb-sky-x') || 0), top: 50 + parseFloat(h.styles.get('--orb-sky-y') || 0), width, height: width });
    const sample = (rise, sky) => {
      h.styles.set('--header-weather-cloud-rise', rise);
      const part = { active: true, opacity: .72, sky };
      const before = structuredClone(part);
      applySkyPosition(h.overlay, part);
      assert.deepEqual(part, before, 'display framing must not alter astronomical coordinates or visibility');
      const rect = h.overlay.getBoundingClientRect();
      assert.equal(rect.width, width); assert.equal(rect.height, width);
      const point = { x: rect.left + width / 2, y: rect.top + width / 2 }, radius = width * factor;
      assert.ok(point.x - radius >= bounds.left - .001 && point.x + radius <= bounds.right + .001);
      assert.ok(point.y - radius >= bounds.top - .001 && point.y + radius <= bounds.bottom + .001);
      const optical = skyOpticalCenter(h.overlay);
      assert.ok(Math.abs(optical.x - (1 - sky.x)) < .0001);
      assert.ok(Math.abs(optical.y - sky.y) < .0001, 'the optical axis uses the same widget frame as the disc');
      return point;
    };
    for (const sky of positions) {
      const baseline = sample('0px', sky);
      for (const rise of ['36px', '80px']) assert.deepEqual(sample(rise, sky), baseline,
        `${variant}/${kind}: cloud rise cannot move horizon azimuth ${sky.azimuthDeg}`);
    }
    const north = positions[0], baselineTop = sample('0px', north);
    for (const invalid of ['-56px', '', 'invalid', 'Infinity']) assert.deepEqual(sample(invalid, north), baselineTop);
  }
});

test('a remounted widget reinstalls the sky stylesheet after clearing the same ShadowRoot', () => {
  const h = motionHarness(), part = { sky: { x: .5, y: .5 } };
  applySkyPosition(h.overlay, part);
  const old = h.root.children[0];
  h.root.children.length = 0; old.parentNode = null;
  applySkyPosition(h.overlay, part);
  assert.equal(h.root.children.length, 1);
  assert.notEqual(h.root.children[0], old);
});

test('standalone sky demonstrations install their style in the document head', () => {
  const h = motionHarness();
  h.root.nodeType = 9;
  h.root.head = { children: [], append(node) { this.children.push(node); node.parentNode = this; } };
  applySkyPosition(h.overlay, { sky: { x: .5, y: .5 } });
  assert.equal(h.root.children.length, 0); assert.equal(h.root.head.children.length, 1);
});

test('Sun disappearance restores Moon contrast even after its source box becomes hidden', () => {
  const h = motionHarness(), moonStyles = new Map([['--orb-moon-sun-contrast', '0']]);
  const originalQuery = h.region.querySelector;
  h.region.querySelector = selector => selector === '[data-orb-role="moon"]'
    ? { style: { setProperty: (name, value) => moonStyles.set(name, value) } } : originalQuery(selector);
  h.overlay.getBoundingClientRect = () => ({ width: 0, height: 0 });
  applySkyPosition(h.overlay, { active: false, opacity: 0, sky: { x: .5, y: 1 } });
  assert.equal(moonStyles.get('--orb-moon-sun-contrast'), '1');
  assert.deepEqual(h.overlay.__getWeatherSkyOpticalCenter(), { x: .5, y: 1, space: 'logical' },
    'a collapsed initial layout retains its astronomical camera without consulting a hidden canvas');
  applySkyPosition(h.overlay, { sky: { x: NaN, y: 1 } });
  assert.equal(h.overlay.__getWeatherSkyOpticalCenter(), null, 'invalid sky data clears the previous optical target');
});

const shellStack = readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8').then(source => {
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script', range: true });
  let declaration;
  const visit = node => {
    if (!node || typeof node !== 'object' || declaration) return;
    if (node.type === 'VariableDeclarator' && node.id?.name === 'applyOrbStack') { declaration = node.init; return; }
    for (const [key, value] of Object.entries(node)) if (key !== 'range') {
      if (Array.isArray(value)) value.forEach(visit); else visit(value);
    }
  };
  visit(ast); assert.ok(declaration);
  return source.slice(...declaration.range);
});

test('a failed optional sky UI module keeps the original astronomical clock available', async () => {
  const source = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script', range: true });
  let declaration;
  const visit = node => {
    if (!node || typeof node !== 'object' || declaration) return;
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'loadHeaderWeatherSolarClockModule') { declaration = node; return; }
    for (const [key, value] of Object.entries(node)) if (key !== 'range') {
      if (Array.isArray(value)) value.forEach(visit); else visit(value);
    }
  };
  visit(ast); assert.ok(declaration);
  const calls = [], fallback = { ...astronomy };
  const loadModule = async url => {
    calls.push(new URL(url));
    if (url.includes('header-weather-sky-motion.js')) throw new Error('Temporary optional module failure');
    return fallback;
  };
  const body = source.slice(...declaration.range).replace(/\bimport\s*\(/g, 'loadModule(');
  const load = new Function('loadModule', 'resolveHeaderWeatherSunSceneModuleUrl', `
    let headerWeatherSolarClockModulePromise = null, headerWeatherSolarClockModuleRetry = 0, drawWeatherOrbFrame;
    ${body}
    return loadHeaderWeatherSolarClockModule;
  `)(loadModule, () => 'https://preview.example/assets/js/header-weather-sun-scene.js?v=qa-current');
  assert.equal(await load(), fallback);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(url => url.pathname), ['/assets/js/header-weather-sky-motion.js', '/assets/js/weather-solar-time.js']);
  assert.ok(calls.every(url => url.origin === 'https://preview.example' && url.searchParams.get('v') === 'qa-current'));
});

test('the actual shell passes physical sky visibility to both source lifecycles and forwards forecast time', async () => {
  const expression = await shellStack, sources = [], sky = [], times = [], satellite = [];
  const geoState = { ...coordinates, timeMs: Date.parse('2026-11-06T18:00:00Z') };
  const clock = { ...astronomy, withSkyPresentation, applySkyPositions: (stack, moon, sun) => sky.push([stack.moon.kind, moon], [stack.sun.kind, sun]),
    solarPosition(time, ...args) { times.push(time); return astronomy.solarPosition(time, ...args); } };
  const bindings = { host: { __weatherSolarClock: clock }, solarClock: { ...clock, applyHeaderWeatherOrbAtmosphere: () => {} },
    presentation: presentation(false), geoState, orbAtmosphere: {},
    sunAssetConfig: { type: 'header-sun' }, moonAssetConfig: { type: 'video-keyed' },
    resolveHeaderWeatherOrbFixedLayout: () => ({}), applyHeaderWeatherOrbCrossfade: () => {}, applyHeaderWeatherOrbLayout: () => {},
    setHeaderWeatherOrbSource: (overlay, kind) => sources.push([overlay.kind, kind]),
    syncHeaderWeatherSatelliteClouds: (_host, overlay, scene, moon, active) => satellite.push({ overlay, scene, moon, active }),
    updateHeaderWeatherSunSceneGeo: () => {}, stopHeaderWeatherSunScene: () => {}, getHeaderWeatherPressureLang: () => 'ru' };
  const apply = new Function(...Object.keys(bindings), `return ${expression};`)(...Object.values(bindings));
  const stack = { sun: { kind: 'sun' }, moon: { kind: 'moon' } };
  const current = { presentation: bindings.presentation, geoState };
  apply(stack, true, {}, current, withSkyPresentation(current.presentation, geoState, clock));
  assert.deepEqual(sources, [['moon', 'moon'], ['sun', null]]);
  assert.equal(sky[0][1].isBoundaryIndicator, true);
  assert.equal(sky[1][1].active, false);
  assert.deepEqual(satellite[0], { overlay: stack.moon, scene: geoState, moon: sky[0][1], active: true });
  const selectedTime = Date.parse('2026-11-09T11:00:00Z');
  const forecast = { presentation: presentation(true), geoState: { ...geoState, appearanceTimeMs: selectedTime } };
  apply(stack, true, {}, forecast, withSkyPresentation(forecast.presentation, forecast.geoState, clock));
  assert.equal(times.at(-1), selectedTime);
  assert.equal(satellite.at(-1).scene.appearanceTimeMs, selectedTime);
});

test('subpixel sky movement reuses the measured lane across 120 display callbacks', () => {
  const h = motionHarness();
  applySkyPosition(h.overlay, { sky: { x: .5, y: .4 } });
  h.advance(1000);
  applySkyPosition(h.overlay, { sky: { x: .5004, y: .4004 } });
  h.overlay.getBoundingClientRect = () => assert.fail('forced layout between clock updates');
  let lastX = .501;
  for (let frame = 0; frame < 120; frame++) {
    h.advance(1000 / 120);
    const center = skyOpticalCenter(h.overlay);
    assert.ok(center.x <= lastX);
    lastX = center.x;
  }
  assert.ok(Math.abs(lastX - .4996) < .00001);
});

test('a dense deck dims the disc continuously and local optical depth only affects current weather', () => {
  const geo = { latitude: 51.65, longitude: 7.8, timeMs: Date.parse('2026-12-17T11:30:00Z') };
  const disc = (cover, tau, context = geo) => withSkyPresentation(presentation(true), context, astronomy, {
    mode: 'overcast', starCloudCover: cover, columnOpticalThickness: tau,
  }).sun;
  assert.equal(disc(.5, 10.78).opacity, disc(0).opacity);
  assert.ok(disc(.75).opacity > disc(.88).opacity);
  assert.ok(disc(.88).opacity > disc(.94).opacity);
  assert.ok(disc(.94).opacity < .01);
  assert.equal(disc(.88, 10.78).active, false);
  assert.equal(disc(.88, 10.78, { ...geo, appearanceTimeMs: geo.timeMs }).opacity, disc(.88).opacity);
});

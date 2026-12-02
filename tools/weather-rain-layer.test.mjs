import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeaderWeatherRainLayer } from '../assets/js/header-weather-rain-layer.js';
import { paintRainGlass } from '../assets/js/weather-rain-glass.js';

function fixture({ width = 375, height = 140, reduced = false, contextAvailable = true, observerError = false } = {}) {
  const events = new Map(), mediaEvents = new Set(), queue = new Map(), calls = [], strokes = [], fills = [];
  let id = 0;
  const style = { cssText: '', values: new Map(), setProperty(key, value, priority) { this.values.set(key, { value, priority }); } };
  const context = {
    clears: 0, paints: 0, points: [], transforms: [],
    setTransform(...args) { this.transforms.push(args); },
    clearRect() { this.clears++; strokes.length = 0; fills.length = 0; },
    createLinearGradient(...coordinates) { const stops = []; return { coordinates, stops, addColorStop(...stop) { stops.push(stop); } }; },
    createRadialGradient(...coordinates) { return this.createLinearGradient(...coordinates); },
    beginPath() { this.points = []; }, moveTo(x, y) { this.points.push([x, y]); }, lineTo(x, y) { this.points.push([x, y]); },
    bezierCurveTo(...points) { this.points.push(points); }, quadraticCurveTo(...points) { this.points.push(points); }, closePath() {},
    stroke() { this.paints++; strokes.push({ points: this.points.map(point => [...point]), width: this.lineWidth, color: this.strokeStyle }); },
    ellipse(...args) { this.points.push(args); },
    fill() { this.paints++; fills.push({ ellipses: this.points.map(point => [...point]), color: this.fillStyle }); },
  };
  const canvas = { style, dataset: {}, attributes: {}, setAttribute(key, value) { this.attributes[key] = value; }, getContext(type) { calls.push(type); return contextAvailable ? context : null; }, remove() { container.children = container.children.filter(n => n !== this); } };
  const media = { matches: reduced, addEventListener(_, listener) { mediaEvents.add(listener); }, removeEventListener(_, listener) { mediaEvents.delete(listener); } };
  const observers = [];
  class Observer {
    constructor(callback) { if (observerError === true || observerError === observers.length + 1) throw new Error('observer failed'); this.callback = callback; observers.push(this); }
    observe(target) { this.target = target; }
    disconnect() { this.disconnected = true; }
  }
  const view = { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 3, matchMedia: () => media, ResizeObserver: Observer, IntersectionObserver: Observer,
    requestAnimationFrame(callback) { queue.set(++id, callback); return id; }, cancelAnimationFrame(token) { queue.delete(token); }, addEventListener() {}, removeEventListener() {} };
  const document = { hidden: false, visibilityState: 'visible', defaultView: view, createElement(type) { assert.equal(type, 'canvas'); return canvas; }, addEventListener(name, listener) { events.set(name, listener); }, removeEventListener(name) { events.delete(name); } };
  const container = { ownerDocument: document, children: [{ name: 'existing child' }], width, height, appendChild(node) { this.children.push(node); }, getBoundingClientRect() { return { width: this.width, height: this.height, left: 0, top: 0, right: this.width, bottom: this.height }; } };
  return { canvas, container, context, calls, strokes, fills, events, media, mediaEvents, queue, observers,
    frame(time) { const callbacks = [...queue.values()]; queue.clear(); for (const callback of callbacks) callback(time); },
    reduce(value) { media.matches = value; for (const listener of mediaEvents) listener(); },
    visible(value) { document.hidden = !value; document.visibilityState = value ? 'visible' : 'hidden'; events.get('visibilitychange')?.(); },
    intersect(value) { observers[1].callback([{ target: container, isIntersecting: value }]); },
  };
}

const rainy = { kind: 'rain', precipitationMm: 3, windKph: 25, windDegree: 90 };
const airTraces = fixture => fixture.strokes.filter(stroke => stroke.points.length === 2);
const isGlassLens = fill => fill.color?.stops?.filter(([offset, rgba]) => offset > .3 && offset < .65 && rgba.endsWith(',0)')).length >= 2;

test('native transparent canvas supports 3x on mobile and owns only its leaf', () => {
  const f = fixture(), layer = createHeaderWeatherRainLayer(f.container, rainy);
  assert.deepEqual(f.calls, ['2d']); assert.equal(f.canvas.dataset.weatherLayer, 'rain'); assert.equal(f.canvas.attributes['aria-hidden'], 'true');
  assert.equal(f.canvas.width, 1125); assert.equal(f.canvas.height, 420); assert.deepEqual(f.context.transforms[0], [3, 0, 0, 3, 0, 0]);
  for (const property of ['pointer-events:none!important', 'z-index:200!important', 'transform:none!important', 'filter:none!important', 'mix-blend-mode:normal!important']) assert.ok(f.canvas.style.cssText.includes(property));
  assert.ok(f.strokes.length > 5); assert.equal(f.queue.size, 1);
  layer.dispose(); assert.equal(f.container.children.length, 1); assert.equal(f.container.children[0].name, 'existing child');
});

test('a large rain surface retains an exact transform within its pixel budget', () => {
  const f = fixture({ width: 1200, height: 900 });
  const layer = createHeaderWeatherRainLayer(f.container, rainy);
  assert.ok(f.canvas.width * f.canvas.height <= 1300000);
  assert.ok(f.canvas.width > 1200 && f.canvas.width < 3600);
  assert.deepEqual(f.context.transforms[0], [f.canvas.width / 1200, 0, 0, f.canvas.height / 900, 0, 0]);
  layer.dispose();
});

test('drawing commands move at up to 30 fps and contain varied gradient trails', () => {
  const f = fixture(), layer = createHeaderWeatherRainLayer(f.container, rainy), initial = f.strokes.map(stroke => stroke.points.map(point => [...point]));
  const paints = f.context.paints;
  f.frame(0); f.frame(16); assert.equal(f.context.paints, paints);
  f.frame(34); assert.notDeepEqual(f.strokes.map(stroke => stroke.points), initial);
  assert.ok(new Set(f.strokes.map(stroke => stroke.width)).size > 3);
  const gradients = f.strokes.filter(stroke => typeof stroke.color === 'object');
  assert.ok(gradients.length > 5); assert.match(gradients[0].color.stops[0][1], /,0\)$/);
  assert.ok(gradients.every(stroke => stroke.points.flat().every(Number.isFinite)));
  assert.ok(gradients.every(stroke => Math.hypot(stroke.points[1][0] - stroke.points[0][0], stroke.points[1][1] - stroke.points[0][1]) < 10));
  const airborne = f.fills.slice(0, f.strokes.length);
  assert.ok(airborne.length > 5);
  assert.ok(airborne.every(fill => fill.ellipses[0][2] < .6 && fill.ellipses[0][3] <= fill.ellipses[0][2]));
  assert.ok(f.fills.slice(airborne.length).some(isGlassLens), 'wet glass is distinct from airborne streaks');
  layer.dispose();
});

test('weather mapping changes density and wind slope while invalid extremes remain finite', () => {
  const f = fixture({ width: 700, height: 220 }), layer = createHeaderWeatherRainLayer(f.container, { ...rainy, precipitationMm: 0, windKph: 0 });
  const drizzle = f.strokes.length;
  layer.update({ ...rainy, precipitationMm: 100, windKph: 180 });
  f.frame(0); for (let time = 40; time <= 1200; time += 40) f.frame(time);
  assert.ok(f.strokes.length > drizzle);
  const downwind = f.strokes.filter(stroke => typeof stroke.color === 'object');
  assert.ok(downwind.every(stroke => stroke.points[1][0] < stroke.points[0][0]));
  layer.update({ ...rainy, precipitationMm: Infinity, windKph: NaN, windDegree: -1080 });
  assert.ok(f.strokes.every(stroke => stroke.points.flat().every(Number.isFinite)));
  assert.doesNotThrow(() => layer.update({ kind: 'rain', windKph: Symbol('invalid'), windDegree: {}, precipitationMm: [] }));
  layer.update(null); assert.equal(f.queue.size, 0); assert.equal(f.canvas.style.values.get('display').value, 'none');
  layer.dispose();
});

test('changing wind and intensity preserves live positions and fades new drops in', () => {
  const f = fixture(), layer = createHeaderWeatherRainLayer(f.container, { ...rainy, precipitationMm: .2, windKph: 0 });
  f.frame(0); f.frame(40);
  const before = f.strokes.map(stroke => [...stroke.points[1]]), count = f.strokes.length;
  layer.update({ ...rainy, precipitationMm: 20, windDegree: 270, windKph: 90 });
  assert.deepEqual(f.strokes.map(stroke => stroke.points[1]), before, 'weather refresh must not recompute phase positions');
  assert.equal(f.strokes.length, count, 'density does not pop to the new count on refresh');
  f.frame(80);
  assert.ok(f.strokes.length > count);
  for (let index = 0; index < before.length; index++) {
    const [x, y] = before[index];
    if (x > 30 && x < 340 && y > 0 && y < 110) assert.ok(Math.hypot(f.strokes[index].points[1][0] - x, f.strokes[index].points[1][1] - y) < 25);
  }
  layer.dispose();
});

test('drizzle, rain and hail have distinct density and shapes without an invented ground plane', () => {
  const drizzle = fixture(), rain = fixture(), hail = fixture();
  const layers = [
    createHeaderWeatherRainLayer(drizzle.container, { kind: 'drizzle', precipitationMm: .2 }),
    createHeaderWeatherRainLayer(rain.container, { kind: 'rain', precipitationMm: 12 }),
    createHeaderWeatherRainLayer(hail.container, { kind: 'hail', precipitationMm: null, intensity: 'heavy' }),
  ];
  assert.ok(rain.strokes.length > drizzle.strokes.length * 2);
  const longest = f => Math.max(...airTraces(f).map(stroke => stroke.points[1][1] - stroke.points[0][1]));
  assert.ok(longest(drizzle) < longest(rain));
  assert.equal(hail.fills.length, hail.strokes.length * 2, 'ice pellets have their own body and a separate glint');
  assert.ok(hail.fills.some(fill => fill.ellipses[0][2] > 1));
  assert.ok([drizzle, rain, hail].every(f => f.strokes.every(stroke => stroke.points.length === 2 || stroke.points.length === 1 && stroke.points[0].length === 7)), 'there are only airborne traces and small glass impact arcs');
  layers.forEach(layer => layer.dispose());
});

test('wet snow combines drifting soft flakes and finer raindrops, and showers vary density over time', () => {
  const mixed = fixture(), steady = fixture(), shower = fixture();
  const layers = [
    createHeaderWeatherRainLayer(mixed.container, { ...rainy, kind: 'mixed' }),
    createHeaderWeatherRainLayer(steady.container, rainy),
    createHeaderWeatherRainLayer(shower.container, { ...rainy, showers: true }),
  ];
  try {
    assert.ok(mixed.strokes.length > 5);
    assert.ok(mixed.strokes.length < steady.strokes.length);
    const flakes = mixed.fills.filter(fill => fill.color?.stops?.length === 3 && fill.color.stops.at(-1)[1].endsWith(',0)'));
    assert.ok(flakes.length > 5);
    assert.ok(flakes.some(fill => fill.ellipses[0][2] > 1));
    assert.ok(flakes.every(fill => fill.color.stops.at(-1)[1].endsWith(',0)')));
    const start = [...flakes[0].ellipses[0].slice(0, 2)];
    const startRainY = mixed.strokes[0].points[1][1];
    mixed.frame(0); mixed.frame(40);
    const currentFlake = mixed.fills.find(fill => fill.color?.stops?.length === 3 && fill.color.stops.at(-1)[1].endsWith(',0)')).ellipses[0];
    assert.ok(Math.abs(currentFlake[1] - start[1]) < Math.abs(mixed.strokes[0].points[1][1] - startRainY));
    assert.equal(steady.strokes.length, shower.strokes.length);
    for (let time = 0; time <= 2200; time += 40) { steady.frame(time); shower.frame(time); }
    assert.ok(shower.strokes.length > steady.strokes.length);
    for (let time = 2240; time <= 7300; time += 40) { steady.frame(time); shower.frame(time); }
    assert.ok(shower.strokes.length < steady.strokes.length);
  } finally {
    layers.forEach(layer => layer.dispose());
  }
});

test('missing rates respect the category while numeric rates control density and unsupported kinds stay clear', () => {
  const light = fixture(), heavy = fixture(), measured = fixture(), clear = fixture();
  const layers = [
    createHeaderWeatherRainLayer(light.container, { kind: 'rain', precipitationMm: null, intensity: 'light' }),
    createHeaderWeatherRainLayer(heavy.container, { kind: 'rain', precipitationMm: null, intensity: 'heavy' }),
    createHeaderWeatherRainLayer(measured.container, { kind: 'rain', precipitationMm: .1, intensity: 'heavy' }),
    createHeaderWeatherRainLayer(clear.container, { kind: 'snow', precipitationMm: 20 }),
  ];
  assert.ok(heavy.strokes.length > light.strokes.length);
  assert.ok(measured.strokes.length < light.strokes.length, 'known rate takes precedence over categorical fallback');
  assert.equal(clear.strokes.length, 0); assert.equal(clear.queue.size, 0); assert.equal(clear.canvas.hidden, true);
  layers.forEach(layer => layer.dispose());
});

test('rain→clear→rain clears, hides, and resumes without accumulating animation loops', () => {
  const f = fixture(), layer = createHeaderWeatherRainLayer(f.container, rainy);
  layer.update({ kind: 'none' });
  assert.equal(f.queue.size, 0); assert.equal(f.strokes.length, 0); assert.equal(f.canvas.hidden, true);
  assert.deepEqual(f.canvas.style.values.get('visibility'), { value: 'hidden', priority: 'important' });
  layer.update(rainy); layer.update(rainy); assert.equal(f.queue.size, 1); assert.equal(f.canvas.hidden, false);
  layer.dispose(); layer.dispose(); layer.update(rainy); assert.equal(f.queue.size, 0);
});

test('hidden and offscreen rain pause while reduced motion keeps one gentler animation loop', () => {
  const f = fixture(), layer = createHeaderWeatherRainLayer(f.container, rainy);
  f.visible(false); assert.equal(f.queue.size, 0);
  const paints = f.context.paints; f.frame(5000); assert.equal(f.context.paints, paints);
  f.visible(true); assert.equal(f.queue.size, 1);
  f.intersect(false); assert.equal(f.queue.size, 0);
  f.intersect(true); assert.equal(f.queue.size, 1);
  f.reduce(true); assert.equal(f.queue.size, 1); assert.ok(f.context.paints > paints);
  f.reduce(false); assert.equal(f.queue.size, 1);
  layer.dispose(); assert.equal(f.events.size, 0); assert.equal(f.mediaEvents.size, 0); assert.ok(f.observers.every(o => o.disconnected));
});

test('reduced motion moves fewer drops and limits drawing to fifteen frames a second', () => {
  const f = fixture({ reduced: true }), full = fixture();
  const layer = createHeaderWeatherRainLayer(f.container, rainy);
  const fullLayer = createHeaderWeatherRainLayer(full.container, rainy);
  assert.ok(f.strokes.length > 0 && f.strokes.length < full.strokes.length);
  assert.equal(f.queue.size, 1);
  const initialY = f.strokes[0].points[1][1];
  const paints = f.context.paints; layer.update(rainy); assert.equal(f.context.paints, paints);
  f.frame(0); full.frame(0); f.frame(40); full.frame(40);
  assert.equal(f.context.paints, paints);
  f.frame(80); full.frame(80);
  const slowDelta = f.strokes[0].points[1][1] - initialY;
  assert.ok(slowDelta > 0 && slowDelta < full.strokes[0].points[1][1] - initialY);
  f.container.width = 200; f.container.height = 100; f.observers[0].callback();
  assert.equal(f.canvas.width, 600); assert.equal(f.canvas.height, 300); assert.equal(f.queue.size, 1);
  fullLayer.dispose();
  layer.dispose();
});

test('reduced motion updates density and wind direction without replacing its loop', () => {
  const f = fixture({ reduced: true }), layer = createHeaderWeatherRainLayer(f.container, { kind: 'rain', precipitationMm: .1, windKph: 0 });
  const light = f.strokes.length;
  layer.update({ kind: 'rain', precipitationMm: 30, windKph: 80, windDegree: 90 });
  assert.ok(f.strokes.length > light);
  assert.ok(airTraces(f).every(stroke => stroke.points[1][0] < stroke.points[0][0]));
  assert.equal(f.queue.size, 1);
  layer.dispose();
});

test('glass beads expose the sky through their center and produce a brief local splash', () => {
  const f = fixture();
  const options = { seed: 39, strength: .8 };
  const at = time => {
    f.context.clearRect();
    paintRainGlass(f.context, 415, 180, time, options);
    return [...f.fills];
  };
  const initial = at(0);
  const lenses = initial.filter(isGlassLens);
  assert.ok(lenses.length >= 12);
  assert.notDeepEqual(initial, at(3));
  assert.equal(JSON.stringify(initial), JSON.stringify(at(0)), 'the phase determines the frame independently of prior paint calls');
  const contactFrames = Array.from({ length: 44 }, (_, index) => at(index / 20));
  assert.ok(contactFrames.some(frame => frame.some(fill =>
    typeof fill.color === 'string' && fill.color.startsWith('rgba(201,222,230,') && fill.ellipses[0][2] < .8)));
  assert.ok(f.strokes.every(stroke => stroke.points[0]?.length === 7 && stroke.width < 1), 'any impact rim is a small local arc');
  f.context.clearRect();
  paintRainGlass(f.context, 410, 180, 0, { strength: 0 });
  assert.equal(f.fills.length, 0);
});

test('expanded glass optics have translucent irregular rims, short splashes and tapered tracks', () => {
  const f = fixture();
  const frame = (time, surface, opacity = 1, compact = false) => {
    f.context.clearRect();
    paintRainGlass(f.context, 415, 180, time, { seed: 39, strength: .8, surface, opacity, compact });
    return { fills: [...f.fills], splashes: [...f.strokes] };
  };
  const header = frame(3, 'header'), menu = frame(3, 'menu');
  const rims = header.fills.filter(isGlassLens);
  assert.ok(rims.length > 10);
  assert.ok(rims.some(rim => rim.ellipses[0]?.length === 7), 'small contacts can be round');
  assert.ok(rims.some(rim => rim.ellipses.filter(points => points.length === 6).length === 4), 'larger contacts are irregular');
  assert.notEqual(JSON.stringify(header), JSON.stringify(menu), 'profiles place different sized beads for the same frame and region size');
  const samples = Array.from({ length: 60 }, (_, index) => frame(index / 20, 'header'));
  assert.ok(samples.some(({ splashes }) => splashes.some(splash => splash.points[0]?.length === 7 && splash.width < 1)));
  assert.ok(samples.some(({ fills }) => fills.some(fill => fill.color?.stops?.length === 4 &&
    fill.ellipses.filter(points => points.length === 4).length === 2)));
  assert.equal(JSON.stringify(frame(3, 'header')), JSON.stringify(header), 'previous paint calls never change a tracked bead');
  const dimRims = frame(3, 'header', .5).fills.filter(isGlassLens);
  assert.deepEqual(dimRims.map(rim => rim.ellipses), rims.map(rim => rim.ellipses));
  const highlightAlpha = rim => Number(rim.color.stops[5][1].split(',').at(-1).slice(0, -1));
  assert.equal(highlightAlpha(dimRims[0]), highlightAlpha(rims[0]) * .5);
  assert.deepEqual(frame(3, 'header', 0), { fills: [], splashes: [] });
  assert.equal(JSON.stringify(frame(3, 'header', 1, true)), JSON.stringify(frame(3, undefined, 1, true)),
    'the compact card uses its own optical profile instead of the full header settings');
});

test('unavailable2D and partial observer setup throw after releasing only owned resources', () => {
  const unavailable = fixture({ contextAvailable: false });
  assert.throws(() => createHeaderWeatherRainLayer(unavailable.container, rainy), /canvas unavailable/);
  assert.equal(unavailable.container.children.length, 1);
  const partial = fixture({ observerError: 2 });
  assert.throws(() => createHeaderWeatherRainLayer(partial.container, rainy), /observer failed/);
  assert.equal(partial.container.children.length, 1); assert.equal(partial.events.size, 0); assert.equal(partial.mediaEvents.size, 0); assert.equal(partial.queue.size, 0);
  assert.ok(partial.observers[0].disconnected);
});

test('a detached container stops its own frame immediately before observer delivery', () => {
  const f = fixture(), layer = createHeaderWeatherRainLayer(f.container, rainy);
  f.container.isConnected = false; f.frame(100); assert.equal(f.queue.size, 0);
  layer.update(rainy); assert.equal(f.canvas.hidden, true); assert.equal(f.queue.size, 0);
  layer.dispose();
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHeaderWeatherRainLayer } from '../assets/js/header-weather-rain-layer.js';
import { headerWeatherRainOptions } from '../assets/js/header-weather-rain-integration.js';
import { precipitationTerminalMps, reducedRainSpeedRatio } from '../assets/js/weather-precipitation-motion.js';
import { paintRainGlass } from '../assets/js/weather-rain-glass.js';

function fixture({ width = 375, height = 140, reduced = false, contextAvailable = true, observerError = false,
  imagesReady = false } = {}) {
  const events = new Map(), mediaEvents = new Set(), queue = new Map();
  const calls = [], strokes = [], fills = [], images = [], sprites = [], savedTransforms = [];
  let id = 0;
  const style = { cssText: '', values: new Map(), setProperty(key, value, priority) { this.values.set(key, { value, priority }); } };
  const context = {
    clears: 0, paints: 0, points: [], transforms: [], position: [0, 0], rotation: 0, globalAlpha: 1,
    setTransform(...args) {
      this.transforms.push(args);
      const [sx, , , sy] = this.transforms[0];
      this.position = [args[4] / sx, args[5] / sy];
      this.rotation = Math.atan2(args[1] / sy, args[0] / sx);
    },
    clearRect() { this.clears++; strokes.length = 0; fills.length = 0; sprites.length = 0; },
    createLinearGradient(...coordinates) { const stops = []; return { coordinates, stops, addColorStop(...stop) { stops.push(stop); } }; },
    createRadialGradient(...coordinates) { return this.createLinearGradient(...coordinates); },
    beginPath() { this.points = []; }, moveTo(x, y) { this.points.push([x, y]); }, lineTo(x, y) { this.points.push([x, y]); },
    bezierCurveTo(...points) { this.points.push(points); }, quadraticCurveTo(...points) { this.points.push(points); }, closePath() {},
    stroke() { this.paints++; strokes.push({ points: this.points.map(point => [...point]), width: this.lineWidth, color: this.strokeStyle }); },
    ellipse(...args) { this.points.push(args); },
    fill() { this.paints++; fills.push({ ellipses: this.points.map(point => [...point]), color: this.fillStyle }); },
    save() { savedTransforms.push({ position: this.position, rotation: this.rotation, globalAlpha: this.globalAlpha }); },
    restore() { Object.assign(this, savedTransforms.pop()); },
    translate(x, y) { this.position = [x, y]; },
    rotate(angle) { this.rotation = angle; },
    drawImage(image, ...bounds) {
      this.paints++;
      sprites.push({ image, bounds, position: this.position, rotation: this.rotation, opacity: this.globalAlpha });
    },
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
  const document = {
    hidden: false, visibilityState: 'visible', defaultView: view,
    createElement(type) {
      if (type === 'img') {
        const image = { complete: imagesReady, naturalWidth: imagesReady ? 32 : 0 };
        images.push(image);
        return image;
      }
      assert.equal(type, 'canvas');
      return canvas;
    },
    addEventListener(name, listener) { events.set(name, listener); },
    removeEventListener(name) { events.delete(name); },
  };
  const container = { ownerDocument: document, children: [{ name: 'existing child' }], width, height, appendChild(node) { this.children.push(node); }, getBoundingClientRect() { return { width: this.width, height: this.height, left: 0, top: 0, right: this.width, bottom: this.height }; } };
  return { canvas, container, context, calls, strokes, fills, images, sprites, events, media, mediaEvents, queue, observers,
    frame(time) { const callbacks = [...queue.values()]; queue.clear(); for (const callback of callbacks) callback(time); },
    reduce(value) { media.matches = value; for (const listener of mediaEvents) listener(); },
    visible(value) { document.hidden = !value; document.visibilityState = value ? 'visible' : 'hidden'; events.get('visibilitychange')?.(); },
    intersect(...values) { observers[1].callback(values.map(isIntersecting => ({ target: container, isIntersecting }))); },
  };
}

const rainy = { kind: 'rain', precipitationMm: 3, windKph: 25, windDegree: 90 };
const isWetContact = fill => fill.color?.stops?.length === 5 &&
  fill.color.stops[2][1].startsWith('rgba(174,199,196,');
const createAirLayer = (f, options = rainy) => createHeaderWeatherRainLayer(f.container, options);
const airBeads = f => f.fills.filter(fill => fill.color?.stops?.length === 5 && fill.ellipses.length === 5 &&
  fill.ellipses[0]?.length === 2 && fill.ellipses[1]?.length === 6);
const afterimages = f => f.fills.filter(({ ellipses: path }) => path.length === 4 &&
  path[0].length === 2 && path[1].length === 4 && path[2].length === 2 && path[3].length === 4);
const beadShape = ({ ellipses: [[,y], top, side, bottom] }) => {
  const x = top[4];
  return { x, y, radius: side[4] - x, dome: y - top[5], base: bottom[5] - y };
};
// Dome and underside have a stable ratio even as the projected radius changes.
const beadPositions = f => airBeads(f).map(bead => {
  const { x, y, dome, base } = beadShape(bead);
  return [x, y, Math.round(base / dome * 1e8)];
});
const trackedBeads = (before, after) => {
  const byShape = new Map(after.map(([x, y, shape]) => [shape, [x, y]]));
  return before.flatMap(([x, y, shape]) => byShape.has(shape) ? [[x, y, ...byShape.get(shape)]] : []);
};
const beadRadiusY = bead => (beadShape(bead).dome + beadShape(bead).base) / 2;
const stopAlpha = ([, rgba]) => Number(rgba.split(',').at(-1).slice(0, -1));
// The first particle in the seeded header has this depth and mass.
const referenceFall = (seconds, reduced = false) => (reduced ? (21 + .026452 * 37) * 1.4 : 400 * (.30 + .18 * .026452)) *
  precipitationTerminalMps('rain', .38075) * seconds;

function interiorWindShift(before, after, width, height) {
  return trackedBeads(before, after).reduce((shift, [x, y, nextX]) =>
    x > 40 && x < width - 40 && y > 0 && y < height - 35 ? shift + nextX - x : shift, 0);
}

function workerFixture() {
  const f = fixture();
  const view = f.container.ownerDocument.defaultView;
  const messages = [];
  const timers = new Map();
  let nextTimer = 0;
  let worker, terminated = false;
  view.Worker = class {
    constructor() { worker = this; }
    postMessage(data) { messages.push(data); }
    terminate() { terminated = true; }
  };
  view.OffscreenCanvas = class { getContext() { return null; } };
  view.setTimeout = (callback, delay) => { timers.set(++nextTimer, { callback, delay }); return nextTimer; };
  view.clearTimeout = id => timers.delete(id);
  f.canvas.isConnected = true;
  f.canvas.transferControlToOffscreen = () => ({});
  f.canvas.cloneNode = () => ({ ...f.canvas, dataset: { ...f.canvas.dataset } });
  f.canvas.replaceWith = function(next) {
    f.container.children[f.container.children.indexOf(this)] = next;
    next.parentNode = f.container;
    this.parentNode = null;
  };
  const layer = createAirLayer(f);
  return { f, layer, messages, worker, timers, get terminated() { return terminated; } };
}

test('rain transfers only after the first worker paint and recovers after a context failure', () => {
  const setup = workerFixture();
  const { f, layer, messages, worker, timers } = setup;
  assert.equal(messages.length, 0);
  layer.update({ ...rainy, windDegree: 270 });
  worker.onmessage({ data: 'ready' });
  assert.equal(messages.length, 1);
  assert.ok(messages[0].surface);
  assert.equal(messages[0].pixelWidth, f.canvas.width);
  assert.equal(messages[0].pixelHeight, f.canvas.height);
  assert.equal(f.queue.size, 1);
  worker.onmessage({ data: 'paint' });
  assert.equal(f.container.children.at(-1).dataset.weatherRainEngine, 'worker');
  assert.equal(layer.canvas, f.container.children.at(-1));
  assert.equal(f.queue.size, 0);
  f.visible(false);
  assert.equal(messages.at(-1).playing, false);
  f.visible(true);
  assert.equal(messages.at(-1).playing, true);
  worker.onerror();
  assert.ok(setup.terminated);
  assert.equal(timers.size, 0);
  assert.equal(f.container.children.at(-1), f.canvas);
  assert.equal(layer.canvas, f.canvas);
  assert.equal(f.queue.size, 1);
  layer.dispose();
  worker.onmessage({ data: 'paint' });
  assert.equal(f.container.children.length, 1);
  assert.equal(f.queue.size, 0);
});

test('only visible worker paints renew the deadline and a silent stall restores one local rain loop', () => {
  const setup = workerFixture();
  const { f, layer, worker, timers } = setup;
  const current = () => {
    assert.equal(timers.size, 1);
    return [...timers.values()][0];
  };
  assert.equal(current().delay, 12000);
  worker.onmessage({ data: 'ready' });
  worker.onmessage({ data: 'paint' });
  const first = current();
  assert.equal(first.delay, 3200);
  worker.onmessage({ data: 'frame' });
  layer.update({ ...rainy, windDegree: 270 });
  assert.equal(current(), first, 'diagnostic frames and configuration changes do not replace the heartbeat timer');
  worker.onmessage({ data: 'paint' });
  assert.notEqual(current(), first);
  f.visible(false);
  worker.onmessage({ data: 'paint' });
  assert.equal(timers.size, 0, 'a late paint must not restart a hidden timer');
  f.visible(true);
  const resumed = current();
  f.intersect(false);
  assert.equal(timers.size, 0);
  f.intersect(true);
  resumed.callback();
  assert.equal(setup.terminated, false, 'a stale deadline cannot stop the resumed worker');
  const stalled = current();
  timers.clear();
  stalled.callback();
  assert.equal(setup.terminated, true);
  assert.equal(layer.canvas, f.canvas);
  assert.equal(f.queue.size, 1);
  f.frame(1000);
  worker.onmessage({ data: 'paint' });
  assert.equal(f.queue.size, 1);
  assert.equal(timers.size, 0);
  layer.dispose();
  assert.equal(f.queue.size, 0);
});

test('disposing a running rain worker clears its deadline', () => {
  const { f, layer, worker, timers } = workerFixture();
  worker.onmessage({ data: 'ready' });
  worker.onmessage({ data: 'paint' });
  assert.equal(timers.size, 1);
  layer.dispose();
  assert.equal(timers.size, 0);
  assert.equal(f.queue.size, 0);
});

test('identical weather updates do not measure or reallocate an idle rain surface', () => {
  const f = fixture();
  let measurements = 0, widthChanges = 0, width;
  const bounds = f.container.getBoundingClientRect;
  f.container.getBoundingClientRect = () => { measurements++; return bounds.call(f.container); };
  Object.defineProperty(f.canvas, 'width', {
    get() { return width; }, set(value) { width = value; widthChanges++; },
  });
  const layer = createAirLayer(f, null);
  const initial = [measurements, widthChanges];
  for (let i = 0; i < 10; i++) layer.update(null);
  assert.deepEqual([measurements, widthChanges], initial);
  f.visible(true);
  assert.equal(widthChanges, initial[1]);
  layer.update(rainy);
  assert.ok(f.queue.size);
  f.container.width += 20;
  f.observers[0].callback();
  assert.equal(widthChanges, initial[1] + 1);
  layer.dispose();
});

test('native transparent canvas supports 3x on mobile and owns only its leaf', () => {
  const f = fixture(), layer = createAirLayer(f);
  assert.deepEqual(f.calls, ['2d']); assert.equal(f.canvas.dataset.weatherLayer, 'rain'); assert.equal(f.canvas.attributes['aria-hidden'], 'true');
  assert.equal(f.canvas.width, 1125); assert.equal(f.canvas.height, 420); assert.deepEqual(f.context.transforms[0], [3, 0, 0, 3, 0, 0]);
  for (const property of ['pointer-events:none!important', 'z-index:200!important', 'transform:none!important', 'filter:none!important', 'mix-blend-mode:normal!important']) assert.ok(f.canvas.style.cssText.includes(property));
  assert.ok(airBeads(f).length > 5); assert.equal(f.queue.size, 1);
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

test('airborne drops advance at a normal display refresh with a soft interior highlight and no glass contacts', () => {
  const f = fixture(), layer = createAirLayer(f), initial = beadPositions(f);
  assert.ok(initial.length > 5);
  assert.ok(f.fills.every(fill => !isWetContact(fill)), 'airborne rain never needs an external glass owner');
  const paints = f.context.paints;
  f.frame(0); f.frame(16);
  assert.equal(f.context.paints, paints, '60 Hz display keeps the current frame at 16 ms');
  f.frame(34);
  assert.ok(f.context.paints > paints, 'the second callback paints the full displacement');
  const current = beadPositions(f);
  assert.ok(trackedBeads(initial, current).some(([, y, , nextY]) => nextY > y + 1), 'falling beads visibly move down');
  const beads = airBeads(f);
  assert.ok(beads.length > 5 && new Set(beads.map(beadRadiusY)).size > 3);
  assert.ok(beads.map(beadShape).some(({ base, dome }) => base / dome > .98), 'small drops are almost round');
  assert.ok(beads.map(beadShape).some(({ base, dome }) => base / dome < .87), 'heavier drops flatten below their dome');
  assert.ok(beads.every(bead => bead.ellipses.flat().every(Number.isFinite) && beadRadiusY(bead) < 3));
  for (const { color: { stops } } of beads) {
    const [rim, highlight, body, shadow, base] = stops.map(stopAlpha);
    assert.ok(highlight > body && body > shadow && body > rim && body > base && highlight < .85);
  }
  const trails = afterimages(f);
  assert.equal(f.fills.length, beads.length + trails.length, 'the native canvas paints only drop bodies and short airborne trails');
  assert.ok(f.fills.every(fill => !isWetContact(fill)), 'no persistent wet contacts or separate glints are painted');
  assert.equal(f.strokes.length, 0, 'airborne drops have no outlined contours or long stroke');
  layer.dispose();
});

test('weather mapping changes density and drives opposite east and west trajectories', () => {
  const f = fixture({ width: 700, height: 220 }), layer = createAirLayer(f, { ...rainy, precipitationMm: 0, windKph: 0 });
  const drizzle = airBeads(f).length;
  layer.update({ ...rainy, precipitationMm: 100, windKph: 180 });
  f.frame(0); for (let time = 40; time <= 1200; time += 40) f.frame(time);
  assert.ok(airBeads(f).length > drizzle);
  const before = beadPositions(f);
  f.frame(1240);
  assert.ok(interiorWindShift(before, beadPositions(f), 700, 220) < -5);
  const west = fixture({ width: 700, height: 220 });
  const westLayer = createAirLayer(west, { ...rainy, windDegree: 270, windKph: 35 });
  const westPositions = beadPositions(west);
  west.frame(0); west.frame(40);
  assert.ok(interiorWindShift(westPositions, beadPositions(west), 700, 220) > 5);
  westLayer.dispose();
  layer.update({ ...rainy, precipitationMm: Infinity, windKph: NaN, windDegree: -1080 });
  f.frame(1280);
  assert.ok(beadPositions(f).length > 5 && beadPositions(f).flat().every(Number.isFinite));
  assert.doesNotThrow(() => layer.update({ kind: 'rain', windKph: Symbol('invalid'), windDegree: {}, precipitationMm: [] }));
  layer.update(null); assert.equal(f.queue.size, 0); assert.equal(f.canvas.style.values.get('display').value, 'none');
  layer.dispose();
});

test('changing wind and intensity preserves live positions and fades new drops in', () => {
  const f = fixture(), layer = createAirLayer(f, { ...rainy, precipitationMm: .2, windKph: 0 });
  f.frame(0); f.frame(40);
  const before = beadPositions(f);
  layer.update({ ...rainy, precipitationMm: 20, windDegree: 270, windKph: 90 });
  assert.deepEqual(beadPositions(f), before, 'weather refresh does not reset positions or density');
  f.frame(80);
  const after = beadPositions(f);
  assert.ok(after.length > before.length);
  for (const [x, y, nextX, nextY] of trackedBeads(before, after)) {
    if (x > 30 && x < 340 && y > 0 && y < 110) assert.ok(Math.hypot(nextX - x, nextY - y) < 25);
  }
  layer.dispose();
});

test('drizzle, rain and hail have distinct density and shapes without an invented ground plane', () => {
  const drizzle = fixture(), rain = fixture(), hail = fixture();
  const layers = [
    createAirLayer(drizzle, { kind: 'drizzle', precipitationMm: .2 }),
    createAirLayer(rain, { kind: 'rain', precipitationMm: 12 }),
    createAirLayer(hail, { kind: 'hail', precipitationMm: null, intensity: 'heavy' }),
  ];
  assert.ok(airBeads(drizzle).length > 0 && airBeads(rain).length > airBeads(drizzle).length * 2);
  const largest = f => Math.max(...airBeads(f).map(beadRadiusY));
  assert.ok(largest(drizzle) < largest(rain));
  assert.ok(hail.fills.length > 5);
  assert.ok(hail.fills.every(({ ellipses: [[, , rx, ry]] }) => ry > 0 && ry < rx && rx * 2 <= 2.4),
    'ordinary hail stays small and rounded even with heavy precipitation');
  assert.equal(hail.context.globalAlpha, 1);
  assert.ok([drizzle, rain, hail].every(f => f.strokes.length === 0), 'the air has neither drawn streaks nor ground impacts');
  layers.forEach(layer => layer.dispose());
});

test('hail uses stable ice sprites and only explicit size evidence enlarges the stones', () => {
  const f = fixture({ width: 720, height: 300 }), atlas = fixture();
  f.context.canvas = { ownerDocument: atlas.container.ownerDocument };
  const current = { condition: { text: 'Thunderstorm with hail' } };
  const weather = { current, weatherMeta: { weatherCode: 99 } };
  const options = () => headerWeatherRainOptions(null, null, weather);
  const layer = createAirLayer(f, options());
  const sizes = () => f.sprites.map(sprite => sprite.bounds[6]);
  try {
    const ordinary = sizes();
    assert.ok(ordinary.length > 20 && Math.max(...ordinary) <= 2.4);
    assert.equal(atlas.fills.length, 8);
    assert.ok(new Set(f.sprites.map(({ bounds }) => bounds[0])).size > 4);
    assert.ok(f.sprites.every(({ bounds, image }) => image === atlas.canvas && bounds[6] === bounds[7]));
    const first = f.sprites[0].bounds[0];
    f.frame(0); f.frame(50);
    assert.equal(f.sprites[0].bounds[0], first, 'the ice shape remains stable in flight');
    weather.weatherMeta.hailDiameterMm = 40;
    layer.update(options());
    const large = sizes();
    assert.ok(Math.max(...large) > 4 && large.filter(size => size > 4).length < large.length / 2);
    layer.update(headerWeatherRainOptions(null, { day: { weatherCode: 96 } }, weather));
    assert.ok(Math.max(...sizes()) <= 2.4, 'current large stones do not leak into another forecast');
    layer.update(headerWeatherRainOptions(null, { day: { weatherCode: 96, condition: { text: 'Крупный град' } } }));
    assert.ok(Math.max(...sizes()) > 2.4);
    assert.equal(atlas.fills.length, 8, 'all flights share one prepainted atlas');
  } finally { layer.dispose(); }
});

test('rain and hail begin independent new flights only after leaving the frame', () => {
  for (const kind of ['rain', 'hail']) {
    const f = fixture({ width: 375, height: 120 });
    const layer = createAirLayer(f, { kind, intensity: 'heavy', windKph: 0 });
    const positions = () => kind === 'rain' ? beadPositions(f)
      : f.fills.map(({ ellipses: [[x, y, , , phase]] }) => [x, y, phase]);
    try {
      const start = positions();
      f.frame(0); f.frame(20);
      const moving = trackedBeads(start, positions());
      assert.ok(moving.length > 12 && moving.every(([x, y, nx, ny]) =>
        Math.abs(nx - x) < 1.25 && ny > y && ny - y < 9 * 20 / 16));
      const columns = new Set();
      for (let t = 32; t <= 2600; t += 16) {
        f.frame(t);
        for (const [x, y] of positions()) {
          if (y >= 0 && y <= 8 && x >= 0 && x < 375) columns.add(Math.floor(x / 37.5));
        }
      }
      assert.equal(columns.size, 10, 'new positions span the full width');
      assert.equal(trackedBeads(start, positions()).length, 0, 'old masses and phases do not repeat on re-entry');
    } finally { layer.dispose(); }
  }
});

test('wet snow loads separate flake textures while showers vary the liquid density', async () => {
  const mixed = fixture({ imagesReady: true }), pending = fixture(), steady = fixture(), shower = fixture();
  const layers = [
    createAirLayer(mixed, { ...rainy, kind: 'mixed' }),
    createAirLayer(pending, { ...rainy, kind: 'mixed' }),
    createAirLayer(steady),
    createAirLayer(shower, { ...rainy, showers: true }),
  ];
  try {
    assert.ok(airBeads(mixed).length > 5 && airBeads(mixed).length < airBeads(steady).length);
    assert.equal(mixed.images.length, 5);
    assert.ok(mixed.images.every(image => image.decoding === 'async' && /wet-flake-natural-[0-4]\.svg$/.test(image.src)));
    const artwork = await Promise.all(mixed.images.map(image => readFile(new URL(image.src), 'utf8')));
    assert.equal(new Set(artwork).size, 5, 'each sprite variant has its own artwork');
    assert.ok(artwork.every(svg => /<svg\b/.test(svg)));
    assert.ok(mixed.sprites.length > 5 && new Set(mixed.sprites.map(sprite => sprite.image)).size > 1);
    assert.ok(mixed.sprites.every(sprite => [...sprite.bounds, ...sprite.position, sprite.rotation].every(Number.isFinite) &&
      sprite.opacity > 0 && sprite.opacity <= 1));
    const fallbackFlakes = pending.fills.filter(fill => fill.color?.stops?.length === 3 && fill.color.stops.at(-1)[1].endsWith(',0)'));
    assert.equal(pending.sprites.length, 0);
    assert.equal(fallbackFlakes.length, mixed.sprites.length);
    assert.ok(fallbackFlakes.some(fill => fill.ellipses[0][2] > 1));
    const startFlake = mixed.sprites[0];
    const startRainY = beadPositions(mixed)[0][1];
    mixed.frame(0); mixed.frame(40);
    const currentFlake = mixed.sprites[0];
    const flakeFall = currentFlake.position[1] - startFlake.position[1];
    assert.ok(flakeFall > 0 && flakeFall < beadPositions(mixed)[0][1] - startRainY);
    assert.notEqual(currentFlake.rotation, startFlake.rotation);
    assert.equal(airBeads(steady).length, airBeads(shower).length);
    for (let tick = 0; tick < 160; tick++) { steady.frame(tick * 1000 / 60); shower.frame(tick * 1000 / 60); }
    assert.ok(airBeads(shower).length > airBeads(steady).length);
    for (let tick = 160; tick < 435; tick++) { steady.frame(tick * 1000 / 60); shower.frame(tick * 1000 / 60); }
    assert.ok(airBeads(shower).length < airBeads(steady).length);
  } finally {
    layers.forEach(layer => layer.dispose());
  }
});

test('missing rates respect the category while numeric rates control density and unsupported kinds stay clear', () => {
  const light = fixture(), heavy = fixture(), measured = fixture(), clear = fixture();
  const layers = [
    createAirLayer(light, { kind: 'rain', precipitationMm: null, intensity: 'light' }),
    createAirLayer(heavy, { kind: 'rain', precipitationMm: null, intensity: 'heavy' }),
    createAirLayer(measured, { kind: 'rain', precipitationMm: .1, intensity: 'heavy' }),
    createAirLayer(clear, { kind: 'snow', precipitationMm: 20 }),
  ];
  assert.ok(airBeads(heavy).length > airBeads(light).length);
  assert.ok(airBeads(measured).length < airBeads(light).length, 'known rate takes precedence over categorical fallback');
  assert.equal(clear.fills.length, 0); assert.equal(clear.queue.size, 0); assert.equal(clear.canvas.hidden, true);
  layers.forEach(layer => layer.dispose());
});

test('heavy showers stay denser and brighter at the mobile budget and in reduced motion', () => {
  for (const reduced of [false, true]) {
    const ordinary = fixture({ height: 300, reduced });
    const intermittent = fixture({ height: 300, reduced });
    const heavy = fixture({ height: 300, reduced });
    const peak = fixture({ height: 300, reduced });
    const layers = [
      createAirLayer(ordinary, { ...rainy, precipitationMm: 2, rainEvidence: { weatherCode: 61 } }),
      createAirLayer(intermittent, { ...rainy, precipitationMm: 2, rainEvidence: { weatherCode: 80 } }),
      createAirLayer(heavy, { ...rainy, precipitationMm: 20, rainEvidence: { weatherCode: 82 } }),
      createAirLayer(peak, { ...rainy, precipitationMm: null, rainEvidence: { weatherCode: 61, peakTier: 3 } }),
    ];
    try {
      const counts = [ordinary, intermittent, heavy, peak].map(surface => airBeads(surface).length);
      assert.ok(counts[0] < counts[1] && counts[1] < counts[2], 'showers add visible drops without saturating the old budget');
      assert.ok(counts[3] > counts[0], 'the actual forecast peak can promote an unmeasured period');
      assert.ok(counts[2] <= (reduced ? 128 : 220));
      const highlightAlpha = surface => stopAlpha(airBeads(surface)[0].color.stops[1]);
      assert.ok(highlightAlpha(ordinary) < highlightAlpha(intermittent) && highlightAlpha(intermittent) < highlightAlpha(heavy));
      assert.ok(layers.every((_, index) => [ordinary, intermittent, heavy, peak][index].queue.size === 1));
    } finally { layers.forEach(layer => layer.dispose()); }
  }
});

test('steady rain and showers reach all four visible edges with either strong crosswind', () => {
  for (const [width, height, weatherCode] of [[360, 170, 61], [360, 170, 80], [980, 380, 82]]) {
    for (const windDegree of [90, 270]) {
      const f = fixture({ width, height });
      const layer = createAirLayer(f, { ...rainy, rainEvidence: { weatherCode }, precipitationMm: weatherCode === 82 ? 20 : 2, windKph: 70, windDegree });
      try {
        assert.equal(f.canvas.dataset.weatherRainCoverage, 'full');
        const occupied = new Set(), edgeHits = [0, 0, 0, 0];
        for (let frame = 0; frame < 60; frame++) {
          f.frame(34 * frame);
          for (const [x, y] of beadPositions(f)) {
            if (x < 0 || x >= width || y < 0 || y >= height) continue;
            occupied.add(10 * Math.floor(y / height * 6) + Math.floor(x / width * 10));
            if (x < 6) edgeHits[0]++;
            if (x > width - 6) edgeHits[1]++;
            if (y < 6) edgeHits[2]++;
            if (y > height - 6) edgeHits[3]++;
          }
        }
        assert.equal(occupied.size, 60);
        assert.ok(edgeHits.every(hits => hits > 15), `all edge bands ${width}×${height} bearing ${windDegree}: ${edgeHits}`);
        layer.update({ kind: 'none' });
        assert.equal(f.canvas.dataset.weatherRainCoverage, undefined);
      } finally { layer.dispose(); }
    }
  }
});

test('liquid showers fall faster and most drops carry a narrow directional afterimage', () => {
  const ordinary = fixture({ height: 260 });
  const showers = fixture({ height: 260 });
  const heavy = fixture({ height: 260 });
  const reduced = fixture({ height: 260, reduced: true });
  const heavyRain = { ...rainy, precipitationMm: 20, windKph: 48, windDegree: 270 };
  const layers = [
    createAirLayer(ordinary, { ...rainy, precipitationMm: 2, windKph: 48, windDegree: 270 }),
    createAirLayer(showers, { ...rainy, precipitationMm: 2, windKph: 48, windDegree: 270, rainEvidence: { weatherCode: 80 } }),
    createAirLayer(heavy, heavyRain),
    createAirLayer(reduced, heavyRain),
  ];
  try {
    const medianFall = f => {
      const before = beadPositions(f);
      f.frame(0); f.frame(68);
      const after = beadPositions(f);
      const dy = trackedBeads(before, after).flatMap(([, y, , nextY]) => y > 24 && y < 196 ? [nextY - y] : []);
      dy.sort((a, b) => a - b);
      return dy[Math.floor(dy.length / 2)];
    };
    const [regularFall, showerFall, heavyFall] = [ordinary, showers, heavy].map(medianFall);
    assert.ok(regularFall < showerFall && showerFall < heavyFall, `regular/showers/heavy: ${[regularFall, showerFall, heavyFall]}`);
    assert.ok(afterimages(ordinary).length < afterimages(showers).length);
    assert.ok(afterimages(showers).length <= afterimages(heavy).length);
    reduced.frame(0); reduced.frame(68);
    assert.equal(afterimages(reduced).length, 0);
    const trails = afterimages(heavy);
    assert.ok(trails.length > airBeads(heavy).length / 2 && trails.length < airBeads(heavy).length);
    assert.ok(airBeads(heavy).every(head => beadShape(head).radius < 1.21));
    let longest = 0;
    for (const { color, ellipses: [tip, left, right, back] } of trails) {
      const [tailX, tailY, bodyX, bodyY] = color.coordinates;
      assert.ok(bodyX > tailX && bodyY > tailY, 'tail lies opposite west wind and gravity');
      longest = Math.max(longest, Math.hypot(bodyX - tailX, bodyY - tailY));
      assert.deepEqual(tip, [tailX, tailY]);
      assert.deepEqual(back.slice(2), tip, 'both curves terminate at the same tip');
      const base = Math.hypot(left[2] - right[0], left[3] - right[1]);
      const neck = Math.hypot(left[0] - back[0], left[1] - back[1]);
      assert.ok(base < 1.72, 'motion exposure stays narrow even for the closest rain');
      assert.ok(neck > 0 && neck < base * .5, 'the tail narrows faster than a triangle');
      const alpha = color.stops.map(stopAlpha);
      assert.ok(alpha.every((value, i) => !i || value > alpha[i - 1]));
      assert.equal(color.stops[0][1], 'rgba(204,222,230,0)');
    }
    assert.ok(longest > 10 && longest <= 11.000001, 'the optical trail stays well inside the recycling margin');
  } finally { layers.forEach(layer => layer.dispose()); }
});

test('rain selects display-aligned 30–50 Hz paints and uses all available frames below 30 Hz', () => {
  for (const hz of [24, 30, 48, 50, 51, 52, 55, 58, 59, 60, 75, 90, 120, 144, 165, 240]) {
    for (const reduced of [false, true]) {
      const f = fixture({ reduced }), layer = createAirLayer(f);
      try {
        f.frame(0);
        const start = f.context.clears;
        const expected = reduced || hz < 30 ? Math.min(hz, 30) : Math.max(30, Math.floor(hz / Math.ceil(hz / 50)));
        for (let tick = 1; tick <= hz; tick++) {
          const previous = f.context.clears;
          f.frame(1000 * tick / hz);
          if (hz <= expected) assert.equal(f.context.clears, previous + 1);
        }
        assert.equal(f.context.clears - start, expected, `${hz} Hz, reduced=${reduced}`);
      } finally { layer.dispose(); }
    }
  }
});

test('rain follows refresh changes without double painting duplicate timestamps', () => {
  const f = fixture(), layer = createAirLayer(f);
  try {
    let time = 0;
    f.frame(time);
    let count = f.context.clears, last = time;
    for (const hz of [60, 144, 90, 30, 240, 120, 48]) {
      for (let i = 0; i < 10; i++) {
        time += 1000 / hz;
        f.frame(time);
        f.frame(time);
        if (time - last >= 19.9) { count++; last = time; }
        assert.equal(f.context.clears, count);
      }
    }
  } finally { layer.dispose(); }
});

test('early and late 120 Hz callbacks maintain an even 40 Hz rain cadence', () => {
  const f = fixture(), layer = createAirLayer(f);
  try {
    f.frame(0);
    const start = f.context.clears;
    for (let tick = 1; tick <= 120; tick++) {
      f.frame(1000 * tick / 120 + (tick % 2 ? -1.5 : 1.5));
      assert.equal(f.context.clears, start + Math.floor(tick / 3));
    }
  } finally { layer.dispose(); }
});

test('a lost local 2D context resumes with its original transform and one animation clock', () => {
  const f = fixture(), handlers = new Map(), scales = [];
  f.canvas.addEventListener = (name, fn) => handlers.set(name, fn);
  f.canvas.removeEventListener = (name, fn) => { if (handlers.get(name) === fn) handlers.delete(name); };
  f.context.setTransform = (...matrix) => scales.push(matrix);
  const layer = createAirLayer(f);
  try {
    f.frame(0); f.frame(34);
    const before = f.context.paints;
    handlers.get('contextlost')();
    f.visible(false); f.visible(true);
    assert.equal(f.queue.size, 0);
    assert.equal(f.context.paints, before);
    handlers.get('contextrestored')(); handlers.get('contextrestored')();
    assert.deepEqual(scales.at(-1), scales[0]);
    assert.equal(scales.length, 2);
    assert.equal(f.queue.size, 1);
    f.frame(4000); f.frame(4034);
    assert.ok(f.context.paints > before);
  } finally { layer.dispose(); }
  assert.equal(handlers.size, 0);
  assert.equal(f.queue.size, 0);
});

test('airborne rain bounds resumed displacement and discards time spent hidden', () => {
  const reference = fixture({ height: 300 }), stalled = fixture({ height: 300 });
  const rainfall = { ...rainy, precipitationMm: 20, windKph: 60, windDegree: 270 };
  const layers = [reference, stalled].map(f => createAirLayer(f, rainfall));
  try {
    reference.frame(0);
    stalled.frame(0);
    const before = beadPositions(stalled);
    reference.frame(400);
    stalled.frame(5000);
    const after = beadPositions(stalled);
    assert.notDeepEqual(after, before, 'a visible stall still advances the rain');
    assert.deepEqual(after, beadPositions(reference), 'a five-second stall advances at most the 400ms recovery window');
    stalled.visible(false);
    stalled.visible(true);
    const resumed = beadPositions(stalled);
    stalled.frame(12000);
    assert.deepEqual(beadPositions(stalled), resumed, 'returning from hidden starts at the last displayed position');
  } finally { layers.forEach(layer => layer.dispose()); }
});

test('ordinary rain crosses a tall menu in under a second, independent of display height', () => {
  const crossings = [568, 818, 1024].map(height => {
    const f = fixture({ width: 358, height });
    f.container.classList = { contains: name => name === 'weather-header-dropdown__scene' };
    const layer = createAirLayer(f, { kind: 'rain', precipitationMm: 3, windKph: 0 });
    try {
      const initial = beadPositions(f);
      f.frame(0);
      f.frame(50);
      const times = trackedBeads(initial, beadPositions(f))
        .filter(([, y]) => y > 0 && y < height * .8)
        .map(([, y, , nextY]) => .05 * height / (nextY - y)).sort((a, b) => a - b);
      assert.ok(times.length > 30);
      return times[Math.floor(times.length / 2)];
    } finally { layer.dispose(); }
  });
  assert.ok(crossings.every(t => t > .4 && t < .95));
  assert.ok(Math.max(...crossings) - Math.min(...crossings) < .04);
});

test('rain travels the same distance at low and high refresh rates', () => {
  const rates = [120, 240, 165, 90, 60, 30, 10, 5];
  const displays = rates.map(() => fixture({ width: 320, height: 400 }));
  const rainfall = { kind: 'rain', precipitationMm: 4 };
  const layers = displays.map(f => createAirLayer(f, rainfall));
  try {
    const initial = beadPositions(displays[0]);
    const first = initial[0];
    assert.ok(first[1] > 0 && first[1] < 30, 'sample a drop with space to fall before recycling');
    const [expected, ...others] = displays.map((f, index) => {
      assert.deepEqual(beadPositions(f), initial);
      const hz = rates[index];
      // Sample all displays at exactly 200 ms, including displays for
      // which that instant falls between two ordinary particle paints.
      for (let frame = 0; frame * 1000 / hz <= 180; frame++) f.frame(frame * 1000 / hz);
      f.frame(200);
      return beadPositions(f).find(([, , shape]) => shape === first[2])[1] - first[1];
    });
    assert.ok(Math.abs(expected - referenceFall(.2)) < .02, 'projection applies the shared terminal velocity once');
    for (const actual of others) assert.ok(Math.abs(actual - expected) < .02);
  } finally { layers.forEach(layer => layer.dispose()); }
});

test('a late callback is integrated once without losing time or repainting intermediate positions', () => {
  const slow = fixture({ height: 400 }), fast = fixture({ height: 400 }), reduced = fixture({ height: 400, reduced: true });
  const displays = [slow, fast, reduced];
  const layers = displays.map(f => createAirLayer(f, { kind: 'rain', precipitationMm: 4 }));
  try {
    const [, y] = beadPositions(fast)[0];
    for (const f of displays) f.frame(0);
    const paints = slow.context.paints;
    slow.frame(250);
    assert.equal(slow.context.paints - paints, slow.fills.length);
    for (let frame = 1; frame <= 30; frame++) fast.frame(frame * 1000 / 120);
    const distance = f => beadPositions(f)[0][1] - y;
    assert.ok(Math.abs(distance(fast) - distance(slow)) < .02);
    for (let frame = 1; frame <= 6; frame++) reduced.frame(frame * 1000 / 30);
    assert.ok(Math.abs(distance(reduced) - referenceFall(.2, true) * .38 * reducedRainSpeedRatio) < .02,
      'reduced motion applies the gentler exposure clock and vertical speed');
    assert.equal(afterimages(reduced).length, 0);
  } finally { layers.forEach(layer => layer.dispose()); }
});

test('rain→clear→rain clears, hides, and resumes without accumulating animation loops', () => {
  const f = fixture(), layer = createHeaderWeatherRainLayer(f.container, rainy);
  layer.update({ kind: 'none' });
  assert.equal(f.queue.size, 0); assert.equal(f.fills.length, 0); assert.equal(f.strokes.length, 0); assert.equal(f.canvas.hidden, true);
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
  f.intersect(true, false); assert.equal(f.queue.size, 0);
  f.intersect(false, true); assert.equal(f.queue.size, 1);
  f.reduce(true); assert.equal(f.queue.size, 1); assert.ok(f.context.paints > paints);
  f.reduce(false); assert.equal(f.queue.size, 1);
  layer.dispose(); assert.equal(f.events.size, 0); assert.equal(f.mediaEvents.size, 0); assert.ok(f.observers.every(o => o.disconnected));
});

test('reduced motion uses fewer drops, slower speed and an even half refresh cadence', () => {
  const f = fixture({ reduced: true }), full = fixture();
  const layer = createAirLayer(f);
  const fullLayer = createAirLayer(full);
  assert.ok(airBeads(f).length > 0 && airBeads(f).length < airBeads(full).length);
  assert.equal(f.queue.size, 1);
  const initial = beadPositions(f);
  const paints = f.context.paints; layer.update(rainy); assert.equal(f.context.paints, paints);
  f.frame(0); full.frame(0); f.frame(1000 / 60); full.frame(1000 / 60);
  assert.equal(f.context.paints, paints);
  f.frame(2000 / 60); full.frame(2000 / 60);
  const slow = trackedBeads(initial, beadPositions(f)).find(([, y]) => y >= 20 && y < 90);
  const regular = trackedBeads(initial, beadPositions(full)).find(([x,y]) => x === slow[0] && y === slow[1]);
  assert.ok(slow[3] > slow[1] && slow[3] < regular[3]);
  f.container.width = 200; f.container.height = 100; f.observers[0].callback();
  assert.equal(f.canvas.width, 600); assert.equal(f.canvas.height, 300); assert.equal(f.queue.size, 1);
  fullLayer.dispose();
  layer.dispose();
});

test('reduced motion updates density and wind direction without replacing its loop', () => {
  const f = fixture({ reduced: true }), layer = createAirLayer(f, { kind: 'rain', precipitationMm: .1, windKph: 0 });
  const light = airBeads(f).length;
  layer.update({ kind: 'rain', precipitationMm: 30, windKph: 80, windDegree: 90 });
  assert.ok(airBeads(f).length > light);
  const initial = beadPositions(f);
  for (let tick = 0; tick <= 4; tick++) f.frame(tick * 1000 / 60);
  assert.ok(interiorWindShift(initial, beadPositions(f), 375, 140) < -5);
  assert.equal(f.queue.size, 1);
  layer.dispose();
});

test('water on glass keeps a brief local splash beneath a muted contact', () => {
  const f = fixture();
  const options = { seed: 39, strength: .8 };
  const at = time => {
    f.context.clearRect();
    paintRainGlass(f.context, 415, 180, time, options);
    return [...f.fills];
  };
  const initial = at(0);
  const lenses = initial.filter(isWetContact);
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

test('expanded glass has muted local reflections and retains tapered tracks', () => {
  const f = fixture();
  const frame = (time, surface, opacity = 1, compact = false) => {
    f.context.clearRect();
    paintRainGlass(f.context, 415, 180, time, { seed: 39, strength: .8, surface, opacity, compact });
    return { fills: [...f.fills], splashes: [...f.strokes] };
  };
  const header = frame(3, 'header'), menu = frame(3, 'menu');
  const contacts = header.fills.filter(isWetContact);
  assert.ok(contacts.length > 10);
  assert.ok(contacts.some(contact => contact.ellipses[0]?.length === 7), 'small contacts can be round');
  assert.ok(contacts.some(contact => contact.ellipses.filter(points => points.length === 6).length === 4), 'larger contacts are irregular');
  assert.notEqual(JSON.stringify(header), JSON.stringify(menu), 'profiles place different sized beads for the same frame and region size');
  const samples = Array.from({ length: 60 }, (_, index) => frame(index / 20, 'header'));
  assert.ok(samples.some(({ splashes }) => splashes.some(splash => splash.points[0]?.length === 7 && splash.width < 1)));
  assert.ok(samples.some(({ fills }) => fills.some(fill => fill.color?.stops?.length === 4 &&
    fill.ellipses.filter(points => points.length === 4).length === 2)));
  assert.equal(JSON.stringify(frame(3, 'header')), JSON.stringify(header), 'previous paint calls never change a tracked bead');
  const dimContacts = frame(3, 'header', .5).fills.filter(isWetContact);
  assert.deepEqual(dimContacts.map(contact => contact.ellipses), contacts.map(contact => contact.ellipses));
  const highlightAlpha = contact => Number(contact.color.stops[2][1].split(',').at(-1).slice(0, -1));
  assert.ok(contacts.every(contact => highlightAlpha(contact) < .13 &&
    contact.color.stops.at(0)[1].endsWith(',0)') && contact.color.stops.at(-1)[1].endsWith(',0)')));
  assert.equal(highlightAlpha(dimContacts[0]), highlightAlpha(contacts[0]) * .5);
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
  f.container.isConnected = true;
  layer.update(rainy);
  assert.equal(f.canvas.hidden, false);
  assert.equal(f.queue.size, 1, 'reattaching the same weather must resume the animation');
  layer.dispose();
});

test('shared water highlights preserve subpixel travel, wind angle and the live exposure length at 120 Hz', () => {
  const bounds = { width: 375.25, height: 140.5 };
  const direct = fixture(bounds), cached = fixture(bounds), atlas = fixture();
  let created = 0;
  cached.container.ownerDocument.defaultView.OffscreenCanvas = class {
    constructor(width, height) { this.width = width; this.height = height; created++; }
    getContext() { return atlas.context; }
  };
  const layers = [createAirLayer(direct), createAirLayer(cached)];
  try {
    for (const time of [0, 1000 / 120, 2000 / 120, 100]) {
      direct.frame(time);
      cached.frame(time);
      assert.equal(created, 1);
      assert.equal(airBeads(atlas).length, 120);
      assert.equal(cached.context.globalAlpha, 1);
      assert.equal(cached.fills.length, 0);
      assert.equal(cached.sprites.length, direct.fills.length);
      assert.ok(afterimages(direct).length > 0);
      for (const [i, sprite] of cached.sprites.entries()) {
        const { bounds: [sx, sy, sw, sh, dx, dy, dw, dh], image, position, rotation } = sprite;
        assert.ok(sx >= 0 && sy >= 0 && sx + sw <= image.width && sy + sh <= image.height);
        const fill = direct.fills[i];
        if (fill.ellipses.length === 5) {
          const { x, y } = beadShape(fill);
          assert.ok(Math.hypot(dx + dw / 2 - x, dy + dh / 2 - y) < 1e-8);
        } else {
          const [tipX, tipY, x, y] = fill.color.coordinates;
          assert.ok(Math.hypot(position[0] - x, position[1] - y) < 1e-8);
          assert.ok(Math.hypot(x + Math.sin(rotation) * dh - tipX, y - Math.cos(rotation) * dh - tipY) < 1e-8);
        }
      }
    }
  } finally { for (const layer of layers) layer.dispose(); }
});

test('unavailable offscreen 2D keeps the procedural vector rain working', () => {
  const f = fixture();
  f.container.ownerDocument.defaultView.OffscreenCanvas = class { getContext() { return null; } };
  const layer = createAirLayer(f);
  try {
    assert.ok(airBeads(f).length > 5);
    assert.ok(afterimages(f).length > 0);
  } finally { layer.dispose(); }
});

test('a detached sheet preserves water highlights when offscreen 2D is missing or fails', () => {
  for (const Surface of [undefined, class { getContext() { return null; } }, class { getContext() { throw new Error('No 2D'); } }]) {
    const rain = fixture(), atlas = fixture();
    const document = rain.container.ownerDocument;
    document.defaultView.OffscreenCanvas = Surface;
    let created = 0;
    document.createElement = () => ++created === 1 ? rain.canvas : atlas.canvas;
    const layer = createAirLayer(rain);
    try {
      rain.frame(0); rain.frame(1000 / 120); rain.frame(2000 / 120);
      assert.equal(created, 2);
      assert.deepEqual([atlas.canvas.width, atlas.canvas.height], [480, 320]);
      assert.equal(airBeads(atlas).length, 120);
      assert.ok(rain.sprites.length > 5 && rain.sprites.every(sprite => sprite.image === atlas.canvas));
      assert.ok(!rain.container.children.includes(atlas.canvas));
    } finally { layer.dispose(); }
  }
});

test('the mobile curtain pauses only the covered preview and resumes one rain loop without catching up', () => {
  const preview = fixture(), panel = fixture();
  let open = false, listener, disconnected = false;
  const host = { hasAttribute: key => key === 'data-weather-curtain-open' && open };
  for (const f of [preview, panel]) {
    f.container.classList = { contains: name => name === (f === preview ? 'weather-header-preview' : 'weather-header-dropdown__scene') };
    f.container.getRootNode = () => ({ host });
    f.container.ownerDocument.defaultView.MutationObserver = class {
      constructor(callback) { listener = callback; }
      observe(target, options) {
        assert.equal(f, preview);
        assert.equal(target, host);
        assert.deepEqual(options.attributeFilter, ['data-weather-curtain-open']);
      }
      disconnect() { disconnected = true; }
    };
  }
  const layers = [createAirLayer(preview), createAirLayer(panel)];
  try {
    preview.frame(0); preview.frame(34);
    const before = beadPositions(preview);
    open = true; listener();
    assert.equal(preview.queue.size, 0);
    assert.equal(panel.queue.size, 1);
    const paints = preview.context.paints;
    preview.visible(false); preview.visible(true);
    layers[0].update(rainy);
    assert.equal(preview.context.paints, paints);
    assert.equal(preview.queue.size, 0);
    open = false; listener(); listener();
    assert.equal(preview.queue.size, 1);
    preview.frame(6000);
    assert.deepEqual(beadPositions(preview), before);
    preview.frame(6034);
    assert.notDeepEqual(beadPositions(preview), before);
  } finally { layers.forEach(layer => layer.dispose()); }
  assert.equal(disconnected, true);
});

test('invisible rain stops consuming motion samples only after the fade completes', t => {
  const f = fixture({ height: 300 });
  const layer = createAirLayer(f, { ...rainy, precipitationMm: 20 });
  const cos = t.mock.method(Math, 'cos', Math.cos);
  const samples = time => {
    cos.mock.resetCalls();
    f.frame(time);
    return cos.mock.callCount();
  };
  try {
    f.frame(0);
    const heavy = samples(20);
    assert.ok(heavy >= airBeads(f).length);
    layer.update({ ...rainy, precipitationMm: .2 });
    assert.equal(samples(40), heavy);
    for (let time = 240; time <= 5040; time += 200) samples(time);
    const light = samples(5060);
    assert.ok(light >= airBeads(f).length && light < heavy);
    layer.update({ ...rainy, precipitationMm: 20 });
    assert.ok(samples(5260) > light);
  } finally { layer.dispose(); }
});

test('mobile menu preserves a visible core and a wake in ordinary rain on a grey forecast', () => {
  const panel = fixture({ width: 358, height: 818 });
  panel.container.classList = { contains: name => name === 'weather-header-dropdown__scene' };
  const layer = createAirLayer(panel, { ...rainy, precipitationMm: .6, windKph: 17, rainEvidence: { weatherCode: 61 } });
  try {
    const tops = airBeads(panel).map(beadShape).filter(p => p.y > 0 && p.y < 210);
    assert.ok(tops.length > 10);
    assert.ok(tops.every(p => p.radius > .49 && p.radius <= 1.21));
    assert.ok(afterimages(panel).length > .55 * airBeads(panel).length);
  } finally { layer.dispose(); }
});

test('explicit wet snow uses only aggregates and switches to sleet without remounting', () => {
  const f = fixture({ imagesReady: true });
  const weather = { ...rainy, kind: 'mixed', rainEvidence: { form: 'wet-snow' } };
  const layer = createAirLayer(f, weather);
  try {
    assert.ok(f.sprites.length > 5);
    assert.equal(airBeads(f).length, 0);
    assert.equal(afterimages(f).length, 0);
    layer.update({ ...weather, rainEvidence: { form: 'sleet' } });
    f.frame(0); f.frame(30);
    assert.ok(airBeads(f).length > 0 && f.sprites.length > 0);
  } finally { layer.dispose(); }
});

test('specific snow form takes precedence over a generic mixed code or translated label', () => {
  const form = (precipitationKind, weatherCode, text) => headerWeatherRainOptions(null, {
    day: { precipitationKind, weatherCode, condition: { text } },
  }).rainEvidence.form;
  assert.equal(form('wet-snow', 69, 'Snow'), 'wet-snow');
  assert.equal(form('sleet', 69, 'Мокрый снег'), 'sleet');
  for (const text of ['Мокрый снег', 'Мокрий сніг', 'Nassschnee', 'Wet snow']) {
    assert.equal(form(undefined, 73, text), 'wet-snow');
  }
});

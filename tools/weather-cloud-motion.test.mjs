import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'espree';
import * as cloud from '../assets/js/weather-cloud-motion.js';
import { solarPosition, solarTwilight } from '../assets/js/weather-solar-time.js';
import { cloudVolumeRow, createCloudCompositor, createCloudPaintQueue, getProceduralCloudPainter, proceduralCloudLight, projectCloudDrift } from '../assets/js/weather-procedural-clouds.js';
import { resolveForecastSceneMeta, resolveWeatherSceneFallback } from '../3d-weather-codrops-main/src/weather-lifecycle.mjs';

const cloudy = (cover, layers) => ({ current: { cloud: cover, condition: { code: 1009, text: 'Overcast' } },
  weatherMeta: { cloudLayers: layers } });
const layers = (low, mid, high) => ({ low, mid, high, total: 100, source: 'met-norway-locationforecast', validTime: '2026-11-07T10:00:00Z' });

test('worker submissions share a frame but stop at the time budget or a synchronous draw', () => {
  let clock = 0;
  const frames = [], seen = [];
  const queue = createCloudPaintQueue({
    performance: { now: () => clock },
    requestAnimationFrame: callback => frames.push(callback),
  }, (_, callback) => callback());
  for (const [name, cost] of [['menu', .2], ['tile', .9], ['icon', .2], ['local', 0], ['last', .2]]) {
    queue.schedule({}, () => { seen.push(name); clock += cost; return name !== 'local'; });
  }
  frames.shift()(0);
  assert.deepEqual(seen, ['menu', 'tile']);
  frames.shift()(8.33);
  assert.deepEqual(seen, ['menu', 'tile', 'icon', 'local']);
  frames.shift()(16.66);
  assert.equal(seen.at(-1), 'last');
  assert.equal(frames.length, 0);
});

test('the shared cloud queue coalesces new requests per owner and keeps a fair frame order', () => {
  const frames = new Map(), painted = [];
  let next = 0;
  const queue = createCloudPaintQueue({
    requestAnimationFrame(callback) { frames.set(++next, callback); return next; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  const draw = (id, time) => {
    const callback = frames.get(id);
    frames.delete(id);
    callback(time);
  };
  const first = {}, second = {}, hidden = {};
  queue.schedule(first, () => assert.fail('superseded frame was painted'));
  queue.schedule(second, time => painted.push(['second', time]));
  queue.schedule(hidden, () => assert.fail('hidden surface was painted'));
  queue.schedule(first, time => {
    painted.push(['first', time]);
    queue.schedule(first, nextTime => painted.push(['first again', nextTime]));
  });
  queue.cancel(hidden);
  assert.equal(frames.size, 1);
  draw(1, 16);
  assert.deepEqual(painted, [['first', 16]]);
  draw(2, 32);
  draw(3, 48);
  assert.deepEqual(painted, [['first', 16], ['second', 32], ['first again', 48]]);
  assert.equal(frames.size, 0);
  queue.schedule(first, () => assert.fail('cancelled frame was painted'));
  queue.cancel(first);
  assert.equal(frames.size, 0);
});

test('procedural cloud transport respects viewport width and replenishes successive world rows', () => {
  const tracks = [{ crossProjected: 0.1, depthProjected: -0.07 }, null, null];
  const actualWidth = 390, overscanWidth = 483.6, height = 80;
  const visible = projectCloudDrift(tracks, actualWidth, height);
  const overscanned = projectCloudDrift(tracks, overscanWidth, height, actualWidth / overscanWidth);
  assert.ok(Math.abs(visible[0] * actualWidth - overscanned[0] * overscanWidth) < 1e-8);
  assert.ok(Math.abs(visible[1] - overscanned[1]) < 1e-8);
  assert.deepEqual(overscanned.slice(2).map(value => value || 0), [0, 0, 0, 0]);
  const center = 0.54;
  assert.equal(cloudVolumeRow(center, center), 0);
  assert.equal(cloudVolumeRow(center - 2.30, center), -2);
  assert.equal(cloudVolumeRow(center + 5.75, center), 5);
});

test('timed out cloud work yields between strips, publishes only complete images and can reopen its worker', () => {
  const timers = new Map(), workers = [];
  let now = 0, pixels, ready = 0;
  const fire = delay => {
    const callback = [...timers.keys()].find(fn => timers.get(fn) === delay);
    assert.ok(callback, 'expected timer for ' + delay);
    timers.delete(callback);
    callback();
  };
  const doc = {
    defaultView: {
      performance: { now: () => (now += 3) },
      Worker: class {
        constructor() { workers.push(this); }
        postMessage(frame) { this.frame = frame; }
        terminate() { this.stopped = true; }
      },
      ImageData: class { constructor(data) { this.data = data; } },
      setTimeout(fn, delay) { timers.set(fn, delay); return fn; },
      clearTimeout(fn) { timers.delete(fn); },
    },
    createElement: () => ({
      addEventListener() {},
      getContext: () => ({ putImageData: image => { pixels = image.data; } }),
    }),
  };
  const width = 112, height = 60;
  const canvas = { width, height, dataset: {} };
  const context = { canvas, drawImage() {} };
  const painter = getProceduralCloudPainter(doc);
  const draw = cloudProfileFixture(width, height, 'compact');
  function submit(stratus) {
    const appearance = { condition: 'rain', coverage: 93, bandCoverage: [93, 0, 0], stratus };
    const accepted = painter.prepare(canvas, context, width, height, {
      preview: true, variant: 'compact', seed: 463117, time: 23, appearance,
      light: proceduralCloudLight({ azimuthDeg: 60, elevationDeg: 25 }), tracks: [{ crossProjected: 0 }],
    }, () => ready++);
    assert.ok(accepted);
    return appearance;
  }
  for (const stratus of [0, .45, 1]) {
    const appearance = submit(stratus);
    if (!workers[0].stopped) fire(5000);
    const before = ready;
    fire(0);
    assert.equal(ready, before, 'no partial texture was made visible');
    for (let i = 0; i < 10 && ready === before; i++) fire(0);
    assert.equal(ready, before + 1);
    assert.deepEqual(pixels, draw(60, 0, { appearance }));
  }
  submit(1);
  fire(0);
  painter.cancel(canvas);
  assert.equal(timers.size, 0, 'cancelling the last surface stops all queued strips');
  now += 31000;
  submit(1);
  assert.equal(workers.length, 2, 'a transient timeout does not permanently disable workers');
  let closed = false;
  workers[0].onmessage({ data: { result: { bitmap: { close() { closed = true; } } } } });
  assert.equal(closed, true, 'late images from a previous worker are released');
  assert.equal(ready, 3);
  painter.cancel(canvas);

  // A temporarily unresponsive worker must not permanently turn off worker WebGL.
  timers.clear();
  let tick;
  doc.defaultView.requestAnimationFrame = fn => { tick = fn; return 1; };
  doc.defaultView.OffscreenCanvas = class { transferToImageBitmap() {} };
  const full = getProceduralCloudPainter({ ...doc });
  const appearance = { condition: 'overcast', coverage: 96, stratus: 1 };
  const options = { variant: 'tile', replace: true, time: 23, appearance };
  function animate() {
    full.schedule(canvas, () => full.paint(context, width, height, options));
    tick(now);
    assert.ok(workers.at(-1).frame.volume);
  }
  animate();
  const first = workers.at(-1);
  fire(5000);
  const cpu = workers.at(-1);
  assert.ok(first.stopped);
  assert.notEqual(cpu, first);
  assert.equal(cpu.frame.volume, false, 'retry once off the UI thread without GL');
  assert.equal(cpu.frame.steps, 6);
  closed = false;
  first.onmessage({ data: { result: { bitmap: { close() { closed = true; } } } } });
  assert.ok(closed, 'a late GPU frame cannot overwrite the fallback');
  fire(5000);
  assert.ok(cpu.stopped, 'a second stall must fall back to cooperative strips');
  canvas.width++;
  for (let i = 0; i < 10 && timers.size; i++) fire(0);
  canvas.width--;
  now += 31000;
  animate();
  assert.notEqual(workers.at(-1), first);
  full.cancel(canvas);

  // With no Worker API, a failed strip must release the first-paint ticket.
  timers.clear();
  delete doc.defaultView.Worker;
  const local = getProceduralCloudPainter({ ...doc });
  const preview = { preview: true, variant: 'compact', time: 23, appearance };
  const light = { get direction() { throw new Error('test interruption'); } };
  assert.ok(local.prepare(canvas, context, width, height, { ...preview, light }, () => ready++));
  fire(0);
  assert.equal(timers.size, 0);
  assert.ok(local.prepare(canvas, context, width, height, preview, () => ready++));
  for (let i = 0; i < 10 && timers.size; i++) fire(0);
  assert.equal(ready, 4);
  local.cancel(canvas);
});

test('menu and tile worker previews reach the worker before a delayed WebKit frame, with one ticket per surface', () => {
  const microtasks = [], frames = new Map(), timers = new Map(), sent = [];
  let worker, timer = 0, icon = 0;
  const view = {
    Worker: class {
      constructor() { worker = this; }
      postMessage(data) { sent.push(data.width); }
      terminate() {}
    },
    performance: { now: () => 10 },
    queueMicrotask(fn) { microtasks.push(fn); },
    requestAnimationFrame(fn) { frames.set(++timer, fn); return timer; },
    cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(fn, delay) { timers.set(++timer, { fn, delay }); return timer; },
    clearTimeout(id) { timers.delete(id); },
  };
  const doc = { defaultView: view, createElement: () => ({ addEventListener() {} }) };
  const painter = getProceduralCloudPainter(doc);
  const surface = width => ({ width, height: 165, dataset: {} });
  const hero = surface(712), tile = surface(314), closed = surface(100);
  const request = (canvas, variant) => {
    const context = { canvas, drawImage() {} };
    painter.schedule(canvas, () => {
      painter.prepare(canvas, context, canvas.width, canvas.height, {
        preview: true, variant, appearance: { condition: 'broken', coverage: 75 },
      }, () => {});
    }, { firstFrame: true, workerPreview: true });
  };
  const hourly = {};
  painter.schedule(hourly, () => icon++, { firstFrame: true });
  painter.schedule(hero, () => assert.fail('superseded preview'), { firstFrame: true, workerPreview: true });
  request(hero, 'menu');
  request(tile, 'tile');
  request(closed, 'tile');
  painter.cancel(closed);
  assert.equal(microtasks.length, 3);
  while (microtasks.length) microtasks.shift()();
  assert.deepEqual(sent, [712]);
  assert.equal(icon, 0, 'icons stay on the normal frame queue');
  assert.equal(frames.size, 1);
  const finish = () => worker.onmessage({ data: { result: { bitmap: { height: 165, close() {} } } } });
  finish();
  finish();
  assert.deepEqual(sent, [712, 314]);
  assert.equal(tile.dataset.weatherCloudEngine, 'profile');
  painter.cancel(hourly);
  assert.equal(frames.size, 0);
});

test('the first Retina menu and its tiles can use worker WebGL without a synchronous preview', () => {
  const timers = new Map(), frames = [], draws = [];
  let worker, timerId = 0, ready = 0;
  const view = {
    Worker: class {
      constructor() { worker = this; }
      postMessage(frame) { frames.push(frame); }
      terminate() {}
    },
    OffscreenCanvas: class { transferToImageBitmap() {} },
    setTimeout(fn, delay) { timers.set(++timerId, { fn, delay }); return timerId; },
    clearTimeout(id) { timers.delete(id); },
  };
  const doc = { defaultView: view, createElement: () => ({ addEventListener() {} }) };
  const painter = getProceduralCloudPainter(doc);
  const submit = (variant, width, height, stratus) => {
    const canvas = { width, height, dataset: {} };
    const context = { canvas, drawImage(...args) { draws.push(args.slice(1)); } };
    const options = {
      preview: true, variant, time: 23, appearance: { condition: 'rain', coverage: 93, stratus },
      tracks: [{ crossProjected: -.17, rate: { crossProjected: -.02 } }],
    };
    assert.ok(painter.prepare(canvas, context, width, height, options, () => ready++));
    assert.ok(painter.prepare(canvas, context, width, height, options, () => assert.fail('duplicate ticket')));
    return canvas;
  };
  const menu = submit('menu', 1074, 420, 0);
  const tile = submit('tile', 480, 246, .42);
  const large = submit('compact', 2305, 120, 1);
  assert.equal(ready, 0);
  assert.equal(frames.length, 1);
  assert.deepEqual([frames[0].volume, frames[0].width, frames[0].height, frames[0].firstPaint], [true, 1074, 420, true]);
  assert.equal(frames[0].input.drift[0], -.17);
  assert.equal(frames[0].input.rate[0], -.02);
  const present = volume => worker.onmessage({ data: { result: { volume, bitmap: { height: 420, close() {} } } } });
  const initialTimer = timerId;
  for (const stage of ['linked', 'context', 'context', 'linked', 'context', 'linked']) {
    worker.onmessage({ data: { stage } });
  }
  assert.equal(timerId, initialTimer + 2, 'only a new GPU milestone can reset the deadline');
  assert.equal(timers.size, 1);
  assert.equal(ready, 0, 'progress must never reveal an empty texture');
  present(true);
  assert.equal(menu.dataset.weatherCloudEngine, 'volume');
  assert.equal(frames[1].volume, true);
  assert.equal(frames[1].input.stratus, .42);
  present(true);
  assert.equal(tile.dataset.weatherCloudEngine, 'volume');
  assert.deepEqual(draws[1], [0, 174, 480, 246, 0, 0, 480, 246], 'crop the tile from the shared target');
  assert.equal(frames[2].volume, false, 'the first sample must respect the same GPU bounds');
  const before = timerId;
  worker.onmessage({ data: { progress: 10 } });
  assert.equal(timerId, before + 1);
  assert.equal(timers.size, 1);
  assert.equal(timers.get(timerId).delay, 5000);
  worker.onmessage({ data: { progress: 10 } });
  assert.equal(timerId, before + 1, 'stalled progress cannot keep a worker alive');
  assert.equal(ready, 2, 'only a complete frame can reveal the surface');
  present(false);
  assert.equal(large.dataset.weatherCloudEngine, 'profile');
  assert.equal(ready, 3);
});

test('worker waits for parallel compilation before reading the link result and never polls a lost context', async () => {
  const source = await readFile(new URL('../assets/js/weather-procedural-clouds.js', import.meta.url), 'utf8');
  const { createVolumeRenderer } = await import('data:text/javascript;base64,' +
    Buffer.from(source + '\nexport { createVolumeRenderer };').toString('base64'));
  for (const mode of ['parallel', 'sync', 'lost', 'failed']) {
    const stages = [], queries = [];
    let deleted = 0;
    const gl = new Proxy({
      getExtension: () => mode === 'sync' ? null : { COMPLETION_STATUS_KHR: 'complete' },
      getShaderParameter: () => assert.fail('avoid synchronizing each shader'),
      isContextLost: () => mode === 'lost' && queries.length > 0,
      LINK_STATUS: 'link',
      getProgramParameter(_, status) {
        queries.push(status);
        return status === 'complete' ? queries.length > 1 : mode !== 'failed';
      },
      deleteProgram: () => { deleted++; },
    }, { get: (target, key) => target[key] ?? (() => true) });
    const renderer = await createVolumeRenderer({ getContext: () => gl }, stage => stages.push(stage));
    const failed = mode === 'lost' || mode === 'failed';
    assert.deepEqual(queries, mode === 'sync' ? ['link'] : mode === 'lost' ? ['complete'] : ['complete', 'complete', 'link']);
    assert.deepEqual(stages, failed ? ['context'] : ['context', 'linked']);
    assert.equal(typeof renderer === 'function', !failed);
    assert.equal(deleted, Number(failed));
  }
});

test('a shared WebGL target grows for wide headers, reuses smaller crops and respects mobile limits', () => {
  let clipped = false, lost = false, crop, viewport, sheet, stratusMix, columns = 0;
  const volume = {
    addEventListener() {},
    getContext: type => type === 'webgl' ? gl : null,
  };
  // Only the allocation, viewport and output rectangle matter to this fixture.
  const gl = new Proxy({
    getParameter: () => 4096,
    isContextLost: () => lost,
    getUniformLocation: (_, name) => name,
    uniform1f(name, value) {
      if (name === 'uSheet') sheet = value;
      if (name === 'uStratus') stratusMix = value;
    },
    texImage2D(...args) { if (args[4] === 12) columns++; },
    get drawingBufferWidth() { return volume.width - Number(clipped); },
    get drawingBufferHeight() { return volume.height; },
    viewport(x, y, w, h) { viewport = [x, y, w, h]; },
  }, { get: (target, key) => target[key] ?? (() => true) });
  let first = true;
  const document = {
    defaultView: { ImageData: class {} },
    createElement() {
      if (first) { first = false; return volume; }
      return { getContext: () => ({ putImageData() {} }) };
    },
  };
  const painter = getProceduralCloudPainter(document);
  const context = {
    canvas: { dataset: {} },
    drawImage(source, x, y, w, h) { crop = [x, y, w, h]; },
  };
  function render(width, height, stratus = 0) {
    const appearance = { condition: stratus ? 'overcast' : 'broken', coverage: stratus * 100, stratus };
    assert.ok(painter.paint(context, width, height, { appearance }));
    assert.ok(volume.width * volume.height <= 1536 * 768);
    return context.canvas.dataset.weatherCloudEngine;
  }
  assert.equal(render(430, 180, 1), 'volume');
  assert.ok(sheet > 0);
  assert.equal(columns, 0, 'full cover needs no ray marching columns');
  assert.equal(render(430, 180, 0.5), 'volume', 'broken peaks blend through a partial sheet on the GPU');
  assert.equal(stratusMix, .5);
  assert.ok(sheet > 0);
  assert.equal(columns, 1);
  assert.equal(render(1800, 310), 'volume');
  assert.equal(sheet, 0);
  assert.equal(stratusMix, 0);
  assert.equal(columns, 2);
  assert.deepEqual(viewport, [0, 0, 1800, 310]);
  assert.equal(render(430, 180), 'volume');
  assert.deepEqual([volume.width, volume.height], [1800, 310]);
  assert.deepEqual(crop, [0, 130, 430, 180]);
  assert.equal(render(650, 1400), 'volume');
  assert.deepEqual(crop, [0, 0, 650, 1400]);
  // Worker bitmaps include the whole canvas, unlike direct drawImage crops.
  volume.transferToImageBitmap = () => {};
  for (const [w, h] of [[230, 166], [2160, 188], [778, 1081], [230, 166]]) {
    assert.equal(render(w, h, 1), 'volume');
    assert.deepEqual([volume.width, volume.height], [w, h]);
    assert.deepEqual(crop, [0, 0, w, h]);
  }
  delete volume.transferToImageBitmap;
  assert.equal(render(2305, 120), 'profile');
  assert.equal(render(1430, 980), 'profile');
  clipped = true;
  assert.equal(render(430, 180), 'profile');
  clipped = false;
  lost = true;
  assert.equal(render(430, 180), 'profile');
  lost = false;
  assert.equal(render(430, 180), 'volume');
});

function cloudProfileFixture(width, height, variant) {
  let pixels;
  const document = {
    defaultView: { ImageData: class { constructor(data) { this.data = data; } } },
    createElement: () => ({
      addEventListener() {},
      getContext: () => ({ putImageData: image => { pixels = image.data; } }),
    }),
  };
  const painter = getProceduralCloudPainter(document);
  const ctx = { canvas: {}, clearRect() {}, drawImage() {} };
  function draw(azimuthDeg, shift = 0, options = {}) {
    painter.paint(ctx, width, height, {
      preview: true, variant, time: 23, seed: 463117,
      appearance: { condition: variant === 'tile' ? 'overcast' : 'rain', coverage: 93, bandCoverage: [93, 0, 0] },
      light: proceduralCloudLight({ azimuthDeg, elevationDeg: 25 }),
      tracks: [{ crossProjected: shift / width }],
      ...options,
    });
    return pixels;
  }
  return draw;
}

test('a sunset on solid stratus leaves cloud opacity intact and stays in the visible sky of each layout', () => {
  const width = 220, height = 128;
  const sun = solarPosition(Date.parse('2026-12-18T15:38:00Z'), 51.68, 7.82);
  const tint = solarTwilight(sun, { lowCloudCover: 0 });
  const appearance = { stratus: 1, coverage: 100, condition: 'overcast', bandCoverage: [0, 100, 0] };
  for (const [variant, skyFraction] of [['compact', .68], ['menu', .35], ['tile', 1]]) {
    const draw = cloudProfileFixture(width, height, variant);
    const render = glow => draw(sun.azimuthDeg, 0, { appearance, skyFraction, light: proceduralCloudLight(sun, null, true, glow) });
    const base = render(null).slice(), pixels = render(tint);
    let warm = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      assert.equal(pixels[i + 3], base[i + 3]);
      const y = Math.floor(i / (width * 4)) / (height * skyFraction);
      if (y > 1.25) assert.equal(pixels[i], base[i]);
      if (y > .74 && y < .93 && pixels[i] - pixels[i + 2] > 45) warm++;
    }
    assert.ok(warm > width * height * skyFraction * .015, variant);
  }
});

test('a middle deck scatters sunlight only with recent optical evidence, independent of total cover', () => {
  const time = Date.parse('2026-12-18T11:00:00Z');
  const sun = solarPosition(time, 51.68, 7.82);
  const stamp = new Date(time - 8 * 60000).toISOString();
  const current = { cloud: 100, vis_km: 40, condition: { code: 1009 } };
  const satellite = { type: { source: 'eumetsat-fci-cloudtype', time: stamp, thinIceSignal: true } };
  const layers = { low: .8, mid: 83.6, high: 75, validTime: stamp };
  const weatherMeta = {
    weatherCode: 3, observedAt: time, cloudLayers: layers,
    cloudObservation: { source: 'dwd-synop', baseMeters: 2640, layers: [{ baseMeters: 4220, oktas: 8 }] },
  };
  function sample(frames = satellite, meta = {}, at = time, position = sun) {
    const data = { current, weatherMeta: { ...weatherMeta, satelliteClouds: frames, ...meta } };
    return cloud.cloudVeilLight(data, cloud.resolveCloudAppearance(data), position, at);
  }
  const veil = sample();
  assert.ok(veil.strength > 0 && veil.strength < 1);
  const pixel = { source: 'knmi-mtg-cpp', cloudy: true, opticalThickness: .1, solarZenithDeg: 75, time: stamp };
  assert.ok(sample({ pixel }).strength > veil.strength);
  assert.equal(sample({ ...satellite, pixel: { ...pixel, opticalThickness: 15 } }), null);
  assert.equal(sample({ ...satellite, mask: { cloudy: false, time: stamp } }), null);
  assert.equal(sample({ ...satellite, top: { topKm: 3, time: stamp } }), null);
  assert.equal(sample({ pixel: { ...pixel, solarZenithDeg: 85 } }), null);
  assert.equal(sample({}), null);
  assert.equal(sample(satellite, { cloudLayers: { ...layers, low: 60 } }), null);
  assert.equal(sample(satellite, { appearanceTimeMs: time }), null);
  assert.equal(sample(satellite, {}, time + 23 * 60000), null);
  assert.equal(sample(satellite, {}, time, { ...sun, elevationDeg: -1 }), null);
  const appearance = cloud.resolveCloudAppearance({ current, weatherMeta });
  assert.equal(appearance.stratus, 1);
  assert.equal(appearance.coverage, 100);
  const width = 300, height = 180, skyFraction = .68;
  const draw = cloudProfileFixture(width, height, 'compact');
  const light = proceduralCloudLight(sun);
  const original = draw(sun.azimuthDeg, 0, { appearance, light, skyFraction }).slice();
  const sky = draw(sun.azimuthDeg, 0, { appearance, light: { ...light, veil }, skyFraction });
  const i = (Math.floor(veil.y * skyFraction * height) * width + Math.floor(veil.x * width)) * 4;
  assert.ok(sky[i] - original[i] > 70);
  assert.ok(sky[i] - original[i] > sky[0] - original[0]);
  assert.ok(sky.every((value, index) => index % 4 !== 3 || value === 255));
});

test('static skies delegate one high-detail frame, drop cancelled work and handle a lost canvas', () => {
  let worker, ready = 0, errors = 0;
  const view = {
    matchMedia: () => ({ matches: true }),
    Worker: class {
      constructor() { worker = this; }
      postMessage(frame) { this.frame = frame; }
    },
    setTimeout() {}, clearTimeout() {},
  };
  const painter = getProceduralCloudPainter({ defaultView: view, createElement: () => ({ addEventListener() {} }) });
  const canvas = { width: 340, height: 170, dataset: {} };
  const context = { canvas, drawImage() { ready++; } };
  const options = { variant: 'menu', preview: true, time: 0, appearance: { coverage: 98, stratus: 1 } };
  const start = () => painter.prepare(canvas, context, 340, 170, options, () => ready++, () => errors++);
  const complete = () => worker.onmessage({ data: { result: { bitmap: { height: 170, close() {} } } } });
  assert.ok(start());
  assert.equal(worker.frame.steps, 6);
  assert.equal(ready, 0);
  painter.cancel(canvas);
  complete();
  assert.equal(ready + errors, 0);
  assert.ok(start());
  complete();
  assert.equal(ready, 2);
  assert.equal(canvas.dataset.weatherCloudPlayback, undefined);
  context.drawImage = () => { throw new Error('lost surface'); };
  assert.ok(start());
  complete();
  assert.equal(errors, 1);
});

test('compact cloud relief travels with its layer and reacts to light without moving the silhouette', () => {
  const width = 512, height = 48;
  const draw = cloudProfileFixture(width, height, 'compact');
  const start = draw(90), moved = draw(90, 8), sunset = draw(270);
  assert.equal(start.length, width * height * 4);
  let active = 0, relit = 0, horizontal = 0, vertical = 0;
  for (let y = 1; y < height; y++) {
    for (let x = 1; x < width - 8; x++) {
      const i = (y * width + x) * 4;
      assert.equal(start[i + 3], sunset[i + 3]);
      assert.equal(start[i], moved[i + 8 * 4]);
      if (Math.min(start[i + 3], start[i - 1], start[i - width * 4 + 3]) < 200) continue;
      active++;
      if (Math.abs(start[i] - sunset[i]) > 8) relit++;
      horizontal += Math.abs(start[i] - start[i - 4]);
      vertical += Math.abs(start[i] - start[i - width * 4]);
    }
  }
  assert.ok(active > width * height * 0.18);
  assert.ok(relit > active * 0.25);
  assert.ok(horizontal > vertical * 0.35, 'fine detail must not stretch into horizontal bands');
});

test('a reported closed sky forms a diffuse ceiling, preserving clear gaps and high-only cirrus elsewhere', () => {
  const appearance = (cover, bands, code = 1009) => cloud.resolveCloudAppearance({
    current: { cloud: cover, condition: { code } }, weatherMeta: { cloudLayers: bands },
  });
  assert.equal(appearance(100, layers(97, 32, 12)).stratus, 1);
  assert.equal(appearance(100, layers(0, 96, 27)).stratus, 1);
  assert.equal(appearance(100).stratus, 1);
  assert.equal(appearance(100, layers(0, 0, 100)).stratus, 0);
  assert.equal(appearance(30, layers(90, 0, 0)).stratus, 0);
  assert.equal(appearance(100, layers(90, 0, 0), 1000).stratus, 0);
  assert.equal(appearance(100, layers(90, 0, 0), 1273).stratus, 0);
  assert.equal(appearance(null).stratus, 0);
  const partly = appearance(81, layers(78, 20, 2));
  assert.ok(partly.stratus > 0 && partly.stratus < appearance(89, layers(78, 20, 2)).stratus);
});

test('daily averages use the forecast bands without treating fallback coverage as a report', () => {
  const options = { forecast: true, defaultCover: 96 };
  const day = { current: { condition: { code: 1009 } }, weatherMeta: { cloudLayers: layers(100, 0, 0) } };
  const unknown = cloud.resolveCloudAppearance(day, options);
  assert.equal(unknown.coverage, 96);
  assert.equal(unknown.measured, false);
  assert.equal(unknown.stratus, 0);
  assert.equal(unknown.bandCoverage, null);
  day.weatherMeta.forecastCloudLayers = {
    ...layers(0, 0, 100), aggregation: 'available-instants-mean', validTime: undefined,
    validFrom: '2026-12-15T08:00:00Z', validThrough: '2026-12-15T17:00:00Z',
  };
  const high = cloud.resolveCloudAppearance(day, options);
  assert.deepEqual(high.bandCoverage, [0, 0, 100]);
  assert.equal(high.stratus, 0);
  Object.assign(day.weatherMeta.forecastCloudLayers, { low: 98, high: 8 });
  assert.equal(cloud.resolveCloudAppearance(day, options).stratus, 1);
});

test('overcast covers the full frame with soft moving texture and responds to layer wind and daylight', () => {
  const appearance = cloud.resolveCloudAppearance(cloudy(100, layers(99, 0, 0)));
  for (const [variant, width, height] of [['compact', 320, 52], ['menu', 320, 128], ['tile', 180, 119]]) {
    const draw = cloudProfileFixture(width, height, variant);
    const start = draw(0, 0, { appearance });
    const moved = draw(0, 4, { appearance });
    const otherBand = draw(0, 0, { appearance, tracks: [null, { crossProjected: 0.1 }] });
    const night = draw(0, 0, { appearance, light: proceduralCloudLight(null, null, true) });
    assert.deepEqual(otherBand, start);
    assert.notDeepEqual(draw(0, 0, { appearance, time: 48 }), start);
    assert.notDeepEqual(draw(0, 0, { appearance, seed: 363012 }), start);
    let roughness = 0, displacement = 0, aligned = 0, low = 255, high = 0;
    for (let i = 0; i < width * height; i++) {
      const j = i * 4;
      assert.equal(start[j + 3], 255, 'no holes through which a solar disc can appear');
      assert.ok(start[j + 2] > start[j] && night[j + 2] < start[j + 2] * 0.5);
      const light = start[j + 1];
      low = Math.min(low, light);
      high = Math.max(high, light);
      if (i % width >= width - 4) continue;
      roughness += Math.abs(light - start[j + 5]);
      displacement += Math.abs(light - moved[j + 1]);
      aligned += Math.abs(light - moved[j + 17]);
    }
    assert.ok(high - low > 20 && high - low < 110, 'retain broad shading without bright peaks');
    assert.ok(roughness < width * height * 2, 'low contrast between neighbours');
    assert.ok(displacement > 0 && aligned < displacement * 0.02, 'texture moves with the low layer');
  }
});

test('overcast after sunset retains relief and continuous motion without holes or a visible moon', () => {
  const light = proceduralCloudLight(null, null, true);
  for (const [variant, width, height] of [['compact', 390, 82], ['menu', 240, 414], ['tile', 162, 82]]) {
    const draw = cloudProfileFixture(width, height, variant);
    for (const bandCoverage of [[100, 0, 0], [0, 100, 0], [98, 17, 0]]) {
      const appearance = { condition: 'overcast', stratus: 1, coverage: 100, bandCoverage };
      const frame = time => draw(0, 0, { appearance, light, time });
      const first = frame(23), next = frame(23 + 1 / 120), short = frame(25), later = frame(88);
      const luminance = [];
      let step = 0, ripple = 0, change = 0;
      for (let i = 0; i < first.length; i += 4) {
        assert.equal(first[i + 3], 255);
        luminance.push(first[i] * 0.2126 + first[i + 1] * 0.7152 + first[i + 2] * 0.0722);
        step += Math.abs(first[i + 1] - next[i + 1]);
        ripple += Math.abs(first[i + 1] - short[i + 1]);
        change += Math.abs(first[i + 1] - later[i + 1]);
      }
      luminance.sort((a, b) => a - b);
      const tail = Math.floor(luminance.length / 20);
      assert.ok(luminance.at(-tail - 1) - luminance[tail] > 22, variant + ' should show cloud relief at night');
      assert.ok(step > 0 && step * 20 < change && change > 2 * luminance.length);
      assert.ok(ripple > step && ripple < .25 * luminance.length && ripple < change / 10, 'an unbroken sheet should not boil in calm air');
    }
  }
});

test('menu and overcast tiles resolve the silhouette at output size and preserve partial coverage in motion', () => {
  for (const [variant, width, height] of [['menu', 844, 338], ['tile', 474, 315], ['menu', 570, 680]]) {
    const draw = cloudProfileFixture(width, height, variant);
    const start = draw(90), fraction = draw(90, 0.25), whole = draw(90, 1);
    assert.equal(start.length, width * height * 4);
    let transitions = 0, jumps = 0, contrast = 0, quarterStep = 0, fullStep = 0;
    for (let i = width * 4 + 3; i < start.length; i += 4) {
      const above = start[i - width * 4];
      if (above >= 100 && start[i] < 100) {
        transitions++;
        contrast += above - start[i];
        if (above > 160 && start[i] < 10) jumps++;
      }
      quarterStep += Math.abs(start[i] - fraction[i]);
      fullStep += Math.abs(start[i] - whole[i]);
    }
    assert.ok(transitions > width * 0.6);
    assert.ok(contrast / transitions > 50, 'keep a focused lower rim at display density');
    assert.ok(jumps < transitions * 0.01, 'avoid opaque-to-transparent jumps at the lower edge');
    assert.ok(quarterStep > fullStep * 0.12 && quarterStep < fullStep * 0.5);
  }
});

test('dense clouds keep broad light and shadow without speckled interiors', () => {
  for (const [variant, width, height] of [['menu', 800, 215], ['tile', 474, 315]]) {
    const draw = cloudProfileFixture(width, height, variant);
    const pixels = draw(238, 0, {
      light: proceduralCloudLight({ azimuthDeg: 238, elevationDeg: 32 }),
      appearance: { condition: variant === 'menu' ? 'rain' : 'overcast', coverage: 94 },
    });
    const light = i => pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722;
    let count = 0, fine = 0, broad = 0;
    // Compare 1-pixel and 24-pixel light changes inside continuous opaque spans.
    // Sky gaps and antialiased edges must not influence the shading measurement.
    for (let y = 0; y < height; y++) {
      let run = 0;
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        run = pixels[i + 3] >= 225 ? run + 1 : 0;
        if (run <= 24) continue;
        count++;
        fine += Math.abs(light(i) - light(i - 4));
        broad += Math.abs(light(i) - light(i - 24 * 4));
      }
    }
    assert.ok(count > width * height * 0.12, variant);
    assert.ok(broad > count * 9, 'keep depth and broad highlights');
    assert.ok(fine < broad * 0.13, 'avoid high-frequency shadows in dense cloud');
  }
});

test('clouds evolve continuously in calm air with a distinct outline for each forecast', () => {
  for (const [width, height, variant, condition = 'broken'] of [
    [450, 237, 'tile'], [96, 96, 'icon'], [480, 200, 'menu'],
    [450, 237, 'tile', 'rain'], [375, 90, 'compact', 'rain'], [375, 200, 'menu', 'rain'], [96, 96, 'icon', 'rain'],
  ]) {
    const draw = cloudProfileFixture(width, height, variant);
    const coverage = condition === 'rain' ? 90 : 45;
    const appearance = { condition, coverage, bandCoverage: [coverage, 0, 0] };
    const outline = (time, seed = 463117) =>
      draw(90, 0, { appearance, time, seed }).filter((_, i) => i % 4 === 3);
    const first = outline(23);
    const distance = frame => first.reduce((sum, a, i) => sum + Math.abs(a - frame[i]), 0) / first.length;
    const change = distance(outline(27));
    assert.ok(change > 1, variant + ' should visibly change shape in four seconds');
    assert.ok(distance(outline(23 + 1 / 60)) < change / 10, variant + ' must not jump between frames');
    assert.ok(distance(outline(23, 16325)) > 1, variant + ' should vary by seed');
    assert.deepEqual(outline(23), first, 'painting another forecast must not reset or randomize this one');
  }
});

test('volume shape evolves without wind and wind moves only the reported band', () => {
  const width = 256, height = 96;
  const draw = cloudProfileFixture(width, height, 'menu');
  const alpha = frame => frame.filter((_, i) => i % 4 === 3);
  const centers = [];
  for (let band = 0; band < 3; band++) {
    const bandCoverage = [0, 0, 0];
    bandCoverage[band] = 90;
    const appearance = { condition: 'broken', coverage: 90, bandCoverage };
    const still = alpha(draw(90, 0, { appearance }));
    const wrongLayer = [null, null, null];
    wrongLayer[(band + 1) % 3] = { crossProjected: 0.125 };
    assert.deepEqual(alpha(draw(90, 0, { appearance, tracks: wrongLayer })), still);
    assert.notDeepEqual(alpha(draw(90, 0, { appearance, time: 41 })), still);
    assert.notDeepEqual(alpha(draw(90, 0, { appearance, seed: 16325 })), still);
    const tracks = [null, null, null];
    tracks[band] = { crossProjected: 8 / width };
    const moved = alpha(draw(90, 0, { appearance, tracks }));
    let weight = 0, ySum = 0;
    for (let i = 0; i < still.length; i++) {
      if (i % width < width - 8) assert.equal(moved[i + 8], still[i]);
      weight += still[i];
      ySum += Math.floor(i / width) * still[i];
    }
    assert.ok(weight > 0);
    centers.push(ySum / weight);
  }
  assert.ok(centers[0] > centers[1] && centers[1] > centers[2]);
});

test('lower banks share the visible sky with the sun and moon without lifting icons or cirrus', () => {
  for (const variant of ['compact', 'menu', 'tile', 'icon']) {
    const draw = cloudProfileFixture(224, 96, variant);
    const center = (bankLift, band = 0) => {
      const bandCoverage = [0, 0, 0];
      bandCoverage[band] = 68;
      const appearance = { condition: 'broken', coverage: 68, bandCoverage };
      const data = draw(90, 0, { appearance, bankLift });
      let weight = 0, moment = 0;
      for (let i = 3; i < data.length; i += 4) {
        weight += data[i];
        moment += data[i] * Math.floor(i / (224 * 4));
      }
      assert.ok(weight > 0);
      return moment / weight / 96;
    };
    if (variant === 'compact' || variant === 'menu') {
      const low = center(.14), middle = center(.14, 1);
      assert.ok(center(0) - low > .075 && low > middle && middle > center(.14, 2), variant);
      assert.equal(center(0, 2), center(.14, 2));
    } else assert.equal(center(.14), center(0));
  }
});

test('a partial ceiling fills the panel while bank shapes and wind remain in the hero', () => {
  const panel = cloudProfileFixture(240, 320, 'menu');
  const hero = cloudProfileFixture(240, 80, 'menu');
  const appearance = { condition: 'overcast', coverage: 76, bandCoverage: [76, 25, 0], stratus: .25 };
  const bankWindow = { top: .125, height: .25 };
  const tracks = [{ crossProjected: .09, depthProjected: .04 }];
  const a = panel(90, 0, { appearance, tracks, bankWindow, bankLift: .1 });
  const b = hero(90, 0, { appearance, tracks, bankLift: .1 });
  let peak = 0;
  for (let i = 3; i < a.length; i += 4) {
    const y = Math.floor(i / (240 * 4));
    if (y < 40 || y >= 120) assert.equal(a[i], 64, 'only the continuous sheet fills the lower controls');
    else {
      assert.equal(a[i], b[i - 40 * 240 * 4], 'the same bank must pass at the same projected height');
      peak = Math.max(peak, a[i]);
    }
  }
  assert.ok(peak > 180);
});

test('cloud crests and bases clear the visible window through a whole row of wind travel', () => {
  for (const [variant, width, height] of [['compact', 224, 52], ['menu', 200, 80], ['tile', 128, 60]]) {
    const draw = cloudProfileFixture(width, height, variant);
    const appearance = { condition: 'broken', coverage: 73, bandCoverage: [73, 17, 5] };
    for (let step = -8; step <= 8; step++) {
      const offset = step * 1.15 / 16;
      const tracks = [1, .52, .27].map(v => ({
        crossProjected: offset * .25 * v, depthProjected: -offset * v * height / width / Math.SQRT1_2,
      }));
      const data = draw(90, 0, { appearance, tracks, replace: true, bankLift: .15 });
      // Allow for the entire 5% motion guard above and below the visible window.
      const border = Math.floor(height * .1 / 1.1);
      let visible = 0, edge = 0;
      for (let i = 3; i < data.length; i += 4) {
        const y = Math.floor(i / (width * 4));
        if (y < border || y >= height - border) edge = Math.max(edge, data[i]);
        visible += data[i] / 255;
      }
      assert.equal(edge, 0, variant + ' exposed an edge at ' + step);
      assert.ok(visible > width * height * .02, variant + ' disappeared at ' + step);
    }
  }
});

test('hourly clouds leave clearance at the sides and for precipitation as the wind changes', () => {
  const draw = cloudProfileFixture(64, 64, 'icon');
  for (const condition of ['rain', 'storm', 'snow', 'overcast', 'broken']) {
    for (const drift of [-1.25, 0, 1.25]) {
      const frame = draw(210, 0, {
        appearance: { condition, coverage: 85 },
        tracks: [1, -0.5, 0.3].map(scale => ({ crossProjected: drift * scale, depthProjected: drift * scale * 0.45 })),
      });
      let visible = 0;
      for (let i = 0; i < 64 * 64; i++) {
        const a = frame[i * 4 + 3];
        if (i % 64 < 4 || i % 64 >= 60 || i >= 48 * 64) assert.equal(a, 0);
        if (a > 64) visible++;
      }
      assert.ok(visible > 250, condition);
    }
  }
});

test('hourly icons never wait behind a full sky or update a recycled slot', () => {
  let tick;
  const workers = [];
  const view = {
    Worker: class {
      constructor() { workers.push(this); }
      postMessage(frame) { this.frame = frame; }
    },
    requestAnimationFrame(callback) { tick = callback; return 1; },
    setTimeout() { return 1; }, clearTimeout() {},
  };
  const document = { defaultView: view, createElement: () => ({ addEventListener() {} }) };
  const painter = getProceduralCloudPainter(document);
  const submit = variant => {
    const canvas = { width: 96, height: 96, dataset: {} };
    painter.schedule(canvas, () => painter.paint({ canvas }, 96, 96, {
      variant, appearance: { condition: 'overcast', coverage: 100, stratus: 1 }, replace: true, time: 1,
    }));
    tick(1000);
    return canvas;
  };
  const menu = submit('menu');
  const icon = submit('icon');
  assert.deepEqual(workers.map(w => w.frame.input.icon), [false, true]);
  painter.cancel(icon);
  let closed = false;
  workers[1].onmessage({ data: { result: { bitmap: { close() { closed = true; } } } } });
  assert.ok(closed);
  assert.equal(icon.dataset.weatherCloudEngine, undefined);
  painter.cancel(menu);
});

test('expensive cloud work leaves a gap for the foreground and still admits the first visible texture', () => {
  let now = 0, tick, worker, glRequests = 0;
  const timers = new Map(), sent = [];
  const view = {
    Worker: class {
      constructor() { worker = this; }
      postMessage(data) { sent.push(data.input.time); }
      terminate() {}
    },
    performance: { now: () => now },
    requestAnimationFrame(fn) { tick = fn; return 1; },
    setTimeout(fn, delay) { timers.set(fn, delay); return fn; }, clearTimeout(fn) { timers.delete(fn); },
  };
  const doc = { defaultView: view, createElement: () => ({
    addEventListener() {}, getContext(kind) { if (kind === 'webgl') glRequests++; return null; },
  }) };
  const painter = getProceduralCloudPainter(doc);
  const surface = () => ({ width: 168, height: 110, dataset: {} });
  const canvas = surface();
  const options = { appearance: { condition: 'rain', coverage: 84 }, variant: 'tile', replace: true };
  const schedule = time => {
    painter.schedule(canvas, () => painter.paint({ canvas }, 168, 110, { ...options, time }));
    tick(now);
  };
  const finish = () => worker.onmessage({ data: { result: { bitmap: { close() {} } } } });
  schedule(1);
  schedule(2);
  assert.equal(glRequests, 0, 'a working CPU worker avoids synchronous WebGL on the UI thread');
  painter.cancel(canvas);
  schedule(3);
  now = 81;
  finish();
  assert.deepEqual(sent, [1]);
  assert.deepEqual([...timers.values()], [65]);
  schedule(4);
  const initial = surface();
  painter.prepare(initial, { canvas: initial }, 168, 110, { ...options, preview: true, time: 5 }, () => {});
  assert.deepEqual(sent, [1, 5], 'first paint has priority over background refresh');
  painter.cancel(initial);
  finish();
  assert.deepEqual(sent, [1, 5, 4], 'only the latest request for the previous surface survived');
  painter.cancel(canvas);
  finish();
});

test('slow profile work coalesces per canvas, drops cancelled results and recovers on worker failure', () => {
  let tick, worker, paints = 0;
  const sent = [];
  const view = {
    Worker: class {
      constructor() { worker = this; }
      postMessage(frame) { sent.push(frame.input.time); }
      terminate() {}
    },
    requestAnimationFrame(callback) { tick = callback; return 1; },
    setTimeout() { return 1; }, clearTimeout() {},
    ImageData: class { constructor(data) { this.data = data; } },
  };
  const document = { defaultView: view, createElement: () => ({
    addEventListener() {},
    getContext: type => type === '2d' ? { putImageData() {} } : null,
  }) };
  const painter = getProceduralCloudPainter(document);
  const canvas = { width: 64, height: 24, dataset: {} };
  const context = { canvas, clearRect() {}, drawImage() { paints++; } };
  function draw(time) {
    painter.schedule(canvas, () => painter.paint(context, canvas.width, canvas.height, {
      variant: 'compact', appearance: { condition: 'rain', coverage: 93 }, replace: true, time,
    }));
    tick(time * 1000);
  }
  draw(1);
  draw(2);
  draw(3);
  assert.deepEqual(sent, [1]);
  const reply = { data: { result: { pixels: { width: 1, height: 1, data: new Uint8ClampedArray(4) } }, elapsed: 40 } };
  worker.onmessage(reply);
  assert.deepEqual(sent, [1, 3]);
  assert.equal(paints, 1);
  painter.cancel(canvas);
  worker.onmessage(reply);
  assert.equal(paints, 1);
  let ready = 0;
  const prepare = time => painter.prepare(canvas, context, canvas.width, canvas.height, {
    variant: 'menu', appearance: { condition: 'rain', coverage: 93 }, preview: true, replace: true, time,
  }, () => ready++);
  assert.equal(prepare(4), true);
  assert.equal(prepare(5), true);
  assert.equal(ready, 0);
  assert.deepEqual(sent, [1, 3, 4]);
  canvas.width = 96;
  assert.equal(prepare(6), true);
  worker.onmessage(reply);
  assert.equal(ready, 0, 'old size must not reveal a stale first frame');
  worker.onmessage(reply);
  assert.equal(ready, 1);
  assert.equal(paints, 2);
  assert.equal(prepare(7), true);
  worker.onerror();
  assert.equal(prepare(8), false, 'a failed worker releases the caller for immediate rendering');
  draw(9);
  assert.equal(paints, 3);
  assert.deepEqual(sent, [1, 3, 4, 6, 7]);
});

function playbackFixture(variant, rate = null, initialStratus = 0, offscreen = false, bands) {
  let now = 0, id = 0, worker;
  const stats = { uploads: 0, copies: 0, clears: 0 };
  const frames = new Map(), draws = [];
  const reduced = { matches: false };
  const view = {
    performance: { now: () => now },
    matchMedia: () => reduced,
    requestAnimationFrame(callback) { frames.set(++id, callback); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
    OffscreenCanvas: offscreen ? class { transferToImageBitmap() {} } : undefined,
    Worker: class {
      constructor() { worker = this; }
      postMessage(frame) { stats.shaderRequested = frame.volume; }
      terminate() {}
    },
    setTimeout() { return 1; }, clearTimeout() {},
    ImageData: class {},
  };
  const document = { defaultView: view, createElement: () => ({
    addEventListener() {},
    getContext: type => type === '2d' ? {
      putImageData() { stats.uploads++; }, clearRect() {}, drawImage() { stats.copies++; },
    } : null,
  }) };
  const painter = getProceduralCloudPainter(document);
  const canvas = { width: 100, height: 40, isConnected: true, dataset: {} };
  const context = {
    canvas, globalAlpha: 1, globalCompositeOperation: 'source-over',
    save() {}, restore() { this.globalAlpha = 1; this.globalCompositeOperation = 'source-over'; },
    clearRect() { stats.clears++; draws.length = 0; },
    drawImage(source, x, y) { draws.push({ source, x, y, weight: this.globalAlpha, mode: this.globalCompositeOperation }); },
  };
  function step(ms) {
    now += ms;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(callback => callback(now));
    if (variant === 'tile') painter.advance(canvas, now);
  }
  function submit(time, shift = 0, stratus = initialStratus) {
    painter.schedule(canvas, () => painter.paint(context, canvas.width, canvas.height, {
      appearance: { condition: 'rain', coverage: 93, stratus, bandCoverage: bands }, variant, replace: true, time,
      tracks: [{ crossProjected: shift, rate }], preview: !time,
    }));
    step(0);
  }
  function deliver() {
    worker.onmessage({ data: { result: { pixels: { width: 100, height: 40, data: new Uint8ClampedArray(16000) } } } });
  }
  submit(0);
  const receive = result => worker.onmessage({ data: { result } });
  return { canvas, document, draws, frames, reduced, stats, step, submit, deliver, receive, cancel: () => painter.cancel(canvas) };
}

test('worker pixels go straight to playback and stale samples do not upload again', () => {
  const { stats, submit, deliver, cancel } = playbackFixture('menu');
  submit(0.2); deliver();
  assert.equal(stats.uploads, 2);
  assert.equal(stats.copies, 0);
  submit(0.2); deliver();
  assert.equal(stats.uploads, 2);
  cancel();
});

test('opaque layers replace the frame and mix once without accumulating colour', () => {
  const { draws, stats, submit, deliver, step, cancel } = playbackFixture('menu', null, 1);
  const clears = stats.clears;
  submit(0.2); deliver();
  for (let frame = 0; frame < 10; frame++) {
    draws.length = 0;
    step(1000 / 120);
    assert.equal(stats.clears, clears);
    assert.equal(draws.length, 2);
    assert.ok(draws.every(draw => draw.mode === 'source-over'));
    assert.equal(draws[0].weight, 1);
    assert.ok(draws[1].weight > 0 && draws[1].weight < 1);
  }
  cancel();
});

test('mixed opacity or insufficient overscan keeps a clean premultiplied edge', () => {
  for (const [from, to, shift] of [[1, .9, 0], [.9, 1, 0], [1, 1, .2]]) {
    const { draws, stats, submit, deliver, step, cancel } = playbackFixture('tile', null, from);
    const clears = stats.clears;
    submit(.2, shift, to); deliver();
    step(20);
    assert.equal(stats.clears, clears + 1);
    assert.equal(draws.length, 2);
    assert.equal(draws[1].mode, 'lighter');
    assert.equal(draws[0].weight + draws[1].weight, 1);
    cancel();
  }
});

test('the first volume drifts at the reported layer speed before the next request', () => {
  const flow = cloud.createCloudFlow();
  cloud.advanceCloudLayerFlow(flow, 0, [componentWind(850, 27, 270), null, null]);
  const rate = flow.windTracks[0].rate;
  assert.ok(rate.crossProjected > 0);
  const { draws, step, submit, deliver, cancel } = playbackFixture('compact', rate);
  const first = draws[0].x;
  step(40);
  const dx = draws[0].x - first;
  assert.ok(dx > 0);
  step(80);
  assert.ok(Math.abs((draws[0].x - first) - dx * 3) < 1e-8);
  cancel();
  // Resuming an already painted surface does not request another preview.
  submit(0.2, 0.2 * rate.crossProjected);
  deliver();
  const resumed = draws[0].x;
  step(40);
  assert.ok(Math.abs(draws[0].x - resumed - dx) < 1e-8);
  cancel();
});

test('phone, menu and tile use the same angular scale without accelerating the narrowest view', () => {
  const flow = cloud.createCloudFlow();
  cloud.advanceCloudLayerFlow(flow, 1, [
    componentWind(850, 27, 270), componentWind(3000, 27, 0), componentWind(7000, 27, 90),
  ], { continuous: true });
  for (const [width, height] of [[393, 185], [361, 627], [161, 81]]) {
    const scale = cloud.cloudProjectionScale({ condition: 'broken', stratus: 0 });
    const drift = projectCloudDrift(flow.windTracks, width, height, scale);
    const sheet = cloud.cloudProjectionScale({ condition: 'overcast', stratus: 1 });
    const half = cloud.cloudProjectionScale({ condition: 'overcast', stratus: .5 });
    const expected = 7.5 * Math.sin(Math.PI / 4) / (2 * 850 * Math.tan(Math.PI / 5));
    assert.ok(Math.abs(drift[0] - expected) < 1e-8);
    assert.equal(sheet, scale, 'overcast must preserve actual travel at the same wind and height');
    assert.equal(half, scale, 'closing the sky cannot reverse accumulated travel');
    assert.ok(width * drift[0] < 2 && width * drift[0] > .5);
    assert.ok(drift[3] < 0 && drift[4] < 0 && Math.abs(drift[4]) < drift[0]);
    assert.ok(Math.abs((drift[0] / drift[4]) + 7000 / 850) < 1e-8);
  }
  assert.equal(flow.windTracks[0].crossMetres, 7.5);
  assert.equal(flow.windTracks[1].depthMetres, 7.5);
  assert.ok(cloud.cloudProjectionScale() < 1);
});

test('a missing wind profile keeps clouds evolving without inventing motion at altitude', () => {
  const render = cloudProfileFixture(240, 148, 'menu');
  const appearance = { condition: 'overcast', stratus: 1, coverage: 100, bandCoverage: [81, 66, 96] };
  const sample = (surfaceSpeed, reports, frames) => {
    const flow = cloud.createCloudFlow();
    for (let i = 1; i <= frames; i++) {
      cloud.advanceCloudLayerFlow(flow, 8 * i / frames, reports, { continuous: true, surfaceSpeed });
    }
    assert.ok(flow.windTracks.every(track => !track.crossMetres && !track.depthMetres && !track.rate));
    return render(0, 0, { appearance, time: flow.elapsed, extraMixing: flow.extraMixing, tracks: flow.windTracks });
  };
  const calm = sample(0, null, 1);
  const moving = sample(13, null, 1);
  assert.notDeepEqual(moving, calm);
  assert.deepEqual(moving, sample(13, [null, null, null], 480));
  assert.deepEqual(calm, sample(13, [componentWind(850, 0, 0), null, null], 1));
});

test('wind above a solid deck cannot stop local mixing below, and a measured calm stays calm', () => {
  const sample = low => {
    const flow = cloud.createCloudFlow();
    const layers = [low, null, componentWind(8500, 40, 270)];
    cloud.advanceCloudLayerFlow(flow, 2, layers, { continuous: true, surfaceSpeed: 8, appearance: { stratus: 1 } });
    assert.equal(flow.windTracks[0].crossMetres, 0);
    assert.equal(flow.windTracks[0].depthMetres, 0);
    return flow.extraMixing ?? 0;
  };
  assert.ok(sample(null) > 0);
  assert.equal(sample(componentWind(700, 0, null)), 0);
});

test('a continuous sheet registers the visible wind fraction, even when the thicker band is stationary', () => {
  const flow = { crossProjected: .01 };
  const full = playbackFixture('compact', flow, 1, false, [100, 0, 0]);
  const mixed = playbackFixture('compact', flow, 1, false, [25, 75, 0]);
  for (const f of [full, mixed]) f.step(40);
  // Faster banks carry a larger overscan. Compare normalized travel.
  const travel = f => (f.draws.at(-1).x - f.draws[0].x) / (f.canvas.width - 2 * f.draws[0].x);
  assert.ok(travel(full) > 0);
  assert.ok(Math.abs(travel(full) * 0.25 - travel(mixed)) < 1e-8);
  full.cancel();
  mixed.cancel();
});

test('a delayed phone frame shares its travel with subsequent paints and still covers the full distance', () => {
  for (const variant of ['compact', 'menu', 'tile']) {
    const run = intervals => {
      const f = playbackFixture(variant, { crossProjected: .01 });
      const origin = f.draws[0].x;
      const path = intervals.map(ms => { f.step(ms); return f.draws[0].x - origin; });
      f.cancel();
      return path;
    };
    const regular = run(Array(30).fill(1000 / 30));
    const late = run([250, ...Array(15).fill(50)]);
    const slow = run(Array(8).fill(125));
    assert.ok(late[0] > 0 && late[0] < regular.at(-1) * 0.1);
    for (const path of [late, slow]) {
      assert.ok(path.every((dx, i) => !i || dx > path[i - 1]));
      assert.ok(Math.abs(path.at(-1) - regular.at(-1)) < 1e-8);
    }
    const calm = playbackFixture(variant);
    calm.submit(.125); calm.deliver(); calm.step(250);
    assert.equal(calm.draws.length, 2, 'calm clouds still interpolate after a long frame');
    assert.ok(calm.draws[1].weight > 0 && calm.draws[1].weight < 1);
    assert.equal(calm.draws[0].x, calm.draws[1].x);
    calm.cancel();
  }
});

test('low frame rates keep up with worker samples through a reversal and a scroll pause', () => {
  for (const [variant, fps] of [['compact', 8], ['menu', 15], ['tile', 2]]) {
    const rate = { crossProjected: .002 };
    const f = playbackFixture(variant, rate);
    const origin = f.draws[0].x;
    const span = f.canvas.width - 2 * origin;
    const increment = rate.crossProjected / fps;
    let previous;
    for (let frame = 1; frame <= 180; frame++) {
      const shift = Math.min(frame, 180 - frame) * increment;
      f.submit(frame / fps, shift);
      f.receive({ bitmap: { width: 100, height: 40, frame, shift, close() {} } });
      f.step(1000 / fps);
      if (frame <= 30) continue; // Exclude the initial cadence estimate.
      const presented = f.draws.reduce((sum, d) => sum + d.weight * d.source.frame, 0);
      assert.ok(frame - presented < 0.6 && presented <= frame, variant + ' should keep up');
      const position = f.draws[0].source.shift + (f.draws[0].x - origin) / span;
      if (previous !== undefined) {
        const signed = frame <= 90 ? increment : -increment;
        assert.ok(Math.abs(position - previous - signed) < 1e-8, 'no jump on reversal');
      }
      previous = position;
    }
    f.cancel(); // IntersectionObserver leaves the viewport.
    f.draws.length = 0;
    f.step(15000);
    assert.equal(f.draws.length, 0);
    rate.crossProjected *= -1;
    f.submit(180 / fps, 0); f.deliver();
    assert.equal(f.draws[0].x, origin);
    f.step(40);
    assert.ok(Math.abs((f.draws[0].x - origin) / span - rate.crossProjected * .04) < 1e-8);
    f.cancel();
  }
});

test('wind travels between worker results and aligns translucent samples without dimming the rim', () => {
  const { draws, frames, step, submit, deliver, cancel } = playbackFixture('menu');
  const first = draws[0];
  submit(0.2, 0.01);
  step(40);
  const x = draws[0].x;
  step(40);
  assert.ok(first.x < x && x < draws[0].x && draws[0].x < first.x + 1);
  assert.equal(draws[0].source, first.source);
  deliver();
  assert.equal(draws.length, 1, 'a completed worker frame must not immediately replace the visible one');
  step(20);
  assert.equal(draws.length, 2);
  assert.notEqual(draws[0].source, draws[1].source);
  assert.equal(draws[1].mode, 'lighter');
  assert.equal(draws[0].weight + draws[1].weight, 1);
  assert.ok(draws[1].weight > 0 && draws[1].weight < 1);
  assert.ok(Math.abs(draws[0].x - draws[1].x - 1.04) < 1e-6);
  cancel();
  assert.equal(frames.size, 0);
});

test('a slow volume cannot hit a hard stop or expose transparent margins before its replacement', () => {
  const { draws, step, submit, cancel } = playbackFixture('menu');
  submit(0.2, 0.01);
  step(600);
  const x = draws[0].x;
  step(300);
  assert.ok(draws[0].x > x && draws[0].x < 0);
  cancel();
});

test('steady volume delivery keeps the morph speed even through the end of each sample', () => {
  for (const variant of ['compact', 'menu', 'tile']) {
    const { draws, submit, deliver, step, cancel } = playbackFixture(variant);
    submit(0.2);
    deliver();
    let previous = 0;
    for (let frame = 0; frame < 10; frame++) {
      step(20);
      const weight = draws[1].weight;
      assert.ok(weight - previous > 0.085 && weight - previous < 0.11, variant);
      previous = weight;
    }
    cancel();
  }
});

test('a calm tile morphs on its foreground clock, coalesces early arrivals and drops old sizes', () => {
  const { canvas, draws, frames, step, submit, deliver } = playbackFixture('tile');
  submit(0.2);
  deliver();
  assert.equal(frames.size, 0);
  step(20);
  const target = draws[1].source;
  const weight = draws[1].weight;
  for (const time of [0.4, 0.6, 0.8]) { submit(time); deliver(); }
  step(20);
  assert.equal(draws[1].source, target);
  assert.ok(draws[1].weight > weight && draws[1].weight < 0.5);
  for (let i = 0; i < 10; i++) step(20);
  assert.equal(draws[0].source, target, 'advance through clean samples without reusing an earlier blend');
  canvas.width += 1;
  draws.length = 0;
  step(16);
  assert.equal(draws.length, 0);
});

test('hourly morphs stay inside the mask and presentation stops when hidden or reduced', () => {
  for (const reason of ['hidden', 'reduced', 'detached']) {
    const { canvas, document, draws, frames, reduced, step, submit, deliver } = playbackFixture('icon');
    submit(0.25, 0.1);
    assert.equal(draws.length, 1, 'keep the first image until the icon worker replies');
    deliver();
    step(20);
    assert.equal(draws.length, 2);
    assert.ok(draws.every(draw => draw.x === 0 && draw.y === 0));
    document.hidden = reason === 'hidden';
    reduced.matches = reason === 'reduced';
    canvas.isConnected = reason !== 'detached';
    draws.length = 0;
    step(16);
    assert.equal(draws.length, 0);
    assert.equal(frames.size, 0);
  }
});

test('a late native frame still releases cheap startup artwork without running animated jobs off-frame', () => {
  const frames = new Map(), timers = new Map(), painted = [];
  let next = 0;
  const queue = createCloudPaintQueue({
    performance: { now: () => 180 },
    requestAnimationFrame(callback) { frames.set(++next, callback); return next; },
    cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(callback) { timers.set(++next, callback); return next; },
    clearTimeout(id) { timers.delete(id); },
  });
  queue.schedule({}, time => painted.push(['animated', time]));
  queue.schedule({}, time => painted.push(['first', time]), { firstFrame: true });
  assert.equal(timers.size, 1);
  const [id, fallback] = timers.entries().next().value;
  timers.delete(id);
  fallback();
  assert.deepEqual(painted, [['first', 180]]);
  assert.equal(frames.has(1), false);
  assert.equal(frames.size, 1);
  const [frame, draw] = frames.entries().next().value;
  frames.delete(frame);
  draw(192);
  assert.deepEqual(painted, [['first', 180], ['animated', 192]]);
});

test('daylight fades into ambient twilight and only a visible Moon contributes a nighttime key', () => {
  const sun = { elevationDeg: -25, azimuthDeg: 90 };
  assert.equal(proceduralCloudLight(sun, { elevationDeg: -5, azimuthDeg: 270 }).intensity, 0);
  const moonlight = proceduralCloudLight(sun, { elevationDeg: 25, azimuthDeg: 270 });
  assert.ok(moonlight.direction[0] < 0 && moonlight.intensity > 0);
  assert.ok(moonlight.tint[2] > moonlight.tint[0]);
  const horizon = proceduralCloudLight({ elevationDeg: -0.833, azimuthDeg: 90 });
  assert.ok(horizon.daylight > 0 && horizon.intensity === 0);
  const midday = proceduralCloudLight({ elevationDeg: 32, azimuthDeg: 90 });
  assert.equal(midday.intensity, 1);
});

async function copyWeatherLifecycle(directory) {
  const lifecyclePath = '3d-weather-codrops-main/src/weather-lifecycle.mjs';
  const precipitationPath = 'assets/js/weather-precipitation-motion.js';
  for (const path of [lifecyclePath, precipitationPath, 'assets/js/weather-water-optics.js']) {
    const destination = join(directory, path);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(new URL(`../${path}`, import.meta.url), destination);
  }
  return join(directory, lifecyclePath);
}

test('numeric cloud coverage controls strength and unknown coverage never becomes false clear', async () => {
  const clear = cloud.resolveCloudAppearance(cloudy(0)), partial = cloud.resolveCloudAppearance(cloudy(35)), full = cloud.resolveCloudAppearance(cloudy(100));
  assert.equal(clear.opacity, 0);
  assert.ok(partial.opacity > 0 && partial.opacity < full.opacity && full.opacity < .7);
  assert.equal(clear.measured, true);
  assert.equal(cloud.resolveCloudAppearance(cloudy(null)).measured, false);
  assert.ok(cloud.resolveCloudAppearance(cloudy(null)).opacity > 0);
  assert.equal(cloud.resolveCloudAppearance({ current: { cloud: null }, weatherMeta: { cloudCover: 0 } }).opacity, 0);
  assert.equal(cloud.resolveCloudAppearance(cloudy(false)).measured, false);
  assert.equal(cloud.resolveCloudAppearance(cloudy([])).measured, false);
  await new Promise(resolve => setImmediate(resolve)); // The optional enhancement never delays core module exports.
  assert.equal(resolveWeatherSceneFallback(cloudy(0)).clouds, false);
  const clearSky = { current: { cloud: 45, condition: { code: 1000, text: 'Clear sky' } },
    weatherMeta: { weatherCode: 0, cloudLayers: layers(75, 0, 0) } };
  const clearAppearance = cloud.resolveCloudAppearance(clearSky);
  assert.equal(clearAppearance.opacity, 0);
  assert.equal(clearAppearance.bandCoverage, null);
  assert.equal(cloud.resolveCloudBandAppearance(clearAppearance, 0).opacity, 0);
  assert.equal(resolveWeatherSceneFallback(clearSky).clouds, false);
  assert.equal(clearSky.current.cloud, 45, 'presentation preserves the provider reading');
});

test('a rejected optional cloud asset cannot prevent core weather loading or its static recovery', async () => {
  const temporaryRoot = resolve(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'weather-cloud-optional-'));
  try {
    const file = await copyWeatherLifecycle(directory);
    // The real ESM import of the omitted cloud helper rejects.
    const lifecycle = await import(`${pathToFileURL(file).href}?v=missing-cloud-asset`);
    const now = Date.parse('2026-11-07T10:00:00Z');
    const payload = { ...cloudy(75), location: { tz_id: 'UTC' }, forecast: { forecastday: [7, 8, 9, 10].map(day => ({ date: `2026-11-${String(day).padStart(2, '0')}`, day: {} })) } };
    const controller = lifecycle.createWeatherController({ service: { getCurrentWeather: async () => payload }, now: () => now });
    assert.equal(await controller.setLocation('public QA city'), payload);
    assert.equal(controller.getState().loading, false);
    assert.equal(controller.getState().error, null);
    const render = (type, props) => ({ type, props });
    const overcast = lifecycle.renderWeatherSceneFallback(render, { weatherData: payload });
    assert.equal(overcast.props.children.length, 2);
    assert.equal(overcast.props.children[0].props.className, 'weather-scene-recovery__overcast-surface');
    assert.equal(overcast.props.children[0].props.ref, undefined);
    assert.equal(overcast.props.children[1].props.className, 'weather-scene-recovery__clouds');
    assert.equal(overcast.props.children[1].props.children.length, 3);
    assert.equal(lifecycle.resolveWeatherSceneFallback({ current: { condition: { code: 1000, text: 'Clear sky' } } }).clouds, false);
    controller.dispose();
  } finally {
    assert.equal(dirname(directory), temporaryRoot, 'remove only the exact fixture directory created in the OS temporary directory');
    await rm(directory, { recursive: true, force: true });
  }
});

test('mainly clear weather can paint measured clouds after a late helper without a weather rerender', async () => {
  const temporaryRoot = resolve(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'weather-cloud-late-'));
  const gateKey = `nika-cloud-helper:${directory}`;
  let release, timer, cloudNode;
  globalThis[gateKey] = new Promise(resolve => { release = resolve; });
  try {
    const file = await copyWeatherLifecycle(directory);
    const helper = join(directory, 'assets/js/weather-cloud-motion.js');
    await writeFile(helper, `await globalThis[${JSON.stringify(gateKey)}];\nexport * from ${JSON.stringify(new URL('../assets/js/weather-cloud-motion.js', import.meta.url).href)};\n`);
    const lifecycle = await Promise.race([import(`${pathToFileURL(file).href}?v=late-helper`), new Promise((_, reject) => { timer = setTimeout(() => reject(Error('core exports waited for optional cloud asset')), 1500); })]);
    clearTimeout(timer);
    const weather = cloudy(45, layers(0, 0, 100)); weather.current.condition = { code: 1000, text: 'Mainly clear' };
    const clearSky = { ...weather, current: { ...weather.current, condition: { code: 1000, text: 'Clear sky' } } };
    assert.equal(lifecycle.resolveWeatherSceneFallback(clearSky).clouds, false, 'clear sky needs no optional cloud helper to stay clear');
    const tree = lifecycle.renderWeatherSceneFallback((type, props) => ({ type, props }), { weatherData: weather, embedded: true, variant: 'header-panel' }, null);
    cloudNode = tree.props.children.find(node => node.props.className === 'weather-scene-recovery__clouds');
    assert.ok(cloudNode, 'positive measured cover creates a container even before the optional helper is ready');
    const f = fixture(), attributes = new Set();
    f.container.setAttribute = name => attributes.add(name);
    cloudNode.props.ref(f.container);
    assert.equal(f.styles[0].get('transform'), undefined, 'the helper is actually still pending');
    release(); await import(`${pathToFileURL(helper).href}?v=late-helper`); await new Promise(resolve => setImmediate(resolve));
    assert.ok(attributes.has('data-weather-cloud-raster-fallback'), 'the temporary fixture omits the optional procedural renderer');
    assert.ok(f.styles[0].get('transform'), 'the original ref receives the late helper without a React rerender');
    assert.equal(Number(f.styles[0].get('opacity')), 0);
    assert.ok(Number(f.styles[2].get('opacity')) > 0 && Number(f.styles[2].get('opacity')) < .1);
    cloudNode.props.ref(null); cloudNode = null;
    assert.equal(f.frames.size, 0);
  } finally {
    clearTimeout(timer); release(); cloudNode?.props.ref(null); delete globalThis[gateKey];
    assert.equal(dirname(directory), temporaryRoot);
    await rm(directory, { recursive: true, force: true });
  }
});

test('separate complete model layers change silhouette without replacing primary total coverage', () => {
  const low = cloud.resolveCloudAppearance(cloudy(75, layers(100, 0, 0)));
  const high = cloud.resolveCloudAppearance(cloudy(75, layers(0, 0, 100)));
  const mid = cloud.resolveCloudAppearance(cloudy(75, layers(0, 100, 0)));
  assert.equal(high.coverage, 75, 'model total=100 must not replace primary 75%');
  assert.equal(high.layerEvidence, true);
  assert.ok(low.opacity > mid.opacity && mid.opacity > high.opacity);
  assert.ok(low.flattenY > mid.flattenY && mid.flattenY > high.flattenY);
  assert.ok(high.spreadX > low.spreadX);
  const neutral = cloud.resolveCloudAppearance(cloudy(75));
  for (const invalid of [layers(null, 0, 100), { ...layers(0, 0, 100), source: 'unknown' }, { ...layers(0, 0, 100), validTime: '' }]) {
    const result = cloud.resolveCloudAppearance(cloudy(75, invalid));
    assert.equal(result.layerEvidence, false); assert.equal(result.opacity, neutral.opacity);
  }
  const future = cloudy(75, layers(0, 0, 100)); future.weatherMeta.appearanceTimeMs = Date.parse('2026-11-08T03:00:00Z');
  assert.equal(cloud.resolveCloudAppearance(future).layerEvidence, false);
  assert.equal(cloud.resolveCloudAppearance(cloudy(0, layers(100, 0, 0))).opacity, 0, 'separate model cannot invent clouds over a measured zero');
});

test('a nearly clear model does not erase the observed cloud field at the Hamm sunset', () => {
  const measured = { current: { cloud: 50, condition: { code: 1003, text: 'Partly cloudy' } } };
  const model = { ...layers(3.9, 0, 0), total: 3.9 };
  const appearance = cloud.resolveCloudAppearance({ ...measured, weatherMeta: { cloudLayers: model } });
  assert.deepEqual(appearance, cloud.resolveCloudAppearance(measured));
  assert.ok(cloud.resolveCloudBandAppearance(appearance, 0).opacity > .4);
});

test('a measured overcast sky keeps the middle deck, lower patches and high veils distinct', () => {
  const model = cloud.resolveCloudAppearance(cloudy(100, layers(21.9, 99.2, 1.6)));
  const [low, mid, high] = [0, 1, 2].map(index => cloud.resolveCloudBandAppearance(model, index));
  assert.ok(mid.opacity > low.opacity && low.opacity > high.opacity);
  assert.ok(low.flattenY > mid.flattenY && mid.flattenY > high.flattenY);
  assert.ok(low.lift < mid.lift && mid.lift < high.lift);
  assert.ok(high.spreadX > mid.spreadX);

  const partial = cloud.resolveCloudAppearance(cloudy(75, layers(null, 0, 24)));
  assert.deepEqual(partial.bandCoverage, [null, 0, 24]);
  assert.ok(cloud.resolveCloudBandAppearance(partial, 0).opacity > 0, 'unknown low coverage retains a neutral estimate');
  assert.equal(cloud.resolveCloudBandAppearance(partial, 1).opacity, 0, 'an explicit zero does not create a middle deck');
  const forecast = cloudy(75, layers(30, 0, 100));
  forecast.weatherMeta.appearanceTimeMs = Date.parse('2026-11-08T12:00:00Z');
  assert.equal(cloud.resolveCloudAppearance(forecast).bandCoverage, null);
  const selected = layers(20, 45, 70);
  forecast.weatherMeta.forecastCloudLayers = selected;
  assert.deepEqual(cloud.resolveCloudAppearance(forecast).bandCoverage, [20, 45, 70]);
  forecast.weatherMeta.forecastCloudLayers = {
    ...selected, validTime: undefined, aggregation: 'available-instants-mean',
    validFrom: '2026-11-08T08:00:00Z', validThrough: '2026-11-08T16:00:00Z',
  };
  assert.deepEqual(cloud.resolveCloudAppearance(forecast).bandCoverage, [20, 45, 70]);
  forecast.weatherMeta.forecastCloudLayers.validThrough = '2026-11-07T16:00:00Z';
  assert.equal(cloud.resolveCloudAppearance(forecast).bandCoverage, null);
  const clear = cloud.resolveCloudAppearance(cloudy(0, layers(100, 100, 100)));
  assert.ok([0, 1, 2].every(index => cloud.resolveCloudBandAppearance(clear, index).opacity === 0));
});

test('rain, snow, fog and storm retain their existing weather effects under thin-layer metadata', () => {
  for (const [code, text] of [[1183, 'Rain'], [1210, 'Snow'], [1030, 'Fog'], [1273, 'Thunderstorm']]) {
    const weather = cloudy(5, layers(0, 0, 100)); weather.current.condition = { code, text };
    const appearance = cloud.resolveCloudAppearance(weather), fallback = resolveWeatherSceneFallback(weather);
    assert.ok(appearance.opacity >= .65); assert.equal(appearance.flattenY, 1);
    assert.equal(fallback.clouds, true);
    assert.equal(fallback.precipitation, text !== 'Fog');
  }
});

test('fog, snow, rain, overcast and storm use different cloud silhouettes', () => {
  const band = code => cloud.resolveCloudBandAppearance(cloud.resolveCloudAppearance({ current: { cloud: 75, condition: { code } } }), 1);
  assert.ok(band(1030).opacity < band(1006).opacity, 'foreground fog does not add a second dense cloud sheet');
  assert.ok(band(1009).flattenY < band(1006).flattenY, 'overcast clouds form a flatter deck');
  assert.ok(band(1210).flattenY < band(1183).flattenY, 'snow clouds use flatter sheets than rain clouds');
  assert.ok(band(1273).opacity > band(1183).opacity && band(1273).flattenY > band(1183).flattenY, 'storm billows are darker and deeper');
  const density = code => cloud.precipitationParticleDensity({ current: { condition: { code }, precip_mm: 200 } });
  assert.ok(density(1153) < density(1183) && density(1183) < density(1189) && density(1189) < density(1195));
});

test('layered skies use deck textures while broken low clouds and storms retain volume', () => {
  const family = (code, cloudLayers) => cloud.resolveCloudSpriteFamily(cloud.resolveCloudAppearance({
    current: { cloud: 75, condition: { code } }, weatherMeta: { cloudLayers },
  }));
  for (const code of [1009, 1183, 1210, 1030]) assert.equal(family(code), 'deck');
  assert.equal(family(1003, layers(65, 12, 8)), 'cumulus');
  assert.equal(family(1003, layers(12, 22, 65)), 'deck');
  assert.equal(family(1273, layers(12, 22, 65)), 'cumulus');
  const moduleUrl = 'https://weather.test/assets/js/weather-cloud-motion.js?v=example';
  for (const shape of ['deck', 'cumulus', 'scattered', 'frayed', 'layered', 'overcast-detail']) {
    assert.equal(cloud.cloudSpriteUrl(shape, moduleUrl), `https://weather.test/assets/images/weather/cloud-${shape}-natural.webp?v=example`);
  }
});

test('distant decks drift more slowly through the same continuous wind field', () => {
  const flow = run(60, 20, 270, 20);
  const travel = band => cloud.sampleCloudAdvection(flow, .5, .35, 1, band) - .5;
  assert.ok(travel(0) > travel(1) && travel(1) > travel(2) && travel(2) > 0);
  assert.ok(Math.abs(travel(0) / travel(1) - 3000 / 850) < 1e-10);
  assert.ok(Math.abs(travel(1) / travel(2) - 7000 / 3000) < 1e-10);
});

test('lightning is elapsed-time based with two short strokes and a long quiet interval', () => {
  const random = () => 0;
  const state = { elapsed: 0 };
  for (let tick = 0; tick < 27; tick++) assert.equal(cloud.advanceStormFlash(state, .25, random), 0);
  assert.equal(cloud.advanceStormFlash(state, .25, random), 34);
  assert.equal(cloud.advanceStormFlash(state, .095, random), 0);
  const returnStroke = cloud.advanceStormFlash(state, .025, random);
  assert.ok(returnStroke > 0 && returnStroke < 15);
  assert.equal(cloud.advanceStormFlash(state, .20, random), 0);
  assert.equal(state.next, 15);
  const sample = fps => {
    const current = { elapsed: 0 };
    let intensity;
    for (let tick = 0; tick < fps * 7.15; tick++) intensity = cloud.advanceStormFlash(current, 1 / fps, random);
    return intensity;
  };
  assert.ok(Math.abs(sample(40) - sample(60)) < 1e-7);
});

test('cloud appearance transitions preserve state and ease shape and opacity without a pause catch-up jump', () => {
  const low = cloud.resolveCloudAppearance(cloudy(100, layers(100, 0, 0))), high = cloud.resolveCloudAppearance(cloudy(100, layers(0, 0, 100)));
  const state = {}; cloud.smoothCloudAppearance(state, low, 100);
  const first = { ...state }; cloud.smoothCloudAppearance(state, high, 100 + 1 / 30);
  assert.ok(state.opacity < first.opacity && state.opacity > first.opacity - .03);
  assert.ok(state.flattenY < first.flattenY && state.flattenY > first.flattenY - .03);
  const beforePause = state.opacity; cloud.smoothCloudAppearance(state, high, 500);
  assert.ok(beforePause - state.opacity < .03);
  const runAppearance = fps => { const value = {}; cloud.smoothCloudAppearance(value, low, 0); for (let frame = 1; frame <= 6 * fps; frame++) cloud.smoothCloudAppearance(value, high, frame / fps); return value; };
  assert.ok(Math.abs(runAppearance(30).opacity - runAppearance(60).opacity) < 1e-12);
  cloud.smoothCloudAppearance(state, high, 501, true); assert.equal(state.opacity, high.opacity);
});

test('all forecast entry projections discard current layer evidence and retain their own numeric cover', async () => {
  for (const entry of ['widget', 'header-preview', 'header-dropdown']) {
    const text = await readFile(new URL(`../3d-weather-codrops-main/src/${entry}.mjs`, import.meta.url), 'utf8');
    const ast = parse(text, { sourceType: 'module', ecmaVersion: 'latest', range: true });
    const node = ast.body.flatMap(item => item.declarations || []).find(item => item.id?.name === 'weatherForForecastDay');
    const project = new Function('resolveForecastSceneMeta', `return ${text.slice(...node.init.range)}`)(resolveForecastSceneMeta);
    const weather = { ...cloudy(90, layers(0, 0, 100)), location: { tz_id: 'Asia/Tokyo' } };
    weather.weatherMeta.cloudWindLayers = uniformCloudWind(90, 180).weatherMeta.cloudWindLayers;
    const slot = { date: '2026-11-08', day: { cloud: 25, condition: { code: 1003, text: 'Partly cloudy' } } };
    const projected = project(weather, slot);
    assert.equal(projected.current.cloud, 25, entry); assert.equal(projected.weatherMeta.cloudLayers, null, entry);
    assert.equal(projected.weatherMeta.cloudWindLayers, undefined, 'today’s wind cannot fill an unavailable forecast');
    const dailyWinds = uniformCloudWind(25, 270).weatherMeta.cloudWindLayers;
    slot.day.cloudWindLayers = dailyWinds;
    assert.equal(project(weather, slot).weatherMeta.cloudWindLayers, dailyWinds);
    const hourlyWinds = uniformCloudWind(30, 0).weatherMeta.cloudWindLayers;
    const forecastHour = { timeMs: Date.parse('2026-11-08T02:00:00Z'), cloudWindLayers: hourlyWinds };
    assert.equal(project(weather, { ...slot, forecastHour }).weatherMeta.cloudWindLayers, hourlyWinds);
    assert.equal(project(weather, { ...slot, forecastHour: { timeMs: forecastHour.timeMs } }).weatherMeta.cloudWindLayers, undefined);
    assert.equal(weather.weatherMeta.cloudLayers.high, 100, 'current data must stay intact');
  }
});

const componentWind = (heightMetres, speedKph, directionDegrees) => ({ heightMetres, speedKph, directionDegrees });
const uniformCloudWind = (speedKph, directionDegrees) => ({
  weatherMeta: { cloudWindLayers: [850, 3000, 7000].map(height => componentWind(height, speedKph, directionDegrees)) },
});

function run(fps, wind = 20, degree = 90, seconds = 60) {
  const flow = cloud.createCloudFlow(0);
  for (let frame = 1; frame <= fps * seconds; frame++) cloud.advanceCloudFlow(flow, frame / fps, wind, degree);
  return flow;
}

test('wind drift is frame-rate independent and weather changes accelerate smoothly', () => {
  const a = run(30), b = run(60), north = run(30, 20, 0), west = run(30, 20, 270);
  const south = run(60, 20, 180);
  const expectedMetres = 20 / 3.6 * 60;
  assert.ok(Math.abs(a.crossMetres + expectedMetres) < 1e-10);
  assert.ok(Math.abs(a.crossMetres - b.crossMetres) < 1e-10);
  assert.ok(Math.abs(west.crossMetres - expectedMetres) < 1e-10);
  assert.ok(Math.abs(north.crossMetres) < 1e-10 && Math.abs(a.depthMetres) < 1e-10);
  assert.ok(Math.abs(north.depthMetres - expectedMetres) < 1e-10);
  assert.ok(Math.abs(south.depthMetres + expectedMetres) < 1e-10);
  const previous = a.crossMps;
  cloud.advanceCloudFlow(a, a.time + 1 / 30, 180, 270);
  assert.ok(a.crossMps > previous && a.crossMps < previous + .35);
  assert.deepEqual(cloud.cloudWind({ current: { wind_kph: 12, wind_degree: 240 } }), { speed: 12, degree: 240 });
  assert.deepEqual(cloud.cloudWind({ weatherMeta: { windSpeedKph: 17, windDirection: 45 } }), { speed: 17, degree: 45 });
  assert.deepEqual(cloud.cloudWind({ current: { wind_kph: 12 } }), { speed: 12, degree: null });
  assert.deepEqual(cloud.cloudWind({ current: { wind_kph: 12, wind_degree: '' },
    weatherMeta: { windSpeedKph: 17, windDirection: 45 } }), { speed: 17, degree: 45 });
  const forecast = cloudSurfaceWind => ({
    current: { wind_kph: 50, wind_degree: 200 }, weatherMeta: { cloudSurfaceWind },
  });
  assert.deepEqual(cloud.cloudWind(forecast({ speedKph: 9, directionDegrees: 180 })), { speed: 9, degree: 180 });
  assert.deepEqual(cloud.cloudWind(forecast({ speedKph: 0, directionDegrees: null })), { speed: 0, degree: null });
  assert.deepEqual(cloud.cloudWind(forecast({ speedKph: 9, directionDegrees: null })), { speed: 50, degree: 200 });
  assert.equal(run(30, 18, null).depthMetres, 0);
  const initiallyUnknown = cloud.createCloudFlow();
  cloud.advanceCloudFlow(initiallyUnknown, .1, 18, null);
  cloud.advanceCloudFlow(initiallyUnknown, .2, 18, 270);
  assert.ok(Math.abs(initiallyUnknown.crossMetres - .5) < 1e-10);
  const calm = cloud.createCloudFlow();
  cloud.advanceCloudFlow(calm, .1, 0);
  cloud.advanceCloudFlow(calm, .2, 18, 270);
  assert.ok(calm.crossMetres > 0 && calm.crossMetres < .01);
});

test('layer growth follows wind and shear in both axes without resetting its phase or moving other bands', () => {
  const sample = (speed, upper, frames = 1) => {
    const flow = cloud.createCloudFlow();
    const layers = [componentWind(850, speed, 0), componentWind(3000, speed, upper), null];
    for (let i = 1; i <= frames; i++) cloud.advanceCloudLayerFlow(flow, i * 6 / frames, layers, { continuous: true });
    return flow;
  };
  const still = sample(0, 0), slow = sample(4, 0), fast = sample(36, 0), shear = sample(36, 180);
  const phase = flow => flow.windTracks[0].mixing;
  assert.equal(phase(still), 0);
  assert.ok(phase(slow) > 0 && phase(fast) > phase(slow) && phase(shear) > phase(fast));
  assert.equal(shear.windTracks[2].mixing, 0);
  assert.equal(shear.windTracks[0].depthProjected, fast.windTracks[0].depthProjected);
  assert.ok(Math.abs(phase(shear) - phase(sample(36, 180, 360))) < 1e-10);
  // Compare only the shape, with identical projected coordinates and lighting.
  for (const stratus of [0, 1]) {
    const draw = cloudProfileFixture(176, 88, 'menu');
    const appearance = { condition: stratus ? 'overcast' : 'broken', coverage: 76, bandCoverage: [76, 0, 0], stratus };
    const pixels = flow => draw(90, 0, { appearance, tracks: flow.windTracks.map(({ mixing }) => ({ mixing })) });
    assert.notDeepEqual(pixels(fast), pixels(shear));
  }
  const accumulated = phase(shear);
  cloud.advanceCloudLayerFlow(shear, 7, [componentWind(850, 0, null), null, null], { continuous: true });
  assert.equal(phase(shear), accumulated);
});

test('vertical shear depends on the wind difference, independent of perspective', () => {
  const draw = cloudProfileFixture(256, 96, 'tile');
  const appearance = { condition: 'broken', coverage: 55, bandCoverage: [55, 0, 0] };
  const lower = componentWind(850, 36, 270);
  function frame(upper) {
    const flow = cloud.createCloudFlow();
    cloud.advanceCloudLayerFlow(flow, 0, [lower, upper, null]);
    return draw(90, 0, { appearance, tracks: flow.windTracks });
  }
  const baseline = frame(null);
  assert.deepEqual(frame(componentWind(3000, 36, 270)), baseline);
  assert.notDeepEqual(frame(componentWind(3000, 36, 90)), baseline);
});

test('height winds use independent real-time vectors and preserve tracks when a report is missing', () => {
  const flow = cloud.createCloudFlow();
  const reports = [componentWind(850, 27, 270), componentWind(3000, 36, 0), componentWind(7000, 18, 90)];
  const options = { continuous: true };
  cloud.advanceCloudLayerFlow(flow, 60, reports, options);
  const [low, middle, high] = flow.windTracks;
  assert.ok(Math.abs(low.crossMetres - 450) < 1e-10);
  assert.ok(Math.abs(middle.depthMetres - 600) < 1e-10);
  assert.ok(Math.abs(high.crossMetres + 300) < 1e-10);
  const x = band => cloud.sampleCloudAdvection(flow, .5, .2, 1, band);
  assert.ok(x(0) > .5 && Math.abs(x(1) - .5) < 1e-10 && x(2) < .5);
  assert.ok(cloud.sampleCloudVerticalAdvection(flow, .5, .2, .5, 1, 1) < .5);
  const before = x(0), distance = low.crossProjected;
  cloud.advanceCloudLayerFlow(flow, 61, [null, componentWind(3000, 0, null), componentWind(7000, 18, null)], options);
  assert.equal(x(0), before);
  assert.equal(middle.depthMetres, 600);
  assert.equal(high.crossMetres, -300);
  cloud.advanceCloudLayerFlow(flow, 62, [componentWind(1700, 27, 270), null, null], options);
  assert.ok(Math.abs(low.crossProjected - distance - distance / 120) < 1e-10, 'new height alters only future displacement');
  assert.equal(flow.elapsed, 62);
});

test('the DOM-owned field survives a renderer retry and pauses instead of catching up', () => {
  const scope = {}, flow = cloud.sharedCloudFlow(scope, 100);
  cloud.advanceCloudFlow(flow, 100.1, 20, 90);
  const before = { ...flow };
  assert.equal(cloud.sharedCloudFlow(scope, 500), flow);
  cloud.advanceCloudFlow(flow, 500, 20, 90);
  assert.equal(flow.crossMetres, before.crossMetres);
  assert.equal(flow.depthMetres, before.depthMetres);
  assert.equal(flow.elapsed, before.elapsed);
  cloud.advanceCloudFlow(flow, 500.1, 20, 90);
  assert.ok(Math.abs(flow.elapsed - before.elapsed - .1) < 1e-10);
  assert.equal(cloud.cloudMotionNow({ performance: { timeOrigin: 100000, now: () => 2500 } }), 102.5);
});

test('clouds deform independently and continuously without a short repeating spin', () => {
  const seed = cloud.cloudSeed([-5, 4, -2]), flow = run(30);
  const a = cloud.sampleCloudPuff(flow, seed, 0), b = cloud.sampleCloudPuff(flow, seed, 1);
  assert.notDeepEqual(a, b);
  assert.equal(cloud.cloudSeed([-5, 4, -2]), cloud.cloudSeed([...[-5, 4, -2]]));
  let previous;
  const sampled = [];
  for (let time = 0; time <= 600; time += .25) {
    const puff = cloud.sampleCloudPuff({ elapsed: time }, seed, 0);
    assert.ok(Math.abs(puff.rotation) <= .055 && Math.abs(puff.x) <= .075);
    assert.ok(puff.volume >= .935 && puff.volume <= 1.065);
    if (previous) assert.ok(Math.abs(puff.rotation - previous.rotation) < .002);
    if (time % 30 === 0) sampled.push(puff.rotation);
    previous = puff;
  }
  assert.equal(new Set(sampled.map(value => value.toFixed(6))).size, sampled.length);
  for (const time of [37, 43, 59, 67, 79]) {
    const delta = .0001;
    const left = (cloud.cloudNoise(time, seed) - cloud.cloudNoise(time - delta, seed)) / delta;
    const right = (cloud.cloudNoise(time + delta, seed) - cloud.cloudNoise(time, seed)) / delta;
    assert.ok(Math.abs(left - right) < .00001);
  }
});

test('wind follows the horizon across layers, forecast tiles and hourly icons without changing physical distance', () => {
  for (const degrees of [0, 90, 180, 203, 270, 315]) {
    const flow = cloud.createCloudFlow();
    const layers = [850, 3000, 7000].map(height => componentWind(height, 36, degrees));
    cloud.advanceCloudLayerFlow(flow, 2, layers, { continuous: true });
    const radians = degrees * Math.PI / 180;
    for (const [width, height] of [[375, 115], [375, 639], [156, 94], [32, 32]]) {
      const drift = projectCloudDrift(flow.windTracks, width, height);
      const rate = projectCloudDrift(flow.windTracks.map(track => track.rate), width, height);
      flow.windTracks.forEach((track, i) => {
        const span = 2 * layers[i].heightMetres * Math.tan(23 * Math.PI / 180) / Math.SQRT1_2;
        const x = drift[2 * i], y = drift[2 * i + 1];
        assert.ok(Math.abs(track.crossMetres + 20 * Math.sin(radians)) < 1e-10);
        assert.ok(Math.abs(track.depthMetres - 20 * Math.cos(radians)) < 1e-10);
        assert.ok(Math.abs(x - track.crossMetres / span) < 1e-10);
        assert.ok(Math.abs(y * height / width + track.depthMetres / span * Math.SQRT1_2 * .25) < 1e-10);
        assert.ok(Math.abs(y - 2 * rate[2 * i + 1]) < 1e-10);
        assert.ok(Math.abs(cloud.sampleCloudVerticalAdvection(flow, .5, .2, height / width, 1, i) - .5 - y) < 1e-10);
        if (degrees === 203) assert.ok(y > 0 && x * width > 2 * y * height);
      });
    }
  }
});

test('front and back winds approach or recede along the foreshortened sky', () => {
  const seed = cloud.cloudSeed([-5, 4, -2]);
  const calm = cloud.createCloudFlow();
  for (let frame = 1; frame <= 3600; frame++) {
    cloud.advanceCloudFlow(calm, frame / 30, 0, 0);
    const pose = cloud.sampleCloudLayer(calm, seed);
    assert.ok(pose.x === 0 && pose.z === 0);
    assert.ok(pose.opacity >= .92 && pose.opacity <= 1);
  }
  const north = run(60, 27, 0, 4), south = run(60, 27, 180, 4);
  for (const flow of [north, south]) {
    assert.ok(Math.abs(cloud.sampleCloudAdvection(flow, .53, .35) - .53) < 1e-10);
  }
  const west = run(60, 27, 270, 4);
  const center = .5;
  const vertical = (flow, band = 0, heightToWidth = .4) =>
    cloud.sampleCloudVerticalAdvection(flow, center, .4, heightToWidth, 1, band) - center;
  const horizontal = cloud.sampleCloudAdvection(west, center, .4) - center;
  assert.ok(Math.abs(vertical(north) * .4 + horizontal * Math.SQRT1_2 * .25) < 1e-10);
  assert.ok(Math.abs(vertical(south) + vertical(north)) < 1e-10);
  assert.ok(Math.abs(vertical(north, 0, .8) * 2 - vertical(north)) < 1e-10);
  assert.ok(vertical(north) < vertical(north, 2) && vertical(north, 2) < 0);
  assert.ok(cloud.sampleCloudVerticalAdvection({ depthMetres: 56 }, 0, .3, .4) < 0);
  const near = cloud.sampleCloudLayer(north, seed);
  const far = cloud.sampleCloudLayer(south, seed);
  const upper = cloud.sampleCloudLayer(north, seed, .35, {}, 2);
  assert.ok(near.z > upper.z && upper.z > 0 && far.z < 0);
  assert.ok(near.scaleX > far.scaleX);
});

test('viewport sizing starts at the real size and eases resize targets without a catch-up jump', () => {
  const state = {};
  cloud.smoothCloudViewport(state, 28, 11, 100);
  assert.equal(state.width, 28); assert.equal(state.height, 11);
  cloud.smoothCloudViewport(state, 40, 16, 100 + 1 / 30);
  assert.ok(state.width > 28 && state.width < 29);
  const beforePause = state.width;
  cloud.smoothCloudViewport(state, 40, 16, 200);
  assert.ok(state.width > beforePause && state.width < beforePause + 1.3);
  for (let frame = 1; frame <= 90; frame++) cloud.smoothCloudViewport(state, 40, 16, 200 + frame / 30);
  assert.ok(Math.abs(state.width - 40) < .02 && Math.abs(state.height - 16) < .02);
});

function fixture({ observerFailure = false } = {}) {
  let now = 0, next = 1, resize, intersect, sightline, disconnected = 0;
  const frames = new Map(), listeners = new Map(), scope = {};
  const events = prefix => ({
    addEventListener: (name, listener) => listeners.set(prefix + name, listener),
    removeEventListener: name => listeners.delete(prefix + name),
  });
  const motion = { matches: false, ...events('motion:') };
  const view = {
    ...events('view:'), performance: { timeOrigin: 100000, now: () => now }, matchMedia: () => motion,
    requestAnimationFrame: callback => { const id = next++; frames.set(id, callback); return id; },
    cancelAnimationFrame: id => frames.delete(id),
    ResizeObserver: class { constructor(callback) { resize = callback; } observe() { if (observerFailure) throw Error('observer failed'); } disconnect() { disconnected++; } },
    IntersectionObserver: class { constructor(callback) { intersect = callback; } observe(target) { sightline = target; } disconnect() { disconnected++; } },
  };
  const document = { ...events('document:'), defaultView: view, hidden: false };
  const styles = [new Map(), new Map(), new Map()];
  const container = { ownerDocument: document, isConnected: true, closest: () => scope,
    getBoundingClientRect: () => ({ width: 375, height: 100 }),
    children: styles.map(style => ({ style: { setProperty: (name, value) => style.set(name, value) } })),
  };
  return { container, styles, frames, listeners, motion, document, get disconnected() { return disconnected; },
    resize: () => resize(), get sightline() { return sightline; },
    intersect: (value, target = sightline) => intersect([value].flat().map(isIntersecting => ({ target, isIntersecting }))),
    tick(time) { now = time; const current = [...frames.values()]; frames.clear(); current.forEach(callback => callback(time)); },
  };
}

function makeNativeController(controlHeight = 0) {
  const f = fixture();
  const styles = new Map();
  const style = { setProperty(name, value, priority) { styles.set(name, { value, priority }); } };
  const canvas = { dataset: {}, style, getContext: () => ({}), setAttribute() {}, remove() {} };
  f.document.createElement = () => canvas;
  Object.assign(f.container, {
    closest: selector => selector === '.weather-header-preview' ? f.container : null,
    getRootNode: () => ({}), appendChild() {}, setAttribute() {}, removeAttribute() {},
  });
  let running = false, paused = 0, resumed = 0, bankLift;
  f.container.getBoundingClientRect = () => ({ top: 50, width: 375, height: 100 });
  f.container.querySelector = selector => selector === '.weather-header-card__toggle'
    ? { getBoundingClientRect: () => ({ top: 150 - controlHeight, height: controlHeight }) } : null;
  const weather = cloudy(65);
  weather.weatherMeta = { ...weather.weatherMeta, ...uniformCloudWind(36, 270).weatherMeta };
  const controller = cloud.createProceduralCloudMotion(f.container, weather, {
    createCloudCompositor: () => ({
      viewport: canvas,
      pause() { paused++; },
      resume() { resumed++; },
      reset() { running = false; delete canvas.dataset.weatherCloudPlayback; },
    }),
    getProceduralCloudPainter: () => ({
      schedule: (target, paint) => paint(0), cancel() {},
      paint(context, width, height, options) {
        bankLift = options.bankLift;
        if (!f.motion.matches) { running = true; canvas.dataset.weatherCloudPlayback = 'native'; }
        return true;
      },
    }),
    proceduralCloudLight,
  });
  return { f, controller, styles, get bankLift() { return bankLift; },
    get running() { return running; }, get paused() { return paused; }, get resumed() { return resumed; } };
}

test('the header measures the control before positioning banks and bounds the lift on short screens', () => {
  const lift = height => {
    const scene = makeNativeController(height);
    scene.controller.dispose();
    return scene.bankLift;
  };
  assert.ok(lift(12) < lift(24));
  assert.equal(lift(65), .15);
});

test('batched intersection events keep the latest visibility when reopening the menu', () => {
  const scene = makeNativeController();
  const { f, controller, resumed } = scene;
  f.intersect([true, false]);
  assert.equal(f.frames.size, 0);
  f.intersect([false, true]);
  assert.equal(f.frames.size, 1);
  assert.equal(scene.resumed, resumed + 1, 'restart the compositor before another frame arrives');
  controller.dispose();
});

test('page cache recovery rechecks the visible sky and restarts exactly one clock on both cloud paths', () => {
  for (const native of [true, false]) {
    const { f, controller } = native ? makeNativeController() : (() => {
      const fixtureView = fixture();
      fixtureView.container.closest = () => fixtureView.container;
      return { f: fixtureView, controller: cloud.createFallbackCloudMotion(fixtureView.container, uniformCloudWind(36, 270)) };
    })();
    const flow = cloud.sharedCloudFlow(f.container);
    const hide = f.listeners.get('view:pagehide'), show = f.listeners.get('view:pageshow');
    const view = f.document.defaultView;
    view.visualViewport = { width: 375, height: 640, offsetTop: 20 };
    let top = 100;
    f.container.getBoundingClientRect = () => ({ top, left: 0, width: 375, height: 100 });
    f.tick(200);
    hide({ persisted: true });
    const travelled = flow.windTracks[0].crossMetres;
    f.intersect([false, true]);
    f.resize();
    assert.equal(f.frames.size, 0, 'a pagehide before visibilitychange also stops the clock');
    f.tick(30200);
    top = -90;
    show({ persisted: true });
    assert.equal(f.frames.size, 0, 'do not resume a strip above the visible viewport');
    hide({ persisted: true });
    f.tick(40200);
    top = 100;
    show({ persisted: true });
    f.listeners.get('document:visibilitychange')();
    f.resize();
    assert.equal(f.frames.size, 1, 'a stale hidden intersection cannot block the restored page');
    f.tick(40250);
    assert.ok(Math.abs(flow.windTracks[0].crossMetres - travelled - .5) < 1e-8, 'no hidden time is replayed');
    // Simulate a lost frame callback and a missing pagehide notification.
    f.frames.clear();
    f.tick(90250);
    show({ persisted: true });
    assert.equal(f.frames.size, 1, 'replace a stale rAF handle on cache restore');
    f.tick(90300);
    assert.ok(Math.abs(flow.windTracks[0].crossMetres - travelled - 1) < 1e-8, 'discard a hidden gap even without pagehide');
    f.intersect([true, false]);
    assert.equal(f.frames.size, 0);
    f.intersect([false, true]);
    assert.equal(f.frames.size, 1);
    controller.dispose();
    assert.equal(f.frames.size, 0);
    assert.equal(f.listeners.size, 0);
  }
});

test('returning to the sky keeps the visible wind path without replaying it or counting hidden time', () => {
  const { f, controller, styles } = makeNativeController();
  for (const name of ['mask-image', '-webkit-mask-image']) {
    assert.equal(styles.get(name)?.priority, 'important', 'override the header mask reset only on the cloud viewport');
    assert.match(styles.get(name)?.value, /linear-gradient\(to right, transparent.*transparent\)/);
  }
  const flow = cloud.sharedCloudFlow(f.container);
  f.tick(160);
  f.intersect(false);
  assert.ok(Math.abs(flow.windTracks[0].crossMetres - 1.6) < 1e-8);
  f.tick(5500);
  f.intersect(false);
  f.intersect(true);
  f.tick(5530);
  assert.ok(Math.abs(flow.windTracks[0].crossMetres - 1.9) < 1e-8);
  controller.dispose();
});

test('a reduced-motion frame stops native transport even before the media change callback', () => {
  const scene = makeNativeController();
  const { f, controller } = scene;
  assert.equal(scene.running, true);
  f.motion.matches = true;
  f.tick(17);
  assert.equal(scene.running, false);
  assert.equal(scene.paused, 1);
  assert.equal(f.frames.size, 0);
  f.motion.matches = false;
  f.listeners.get('motion:change')();
  f.tick(67);
  assert.equal(scene.running, true);
  controller.dispose();
  assert.equal(f.frames.size, 0);
});

test('a still cloud deck follows a resized forecast opening inside a fixed panel', () => {
  const f = fixture();
  f.motion.matches = true;
  let height = 150;
  const opening = { getBoundingClientRect: () => ({ top: 20, height }) };
  const scene = { getBoundingClientRect: () => ({ top: 0, left: 0, width: 375, height: 600 }) };
  const panel = { querySelector: key => key.endsWith('__scene') ? scene : opening };
  Object.assign(f.container, {
    closest: key => key === '.weather-header-dropdown' ? panel : null,
    getRootNode: () => ({}), appendChild() {}, setAttribute() {}, removeAttribute() {},
  });
  f.document.createElement = () => ({
    dataset: {}, style: { setProperty() {} }, getContext: () => ({}), setAttribute() {}, remove() {},
  });
  const frames = [];
  const controller = cloud.createProceduralCloudMotion(f.container, cloudy(85), {
    getProceduralCloudPainter: () => ({
      schedule: (canvas, paint) => paint(0), cancel() {},
      paint(context, w, h, options) { frames.push(options.bankWindow?.height); return true; },
    }),
    proceduralCloudLight,
  });
  try {
    assert.equal(frames.at(-1), .25);
    height = 180;
    f.resize();
    f.resize();
    assert.deepEqual(frames, [.25, .3]);
    height = 0;
    f.resize();
    assert.equal(frames.at(-1), undefined);
    assert.equal(f.frames.size, 0);
  } finally { controller.dispose(); }
});

test('closing the curtain and handing off clouds preserve the header ceiling geometry and mask', () => {
  for (const cover of [85, 100]) {
    const f = fixture();
    const flags = new Set(), style = new Map();
    const attributes = new Set();
    const rect = top => ({ left: 0, top, width: 393, height: 185 });
    const header = { getBoundingClientRect: () => rect(0) };
    const host = {
      closest: () => header, getBoundingClientRect: () => rect(54),
      hasAttribute: key => flags.has(key), setAttribute: key => flags.add(key), removeAttribute: key => flags.delete(key),
    };
    let travel = 0, notify, reveal;
    const preview = { getBoundingClientRect: () => rect(54 - travel) };
    f.document.defaultView.MutationObserver = class {
      constructor(fn) { notify = fn; }
      observe() {}
      disconnect() {}
    };
    f.document.createElement = () => ({
      style: { setProperty: (key, value) => style.set(key, value) },
      getContext: () => ({}), setAttribute() {}, remove() {},
    });
    Object.assign(f.container, {
      closest: selector => selector === '.weather-header-preview' ? preview : null,
      getRootNode: () => ({ host }), getBoundingClientRect: () => rect(-31.5 - travel),
      appendChild() {}, setAttribute: key => attributes.add(key), removeAttribute: key => attributes.delete(key),
    });
    const renderer = {
      getProceduralCloudPainter: () => ({
        schedule: (canvas, paint) => paint(0), cancel() {},
        prepare(canvas, context, width, height, options, ready) { reveal = ready; return true; },
        paint: () => true,
      }),
      proceduralCloudLight,
    };
    const controller = cloud.createProceduralCloudMotion(f.container, cloudy(cover), renderer);
    assert.equal(flags.has('data-weather-opaque-sky'), false, 'keep the base sky until the first paint');
    reveal();
    assert.equal(f.sightline, preview, 'the 22px header reveal strip is not the visible sky');
    f.intersect([true, false]);
    f.resize();
    assert.equal(f.frames.size, 0, 'resizing the hidden header must not restart its sky');
    f.intersect([false, true]);
    assert.equal(f.frames.size, 1, 'resume one loop on reveal');
    for (const shift of [185, 87.25, 0]) {
      flags.add('data-weather-curtain-open');
      notify();
      travel = shift;
      flags.delete('data-weather-curtain-open');
      notify();
      assert.equal(style.get('top'), '31.5px');
      assert.equal(style.get('height'), '185px');
      assert.equal(flags.has('data-weather-opaque-sky'), cover === 100);
    }
    f.document.defaultView.devicePixelRatio = 2;
    f.resize();
    assert.equal(flags.has('data-weather-opaque-sky'), false);
    reveal();
    assert.equal(flags.has('data-weather-opaque-sky'), cover === 100);
    controller.dispose({ preserveFrame: true });
    const next = cloud.createProceduralCloudMotion(f.container, cloudy(cover === 100 ? 85 : 100), renderer);
    assert.ok(attributes.has('data-cloud-handoff'));
    assert.ok(attributes.has('data-weather-cloud-procedural-ready'), 'keep the visible ceiling mask during handoff');
    assert.equal(flags.has('data-weather-opaque-sky'), cover === 100, 'keep showing the painted state');
    reveal();
    assert.equal(attributes.has('data-cloud-handoff'), false);
    assert.ok(attributes.has('data-weather-cloud-procedural-ready'));
    assert.equal(flags.has('data-weather-opaque-sky'), cover !== 100);
    next.dispose();
    assert.equal(attributes.has('data-weather-cloud-procedural-ready'), false);
    assert.equal(flags.size, 0);
    assert.equal(f.frames.size, 0);
  }
});

test('native fallback uses only actual height wind and keeps shape motion without it', () => {
  const f = fixture();
  const controller = cloud.createFallbackCloudMotion(f.container, {
    current: { wind_kph: 60, wind_degree: 270 },
    weatherMeta: { cloudWindLayers: [null, componentWind(3000, 72, 0), componentWind(7000, 72, 90)] },
  });
  const translations = () => f.styles.map(style => style.get('transform').match(/translate3d\(([-\d.]+)px,([-\d.]+)px/).slice(1).map(Number));
  const before = translations();
  for (let time = 34; time <= 10000; time += 34) f.tick(time);
  const after = translations();
  assert.deepEqual(after[0], before[0]);
  assert.equal(after[1][0], before[1][0]);
  assert.ok(after[1][1] < before[1][1]);
  assert.ok(after[2][0] < before[2][0]);
  controller.dispose();
});

test('native cloud banks use compositor tracks at each reported speed without waiting for a frame', () => {
  const f = fixture();
  const tracks = new Map();
  f.container.children.forEach((node, band) => {
    node.animate = (frames, timing) => {
      const track = { frames, timing, cancelled: false, cancel() { this.cancelled = true; } };
      tracks.set(band, track);
      return track;
    };
  });
  const scene = cloud.createFallbackCloudMotion(f.container, {
    weatherMeta: { cloudWindLayers: [componentWind(850, 36, 270), componentWind(3400, 72, 90), componentWind(7000, 72, 180)] },
  });
  const axes = transform => transform.match(/translate3d\(([-\d.]+)px,([-\d.]+)px/).slice(1).map(Number);
  const velocity = ({ frames, timing }) => {
    const [start, end] = frames.map(({ transform }) => axes(transform));
    return end.map((position, axis) => (position - start[axis]) * 1000 / timing.duration);
  };
  const lower = tracks.get(0), middle = tracks.get(1);
  assert.deepEqual([...tracks.keys()], [0, 1, 2]);
  const high = velocity(tracks.get(2));
  assert.equal(high[0], 0);
  assert.ok(Math.abs(high[1] - 375 * 20 * .25 / (4 * 7000 * Math.tan(Math.PI / 5))) < .01);
  assert.equal(velocity(lower)[1], 0);
  assert.ok(Math.abs(velocity(lower)[0] - 375 * 10 * Math.SQRT1_2 / (1700 * Math.tan(Math.PI / 5))) < .01);
  assert.ok(velocity(middle)[0] < 0);
  assert.ok(Math.abs(velocity(lower)[0] / velocity(middle)[0] + 2) < .02);
  f.motion.matches = true;
  f.listeners.get('motion:change')();
  assert.ok(lower.cancelled && middle.cancelled);
  assert.equal(f.frames.size, 0);
  f.motion.matches = false;
  f.listeners.get('motion:change')();
  assert.notEqual(tracks.get(0), lower);
  scene.dispose();
  assert.ok(tracks.get(0).cancelled && tracks.get(1).cancelled);
});

test('native fallback changes its raster transform and pauses/cleans up all observers and frames', () => {
  const f = fixture(), controller = cloud.createFallbackCloudMotion(f.container, uniformCloudWind(18, 270));
  const before = f.styles[0].get('transform');
  for (let time = 34; time <= 3000; time += 34) f.tick(time);
  assert.notEqual(f.styles[0].get('transform'), before);
  assert.equal(f.frames.size, 1);
  f.document.hidden = true; f.listeners.get('document:visibilitychange')(); assert.equal(f.frames.size, 0);
  f.document.hidden = false; f.listeners.get('document:visibilitychange')(); assert.equal(f.frames.size, 1);
  f.intersect(false); assert.equal(f.frames.size, 0);
  f.intersect(true); assert.equal(f.frames.size, 1);
  f.motion.matches = true; f.listeners.get('motion:change')(); assert.equal(f.frames.size, 0);
  f.resize();
  controller.dispose(); controller.dispose();
  assert.equal(f.frames.size, 0); assert.equal(f.listeners.size, 0); assert.equal(f.disconnected, 2);
  const broken = fixture({ observerFailure: true });
  assert.throws(() => cloud.createFallbackCloudMotion(broken.container, {}), /observer failed/);
  assert.equal(broken.disconnected, 1); assert.equal(broken.frames.size, 0); assert.equal(broken.listeners.size, 0);
});

test('clipped artwork follows the visibility of the displayed weather frame', () => {
  const f = fixture();
  const hero = { getBoundingClientRect: () => ({ top: 0, width: 360, height: 100 }) };
  const dropdown = { querySelector: () => hero };
  const closest = f.container.closest;
  f.container.closest = selector => selector === '.weather-header-dropdown' ? dropdown : closest(selector);
  f.container.parentElement = { hasAttribute: () => true };
  const controller = cloud.createFallbackCloudMotion(f.container, { current: { wind_kph: 18, wind_degree: 270 } });
  assert.equal(f.sightline, hero);
  f.intersect(false, f.container);
  assert.equal(f.frames.size, 1);
  f.intersect(false);
  assert.equal(f.frames.size, 0);
  f.intersect(true);
  assert.equal(f.frames.size, 1);
  controller.dispose();
});

test('a slow visible cloud frame covers elapsed distance, but a hidden tab does not', () => {
  const f = fixture();
  const controller = cloud.createFallbackCloudMotion(f.container, uniformCloudWind(27, 270));
  const x = () => Number(f.styles[0].get('transform').match(/translate3d\(([-\d.]+)px/)[1]);
  const start = x();
  f.tick(2200);
  const expected = 375 * 7.5 * 2.2 * Math.SQRT1_2 / (1700 * Math.tan(Math.PI / 5));
  assert.ok(Math.abs(x() - start - expected) < .01);
  f.document.hidden = true;
  f.listeners.get('document:visibilitychange')();
  const before = x();
  f.tick(15000);
  f.document.hidden = false;
  f.listeners.get('document:visibilitychange')();
  f.tick(15020);
  assert.ok(x() > before && x() - before < .1);
  controller.dispose();
});

test('fallback cloud motion uses each display frame across refresh rates', () => {
  for (const refreshRate of [24, 30, 48, 60, 75, 90, 120, 144, 165, 240]) {
    const f = fixture();
    const controller = cloud.createFallbackCloudMotion(f.container, { current: { wind_kph: 18, wind_degree: 270 } });
    const style = f.container.children[0].style;
    const setProperty = style.setProperty;
    let paints = 0;
    style.setProperty = (property, value) => {
      if (property === 'transform') paints++;
      setProperty(property, value);
    };
    for (let frame = 1; frame <= refreshRate; frame++) f.tick(frame * 1000 / refreshRate);
    assert.equal(paints, refreshRate, `${refreshRate} Hz display painted ${paints} frames`);
    controller.dispose();
  }
});

test('native fallback lays out three separated cloud anchors with reduced motion', () => {
  const f = fixture(); f.motion.matches = true;
  const controller = cloud.createFallbackCloudMotion(f.container, {});
  const centers = f.container.children.map((node, index) =>
    Number(f.styles[index].get('transform').match(/translate3d\(([-\d.]+)px/)[1]) / 375 + parseFloat(node.style.width) / 200);
  assert.ok(centers[0] > .13 && centers[0] < .34);
  assert.ok(centers[1] > .48 && centers[1] < .69);
  assert.ok(centers[2] > .74 && centers[2] < .94);
  assert.ok(Number(f.container.children[0].style.aspectRatio) < Number(f.container.children[1].style.aspectRatio));
  assert.ok(Number(f.container.children[1].style.aspectRatio) < Number(f.container.children[2].style.aspectRatio));
  assert.equal(f.frames.size, 0);
  controller.dispose();
});

test('rain cloud regions share one silhouette per depth and use local art after a decode failure', async () => {
  const shapeNames = layers => layers.map(regions => regions.map(style => {
    const source = style.get('background-image');
    assert.ok(source);
    assert.match(style.get('mask-image'), /linear-gradient/);
    return source.match(/cloud-(.+)-natural/)[1];
  }));
  const run = async failed => {
    const f = fixture();
    f.motion.matches = true;
    f.document.defaultView.Image = class {
      naturalWidth = 1440;
      naturalHeight = 600;
      set src(value) {
        this.url = value;
        globalThis.queueMicrotask(() => (failed.test(value) ? this.onerror : this.onload)?.());
      }
      get src() { return this.url; }
    };
    const layers = f.container.children.map((node, index) => {
      const regions = Array.from({ length: 3 }, () => new Map());
      const attributes = new Set();
      node.children = regions.map(style => ({
        style: { setProperty: (key, value) => style.set(key, value), removeProperty: key => style.delete(key) },
        setAttribute: (key, value) => style.set(key, value),
      }));
      node.hasAttribute = attribute => attributes.has(attribute);
      node.setAttribute = attribute => attributes.add(attribute);
      node.removeAttribute = attribute => attributes.delete(attribute);
      node.style.removeProperty = property => f.styles[index].delete(property);
      return regions;
    });
    const data = { current: { cloud: 100, condition: { code: 1189, text: 'Moderate rain' } } };
    const controller = cloud.createFallbackCloudMotion(f.container, data);
    await new Promise(resolve => globalThis.setImmediate(resolve));
    controller.dispose();
    return shapeNames(layers);
  };
  const full = await run(/a^/);
  assert.ok(full.every(regions => new Set(regions).size === 1));
  assert.equal(new Set(full.flat()).size, 3);
  const failedNew = await run(/cloud-(ragged-scud|storm-bank|broken-veils)-natural/);
  assert.deepEqual(failedNew.map(regions => regions[0]), ['frayed', 'overcast-detail', 'layered']);
});

test('native cloud formation follows the location date without reseeding for each forecast hour', () => {
  const at = (appearanceTimeMs, localtime) => {
    const f = fixture();
    f.motion.matches = true;
    const weather = cloudy(75);
    weather.location = { lat: 51.34, lon: 12.37, tz_id: 'Europe/Berlin', localtime };
    weather.weatherMeta.appearanceTimeMs = appearanceTimeMs;
    const controller = cloud.createFallbackCloudMotion(f.container, weather);
    const transforms = f.styles.map(style => style.get('transform'));
    controller.dispose();
    return transforms;
  };
  const evening = at(Date.parse('2026-12-10T21:40:00Z'));
  assert.deepEqual(at(Date.parse('2026-12-10T22:40:00Z')), evening);
  const afterMidnight = at(Date.parse('2026-12-10T23:40:00Z'));
  assert.notDeepEqual(afterMidnight, evening);
  assert.deepEqual(at(Date.parse('2026-12-11T08:40:00Z')), afterMidnight);
  assert.deepEqual(at(null, '2026-12-11 00:40'), afterMidnight);
});

test('decoded clouds keep a visible silhouette before a reduced-motion panel can paint', async () => {
  const f = fixture();
  f.motion.matches = true;
  f.container.getBoundingClientRect = () => ({ width: 0, height: 0 });
  f.document.defaultView.Image = class {
    naturalWidth = 1440;
    naturalHeight = 600;
    set src(value) {
      this.url = value;
      globalThis.queueMicrotask(() => this.onload?.());
    }
    get src() { return this.url; }
  };
  const armed = new Set();
  f.container.children.forEach((node, index) => {
    const layerStyles = Array.from({ length: 3 }, () => new Map());
    node.children = layerStyles.map(layer => ({
      style: { setProperty: (name, value) => layer.set(name, value), removeProperty: name => layer.delete(name) },
      setAttribute: (name, value) => layer.set(name, value),
    }));
    node.hasAttribute = () => armed.has(index);
    node.setAttribute = () => {
      for (const layer of layerStyles) assert.match(layer.get('background-image'), /cloud-.+-natural\.webp/);
      armed.add(index);
    };
    node.style.removeProperty = name => f.styles[index].delete(name);
  });
  const controller = cloud.createFallbackCloudMotion(f.container, cloudy(70));
  await Promise.resolve();
  assert.equal(armed.size, 3);
  assert.equal(f.frames.size, 0);
  controller.dispose();
});

test('native layer updates ease the existing raster field instead of replacing or jumping its appearance', () => {
  const f = fixture(), weather = cloudy(100, layers(100, 0, 0));
  const first = cloud.createFallbackCloudMotion(f.container, weather);
  const opacity = Number(f.styles[0].get('opacity')), transform = f.styles[0].get('transform');
  first.dispose();
  const second = cloud.createFallbackCloudMotion(f.container, cloudy(100, layers(0, 0, 100)));
  assert.equal(Number(f.styles[0].get('opacity')), opacity, 'new model appearance begins at the retained old state');
  assert.equal(f.styles[0].get('transform'), transform, 'the same wind field and anchors are retained');
  f.tick(34);
  assert.ok(Number(f.styles[0].get('opacity')) < opacity && Number(f.styles[0].get('opacity')) > opacity - .02);
  for (let time = 68; time <= 8000; time += 34) f.tick(time);
  assert.ok(Number(f.styles[0].get('opacity')) < opacity * .25);
  assert.ok(Number(f.styles[2].get('opacity')) > 0, 'only the high veil remains after the transition');
  const [, scaleX, scaleY] = f.styles[2].get('transform').match(/scale\(([-\d.]+),([\d.]+)\)/);
  assert.equal(Math.abs(Number(scaleX)), Number(scaleY), 'the high cloud raster keeps its proportions as opacity changes');
  second.dispose();
});

test('the actual 3D cloud wrapper retains geometry across ordinary React rerenders', async () => {
  const text = await readFile(new URL('../3d-weather-codrops-main/src/scene.mjs', import.meta.url), 'utf8');
  const ast = parse(text, { sourceType: 'module', ecmaVersion: 'latest', range: true });
  const node = ast.body.find(item => item.type === 'FunctionDeclaration' && item.id.name === 'WeatherCloudLayer');
  const slots = [], scope = {}, motion = { matches: false }, state = { gl: { domElement: { closest: () => scope } }, viewport: { width: 30, height: 10 } };
  let cursor = 0, frame, priority, now = 100, weather = { ...cloudy(100, layers(100, 0, 0)), current: { ...cloudy(100).current, wind_kph: 0 } };
  const React = {
    useContext: () => weather,
    useRef: value => { const index = cursor++; return slots[index] ||= { current: value }; },
    useMemo: (factory, deps) => { const index = cursor++, old = slots[index]; if (!old || deps.some((value, key) => !Object.is(value, old.deps[key]))) slots[index] = { value: factory(), deps }; return slots[index].value; },
    useCallback: (callback, deps) => React.useMemo(() => callback, deps),
    createElement: (type, props) => ({ type, props }),
  };
  class Vector { set(x, y, z) { Object.assign(this, { x, y, z }); return this; } }
  class Object3D { position = new Vector(); scale = new Vector(); }
  const wrapper = new Function('React', 'CloudMotionContext', 'N', 'P', 'c', 'O', 'cloudMotion', 'document', 'globalThis', `${text.slice(...node.range)};return WeatherCloudLayer;`)(React, {}, () => state, (callback, value) => { frame = callback; priority = value; }, Object3D, {}, { ...cloud, cloudMotionNow: () => now }, { hidden: false }, { matchMedia: () => motion });
  const props = { position: [-5, 4, -2], bounds: [12, 4, 4], segments: 2, volume: 15, color: '#FFFFFF', opacity: .6 };
  const first = wrapper(props), group = { position: new Vector(), scale: new Vector(), parent: { getWorldScale: vector => vector.set(1, 1, 1) }, updateMatrixWorld() {} };
  first.props.ref.current = group;
  const records = [0, 1].map(index => ({ position: new Vector().set(index, 2, 3), volume: 4, rotation: index }));
  records.forEach(first.props.distribute); frame();
  const positions = records.map(record => ({ ...record.position }));
  cursor = 0;
  const second = wrapper({ ...props, position: [...props.position], bounds: [...props.bounds] });
  assert.equal(second.props.bounds, first.props.bounds); assert.equal(second.props.position, first.props.position);
  assert.equal(second.props.seed, first.props.seed); assert.equal(second.props.distribute, first.props.distribute);
  assert.equal(second.props.speed, 0); assert.equal(second.props.growth, 0); assert.equal(priority, -1);
  frame();
  records.forEach((record, index) => assert.ok(Math.abs(record.position.x - positions[index].x) < .001));
  const previous = group.position.x;
  assert.ok(Math.abs(previous - props.position[0]) > .1, 'fixture has a visible initial placement offset');
  state.viewport.width = 60; state.viewport.height = 20; now += 1 / 30;
  frame();
  assert.ok(Math.abs(group.position.x - previous) < .6, 'doubling viewport width cannot immediately double the cloud offset');
  const resized = group.position.x;
  for (let index = 0; index < 90; index++) { now += 1 / 30; frame(); }
  assert.ok(Math.abs(group.position.x - resized) > 1, 'the actual wrapper reaches the resized placement smoothly');
  motion.matches = true;
  state.viewport.width = 40; state.viewport.height = 15; now += 1 / 30;
  frame();
  const reducedPosition = group.position.x;
  motion.matches = false; now += 1 / 30;
  frame();
  assert.ok(Math.abs(group.position.x - reducedPosition) < .05, 'resuming after a reduced-motion resize uses the current size without returning to the old orientation');
  const oldBounds = second.props.bounds, oldSeed = second.props.seed, oldDistribute = second.props.distribute;
  const opacity = records[0].opacity, scaleY = group.scale.y;
  weather = { ...weather, weatherMeta: { cloudLayers: layers(0, 0, 100) } };
  cursor = 0; const third = wrapper({ ...props }); now += 1 / 30; frame();
  assert.equal(third.props.bounds, oldBounds); assert.equal(third.props.seed, oldSeed); assert.equal(third.props.distribute, oldDistribute);
  assert.ok(records[0].opacity < opacity && records[0].opacity > opacity - .03);
  assert.ok(group.scale.y < scaleY && group.scale.y > scaleY - .03, 'profile changes ease the existing group rather than regenerating its puffs');
  for (let index = 0; index < 240; index++) { now += 1 / 30; frame(); }
  assert.ok(group.scale.y < .25 && records[0].opacity < opacity * .25);
});

test('wide formations advance across the view while wrap occurs beyond the visible edge', () => {
  const east = run(60, 16, 90, 8), west = run(60, 16, 270, 8);
  const left = cloud.sampleCloudAdvection(east, .55, .8, 2);
  const right = cloud.sampleCloudAdvection(west, .55, .8, 2);
  const projectedSpanMetres = 2 * 850 * Math.SQRT2 * Math.tan(23 * Math.PI / 180);
  const projectedStep = 2 * west.crossMetres / projectedSpanMetres;
  assert.ok(projectedStep > .025, 'westerly drift is visible at model time');
  assert.ok(Math.abs(left - (.55 - projectedStep)) < 1e-10, 'easterly drift moves left');
  assert.ok(Math.abs(right - (.55 + projectedStep)) < 1e-10, 'westerly drift moves right');
  const exit = cloud.sampleCloudAdvection({ crossMetres: 0 }, 1.79, .8, 2);
  const wrapped = cloud.sampleCloudAdvection({ crossMetres: 8 }, 1.79, .8, 2);
  assert.ok(exit > 1.7 && wrapped < -.7, 'wrapping is invisible on both sides');
  const resumed = cloud.createCloudFlow(1790000000);
  assert.ok(Math.abs(cloud.sampleCloudAdvection(resumed, .31, .75, 2) - .31) < 1e-8);
});

test('different cloud banks blend independently and switch partners only at a fully formed silhouette', () => {
  const seed = cloud.cloudSeed([51.34, 12.37, 1]);
  const otherSeed = cloud.cloudSeed([51.34, 12.37, 2]);
  const result = cloud.sampleCloudMorph(12, seed, {});
  assert.notDeepEqual(result, cloud.sampleCloudMorph(12, otherSeed));
  assert.equal(cloud.sampleCloudMorph(12, seed, result), result);
  let previous = cloud.sampleCloudMorph(0, seed), changes = 0;
  for (let frame = 1; frame <= 2400; frame++) {
    const next = cloud.sampleCloudMorph(frame / 10, seed);
    if (next.step === previous.step) {
      assert.ok(next.blend >= previous.blend && next.blend - previous.blend < .011);
    } else {
      assert.equal(previous.blend, 1);
      assert.equal(next.blend, 0);
      assert.equal(next.step, previous.step + 1);
      changes++;
    }
    previous = next;
  }
  assert.ok(changes >= 5);
});

test('the clouds do not render legacy upper-level wind cached before a cloud height was available', () => {
  const flow = cloud.createCloudFlow(0);
  cloud.advanceCloudLayerFlow(flow, 1, [null, null, {
    heightMetres: 6850, speedKph: 176.9, directionDegrees: 337, heightSource: 'pressure-level',
  }], { continuous: true });
  assert.equal(flow.windTracks[2].crossMetres, 0);
  assert.equal(flow.windTracks[2].depthMetres, 0);
  cloud.advanceCloudLayerFlow(flow, 2, [null, null, {
    heightMetres: 8964, speedKph: 145.4, directionDegrees: 339, heightSource: 'cloud-layer',
  }], { continuous: true });
  assert.ok(flow.windTracks[2].crossMetres > 0);
  assert.ok(flow.windTracks[2].depthMetres > 0);
});

test('direct high cloud evidence lifts a zero model layer while preserving observed total coverage', () => {
  const weather = cloudy(75, layers(54, 35, 0));
  const baseline = cloud.resolveCloudAppearance(weather);
  const nativeProfile = { heightMetres: 6125, speedKph: 96.2, directionDegrees: 332.7, cloudCover: 4.7 };
  weather.weatherMeta.cloudWindLayers = [null, null, { ...nativeProfile, heightSource: 'pressure-level' }];
  assert.equal(cloud.resolveCloudBandAppearance(cloud.resolveCloudAppearance(weather), 2).opacity, 0);
  weather.weatherMeta.cloudWindLayers[2].heightSource = 'cloud-profile';
  const actual = cloud.resolveCloudAppearance(weather);
  assert.equal(actual.coverage, baseline.coverage);
  assert.deepEqual(actual.bandCoverage, [54, 35, 4.7]);
  assert.ok(cloud.resolveCloudBandAppearance(actual, 2).opacity > 0);
});

test('full-size worker images are released on display, resize, supersession and cancellation', () => {
  const { canvas, submit, receive, stats, cancel } = playbackFixture('menu', null, 0, true);
  let closed = 0;
  const reply = () => receive({ volume: true, bitmap: { width: 120, height: 55, close() { closed++; } } });
  submit(.2); assert.equal(stats.shaderRequested, true); reply();
  assert.equal(canvas.dataset.weatherCloudEngine, 'volume');
  assert.equal(stats.copies, 1);
  submit(.2); reply();
  submit(.3); canvas.width = 120; reply();
  canvas.width = 100;
  submit(.4); cancel(); reply();
  assert.equal(closed, 4);
  assert.equal(stats.copies, 1, 'a stale, resized or cancelled surface cannot overwrite the visible image');
});

test('workers without WebGL keep the full profile and do not retry an unsupported shader every frame', () => {
  const { submit, deliver, stats, step, cancel } = playbackFixture('menu', null, 0, true);
  submit(.2); assert.equal(stats.shaderRequested, true); deliver();
  submit(.4); assert.ok(!stats.shaderRequested); deliver();
  assert.equal(stats.uploads, 3);
  step(31000);
  submit(31.5);
  assert.equal(stats.shaderRequested, true, 'temporary GPU failure must not disable later hardware acceleration');
  cancel();
});

test('playback retains native-size worker images only until replacement or cancellation', () => {
  const { submit, receive, stats, step, cancel } = playbackFixture('menu', null, 0, true);
  const closed = [];
  const send = time => {
    submit(time);
    receive({ volume: true, bitmap: { width: 100, height: 40, close: () => closed.push(time) } });
  };
  send(.2); send(.4);
  assert.deepEqual(closed, []);
  send(.6);
  assert.deepEqual(closed, [.4]);
  for (let i = 0; i < 105; i++) step(1000 / 120);
  assert.deepEqual(closed, [.4, .2]);
  assert.equal(stats.copies, 0);
  cancel(); cancel();
  assert.deepEqual(closed, [.4, .2, .6]);
});

function nativePlanes(solid, supported = true, onSurfaceChange) {
  let now = 0, draws = 0;
  const calls = [];
  const doc = {
    timeline: {}, defaultView: { performance: { now: () => now }, CSS: { supports: () => supported } },
    createElement() {
      const node = {
        style: {}, dataset: {}, ownerDocument: doc, width: 750, height: 368,
        addEventListener(name, callback, capture) { if (capture) this[name] = callback; },
        setAttribute(name) { this[name] = true; },
        append(...nodes) { this.planes = nodes; },
        getContext() {
          return {
            isContextLost: () => this.lost === true,
            drawImage: () => { draws++; this.onDraw?.(); },
            clearRect() {},
          };
        },
        animate(frames, options) {
          const track = {
            frames, node, options, playState: 'running',
            pause() { this.playState = 'paused'; },
            play() { this.playState = 'running'; },
            cancel() { this.cancelled = true; },
          };
          calls.push(track);
          return track;
        },
      };
      return node;
    },
  };
  const canvas = doc.createElement();
  const compositor = createCloudCompositor(canvas, canvas.getContext('2d'), solid, null, onSurfaceChange);
  function paint(time, age = 0, rate = [0.02, -0.01, 0, 0, 0, 0]) {
    now = time;
    const input = { stratus: Number(solid), cover: [1, 0, 0], rate };
    return compositor.present(input, {}, 0, 750, 368, null, now - age);
  }
  return { compositor, canvas, calls, paint, draws: () => draws };
}

test('losing both cloud planes reveals fallback and schedules a first paint on restoration', () => {
  const events = [];
  const { compositor, paint, draws } = nativePlanes(false, true, available => {
    events.push(available);
    if (available) paint(900);
  });
  const { viewport } = compositor;
  const [front, back] = viewport.planes;
  paint(0);
  paint(300);
  viewport.contextlost({ type: 'contextlost', target: back });
  assert.deepEqual(events, [], 'still has the first cloud texture');
  viewport.contextlost({ type: 'contextlost', target: front });
  assert.deepEqual(events, [false]);
  viewport.contextrestored({ type: 'contextrestored', target: back });
  assert.deepEqual(events, [false, true]);
  assert.equal(draws(), 3);
  assert.equal(back.style.opacity, '1');
  viewport.contextrestored({ type: 'contextrestored', target: front });
  assert.equal(draws(), 3);
});

test('a lost cloud canvas cannot erase a healthy plane or permanently disable native motion', () => {
  for (const solid of [true, false]) {
    const { compositor, canvas, calls, paint, draws } = nativePlanes(solid);
    const { viewport } = compositor;
    const [, back] = viewport.planes;
    function change(target, type) { viewport[type]({ type, target }); }
    paint(0);
    paint(300);
    const stale = calls.at(-1);
    change(back, 'contextlost');
    stale.onfinish();
    assert.equal(canvas.style.opacity, '1');
    assert.equal(back.style.opacity, '0');
    assert.ok(!calls[0].cancelled);
    assert.ok(paint(700));
    assert.equal(draws(), 2);
    change(canvas, 'contextlost');
    assert.ok(compositor.suspended);
    assert.ok(paint(1100));
    assert.equal(draws(), 2);
    assert.equal(canvas.dataset.weatherCloudPlayback, undefined);
    change(back, 'contextrestored');
    assert.ok(!compositor.suspended);
    assert.ok(paint(1500));
    assert.equal(calls.at(-1).node, back);
    assert.equal(back.style.opacity, '1');
    assert.equal(canvas.dataset.weatherCloudPlayback, 'native');
    change(canvas, 'contextrestored');
    assert.ok(paint(2000));
    assert.equal(draws(), 4);
    assert.equal(calls.at(-1).node, canvas);
  }
});

test('loss during a worker image upload leaves live wind intact even before the loss event arrives', () => {
  for (const throws of [false, true]) {
    const { compositor, calls, paint } = nativePlanes(false);
    const [, back] = compositor.viewport.planes;
    paint(0);
    back.onDraw = () => {
      back.lost = true;
      if (throws) throw new Error('graphics reset');
    };
    assert.ok(paint(300));
    assert.equal(calls.length, 1);
    assert.ok(!calls[0].cancelled);
    back.lost = false;
    back.onDraw = null;
    assert.ok(paint(700));
    assert.ok(calls.some(t => t.node === back && t.frames[0].transform));
  }
});

test('the stationary viewport lets wind continue across a stalled display callback without a canvas redraw', () => {
  const { compositor, canvas, draws, calls, paint } = nativePlanes(true);
  assert.ok(paint(1000, 120));
  assert.equal(draws(), 1);
  assert.equal(compositor.viewport['data-weather-cloud-viewport'], true);
  assert.equal(compositor.viewport.planes.length, 2);
  assert.ok(compositor.viewport.planes.every(node => node.style.cssText.includes('position:absolute')),
    'both planes share the same origin when the generic header sizing is excluded');
  assert.ok(compositor.viewport.planes.every(node => node['data-weather-cloud-buffer']),
    'both planes must escape the header canvas reset');
  assert.equal(canvas.dataset.weatherCloudPlayback, 'native');
  const at = (animation, time) => {
    const [start, end] = animation.frames.map(({ transform }) =>
      transform.slice(12).split(',').slice(0, 2).map(component => parseFloat(component)));
    const elapsed = (time - animation.startTime) / animation.options.duration;
    return start.map((value, i) => value + elapsed * (end[i] - value));
  };
  const first = calls[0];
  assert.equal(first.node, canvas);
  assert.equal(first.options.easing, 'linear');
  assert.ok(first.options.duration > 1500);
  const a = at(first, 1000), b = at(first, 1650);
  assert.ok(Math.abs((b[0] - a[0]) - 1.3) < 1e-8);
  assert.ok(Math.abs((b[1] - a[1]) + .65) < 1e-8);
  assert.equal(draws(), 1);
  assert.ok(paint(1650, 70));
  const next = calls[1];
  assert.notEqual(next.node, canvas);
  assert.ok(Math.abs(at(next, 1650)[0] - .14) < 1e-8, 'account for worker latency');
  assert.equal(calls.filter(t => t.frames[0].opacity != null).length, 1, 'opaque base stays solid');
  assert.equal(draws(), 2);
  assert.ok(paint(1670));
  assert.equal(draws(), 2, 'never overwrite a partially visible plane');
  compositor.pause();
  assert.ok(calls.every(t => t.playState === 'paused'));
  calls[0].playState = 'finished';
  compositor.resume();
  assert.equal(calls[0].playState, 'finished');
  assert.ok(calls.slice(1).every(t => t.playState === 'running'));
  assert.equal(draws(), 2, 'resume does not wait for a new worker texture');
  compositor.reset();
  assert.ok(calls.every(t => t.cancelled));
  assert.equal(canvas.dataset.weatherCloudPlayback, undefined);
});

test('a late first cloud texture still moves and a delayed replacement cannot rewind the visible wind clock', () => {
  const { calls, paint } = nativePlanes(true);
  assert.ok(paint(15000, 15000));
  const first = calls[0];
  assert.ok(first.options.duration > 4000);
  assert.equal(parseFloat(first.frames[0].transform.slice(12)), 0);
  // One more second of travel. The replacement texture sampled at 0.6 s
  // needs 0.4 s of drift at the same speed to meet the outgoing image.
  assert.ok(paint(16000, 15400));
  const next = calls[1];
  assert.ok(Math.abs(parseFloat(next.frames[0].transform.slice(12)) - .8) < 1e-8);
  assert.ok(next.options.duration > 3000);
  assert.ok(paint(32000, 10000));
  const afterStop = calls.find(a => a.startTime === 32000 && a.frames[0].transform);
  assert.ok(afterStop.options.duration > 4000);
});

test('a late first sample leaves travel and the next plane meets the visible wind clock', () => {
  for (const sign of [-1, 1]) {
    const { calls, paint } = nativePlanes(true);
    const rate = [sign * .02, 0, 0, 0, 0, 0];
    const limitMs = 1000 * (.12 - 1 / 750) / (1.24 * .02);
    const sampledAt = 10000;
    const firstAt = sampledAt + limitMs - 2;
    const x = frame => sign * parseFloat(frame.transform.slice(12));
    assert.ok(paint(firstAt, firstAt - sampledAt, rate));
    const first = calls[0];
    const [start, end] = first.frames;
    const span = (end.offset - start.offset) * first.options.duration;
    assert.ok(span > 400, 'latency must not consume the last pixels before the first displayed frame');
    assert.ok(Math.abs((x(end) - x(start)) / span - .002) < 1e-8);
    // The next result arrives promptly, but the outgoing bank is still behind.
    const nextAt = firstAt + 300;
    assert.ok(paint(nextAt, 180, rate));
    const outgoing = sampledAt * .002 + x(start) + 300 * .002;
    const incoming = (nextAt - 180) * .002 + x(calls[1].frames[0]);
    assert.ok(Math.abs(incoming - outgoing) < 1e-8, 'no forward jump when worker latency recovers');
    assert.ok(x(calls[1].frames[1]) > x(calls[1].frames[0]));
  }
});

test('software playback keeps wind direction and reserves motion during a long worker backlog', () => {
  for (const sign of [-1, 1]) {
    const { canvas, calls, paint } = nativePlanes(true);
    canvas.ownerDocument.defaultView.Worker = class {};
    assert.ok(paint(1000, 0, [sign * .02, 0, 0, 0, 0, 0]));
    const drift = calls[0];
    const x = drift.frames.map(f => sign * parseFloat(f.transform.slice(12)));
    const times = drift.frames.map(f => f.offset * drift.options.duration);
    assert.ok(Math.abs(1000 * x[1] / times[1] - 2) < 1e-8, 'wind speed before reserve');
    assert.ok(times.at(-1) > 45000 && x.at(-1) < 100 * .12 / 1.24);
    assert.ok(x.slice(1).every((n, i) => n > x[i]), 'no stops or reversal through the tail');
    const t = (times.at(-1) + times.at(-2)) / 2;
    assert.ok(paint(1000 + t, t, [sign * .02, 0, 0, 0, 0, 0]));
    const join = sign * parseFloat(calls[1].frames[0].transform.slice(12));
    assert.ok(Math.abs(join - (x.at(-1) + x.at(-2)) / 2) < 1e-8, 'a late handoff respects the reserve');
  }
});

test('a cold menu keeps moving while all four software tiles receive their first samples', () => {
  const { canvas, calls, paint } = nativePlanes(true);
  canvas.ownerDocument.defaultView.Worker = class {};
  assert.ok(paint(1000));
  const { frames, options } = calls[0];
  const end = frames.at(-1), previous = frames.at(-2);
  assert.ok(previous.offset * options.duration < 55000 && options.duration > 120000);
  assert.ok(parseFloat(end.transform.slice(12)) > parseFloat(previous.transform.slice(12)));
});

test('a late software tile still moves after a minute without exposing an empty edge', () => {
  const { calls, paint } = nativePlanes(true);
  assert.ok(paint(70000, 70000));
  const first = calls[0];
  const end = first.frames.at(-1), previous = first.frames.at(-2);
  assert.ok(previous.offset * first.options.duration < 60000);
  assert.ok(first.options.duration > 90000);
  const x = frame => parseFloat(frame.transform.slice(12));
  assert.ok(x(previous) < x(end) && x(end) < 100 * .12 / 1.24);
  // Return a second texture with the same sample time. The two planes
  // have to agree even deep into the extended coast.
  assert.ok(paint(160000, 160000));
  const pos = (90000 / first.options.duration - previous.offset) / (1 - previous.offset);
  const expected = x(previous) + pos * (x(end) - x(previous));
  assert.ok(Math.abs(x(calls[1].frames[0]) - expected) < 1e-8);
});

test('native transparent banks mix linearly and fall back when blending or animation is unavailable', () => {
  assert.equal(nativePlanes(false, false).compositor, null);
  const { compositor, canvas, calls, paint } = nativePlanes(false);
  assert.ok(paint(0, 0, null));
  assert.ok(paint(250, 0, null));
  assert.deepEqual(calls.map(c => c.frames.map(f => f.opacity)), [[1, 0], [0, 1]]);
  assert.equal(calls[0].startTime, calls[1].startTime);
  assert.equal(calls[0].options.duration, calls[1].options.duration);
  assert.equal(calls[1].node.style.mixBlendMode, 'plus-lighter');
  assert.equal(calls.length, 2, 'calm air changes shape without invented wind');
  canvas.animate = () => { throw new Error('unavailable'); };
  assert.equal(paint(500), false);
  assert.equal(canvas.dataset.weatherCloudPlayback, undefined);
  assert.ok(calls.every(t => t.cancelled));
  assert.equal(compositor.viewport.planes[1].style.opacity, '0');
});

test('a finished fade stops only the covered cloud plane, even after the buffers swap again', () => {
  for (const solid of [true, false]) {
    const { compositor, calls, paint } = nativePlanes(solid);
    paint(0);
    const first = calls[0];
    paint(300);
    const fade = calls.at(-1), second = calls[1];
    assert.ok(!first.cancelled && !second.cancelled);
    fade.onfinish();
    assert.equal(first.node.style.opacity, '0');
    assert.ok(first.cancelled && !second.cancelled);
    assert.equal(second.node.style.opacity, '1');
    paint(700);
    const next = calls.at(-1);
    assert.equal(first.node.style.opacity, '1');
    paint(1200);
    const newest = calls.at(-1);
    next.onfinish();
    fade.onfinish();
    assert.equal(first.node.style.opacity, '1');
    assert.equal(second.node.style.opacity, '1');
    assert.ok(!newest.cancelled);
    newest.onfinish();
    assert.equal(first.node.style.opacity, '0');
    assert.equal(second.node.style.opacity, '1');
    compositor.reset();
    newest.onfinish();
    assert.ok(calls.every(t => t.cancelled));
  }
});

test('native planes do not stall after a late sample or leak motion after reset', () => {
  const { compositor, calls, paint, draws } = nativePlanes(true);
  paint(0);
  paint(1500);
  // A single large gap must not permanently slow down normal texture uploads.
  for (let now = 1700; now <= 3900; now += 200) paint(now, 45);
  assert.ok(draws() >= 10);
  assert.ok(calls.filter(t => !t.cancelled && t.frames[0].transform).length <= 2);
  compositor.reset();
  assert.ok(calls.every(t => t.cancelled));
  paint(7000, 0, [-.04, 0, 0, 0, 0, 0]);
  const wind = calls.at(-1);
  assert.match(wind.frames[1].transform, /translate3d\(-/);
  assert.equal(wind.startTime, 7000);
});

test('native transfer keeps just the latest worker image during a fade and closes it on pause', () => {
  const { compositor, canvas, paint, draws } = nativePlanes(true);
  const timers = new Map();
  const view = canvas.ownerDocument.defaultView;
  view.setTimeout = cb => { timers.set(cb, cb); return cb; };
  view.clearTimeout = cb => timers.delete(cb);
  const closed = [];
  function deliver(id) {
    const bitmap = { close() { closed.push(id); } };
    const transfer = { bitmap };
    const input = { stratus: 1, cover: [1, 0, 0], rate: null };
    compositor.present(input, bitmap, 0, 750, 368, null, 200, transfer);
    assert.equal(transfer.bitmap, null);
  }
  paint(0);
  paint(200);
  deliver(1);
  deliver(2);
  assert.equal(timers.size, 1);
  assert.equal(draws(), 2);
  assert.deepEqual(closed, [1]);
  compositor.pause();
  assert.equal(timers.size, 0);
  assert.deepEqual(closed, [1, 2]);
  compositor.reset();
});

test('a late overcast menu texture keeps drifting through a worker timeout and crossfade', () => {
  const { compositor, calls } = nativePlanes(true);
  const draw = cloudProfileFixture(100, 160, 'menu');
  const appearance = { condition: 'overcast', stratus: 1, coverage: 100, bandCoverage: [100, 0, 0] };
  const tracks = [{ rate: { crossProjected: .004, depthProjected: -.003 } }];
  let frame;
  draw(0, 0, { appearance, tracks, compositor: { present(input) { frame = input; return true; } } });
  compositor.present(frame, {}, 0, 537, 1227, null, -5000);
  assert.ok(calls[0].options.duration > 1000, 'keep moving after five seconds of latency');
  const x = parseFloat(calls[0].frames[0].transform.slice(12)) / 100;
  assert.ok(Math.abs(x * (1 + 2 * frame.margin[0]) - .004 * 5) < 1e-8);
  compositor.reset();
});

test('a change of render budget or first paint keeps cloud framing and wind registration stable', () => {
  for (const variant of ['tile', 'compact', 'menu']) {
    const draw = cloudProfileFixture(100, 60, variant);
    const appearance = { condition: 'rain', stratus: 0, coverage: 90, bandCoverage: [90, 0, 0] };
    const tracks = [{ crossProjected: .01, depthProjected: .02, rate: { crossProjected: .007, depthProjected: .006 } }];
    function sample(preview, budget) {
      let frame;
      draw(0, 0, { appearance, tracks, preview, budget, compositor: { present(input) { frame = input; return true; } } });
      return [frame.margin, frame.rim, frame.drift, frame.rate];
    }
    const first = sample(true);
    for (const budget of [undefined, 'balanced', 'fast']) assert.deepEqual(sample(false, budget), first, variant);
  }
});

test('native texture, drift and late handoff use a single wind clock including overscan', () => {
  const { compositor, calls, canvas } = nativePlanes(true);
  const draw = cloudProfileFixture(100, 60, 'compact');
  const dx = .08;
  const appearance = { condition: 'overcast', stratus: 1, coverage: 100, bandCoverage: [100, 0, 0] };
  const tracks = [{ crossProjected: dx * 2, rate: { crossProjected: dx } }];
  let frame;
  draw(0, 0, { appearance, tracks, compositor: { present(input) { frame = input; return true; } } });
  const stretch = 1 + 2 * frame.margin[0];
  assert.ok(Math.abs(frame.drift[0] * stretch - dx * 2) < 1e-8);
  assert.ok(Math.abs(frame.rate[0] * stretch - dx) < 1e-8);
  compositor.present(frame, {}, 0, 750, 368, null, -850);
  const pose = parseFloat(calls[0].frames[0].transform.slice(12)) / 100;
  assert.ok(Math.abs((frame.drift[0] + pose) * stretch - dx * 2.85) < 1e-8);
  assert.equal(parseFloat(canvas.style.width), 100 * stretch);
  compositor.reset();
});

test('cloud silhouettes keep their vertical direction up to the edge of the central flight path', () => {
  const width = 390, height = 93;
  const draw = cloudProfileFixture(width, height, 'compact');
  const appearance = { condition: 'broken', coverage: 60, bandCoverage: [60, 0, 0] };
  const frame = direction => {
    const flow = cloud.createCloudFlow();
    const wind = [componentWind(1000, direction === null ? 0 : 36, direction), null, null];
    cloud.advanceCloudLayerFlow(flow, 10, wind, { continuous: true });
    return draw(90, 0, {
      time: 10, appearance, replace: true, tracks: flow.windTracks,
      projectionScale: cloud.cloudProjectionScale(appearance),
    });
  };
  const reference = frame(null);
  for (const [direction, sign] of [[0, -1], [180, 1]]) {
    const image = frame(direction);
    let shift = 0, minError = Infinity;
    for (let dy = -20; dy <= 20; dy++) {
      let error = 0;
      for (let y = 26; y < height - 26; y += 2) {
        for (let x = 28; x < width - 28; x += 2) {
          const index = (y * width + x) * 4 + 3;
          error += Math.abs(reference[index] - image[index + dy * width * 4]);
        }
      }
      if (error < minError) { minError = error; shift = dy; }
    }
    const projected = sign * width * 100 * .25 / (4 * 1000 * Math.tan(Math.PI / 5));
    assert.ok(Math.abs(shift - projected) < 1, 'vertical travel should agree with wind within one pixel');
  }
});

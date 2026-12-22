import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { parse } from 'espree';
import sharp from 'sharp';

function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (predicate(node)) return node;
  for (const [key, value] of Object.entries(node)) if (key !== 'range') {
    for (const child of Array.isArray(value) ? value : [value]) { const found = find(child, predicate); if (found) return found; }
  }
}

test('forecast cloud tiles keep one outstanding preview and composite only changed layers', async () => {
  const [{ createForecastTileRenderer }, { getProceduralCloudPainter }] = await Promise.all([
    import('../assets/js/weather-forecast-tile-renderer.js'), import('../assets/js/weather-procedural-clouds.js'),
  ]);
  let copies = 0, gradients = 0, ready = 0, fallback = 0, accepts = true;
  const jobs = [], pending = [], timestamps = [];
  const doc = {
    defaultView: {},
    createElement(type) {
      if (type === 'img') return { set src(value) { this.onerror(); } };
      const context = {
        save() {}, restore() {}, scale() {}, fillRect() {}, clearRect() {},
        createRadialGradient() { gradients++; return { addColorStop() {} }; },
        drawImage() { copies++; },
      };
      return { dataset: {}, addEventListener() {}, removeAttribute() {}, toggleAttribute() {}, getContext: () => context };
    },
  };
  Object.assign(getProceduralCloudPainter(doc), {
    schedule(owner, job) { jobs.push(job); },
    cancel() {},
    prepare(owner, context, width, height, options, done) {
      if (!accepts) return false;
      timestamps.push(options.requestedAt);
      pending.push(done);
      return true;
    },
    paint() { fallback++; return true; },
    advance() { return true; },
  });
  const renderer = await createForecastTileRenderer(doc, () => { ready++; });
  const canvas = Object.assign(doc.createElement('canvas'), { width: 168, height: 110 });
  const tile = { canvas, cssWidth: 168, visible: true, kind: 'overcast', cover: 70, period: 'day', seed: 70 };
  const render = time => assert.ok(renderer.render(tile, time));
  tile.lastCloudTick = 10;
  render(0);
  tile.lastCloudTick = 18;
  render(.008);
  tile.lastCloudTick = 25; // The following tick ran before the queued job.
  jobs.shift()();
  assert.deepEqual(timestamps, [18], 'timestamp follows the latest submitted sample, not the queue drain');
  const firstCopies = copies;
  for (let frame = 1; frame <= 120; frame++) render(frame / 30);
  assert.equal(jobs.length, 0, 'a busy worker leaves the shared queue free for the header and menu');
  assert.equal(gradients, 2, 'the static overcast gradients need only one paint');
  assert.equal(copies, firstCopies, 'no identical composites while awaiting the worker');

  renderer.cancelCloudJob(canvas);
  render(4.1);
  jobs.shift()();
  pending.shift()();
  assert.equal(ready, 0, 'a cancelled preview cannot replace a visible tile');
  pending.shift()();
  assert.equal(ready, 1);
  render(4.11);
  const afterPreview = copies;
  assert.ok(afterPreview > firstCopies);
  render(4.12);
  assert.equal(copies, afterPreview);
  renderer.advanceClouds(canvas, 4140);
  render(4.14);
  assert.ok(copies > afterPreview, 'a new interpolated frame is immediately visible');

  canvas.width++;
  render(4.2);
  jobs.shift()();
  accepts = false;
  render(9.3);
  jobs.shift()();
  assert.equal(fallback, 1, 'a failed worker cannot leave the preview waiting forever');
  assert.equal(ready, 2);
  pending.shift()();
  assert.equal(ready, 2, 'an obsolete completion cannot overwrite the fallback');
  renderer.dispose();
});

test('identical rain clouds retain their brightness through both halves of a tile crossfade', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 160, height: 80 }, deviceScaleFactor: 3 });
    await page.route('http://weather.test/**', async route => {
      const file = new URL(route.request().url()).pathname;
      if (file === '/') return route.fulfill({ contentType: 'text/html',
        body: '<body style="margin:0;background:#203044"><canvas style="position:absolute" width="160" height="80"></canvas></body>' });
      if (!/^\/weather-[a-z-]+\.js$/.test(file)) return route.abort();
      await route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL('../assets/js' + file, import.meta.url)) });
    });
    await page.goto('http://weather.test/');
    await page.evaluate(async () => {
      const { getProceduralCloudPainter } = await import('/weather-procedural-clouds.js');
      const { createForecastTileRenderer } = await import('/weather-forecast-tile-renderer.js');
      const canvas = document.querySelector('canvas');
      const cloud = canvas.cloneNode(false);
      const brush = cloud.getContext('2d');
      brush.fillStyle = 'rgba(125,155,185,.75)';
      brush.fillRect(0, 0, cloud.width, cloud.height);
      // Keep the real sky, geometry and compositor. Only the cloud texture is constant.
      Object.assign(getProceduralCloudPainter(document), {
        schedule(owner, paint) { paint(); },
        prepare() { return false; },
        paint(ctx, width, height, options) {
          return options.compositor.present({ margin: [0, 0] }, cloud, 0, width, height);
        },
      });
      const renderer = await createForecastTileRenderer(document);
      const tile = { canvas, cssWidth: 160, cssHeight: 80, kind: 'rain', period: 'day', cover: 90, seed: 70 };
      renderer.render(tile, 0);
      renderer.render(tile, 1);
      // Freeze before returning to Playwright. On a busy runner the short fade
      // can finish and clean up its animations before the next evaluate call.
      for (const plane of document.querySelectorAll('[data-forecast-cloud-planes] [data-weather-cloud-buffer]')) {
        const [fade] = plane.getAnimations();
        fade.pause();
        fade.currentTime = 0;
      }
    });
    const colours = [];
    for (const fraction of [0, .25, .5, .75, 1]) {
      const weights = await page.evaluate(position => {
        const planes = document.querySelectorAll('[data-forecast-cloud-planes] [data-weather-cloud-buffer]');
        return Array.from(planes, plane => {
          const [fade] = plane.getAnimations();
          fade.currentTime = position * fade.effect.getTiming().duration;
          return Number(getComputedStyle(plane).opacity);
        });
      }, fraction);
      assert.deepEqual(weights, [1 - fraction, fraction]);
      const pixel = await sharp(await page.screenshot()).extract({ left: 240, top: 120, width: 1, height: 1 }).raw().toBuffer();
      colours.push([...pixel.subarray(0, 3)]);
    }
    assert.ok(colours[0][0] > 65, 'cloud must be present above the sky');
    assert.ok(colours.every(rgb => rgb.every((value, i) => Math.abs(value - colours[0][i]) <= 2)),
      'the second cloud plane must not add the sky twice: ' + JSON.stringify(colours));
  } finally {
    await browser.close();
  }
});

test('native forecast text and weather art update on a second city render with identical date keys', { timeout: 60000 }, async () => {
  const lists = {};
  for (const name of ['header-preview.mjs', 'header-dropdown.mjs', 'widget.mjs']) {
    const source = await readFile(new URL(`../3d-weather-codrops-main/src/${name}`, import.meta.url), 'utf8');
    const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', range: true });
    const call = find(ast, node => node.type === 'CallExpression' && node.arguments[1]?.type === 'ObjectExpression' && node.arguments[1].properties.some(property => property.key?.name === 'className' && property.value.type === 'TemplateLiteral' && property.value.quasis[0]?.value.cooked === 'weather-header-dropdown__forecast-list'));
    assert.ok(call, name); lists[name] = source.slice(...call.range);
  }
  const shell = await readFile(new URL('../assets/js/site-shell.js', import.meta.url), 'utf8');
  const normalize = shell.match(/  function normalizeHeaderWeatherCelsiusUnits\([^]*?\n  \}/)?.[0];
  assert.ok(normalize);
  const resources = new Map(await Promise.all(['react-vendor-DdSZTPSL.mjs', 'rolldown-runtime-CwX0HnDi.mjs'].map(async name => [`/${name}`, await readFile(new URL(`../3d-weather-codrops-main/dist-widget/${name}`, import.meta.url))])));
  const lifecycle = await readFile(new URL('../3d-weather-codrops-main/src/weather-lifecycle.mjs', import.meta.url), 'utf8');
  resources.set('/weather-lifecycle.mjs', lifecycle + '\nexport { createHourlyPrecipitation, animateHourlyRain, parseHourlyMotionSvg, mountVisibleHourlyMotion };');
  resources.set('/weather-forecast-tile-scenes.js', await readFile(new URL('../assets/js/weather-forecast-tile-scenes.js', import.meta.url)));
  const precipitationMotion = await readFile(new URL('../assets/js/weather-precipitation-motion.js', import.meta.url));
  resources.set('/assets/js/weather-precipitation-motion.js', precipitationMotion);
  resources.set('/weather-precipitation-motion.js', precipitationMotion);
  const waterOptics = await readFile(new URL('../assets/js/weather-water-optics.js', import.meta.url));
  resources.set('/assets/js/weather-water-optics.js', waterOptics);
  const atlasPath = '/assets/images/weather/rain-optics-v1.png';
  resources.set(atlasPath, await readFile(new URL('..' + atlasPath, import.meta.url)));
  resources.set('/weather-water-optics.js', waterOptics);
  for (let index = 0; index < 5; index += 1) {
    const relative = `images/weather/wet-flake-natural-${index}.svg`;
    resources.set(`/${relative}`, await readFile(new URL(`../assets/${relative}`, import.meta.url)));
  }
  const server = createServer((request, response) => {
    if (request.url === '/') { response.setHeader('Content-Type', 'text/html'); response.end('<!doctype html><main></main>'); return; }
    const source = resources.get(request.url) ?? resources.get(request.url.split('?')[0]);
    response.statusCode = source ? 200 : 404;
    const extension = request.url.split('?')[0].split('.').pop();
    response.setHeader('Content-Type', { png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml' }[extension] || 'text/javascript');
    response.end(source || '');
  });
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ deviceScaleFactor: 3 }); const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const atlasCheck = await page.evaluate(async () => {
      const { paintWaterSprite, waterHighlights } = await import('/assets/js/weather-water-optics.js?atlas');
      const drop = document.body.appendChild(document.createElement('canvas'));
      const contexts = [];
      const { prototype } = globalThis.HTMLCanvasElement;
      const getContext = prototype.getContext;
      prototype.getContext = function(type, ...rest) {
        contexts.push(type);
        return getContext.call(this, type, ...rest);
      };
      try {
        paintWaterSprite(drop, .5, .5, 6);
        for (let i = 0; i < 100 && drop.dataset.waterOptics !== 'webgl'; i++) {
          await new Promise(resolve => setTimeout(resolve, 30));
        }
        const atlas = waterHighlights(document);
        const pixels = drop.getContext('2d').getImageData(0, 0, drop.width, drop.height).data;
        return [atlas instanceof globalThis.ImageBitmap, atlas.width, atlas.height, atlas === waterHighlights(document),
          drop.dataset.waterOptics, pixels.some(x => x > 0), contexts.every(type => type === '2d')];
      } finally {
        prototype.getContext = getContext;
        drop.remove();
      }
    });
    assert.deepEqual(atlasCheck, [true, 480, 320, true, 'webgl', true, true]);
    // Exercise the real shadow tree at DPR 3. Transforming an SVG group forced
    // both paths through layout on each frame even with a native animation.
    const liquidIcons = ['drizzle', 'rain', 'downpour', 'freezing', 'mixed', 'storm', 'storm-hail'];
    const templates = await Promise.all(liquidIcons.map(async icon => [
      icon, await readFile(new URL(`../assets/images/weather/hourly/motion/${icon}.svg`, import.meta.url), 'utf8'),
    ]));
    for (const [icon, source] of templates) resources.set('/assets/images/weather/hourly/motion/' + icon + '.svg', source);
    resources.set('/assets/images/weather/hourly/motion/moon.svg',
      await readFile(new URL('../assets/images/weather/hourly/motion/moon.svg', import.meta.url), 'utf8'));
    const rainMotion = await page.evaluate(async templates => {
      const { createHourlyPrecipitation, animateHourlyRain, parseHourlyMotionSvg } = await import('/weather-lifecycle.mjs');
      const host = document.createElement('span');
      Object.assign(host.dataset, { hourIcon: 'rain', hourWindKph: '18', hourWindDegree: '270' });
      host.style.cssText = 'display:block;position:relative;width:32px;height:32px';
      document.body.appendChild(host);
      const root = host.attachShadow({ mode: 'open' });
      const rain = createHourlyPrecipitation(host, false);
      root.appendChild(rain.rainLayer);
      animateHourlyRain(rain);
      const sprites = [...root.querySelectorAll('canvas[data-hour-rain-drop]')];
      const flights = sprites.map(sprite => {
        const [motion] = sprite.getAnimations();
        const keys = motion.effect.getKeyframes();
        const pose = i => new window.DOMMatrix(keys[i].transform);
        const first = pose(0), last = pose(7);
        const { width, height } = sprite;
        const pixels = sprite.getContext('2d').getImageData(0, 0, width, height).data;
        const alpha = (x, y) => pixels[4 * (y * width + x) + 3];
        return first.f >= 17.5 && first.f <= 20 && last.f > 30 && last.f <= 32 &&
          first.e < last.e && motion.playState === 'running' && !root.querySelector('svg') &&
          ['webgl', 'canvas'].includes(sprite.dataset.waterOptics) && width === 16 && height > width &&
          alpha(8, height - 8) > 60 && alpha(8, height - 18) > 0 && !alpha(0, 0);
      });
      const backup = createHourlyPrecipitation(host, true);
      const still = [...backup.rainLayer.querySelectorAll('canvas[data-hour-rain-drop]')]
        .filter(drop => drop.height === 16 && drop.style.transform && !drop.getAnimations().length).length;
      rain.drops.forEach(drop => drop.animation?.cancel());
      const variants = templates.map(([hourIcon, markup]) => {
        host.dataset.hourIcon = hourIcon;
        const sky = parseHourlyMotionSvg(markup, window);
        const { rainLayer } = createHourlyPrecipitation(host, false);
        return !sky.querySelector('.p.rain') && sky.querySelector('.near, .far') &&
          !rainLayer.querySelector('svg') && rainLayer.querySelectorAll('canvas[data-water-optics]').length > 0;
      });
      // Simulate WebGL refusal in a separate module instance without affecting other tests.
      const { waterHighlights } = await import('/weather-water-optics.js?software');
      const sheet = waterHighlights({ defaultView: {}, createElement: tag => document.createElement(tag) });
      const fallbackAlpha = sheet.getContext('2d').getImageData(sheet.width / 30, sheet.height / 20, 1, 1).data[3];
      host.remove();
      return { flights, still, variants, fallbackAlpha };
    }, templates);
    assert.ok(rainMotion.variants.every(Boolean), 'no static SVG rain remains in any liquid condition');
    assert.ok(rainMotion.fallbackAlpha > 20, 'software fallback paints a visible bead without a GL context');
    assert.equal(rainMotion.flights.length, 7);
    assert.ok(rainMotion.flights.every(Boolean), 'hourly water keeps its highlights, exposure, speed and westerly direction');
    assert.equal(rainMotion.still, 4, 'reduced motion retains untrailed water beads');
    // Do not supply a snow template. A late sky fetch and a stalled
    // intersection callback must not delay any visible hour's precipitation.

    // Inspect the actual water pixels, not just a running Animation object.
    const waterSwitch = await page.evaluate(async () => {
      const { mountVisibleHourlyMotion } = await import('/weather-lifecycle.mjs');
      const viewport = document.createElement('div');
      viewport.style.cssText = 'width:140px;height:40px;position:relative';
      viewport.innerHTML = '<span><span data-hour-icon="rain" data-hour-wind-kph="18" data-hour-wind-degree="270" style="position:absolute;left:40px;top:2px;width:32px;height:32px"></span></span>';
      document.body.appendChild(viewport);
      const host = viewport.querySelector('[data-hour-icon]');
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const dispose = mountVisibleHourlyMotion(viewport, false);
      const sample = async () => {
        let field;
        for (let i = 0; i < 80 && !field; i++) {
          await wait(35);
          field = host.shadowRoot?.querySelector('canvas[data-water-field]');
        }
        if (!field) throw new Error('Missing hourly worker surface');
        const canvas = document.createElement('canvas');
        canvas.width = field.width; canvas.height = field.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const samples = new Set();
        for (let n = 0; n < 6; n++) {
          await wait(54);
          ctx.clearRect(0, 0, field.width, field.height);
          ctx.drawImage(field, 0, 0);
          const data = ctx.getImageData(0, field.height / 2, field.width, field.height / 2).data;
          if (data.some(x => x)) samples.add(data.reduce((h, x) => (Math.imul(h, 31) + x) | 0, 0));
        }
        return [field.width, samples.size];
      };
      try {
        const first = await sample();
        host.dataset.hourIcon = 'overcast';
        await wait(60);
        const cleared = !host.shadowRoot.querySelector('[data-water-field]');
        host.dataset.hourIcon = 'rain';
        return [first, cleared, await sample()];
      } finally { dispose(); viewport.remove(); }
    });
    assert.ok(waterSwitch[1]);
    for (const [width, changed] of [waterSwitch[0], waterSwitch[2]]) {
      assert.equal(width, 96);
      assert.ok(changed >= 3, 'rain must change pixels before and after a forecast change');
    }
    // The miniatures share their own display clock, including snow at the horizon.
    for (const name of ['weather-forecast-tile-renderer.js', 'weather-snowfield.js']) {
      resources.set('/assets/js/' + name, await readFile(new URL('../assets/js/' + name, import.meta.url)));
    }
    const iceMotion = await page.evaluate(async () => {
      const { mountIceField } = await import('/assets/js/weather-water-optics.js');
      const { normalizePrecipitationWind } = await import('/assets/js/weather-precipitation-motion.js');
      const holder = document.createElement('span');
      document.body.appendChild(holder);
      const canvas = document.createElement('canvas');
      holder.appendChild(canvas);
      canvas.width = 480; canvas.height = 240;
      const wind = normalizePrecipitationWind({ speedKph: 35, directionDegrees: 270 });
      const results = [];
      for (const kind of ['snow', 'blizzard']) {
        const particles = Array.from({ length: 28 }, (_, i) => ({
          kind, mass: .55, depth: .65, variant: i % 4, phase: i, spin: .2,
          x: i / 28, y: (i * 13 % 28) / 28, depthTravel: 0, variation: .5,
        }));
        let ready = false, failed = false;
        const field = mountIceField(canvas, { kind, particles, time: 0, wind, seed: 127,
          cssHeight: 80, night: false, visibility: 2, rate: 3 }, () => { ready = true; }, () => { failed = true; });
        field.play(true);
        try {
          const hashes = new Set();
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          for (let i = 0; i < 80 && !failed && hashes.size < 3; i++) {
            await new Promise(resolve => setTimeout(resolve, 55));
            if (!ready) continue;
            const source = holder.querySelector('canvas[data-ice-field]');
            ctx.clearRect(0, 0, 480, 240);
            ctx.drawImage(source, 0, 0);
            const bytes = ctx.getImageData(0, 0, 480, 240).data;
            if (bytes.some(x => x)) hashes.add(bytes.reduce((a, x) => (Math.imul(a, 31) + x) | 0, 0));
          }
          results.push([ready, failed, hashes.size]);
        } finally { field.dispose(); }
      }
      holder.remove();
      return results;
    });
    assert.deepEqual(iceMotion, [[true, false, 3], [true, false, 3]]);
    // Losing the shared texture does not stop the canvas clock. Verify visible
    // pixels on the existing local surface after the discarded sheet is cleared.
    const textureRecovery = await page.evaluate(async () => {
      const { mountWaterField, waterHighlights } = await import('/weather-water-optics.js?restore');
      const original = window.OffscreenCanvas;
      const holder = document.createElement('span');
      document.body.appendChild(holder);
      let field;
      try {
        window.OffscreenCanvas = undefined;
        const atlas = waterHighlights(document);
        const track = { points: [[0, 0, 12, 1], [1, 0, 24, 1]], duration: 10, phase: .4,
          origin: .5, seed: 1, left: 10, span: 12, opacity: 1, width: 3, height: 3, trail: 3, col: 3, row: 3 };
        field = mountWaterField(holder, 32, 32, [track], () => {}, () => {});
        field.play(true);
        await new Promise(resolve => requestAnimationFrame(resolve));
        const surface = holder.querySelector('canvas[data-water-engine="local"]');
        const pixels = () => surface.getContext('2d').getImageData(0, 0, 96, 96).data.some(value => value > 0);
        const visible = pixels();
        atlas.getContext('2d').clearRect(0, 0, atlas.width, atlas.height);
        atlas.dispatchEvent(new Event('contextlost'));
        await new Promise(resolve => requestAnimationFrame(resolve));
        return [visible, pixels(), waterHighlights(document) !== atlas];
      } finally {
        field?.dispose();
        holder.remove();
        window.OffscreenCanvas = original;
      }
    });
    assert.deepEqual(textureRecovery, [true, true, true]);
    // Partial OffscreenCanvas implementations can transfer the field yet
    // lack a worker animation clock. Keep all tracks on one local canvas.
    const failedWaterWorker = await page.evaluate(async () => {
      const { mountWaterField } = await import('/weather-water-optics.js?failed-worker');
      const original = window.Worker;
      const holder = document.createElement('span');
      document.body.appendChild(holder);
      let worker, field, ready = 0, failed = 0;
      const track = { points: [[0, 0, 6, 1, 0, 1], [1, 0, 54, 1, 0, 1]], duration: 2, phase: .3,
        origin: .5, seed: 1, left: 10, span: 12, opacity: 1, width: 3, height: 3, trail: 3, col: 3, row: 3 };
      const mount = () => mountWaterField(holder, 150, 80, [track], () => ready++, () => failed++);
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const result = [];
      try {
        window.Worker = class {
          constructor() { worker = this; }
          postMessage(data) { this.id = data.id; }
          terminate() {}
        };
        for (const beforeFirstFrame of [true, false]) {
          field = mount();
          field.play(true);
          if (!beforeFirstFrame) worker.onmessage({ data: { id: worker.id } });
          field.play(false);
          worker.onmessage({ data: { failed: true } });
          await frame();
          const hidden = holder.children.length;
          field.play(true);
          await frame();
          const surface = holder.querySelector('canvas[data-water-field]');
          const pixels = surface.getContext('2d').getImageData(0, 0, surface.width, surface.height).data;
          result.push([hidden, holder.children.length, surface.dataset.waterEngine, pixels.some(x => x)]);
          field.dispose();
          field = null;
        }
        window.Worker = class { constructor() { throw new Error('module workers unavailable'); } };
        field = mount();
        field.play(true);
        await frame();
        result.push(holder.querySelector('canvas')?.dataset.waterEngine);
        field.dispose();
        return [result, ready, failed, holder.children.length];
      } finally {
        field?.dispose();
        holder.remove();
        window.Worker = original;
      }
    });
    assert.deepEqual(failedWaterWorker, [[[0, 1, 'local', true], [0, 1, 'local', true], 'local'], 3, 0, 0]);

    // A cold worker must not leave the rain tile blank during the curtain entrance.
    const startup = await page.evaluate(async () => {
      const { mountWaterField } = await import('/weather-water-optics.js?startup');
      const original = window.Worker;
      const holder = document.createElement('span');
      document.body.appendChild(holder);
      let worker, field, check, stopped = false;
      const interval = window.setInterval;
      const now = performance.now.bind(performance);
      const track = { points: [[0, 0, 8, 1], [1, 0, 65, 1]], duration: 1, phase: .2,
        origin: .5, seed: 1, left: 10, span: 12, opacity: 1, width: 3, height: 3, trail: 3, col: 3, row: 3 };
      const mount = () => mountWaterField(holder, 150, 80, [track], () => {}, () => {}, { immediate: true });
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const engines = () => Array.from(holder.children, node => node.dataset.waterEngine);
      try {
        window.setInterval = (fn, delay) => {
          if (delay === 1250) check = fn;
          return interval(fn, delay);
        };
        window.Worker = class {
          constructor() { worker = this; }
          postMessage(data) { this.id = data.id; }
          terminate() { stopped = true; }
        };
        field = mount();
        field.play(true);
        await frame();
        const before = engines();
        // A slow module load can outlast the normal 3.2 s heartbeat.
        Object.defineProperty(performance, 'now', { value: () => now() + 7000, configurable: true });
        check();
        const endedEarly = stopped;
        worker.onmessage({ data: { id: worker.id, frames: 1 } });
        await frame();
        const after = engines();
        field.dispose();
        return [before, endedEarly, after, engines()];
      } finally {
        delete performance.now;
        window.setInterval = interval;
        window.Worker = original;
        field?.dispose();
        holder.remove();
      }
    });
    assert.deepEqual(startup, [['local'], false, ['worker'], []]);
    // Exercise the non-worker implementation and a cancelled WAAPI timeline too.
    await page.evaluate(() => { window.Worker = undefined; });
    const recovery = await page.evaluate(async () => {
      const { mountVisibleHourlyMotion } = await import('/weather-lifecycle.mjs');
      const viewport = document.createElement('div');
      viewport.style.cssText = 'width:140px;height:40px;position:relative';
      viewport.innerHTML = '<span><span data-hour-icon="rain" style="position:absolute;left:35px;top:0;width:32px;height:32px"></span></span>';
      document.body.appendChild(viewport);
      const result = [];
      for (const gentle of [false, true]) {
        const dispose = mountVisibleHourlyMotion(viewport, gentle);
        try {
          const node = viewport.querySelector('[data-hour-icon]').shadowRoot.querySelector('[data-hour-rain-drop]');
          if (!gentle) node.getAnimations()[0].cancel();
          await new Promise(resolve => setTimeout(resolve, gentle ? 100 : 1020));
          const before = node.style.transform;
          await new Promise(resolve => setTimeout(resolve, 120));
          result.push(before !== node.style.transform);
        } finally { dispose(); }
      }
      viewport.remove();
      return result;
    });
    assert.deepEqual(recovery, [true, true]);
    const hourSwitch = await page.evaluate(async () => {
      const { mountVisibleHourlyMotion, weatherHourIcon } = await import('/weather-lifecycle.mjs');
      const viewport = document.createElement('div');
      viewport.style.cssText = 'width:140px;height:40px;position:relative';
      viewport.innerHTML = '<span><span data-hour-icon="snow" data-hour-wind-kph="18" data-hour-wind-degree="270" style="position:absolute;left:40px;top:2px;width:32px;height:32px"></span></span>';
      document.body.appendChild(viewport);
      const host = viewport.querySelector('[data-hour-icon]');
      const original = window.IntersectionObserver;
      window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      const dispose = mountVisibleHourlyMotion(viewport, false);
      try {
        const snapshot = () => {
          const particles = [...host.shadowRoot.querySelectorAll('canvas[data-hour-solid-particle], canvas[data-hour-rain-drop]')];
          const live = particles.filter(node => {
            const motion = node.getAnimations()[0];
            return motion?.playState === 'running' &&
              new Set(motion.effect.getKeyframes().map(key => key.transform)).size > 2;
          });
          return [particles.length, live.length];
        };
        const first = host.shadowRoot.querySelector('canvas').getAnimations()[0];
        const states = [snapshot()];
        host.dataset.hourSnowProfile = 'heavy-snow';
        await Promise.resolve();
        states.push(snapshot());
        for (const icon of ['wet-snow', 'blizzard', 'hail', 'mixed', 'rain', 'storm']) {
          host.dataset.hourIcon = icon;
          await Promise.resolve();
          states.push(snapshot());
        }
        const waitForArt = async selector => {
          for (let i = 0; i < 80; i++) {
            if (host.shadowRoot.querySelector(selector)?.getAnimations().length) return true;
            await new Promise(resolve => setTimeout(resolve, 25));
          }
          return false;
        };
        const bolt = await waitForArt('.bolt');
        host.dataset.hourIcon = 'moon';
        const meteor = await waitForArt('span');
        return { states, released: first.playState === 'idle', bolt, meteor,
          rain: weatherHourIcon({ condition: { code: 1009 }, precipitationForm: 'rain' }),
          leftover: host.shadowRoot.querySelectorAll('[data-hour-solid-particle], [data-hour-rain-drop]').length };
      } finally {
        dispose();
        window.IntersectionObserver = original;
        viewport.remove();
      }
    });
    assert.ok(hourSwitch.states.every(([count, moving]) => count > 0 && moving === count),
      'snow, slush, blizzard, hail and rain run independently of the sky fetch');
    assert.ok(hourSwitch.states[1][0] > hourSwitch.states[0][0]);
    assert.ok(hourSwitch.states[3][0] > hourSwitch.states[1][0]);
    assert.ok(hourSwitch.released && hourSwitch.bolt && hourSwitch.meteor);
    assert.equal(hourSwitch.leftover, 0);
    assert.equal(hourSwitch.rain, 'rain');
    const results = await page.evaluate(async ({ lists, normalize }) => {
      const runtime = await import('/react-vendor-DdSZTPSL.mjs'), jsxRuntime = runtime.n(), ReactDOM = runtime.t();
      const { forecastTileSceneProps, renderWeatherForecastTile, forecastSlotForPeriod } = await import('/weather-lifecycle.mjs');
      const normalizeUnits = new Function('HEADER_WEATHER_CELSIUS_SUFFIX', 'lockHeaderWeatherMainTemperatureTypography', `${normalize};return normalizeHeaderWeatherCelsiusUnits;`)('°C', () => false);
      const dates = ['2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10'];
      const days = (pairs, city) => pairs.map(([max, min, code], index) => ({
        date: dates[index], available: true,
        day: { maxtemp_c: max, mintemp_c: min, condition: { code, text: `${city} condition${index}` },
          avgcloud: 20 + index * 10, maxwind_kph: (city === 'Tokyo' ? 16 : 8) + index,
          wind_degree: 120 + index * 10, totalprecip_mm: code === 1183 ? 5 : 0 },
      }));
      const first = days([[16, 14, 1000], [17, 11, 1003], [17, 12, 1006], [20, 12, 1273]], 'Sydney');
      const second = days([[11.8, 10, 1009], [15.8, 9.1, 1183], [10.5, 7.9, 1135], [14.1, 8.1, 1210]], 'Tokyo');
      const results = [];
      for (const [name, source] of Object.entries(lists)) {
        const build = new Function('ae', 'd', 'B', 'V', 'U', 'u', 'formatForecastDate', 'translateCondition', 'jsxRuntime',
          'forecastSlotForPeriod', 'renderWeatherForecastTile', 'forecastPeriods', 'setForecastPeriods', 'forecastTilesRef', 'panelSceneReady', 'hourlySlot', `return (${source});`);
        const element = (days, selected) => build(days, { current: { temp_c: days[0].day.maxtemp_c } }, selected,
          () => {}, { now: 'Now' }, 'en', date => date, condition => condition.text, jsxRuntime,
          forecastSlotForPeriod, renderWeatherForecastTile, {}, () => {}, null, true, null);
        const mount = document.createElement('div'); document.querySelector('main').append(mount);
        const root = ReactDOM.createRoot(mount);
        root.render(element(first, null)); await new Promise(resolve => setTimeout(resolve, 50));
        const cards = () => [...mount.querySelectorAll('[data-forecast-date]')];
        const temperatureNodes = card => [...card.parentElement.querySelectorAll('[data-forecast-period-choice] strong')];
        const temperatureText = card => temperatureNodes(card).map(node => node.textContent).join(' / ');
        const original = cards().map(card => ({ card, text: temperatureNodes(card).flatMap(node => [...node.childNodes]),
          date: card.querySelector('span'), condition: card.querySelector('em'), art: card.querySelector('canvas') }));
        const initialArt = cards().map(card => card.dataset.forecastWeather);
        const controls = cards().map(card => card.parentElement.querySelectorAll('button').length);
        normalizeUnits({ shadowRoot: mount });
        root.render(element(second, 1)); await new Promise(resolve => setTimeout(resolve, 50));
        const output = { name, controls, temperatures: cards().map(temperatureText), dates: cards().map(card => card.querySelector('span').textContent), conditions: cards().map(card => card.querySelector('em').textContent),
          sameCards: cards().every((card, index) => card === original[index].card), connectedText: original.every(item => item.text.every(node => node.isConnected)), connectedSiblings: original.every(item => item.date.isConnected && item.condition.isConnected) };
        normalizeUnits({ shadowRoot: mount });
        output.initialArt = initialArt;
        output.updatedArt = cards().map(card => card.dataset.forecastWeather);
        output.precipitationForms = days([[16, 14, 1153], [17, 11, 1204], [17, 12, 1237], [20, 12, 1279]], 'Test')
          .map(slot => forecastTileSceneProps(slot)['data-forecast-precipitation-form']);
        output.decorative = cards().every(card => card.querySelector('canvas.weather-header-dropdown__forecast-art')?.getAttribute('aria-hidden') === 'true');
        output.sameCanvases = cards().every((card, index) => card.querySelector('canvas') === original[index].art);
        output.dailyInputs = cards().map(({ dataset }) => [dataset.forecastWind, dataset.forecastDirection,
          dataset.forecastCloud, dataset.forecastPrecipitation].map(Number));
        output.pressed = cards().map(card => card.getAttribute('aria-pressed'));
        output.temperaturesAfterSecondStyle = cards().map(temperatureText);
        results.push(output); root.unmount();
      }
      return results;
    }, { lists, normalize });
    assert.deepEqual(errors, []);
    for (const result of results) {
      assert.deepEqual(result.temperatures, ['12°C / 10°C', '16°C / 9°C', '11°C / 8°C', '14°C / 8°C'], result.name);
      assert.deepEqual(result.temperaturesAfterSecondStyle, result.temperatures, result.name);
      assert.deepEqual(result.dates, ['2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10']);
      assert.deepEqual(result.conditions, ['Tokyo condition0', 'Tokyo condition1', 'Tokyo condition2', 'Tokyo condition3']);
      assert.deepEqual(result.controls, [3, 3, 3, 3], 'each card has only the date and the day/night choices');
      assert.deepEqual(result.initialArt, ['clear', 'partly-cloudy', 'cloudy', 'storm']);
      assert.deepEqual(result.updatedArt, ['overcast', 'rain', 'fog', 'snow']);
      assert.deepEqual(result.precipitationForms, ['drizzle', 'sleet', 'hail', 'snow']);
      assert.deepEqual(result.pressed, ['false', 'true', 'false', 'false']);
      assert.ok(result.decorative && result.sameCanvases);
      assert.deepEqual(result.dailyInputs, [[16, 120, 20, 0], [17, 130, 30, 5], [18, 140, 40, 0], [19, 150, 50, 0]]);
      assert.ok(result.sameCards && result.connectedText && result.connectedSiblings, result.name);
    }

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(async () => {
      const { FORECAST_TILE_STYLES } = await import('/weather-lifecycle.mjs');
      const { mountForecastTileScenes } = await import('/weather-forecast-tile-scenes.js');
      document.head.append(Object.assign(document.createElement('style'), { textContent: FORECAST_TILE_STYLES }));
      const list = document.querySelector('main');
      list.innerHTML = '<button class="weather-header-dropdown__forecast-pill" data-forecast-date="2026-11-07" data-forecast-weather="rain">' +
        '<canvas class="weather-header-dropdown__forecast-art"></canvas><span>Rain</span></button>';
      list.firstElementChild.style.width = '160px';
      list.firstElementChild.style.background = '#28475b';
      // Exercise WebKit-style delayed intersection delivery with no Canvas renderer.
      window.IntersectionObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
      mountForecastTileScenes(list);
    });
    const dropSelector = '.weather-forecast-rain[data-forecast-rain-active] .weather-forecast-rain__drop';
    const firstDrop = page.locator(dropSelector).first();
    await firstDrop.waitFor();
    const firstTime = await firstDrop.evaluate(drop => drop.getAnimations()[0].currentTime);
    await page.waitForFunction(({ dropSelector, firstTime }) =>
      document.querySelector(dropSelector)?.getAnimations()[0]?.currentTime > firstTime + 100,
    { dropSelector, firstTime });
    assert.equal(await firstDrop.evaluate(drop => getComputedStyle(drop).animationPlayState), 'running');
    const beads = await page.locator(dropSelector).evaluateAll(drops => drops.map(drop => {
      const shape = drop.firstElementChild;
      const texture = shape.querySelector('canvas');
      const wake = shape.hasAttribute('data-rain-wake');
      return {
        width: parseFloat(drop.style.getPropertyValue('--drop-width')),
        height: parseFloat(drop.style.getPropertyValue('--drop-height')),
        duration: parseFloat(drop.style.getPropertyValue('--drop-duration')),
        path: drop.style.getPropertyValue('--drop-path-end'),
        body: texture.dataset.waterOptics, samples: texture.height,
        wake: wake && parseFloat(drop.style.getPropertyValue('--drop-wake-size')),
      };
    }));
    assert.ok(beads.length > 10);
    assert.ok(beads.every(({ width, height, body, path }) => width >= .89 && width <= 2.08 &&
      height / width > .79 && height <= width &&
      ['webgl', 'canvas'].includes(body) && path.includes('translate3d')),
    'each drop has a water texture and its own projected path');
    const wakes = beads.filter(bead => bead.wake);
    assert.ok(wakes.length > beads.length / 2 && wakes.every(({ wake }) => wake > 1.7 && wake <= 11));
    assert.ok(beads.every(bead => bead.samples === 16), 'reduced motion removes the exposure but keeps the water body');
    const nearest = beads.reduce((front, bead) => bead.width > front.width ? bead : front);
    const farthest = beads.reduce((back, bead) => bead.width < back.width ? bead : back);
    assert.ok(nearest.height > farthest.height && nearest.duration < farthest.duration, 'nearer rain falls faster');
    assert.equal(await page.locator('canvas[data-forecast-scene="ready"]').count(), 0);
    const rainCard = page.locator('button[data-forecast-date]');
    const rainLayer = page.locator('.weather-forecast-rain');
    const ongoingRain = await rainLayer.elementHandle();
    const restart = await firstDrop.evaluate(drop => new Promise(resolve => {
      const starts = [drop.style.getPropertyValue('--drop-x')];
      const remember = () => {
        starts.push(drop.style.getPropertyValue('--drop-x'));
        if (starts.length === 4) {
          drop.removeEventListener('animationiteration', remember);
          resolve(starts);
        }
      };
      drop.addEventListener('animationiteration', remember);
      setTimeout(() => resolve(starts), 8000);
    }));
    assert.equal(new Set(restart).size, 4, 'each consecutive flight starts at a different x coordinate');
    const beforeNight = await firstDrop.evaluate(drop => drop.getAnimations()[0].currentTime);
    await rainCard.evaluate(card => { card.dataset.forecastPeriod = 'night'; });
    await page.waitForFunction(({ dropSelector, beforeNight }) =>
      document.querySelector(dropSelector)?.getAnimations()[0]?.currentTime > beforeNight + 100,
    { dropSelector, beforeNight });
    assert.equal(await rainLayer.evaluate((layer, previous) => layer === previous, ongoingRain), true,
      'switching to night keeps the running precipitation layer');
    await ongoingRain.dispose();
    const before = await rainCard.screenshot();
    await rainLayer.evaluate(layer => { layer.style.visibility = 'hidden'; });
    const after = await rainCard.screenshot();
    const [painted, hidden] = await Promise.all([before, after].map(frame => sharp(frame).removeAlpha().raw().toBuffer()));
    let visibleRainPixels = 0;
    for (let index = 0; index < painted.length; index += 3) {
      if (Math.abs(painted[index + 2] - hidden[index + 2]) > 15) visibleRainPixels += 1;
    }
    assert.ok(visibleRainPixels > 12, 'rain must contribute to the visible card pixels');

    // Inspect the stratified first frame before the randomized second flight.
    const freezeFirstFlight = await page.addStyleTag({ content:
      '.weather-forecast-rain__drop { animation-play-state: paused !important; }' });
    async function rainField(tier, direction) {
      await rainCard.evaluate((card, { tier, direction }) => {
        card.dataset.forecastRainTier = tier;
        card.dataset.forecastWind = '36';
        card.dataset.forecastDirection = direction;
      }, { tier, direction });
      const field = page.locator(`.weather-forecast-rain[data-rain-tier="${tier}"]`);
      await field.waitFor();
      assert.equal(await field.evaluate(layer => getComputedStyle(layer).insetInlineStart), '0px');
      return field.locator('.weather-forecast-rain__drop').evaluateAll(drops => drops.map(drop => {
        const property = name => drop.style.getPropertyValue(`--drop-${name}`);
        const [, endX, endY] = property('path-end').match(/translate3d\(([-\d.]+)px,([-\d.]+)%/);
        const [, position, sign, offset] = property('x').match(/calc\(([\d.]+)% ([+-]) ([\d.]+)px/);
        const lane = Math.floor(Number(position) * .12);
        const startX = Number(position) / 100 * drop.parentElement.clientWidth + (sign === '-' ? -1 : 1) * Number(offset);
        const origin = parseFloat(property('origin'));
        const bodyHeight = parseFloat(property('height'));
        const endTop = Number(endY) + origin - 100 * bodyHeight / drop.parentElement.clientHeight;
        return { lane, startX, origin, endX: Number(endX), endTop,
          duration: parseFloat(property('duration')), wake: drop.firstElementChild.hasAttribute('data-rain-wake') };
      }));
    }

    const drizzle = await rainField('0', '90');
    const steadyRain = await rainField('1', '270');
    const showers = await rainField('2', '90');
    const downpour = await rainField('3', '270');
    assert.deepEqual([drizzle, steadyRain, showers, downpour].map(field => field.length), [18, 27, 44, 58]);
    for (const [field, direction] of [[drizzle, -1], [steadyRain, 1], [showers, -1], [downpour, 1]]) {
      assert.equal(new Set(field.slice(0, 12).map(drop => drop.lane)).size, 12);
      assert.equal(field.find(drop => !(drop.origin < 0 && drop.endTop > 100 && drop.endX * direction > 0)), undefined,
        'rain starts above the tile and leaves it completely at the bottom while following the wind');
      assert.ok(field.some(drop => !drop.wake));
      assert.equal(field.some(drop => drop.wake), field !== drizzle);
    }
    assert.ok(showers.some(drop => drop.startX > 160) && downpour.some(drop => drop.startX < 0),
      'particles start outside the upwind edge so that side of the card still receives rain');
    const medianDuration = field => field.map(drop => drop.duration).sort((a, b) => a - b)[Math.floor(field.length / 2)];
    assert.ok(medianDuration(showers) < medianDuration(steadyRain) * .92,
      'the typical drop crosses a tile faster in a shower than in ordinary rain');
    assert.ok(medianDuration(downpour) < medianDuration(showers) * .92,
      'the typical drop crosses a tile faster in a downpour');
    await freezeFirstFlight.evaluate(style => style.remove());
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => document.querySelectorAll('.weather-forecast-rain').length === 1 &&
      document.querySelector('.weather-forecast-rain__drop')?.style.animationName === 'none');
    const nativeTrack = await firstDrop.evaluate(async drop => {
      const track = drop.getAnimations()[0];
      const frames = track.effect.getKeyframes();
      const starts = frames.filter((_, i) => i % 6 === 0);
      const duration = parseFloat(drop.style.getPropertyValue('--drop-duration'));
      const style = drop.getAttribute('style');
      const start = track.currentTime;
      await new Promise(resolve => setTimeout(resolve, duration * 2 + 120));
      return {
        running: track.playState === 'running' && track.currentTime > start + duration,
        unchanged: drop.getAttribute('style') === style,
        compact: drop.offsetHeight <= 3 && drop.firstElementChild.offsetTop === 0,
        travel: new window.DOMMatrix(frames[5].transform).m42,
        expected: parseFloat(drop.style.getPropertyValue('--drop-path-end').split(',')[1]) *
          drop.parentElement.clientHeight / 100,
        varied: new Set(starts.map(frame => frame.transform)).size,
        transparent: starts.every(frame => Number(frame.opacity) === 0),
        seconds: track.effect.getTiming().duration / starts.length / 1000, duration,
      };
    });
    assert.ok(nativeTrack.running && nativeTrack.unchanged, 'native rain crosses multiple flights without mutating layout');
    assert.ok(nativeTrack.compact && Math.abs(nativeTrack.travel - nativeTrack.expected) < .05,
      'only the small sprite moves while its trajectory still spans the entire tile');
    assert.ok(nativeTrack.varied > 6 && nativeTrack.transparent, 'drops change x only between visible flights');
    assert.ok(Math.abs(nativeTrack.seconds * 1000 - nativeTrack.duration) < 1, 'the physical flight duration is unchanged');
    const oldLayer = await rainLayer.elementHandle();
    await rainCard.evaluate(card => { card.style.height = (card.offsetHeight + 48) + 'px'; });
    await page.waitForFunction(layer => !layer.isConnected, oldLayer);
    const resizedTravel = await firstDrop.evaluate(drop => {
      const end = drop.getAnimations()[0].effect.getKeyframes()[5].transform;
      return new window.DOMMatrix(end).m42;
    });
    assert.ok(resizedTravel > nativeTrack.travel + 30, 'a taller card extends the flight after a resize');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => !document.querySelector('.weather-forecast-rain__drop')?.style.animationName);
    await rainCard.evaluate(card => { card.dataset.forecastWeather = 'clear'; });
    await page.locator('.weather-forecast-rain').waitFor({ state: 'detached' });

    const assets = '../assets/';
    for (const [url, path] of [
      ['/weather-forecast-tile-renderer.js?optics', 'js/weather-forecast-tile-renderer.js'],
      ['/weather-cloud-motion.js?optics', 'js/weather-cloud-motion.js'],
      ['/weather-forecast-night.js?optics', 'js/weather-forecast-night.js'],
      ['/weather-forecast-lightning.js?optics', 'js/weather-forecast-lightning.js'],
      ['/assets/images/weather/cloud-cumulus-natural.webp?optics', 'images/weather/cloud-cumulus-natural.webp'],
      ['/assets/images/weather/cloud-deck-natural.webp?optics', 'images/weather/cloud-deck-natural.webp'],
      ['/assets/images/weather/cloud-scattered-natural.webp?optics', 'images/weather/cloud-scattered-natural.webp'],
      ['/assets/images/weather/cloud-frayed-natural.webp?optics', 'images/weather/cloud-frayed-natural.webp'],
      ['/assets/images/weather/cloud-layered-natural.webp?optics', 'images/weather/cloud-layered-natural.webp'],
      ['/assets/images/weather/cloud-overcast-detail-natural.webp?optics', 'images/weather/cloud-overcast-detail-natural.webp'],
      ['/assets/images/weather/cloud-storm-bank-natural.webp?optics', 'images/weather/cloud-storm-bank-natural.webp'],
      ['/assets/images/weather/cloud-ragged-scud-natural.webp?optics', 'images/weather/cloud-ragged-scud-natural.webp'],
      ['/assets/images/weather/cloud-tall-cumulus-natural.webp?optics', 'images/weather/cloud-tall-cumulus-natural.webp'],
      ['/assets/images/weather/cloud-stratocumulus-natural.webp?optics', 'images/weather/cloud-stratocumulus-natural.webp'],
      ['/assets/images/weather/cloud-rain-tower-natural.webp?optics', 'images/weather/cloud-rain-tower-natural.webp'],
      ['/assets/images/weather/cloud-broken-veils-natural.webp?optics', 'images/weather/cloud-broken-veils-natural.webp'],
      ['/assets/images/weather/cloud-9225a9f1.png?optics', 'images/weather/cloud-9225a9f1.png'],
      ['/assets/images/weather/forecast-sun.png?optics', 'images/weather/forecast-sun.png'],
      ['/header-weather-moon-scene.js?optics', 'js/header-weather-moon-scene.js'],
      ['/header-weather-moon-work.js?optics', 'js/header-weather-moon-work.js'],
      ['/header-weather-moon-worker.js?optics', 'js/header-weather-moon-worker.js'],
      ['/weather-lunar-time.js?optics', 'js/weather-lunar-time.js'],
      ['/weather-solar-time.js?optics', 'js/weather-solar-time.js'],
      ['/images/weather/moon-albedo.webp?optics', 'images/weather/moon-albedo.webp'],
      ['/images/weather/moon-height.png?optics', 'images/weather/moon-height.png'],
    ]) {
      const content = await readFile(new URL(assets + path, import.meta.url));
      resources.set(url, content);
      if (path.endsWith('.js')) resources.set(url.replace('?optics', '?procedural-optics'), content);
    }
    resources.set('/weather-procedural-clouds.js?procedural-optics',
      await readFile(new URL(assets + 'js/weather-procedural-clouds.js', import.meta.url)));
    resources.set('/weather-rain-glass.js', `
      globalThis.wetGlass.imports++;
      export function paintRainGlass() { globalThis.wetGlass.calls++; }
    `);
    const optics = await page.evaluate(async () => {
      globalThis.wetGlass = { imports: 0, calls: 0 };
      const { createForecastTileRenderer } = await import('/weather-forecast-tile-renderer.js?optics');
      let notifyArtwork;
      const renderer = await createForecastTileRenderer(document, () => notifyArtwork?.());
      const kinds = [['rain'], ['rain', 'drizzle'], ['snow', 'sleet'], ['clear'], ['storm', 'hail'], ['snow']];
      const drawn = kinds.map(([kind, precipitationForm], seed) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 245, height: 140 });
        const tile = { canvas, cssWidth: 140, cssHeight: 80, kind, precipitationForm, seed, precipitation: 6 };
        return renderer.render(tile, 0) && renderer.render(tile, .06, true);
      });
      const canvas = Object.assign(document.createElement('canvas'), { width: 245, height: 140 });
      const clearTile = { canvas, cssWidth: 140, cssHeight: 80, kind: 'clear', seed: 8 };
      const pixel = (x, y) => [...canvas.getContext('2d').getImageData(Math.round(x * canvas.width),
        Math.round(y * canvas.height), 1, 1).data];
      const orbPixels = () => canvas.getContext('2d').getImageData(158, 0, 40, 121).data;
      const distinctPixels = (first, second) => first.reduce((total, value, index) =>
        index % 4 === 0 && Math.abs(value - second[index]) > 25 ? total + 1 : total, 0);
      renderer.render(clearTile, 0, true);
      const sun = pixel(.73, .44);
      clearTile.period = 'night';
      renderer.render(clearTile, 0, true);
      const emptyNight = orbPixels(), nightFormerSun = pixel(.73, .44);
      clearTile.lunarContext = [Date.parse('2026-12-20T23:00:00Z'), 51.68, 7.82].join(',');
      const awaitMoon = async () => {
        const deadline = performance.now() + 10000;
        do {
          const ready = new Promise(resolve => { notifyArtwork = resolve; });
          renderer.render(clearTile, 0, true);
          const pixels = orbPixels();
          if (distinctPixels(pixels, emptyNight) > 60) return pixels;
          await Promise.race([ready, new Promise(resolve => setTimeout(resolve, 100))]);
        } while (performance.now() < deadline);
        throw Error('Timed out waiting for the forecast lunar terrain');
      };
      const firstMoon = await awaitMoon();
      clearTile.lunarContext = [Date.parse('2026-12-25T23:00:00Z'), 51.68, 7.82].join(',');
      renderer.render(clearTile, 0, true);
      const staleMoonPixels = distinctPixels(orbPixels(), emptyNight);
      if (staleMoonPixels > 12) throw Error('Previous date leaked into a pending lunar frame');
      const secondMoon = await awaitMoon();
      clearTile.lunarContext = [Date.parse('2026-12-04T23:00:00Z'), 51.68, 7.82].join(',');
      renderer.render(clearTile, 0, true);
      const moonBelow = orbPixels();
      clearTile.period = 'day';
      renderer.render(clearTile, 0, true);
      const midnightSun = pixel(.73, .44);
      clearTile.lunarContext = [Date.parse('2026-12-04T11:00:00Z'), 51.68, 7.82].join(',');
      renderer.render(clearTile, 0, true);
      const restoredSun = pixel(.73, .44);

      const rainTile = { ...clearTile, kind: 'rain', seed: 9, precipitation: 6 };
      renderer.render(rainTile, 0, true);
      const rainDay = pixel(.65, .34);
      rainTile.period = 'night';
      renderer.render(rainTile, .1, true);
      const rainNight = pixel(.65, .34);
      const repeated = [8, 9, 10, 11].map(day => {
        let seed = 2166136261;
        const date = '2026-12-' + String(day).padStart(2, '0');
        for (const digit of date) seed = Math.imul(seed ^ digit.charCodeAt(0), 16777619);
        return { canvas: Object.assign(document.createElement('canvas'), { width: 168, height: 110 }),
          date, kind: 'rain', cover: 87, windSpeed: 14, windDirection: 90, precipitation: 5, seed: seed >>> 0,
          cloudWindLayers: [850, 3000, 7000].map(heightMetres => ({ heightMetres, speedKph: 14, directionDegrees: 270 })) };
      });
      const cloudPixels = tile => tile.canvas.getContext('2d').getImageData(0, 8, 168, 70).data;
      const bankCounts = repeated.map(tile => {
        const context = tile.canvas.getContext('2d');
        const paint = context.drawImage.bind(context);
        const centers = new Set();
        context.drawImage = (source, x, y, width, height) => {
          if (x < 0 && y < 0) {
            const matrix = context.getTransform();
            centers.add(matrix.e + ',' + matrix.f);
          }
          paint(source, x, y, width, height);
        };
        renderer.render(tile, 0);
        context.drawImage = paint;
        return centers.size;
      });
      const firstCloudFrames = repeated.map(cloudPixels);
      const layouts = new Set(repeated.map(tile => tile.canvas.toDataURL())).size;
      for (let frame = 1; frame <= 180; frame++) repeated.forEach(tile => renderer.render(tile, frame / 30));
      const movedClouds = repeated.filter((tile, index) => distinctPixels(firstCloudFrames[index], cloudPixels(tile)) > 20).length;
      const gentleTile = { ...repeated[0], canvas: Object.assign(document.createElement('canvas'), { width: 168, height: 110 }) };
      renderer.render(gentleTile, 0, true);
      const firstGentleFrame = gentleTile.canvas.toDataURL();
      renderer.render(gentleTile, 5, true);
      const reducedCloudsStill = gentleTile.canvas.toDataURL() === firstGentleFrame;

      const morphTile = { ...gentleTile, kind: 'overcast',
        canvas: Object.assign(document.createElement('canvas'), { width: 168, height: 110 }) };
      const morphContext = morphTile.canvas.getContext('2d');
      const drawImage = morphContext.drawImage.bind(morphContext);
      const silhouettes = new Set();
      const cloudCenters = new Set();
      let naturalProportions = true;
      morphContext.drawImage = (sprite, x, y, width, height) => {
        silhouettes.add(sprite);
        cloudCenters.add(morphContext.getTransform().e);
        naturalProportions &&= Math.abs(width / height - sprite.width / sprite.height) < 1e-6;
        drawImage(sprite, x, y, width, height);
      };
      renderer.render(morphTile, 0);
      const startingCenters = [...cloudCenters];
      let cloudTransport;
      for (let frame = 1; frame <= 240; frame += 1) {
        cloudCenters.clear();
        renderer.render(morphTile, frame / 5);
        if (frame === 60) cloudTransport = [...cloudCenters].map((x, index) => x - startingCenters[index]);
      }
      const firstFrozenShape = morphTile.canvas.toDataURL();
      renderer.render(morphTile, 60, true);
      const reducedShapeStill = morphTile.canvas.toDataURL() === firstFrozenShape;
      renderer.dispose();

      const procedural = await import('/weather-forecast-tile-renderer.js?procedural-optics');
      const proceduralTile = { ...gentleTile, canvas: Object.assign(document.createElement('canvas'), { width: 168, height: 110 }) };
      let repaint;
      const generated = await procedural.createForecastTileRenderer(document, () => repaint?.());
      repaint = () => generated.render(proceduralTile, 0, true);
      const initialPaint = repaint();
      const deadline = performance.now() + 4000;
      while (!proceduralTile.canvas.hasAttribute('data-forecast-cloud-ready') && performance.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 25));
        repaint();
      }
      const proceduralReady = initialPaint && proceduralTile.canvas.hasAttribute('data-forecast-cloud-ready');
      generated.dispose();

      return { drawn, wetGlass: globalThis.wetGlass, proceduralReady, sun, nightFormerSun, midnightSun, restoredSun, rainDay, rainNight,
        moonPixels: distinctPixels(firstMoon, emptyNight), phaseChange: distinctPixels(firstMoon, secondMoon),
        belowHorizonPixels: distinctPixels(moonBelow, emptyNight), layouts, bankCounts, movedClouds, reducedCloudsStill,
        cloudSilhouettes: silhouettes.size, cloudTransport, naturalProportions, reducedShapeStill };
    });
    assert.ok(optics.drawn.every(Boolean));
    assert.deepEqual(optics.wetGlass, { imports: 0, calls: 0 }, 'forecast rendering never loads or draws wet glass');
    assert.ok(optics.proceduralReady, 'the real procedural renderer draws a cloudy rain tile');
    assert.ok(optics.sun[0] > 180 && Math.abs(optics.sun[0] - optics.sun[2]) < 22 && optics.sun[3] > 220,
      'day uses the detailed near-neutral solar frame');
    assert.ok(optics.moonPixels > 60 && optics.phaseChange > 35, 'night uses a textured, date-dependent lunar phase');
    assert.ok(optics.belowHorizonPixels < 12, 'a date with the moon below the horizon does not draw a disc');
    assert.equal(optics.layouts, 4, 'four equal rain forecasts use distinct cloud formations');
    assert.ok(new Set(optics.bankCounts).size > 1, 'neighboring rain tiles compose different cloud groups');
    assert.equal(optics.movedClouds, 4, 'all four cloud formations move visibly, independently of rain effects');
    assert.equal(optics.reducedCloudsStill, true, 'the sky stops in reduced-motion mode');
    assert.ok(optics.cloudSilhouettes >= 5, 'the overcast sky uses the structured deck and its separate cloud layers');
    const [farCloud, , nearCloud] = optics.cloudTransport;
    assert.ok(farCloud > .1 && nearCloud > farCloud + .5,
      'west wind carries both cloud layers to the right, with an observable lead on the near layer');
    assert.ok(optics.naturalProportions && optics.reducedShapeStill, 'morphing preserves texture proportions and freezes in reduced-motion mode');
    assert.ok(optics.nightFormerSun[0] < optics.sun[0] - 50, 'night removes the daytime solar core');
    assert.ok(optics.midnightSun[0] < optics.sun[0] - 50, 'a stale day flag cannot raise the Sun at midnight');
    assert.deepEqual(optics.restoredSun, optics.sun, 'returning to day restores its original palette and sun');
    assert.ok(optics.rainNight[0] < optics.rainDay[0] && optics.rainNight[1] < optics.rainDay[1], 'rain darkens at night');

    resources.set('/weather-forecast-tile-scenes.js?optics', resources.get('/weather-forecast-tile-scenes.js'));
    await page.evaluate(async () => {
      const { mountForecastTileScenes } = await import('/weather-forecast-tile-scenes.js?optics');
      const sizing = document.createElement('section');
      sizing.id = 'forecast-sizing';
      for (const [id, weather, width, height] of [
        ['wet', 'rain', 160, 82], ['dry', 'overcast', 160, 82], ['wide-wet', 'rain', 440, 150],
        ['clear', 'clear', 160, 82], ['cloudy', 'cloudy', 160, 82],
      ]) {
        const card = document.createElement('button');
        card.id = id;
        card.className = 'weather-header-dropdown__forecast-pill';
        card.style.cssText = `display:block;width:${width}px;height:${height}px`;
        card.dataset.forecastDate = '2026-11-07';
        card.dataset.forecastWeather = weather;
        card.innerHTML = '<canvas class="weather-header-dropdown__forecast-art"></canvas>';
        sizing.append(card);
      }
      document.querySelector('main').replaceChildren(sizing);
      globalThis.disposeForecastSizing = mountForecastTileScenes(sizing);
    });
    await page.waitForFunction(() => document.querySelectorAll('#forecast-sizing canvas[data-forecast-scene="ready"]').length === 5);
    const sizes = await page.locator('#forecast-sizing canvas[data-forecast-scene]').evaluateAll(canvases => canvases.map(canvas => ({
      width: canvas.width, paintedArea: canvas.width * canvas.height, clientWidth: canvas.clientWidth,
    })));
    assert.equal(sizes.length, 5, 'exactly one sky surface per tile');
    assert.equal(sizes[0].width, sizes[0].clientWidth * 3);
    assert.equal(sizes[1].width, sizes[1].clientWidth * 3);
    // A wide card should use the extra detail budget without overshooting it.
    assert.ok(sizes[2].paintedArea > 350_000 && sizes[2].paintedArea <= 360_000);
    assert.ok(sizes[2].width >= sizes[2].clientWidth * 2 && sizes[2].width < sizes[2].clientWidth * 3);
    assert.equal(sizes[3].width, sizes[3].clientWidth * 3);
    assert.equal(sizes[4].width, sizes[4].clientWidth * 3);
    const wetCanvas = await page.locator('#wet canvas[data-forecast-scene]').elementHandle();
    await page.locator('#wet').evaluate(card => { card.dataset.forecastWeather = 'fog'; });
    await page.waitForFunction(canvas => canvas.isConnected && canvas.parentElement.dataset.forecastWeather === 'fog' &&
      canvas.dataset.forecastScene === 'ready' && canvas.width === canvas.clientWidth * 3, wetCanvas);
    await wetCanvas.dispose();
    await page.evaluate(() => globalThis.disposeForecastSizing());
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { forecastMeteorTrack } from '../assets/js/weather-forecast-tile-renderer.js';
import { mountForecastTileScenes } from '../assets/js/weather-forecast-tile-scenes.js';
import { getProceduralCloudPainter } from '../assets/js/weather-procedural-clouds.js';

test('forecast meteors keep the same date and have separate schedules per tile', () => {
  const track = forecastMeteorTrack(324);
  assert.deepEqual(track, forecastMeteorTrack(324));
  assert.notDeepEqual(track, forecastMeteorTrack(325));
  assert.equal(track.frames.length, 12);
  for (const aspect of [1.1, 2, 3.2]) {
    const { frames, duration } = forecastMeteorTrack(324, aspect);
    let last = 0;
    for (let i = 0; i < frames.length; i += 4) {
      const [start, peak, tail, end] = frames.slice(i, i + 4);
      assert.ok(start.offset > last && end.offset < 1);
      assert.ok((end.offset - start.offset) * duration < 1000);
      assert.ok(start.opacity === 0 && peak.opacity > tail.opacity && end.opacity === 0);
      const position = frame => frame.transform.match(/-?[\d.]+(?=%|deg)/g).map(Number);
      const [x0, y0, angle] = position(start);
      const [x1, y1] = position(end);
      assert.ok(y1 > y0);
      assert.ok(Math.abs(Math.atan2((y1 - y0) * .04, (x1 - x0) * .14 * aspect) * 180 / Math.PI - angle) < 1e-8);
      last = end.offset;
    }
  }
  assert.ok(forecastMeteorTrack(324, 2, 0).frames.every(frame => frame.opacity === 0));
});

// Drive the real scene scheduler and tile renderer, replacing only the browser
// clock, canvas and cloud worker. A worker can finish after a tile is hidden.
async function forecastPanel(t, reduced, canPaint = true, liveWeather = false, opening = false) {
  let next = 0, scroll = 0, painted = 0, advanced = 0, fallback = 0;
  const frames = new Map(), jobs = [];
  const timers = new Map();
  const mounted = Promise.withResolvers();
  let updateCards;
  const motion = Object.assign(new globalThis.EventTarget(), { matches: reduced });
  const view = Object.assign(new globalThis.EventTarget(), {
    performance: { now: () => 0 }, innerWidth: 375, innerHeight: 640, matchMedia: () => motion,
    __nikaWeatherMotionMedia: liveWeather ? Object.freeze({ matches: false }) : undefined,
    requestAnimationFrame(fn) { frames.set(++next, fn); mounted.resolve(); return next; },
    cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(fn) { timers.set(++next, fn); return next; },
    clearTimeout(id) { timers.delete(id); },
    MutationObserver: class { constructor(fn) { updateCards = fn; } observe() {} disconnect() {} },
  });
  const canvas = () => Object.assign(new globalThis.EventTarget(), {
    dataset: {}, clientWidth: 156, clientHeight: 94, isConnected: true,
    removeAttribute() {}, toggleAttribute(name, value) { this.cloudReady = value; },
    getContext() {
      return {
        canvas: this, save() {}, restore() {}, scale() {}, drawImage() {}, fillRect() {},
        clearRect() { painted++; }, createRadialGradient: () => ({ addColorStop() {} }),
      };
    },
  });
  const doc = Object.assign(new globalThis.EventTarget(), { defaultView: view, createElement: tag => tag === 'canvas' ? canvas() : {} });
  const painter = getProceduralCloudPainter(doc);
  Object.assign(painter, {
    schedule(owner, draw) { draw(); },
    advance() { advanced++; return false; },
    prepare(owner, ctx, width, height, options, ready, fail) { jobs.push({ owner, ready, fail }); return true; },
    paint() { fallback++; return canPaint; },
  });
  const port = Object.assign(new globalThis.EventTarget(), {
    closest: () => opening ? new globalThis.EventTarget() : null,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 375, bottom: 640 }),
  });
  const panels = Array.from({ length: 4 }, canvas);
  const cards = panels.map((surface, index) => ({
    dataset: { forecastDate: '2026-12-2' + index, forecastWeather: reduced ? 'overcast' : 'clear' },
    querySelector: () => surface,
    getBoundingClientRect() {
      const top = 200 + Math.floor(index / 2) * 100 - scroll;
      return { top, bottom: top + 94, left: 10, right: 166 };
    },
  }));
  const dispose = mountForecastTileScenes({
    ownerDocument: doc, isConnected: true, closest: () => port, querySelectorAll: () => cards,
    getRootNode: () => ({ host: { dataset: { weatherPerformance: 'fast', weatherExpanded: String(opening) } } }),
  });
  t.after(dispose);
  // Wait for dynamic module loading without assuming a particular frame rate.
  await mounted.promise;
  return {
    frames, jobs, panels, view, timers, dispose,
    counts: () => ({ painted, advanced, fallback }),
    update(index, values) { Object.assign(cards[index].dataset, values); updateCards(); },
    pan(offset) { scroll = offset; port.dispatchEvent(new Event('scroll')); },
    tick(now) {
      const callbacks = [...frames.values()];
      frames.clear();
      for (const fn of callbacks) fn(now);
    },
  };
}

test('a mobile sheet starts four cloud jobs before the first delayed WebKit frame', async t => {
  const panel = await forecastPanel(t, true, true, true, true);
  assert.equal(panel.jobs.length, 4);
  assert.equal(panel.frames.size, 1);
  panel.tick(17);
  assert.equal(panel.jobs.length, 4, 'the scheduled frame must not repeat the initial dispatch');
  panel.pan(500);
  panel.tick(30);
  for (const job of panel.jobs) job.ready();
  assert.ok(panel.panels.every(c => !c.cloudReady), 'late previews must not replace hidden skies');
  assert.equal(panel.frames.size, 0);
});

test('late cloud results cannot paint another city or changed forecast before the next frame', async t => {
  const panel = await forecastPanel(t, true);
  panel.tick(0);
  panel.update(0, { forecastCloud: '45' });
  panel.update(1, { forecastLunarContext: '1798000000000,51,12' });
  panel.update(2, { forecastDate: '2026-12-29' });
  for (const job of panel.jobs) job.fail();
  assert.equal(panel.counts().fallback, 1, 'only the unchanged tile can still use its result');
});

test('all four tiles retry null contexts together without a busy frame loop or a remount', async t => {
  const panel = await forecastPanel(t, false);
  const getContext = panel.panels[0].getContext;
  for (const canvas of panel.panels) canvas.getContext = () => null;
  panel.tick(0);
  assert.equal(panel.timers.size, 1);
  assert.equal(panel.frames.size, 0);
  for (const canvas of panel.panels) canvas.getContext = getContext;
  const [retry] = panel.timers.values();
  panel.timers.clear();
  retry();
  panel.tick(1000);
  assert.ok(panel.panels.every(c => c.dataset.forecastScene === 'ready'));
  assert.equal(panel.timers.size, 0);
});

test('restoring one damaged tile repaints immediately and preserves the other three', async t => {
  const panel = await forecastPanel(t, true);
  panel.tick(0);
  const [canvas, ...others] = panel.panels;
  canvas.dispatchEvent(new Event('contextlost'));
  assert.equal(canvas.dataset.forecastScene, undefined);
  assert.ok(others.every(c => c.dataset.forecastScene === 'ready'));
  canvas.dispatchEvent(new Event('contextrestored'));
  panel.tick(20);
  assert.equal(canvas.dataset.forecastScene, 'ready');
  assert.equal(panel.jobs.length, 5);
  panel.dispose();
  assert.equal(panel.timers.size, 0);
  canvas.dispatchEvent(new Event('contextlost'));
  assert.equal(panel.timers.size, 0);
});

test('scrolling across a visible row retains sky cadence and every display tick', async t => {
  const panel = await forecastPanel(t, false);
  for (let i = 0; i < 120; i++) {
    panel.pan(i);
    panel.tick(i * 1000 / 120);
  }
  assert.deepEqual(panel.counts(), { painted: 4 * 8, advanced: 4 * 120, fallback: 0 });
});

test('live weather recovers four cloudy days from lost frames with reduced motion enabled', async t => {
  const panel = await forecastPanel(t, true, true, true);
  panel.tick(0);
  assert.equal(panel.counts().advanced, 4);
  panel.view.dispatchEvent(new Event('pagehide'));
  assert.equal(panel.frames.size, 0);
  panel.view.dispatchEvent(new Event('pageshow'));
  panel.view.dispatchEvent(new Event('pageshow'));
  assert.equal(panel.frames.size, 1, 'one loop after repeated resumes');
  panel.tick(100);
  assert.equal(panel.counts().advanced, 8);
  panel.frames.clear(); // A browser can discard callbacks while keeping their request IDs.
  panel.view.dispatchEvent(new Event('pageshow'));
  panel.tick(150);
  assert.equal(panel.counts().advanced, 12);
  panel.pan(500);
  panel.tick(160);
  panel.tick(170);
  assert.equal(panel.frames.size, 0);
  panel.pan(0);
  panel.tick(180);
  panel.tick(190);
  assert.equal(panel.frames.size, 1);
  assert.equal(panel.counts().advanced, 20);
});

test('static tiles share first paint without cancelling neighbours or polling a stalled worker', async t => {
  const panel = await forecastPanel(t, true);
  panel.tick(0);
  assert.equal(panel.jobs.length, 4);
  assert.equal(panel.frames.size, 0);
  panel.jobs[0].ready();
  panel.tick(10);
  assert.equal(panel.panels[0].cloudReady, true);
  assert.equal(panel.jobs.length, 4);
  panel.jobs[1].fail();
  panel.jobs[1].fail();
  panel.tick(20);
  assert.equal(panel.counts().fallback, 1);
  assert.equal(panel.panels[1].cloudReady, true);
  panel.pan(500);
  panel.tick(40);
  panel.jobs[2].fail();
  panel.jobs[3].ready();
  assert.equal(panel.counts().fallback, 1, 'hidden tiles ignore stale failures');
  assert.equal(panel.frames.size, 0);
  panel.pan(0);
  panel.tick(50);
  panel.tick(60);
  assert.equal(panel.jobs.length, 6, 'only unfinished tiles need new jobs');
  panel.jobs[4].ready();
  panel.jobs[5].ready();
  panel.tick(70);
  assert.ok(panel.panels.every(canvas => canvas.cloudReady));
  assert.equal(panel.frames.size, 0);
});

test('a failed static fallback waits for re-entry instead of retrying on every ready tile', async t => {
  const panel = await forecastPanel(t, true, false);
  panel.tick(0);
  panel.jobs[0].fail();
  for (const job of panel.jobs.slice(1)) {
    job.ready();
    panel.tick(10);
  }
  assert.equal(panel.jobs.length, 4);
  assert.equal(panel.counts().fallback, 1);
  assert.equal(panel.frames.size, 0);
  panel.pan(500);
  panel.tick(20);
  panel.pan(0);
  panel.tick(30);
  panel.tick(40);
  assert.equal(panel.jobs.length, 5);
  panel.jobs[4].ready();
  panel.tick(50);
  assert.ok(panel.panels.every(canvas => canvas.cloudReady));
  assert.equal(panel.frames.size, 0);
});

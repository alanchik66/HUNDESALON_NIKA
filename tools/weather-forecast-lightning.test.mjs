import assert from 'node:assert/strict';
import test from 'node:test';
import { drawForecastLightning, forecastLightningAt, mountWeatherLightning } from '../assets/js/weather-forecast-lightning.js';

test('decorative storm timing is deterministic, asynchronous and low-frequency', () => {
  function pulses(seed) {
    const events = [];
    let last = false;
    for (let tick = 0; tick < 120_000; tick++) {
      const t = tick / 1000;
      const pulse = forecastLightningAt(t, seed);
      if (pulse && !last) events.push([t, pulse]);
      last = Boolean(pulse);
    }
    return events;
  }

  const series = pulses(20261208);
  assert.deepEqual(series, pulses(20261208));
  assert.notDeepEqual(series, pulses(20261209));
  assert.equal(series.length, 17);
  assert.ok(new Set(series.map(([, event]) => event.seed)).size > 5);
  assert.ok(series.some(([, event]) => event.sheet));
  assert.ok(series.some(([, event]) => !event.sheet));
  let previous = 0;
  const pauses = new Set();
  for (const [time, pulse] of series) {
    pauses.add(time - previous);
    assert.equal(pulse.strength, 1);
    assert.ok(Math.abs(forecastLightningAt(time + .12, 20261208).strength - .25) < 1e-9);
    assert.equal(forecastLightningAt(time + .241, 20261208), null);
    previous = time;
  }
  assert.deepEqual([...pauses].sort((a, b) => a - b), [3, 7, 10]);
  assert.equal(forecastLightningAt(0, 20261208), null);
  assert.equal(forecastLightningAt(-1, 123), null);
  assert.equal(forecastLightningAt(Infinity, 123), null);
});

test('draws a local cloud flash and a thin branched bolt without washing out the tile', () => {
  const frame = { width: 360, height: 190, time: 0 };
  const calls = [];
  const context = {
    beginPath() {}, save() {}, restore() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    fillRect: (...args) => calls.push(['fill', ...args]),
    moveTo: (...args) => calls.push(['start', ...args]),
    lineTo() {}, stroke() {},
  };
  assert.equal(drawForecastLightning(context, frame, 20261208), false);
  assert.equal(calls.length, 0);
  for (const sheet of [false, true]) {
    calls.length = 0;
    let matchingTime;
    for (let time = 3; time < 120; time++) {
      if (forecastLightningAt(time, 20261208)?.sheet === sheet) {
        matchingTime = time;
        break;
      }
    }
    assert.ok(matchingTime, 'the fixture includes both storm variants');
    assert.equal(drawForecastLightning(context, { ...frame, time: matchingTime }, 20261208), true);
    assert.equal(calls.filter(([kind]) => kind === 'start').length, 3);
    assert.ok(calls[0][3] < frame.width * .55 && calls[0][4] < frame.height * .9);
  }
});

test('a canvas without a 2D context leaves the existing storm fallback available', () => {
  const canvas = { ownerDocument: { defaultView: {} }, getContext: () => null };
  assert.equal(mountWeatherLightning(canvas, 20261208), null);
});

test('a late frame shows a single storm pulse without polling between strikes', () => {
  let frame, timer, wait, visibility, paints = 0, clears = 0;
  const view = {
    matchMedia: () => ({ matches: false }),
    setTimeout(callback, ms) { timer = callback; wait = ms; return 1; },
    clearTimeout() { timer = null; },
    requestAnimationFrame(callback) { frame = callback; return 2; },
    cancelAnimationFrame() { frame = null; },
  };
  const doc = { defaultView: view, addEventListener(_, fn) { visibility = fn; }, removeEventListener() {} };
  const context = {
    clearRect() { clears++; }, createRadialGradient: () => ({ addColorStop() {} }),
    fillRect() { paints++; }, save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
  };
  const release = mountWeatherLightning({
    ownerDocument: doc, getContext: () => context, isConnected: true, closest: () => null,
    clientWidth: 360, clientHeight: 180,
  }, 20261208);
  assert.ok([3000, 7000, 10000].includes(wait));
  assert.equal(frame, undefined);
  timer();
  frame(15000);
  assert.equal(paints, 1);
  frame(18200);
  assert.equal(clears, 1);
  assert.equal(paints, 1);
  assert.ok(wait >= 2760);
  doc.hidden = true;
  visibility();
  assert.equal(timer, null);
  doc.hidden = false;
  visibility();
  timer();
  release();
  assert.equal(frame, null);
});

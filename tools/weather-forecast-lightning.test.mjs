import assert from 'node:assert/strict';
import test from 'node:test';
import { drawForecastLightning, forecastLightningAt } from '../assets/js/weather-forecast-lightning.js';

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
  assert.equal(series.length, 20);
  assert.ok(new Set(series.map(([, event]) => event.seed)).size > 5);
  assert.ok(series.some(([, event]) => event.sheet));
  assert.ok(series.some(([, event]) => !event.sheet));
  for (let index = 0; index < series.length; index += 2) {
    const [mainTime, main] = series[index];
    const [returnTime, returnStroke] = series[index + 1];
    assert.ok(returnTime - mainTime > .14 && returnTime - mainTime < .15);
    assert.ok(main.strength > .95 && returnStroke.strength < .31);
    assert.equal(main.seed, returnStroke.seed);
    if (index + 2 < series.length) assert.ok(series[index + 2][0] - returnTime > 6);
  }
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
  for (let tick = 300; tick < 2400; tick++) {
    const time = tick / 100;
    const event = forecastLightningAt(time, 20261208);
    if (event && !event.sheet) {
      frame.time = time;
      break;
    }
  }
  assert.equal(drawForecastLightning(context, frame, 20261208), true);
  assert.equal(calls.filter(([kind]) => kind === 'start').length, 3);
  assert.ok(calls[0][3] < frame.width * .55 && calls[0][4] < frame.height * .9);
});

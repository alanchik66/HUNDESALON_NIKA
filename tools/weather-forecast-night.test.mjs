import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createForecastStarField,
  isForecastMoonAboveHorizon,
  resolveForecastNightStarOpacity as stars,
  sampleForecastStarLight,
} from '../assets/js/weather-forecast-night.js';

test('a forecast moon is drawn only when the geometric position is valid and above the horizon', () => {
  for (const elevationDeg of [-50, -.1, 0, NaN, Infinity, null, '-5']) {
    assert.equal(isForecastMoonAboveHorizon({ elevationDeg }), false);
  }
  assert.equal(isForecastMoonAboveHorizon({ elevationDeg: .1 }), true);
  assert.equal(isForecastMoonAboveHorizon({ valid: true, elevationDeg: 42 }), true);
  assert.equal(isForecastMoonAboveHorizon({ valid: false, elevationDeg: 42 }), false);
});

test('night stars fade with cloud cover and vanish when weather prevents a view of the sky', () => {
  assert.equal(stars({ kind: 'clear' }), 1);
  assert.ok(stars({ kind: 'partly-cloudy' }) > stars({ kind: 'cloudy' }));
  assert.ok(stars({ kind: 'partly-cloudy', cover: 20 }) > stars({ kind: 'partly-cloudy', cover: 60 }));
  assert.equal(stars({ kind: 'partly-cloudy', cover: 100 }), 0);
  assert.equal(stars({ kind: 'partly-cloudy', cover: null }), stars({ kind: 'partly-cloudy' }));
  for (const kind of ['overcast', 'rain', 'snow', 'fog', 'storm', 'unknown', undefined]) {
    assert.equal(stars({ kind, cover: 0 }), 0);
  }
});

test('twilight, haze and an above-horizon moon suppress stars independently', () => {
  const darkness = { kind: 'clear', sunElevationDeg: -18 };
  assert.equal(stars({ ...darkness, sunElevationDeg: -6 }), 0);
  assert.equal(stars({ ...darkness, sunElevationDeg: 1 }), 0);
  assert.ok(stars({ ...darkness, sunElevationDeg: -12 }) < stars(darkness));
  assert.equal(stars({ ...darkness, visibilityKm: 1 }), 0);
  assert.ok(stars({ ...darkness, visibilityKm: 5 }) < stars(darkness));
  assert.equal(stars({ ...darkness, moonElevationDeg: -25, moonIlluminatedFraction: 1 }), stars(darkness));
  assert.ok(stars({ ...darkness, moonElevationDeg: 60, moonIlluminatedFraction: 1 }) <
    stars({ ...darkness, moonElevationDeg: 15, moonIlluminatedFraction: .25 }));
});

test('forecast star fields vary by seed with stable density, spacing and tint', () => {
  const clear = createForecastStarField(20261208);
  const cloudy = createForecastStarField(20261208, false);
  assert.equal(clear.length, 44);
  assert.equal(cloudy.length, 26);
  assert.deepEqual(clear, createForecastStarField(20261208));
  assert.notDeepEqual(clear, createForecastStarField(20261209));
  assert.ok(clear.some(star => star.warmth < .4) && clear.some(star => star.warmth > .6));
  for (const [index, star] of clear.entries()) {
    assert.ok(star.x >= .045 && star.x <= .955 && star.y >= .055 && star.y <= .785);
    for (const neighbour of clear.slice(0, index)) {
      assert.ok(Math.hypot(neighbour.x - star.x, neighbour.y - star.y) >= .028);
    }
  }
});

test('stars twinkle independently with bounded changes on the animation clock', () => {
  const [first, second] = createForecastStarField(20261208);
  const times = [0, .5, 1, 2, 4, 8];
  for (const star of [first, second]) {
    assert.equal(sampleForecastStarLight(star, NaN), star.opacity);
    const samples = times.map(time => sampleForecastStarLight(star, time));
    assert.ok(Math.max(...samples) - Math.min(...samples) > .01);
    for (const light of samples) {
      assert.ok(light >= star.opacity * .9 && light <= star.opacity * 1.1);
    }
  }
  const relativeLight = star => times.map(time => sampleForecastStarLight(star, time) / star.opacity);
  assert.notDeepEqual(relativeLight(first), relativeLight(second));
});

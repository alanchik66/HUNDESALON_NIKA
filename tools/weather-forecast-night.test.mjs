import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isForecastMoonAboveHorizon,
  resolveForecastNightStarOpacity as stars,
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

// The tiles and the full-size sky use the same geometric horizon and
// twilight conventions. Inputs represent the forecast slot, not the live sky.
const horizonCoverage = Object.freeze({ clear: 0, 'partly-cloudy': 42, cloudy: 78 });
const unit = value => Math.max(0, Math.min(1, value));

export function isForecastMoonAboveHorizon(position) {
  return position?.valid !== false && Number.isFinite(position?.elevationDeg) && position.elevationDeg > 0;
}

export function resolveForecastNightStarOpacity({
  kind, cover, visibilityKm, sunElevationDeg, moonElevationDeg, moonIlluminatedFraction,
} = {}) {
  // Do not suggest visible stars through precipitation, fog, or a solid deck.
  if (!Object.hasOwn(horizonCoverage, kind)) return 0;
  const openSky = 1 - unit((Number.isFinite(cover) ? cover : horizonCoverage[kind]) / 100);
  const darkness = Number.isFinite(sunElevationDeg) ? unit((-6 - sunElevationDeg) / 12) : 1;
  const clarity = Number.isFinite(visibilityKm) ? unit((visibilityKm - 1) / 9) : 1;
  const moonGlare = isForecastMoonAboveHorizon({ elevationDeg: moonElevationDeg }) &&
      Number.isFinite(moonIlluminatedFraction)
    ? unit(moonIlluminatedFraction) ** 2 * Math.sin(Math.min(90, moonElevationDeg) * Math.PI / 180)
    : 0;
  // This is a relative display weight, not a physical brightness prediction.
  return openSky ** 1.65 * darkness ** 1.5 * clarity * (1 - .55 * moonGlare);
}

// Keep the decorative field stable for a forecast date and disperse close neighbours.
export function createForecastStarField(seed, clear = true) {
  let state = (seed >>> 0) ^ 0x73746172;
  const random = () => {
    state = Math.imul(1664525, state) + 1013904223 >>> 0;
    return state / 4294967296;
  };
  const stars = [];
  const count = clear ? 44 : 26;
  for (let index = 0; index < count; index += 1) {
    let x, y;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      x = .045 + random() * .91;
      y = .055 + random() ** 1.36 * .73;
      if (!stars.some(star => (star.x - x) ** 2 + (star.y - y) ** 2 < .028 ** 2)) break;
    }

    let magnitude;
    if (index < 2) magnitude = .18 + random() * .65;
    else if (index < (clear ? 9 : 6)) magnitude = 1.26 + random() * .97;
    else magnitude = 2.72 + random() * 1.62;
    const brightness = 10 ** (-.4 * magnitude);
    const horizon = unit((y - .42) / .37);
    const colorChoice = random();
    const warmth = colorChoice < .17 ? .17 + random() * .18
      : colorChoice > .82 ? .62 + random() * .23 : .45 + random() * .11;
    stars.push({
      x, y,
      size: .28 + .67 * Math.sqrt(brightness),
      opacity: (.07 + .87 * brightness) * (1 - horizon * .34),
      warmth: unit(warmth + horizon * .12),
      phase: random() * Math.PI * 2,
      frequency: .49 + random() * 1.2,
      scintillation: (.035 + random() * .035) * (1 + horizon * .43),
    });
  }
  return stars;
}

export function sampleForecastStarLight(star, time) {
  if (!Number.isFinite(time)) return star.opacity;
  const phase = star.phase + time * star.frequency;
  const wave = .66 * Math.sin(phase) + .34 * Math.sin(phase * 2.73 + star.phase * .71);
  return unit(star.opacity * (1 + star.scintillation * wave));
}

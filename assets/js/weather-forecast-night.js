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

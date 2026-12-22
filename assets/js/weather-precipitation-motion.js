// Reduced motion changes presentation only.
export const reducedRainSpeedRatio = .72;

// Exposure in scene seconds. The optical wake follows projected velocity, so
// its length is independent of the display refresh rate or missed frames.
export function rainExposureSeconds(mass) {
  return .018 + mass * .006;
}

const profiles = {
  drizzle: [0.8, 2.2, 0.26],
  rain: [3.8, 7.7, 0.19],
  'rain-shower': [5.0, 9.0, 0.17],
  'heavy-rain': [6.8, 9.1, 0.15],
  'freezing-rain': [2.4, 6.1, 0.19],
  hail: [4.1, 6.5, 0.18],
  'fluffy-snow': [0.36, 1.18, 0.58],
  snow: [0.55, 1.65, 0.5],
  'heavy-snow': [0.62, 1.85, 0.44],
  'wet-snow': [1.05, 2.95, 0.27],
  blizzard: [0.64, 1.76, 0.66],
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const particleProfile = kind => Object.hasOwn(profiles, kind) ? profiles[kind] : profiles.rain;
// An intensity code or a thunderstorm by itself does not report stone size.
export function hailSizeMm(data) {
  const size = numeric(data?.hailDiameterMm) ?? numeric(data?.hailSizeMm);
  if (size > 0 && size <= 250) return size;
  const text = data?.condition?.text ?? data?.text ?? '';
  // A categorical large-hail report has no measured diameter. Use a representative upper size.
  return data?.largeHail === true || /\b(?:large|giant) hail\b|groß(?:er|em|en)? hagel|großkörnig\p{L}* hagel|крупн\p{L}* град|велик\p{L}* град/iu.test(text) ? 25 : null;
}

// Sample a population below the reported maximum. Even a severe cell contains small stones.
export function hailParticleDiameter(maxMm, mass) {
  const limit = maxMm > 0 ? Math.min(maxMm, 250) : 10;
  const low = Math.min(5, limit * .65);
  return low + (limit - low) * clamp(mass, 0, 1) ** (limit >= 20 ? 2.7 : 1.3);
}

export function hailScreenDiameter(mm, depth) {
  return Math.min(7.5, .48 + mm * .18) * (.64 + depth * .36);
}

// Approximate anchors in m/s within NOAA/NSSL's small, severe and giant hail ranges.
function hailSpeed(mm) {
  if (mm <= 10) return 4.1 + .48 * Math.max(0, mm - 5);
  if (mm <= 25) return 6.5 + (mm - 10) * .31;
  if (mm <= 50) return 11.15 + (mm - 25) * .34;
  return Math.min(32, 19.65 + (mm - 50) * .247);
}

const terminalSpeed = (profile, mass, hailMm) => profile === profiles.hail
  ? hailSpeed(hailMm > 0 ? hailMm : hailParticleDiameter(null, mass))
  : profile[0] + (profile[1] - profile[0]) * clamp(mass, 0, 1);

/** Still-air speed before projection. A measured vertical wind is applied only in flight. */
export function precipitationTerminalMps(kind, mass = .5, wind, hailMm) {
  return terminalSpeed(particleProfile(kind), mass, hailMm) * (wind?.terminalScale ?? 1);
}
const numeric = value => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') &&
  Number.isFinite(Number(value)) ? Number(value) : null;

/** Visual density only. A total accumulated over a period is not a rain rate. */
export function rainDensityTier({ weatherCode, conditionCode, text, form, rateMmPerHour } = {}) {
  const codes = [numeric(weatherCode), numeric(conditionCode)];
  const rate = numeric(rateMmPerHour);
  const label = typeof text === 'string' ? text : '';
  if (form === 'heavy-rain' || rate >= 7.6 ||
      codes.some(code => [65, 67, 82, 97, 1192, 1195, 1201, 1246, 1276].includes(code)) ||
      /downpour|starkregen|starke? regenschauer|(?:heavy|violent|torrential) (?:freezing )?(?:rain|showers)|(?:сильн|проливн|потужн)\p{L}*\s+(?:дожд|дощ|лив|злив)/iu.test(label)) {
    return 3;
  }
  if (codes.some(code => [80, 81, 1240, 1243].includes(code)) || /shower|schauer|лив[не]|злив/iu.test(label)) return 2;
  const drizzle = form === 'drizzle' || codes.some(code => [51, 53, 55, 56, 57, 1150, 1153, 1168, 1171].includes(code)) ||
    /drizzle|niesel|морось|мряк/iu.test(label);
  return drizzle && !(rate >= 2.5) ? 0 : 1;
}

/** CSS/SVG flight time scales for a fixed screen distance. */
const rainFallSpeedScales = [1, 1, 1.22, 1.48];
export function rainFallSpeedScale(tier) {
  return rainFallSpeedScales[numeric(tier)] ?? 1;
}

export function normalizePrecipitationBearing(directionDegrees) {
  const degrees = numeric(directionDegrees);
  return degrees !== null && degrees >= 0 && degrees <= 360 ? degrees % 360 : null;
}

/** Use a speed-weighted circular mean, or no bearing when the winds cancel. */
export function resolveForecastWindBearing(reportedBearing, hours, period) {
  const bearing = normalizePrecipitationBearing(reportedBearing);
  if (bearing !== null) return bearing;
  let east = 0, north = 0, total = 0;
  for (const hour of Array.isArray(hours) ? hours : []) {
    if (period && numeric(hour?.is_day) !== (period === 'day' ? 1 : 0)) continue;
    const degrees = normalizePrecipitationBearing(hour?.wind_degree);
    const speed = numeric(hour?.wind_kph) ?? 1;
    if (degrees === null || speed <= 0) continue;
    const radians = degrees * Math.PI / 180;
    east += speed * Math.sin(radians);
    north += speed * Math.cos(radians);
    total += speed;
  }
  if (!total || Math.hypot(east, north) < total * .18) return null;
  return (Math.atan2(east, north) * 180 / Math.PI + 360) % 360;
}

// Dry-air approximation for the reporting site. Sea-level pressure and
// daily temperature extremes cannot stand in for local observations.
function terminalDensityScale(surfacePressure, temperatureC) {
  const hPa = numeric(surfacePressure), celsius = numeric(temperatureC);
  if (hPa === null || celsius === null || hPa < 250 || hPa > 1100 || celsius < -95 || celsius > 65) return 1;
  const density = hPa * 100 / (287.05 * (celsius + 273.15));
  return Math.sqrt(1.225 / density);
}

/** Wind bearings name the origin. The scene looks north, with east to its right. */
export function normalizePrecipitationWind({ speedKph, directionDegrees, gustKph, verticalMps, surfacePressure, temperatureC } = {}) {
  const speed = clamp(numeric(speedKph) ?? 0, 0, 180) / 3.6;
  const peak = clamp(numeric(gustKph) ?? 0, 0, 240) / 3.6;
  const degrees = normalizePrecipitationBearing(directionDegrees);
  const bearing = degrees === null ? null : degrees * Math.PI / 180;
  const measuredVertical = numeric(verticalMps);
  return {
    speedMps: speed,
    terminalScale: terminalDensityScale(surfacePressure, temperatureC),
    gustExcessMps: Math.max(0, peak - speed),
    cross: bearing === null ? 0 : -Math.sin(bearing),
    toward: bearing === null ? 0 : Math.cos(bearing),
    verticalMps: measuredVertical === null ? null : clamp(measuredVertical, -25, 25),
  };
}

export function snowPrecipitationProfile({ kind, code, text } = {}) {
  if (kind === 'sleet' || kind === 'wet-snow' || kind === 'mixed' || /wet snow|nassschnee|мокр\p{L}*\s*(?:снег|сніг)/iu.test(text || '')) return 'wet-snow';
  if (kind === 'blizzard' || [1114, 1117].includes(Number(code)) || /blizzard|blowing snow|schneesturm|метел|хуртовин/i.test(text || '')) return 'blizzard';
  if (kind === 'fluffy-snow') return kind;
  if (kind === 'heavy-snow' || [75, 86, 1222, 1225, 1258].includes(Number(code)) || /heavy snow|starker schneefall|сильн.{0,8}снег|сильн.{0,8}сніг/i.test(text || '')) return 'heavy-snow';
  return 'snow';
}

/**
 * View-space velocity for one particle. Falling speed is positive downward.
 * Gust speed is a horizontal peak. Only measured vertical wind changes the fall.
 */
export function samplePrecipitationVelocity(wind, elapsed, { kind, mass = .5, phase = 0, hailMm }, output = {}) {
  const profile = particleProfile(kind);
  const flutter = profile[2];
  const terminal = terminalSpeed(profile, mass, hailMm) * (wind.terminalScale ?? 1);
  const pulse = wind.gustExcessMps === 0 ? 0
    : clamp((Math.sin(elapsed * .91 + phase * .27) + .38 * Math.sin(elapsed * 1.64 + phase) - .12) / 1.14, 0, 1) ** 2;
  const wet = kind === 'wet-snow';
  const airborne = wet || kind === 'snow' || kind === 'heavy-snow' || kind === 'fluffy-snow';
  // Large, compact particles lag a short gust. A sustained wind still carries
  // the entire field. Horizontal wind alone does not increase gravity.
  const response = airborne ? 1 - mass * (wet ? .47 : .25) : 1;
  const push = wind.speedMps + wind.gustExcessMps * pulse * response;
  const lift = wind.verticalMps ?? 0;
  const sway = airborne ? snowTumble(kind, mass, phase, elapsed) * (1.19 - .52 * mass)
    : Math.sin(elapsed * 1.3 + phase);
  output.crossMps = wind.cross * push + sway * flutter;
  output.depthMps = wind.toward * push + Math.cos(elapsed * .93 + phase) * flutter * .38;
  // A tumbling crystal presents a changing area to the flow. Keep this
  // separate from the observed vertical wind and the much stronger ground rolls.
  const settling = kind === 'blizzard'
    ? terminal * (1 + (.22 - .12 * mass) * Math.sin(elapsed * (2.1 + mass * 1.6) + phase))
    : terminal;
  output.fallMps = clamp(settling - lift, -terminal * .7, terminal * 2);
  return output;
}

/** CSS renderers sample the same flow along a short flight before playing it. */
export function precipitationFallTrack(wind, particle, seconds, start = 0) {
  const stillAirDistance = precipitationTerminalMps(particle.kind, particle.mass ?? .5, wind, particle.hailMm) * seconds;
  const velocity = {};
  let cross = 0, depth = 0, down = 0, previous = 0;
  return [.48, .72, 1].map(stop => {
    const step = (stop - previous) * seconds / 4;
    for (let index = 0; index < 4; index += 1) {
      samplePrecipitationVelocity(wind, start + previous * seconds + (index + .5) * step, particle, velocity);
      cross += velocity.crossMps * step;
      depth += velocity.depthMps * step;
      down += velocity.fallMps * step;
    }
    previous = stop;
    return { cross, depth, fall: down / stillAirDistance };
  });
}

export function projectPrecipitationTrack(track, { horizontalScale = 15, fallPercent = 84, perspectiveAnchorPx = 0, heightPx = 0 } = {}) {
  const distance = heightPx > 0 ? fallPercent / 100 * heightPx : fallPercent;
  const unit = heightPx > 0 ? 'px' : '%';
  return track.map(({ cross, depth, fall }) => {
    const scale = clamp(1 + depth * .054, .59, 1.48);
    const x = clamp(cross * horizontalScale + (scale - 1) * perspectiveAnchorPx, -120, 120);
    return `translate3d(${x.toFixed(2)}px,${(fall * distance).toFixed(2)}${unit},0) scale(${scale.toFixed(3)})`;
  });
}

// Bake a few rounded, uneven ice silhouettes once per document, not a path per stone per frame.
const iceAtlases = new WeakMap();
function iceAtlas(doc) {
  if (!doc?.createElement) return null;
  if (iceAtlases.has(doc)) return iceAtlases.get(doc);
  const surface = doc.createElement('canvas');
  surface.width = 8 * 40;
  surface.height = 40;
  const brush = surface.getContext?.('2d');
  if (!brush?.quadraticCurveTo || !brush.createRadialGradient) return null;
  for (let i = 0; i < 8; i++) {
    const x = 20 + i * 40;
    const points = Array.from({ length: 10 }, (_, j) => {
      const a = j * Math.PI / 5;
      const r = 17 + Math.sin(j * 8.63 + i * 2.1) * (1.3 + i % 3);
      return [x + r * Math.cos(a), 20 + r * Math.sin(a) * (.81 + (i % 4) * .055)];
    });
    const [first, last] = [points[0], points[9]];
    brush.beginPath();
    brush.moveTo((first[0] + last[0]) / 2, (first[1] + last[1]) / 2);
    points.forEach(([px, py], j) => {
      const [nx, ny] = points[(j + 1) % points.length];
      brush.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2);
    });
    const ice = brush.createRadialGradient(x - 5, 14, 1, x, 20, 19);
    ice.addColorStop(0, '#fff');
    ice.addColorStop(.38, '#ebf7ff');
    ice.addColorStop(.8, '#b6d2e6df');
    ice.addColorStop(1, '#8aa8bd96');
    brush.fillStyle = ice;
    brush.fill();
  }
  iceAtlases.set(doc, surface);
  return surface;
}

export function drawHailstone(context, x, y, diameter, phase) {
  const atlas = iceAtlas(context.canvas?.ownerDocument);
  if (atlas && context.drawImage) {
    const variant = Math.floor(Math.abs(phase) * 17) % 8;
    context.drawImage(atlas, variant * 40, 0, 40, 40, x - diameter / 2, y - diameter / 2, diameter, diameter);
  } else {
    context.fillStyle = 'rgba(225, 241, 252, .92)';
    context.beginPath();
    context.ellipse(x, y, diameter * .46, diameter * .39, phase, 0, Math.PI * 2);
    context.fill();
  }
}

// Presentation only. Keep the forecast and the wind/terminal velocity model in SI units.
export const blizzardVisual = Object.freeze({ speed: 2, density: 2, size: .8 });

// Wind-worn grains dominate; a few loose aggregates keep an uneven rim.
// Build the silhouettes once so the edges survive rotation without sparkling.
export const blizzardFlakes = Array.from({ length: 12 }, (_, variant) => {
  const aggregate = variant >= 9;
  const count = aggregate ? 20 : 12;
  const squash = .64 + (variant * .137) % .32;
  const rim = Array.from({ length: count }, (_, i) => {
    const angle = 2 * Math.PI * i / count;
    const noise = gustRoll(variant + 1, i) / 4294967296;
    const radius = aggregate ? 1.48 + .32 * Math.sin(5 * angle + variant) + .36 * noise
      : 1.59 + .13 * Math.sin(3 * angle + variant) + .26 * noise;
    return [radius * Math.cos(angle), radius * squash * Math.sin(angle)];
  });
  return snowOutline(rim);
});

// Stable silhouettes for loosely joined dry crystals and compact melting clumps.
// Each cached profile supplies a curved SVG/Canvas path and a CSS outline.
function snowOutline(rim) {
  const count = rim.length;
  const point = p => p.map(n => n.toFixed(2)).join(' ');
  const mid = i => point(rim[i].map((n, k) => (n + rim[(i + 1) % count][k]) / 2));
  const path = 'M' + mid(count - 1) + rim.map((p, i) => 'Q' + point(p) + ' ' + mid(i)).join('') + 'Z';
  const polygon = rim.map(p => p.map(n => Math.round(50 + n * 23) + '%').join(' ')).join(',');
  return { path, clip: 'polygon(' + polygon + ')' };
}

function aggregateShapes(wet) {
  return Array.from({ length: 16 }, (_, variant) => {
    const sides = 26;
    const lobes = 4 + variant % 4;
    const aspect = .62 + (variant * .127) % .36;
    const rim = Array.from({ length: sides }, (_, i) => {
      const a = i * Math.PI * 2 / sides;
      const branch = Math.sin(lobes * a + variant) + .42 * Math.sin(3 * a - variant);
      const detail = gustRoll(variant + 43, i) / 4294967296 - .5;
      const radius = wet ? 1.71 + .19 * branch + .34 * detail
        : 1.45 + .30 * branch + .64 * detail;
      return [radius * Math.cos(a), radius * aspect * Math.sin(a)];
    });
    return snowOutline(rim);
  });
}

export const dryFlakes = aggregateShapes(false);
export const wetFlakes = aggregateShapes(true);

// Mass is a relative load, not a measured weight. Size and compactness both
// vary: a broad, loosely bound aggregate need not be the fastest to fall.
export function snowSize(kind, mass, phase) {
  const wet = kind === 'wet-snow';
  return (.66 + .44 * mass + (wet ? .06 : .15) * Math.sin(phase)) * (wet ? 1.15 : 1);
}

export function snowTumble(kind, mass, phase, seconds) {
  const time = seconds * (kind === 'wet-snow' ? 1.42 : 2.45) * (1.13 - .43 * mass);
  return Math.sin(time + phase) * .74 + Math.sin(.56 * time - phase) * .26;
}

// A small shaded stamp for the tile and for the ice lifted off the surface.
export function paintBlizzardFlake(ctx, index, x, y, diameter) {
  paintSnowflake(ctx, blizzardFlakes[index], x, y, diameter);
}

export function paintSnowflake(ctx, shape, x, y, diameter) {
  const path = new globalThis.Path2D(shape.path);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(diameter / 4.4, diameter / 4.4);
  const light = ctx.createRadialGradient(-.38, -.33, .08, 0, 0, 2.2);
  light.addColorStop(0, '#ffffff');
  light.addColorStop(.42, '#f3faffeb');
  light.addColorStop(.78, '#d7eaf972');
  light.addColorStop(1, '#c6e2fc40');
  // Bake scattered light into the sprite, never blur the moving canvas.
  ctx.shadowColor = '#e5f4ff99';
  ctx.shadowBlur = diameter * .085;
  ctx.fillStyle = light;
  ctx.fill(path);
  ctx.restore();
}

export function blizzardGrainSize(mass) {
  return .57 + .43 * mass * mass;
}

// A near-camera flake should stay small even when perspective magnifies it.
// radiusPerPixel converts CSS diameter to a local radius at unit depth.
export function blizzardFlakeScale(scale, radius, flake, bounds) {
  const size = scale * blizzardVisual.size * blizzardGrainSize(flake.mass);
  if (!bounds.radiusPerPixel) return size;
  const depth = Math.max(0, bounds.cameraZ - flake.z);
  const maxRadius = (1.8 + 1.8 * flake.mass) * depth * bounds.radiusPerPixel;
  return Math.min(size, maxRadius / (radius * Math.max(1, flake.spread)));
}

export function loadSnowfield() {
  const url = new URL('./weather-snowfield.js', import.meta.url);
  url.search = new URL(import.meta.url).search;
  return import(url.href);
}

// A gust retains its shape until the next generation.
function gustRoll(seed, generation) {
  let n = seed ^ Math.imul(generation, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}

// From eye level, wind sweeps loose snow into low, broken waves. Scatter
// their origins in depth and along the horizon. Each pulse fades to zero
// before its lane can be re-seeded. All distances are in viewport heights.
export function prepareSnowGusts(gusts, wind, time, aspect, horizon, seed) {
  const speed = wind.speedMps + wind.gustExcessMps * .25;
  const energy = speed / (speed + 8);
  const relief = 1 - horizon;
  for (let i = 0; i < gusts.length; i++) {
    const gust = gusts[i];
    const key = gustRoll(seed, i + 1);
    const clock = time * (.123 + (key & 255) * .00021) + (key >>> 8) / 16777216;
    const generation = Math.floor(clock);
    const roll = gustRoll(key, generation);
    const age = clock - generation;
    const jitter = (roll & 255) / 255;
    const size = ((roll >>> 8) & 255) / 255;
    const lag = ((roll >>> 16) & 255) / 255;
    const pulse = clamp(Math.min((age - lag * .075) / .18, (.98 - age) / (.16 + size * .12)), 0, 1);
    const envelope = pulse * pulse * (3 - 2 * pulse);
    const lane = (i + .5) / gusts.length;
    const range = .035 + .85 * (lane + (lag - .5) / gusts.length) ** 1.24;
    const travel = (age - .5) * energy;
    const proximity = range * (1 + wind.toward * travel * .45);
    // Golden-ratio spacing separates neighbouring depths without a visible grid.
    const anchor = (.16 + i * .618034) % 1;
    const origin = .155 + .69 * anchor + (jitter - .5) * .31;
    const span = relief * (1.0 + 1.57 * proximity) * (.78 + .46 * size);
    gust.x = aspect * origin + wind.cross * travel * Math.min(aspect * 1.3, span * 2.2);
    gust.foot = horizon + relief * proximity;
    gust.width = Math.min(aspect * .94, span) * (.85 + .15 * envelope);
    gust.height = gust.width * (.25 + .135 * (roll >>> 24) / 255) * (.33 + energy) * (.54 + .46 * envelope);
    gust.cross = wind.cross;
    gust.toward = wind.toward;
    gust.near = proximity;
    gust.strength = envelope * Math.min(1, speed / 6);
    gust.flow = age * (1.3 + energy * 4.9) * (1.16 - .31 * size);
    gust.fold = lag * 6.28 + gust.flow * 1.85;
  }
  return gusts;
}

// A parcel starts in the surface stream, curls briefly over a moving crest
// and settles or disperses downwind. There is no fixed centre of rotation.
export function sampleSnowGust(point, gust, grain) {
  const life = grain.start + gust.flow * grain.rate;
  const u = life - Math.floor(life);
  const arc = Math.sin(Math.PI * u);
  const phase = grain.phase + gust.fold;
  const curl = (u - .52) * 7.8 + .93 * Math.sin(phase);
  const swell = .86 + .14 * Math.cos(phase + 2.4 * u);
  const lift = grain.loft * arc * swell;
  const height = lift * (.5 + .5 * Math.cos(curl));
  const along = u - .5 - .245 * lift * Math.sin(curl) + .22 * height;
  const across = grain.offset + .09 * arc * Math.sin(phase + 4 * u);
  const spread = 1 - Math.abs(gust.cross);
  const depth = gust.toward * along - gust.cross * across;
  point.x = gust.x + gust.width * (gust.cross * along + spread * across);
  point.y = gust.foot + gust.width * depth * (.045 + .17 * gust.near) - gust.height * height;
  point.alpha = gust.strength * Math.min(1, u * 7, (1 - u) * 4.5);
  point.lift = height;
  point.slope = gust.cross * (Math.sin(curl) * .56 - .19) * lift;
  return point;
}

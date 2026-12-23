/* Independent cloud-layer advection in a north-facing sky projection. */
const FIELD = Symbol.for('nika.weather-cloud-flow.v2');
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback = 0) => value !== null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback;
const wrap = value => ((value % 1) + 1) % 1;
const smooth = value => { const t = clamp(value, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const WIND_RESPONSE_SECONDS = 6;
const SKY_ELEVATION = Math.PI / 4;
const SKY_VERTICAL_PROJECTION = Math.sin(SKY_ELEVATION);
// A shallow view towards the horizon foreshortens travel along the line of
// sight. Keep the 45° lighting, lateral scale and physical wind unchanged.
const HORIZON_DEPTH_SCALE = .25;
const CLOUD_HEIGHTS_METRES = [850, 3000, 7000];
// Representative heights above ground in MET Norway's low/mid/high bands.
// The virtual view is tilted 45° with a 46° horizontal field of view.
const SKY_SPAN_PER_METRE = 2 * Math.tan(23 * Math.PI / 180) / SKY_VERTICAL_PROJECTION;
const PROJECTED_SPANS_METRES = CLOUD_HEIGHTS_METRES.map(height => height * SKY_SPAN_PER_METRE);
const CLOUD_TRACK_SECONDS = 20;

function random(seed, cell = 0) {
  let value = (seed ^ Math.imul(cell | 0, 0x9e3779b9)) >>> 0;
  value = Math.imul(value ^ value >>> 16, 0x21f0aaad);
  value = Math.imul(value ^ value >>> 15, 0x735a2d97);
  return ((value ^ value >>> 15) >>> 0) / 4294967296;
}

export function cloudNoise(time, seed) {
  const cell = Math.floor(time), fraction = time - cell;
  const a = random(seed, cell), b = random(seed, cell + 1);
  return (a + (b - a) * smooth(fraction)) * 2 - 1;
}

export function cloudSeed(position = []) {
  let seed = 0x4e494b41;
  for (const value of position) seed = Math.imul(seed ^ Math.round(finite(value) * 1000), 16777619);
  return seed >>> 0;
}

export function cloudMotionNow(environment = globalThis) {
  const clock = environment.performance;
  return clock?.now ? (finite(clock.timeOrigin) + clock.now()) / 1000 : Date.now() / 1000;
}

export function cloudWind(weather) {
  const meta = weather?.weatherMeta;
  const current = weather?.current;
  const aggregate = meta?.cloudSurfaceWind;
  const reports = [
    [aggregate?.speedKph, aggregate?.directionDegrees],
    [current?.wind_kph, current?.wind_degree],
    [meta?.windSpeedKph, meta?.windDirection],
  ];
  let unresolvedSpeed = null;
  for (const [value, bearing] of reports) {
    const speed = finite(value, null);
    if (speed === null || speed < 0) continue;
    const degree = cloudWindBearing(bearing);
    if (speed === 0 || degree !== null) return { speed, degree };
    unresolvedSpeed ??= speed;
  }
  return { speed: unresolvedSpeed, degree: null };
}

function cloudWindBearing(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) return null;
  const bearing = Number(value);
  return bearing >= 0 && bearing <= 360 ? bearing % 360 : null;
}

const CLOUD_BANDS = [
  { density: .94, height: .78, width: 1.12, lift: -.043 },
  { density: .59, height: .49, width: 1.28, lift: .018 },
  { density: .31, height: .22, width: 1.46, lift: .08 },
];

/** Coverage is weather data; these bounded shape/alpha coefficients are visual choices. */
export function resolveCloudAppearance(weather, {
  forecast = Number.isFinite(weather?.weatherMeta?.appearanceTimeMs), defaultCover,
} = {}) {
  const percent = value => !(typeof value === 'number' || typeof value === 'string' && value.trim()) || !Number.isFinite(Number(value))
    ? null : clamp(Number(value), 0, 100);
  const current = weather?.current || {}, meta = weather?.weatherMeta || {};
  const code = Number(String(current.condition?.code ?? '').trim() || NaN);
  const text = String(current.condition?.text || '').trim().toLowerCase();
  const storm = [95, 96, 97, 99, 1087, 1273, 1276, 1279, 1282].includes(code) || /thunder|lightning|t-?storm|gewitter|гроз|гріз|блискавк/.test(text);
  const snow = /snow|sleet|blizzard|ice pellet/.test(text) ||
    [1066, 1069, 1114, 1117, 1204, 1207, 1210, 1213, 1216, 1219, 1222, 1225, 1237, 1249, 1252, 1255, 1258, 1261, 1264].includes(code);
  const precipitation = storm || /rain|drizzle|shower|snow|sleet|blizzard|ice pellet/.test(text) ||
    [1063, 1066, 1069, 1072, 1114, 1117, 1150, 1153, 1168, 1171, 1180, 1183, 1186, 1189, 1192, 1195, 1198, 1201, 1204, 1207, 1210, 1213, 1216, 1219, 1222, 1225, 1237, 1240, 1243, 1246, 1249, 1252, 1255, 1258, 1261, 1264].includes(code);
  const fog = [1030, 1135, 1147].includes(code) || /fog|mist/.test(text);
  const measured = percent(current.cloud) ?? percent(meta.cloudCover);
  const mainlyClear = Number(meta.weatherCode) === 1 || code === 1 || /^(mainly clear|mostly clear|fair)$/.test(text);
  const clearSky = !precipitation && !fog && !mainlyClear &&
    (code === 0 || code === 1000 || /^(sunny|clear|clear sky|ясно|солнечно|klar|sonnig|bezchmurnie|безхмарно)$/.test(text));
  const inferred = mainlyClear ? 20 : code === 1003 || /partly|scattered|few clouds/.test(text) ? 40 : 75;
  const coverage = clearSky ? 0 : measured ?? percent(defaultCover) ?? inferred;
  // A station can report eight oktas at 10 km. Preserve that total but
  // distribute the observed bases independently of the model's cloud bands.
  const observedNow = !forecast && !precipitation && !fog && !clearSky && measured > 0;
  if (observedNow && (meta.skyProfile === 'high' || meta.skyProfile === 'thin-high')) {
    const tau = meta.skyOpticalThickness;
    // Bounded display response. Column optical thickness is not a percent.
    const attenuation = Number.isFinite(tau) && tau > 0 ? .12 + .72 * tau / (tau + 2)
      : meta.skyProfile === 'thin-high' ? .23 : .42;
    return {
      coverage, clearSky, measured: true, layerEvidence: true, bandCoverage: [0, 0, coverage],
      stratus: 0, condition: 'broken', profile: meta.skyProfile, attenuation,
      opacity: attenuation * Math.sqrt(coverage / 100), flattenY: .2, spreadX: 1.16, lift: 0,
    };
  }
  const synop = observedNow && meta.cloudObservation;
  if (synop?.source === 'dwd-synop' && Number.isFinite(synop.baseMeters) &&
      synop.baseMeters >= 0 && Array.isArray(synop.layers)) {
    const observed = [0, 0, 0];
    for (const layer of synop.layers) {
      if (!Number.isFinite(layer?.baseMeters) || !Number.isInteger(layer.oktas) || layer.oktas < 1 || layer.oktas > 8) continue;
      const i = layer.baseMeters < 2000 ? 0 : layer.baseMeters < 6000 ? 1 : 2;
      observed[i] = Math.max(observed[i], Math.min(coverage, layer.oktas * 12.5));
    }
    const lower = Math.max(observed[0], observed[1]);
    if (lower > 0) {
      const sheet = smooth((lower - 73) / 21);
      return {
        coverage, clearSky, measured: true, layerEvidence: true, bandCoverage: observed,
        stratus: sheet, condition: sheet > 0 ? 'overcast' : 'broken', profile: 'layered',
        opacity: .8 * Math.sqrt(coverage / 100), flattenY: .8, spreadX: 1.04, lift: 0,
      };
    }
  }
  const layers = forecast ? meta.forecastCloudLayers : meta.cloudLayers;
  const low = percent(layers?.low), mid = percent(layers?.mid), high = percent(layers?.high);
  const bandCoverage = [low, mid, high];
  const highWind = meta.cloudWindLayers?.[2];
  const upperCloudCover = highWind?.heightSource === 'cloud-layer' || highWind?.heightSource === 'cloud-profile'
    ? percent(highWind.cloudCover) : null;
  const modelTotal = percent(layers?.total);
  const aggregate = forecast && layers?.aggregation === 'available-instants-mean';
  const firstLayerTime = Date.parse(aggregate ? layers.validFrom : layers?.validTime);
  const lastLayerTime = aggregate ? Date.parse(layers.validThrough) : firstLayerTime;
  // A nearly clear forecast cannot describe the layers of substantially
  // heavier measured cloud. Keep the existing neutral deck proportions.
  const modelNearlyClear = measured >= 25 && modelTotal !== null && modelTotal < measured * .4;
  const validBands = !clearSky && layers?.source === 'met-norway-locationforecast' &&
    Number.isFinite(firstLayerTime) && lastLayerTime >= firstLayerTime &&
    !modelNearlyClear && bandCoverage.some(amount => amount > 0);
  const layerEvidence = validBands && bandCoverage.every(amount => amount !== null);
  const weight = layerEvidence ? low + mid + high : 1;
  // A high/mid layer is flatter and lighter than the old cumulus sprite field, not a measured optical depth.
  const strength = layerEvidence ? (low + mid * .45 + high * .2) / weight : .62;
  const flattenY = layerEvidence ? (low + mid * .42 + high * .2) / weight : .7;
  const amount = coverage === 0 ? 0 : .12 + .88 * Math.sqrt(coverage / 100);
  const opacity = precipitation || fog ? Math.max(storm ? .85 : .65, amount * strength) : amount * strength;
  const condition = storm ? 'storm' : snow ? 'snow' : precipitation ? 'rain' : fog ? 'fog'
    : code === 1009 || code === 3 || /overcast|covered sky|пасмур|похмур|bedeckt/.test(text) ? 'overcast' : 'broken';
  // A weather symbol alone cannot tell us the height or continuity of a deck.
  // Fade out isolated banks as the sky closes. Keep high-only veils distinct.
  const substantialCover = measured ?? (validBands ? modelTotal : null);
  const lower = validBands ? Math.max(low ?? 0, mid ?? 0) : null;
  const closed = substantialCover === null ? 0 : smooth((substantialCover - 73) / 21);
  const depth = lower === null ? 1 : smooth((lower - 24) / 52);
  const layered = condition === 'overcast' ||
    (condition === 'broken' && !clearSky && !mainlyClear && lower >= 70 && code === 1006);
  const stratus = layered ? closed * depth : 0;
  return { coverage, clearSky, measured: measured !== null, layerEvidence, stratus, profile: precipitation ? 'precipitation' : fog ? 'fog' : layerEvidence ? 'layered' : 'neutral',
    bandCoverage: validBands ? [low, mid, upperCloudCover > 0 ? Math.max(high ?? 0, upperCloudCover) : high] : null, condition,
    opacity, flattenY: precipitation || fog ? 1 : flattenY, spreadX: precipitation || fog ? 1 : 1 + (1 - flattenY) * .2, lift: 0 };
}

export function resolveCloudBandAppearance(appearance, index) {
  const band = CLOUD_BANDS[index];
  if (!band) return appearance;
  const skyCover = appearance.coverage / 100;
  const cover = (appearance.bandCoverage?.[index] ?? appearance.coverage) / 100;
  // Broken clouds leave open sky between the banks, so the individual clouds keep stronger local contrast.
  const opacity = (skyCover * cover) ** (appearance.condition === 'broken' ? .34 : .5) * band.density;
  const base = { ...appearance, opacity,
    flattenY: band.height, spreadX: band.width, lift: band.lift };

  // Fog is drawn separately at the horizon. Cloud decks above it retain gaps.
  if (appearance.condition === 'fog') return { ...base, opacity: base.opacity * .55 };
  // Separate snow sheets from darker, deeper convective billows.
  if (appearance.condition === 'storm') return { ...base, opacity: .9, flattenY: Math.max(.62, band.height), spreadX: 1.08 };
  if (appearance.condition === 'rain') return { ...base, opacity: Math.max(base.opacity, [.59, .47, .18][index]), flattenY: Math.max(.36, band.height) };
  if (appearance.condition === 'snow') return { ...base, opacity: Math.max(base.opacity, [.51, .45, .20][index]), flattenY: band.height * .8, spreadX: band.width * 1.12 };
  if (appearance.condition === 'overcast') return { ...base, flattenY: band.height * .8, spreadX: band.width * 1.12 };
  return base;
}

export function resolveCloudSpriteFamily(appearance) {
  if (appearance.condition === 'storm') return 'cumulus';
  if (appearance.condition !== 'broken') return 'deck';
  const [low, mid, high] = appearance.bandCoverage || [];
  const higherDeckDominates = Number.isFinite(low) && Math.max(mid ?? 0, high ?? 0) > Math.max(12, low * 1.7);
  return higherDeckDominates ? 'deck' : 'cumulus';
}

const CLOUD_SPRITE_FALLBACKS = {
  'storm-bank': 'overcast-detail',
  'ragged-scud': 'frayed',
  'tall-cumulus': 'cumulus',
  stratocumulus: 'deck',
  'rain-tower': 'overcast-detail',
  'broken-veils': 'layered',
};
const CLOUD_SPRITES = new Set(['cumulus', 'deck', 'scattered', 'frayed', 'layered', 'overcast-detail',
  ...Object.keys(CLOUD_SPRITE_FALLBACKS)]);

export function cloudSpriteFallbackFamily(family) {
  return Object.hasOwn(CLOUD_SPRITE_FALLBACKS, family) ? CLOUD_SPRITE_FALLBACKS[family] : null;
}

export function cloudSpriteUrl(family, moduleUrl = import.meta.url) {
  const shape = CLOUD_SPRITES.has(family) ? family : 'cumulus';
  const filename = `cloud-${shape}-natural.webp`;
  const url = new URL(`/assets/images/weather/${filename}`, moduleUrl);
  url.search = new URL(moduleUrl).search;
  return url.href;
}

/** Particle counts are a visual density for the condition, not a rain-rate conversion. */
export function precipitationParticleDensity(weather) {
  const code = Number(weather?.current?.condition?.code);
  if ([1072, 1150, 1153, 1168].includes(code)) return .38;
  if ([1063, 1066, 1069, 1180, 1183, 1210, 1213, 1240, 1249, 1255].includes(code)) return .62;
  if ([1117, 1192, 1195, 1201, 1222, 1225, 1246, 1276, 1282].includes(code)) return 1.15;
  return .83;
}

export function advanceStormFlash(state, delta, random = Math.random) {
  state.elapsed += clamp(finite(delta), 0, .25);
  state.next ??= 7 + random() * 12;
  if (state.elapsed >= state.next) {
    state.started = state.next;
    state.next += 8 + random() * 14;
    state.x = (random() - .5) * 10;
  }
  const age = state.elapsed - (state.started ?? -Infinity);
  if (age > .26) return 0;
  // A bright leading stroke and a fainter return stroke with a dark gap.
  const initialStroke = age < .085 ? 34 * (1 - age / .085) ** 2 : 0;
  const returnStroke = age >= .105 && age < .20 ? 15 * (1 - (age - .105) / .095) ** 2 : 0;
  return initialStroke + returnStroke;
}

export function smoothCloudAppearance(state, target, now, immediate = false) {
  const time = finite(now, state.time), gap = time - finite(state.time, time);
  const blend = immediate || !Number.isFinite(state.opacity) ? 1 : 1 - Math.exp(-clamp(gap, 0, .05) / 1.6);
  state.time = time;
  for (const key of ['opacity', 'flattenY', 'spreadX', 'lift']) {
    const value = target[key] ?? 0;
    state[key] = blend === 1 || !Number.isFinite(state[key]) ? value : state[key] + (value - state[key]) * blend;
  }
  state.coverage = target.coverage; state.profile = target.profile; state.layerEvidence = target.layerEvidence;
  return state;
}

export function createCloudFlow(now = 0) {
  const time = finite(now);
  return { time, elapsed: time, origin: time, crossMetres: 0, depthMetres: 0, crossMps: 0, depthMps: 0, windReady: false };
}

export function sharedCloudFlow(scope, now = 0) {
  if (!scope || (typeof scope !== 'object' && typeof scope !== 'function')) return createCloudFlow(now);
  // A DOM-owned data record survives a renderer retry or a module query retry.
  if (!scope[FIELD]) Object.defineProperty(scope, FIELD, { value: createCloudFlow(now), configurable: true });
  return scope[FIELD];
}

function cloudTimeStep(flow, now, continuous) {
  const time = finite(now, flow.time), gap = time - flow.time;
  if (gap <= 0) return 0;
  flow.time = time;
  if (!continuous && gap > 1) return 0;
  const dt = continuous ? gap : Math.min(gap, .2);
  flow.elapsed += dt;
  return dt;
}

export function advanceCloudFlow(flow, now, speed = null, degree = null, { continuous = false } = {}) {
  const dt = cloudTimeStep(flow, now, continuous);
  if (!dt) return flow;
  const bearing = cloudWindBearing(degree);
  const reportedSpeed = finite(speed, null);
  const hasWind = reportedSpeed === 0 || (reportedSpeed > 0 && bearing !== null);
  const wind = hasWind ? reportedSpeed / 3.6 : 0;
  // Bearings name where wind comes from. East is screen right and a northerly
  // wind carries the sky toward the viewer in this north-facing view.
  const angle = bearing * Math.PI / 180;
  const cross = -wind * Math.sin(angle), depth = wind * Math.cos(angle);
  // Opening the scene does not start the wind. Only subsequent reports need a transition.
  if (!flow.windReady && hasWind) {
    flow.crossMps = cross;
    flow.depthMps = depth;
    flow.windReady = true;
  }
  const blend = -Math.expm1(-dt / WIND_RESPONSE_SECONDS);
  const easingArea = WIND_RESPONSE_SECONDS * blend;
  // Integrate the smoothed velocity exactly over this frame in both axes.
  flow.crossMetres += cross * dt + (flow.crossMps - cross) * easingArea;
  flow.depthMetres += depth * dt + (flow.depthMps - depth) * easingArea;
  flow.crossMps += (cross - flow.crossMps) * blend;
  flow.depthMps += (depth - flow.depthMps) * blend;
  return flow;
}

function cloudLayerVelocity(report, band) {
  if (band === 2 && report?.heightSource === 'pressure-level') return null;
  const height = report?.heightMetres, speed = report?.speedKph;
  const bearing = cloudWindBearing(report?.directionDegrees);
  if (!Number.isFinite(height) || height <= 0 || !Number.isFinite(speed) || speed <= 0 || bearing === null) return null;
  const span = height * SKY_SPAN_PER_METRE;
  if (!Number.isFinite(span) || span <= 0) return null;
  const angle = bearing * Math.PI / 180;
  const metresPerSecond = speed / 3.6;
  const depth = metresPerSecond * Math.cos(angle);
  return { cross: -metresPerSecond * Math.sin(angle), depth, span, depthProjected: depth / span * HORIZON_DEPTH_SCALE };
}

function visibleCloudWind(report, index, appearance, velocity) {
  // A solid deck shows only low and middle clouds. A measured calm
  // layer is valid even when it has no meaningful bearing.
  if (appearance?.bandCoverage?.[index] === 0 || (index === 2 && appearance?.stratus === 1)) return false;
  return Boolean(velocity) || (report?.speedKph === 0 && Number.isFinite(report.heightMetres) &&
    report.heightMetres > 0 && (index !== 2 || report.heightSource !== 'pressure-level'));
}

// Keep a running field when the only change is wind below a measured layer.
export function cloudMixingSpeed(weather) {
  const layers = weather?.weatherMeta?.cloudWindLayers;
  if (Array.isArray(layers) && layers.length === 3) {
    const appearance = resolveCloudAppearance(weather);
    if (layers.some((report, i) => visibleCloudWind(report, i, appearance, cloudLayerVelocity(report, i)))) return null;
  }
  return cloudWind(weather).speed;
}

// The same 72° menu view applies to a bank and a closed ceiling. Changing the
// cloud cover must never rescale the distance that the layer has travelled.
export function cloudProjectionScale() {
  return Math.tan(23 * Math.PI / 180) / Math.tan(36 * Math.PI / 180);
}

// A bounded, artistic growth rate. Use the full horizontal vectors: two
// layers can have the same screen speed and still slide past one another.
function billowRate(wind, above) {
  if (!wind) return 0;
  const speed = Math.hypot(wind.cross, wind.depth);
  const shear = above ? Math.hypot(wind.cross - above.cross, wind.depth - above.depth) : 0;
  return 1.25 * speed / (speed + 6) + .85 * shear / (shear + 8);
}

/** Low, middle and high model wind reports, each at its supplied altitude above ground. */
export function advanceCloudLayerFlow(flow, now, reports, { continuous = false, surfaceSpeed, appearance } = {}) {
  const tracks = flow.windTracks ??= Array.from({ length: 3 }, () => ({
    crossMetres: 0, depthMetres: 0, crossProjected: 0, depthProjected: 0, perspective: 0,
  }));
  const dt = cloudTimeStep(flow, now, continuous);
  const layers = Array.isArray(reports) && reports.length === tracks.length ? reports : null;
  const winds = layers?.map(cloudLayerVelocity);
  let hasVisibleReport = false;
  for (const [index, track] of tracks.entries()) {
    const velocity = winds?.[index];
    const visible = visibleCloudWind(layers?.[index], index, appearance, velocity);
    if (visible) hasVisibleReport = true;
    // Integrate the phase, never multiply all elapsed time by a new wind.
    const above = index === 1 && appearance?.stratus === 1 ? null : winds?.[index + 1];
    track.mixingRate = visible ? billowRate(velocity, above) : 0;
    track.mixing = (track.mixing ?? 0) + dt * track.mixingRate;
    // The first visible frame already knows the instantaneous displacement
    // per second, even when no simulation time has elapsed yet.
    track.rate = velocity ? {
      crossMps: velocity.cross,
      crossProjected: velocity.cross / velocity.span, depthProjected: velocity.depthProjected,
    } : null;
    if (!dt || !velocity) continue;
    const { span } = velocity;
    const cross = velocity.cross * dt, depth = velocity.depth * dt;
    track.crossMetres += cross;
    track.depthMetres += depth;
    // Integrate the projection at the height of each report. Height updates do not rescale old travel.
    track.crossProjected += cross / span;
    track.depthProjected += velocity.depthProjected * dt;
    track.perspective += depth / span;
  }
  // With no usable wind for the visible clouds, surface wind can only
  // modulate local deformation. It never sets a layer's direction or speed.
  flow.surfaceMixingRate = !hasVisibleReport && Number.isFinite(surfaceSpeed) && surfaceSpeed > 0
    ? 6 * surfaceSpeed / (surfaceSpeed + 16) : 0;
  if (dt && flow.surfaceMixingRate) flow.extraMixing = (flow.extraMixing ?? 0) + dt * flow.surfaceMixingRate;
  return flow;
}

function cloudScreenDistance(distanceMetres, band) {
  const span = PROJECTED_SPANS_METRES[band] ?? PROJECTED_SPANS_METRES[0];
  return distanceMetres / span;
}

function wrapCloudTrack(center, margin, offset) {
  const edge = Math.max(.1, margin);
  const span = 1 + 2 * edge;
  return wrap((center + edge + offset) / span) * span - edge;
}

/** Screen-space advection with a seam outside the visible viewport. */
export function sampleCloudAdvection(flow, center, margin, depth = 1, band = 0) {
  const cross = flow.windTracks ? flow.windTracks[band]?.crossProjected ?? 0 : cloudScreenDistance(flow.crossMetres ?? 0, band);
  return wrapCloudTrack(center, margin, cross * depth);
}

export function sampleCloudVerticalAdvection(flow, center, margin, heightToWidth, depth = 1, band = 0) {
  if (!(heightToWidth > 0)) return center;
  // The layered flow already includes horizon foreshortening. Single-wind
  // fallback scenes have only metres, so apply it here for those scenes.
  const alongView = flow.windTracks ? flow.windTracks[band]?.depthProjected ?? 0
    : cloudScreenDistance(flow.depthMetres ?? 0, band) * HORIZON_DEPTH_SCALE;
  const offset = -alongView * SKY_VERTICAL_PROJECTION * depth / heightToWidth;
  return wrapCloudTrack(center, margin, offset);
}

// A full middle deck can transmit diffuse daylight. A cloud-type RGB is
// qualitative evidence only, never a measurement of optical thickness.
export function cloudVeilLight(weather, appearance, sun, time) {
  const meta = weather?.weatherMeta;
  const station = meta?.cloudObservation;
  if (appearance?.stratus !== 1 || appearance.profile !== 'layered' || appearance.bandCoverage?.[0] !== 0 ||
      !Number.isFinite(sun?.azimuthDeg) || !(sun.elevationDeg > 4) || !Number.isFinite(time) ||
      Number.isFinite(meta?.appearanceTimeMs) || !(meta?.weatherCode >= 1 && meta.weatherCode <= 3) ||
      !(station?.baseMeters >= 2000 && station.baseMeters < 6000) || weather.current?.precip_mm > 0) return null;
  const { type, top, mask, pixel } = meta.satelliteClouds || {};
  const fresh = sample => {
    const t = Date.parse(sample?.time);
    return time >= t && time - t <= 30 * 60000 && Math.abs(t - meta.observedAt) <= 20 * 60000;
  };
  if (!Number.isFinite(meta.observedAt) || Math.abs(time - meta.observedAt) > 60 * 60000 ||
      (fresh(top) && top.topKm < 5) || (fresh(pixel) && Number.isFinite(pixel.topMeters) && pixel.topMeters < 5000)) return null;
  const low = meta.cloudLayers?.low;
  if (Number.isFinite(low) && low > 20) return null;
  const measured = fresh(pixel) && pixel.source === 'knmi-mtg-cpp' && pixel.cloudy === true &&
    Number.isFinite(pixel.opticalThickness) && pixel.opticalThickness > 0 &&
    Number.isFinite(pixel.solarZenithDeg) && pixel.solarZenithDeg >= 0 && pixel.solarZenithDeg < 84;
  const evidence = measured ? pixel : type;
  if (!measured && !(fresh(type) && type.source === 'eumetsat-fci-cloudtype' && type.thinIceSignal === true &&
      Number.isFinite(low) && low <= 10 && Math.abs(time - Date.parse(meta.cloudLayers.validTime)) <= 3600000)) return null;
  if ([pixel, mask].some(sample => fresh(sample) && sample.cloudy === false &&
      Date.parse(sample.time) >= Date.parse(evidence.time))) return null;
  const height = sun.elevationDeg;
  const path = Math.max(.12, Math.sin(height * Math.PI / 180));
  // Approximate the slant path, then compress contrast for display. The
  // RGB-only case has no measured transmission and uses a visual weight.
  const transmission = measured ? Math.exp(-pixel.opticalThickness / path) : null;
  const clarity = Number.isFinite(weather.current?.vis_km) ? smooth((weather.current.vis_km - 2) / 10) : 1;
  const strength = smooth((height - 4) / 8) * clarity * (measured ? Math.sqrt(transmission) : .74);
  if (!(strength > .01)) return null;
  return {
    x: .5 - .24 * Math.sin(sun.azimuthDeg * Math.PI / 180),
    y: .68 - .0048 * height,
    strength,
  };
}

// A restored document can keep an old IntersectionObserver result while
// WebKit has suspended the frame callbacks. Recheck the visible weather frame,
// not the oversized artwork, and let the observer refine ancestor clipping.
function watchCloudFrame(document, target, setVisible) {
  const view = document.defaultView;
  let pageHidden = false;
  const observer = view.IntersectionObserver && new view.IntersectionObserver(entries => {
    if (pageHidden || document.hidden) return;
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].target !== target) continue;
      setVisible(entries[i].isIntersecting);
      break;
    }
  });
  const visibility = () => {
    if (pageHidden || document.hidden) return setVisible(false);
    if (!observer) return setVisible(true);
    observer.takeRecords?.();
    observer.unobserve?.(target);
    observer.observe(target);
    const rect = target.getBoundingClientRect();
    const viewport = view.visualViewport;
    const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
    const right = left + (viewport?.width ?? view.innerWidth ?? Infinity);
    const bottom = top + (viewport?.height ?? view.innerHeight ?? Infinity);
    const x = rect.left ?? 0, y = rect.top ?? 0;
    setVisible(rect.width > 0 && rect.height > 0 && x < right && x + rect.width > left && y < bottom && y + rect.height > top);
  };
  const hide = () => { pageHidden = true; setVisible(false); };
  const show = event => {
    if (!pageHidden && !event?.persisted) return;
    // A cached document can retain the frame handle without its callback.
    // Drop that handle without integrating the time spent in the cache.
    if (!pageHidden) setVisible(false, true);
    pageHidden = false;
    visibility();
  };
  observer?.observe(target);
  document.addEventListener('visibilitychange', visibility);
  view.addEventListener('pagehide', hide);
  view.addEventListener('pageshow', show);
  return () => {
    observer?.disconnect();
    document.removeEventListener('visibilitychange', visibility);
    view.removeEventListener('pagehide', hide);
    view.removeEventListener('pageshow', show);
  };
}

// The solar/lunar lane ends at the first control. Estimate the same
// boundary on resize, keeping the full projection for wind and light.
function cloudBankLift(frame, rect, compact) {
  if (!frame || !rect?.height) return 0;
  const control = frame.querySelector?.(compact ? '.weather-header-card__toggle' : '.weather-header-dropdown__hero-chips');
  const box = control?.getBoundingClientRect();
  const reserved = box?.height > 0 ? (rect.top + rect.height - box.top) / rect.height : .2;
  return clamp(.05 + reserved * .35, .065, .15);
}

// A React ref can be replaced while its container stays mounted. Keep just
// the last painted surface until its successor has pixels, never its painter.
const heldClouds = new WeakMap();
const opaqueOwners = new WeakMap();
function clearCloudState(container, surface, host) {
  if (host && opaqueOwners.get(host) === surface) {
    opaqueOwners.delete(host);
    host.removeAttribute('data-weather-opaque-sky');
  }
  if (!heldClouds.has(container)) container.removeAttribute('data-weather-cloud-procedural-ready');
}
function releaseClouds(container) {
  const held = heldClouds.get(container);
  if (!held) return;
  heldClouds.delete(container);
  clearTimeout(held.timeout);
  held.surface.remove();
  clearCloudState(container, held.surface, held.host);
  container.removeAttribute('data-cloud-handoff');
}

/** Keep the same wind integration for the live compact widget and forecast hero. */
export function createProceduralCloudMotion(container, weather, renderer, astronomy, now = Date.now) {
  const document = container.ownerDocument, view = document.defaultView;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { alpha: true });
  if (!view || !context) return null;
  const panel = container.closest('.weather-header-dropdown');
  const compact = container.closest('.weather-header-preview');
  const host = container.getRootNode().host;
  const scope = panel?.querySelector('.weather-header-dropdown__scene') || compact || container.closest('.weather-app') || container;
  const painter = renderer.getProceduralCloudPainter(document);
  const appearance = resolveCloudAppearance(weather);
  // Only the continuous sheet fills the whole panel. In mixed skies the
  // separate banks still cross the same opening as the Sun and Moon.
  const ceiling = appearance.stratus > 0 && (panel ? scope : compact && host?.closest?.('.header'));
  const opening = panel?.querySelector('.weather-header-dropdown__hero') || compact;
  const frame = ceiling || opening || container;
  const headerCeiling = Boolean(ceiling && compact && !panel);
  const opaqueSky = headerCeiling && appearance.stratus === 1;
  const wind = weather?.weatherMeta?.cloudWindLayers;
  const motionOptions = { continuous: true, surfaceSpeed: cloudWind(weather).speed, appearance };
  const forecastTime = weather?.weatherMeta?.appearanceTimeMs;
  const latitude = Number(weather?.location?.lat ?? NaN), longitude = Number(weather?.location?.lon ?? NaN);
  const variant = panel ? 'menu' : compact ? 'compact' : 'scene';
  const seed = cloudSeed([latitude, longitude, cloudCompositionDay(weather), panel ? 13 : 7]);
  const flow = sharedCloudFlow(scope, cloudMotionNow(view));
  const reduced = view.__nikaWeatherMotionMedia || view.matchMedia?.('(prefers-reduced-motion: reduce)') || { matches: false };
  let visible = true, paused = true, disposed = false, failed = false, painted = false;
  let raf = 0, last = null, light, litAt, projectionScale, paintCost = 0, bitmapFallback;
  let skyFraction = 1, skyLeft = 0, skyWidth = 1, bankLift = 0, bankWindow;
  canvas.setAttribute('data-weather-procedural-cloud', variant);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute!important;pointer-events:none;display:block';
  function surfaceChanged(available) {
    if (disposed || failed) return;
    if (!available) clearReady();
    else if (!painted) sync();
  }
  const compositor = (compact || panel) &&
    renderer.createCloudCompositor?.(canvas, context, appearance.stratus === 1, null, surfaceChanged);
  // A non-composited canvas has no second surface to take over.
  const lost = () => surfaceChanged(false);
  const restored = () => surfaceChanged(true);
  if (!compositor) {
    canvas.addEventListener?.('contextlost', lost);
    canvas.addEventListener?.('contextrestored', restored);
  }
  const surface = compositor?.viewport || canvas;
  if (ceiling) surface.setAttribute('data-weather-cloud-ceiling', '');
  else {
    // Let banks enter and leave through fixed side edges, even when the
    // scene is narrower than the surrounding glass.
    const sides = 'linear-gradient(to right, transparent, #000 6%, #000 94%, transparent)';
    // The header resets masks on all descendants with !important.
    surface.style.setProperty('-webkit-mask-image', sides, 'important');
    surface.style.setProperty('mask-image', sides, 'important');
  }
  container.appendChild(surface);

  function canPaint() {
    return !disposed && !failed && visible && !document.hidden && container.isConnected &&
      (!compact || !host?.hasAttribute('data-weather-curtain-open'));
  }
  function clearReady() {
    painted = false;
    clearCloudState(container, surface, host);
  }
  function useFallback() {
    failed = true;
    releaseClouds(container);
    clearReady();
    if (raf) view.cancelAnimationFrame(raf);
    raf = 0;
    compositor?.reset();
    surface.remove();
    container.setAttribute('data-weather-cloud-raster-fallback', '');
    try { bitmapFallback = createFallbackCloudMotion(container, weather); } catch { /* The static field is visible. */ }
  }
  function revealClouds() {
    if (!canPaint() || compositor?.suspended || (!compositor && context.isContextLost?.())) return;
    releaseClouds(container);
    painted = true;
    if (opaqueSky) {
      opaqueOwners.set(host, surface);
      host.setAttribute('data-weather-opaque-sky', '');
    }
    container.removeAttribute('data-weather-cloud-raster-fallback');
    container.setAttribute('data-weather-cloud-procedural-ready', '');
  }
  function paint(timestamp) {
    if (!canPaint() || !canvas.width || !canvas.height || compositor?.suspended) return;
    last = timestamp;
    if (!paused && !reduced.matches) advanceCloudLayerFlow(flow, cloudMotionNow(view), wind, motionOptions);
    const time = Number.isFinite(forecastTime) ? forecastTime : now();
    const lightMoment = Math.floor(time / 20000);
    if (!light || lightMoment !== litAt) {
      const solar = astronomy?.solarPosition(time, latitude, longitude);
      const timeline = Number.isFinite(forecastTime) ? null : host?.__weatherSolarPresentation?.sun?.timeline;
      const lighting = astronomy?.solarLightingPosition?.(solar, time, latitude, longitude, timeline) ?? solar;
      const layers = Number.isFinite(forecastTime) ? weather.weatherMeta.forecastCloudLayers : weather?.weatherMeta?.cloudLayers;
      const twilight = astronomy?.solarTwilight?.(lighting, {
        mode: appearance.condition, starCloudCover: appearance.coverage / 100,
        lowCloudCover: appearance.bandCoverage?.[0] ?? layers?.low,
        visibilityKm: weather?.current?.vis_km,
        columnOpticalThickness: Number.isFinite(forecastTime) ? null : weather?.weatherMeta?.skyOpticalThickness,
      });
      light = renderer.proceduralCloudLight(
        solar,
        astronomy?.moonPosition(time, latitude, longitude),
        weather?.current?.is_day === 0,
        twilight,
      );
      const veil = cloudVeilLight(weather, appearance, solar, time);
      if (veil) light.veil = { ...veil, x: skyLeft + veil.x * skyWidth };
      litAt = lightMoment;
    }
    const started = cloudMotionNow(view);
    try {
      const options = {
        appearance, seed, time: flow.elapsed - flow.origin, tracks: flow.windTracks, light, variant,
        projectionScale, skyFraction, bankLift, bankWindow, extraMixing: flow.extraMixing, preview: !painted, replace: true,
        compositor, requestedAt: view.performance?.now(), budget: host?.dataset?.weatherPerformance,
      };
      if (!painted && painter.prepare?.(canvas, context, canvas.width, canvas.height, options, revealClouds, useFallback)) return;
      if (!painter.paint(context, canvas.width, canvas.height, options)) { useFallback(); return; }
    } catch { useFallback(); return; }
    paintCost += ((cloudMotionNow(view) - started) * 1000 - paintCost) * 0.25;
    if (!painted) revealClouds();
  }
  function tick(timestamp) {
    raf = 0;
    // A media query can already match here before its change event arrives.
    // Stop both the native animation and the pending sample on this frame.
    if (!canPaint() || reduced.matches) { sync(); return; }
    // With native transport a sample controls shape, not movement. A steady
    // stream of full-resolution shapes is sufficient even on a 120 Hz screen.
    const native = canvas.dataset?.weatherCloudPlayback === 'native';
    const fps = native ? (appearance.stratus > .5 ? 2.5 : 4)
      : appearance.stratus === 1 || canvas.dataset.weatherCloudEngine === 'profile' ? 8 : panel ? 10 : 14;
    // Keep cloud updates independent of the site's foreground animation budget.
    const budget = native && host?.dataset?.weatherPerformance;
    const interval = Math.max(1000 / fps, Math.min(560, paintCost * 4),
      budget === 'fast' ? 650 : budget === 'balanced' ? 400 : 0);
    if (last === null || timestamp - last >= interval - 1) {
      painter.schedule(canvas, paint, { firstFrame: !painted, workerPreview: true });
    }
    raf = view.requestAnimationFrame(tick);
  }
  function sync() {
    if (disposed || failed) return;
    const bounds = container.getBoundingClientRect();
    const visibleBounds = frame.getBoundingClientRect();
    const width = visibleBounds.width || bounds.width, height = visibleBounds.height || bounds.height;
    const show = canPaint() && width > 0 && height > 0;
    let redraw = !painted;
    if (show) {
      projectionScale = cloudProjectionScale(appearance);
      const openingRect = opening === frame ? visibleBounds : opening?.getBoundingClientRect();
      const hostRect = headerCeiling && host.getBoundingClientRect();
      const mixed = appearance.stratus < 1 && openingRect?.height > 0;
      const nextLift = mixed ? cloudBankLift(opening, openingRect, compact) : 0;
      const nextWindow = ceiling && mixed ? {
        top: ((hostRect?.top ?? openingRect.top) - visibleBounds.top) / height,
        height: Math.min(1, openingRect.height / height),
      } : undefined;
      // A still sky has no next tick to replace a stale frame at the same canvas size.
      if (reduced.matches && (bankLift !== nextLift || bankWindow?.top !== nextWindow?.top ||
          bankWindow?.height !== nextWindow?.height)) {
        if (!painted) painter.cancel(canvas);
        redraw = true;
      }
      bankLift = nextLift;
      bankWindow = nextWindow;
      // The solid ceiling extends behind the scrolling panel. Keep its sunlit
      // horizon in the visible sky above the search and forecast controls.
      const heroHeight = ceiling && panel && openingRect?.height;
      skyFraction = headerCeiling ? .68 : heroHeight > 0 ? Math.min(1, heroHeight / height) : 1;
      // Resolve the menu at display density including fine cloud edges on high-DPI phones.
      // Portrait ceilings need height, wide headers need width. Bound total
      // work rather than forcing a tall sky into a landscape texture.
      const budget = ceiling ? 1_080_000 : 720_000;
      const resolution = Math.min(3, Math.max(ceiling ? 1.5 : 2, view.devicePixelRatio || 1), 2304 / width,
        1920 / height, Math.sqrt(budget / (width * height)));
      const w = Math.max(1, Math.round(width * resolution)), h = Math.max(1, Math.round(height * resolution));
      redraw ||= canvas.width !== w || canvas.height !== h ||
        (reduced.matches && canvas.dataset?.weatherCloudPlayback === 'native');
      // Changing the backing size clears every pixel. Keep the sky visible
      // until the replacement frame has actually been painted.
      if (redraw) {
        compositor?.reset();
        if ((opaqueSky || compositor) && painted) clearReady();
      }
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      surface.style.setProperty('left', `${visibleBounds.width ? visibleBounds.left - bounds.left : 0}px`, 'important');
      surface.style.setProperty('width', `${width}px`, 'important');
      // The curtain translates the preview, but not its host. Measure each
      // offset inside its own frame so closing mid-transition never bakes
      // the curtain's travel into the canvas position.
      // In a wide header the sky spans the navigation, but the solar lane
      // belongs to the widget. Use its stationary host, never its animated offset.
      if (hostRect?.width && visibleBounds.width) {
        const left = (hostRect.left - visibleBounds.left) / width;
        const span = hostRect.width / width;
        if (skyLeft !== left || skyWidth !== span) litAt = undefined;
        skyLeft = left;
        skyWidth = span;
      }
      const top = headerCeiling
        ? (visibleBounds.top - hostRect.top) + (compact.getBoundingClientRect().top - bounds.top)
        : visibleBounds.top - bounds.top;
      surface.style.setProperty('top', `${top}px`, 'important');
      surface.style.setProperty('height', `${height}px`, 'important');
    }
    if (show && !reduced.matches) {
      if (paused) {
        paused = false;
        last = null;
        flow.time = cloudMotionNow(view);
        compositor?.resume?.();
      }
      if (!raf) raf = view.requestAnimationFrame(tick);
      if (redraw) painter.schedule(canvas, paint, { firstFrame: !painted, workerPreview: true });
    } else {
      if (raf) view.cancelAnimationFrame(raf);
      // A native plane keeps travelling between two density samples. Save
      // that last visible stretch once so resuming never replays it.
      if (!paused && canvas.dataset?.weatherCloudPlayback === 'native') {
        advanceCloudLayerFlow(flow, cloudMotionNow(view), wind, motionOptions);
      }
      paused = true;
      raf = 0;
      compositor?.pause();
      if (show && redraw) painter.schedule(canvas, paint, { firstFrame: !painted, workerPreview: true });
      else painter.cancel(canvas);
    }
  }
  const resize = view.ResizeObserver && new view.ResizeObserver(sync);
  resize?.observe(container);
  if (frame !== container) resize?.observe(frame);
  if (opening && opening !== frame && appearance.stratus < 1) resize?.observe(opening);
  // The collapsed header keeps its reveal strip on screen. Size the sky to
  // the full header, but stop its motion when the preview leaves the viewport.
  const unwatch = watchCloudFrame(document, headerCeiling ? compact : frame, (shown, staleClock) => {
    if (staleClock) paused = true;
    visible = shown;
    sync();
  });
  const curtain = compact && host && view.MutationObserver ? new view.MutationObserver(sync) : null;
  curtain?.observe(host, { attributes: true, attributeFilter: ['data-weather-curtain-open'] });
  if (reduced.addEventListener) reduced.addEventListener('change', sync); else reduced.addListener?.(sync);
  view.addEventListener('resize', sync, { passive: true });
  sync();
  return {
    dispose({ preserveFrame = false } = {}) {
      disposed = true;
      painter.cancel(canvas);
      if (raf) view.cancelAnimationFrame(raf);
      resize?.disconnect();
      unwatch();
      curtain?.disconnect();
      if (reduced.removeEventListener) reduced.removeEventListener('change', sync); else reduced.removeListener?.(sync);
      view.removeEventListener('resize', sync);
      canvas.removeEventListener?.('contextlost', lost);
      canvas.removeEventListener?.('contextrestored', restored);
      bitmapFallback?.dispose();
      if (preserveFrame && painted && container.isConnected) {
        releaseClouds(container);
        compositor?.pause();
        container.setAttribute('data-cloud-handoff', '');
        // The retained pixels still own the edge mask and sky until replaced.
        heldClouds.set(container, { surface, host, timeout: setTimeout(() => releaseClouds(container), 2500) });
        // Unmounting a panel also detaches its ref. Drop those buffers now.
        globalThis.queueMicrotask(() => {
          if (!container.isConnected && heldClouds.get(container)?.surface === surface) releaseClouds(container);
        });
      } else {
        compositor?.reset();
        surface.remove();
        clearReady();
      }
    },
  };
}

export function sampleCloudMorph(elapsed, seed, output = {}) {
  const duration = 24 + random(seed, 12) * 18;
  const progress = Math.max(0, finite(elapsed)) / duration + .18 + random(seed, 11) * .64;
  output.step = Math.floor(progress);
  // Hold the fully formed silhouette briefly. Blending starts and ends with
  // zero slope, so the next pair can reuse the visible silhouette seamlessly.
  output.blend = smooth((progress - output.step - .10) / .80);
  return output;
}

// Adjacent masks have complementary opacity before deformation. Their soft edges
// keep the texture continuous as different parts of the same cloud change shape.
const CLOUD_REGION_MASKS = [
  'linear-gradient(90deg, #000 23%, transparent 52%)',
  'linear-gradient(90deg, transparent 23%, #000 52% 56%, transparent 85%)',
  'linear-gradient(90deg, transparent 56%, #000 85%)',
];

function cloudRegionTransform(progress, seed, index) {
  const phase = (progress + random(seed, 20 + index)) * Math.PI * 2;
  const side = index - 1;
  const x = Math.sin(phase) * (3 + Math.abs(side) * 2.8) + side * Math.cos(phase * 2) * 1.1;
  const y = Math.cos(phase) * 6.5 + Math.sin(phase * 2 + side) * 1.8;
  const scaleX = 1 + Math.cos(phase - .6) * .086;
  const scaleY = 1 + Math.sin(phase + .45) * .12;
  const tilt = Math.sin(phase - side * .8) * 2.4;
  return `translate3d(${x.toFixed(2)}%,${y.toFixed(2)}%,0) rotate(${tilt.toFixed(2)}deg) scale(${scaleX.toFixed(4)},${scaleY.toFixed(4)})`;
}

function moveCloudRegions(bank, elapsed, rate) {
  bank.regions.forEach((region, index) => {
    const { layer, seconds } = region;
    if (region.animation) {
      if (region.animation.playState === 'paused') region.animation.play();
      return;
    }
    if (typeof layer.animate === 'function' && !region.direct) {
      const keyframes = Array.from({ length: 13 }, (_, frame) => ({
        transform: cloudRegionTransform(frame / 12, bank.seed, index),
      }));
      try {
        region.animation = layer.animate(keyframes, { duration: seconds * 1000, iterations: Infinity });
        region.animation.playbackRate = rate;
        region.animation.currentTime = (elapsed % seconds) * 1000;
        return;
      } catch {
        region.animation?.cancel();
        region.animation = null;
        region.direct = true;
      }
    }
    layer.style.setProperty('transform', cloudRegionTransform((elapsed % seconds) / seconds, bank.seed, index));
  });
}

export function sampleCloudLayer(flow, seed, _margin = .35, output = {}, band = 0) {
  const time = flow.elapsed - (flow.origin ?? 0);
  // Apparent size still responds to the full change in distance.
  const alongView = flow.windTracks ? flow.windTracks[band]?.perspective ?? 0 : cloudScreenDistance(flow.depthMetres ?? 0, band);
  const perspective = Math.tanh(alongView);
  // Bound the depth and volume change independently of the continuous screen track.
  output.x = 0;
  output.z = perspective * .45;
  const scale = 1 + perspective * .10;
  output.scaleX = scale * (1 + cloudNoise(time / 53, seed + 4) * .055);
  output.scaleY = scale * (1 + cloudNoise(time / 71, seed + 5) * .04);
  output.opacity = .96 + cloudNoise(time / 97, seed + 6) * .04;
  return output;
}

export function smoothCloudViewport(state, width, height, now) {
  const time = finite(now, state.time), gap = time - finite(state.time, time);
  state.time = time;
  if (!(state.width > 0 && state.height > 0)) { state.width = width; state.height = height; return state; }
  // Initial size is immediate; resize targets approach smoothly, including after a pause.
  const blend = 1 - Math.exp(-clamp(gap, 0, .05) / .45);
  state.width += (width - state.width) * blend;
  state.height += (height - state.height) * blend;
  return state;
}

export function sampleCloudPuff(flow, seed, index, output = {}) {
  const time = flow.elapsed, key = (seed + Math.imul(index + 1, 0x9e3779b9)) >>> 0;
  output.x = cloudNoise(time / 37, key) * .075;
  output.y = cloudNoise(time / 43, key + 1) * .075;
  output.z = cloudNoise(time / 59, key + 2) * .06;
  output.volume = 1 + cloudNoise(time / 67, key + 3) * .065;
  output.rotation = cloudNoise(time / 79, key + 4) * .055;
  output.density = .79 + random(key, 5) * .21;
  return output;
}

// Each condition uses distinct low, middle and high silhouettes. The numbers
// describe the viewport composition, separately from the reported cover and wind.
const RASTER_CLOUD_SCENES = {
  broken: [
    { forms: ['tall-cumulus', 'cumulus', 'scattered'], x: .23, y: .52, width: .56, ratio: 1.65, opacity: .76 },
    { forms: ['stratocumulus', 'deck'], x: .58, y: .32, width: .62, ratio: 2.45, opacity: .70 },
    { forms: ['broken-veils', 'frayed'], x: .84, y: .46, width: .49, ratio: 3.25, opacity: .63 },
  ],
  overcast: [
    { forms: ['stratocumulus', 'overcast-detail'], x: .18, y: .64, width: .72, ratio: 2.15, opacity: .66 },
    { forms: ['deck', 'layered'], x: .56, y: .33, width: .93, ratio: 2.75, opacity: .76 },
    { forms: ['broken-veils', 'frayed'], x: .81, y: .22, width: .68, ratio: 3.35, opacity: .57 },
  ],
  rain: [
    { forms: ['ragged-scud', 'frayed'], x: .27, y: .67, width: .64, ratio: 2.05, opacity: .68 },
    { forms: ['storm-bank', 'overcast-detail'], x: .55, y: .34, width: .88, ratio: 2.08, opacity: .83 },
    { forms: ['broken-veils', 'layered'], x: .81, y: .46, width: .69, ratio: 3.18, opacity: .62 },
  ],
  storm: [
    { forms: ['ragged-scud', 'frayed'], x: .18, y: .68, width: .67, ratio: 2.15, opacity: .72 },
    { forms: ['rain-tower', 'storm-bank', 'overcast-detail'], x: .51, y: .41, width: .83, ratio: 1.62, opacity: .83 },
    { forms: ['broken-veils', 'layered'], x: .84, y: .26, width: .77, ratio: 3.18, opacity: .62 },
  ],
  snow: [
    { forms: ['stratocumulus', 'cumulus'], x: .20, y: .56, width: .70, ratio: 2.20, opacity: .68 },
    { forms: ['deck', 'overcast-detail'], x: .56, y: .32, width: .85, ratio: 2.68, opacity: .76 },
    { forms: ['broken-veils', 'layered'], x: .81, y: .28, width: .71, ratio: 3.08, opacity: .57 },
  ],
  fog: [
    { forms: ['ragged-scud', 'frayed'], x: .18, y: .62, width: .74, ratio: 2.40, opacity: .48 },
    { forms: ['stratocumulus', 'deck'], x: .56, y: .39, width: .84, ratio: 2.75, opacity: .55 },
    { forms: ['broken-veils', 'layered'], x: .84, y: .30, width: .68, ratio: 3.25, opacity: .40 },
  ],
};

function cloudCompositionDay(weather) {
  const timeMs = weather?.weatherMeta?.appearanceTimeMs;
  const location = weather?.location;
  if (!Number.isFinite(timeMs)) {
    const localDate = String(location?.localtime ?? '').slice(0, 10);
    return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(localDate) ? Number(localDate.replaceAll('-', '')) : 0;
  }
  const timeZone = location?.tz_id ?? location?.timezone ?? weather?.weatherMeta?.timezone ?? 'UTC';
  try {
    const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(timeMs);
    const datePart = name => Number(parts.find(part => part.type === name)?.value);
    return datePart('year') * 10000 + datePart('month') * 100 + datePart('day');
  } catch {
    return Math.floor(timeMs / 86400000);
  }
}

function rasterCloudScene(weather, condition) {
  if (condition !== 'rain') return RASTER_CLOUD_SCENES[condition] || RASTER_CLOUD_SCENES.broken;
  const code = Number(weather?.weatherMeta?.weatherCode ?? weather?.current?.condition?.code);
  const text = weather?.current?.condition?.text || '';
  if ([81, 82, 1243, 1246].includes(code) || /heavy rain showers|starke regenschauer|сильн.+ливн/i.test(text)) {
    return RASTER_CLOUD_SCENES.storm;
  }
  return RASTER_CLOUD_SCENES.rain;
}

function secondsToCloudEdge(position, margin, speed) {
  const edge = Math.max(.1, margin);
  if (speed > 0) return (1 + edge - position) / speed;
  if (speed < 0) return (-edge - position) / speed;
  return Infinity;
}

function cloudTransform(left, top, mirror, volume) {
  return `translate3d(${left.toFixed(2)}px,${top.toFixed(2)}px,0) scale(${(mirror * volume).toFixed(4)},${volume.toFixed(4)})`;
}

/** Paint textured cloud banks while preserving the original sprite aspect ratios. */
export function createFallbackCloudMotion(container, weather) {
  const document = container.ownerDocument, view = document.defaultView || globalThis;
  const nodes = [...container.children], scope = container.closest('.weather-header-preview,.weather-header-dropdown > .weather-header-dropdown__scene,.weather-app') || container;
  const flow = sharedCloudFlow(scope, cloudMotionNow(view)), poses = nodes.map(() => ({}));
  const windLayers = weather?.weatherMeta?.cloudWindLayers;
  const appearance = resolveCloudAppearance(weather);
  const motionOptions = { continuous: true, surfaceSpeed: cloudWind(weather).speed, appearance };
  advanceCloudLayerFlow(flow, flow.time, windLayers, motionOptions);
  const targets = nodes.map((_, index) => resolveCloudBandAppearance(appearance, index));
  const screenClouds = container.parentElement?.hasAttribute('data-weather-cloud-field');
  const panelHero = screenClouds ? container.closest('.weather-header-dropdown')?.querySelector('.weather-header-dropdown__hero') : null;
  const compactFrame = screenClouds && !panelHero ? container.closest('.weather-header-preview') : null;
  const visibleFrame = panelHero ?? compactFrame;
  const broken = appearance.condition === 'broken';
  const scale = cloudProjectionScale(appearance);
  const composition = rasterCloudScene(weather, appearance.condition);
  const localDay = cloudCompositionDay(weather);
  const profiles = nodes.map((node, index) => {
    const design = composition[index];
    const seed = cloudSeed([weather?.location?.lat, weather?.location?.lon, localDay, index + 1]);
    const forms = [...design.forms];
    if (random(seed, 6) < .32) forms.push(forms.shift());
    node.style.setProperty('left', '0', 'important');
    node.style.setProperty('top', '0', 'important');
    const layers = [...(node.children || [])];
    for (const layer of layers) {
      // The parent applies the day/night palette. The layers retain their relative contrast in either phase.
      layer.style.setProperty('filter', ['contrast(1.11)', 'brightness(.94)', 'brightness(.83) contrast(.87)'][index]);
    }
    return {
      seed, forms, regions: layers.map((layer, part) => ({ layer, seconds: 18 + random(seed, 24 + part) * 12 })),
      velocity: cloudLayerVelocity(windLayers?.[index], index),
      ratio: design.ratio,
      center: design.x + (random(seed, 1) - .5) * .18,
      altitude: design.y + (random(seed, 2) - .5) * .13,
      width: design.width * (.83 + random(seed, 3) * .24),
      opacity: design.opacity * (.91 + random(seed, 5) * .08) * (screenClouds ? 1 : index === 2 ? .68 : .86),
      mirror: random(seed, 4) < .40 ? -1 : 1,
    };
  });
  const bandStates = flow.bands ||= [];
  const motion = view.__nikaWeatherMotionMedia || view.matchMedia?.('(prefers-reduced-motion: reduce)');
  let disposed = false, raf = 0, width = 0, viewportWidth = 0, height = 0, frameOffset = 0, visible = true;
  let resizeObserver, unwatch, bankLift = 0;
  const textures = new Map(), decoded = new Map();
  const urlValue = texture => `url("${texture.src}")`;
  const hidden = () => document.hidden || container.isConnected === false;
  function cancelTracks() {
    for (const bank of profiles) {
      bank.track?.cancel();
      bank.track = null;
    }
  }
  function stop() {
    if (raf) view.cancelAnimationFrame(raf);
    raf = 0;
    cancelTracks();
    for (const bank of profiles) {
      for (const region of bank.regions) region.animation?.pause?.();
    }
  }
  function moveCloud(node, bank, now, position) {
    if (bank.track && now < bank.trackUntil) return;
    bank.track?.cancel();
    bank.track = null;
    const { left, top, drift, elevation, horizontalMargin, verticalMargin, volume } = position;
    const start = cloudTransform(left, top, bank.mirror, volume);
    node.style.setProperty('transform', start);
    if (!bank.velocity || typeof node.animate !== 'function' || !visible || motion?.matches) return;
    const { cross, depthProjected, span } = bank.velocity;
    const speedX = cross / span * viewportWidth * scale;
    const speedY = -depthProjected * SKY_VERTICAL_PROJECTION * viewportWidth * scale;
    // End the compositor track before the sprite wraps, beyond the visible sky.
    const duration = Math.min(CLOUD_TRACK_SECONDS,
      secondsToCloudEdge(drift, horizontalMargin, speedX / width),
      secondsToCloudEdge(elevation, verticalMargin, speedY / height));
    if (duration < .05) return;
    const end = cloudTransform(left + speedX * duration, top + speedY * duration, bank.mirror, volume);
    try {
      bank.track = node.animate([{ transform: start }, { transform: end }], { duration: duration * 1000, fill: 'both' });
      bank.trackUntil = now + duration;
    } catch { /* The same wind remains available to the direct frame renderer. */ }
  }
  function paint(advance = false) {
    if (disposed || !width || !height || hidden()) return;
    const now = cloudMotionNow(view);
    if (advance) advanceCloudLayerFlow(flow, now, windLayers, motionOptions);
    const elapsed = flow.elapsed - flow.origin;
    nodes.forEach((node, index) => {
      const appearance = smoothCloudAppearance(bandStates[index] ||= {}, targets[index], now, motion?.matches);
      const bank = profiles[index];
      const pose = sampleCloudLayer(flow, bank.seed, .38, poses[index], index);
      const density = screenClouds && broken ? Math.sqrt(appearance.opacity) : appearance.opacity;
      const horizontalMargin = bank.width * .6 + .06;
      const drift = sampleCloudAdvection(flow, bank.center, horizontalMargin, viewportWidth / width * scale, index);
      const spriteHeight = bank.width * width / bank.ratio;
      const verticalMargin = .65 * spriteHeight / height + .12;
      const elevation = sampleCloudVerticalAdvection(flow, bank.altitude - appearance.lift - bankLift * (1 - index * .5),
        verticalMargin, height / viewportWidth, scale, index);
      const left = (drift - bank.width / 2) * width;
      const top = frameOffset + elevation * height - spriteHeight / 2;
      const volume = (pose.scaleX + pose.scaleY) / 2;
      moveCloud(node, bank, now, { left, top, drift, elevation, horizontalMargin, verticalMargin, volume });
      node.style.setProperty('opacity', (pose.opacity * bank.opacity * density).toFixed(4), 'important');
      if (bank.deforming && visible && !motion?.matches) {
        const track = flow.windTracks[index];
        const phase = elapsed + track.mixing + (flow.extraMixing ?? 0) * .25;
        moveCloudRegions(bank, phase, 1 + track.mixingRate + flow.surfaceMixingRate * .25);
      }
    });
  }
  function frame() {
    raf = 0;
    if (disposed || hidden() || !visible || motion?.matches || !width || !height) { stop(); return; }
    paint(true);
    raf = view.requestAnimationFrame(frame);
  }
  function sync() {
    if (disposed) return;
    const rect = container.getBoundingClientRect();
    const frameRect = visibleFrame?.getBoundingClientRect();
    const nextLift = cloudBankLift(visibleFrame, frameRect, compactFrame) * (1 - appearance.stratus);
    const nextViewportWidth = frameRect?.width || rect.width;
    const nextHeight = frameRect?.height || rect.height;
    const nextOffset = frameRect?.height ? frameRect.top - rect.top : 0;
    if (width !== rect.width || viewportWidth !== nextViewportWidth || height !== nextHeight ||
      frameOffset !== nextOffset || bankLift !== nextLift) cancelTracks();
    bankLift = nextLift;
    width = rect.width;
    viewportWidth = nextViewportWidth;
    height = nextHeight;
    frameOffset = nextOffset;
    if (hidden() || !visible || motion?.matches || !width || !height) {
      stop();
      paint();
    } else {
      if (!raf) {
        // Only a known pause resets the clock. A slow foreground frame still covers real distance.
        flow.time = cloudMotionNow(view);
        raf = view.requestAnimationFrame(frame);
      }
      paint(true);
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true; stop(); resizeObserver?.disconnect(); unwatch?.();
    for (const bank of profiles) {
      for (const region of bank.regions) region.animation?.cancel();
    }
    for (const texture of textures.values()) texture.onload = texture.onerror = null;
    view.removeEventListener('resize', sync);
    if (motion?.removeEventListener) motion.removeEventListener('change', sync); else motion?.removeListener?.(sync);
  }
  try {
    nodes.forEach((node, index) => {
      node.style.width = `${profiles[index].width * 100}%`;
      node.style.aspectRatio = String(profiles[index].ratio);
    });
    if (appearance.opacity > 0 && typeof view.Image === 'function') {
      const baseFamilies = new Set(profiles.map(bank => bank.forms[0]));
      function loadForm(family) {
        if (textures.has(family)) return;
        const texture = new view.Image();
        textures.set(family, texture);
        if (!baseFamilies.has(family)) texture.fetchPriority = 'low';
        const settle = loaded => {
          if (disposed || container.isConnected === false) return;
          decoded.set(family, loaded ? texture : null);
          nodes.forEach((node, index) => {
            const bank = profiles[index];
            if (bank.texture || !bank.forms.includes(family)) return;
            const form = bank.forms.find(item => !decoded.has(item) || decoded.get(item));
            if (!form) return;
            if (!decoded.has(form)) { loadForm(form); return; }
            const source = decoded.get(form);
            bank.texture = source;
            const background = urlValue(source);
            if (bank.regions.length !== CLOUD_REGION_MASKS.length) {
              node.style.setProperty('background-image', background);
              return;
            }
            bank.regions.forEach(({ layer }, part) => {
              const mask = CLOUD_REGION_MASKS[part];
              layer.style.setProperty('background-image', background);
              layer.style.setProperty('-webkit-mask-image', mask);
              layer.style.setProperty('mask-image', mask);
              layer.style.setProperty('transform-origin', `${25 + part * 25}% 50%`);
              layer.setAttribute('data-weather-cloud-region', String(part));
            });
            node.style.removeProperty('background-image');
            node.setAttribute('data-cloud-morph', '');
            bank.deforming = true;
          });
          paint();
        };
        texture.onload = () => settle(true);
        texture.onerror = () => settle(false);
        texture.src = cloudSpriteUrl(family);
      }
      for (const family of baseFamilies) loadForm(family);
    }
    if (view.ResizeObserver) {
      resizeObserver = new view.ResizeObserver(sync);
      resizeObserver.observe(container);
      if (visibleFrame) resizeObserver.observe(visibleFrame);
    }
    unwatch = watchCloudFrame(document, visibleFrame ?? container, shown => {
      visible = shown;
      sync();
    });
    view.addEventListener('resize', sync, { passive: true });
    if (motion?.addEventListener) motion.addEventListener('change', sync); else motion?.addListener?.(sync);
    sync();
    return { dispose };
  } catch (error) { dispose(); throw error; }
}

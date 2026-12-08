/* A visual wind field, not a measurement of wind at cloud altitude. */
const FIELD = Symbol.for('nika.weather-cloud-flow.v1');
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback = 0) => value !== null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback;
const wrap = value => ((value % 1) + 1) % 1;
const smooth = value => { const t = clamp(value, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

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
  return {
    speed: clamp(finite(weather?.current?.wind_kph ?? weather?.weatherMeta?.windSpeedKph), 0, 180),
    degree: finite(weather?.current?.wind_degree ?? weather?.weatherMeta?.windDirection),
  };
}

const CLOUD_BANDS = [
  { density: .94, height: .78, width: 1.12, lift: -.043, parallax: 1 },
  { density: .59, height: .49, width: 1.28, lift: .018, parallax: .72 },
  { density: .31, height: .22, width: 1.46, lift: .08, parallax: .45 },
];

/** Coverage is weather data; these bounded shape/alpha coefficients are visual choices. */
export function resolveCloudAppearance(weather) {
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
  const coverage = clearSky ? 0 : measured ?? inferred;
  const layers = Number.isFinite(meta.appearanceTimeMs) ? null : meta.cloudLayers;
  const low = percent(layers?.low), mid = percent(layers?.mid), high = percent(layers?.high);
  const bandCoverage = [low, mid, high];
  const modelTotal = percent(layers?.total);
  // A nearly clear forecast cannot describe the layers of substantially
  // heavier measured cloud. Keep the existing neutral deck proportions.
  const modelNearlyClear = measured >= 25 && modelTotal !== null && modelTotal < measured * .4;
  const validBands = !clearSky && layers?.source === 'met-norway-locationforecast' && Number.isFinite(Date.parse(layers.validTime)) &&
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
  return { coverage, clearSky, measured: measured !== null, layerEvidence, profile: precipitation ? 'precipitation' : fog ? 'fog' : layerEvidence ? 'layered' : 'neutral',
    bandCoverage: validBands ? bandCoverage : null, condition,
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

export function cloudSpriteUrl(family, moduleUrl = import.meta.url) {
  const filename = family === 'deck' ? 'cloud-deck-hd.webp' : 'cloud-cumulus-hd.webp';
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
  return { time, elapsed: time, origin: time, travel: time * .003, velocity: 0 };
}

export function sharedCloudFlow(scope, now = 0) {
  if (!scope || (typeof scope !== 'object' && typeof scope !== 'function')) return createCloudFlow(now);
  // A DOM-owned data record survives a renderer retry or a module query retry.
  if (!scope[FIELD]) Object.defineProperty(scope, FIELD, { value: createCloudFlow(now), configurable: true });
  return scope[FIELD];
}

export function advanceCloudFlow(flow, now, speed = 0, degree = 0) {
  const time = finite(now, flow.time), gap = time - flow.time;
  flow.time = time;
  if (gap <= 0 || gap > 1) return flow;
  const dt = Math.min(gap, .2), wind = clamp(finite(speed), 0, 180);
  // A small visual drift remains for wind along the camera axis or at the surface calm.
  const target = .0012 - Math.sin(finite(degree) * Math.PI / 180) * (wind ? .0015 + .0006 * Math.sqrt(wind) : 0);
  const decay = Math.exp(-dt / 6), previous = flow.velocity;
  // Exact integration of the smoothed velocity avoids an FPS-dependent speed.
  flow.travel += target * dt + (previous - target) * 6 * (1 - decay);
  flow.velocity = target + (previous - target) * decay;
  flow.elapsed += dt;
  return flow;
}

/** Screen-space advection with a seam outside the visible viewport. */
export function sampleCloudAdvection(flow, center, margin, depth = 1) {
  const edge = Math.max(.1, margin);
  const span = 1 + 2 * edge;
  // Integrated velocity preserves continuity when a new forecast changes the wind.
  const age = flow.elapsed - (flow.origin ?? 0);
  const travel = flow.travel - (flow.origin ?? 0) * .003;
  return wrap((center + edge + (age * .0013 + travel * 3.2) * depth) / span) * span - edge;
}

export function sampleCloudLayer(flow, seed, _margin = .35, output = {}, band = 0) {
  const time = flow.elapsed, depth = .55 + random(seed, 8) * .45;
  const parallax = CLOUD_BANDS[band]?.parallax ?? 1;
  // Closed paths replace edge relocation. Each layer has its own slow visual cycle;
  // surface wind gently changes its phase speed, not a measured cloud-altitude orbit.
  const phase = wrap((time / (100 + random(seed, 9) * 80) + flow.travel * depth) * parallax + random(seed, 3));
  const angle = phase * Math.PI * 2;
  output.phase = phase;
  output.x = Math.sin(angle) * (.09 + depth * .055);
  output.y = Math.cos(angle) * (.012 + depth * .008) * parallax;
  output.z = cloudNoise(time / 83, seed + 3) * .1 * parallax;
  output.scaleX = 1 + cloudNoise(time / 53, seed + 4) * .055;
  output.scaleY = 1 + cloudNoise(time / 71, seed + 5) * .04;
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

/** Native counterpart for the existing three fallback cloud spans. */
export function createFallbackCloudMotion(container, weather) {
  const document = container.ownerDocument, view = document.defaultView || globalThis;
  const nodes = [...container.children], scope = container.closest('.weather-header-preview,.weather-header-dropdown > .weather-header-dropdown__scene,.weather-app') || container;
  const flow = sharedCloudFlow(scope, cloudMotionNow(view)), wind = cloudWind(weather), poses = nodes.map(() => ({}));
  const appearance = resolveCloudAppearance(weather);
  const targets = nodes.map((_, index) => resolveCloudBandAppearance(appearance, index));
  const screenClouds = container.parentElement?.hasAttribute('data-weather-cloud-field');
  const broken = appearance.condition === 'broken';
  const overcast = appearance.condition === 'overcast';
  const offsets = screenClouds
    ? broken ? [[-.12, .13], [.28, -.13], [.68, .10]] : [[-.19, .035], [.22, -.075], [.56, -.03]]
    : [[-.16, 0], [.24, .08], [.62, -.08]];
  const opacity = overcast ? [.52, .68, .47] : screenClouds ? [.72, .80, .66] : [.5, .45, .4];
  const bandStates = flow.bands ||= [];
  const motion = view.matchMedia?.('(prefers-reduced-motion: reduce)');
  let disposed = false, raf = 0, last = null, width = 0, height = 0, visible = true;
  let resizeObserver, intersectionObserver, texture;
  const hidden = () => document.hidden || container.isConnected === false;
  const stop = () => { if (raf) view.cancelAnimationFrame(raf); raf = 0; last = null; };
  function paint() {
    if (disposed || !width || !height || hidden()) return;
    const now = cloudMotionNow(view);
    if (!motion?.matches && visible) advanceCloudFlow(flow, now, wind.speed, wind.degree);
    nodes.forEach((node, index) => {
      const appearance = smoothCloudAppearance(bandStates[index] ||= {}, targets[index], now, motion?.matches);
      const pose = sampleCloudLayer(flow, cloudSeed([index * 3.7, 0, -index]), .38, poses[index], index);
      node.style.setProperty('left', '0', 'important');
      node.style.setProperty('top', '0', 'important');
      const [x, y] = offsets[index];
      const lift = y + pose.y - appearance.lift;
      const flatten = overcast ? appearance.flattenY * 1.16
        : screenClouds ? Math.max(.58, appearance.flattenY * 1.26) : appearance.flattenY;
      const density = screenClouds && broken ? Math.sqrt(appearance.opacity) : appearance.opacity;
      const drift = sampleCloudAdvection(flow, x, 1.4, 1.2 - index * .24);
      node.style.setProperty('transform', `translate3d(${((drift + pose.x * .58) * width).toFixed(2)}px,${(lift * height).toFixed(2)}px,0) scale(${(pose.scaleX * appearance.spreadX).toFixed(4)},${(pose.scaleY * flatten).toFixed(4)})`, 'important');
      node.style.setProperty('opacity', (pose.opacity * opacity[index] * density).toFixed(4), 'important');
    });
  }
  function frame(time) {
    raf = 0;
    if (disposed || hidden() || !visible || motion?.matches || !width || !height) { stop(); return; }
    if (last === null || time - last >= 1000 / 30 - .01) { last = time; paint(); }
    raf = view.requestAnimationFrame(frame);
  }
  function sync() {
    if (disposed) return;
    const rect = container.getBoundingClientRect(); width = rect.width; height = rect.height;
    paint();
    if (hidden() || !visible || motion?.matches || !width || !height) stop();
    else if (!raf) raf = view.requestAnimationFrame(frame);
  }
  function dispose() {
    if (disposed) return;
    disposed = true; stop(); resizeObserver?.disconnect(); intersectionObserver?.disconnect();
    if (texture) texture.onload = null;
    document.removeEventListener('visibilitychange', sync); view.removeEventListener('resize', sync);
    if (motion?.removeEventListener) motion.removeEventListener('change', sync); else motion?.removeListener?.(sync);
  }
  try {
    if (appearance.opacity > 0 && typeof view.Image === 'function') {
      // Keep the existing CSS sprite until the transparent HD replacement is decoded.
      texture = new view.Image();
      texture.onload = () => {
        if (disposed || container.isConnected === false) return;
        for (const node of nodes) node.style.setProperty('background-image', `url("${texture.src}")`);
      };
      texture.src = cloudSpriteUrl(resolveCloudSpriteFamily(appearance));
    }
    if (view.ResizeObserver) { resizeObserver = new view.ResizeObserver(sync); resizeObserver.observe(container); }
    if (view.IntersectionObserver) {
      intersectionObserver = new view.IntersectionObserver(entries => { const entry = entries.find(item => item.target === container); if (entry) { visible = entry.isIntersecting; sync(); } });
      intersectionObserver.observe(container);
    }
    document.addEventListener('visibilitychange', sync);
    view.addEventListener('resize', sync, { passive: true });
    if (motion?.addEventListener) motion.addEventListener('change', sync); else motion?.addListener?.(sync);
    sync();
    return { dispose };
  } catch (error) { dispose(); throw error; }
}

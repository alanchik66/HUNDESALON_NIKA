const ASSET_VERSION = new URL(import.meta.url).search;
// A tile frames a smaller patch of sky than the menu. Use the native 46°
// projection in both paint paths, keeping the layer velocity and clock intact.
const TILE_CLOUD_PROJECTION = 1;
const PROCEDURAL_SKY_PAINT_SECONDS = 1 / 8;
const PROFILE_SKY_PAINT_SECONDS = 1 / 5;
// A failed profile worker drops outstanding callbacks after its five-second timeout.
const FIRST_CLOUD_RETRY_SECONDS = 5;
const CLOUD_FALLBACK = '/assets/images/weather/cloud-9225a9f1.png';
const CLOUD_VARIANTS = {
  cumulus: ['cumulus', 'tall-cumulus', 'scattered'],
  deck: ['stratocumulus', 'deck', 'overcast-detail'],
  fragments: ['ragged-scud', 'broken-veils', 'frayed'],
  rainBank: ['storm-bank', 'stratocumulus', 'overcast-detail'],
  tower: ['rain-tower', 'tall-cumulus', 'cumulus'],
};
const SUN_ASSET = '/assets/images/weather/forecast-sun.png';
const SUN_FALLBACK = '/assets/images/weather/sun-recovery-poster.png';
const CLOUD_TEXTURE_LIMIT = 640;
const ICE_PARTICLE_COUNTS = {
  'fluffy-snow': 49, snow: 57, 'heavy-snow': 174, 'wet-snow': 54, sleet: 23, blizzard: 218, hail: 39,
};
const WET_SNOW_SPRITE_PATHS = Array.from({ length: 5 }, (_, index) =>
  `/assets/images/weather/wet-flake-natural-${index}.svg`);
const SKY_PALETTES = {
  clear:          { code: 1000, cover: 0,   sky: '66, 116, 153', sun: true },
  'partly-cloudy': { code: 1003, cover: 42,  tint: '#afc6ce', shade: .25, sky: '68, 115, 150', sun: true },
  cloudy:         { code: 1006, cover: 73,  tint: '#a2aeb9', shade: .31, sky: '89, 109, 128' },
  overcast:       { code: 1009, cover: 96,  tint: '#718392', shade: .38, sky: '151, 162, 169' },
  rain:           { code: 1183, cover: 87,  tint: '#627284', shade: .32, sky: '57, 75, 91', particles: 'rain' },
  fog:            { code: 1135, cover: 76,  tint: '#a9bdc1', shade: .48, sky: '112, 137, 143' },
  snow:           { code: 1213, cover: 82,  tint: '#a1b6ca', shade: .35, sky: '92, 123, 153', particles: 'snow' },
  storm:          { code: 1273, cover: 96,  tint: '#4e596b', shade: .46, sky: '61, 70, 87', particles: 'rain' },
};
const NIGHT_PALETTES = {
  clear:          { sky: '33, 48, 80' },
  'partly-cloudy': { tint: '#3e536d', shade: .80, sky: '35, 54, 80' },
  cloudy:         { tint: '#405063', shade: .82, sky: '33, 45, 59' },
  overcast:       { tint: '#364759', shade: .79, sky: '49, 64, 81' },
  rain:           { tint: '#324b61', shade: .78, sky: '32, 48, 64' },
  fog:            { tint: '#506578', shade: .76, sky: '40, 55, 66' },
  snow:           { tint: '#49637c', shade: .78, sky: '41, 58, 76' },
  storm:          { tint: '#3a425d', shade: .88, sky: '35, 45, 70' },
};

// Positions and sizes are relative to the tile. Layers run from far/high to near/low.
const CLOUD_LAYERS = {
  'partly-cloudy': [
    { texture: 'deck', centers: [.64], y: .21, width: 1.03, height: .23, opacity: .17, drift: .15 },
    { texture: 'cumulus', centers: [.34, 1.01], y: .57, width: .68, height: .54, opacity: .88, drift: .40 },
    { texture: 'cumulus', centers: [.67], y: .79, width: .78, height: .42, opacity: .61, drift: .55 },
  ],
  cloudy: [
    { texture: 'deck', centers: [.56], y: .24, width: 1.55, height: .64, opacity: .59, drift: .20 },
    { texture: 'cumulus', centers: [.25, .92], y: .53, width: .82, height: .60, opacity: .88, drift: .35 },
    { texture: 'deck', centers: [.50], y: .77, width: 1.56, height: .66, opacity: .51, drift: .50 },
  ],
  fog: [
    { texture: 'deck', centers: [.52], y: .69, width: 1.57, height: .58, opacity: .24, drift: .17 },
    { texture: 'deck', centers: [.63], y: .94, width: 1.96, height: .64, opacity: .28, drift: .40 },
  ],
  snow: [
    { texture: 'deck', centers: [.53], y: .25, width: 1.56, height: .86, opacity: .67, drift: .15 },
    { texture: 'deck', centers: [.63], y: .60, width: 1.81, height: 1.05, opacity: .79, drift: .31 },
  ],
};

// Different views of wet skies: a bank entering from one side, a broken gap,
// a towering front, and a low cloud mass. Each view retains three wind levels.
const WET_SKY_LAYOUTS = [
  { lightX: .82, layers: [
    { texture: 'fragments', primary: 'broken-veils', centers: [.77], y: .13, width: .66, height: .49, opacity: .38, drift: .18 },
    { texture: 'deck', primary: 'stratocumulus', centers: [.88], y: .43, width: .87, height: .76, opacity: .67, drift: .38 },
    { texture: 'rainBank', primary: 'storm-bank', centers: [.35], y: .66, width: 1.14, height: .96, opacity: .96, drift: .59 },
  ] },
  { lightX: .29, layers: [
    { texture: 'deck', primary: 'deck', centers: [.23], y: .03, width: .89, height: .61, opacity: .46, drift: .18 },
    { texture: 'fragments', primary: 'ragged-scud', centers: [.15, .55], y: .42, width: .58, height: .64, opacity: .61, drift: .36 },
    { texture: 'tower', primary: 'rain-tower', centers: [.91], y: .60, width: 1.17, height: 1.13, opacity: .98, drift: .59 },
  ] },
  { lightX: .58, layers: [
    { texture: 'fragments', primary: 'broken-veils', centers: [.29], y: .33, width: .87, height: .48, opacity: .36, drift: .18 },
    { texture: 'rainBank', primary: 'stratocumulus', centers: [.52], y: .28, width: 1.09, height: .96, opacity: .88, drift: .38 },
    { texture: 'fragments', primary: 'ragged-scud', centers: [.24, .93], y: .76, width: .59, height: .76, opacity: .75, drift: .60 },
  ] },
  { lightX: .24, layers: [
    { texture: 'fragments', primary: 'broken-veils', centers: [.52], y: .10, width: .79, height: .62, opacity: .30, drift: .18 },
    { texture: 'tower', primary: 'tall-cumulus', centers: [.22], y: .37, width: .92, height: 1.00, opacity: .76, drift: .36 },
    { texture: 'rainBank', primary: 'overcast-detail', centers: [.78], y: .71, width: 1.12, height: .85, opacity: .94, drift: .58 },
  ] },
];

function wetSkyLayout(tile) {
  if (!['rain', 'storm', 'overcast'].includes(tile.kind)) return null;
  const date = Date.parse(tile.date);
  const day = Number.isFinite(date) ? Math.floor(date / 86_400_000) : tile.seed >>> 0;
  const index = ((day + (tile.period === 'night' ? 2 : 0)) % WET_SKY_LAYOUTS.length + WET_SKY_LAYOUTS.length) % WET_SKY_LAYOUTS.length;
  return WET_SKY_LAYOUTS[index];
}

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const wrap = value => value - Math.floor(value);
const ease = value => {
  const phase = clamp(value, 0, 1);
  return phase * phase * (3 - 2 * phase);
};

function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = Math.imul(1664525, state) + 1013904223 >>> 0;
    return state / 4294967296;
  };
}

function createFallbackStars(seed, clear) {
  const sample = randomSource(seed ^ 0x73746172);
  return Array.from({ length: clear ? 15 : 10 }, () => ({
    x: .30 + sample() * .65, y: .08 + sample() * .65,
    size: .28 + sample() * .67, opacity: .20 + sample() * .36, phase: sample() * Math.PI * 2,
  }));
}

function loadImage(doc, path) {
  const image = doc.createElement('img');
  image.decoding = 'async';
  return new Promise((resolve, reject) => {
    const cleanup = () => { image.onload = null; image.onerror = null; };
    image.onload = () => { cleanup(); resolve(image); };
    image.onerror = () => { cleanup(); reject(new Error('Forecast sky texture unavailable.')); };
    const url = new URL(path, import.meta.url);
    if (!url.search) url.search = ASSET_VERSION;
    image.src = url.href;
  });
}

function tintTexture(doc, source, tint, amount, limit = Infinity) {
  const sprite = doc.createElement('canvas');
  const scale = Math.min(1, limit / Math.max(source.naturalWidth, source.naturalHeight));
  sprite.width = Math.max(1, Math.round(source.naturalWidth * scale));
  sprite.height = Math.max(1, Math.round(source.naturalHeight * scale));
  const context = sprite.getContext('2d');
  if (!context) return source;
  context.drawImage(source, 0, 0, sprite.width, sprite.height);
  context.globalCompositeOperation = 'source-atop';
  context.globalAlpha = amount;
  context.fillStyle = tint;
  context.fillRect(0, 0, sprite.width, sprite.height);
  return sprite;
}

function createWetSnowFallback(doc, variant) {
  const sprite = doc.createElement('canvas');
  sprite.width = 32;
  sprite.height = 32;
  const context = sprite.getContext('2d');
  if (!context) return null;
  const random = randomSource(171 + variant * 883);
  for (let lobe = 0; lobe < 6; lobe += 1) {
    const x = 9 + random() * 14, y = 9 + random() * 14, radius = 3 + random() * 7;
    const gradient = context.createRadialGradient(x - .6, y - .7, .2, x, y, radius);
    gradient.addColorStop(0, '#f1f7ffd9');
    gradient.addColorStop(.47, '#d4e6f4a8');
    gradient.addColorStop(1, '#b7d0e900');
    context.fillStyle = gradient;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  return sprite;
}

function createScene(tile, style, time, cloud, nightModel, useRaster, motion) {
  const night = tile.period === 'night';
  const random = randomSource(tile.seed);
  const artRandom = randomSource(tile.seed ^ (night ? 0x95236c43 : 0x543a8a72));
  const appearance = cloud.resolveCloudAppearance({
    current: { cloud: tile.cover, condition: { code: style.code } },
    weatherMeta: { forecastCloudLayers: tile.cloudLayers, cloudWindLayers: tile.cloudWindLayers },
  }, { forecast: true, defaultCover: style.cover });
  const wetLayout = wetSkyLayout(tile);
  const layers = useRaster ? wetLayout?.layers ?? CLOUD_LAYERS[tile.kind] ?? [] : [];
  // A date seed composes banks, gaps and depth independently; condition and actual
  // forecast cover still determine how much of the sky the banks occupy.
  const coverage = appearance.coverage / 100;
  const exposure = tile.kind === 'rain' || tile.kind === 'storm' ? Math.max(.52, coverage) : coverage;
  const horizon = (artRandom() - .5) * .12;
  const portrait = (artRandom() - .5) * .18;
  const lowCover = appearance.bandCoverage?.[0];
  const foregroundOpacity = Math.min(1, 1.13 * Math.sqrt(Number.isFinite(lowCover) ? lowCover / 100 : exposure));
  const puffs = layers.flatMap((layer, band) => {
    const foreground = band === layers.length - 1;
    return layer.centers.map((center, index) => ({
      band, texture: layer.texture, drift: layer.drift, primary: index === 0 ? layer.primary : undefined,
      artOffset: Math.floor(artRandom() * 4) + index,
      x: center + portrait + (artRandom() - .5) * (wetLayout ? .19 : .38),
      y: layer.y + horizon + (artRandom() - .5) * (wetLayout ? .16 : .25),
      width: layer.width * (.86 + artRandom() * .25) * (.86 + exposure * .14),
      height: layer.height * (.83 + artRandom() * .31) * (.84 + exposure * .16),
      opacity: layer.opacity * (.83 + artRandom() * .17) * (foreground ? foregroundOpacity : Math.sqrt(exposure)),
      angle: (artRandom() - .5) * (wetLayout ? .105 : .18),
      flip: !wetLayout && artRandom() > .5,
      morphSeed: (tile.seed ^ (night ? 0xd97f3e7d : 0) ^ Math.imul(band + 1, 0x9e3779b9) ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0,
      morph: {},
      pose: {},
    }));
  });

  // A daily amount cannot determine how densely it is snowing right now.
  const wetness = Number.isFinite(tile.precipitationRate) && tile.precipitationRate >= 0
    ? Math.min(1, Math.sqrt(tile.precipitationRate / 18)) : .42;
  const form = tile.precipitationForm || style.particles;
  const particleKind = form === 'sleet' ? 'wet-snow' : form;
  const particleBase = ICE_PARTICLE_COUNTS[form];
  const variations = particleKind === 'blizzard' ? motion.blizzardFlakes.length
    : particleKind === 'wet-snow' ? WET_SNOW_SPRITE_PATHS.length : motion.dryFlakes.length;
  const particleCount = particleBase ? Math.round(particleBase + wetness * 25)
    * (particleKind === 'blizzard' ? motion.blizzardVisual.density : 1) : 0;
  const particles = Array.from({ length: particleCount }, () => {
    const mass = random(), depth = .17 + random() * .83;
    return {
      kind: particleKind, mass, depth,
      hailMm: particleKind === 'hail' ? motion.hailParticleDiameter(tile.hailMm, mass) : null,
      phase: random() * Math.PI * 2, spin: (random() - .5) * 1.2,
      x: random(), y: random(), depthTravel: 0,
      variation: random(), variant: Math.floor(random() * variations),
    };
  }).sort((left, right) => left.depth - right.depth);

  return {
    kind: tile.kind, period: tile.period, seed: tile.seed, cloudSeed: tile.seed, reportedCover: tile.cover,
    reportedLayers: tile.cloudLayersKey ?? tile.cloudLayers, reportedWindLayers: tile.cloudWindLayersKey ?? tile.cloudWindLayers,
    precipitationRate: tile.precipitationRate, hailMm: tile.hailMm, iceRandom: random,
    precipitationForm: tile.precipitationForm, flow: cloud.createCloudFlow(), appearance, puffs, particles,
    wetLightX: wetLayout?.lightX, cloudArtwork: new Set(puffs.map(puff => puff.texture)),
    iceTime: time, iceWind: null, iceWindTarget: null, iceVelocity: {},
    stars: style.sun || tile.kind === 'cloudy'
      ? nightModel?.createForecastStarField?.(tile.seed, tile.kind === 'clear') ?? createFallbackStars(tile.seed, tile.kind === 'clear')
      : [],
    layerSeeds: [random() * 4294967296 >>> 0, random() * 4294967296 >>> 0, random() * 4294967296 >>> 0],
    layerPoses: [{}, {}, {}], layerCount: layers.length, phase: random() * Math.PI * 2,
  };
}

function atmosphere(context, frame, style, scene) {
  const { width, height, time } = frame;
  if (scene.kind === 'overcast') {
    // Both gradients enter from outside the tile and fade into the sky beneath them.
    context.save();
    context.scale(width, height);
    const light = context.createRadialGradient(.72, -.16, 0, .72, -.16, 1.08);
    light.addColorStop(0, `rgba(${style.sky}, .26)`);
    light.addColorStop(1, `rgba(${style.sky}, 0)`);
    context.fillStyle = light;
    context.fillRect(0, 0, 1, 1);
    const shade = context.createRadialGradient(-.17, .81, 0, -.17, .81, 1.14);
    shade.addColorStop(0, 'rgba(24, 34, 43, .22)');
    shade.addColorStop(1, 'rgba(24, 34, 43, 0)');
    context.fillStyle = shade;
    context.fillRect(0, 0, 1, 1);
    context.restore();
    return;
  }
  const breath = Math.sin(time * .26 + scene.phase) * .013;
  const lightX = scene.wetLightX ?? .62;
  const sky = context.createRadialGradient(width * lightX, height * .52, 0,
    width * (lightX + .01), height * .56, Math.max(height * .91, width * .72));
  sky.addColorStop(0, `rgba(${style.sky}, ${.63 + breath})`);
  sky.addColorStop(.56, `rgba(${style.sky}, .33)`);
  sky.addColorStop(1, `rgba(${style.sky}, 0)`);
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
}

function drawSun(context, frame, sprite, scene) {
  const { width, height, time } = frame;
  const weight = scene.twilight?.strength || 0;
  const x = width * (.73 + ((scene.twilight?.x ?? .73) - .73) * weight);
  const diffuse = scene.kind === 'cloudy';
  const clear = scene.kind === 'clear';
  const base = clear ? .44 : .49;
  const y = height * (base + (.79 - base) * weight);
  const radius = height * .12;
  const light = (diffuse ? .19 : clear ? .29 : .23) + Math.sin(time * .26 + scene.phase) * .018;
  const spread = radius * (diffuse ? 3.4 : 2.8);
  const glow = context.createRadialGradient(x, y, radius * .15, x, y, spread);
  glow.addColorStop(0, `rgba(255, 249, 232, ${light})`);
  glow.addColorStop(.38, `rgba(251, 235, 207, ${light * .45})`);
  glow.addColorStop(1, 'rgba(251, 235, 207, 0)');
  context.fillStyle = glow;
  context.fillRect(x - spread, y - spread, spread * 2, spread * 2);

  // Dense cloud leaves scattered light. The direct light is behind the cloud canvas layers.
  if (diffuse || !sprite) return;
  const size = radius * 2 / sprite.discFraction;
  context.save();
  context.globalAlpha = (clear ? .98 : .82) * scene.discOpacity;
  context.drawImage(sprite.image, x - size / 2, y - size / 2, size, size);
  context.restore();
}

// A meteor is a brief decorative event in an unobstructed night sky. A
// single small light trail follows the browser timeline, behind cloud planes.
export function forecastMeteorTrack(seed, aspect = 2, starLight = 1) {
  const random = randomSource(seed ^ 0x486ab743);
  const duration = 34000 + random() * 9000;
  const frames = [];
  for (let i = 0; i < 3; i++) {
    const start = (i + .08 + random() * .48) * duration / 3;
    const flight = 540 + random() * 360;
    const dir = random() < .5 ? -1 : 1;
    const x = dir < 0 ? .73 + .11 * random() : .16 + .14 * random();
    const y = .09 + .24 * random();
    const dx = dir * (.28 + random() * .22), dy = .20 + random() * .15;
    const angle = Math.atan2(dy, dx * aspect) * 180 / Math.PI;
    for (const [phase, opacity] of [[0, 0], [.28, .9], [.6, .65], [1, 0]]) {
      const px = (x + dx * phase) / .14 * 100, py = (y + dy * phase) / .04 * 100;
      frames.push({ offset: (start + phase * flight) / duration, opacity: opacity * Math.sqrt(starLight),
        transform: 'translate3d(' + px + '%, ' + py + '%, 0) rotate(' + angle + 'deg)' });
    }
  }
  return { frames, duration };
}

function drawNightSky(context, { width, height, time }, scene, moon, starLight, nightModel) {
  const clear = scene.kind === 'clear';
  const x = width * .73, y = height * (moon ? .72 - clamp(moon.elevationDeg, 0, 85) / 85 * .54 : .44);
  const radius = height * .096;
  for (const star of scene.stars) {
    const starX = star.x * width, starY = star.y * height;
    if (moon && Math.hypot(starX - x, starY - y) < radius * 1.05) continue;
    const intensity = nightModel?.sampleForecastStarLight?.(star, time)
      ?? star.opacity * (.90 + .10 * Math.sin(star.phase + time * .82));
    const opacity = intensity * starLight;
    const starRadius = star.size * Math.max(.85, height / 84);
    if (opacity < .011 || starRadius <= 0) continue;
    const warmth = star.warmth ?? .5;
    const color = `${Math.round(207 + 43 * warmth)}, ${Math.round(226 + 8 * warmth)}, ${Math.round(255 - 39 * warmth)}`;
    if (star.opacity > .37) {
      context.fillStyle = `rgba(${color}, ${opacity * .095})`;
      context.beginPath();
      context.arc(starX, starY, starRadius * 2.45, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = `rgba(${color}, ${opacity})`;
    context.beginPath();
    context.arc(starX, starY, starRadius, 0, Math.PI * 2);
    context.fill();
  }

  if (!moon) return;
  const size = radius * 2 / moon.discFraction;
  context.save();
  context.globalAlpha = clear ? 1 : .82;
  context.drawImage(moon.image, x - size / 2, y - size / 2, size, size);
  context.restore();
}

async function createForecastMoon(doc, lunar, contextKey, position, current) {
  const [time, latitude, longitude] = contextKey.split(',').map(Number);
  if (![time, latitude, longitude].every(Number.isFinite)) return null;
  const lighting = lunar.lunarLighting(time, latitude, longitude);
  if (!lighting.valid) return null;
  const discFraction = .88;
  const frame = await lunar.renderForecastLunarFrame(doc.defaultView, lighting, lunar.maps, {
    size: 160, discFraction, screenRoll: 0, displayGrade: true,
  }, current);
  if (!frame || !current()) return null;
  const image = doc.createElement('canvas');
  image.width = frame.width;
  image.height = frame.height;
  const context = image.getContext('2d');
  if (!context) return null;
  const pixels = context.createImageData(frame.width, frame.height);
  pixels.data.set(frame.data);
  context.putImageData(pixels, 0, 0);
  return { image, discFraction, elevationDeg: position.elevationDeg, illuminatedFraction: lighting.illuminatedFraction };
}

const CLOUD_DEFORMATION_BANDS = 4;
const CLOUD_DEFORMATION_HZ = 6;
const CLOUD_DEFORMATION_LIMIT = 256;
const MAX_CLOUD_EDGE_SHIFT = .12;

function sampleCloudDeformation(puff, elapsed, cloud) {
  const deformation = puff.deformation ??= {
    edges: Array.from({ length: CLOUD_DEFORMATION_BANDS + 1 }, () => ({})),
    rasters: [],
  };
  // Cloud details evolve slowly. Reuse the deformation while the entire
  // bank continues to travel on the original, higher-rate wind clock.
  const seed = puff.morphSeed;
  // Stagger the raster work across individual clouds and across the forecast days.
  const phase = (seed >>> 16) / 65536;
  const tick = Math.floor(elapsed * CLOUD_DEFORMATION_HZ + phase);
  if (tick === deformation.tick) return deformation;
  deformation.tick = tick;
  const strength = .55 + puff.drift * .7;
  const time = Math.max(0, tick - phase) / CLOUD_DEFORMATION_HZ * (.08 + puff.drift * .095);
  const center = cloud.cloudNoise(time + 1.05, seed);
  for (const [index, edge] of deformation.edges.entries()) {
    const row = index / CLOUD_DEFORMATION_BANDS;
    edge.x = (cloud.cloudNoise(time + row * 2.1, seed) - center) * .06 * strength;
    edge.y = row - .5 + cloud.cloudNoise(time * .82 + row * 2.8, seed + 41) * Math.sin(row * Math.PI) * .047 * strength;
  }
  return deformation;
}

function cloudDeformationRaster(doc, texture, deformation) {
  const { edges, rasters, tick } = deformation;
  const index = rasters.findIndex(raster => raster.texture === texture);
  // Only the two silhouettes involved in the current crossfade can remain cached.
  const raster = index >= 0 ? rasters.splice(index, 1)[0] : rasters.length < 2
    ? { canvas: doc.createElement('canvas') }
    : rasters.shift();
  rasters.push(raster);
  if (raster.tick === tick && raster.texture === texture) return raster;

  const width = Math.min(CLOUD_DEFORMATION_LIMIT, texture.width);
  const height = Math.max(1, Math.round(width * texture.height / texture.width));
  const padding = Math.ceil(width * MAX_CLOUD_EDGE_SHIFT);
  const { canvas } = raster;
  if (canvas.width !== width + 2 * padding) canvas.width = width + 2 * padding;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.clearRect(0, 0, canvas.width, canvas.height);
  // Neighboring strips share their displaced edges so the outline and texture
  // inside it deform together. The original sprite remains available for reduced motion.
  const sourceHeight = texture.height / CLOUD_DEFORMATION_BANDS;
  for (let band = 0; band < CLOUD_DEFORMATION_BANDS; band++) {
    const first = edges[band], last = edges[band + 1];
    // Land the shared edges on the same raster row so no seam is antialiased twice.
    const top = Math.round((.5 + first.y) * height);
    const bandHeight = Math.round((.5 + last.y) * height) - top;
    if (!bandHeight) continue;
    context.save();
    context.transform(1, 0, (last.x - first.x) * width / bandHeight, 1, padding + first.x * width, top);
    context.drawImage(texture, 0, band * sourceHeight, texture.width, sourceHeight, 0, 0, width, bandHeight);
    context.restore();
  }
  Object.assign(raster, { texture, tick, paddingRatio: padding / width });
  return raster;
}

function drawCloudSprite(context, texture, maxWidth, maxHeight, opacity, deformation) {
  const aspect = texture.width / texture.height;
  const width = Math.min(maxWidth, maxHeight * aspect);
  const height = width / aspect;
  const raster = deformation && cloudDeformationRaster(context.canvas.ownerDocument, texture, deformation);
  const padding = width * (raster?.paddingRatio ?? 0);
  const paintWidth = width + 2 * padding;
  const paintHeight = raster ? paintWidth * raster.canvas.height / raster.canvas.width : height;
  context.globalAlpha = opacity;
  context.drawImage(raster?.canvas ?? texture, -paintWidth * .5, -paintHeight * .5, paintWidth, paintHeight);
}

function drawClouds(context, frame, textures, scene, cloud, gentle) {
  // Paint order is distant-to-near; the shared height model numbers bands low-to-high.
  const heightBand = index => Math.round(2 * (1 - index / Math.max(1, scene.layerCount - 1)));
  for (let band = 0; band < scene.layerCount; band += 1) {
    cloud.sampleCloudLayer(scene.flow, scene.layerSeeds[band], .35, scene.layerPoses[band], heightBand(band));
  }
  const density = .84 + scene.appearance.opacity * .16;
  for (const [index, puff] of scene.puffs.entries()) {
    const variants = textures[puff.texture];
    if (!variants?.length) continue;
    const layer = scene.layerPoses[puff.band];
    const pose = cloud.sampleCloudPuff(scene.flow, scene.layerSeeds[puff.band], index, puff.pose);
    // Both silhouettes share a motion path and keep their original aspect ratios.
    const maxWidth = frame.width * puff.width * layer.scaleX * (1 + (pose.volume - 1) * puff.drift);
    const maxHeight = frame.height * puff.height * layer.scaleY;
    // The wrap stays offscreen even at the widest point of the deformation.
    const deforms = !gentle || Boolean(puff.deformation);
    const radius = Math.hypot(maxWidth, maxHeight) * .5 + (deforms ? maxWidth * MAX_CLOUD_EDGE_SHIFT : 0);
    const marginX = radius / frame.width + .13;
    const marginY = radius / frame.height + .13;
    const band = heightBand(puff.band);
    const centerX = cloud.sampleCloudAdvection(scene.flow, puff.x, marginX, 1, band);
    const centerY = cloud.sampleCloudVerticalAdvection(scene.flow, puff.y, marginY, frame.height / frame.width, 1, band);
    const x = frame.width * (centerX + (layer.x * .13 + pose.x * .18) * puff.drift);
    const y = frame.height * (centerY + pose.y * .49 * puff.drift);
    if (x + radius < 0 || x - radius > frame.width || y + radius < 0 || y - radius > frame.height) continue;
    context.save();
    context.translate(x, y);
    context.rotate(puff.angle + pose.rotation * puff.drift);
    if (puff.flip) context.scale(-1, 1);
    const opacity = puff.opacity * density * layer.opacity;
    const deformation = gentle ? puff.deformation : sampleCloudDeformation(puff, frame.time, cloud);
    if (variants.length === 1) {
      drawCloudSprite(context, variants[0].sprite, maxWidth, maxHeight, opacity, deformation);
    } else {
      if (puff.textureStart === undefined) {
        const primary = variants.findIndex(variant => variant.name === puff.primary);
        puff.textureStart = primary >= 0 ? primary : puff.artOffset % variants.length;
      }
      const { step, blend } = cloud.sampleCloudMorph(frame.time, puff.morphSeed, puff.morph);
      const order = puff.morphSeed & 1 ? variants.length - 1 : 1;
      const current = variants[(puff.textureStart + step * order) % variants.length].sprite;
      const next = variants[(puff.textureStart + (step + 1) * order) % variants.length].sprite;
      const nextOpacity = opacity * blend;
      // Compensate for overlapping opacity so the formation keeps its core during the crossfade.
      if (blend < 1) drawCloudSprite(context, current, maxWidth, maxHeight, opacity * (1 - blend) / (1 - nextOpacity), deformation);
      if (blend > 0) drawCloudSprite(context, next, maxWidth, maxHeight, nextOpacity, deformation);
    }
    context.restore();
  }
}

function drawFogVeil(context, { width, height }, night) {
  const color = night ? '86, 109, 125' : '167, 190, 197';
  const veil = context.createLinearGradient(0, height * .42, 0, height);
  veil.addColorStop(0, `rgba(${color}, 0)`);
  veil.addColorStop(.42, `rgba(${color}, ${night ? .09 : .17})`);
  veil.addColorStop(1, `rgba(${color}, ${night ? .25 : .42})`);
  context.fillStyle = veil;
  context.fillRect(0, height * .42, width, height * .58);
}

function drawIceParticles(context, frame, scene, sprites, cssHeight, motion, gentle) {
  const { width, height } = frame;
  const scale = height / (cssHeight || height);
  const margin = 12 * scale;
  const span = width + margin * 2;
  const fallSpan = height + margin * 2;
  const delta = clamp(frame.time - scene.iceTime, 0, .4);
  const blowing = !gentle && scene.particles[0].kind === 'blizzard';
  const speed = blowing ? motion.blizzardVisual.speed : 1;
  const elapsed = delta * speed, time = frame.time * speed;
  const steps = Math.max(1, Math.ceil(elapsed * 30)), dt = elapsed / steps;
  scene.iceTime = frame.time;
  const blend = 1 - Math.exp(-delta * 3);
  for (const field of ['speedMps', 'gustExcessMps', 'cross', 'toward', 'terminalScale']) {
    scene.iceWind[field] += (scene.iceWindTarget[field] - scene.iceWind[field]) * blend;
  }
  scene.iceWind.verticalMps = scene.iceWindTarget.verticalMps;
  const pixelsPerMeter = 35 * scale;
  const random = scene.iceRandom;
  for (const particle of scene.particles) {
    const { kind, depth, variation, variant, spin } = particle;
    const hail = kind === 'hail', wet = kind === 'wet-snow';
    const velocity = scene.iceVelocity;
    const projectedScale = pixelsPerMeter * (.70 + depth * .30);
    const step = dt * projectedScale;
    for (let part = 0; part < steps; part++) {
      const now = time - elapsed + (part + .5) * dt;
      motion.samplePrecipitationVelocity(scene.iceWind, now, particle, velocity);
      velocity.crossMps *= hail ? .53 : .72;
      const nextX = particle.x + velocity.crossMps * step / span;
      const nextY = particle.y + velocity.fallMps * step / fallSpan;
      const crossedY = nextY < 0 || nextY >= 1;
      const crossedX = nextX < 0 || nextX >= 1;
      if (crossedX || crossedY) {
        // Keep the overshoot in the direction of travel. Renew the other axis only
        // after leaving the overscan, even if the wind takes a flake out sideways.
        particle.x = crossedY ? random() : wrap(nextX);
        particle.y = crossedY ? wrap(nextY) : random();
        particle.phase = random() * Math.PI * 2;
        particle.mass = random();
        if (hail) particle.hailMm = motion.hailParticleDiameter(scene.hailMm, particle.mass);
        particle.depthTravel = 0;
      } else {
        particle.x = nextX;
        particle.y = nextY;
        particle.depthTravel = clamp(particle.depthTravel + velocity.depthMps * dt * .13, -2, 2);
      }
    }

    const alpha = ease(Math.min(particle.y, 1 - particle.y, particle.x, 1 - particle.x) * 11) * (.24 + depth * .67);
    const perspective = 1 + .21 * Math.tanh(particle.depthTravel);
    const diameter = scale * perspective * (hail ? motion.hailScreenDiameter(particle.hailMm, depth)
      : kind === 'blizzard' ? (.98 + depth * depth * 2.26) * motion.blizzardGrainSize(particle.mass)
      : motion.snowSize(kind, particle.mass, particle.phase) * (.9 + .2 * variation) *
        (wet ? 2.8 + depth * depth * 4.65 : 1.45 + depth * depth * 4.1));
    const x = particle.x * span - margin;
    const spread = clamp((x - width / 2) * (perspective - 1) * .65, -margin * .45, margin * .45);
    const y = particle.y * fallSpan - margin;
    // Distant snow settles at the horizon, close flakes cross the foreground.
    const clearance = kind === 'blizzard' ? ease((.62 + depth * .58 - y / height) * 11) : 1;
    if (!clearance || !alpha) continue;
    context.save();
    context.globalAlpha = alpha * clearance;
    if (hail) {
      motion.drawHailstone(context, x + spread, y, diameter, particle.phase);
    } else {
      const sprite = sprites[variant];
      context.translate(x + spread, y);
      // The short exposure follows the current direction of travel.
      if (blowing && dt > 0) {
        const vx = velocity.crossMps, vy = velocity.fallMps;
        const streak = Math.min(.78, Math.sqrt(vx * vx + vy * vy) * projectedScale * .0023 / diameter);
        const angle = Math.atan2(vy, vx);
        context.rotate(angle);
        context.scale(1 + streak, 1 - streak * .18);
        context.rotate(-angle);
      }
      if (blowing) {
        const tumble = time * (1.1 + particle.mass * 1.6) + particle.phase;
        context.rotate(particle.phase + spin * time * 2.1 + .26 * Math.sin(tumble));
        const facing = Math.cos(tumble);
        context.scale(1, .84 + .16 * facing);
        context.globalAlpha *= .88 + .12 * facing;
      } else if (kind !== 'blizzard' && !gentle) {
        const tumble = motion.snowTumble(kind, particle.mass, particle.phase, time);
        const turn = wet ? .38 : .79;
        context.rotate(particle.phase + spin * time + turn * tumble);
        const tilt = Math.abs(tumble) * (wet ? .18 : .39);
        context.scale(1, 1 - tilt);
        context.globalAlpha *= 1 - .5 * tilt;
      } else context.rotate(particle.phase);
      if (sprite) context.drawImage(sprite, -diameter / 2, -diameter / 2, diameter, diameter);
    }
    context.restore();
  }
}

async function loadFallbackCloudArtwork(doc, cloud) {
  let fallback;
  const variants = new Set(Object.values(CLOUD_VARIANTS).flat());
  return Object.fromEntries(await Promise.all([...variants].map(async name => {
    const source = await loadImage(doc, cloud.cloudSpriteUrl(name)).catch(() => {
      if (name !== 'cumulus' && name !== 'deck') return null;
      fallback ??= loadImage(doc, CLOUD_FALLBACK).catch(() => null);
      return fallback;
    });
    return [name, source];
  })));
}

/** Reuse the procedural field for every visible small perspective view. */
// Use the original flake textures, ground and gust integrator in the worker.
// Only the clock and surface owner differ from the main-thread fallback.
export async function createIceTilePainter(context, options) {
  const { particles, kind, seed, cssHeight, wind, night, visibility, rate, time } = options;
  const { width, height } = context.canvas;
  const motion = await import(new URL(`./weather-precipitation-motion.js${ASSET_VERSION}`, import.meta.url).href);
  const scene = { particles, iceVelocity: {}, iceTime: time, iceWind: { ...wind }, iceWindTarget: wind,
    iceRandom: randomSource(seed) };
  const sprites = (kind === 'blizzard' ? motion.blizzardFlakes : motion.dryFlakes).map(shape => {
    const canvas = new globalThis.OffscreenCanvas(40, 40);
    motion.paintSnowflake(canvas.getContext('2d'), shape, 20, 20, 40);
    return canvas;
  });
  let ground;
  if (kind === 'blizzard') {
    const snow = await motion.loadSnowfield();
    const depth = snow.snowObscuration(visibility, rate, wind);
    ground = snow.createSnowfield(null, width, height, night, seed, depth, wind.cross);
  }
  return elapsed => {
    context.clearRect(0, 0, width, height);
    ground?.paint(context, time + elapsed, scene.iceWind, false, motion.blizzardVisual.speed);
    drawIceParticles(context, { width, height, time: time + elapsed }, scene, sprites, cssHeight, motion, false);
  };
}

export async function createForecastTileRenderer(doc, onArtworkReady, mountIce) {
  const proceduralClouds = import(new URL(`./weather-procedural-clouds.js${ASSET_VERSION}`, import.meta.url).href)
    .then(module => ({
      painter: module.getProceduralCloudPainter(doc),
      light: module.proceduralCloudLight,
      compositor: module.createCloudCompositor,
    }))
    .catch(() => null);
  const sunArtwork = loadImage(doc, SUN_ASSET).then(image => ({ image, discFraction: 196 / 448 })).catch(() =>
    loadImage(doc, SUN_FALLBACK).then(image => ({ image, discFraction: .34 })).catch(() => null));
  const [procedural, lightning, nightModel, astronomy, cloud, motion] = await Promise.all([
    proceduralClouds,
    import(new URL(`./weather-forecast-lightning.js${ASSET_VERSION}`, import.meta.url).href).catch(() => null),
    import(new URL(`./weather-forecast-night.js${ASSET_VERSION}`, import.meta.url).href).catch(() => null),
    import(new URL(`./weather-solar-time.js${ASSET_VERSION}`, import.meta.url).href).catch(() => null),
    import(new URL(`./weather-cloud-motion.js${ASSET_VERSION}`, import.meta.url).href),
    import(new URL(`./weather-precipitation-motion.js${ASSET_VERSION}`, import.meta.url).href),
  ]);
  const cloudPainter = procedural?.painter;
  // Lightning and meteors follow the actual device preference even when
  // the weather field keeps moving.
  const reduceEffects = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
  const queuedClouds = typeof cloudPainter?.schedule === 'function' && typeof cloudPainter?.cancel === 'function';
  let disposed = false, snowfield, snowLoading;
  let sun = queuedClouds ? null : await sunArtwork;
  if (queuedClouds) void sunArtwork.then(artwork => {
    if (disposed || !artwork) return;
    sun = artwork;
    onArtworkReady?.();
  });
  // Raster artwork stays dormant unless the shared renderer failed to load.
  const cloudSources = cloudPainter ? null : await loadFallbackCloudArtwork(doc, cloud);
  const textures = new Map(), scenes = new WeakMap(), contexts = new WeakMap();
  let drySnowSprites, wetSnowSprites, blizzardSprites;
  let lunar, lunarLoad;
  const queuedCanvases = new Map();
  const nativeTiles = new Set();
  const meteors = new Map();

  function removeMeteor(canvas) {
    const trail = meteors.get(canvas);
    if (!trail) return;
    trail.flight.cancel();
    trail.node.remove();
    meteors.delete(canvas);
  }

  function syncMeteor(canvas, scene, native) {
    if (!canvas.parentElement || !canvas.animate || !(scene.starLight > .04)) {
      removeMeteor(canvas);
      return;
    }
    const aspect = canvas.width / canvas.height;
    let trail = meteors.get(canvas);
    if (trail && (aspect !== trail.aspect || trail.light !== scene.starLight)) {
      removeMeteor(canvas);
      trail = null;
    }
    if (!trail) {
      const node = doc.createElement('i');
      node.setAttribute('aria-hidden', 'true');
      node.setAttribute('data-forecast-meteor', '');
      node.style.cssText = 'position:absolute;inset:0 auto auto 0;width:14%;height:4%;z-index:0;pointer-events:none;opacity:0;' +
        'background:radial-gradient(ellipse 9% 42% at 91% 50%,#fff,#dff4ff88 45%,transparent),' +
        'linear-gradient(90deg,transparent,#badfff88 82%,#fff 91%,transparent 96%) 0 50%/100% 24% no-repeat';
      const { frames, duration } = forecastMeteorTrack(scene.seed, aspect, scene.starLight);
      try {
        const flight = node.animate(frames, { duration, iterations: Infinity, easing: 'linear' });
        trail = { node, flight, light: scene.starLight, aspect };
      } catch { return; }
      meteors.set(canvas, trail);
    }
    const parent = native ? scene.cloudLayer.compositor.viewport : canvas.parentElement;
    if (trail.node.parentNode !== parent) {
      if (native) scene.skyBuffer.after(trail.node);
      else canvas.after(trail.node);
    }
  }

  const iceFields = new Map();
  function stopIce(canvas) {
    iceFields.get(canvas)?.field.dispose();
    iceFields.delete(canvas);
  }

  function syncIce(canvas, scene, tile, time, foreground) {
    const kind = scene.particles[0].kind;
    // Wet flakes use decoded image assets and hail uses a separate texture atlas.
    if (!mountIce || scene.localIce || kind === 'wet-snow' || kind === 'hail') return false;
    const { visibilityKm: visibility, precipitationRate: rate, cssHeight } = tile;
    const current = iceFields.get(canvas);
    const wind = scene.iceWindTarget;
    if (current?.wind === wind && current.visibility === visibility &&
        canvas.width === current.width && canvas.height === current.height) return current.ready;
    stopIce(canvas);
    const record = { wind, visibility, width: canvas.width, height: canvas.height, ready: false };
    const field = mountIce(canvas, {
      particles: scene.particles, kind, cssHeight, wind, visibility, rate, time,
      night: scene.period === 'night', seed: scene.seed,
    }, () => {
      record.ready = true;
      foreground.clearRect(0, 0, canvas.width, canvas.height);
    }, () => {
      if (iceFields.get(canvas) !== record) return;
      iceFields.delete(canvas);
      scene.localIce = true;
      onArtworkReady?.();
    });
    if (!field) { scene.localIce = true; return false; }
    record.field = field;
    iceFields.set(canvas, record);
    field.play(true);
    return false;
  }

  function cancelCloudJob(canvas, preserveFrame = false) {
    stopIce(canvas);
    removeMeteor(canvas);
    queuedCanvases.delete(canvas);
    cloudPainter?.cancel?.(canvas);
    const layer = scenes.get(canvas)?.cloudLayer;
    if (layer && !layer.ready) layer.paintedAt = undefined;
    if (preserveFrame && layer?.ready && layer.compositor && layer.canvas.dataset.weatherCloudPlayback === 'native') {
      if (!layer.paused) layer.compositor.pause();
      layer.paused = true;
      return;
    }
    if (nativeTiles.delete(canvas)) {
      layer.paused = false;
      layer.compositor.reset();
      layer.compositor.viewport.remove();
      layer.compositor = null;
      layer.ready = false;
      layer.paintedAt = undefined;
      layer.dirty = true;
    }
  }

  // Keep the original React canvas as the sizing anchor. Place the existing
  // sky buffer and both cloud planes inside ONE opacity group beneath rain.
  // The React canvas stays above them for fog, snow, hail and lightning.
  function showTilePlanes(canvas, scene, foreground) {
    const layer = scene.cloudLayer;
    if (!layer.compositor || !layer.ready || layer.canvas.dataset.weatherCloudPlayback !== 'native') {
      layer.compositor?.viewport.remove();
      return false;
    }
    const { viewport } = layer.compositor;
    if (viewport.parentNode !== canvas.parentNode) {
      viewport.dataset.forecastCloudPlanes = '';
      viewport.style.cssText += ';inset:0;z-index:0;contain:strict;opacity:.8';
      canvas.before(viewport);
      foreground.clearRect(0, 0, canvas.width, canvas.height);
      if (scene.kind === 'fog') drawFogVeil(foreground, canvas, scene.period === 'night');
    }
    if (snowfield && scene.particles[0]?.kind === 'blizzard' && !viewport.style.transform) {
      viewport.style.transform = 'translateY(-17%)';
    }
    return true;
  }

  function sameForecast(scene, tile) {
    return scene && scene.kind === tile.kind && scene.period === tile.period && scene.seed === tile.seed &&
      scene.reportedCover === tile.cover && scene.reportedLayers === (tile.cloudLayersKey ?? tile.cloudLayers) &&
      scene.reportedWindLayers === (tile.cloudWindLayersKey ?? tile.cloudWindLayers) &&
      scene.hailMm === tile.hailMm && scene.precipitationRate === tile.precipitationRate &&
      scene.precipitationForm === tile.precipitationForm;
  }

  function queueCloudLayer(tile, scene, light, gentle, cloudSeconds) {
    const { canvas } = tile;
    const { width, height } = canvas;
    // A solid deck is already the whole frame. Rain lives above this canvas.
    // Fog, ice and lightning still need an independent sky for compositing.
    const separate = !scene.particles.length && scene.kind !== 'fog' && scene.kind !== 'storm';
    const canCompose = canvas.parentElement && canvas.before && procedural.compositor;
    const direct = !canCompose && scene.appearance.stratus === 1 && separate;
    const layer = scene.cloudLayer ??= { canvas: direct ? canvas : doc.createElement('canvas'), ready: false };
    if (layer.paused) {
      if (layer.light !== light || layer.width !== width || layer.height !== height) cancelCloudJob(canvas);
      else {
        layer.compositor.resume();
        layer.paused = false;
      }
    }
    const buffer = layer.canvas;
    if (layer.width !== width || layer.height !== height) {
      cancelCloudJob(canvas);
      layer.width = width;
      layer.height = height;
      if (buffer !== canvas) {
        buffer.width = width;
        buffer.height = height;
      }
      layer.ready = false;
      layer.paintedAt = undefined;
    }
    // Pair each sample with its own rAF time, including time spent in the paint queue.
    const requestedAt = tile.lastCloudTick ?? doc.defaultView?.performance?.now();
    let pending = queuedCanvases.get(canvas);
    if (pending?.gentle && (!gentle || pending.light !== light)) {
      cancelCloudJob(canvas);
      pending = null;
    }
    if (pending) {
      // Retain one queue slot until the first worker result is delivered.
      // Other tiles and the visible header must not wait behind repeated polls.
      if (pending.retryAt === null) {
        Object.assign(pending, { tile, light, gentle, cloudSeconds, requestedAt });
        return;
      }
      if (pending.gentle || cloudSeconds < pending.retryAt) return;
    }
    // Only throttle texture generation when the compositor already moves
    // the layer independently. Preserve the cadence of the Canvas fallback.
    const budget = layer.compositor && buffer.dataset.weatherCloudPlayback === 'native' && tile.performanceMode;
    const paintInterval = budget === 'fast' ? .65 : budget === 'balanced' ? .4 :
      buffer.dataset.weatherCloudEngine === 'profile' ? PROFILE_SKY_PAINT_SECONDS : PROCEDURAL_SKY_PAINT_SECONDS;
    // A settled static request includes a failed local fallback. Do not retry
    // it on every precipitation tick or on completion of a neighbouring tile.
    if (layer.light === light && layer.paintedAt !== undefined &&
        (gentle || (layer.ready && cloudSeconds - layer.paintedAt < paintInterval))) return;
    const wasConnected = canvas.isConnected;
    const latest = Object.assign(pending ?? {}, { tile, light, gentle, cloudSeconds, requestedAt, retryAt: null });
    queuedCanvases.set(canvas, latest);
    // A tile can receive another forecast between job dispatch and the
    // worker's reply, before the next animation frame resets its scene.
    const current = () => !disposed && !doc.hidden && scenes.get(canvas) === scene &&
      (!wasConnected || canvas.isConnected) && latest.tile.visible !== false &&
      canvas.width === width && canvas.height === height &&
      latest.tile.lunarContext === scene.astronomyKey && sameForecast(scene, latest.tile);
    cloudPainter.schedule(canvas, () => {
      if (queuedCanvases.get(canvas) !== latest) return;
      queuedCanvases.delete(canvas);
      if (!current()) return;
      layer.paintedAt = latest.cloudSeconds;
      if (!latest.gentle) {
        cloud.advanceCloudLayerFlow(scene.flow, latest.cloudSeconds - scene.firstCloudFrame,
          latest.tile.cloudWindLayers, { continuous: true, surfaceSpeed: latest.tile.cloudSurfaceSpeed ?? latest.tile.windSpeed, appearance: scene.appearance });
      }
      const context = buffer.getContext('2d', { alpha: true });
      if (!context) return;
      // Native-size samples need only bilinear filtering for subpixel transport.
      const wasReady = layer.ready;
      try {
        if (canCompose && !latest.gentle && !layer.compositor && !layer.unsupported) {
          layer.compositor = procedural.compositor(buffer, context, scene.appearance.stratus === 1, scene.skyBuffer);
          if (layer.compositor) nativeTiles.add(canvas);
          else layer.unsupported = true;
        }
        const options = {
          appearance: scene.appearance, seed: scene.cloudSeed, time: scene.flow.elapsed,
          tracks: scene.flow.windTracks, extraMixing: scene.flow.extraMixing, light: latest.light, variant: 'tile',
          projectionScale: TILE_CLOUD_PROJECTION, preview: !wasReady || latest.gentle, replace: true,
          compositor: layer.compositor, requestedAt: latest.requestedAt, budget: latest.tile.performanceMode,
        };
        if (options.preview && cloudPainter.prepare) {
          latest.retryAt = latest.cloudSeconds + FIRST_CLOUD_RETRY_SECONDS;
          queuedCanvases.set(canvas, latest);
          // A static sky has no next animation tick. After worker and
          // cooperative rendering fail, try the local path exactly once.
          const finish = prepared => {
            if (queuedCanvases.get(canvas) !== latest) return;
            queuedCanvases.delete(canvas);
            if (!current()) return;
            try { layer.ready = prepared || Boolean(cloudPainter.paint(context, width, height, options)); }
            catch { layer.ready = false; }
            layer.light = latest.light;
            layer.dirty = true;
            // The worker has already painted the native planes. Mount them
            // now instead of presenting the bare sky for one more slow frame.
            if (layer.ready && !scene.particles.length && scene.kind !== 'storm' &&
                layer.compositor && showTilePlanes(canvas, scene, contexts.get(canvas))) {
              canvas.toggleAttribute('data-forecast-cloud-ready', true);
            } else if (layer.ready) onArtworkReady?.();
          };
          if (cloudPainter.prepare(canvas, context, width, height, options, () => finish(true),
            latest.gentle ? () => finish(false) : undefined)) return;
          queuedCanvases.delete(canvas);
        }
        layer.ready = Boolean(cloudPainter.paint(context, width, height, options));
      } catch {
        queuedCanvases.delete(canvas);
        layer.ready = false;
      }
      layer.light = latest.light;
      layer.dirty = true;
      // A stopped reduced-motion surface and an initial/failing cloud frame
      // need one foreground repaint to present the new result, not a new loop.
      if (wasReady !== layer.ready || (latest.gentle && layer.ready)) onArtworkReady?.();
    }, { firstFrame: !layer.ready, workerPreview: true });
  }

  function createFlakeSprite(shape) {
    const sprite = doc.createElement('canvas');
    sprite.width = sprite.height = 40;
    const ctx = sprite.getContext('2d');
    if (ctx) motion.paintSnowflake(ctx, shape, 20, 20, 40);
    return sprite;
  }

  function snowSprites(kind) {
    if (kind === 'blizzard') return blizzardSprites ??= motion.blizzardFlakes.map(createFlakeSprite);
    if (kind !== 'wet-snow') return drySnowSprites ??= motion.dryFlakes.map(createFlakeSprite);
    if (!wetSnowSprites) {
      wetSnowSprites = WET_SNOW_SPRITE_PATHS.map((_, index) => createWetSnowFallback(doc, index));
      Promise.all(WET_SNOW_SPRITE_PATHS.map(path => loadImage(doc, path).catch(() => null))).then(images => {
        if (disposed || !images.some(Boolean)) return;
        wetSnowSprites = images.map((image, index) => image ?? wetSnowSprites[index]);
        onArtworkReady?.();
      }).catch(() => { /* Keep the pre-rendered aggregate sprites. */ });
    }
    return wetSnowSprites;
  }

  function getMoon(tile, scene, position) {
    if (!nightModel?.isForecastMoonAboveHorizon(position)) return null;
    if (!lunarLoad) {
      lunarLoad = Promise.all([
        import(new URL(`./header-weather-moon-scene.js${ASSET_VERSION}`, import.meta.url).href),
        import(new URL(`./weather-lunar-time.js${ASSET_VERSION}`, import.meta.url).href),
      ]).then(async ([surface, orbit]) => {
        const maps = await surface.sharedLunarMaps();
        if (disposed) return;
        lunar = { maps, renderForecastLunarFrame: surface.renderForecastLunarFrame, lunarLighting: orbit.lunarLighting };
        onArtworkReady?.();
      }).catch(() => { /* Keep the night sky and clouds if lunar maps are unavailable. */ });
    }
    if (!lunar || !tile.lunarContext) return null;
    const key = tile.lunarContext;
    if (scene.lunarContext !== key) {
      scene.moon = null;
      scene.lunarContext = key;
      const ticket = scene.moonTicket = Symbol();
      const current = () => !disposed && !doc.hidden && scenes.get(tile.canvas) === scene &&
        scene.moonTicket === ticket && scene.astronomyKey === key && tile.lunarContext === key;
      createForecastMoon(doc, lunar, key, position, current).then(moon => {
        if (!current()) {
          if (scene.moonTicket === ticket) {
            scene.lunarContext = undefined;
            scene.skyReady = false;
          }
          return;
        }
        if (!moon) return;
        scene.moon = moon;
        scene.skyReady = false;
        onArtworkReady?.();
      }).catch(() => { /* Keep stars and clouds if this lunar surface failed. */ });
    }
    return scene.moon;
  }

  return {
    usesCloudPaintQueue: queuedClouds,
    hasIceField: canvas => iceFields.get(canvas)?.ready === true,
    advanceClouds(canvas, now, seconds) {
      const changed = cloudPainter?.advance?.(canvas, now);
      const scene = scenes.get(canvas);
      if (changed && scene?.cloudLayer) scene.cloudLayer.dirty = true;
      return changed || (scene?.kind === 'storm' && (scene.flash ||
        !reduceEffects?.matches && lightning?.forecastLightningAt?.(seconds - scene.firstCloudFrame, scene.seed)));
    },
    cancelCloudJob,
    resetSurface(canvas) {
      cancelCloudJob(canvas);
      contexts.delete(canvas);
      scenes.delete(canvas);
      canvas.removeAttribute('data-forecast-cloud-ready');
    },
    render(tile, timeSeconds, gentle = false, paintSky = true, cloudSeconds = timeSeconds) {
      const { canvas, kind, period, windSpeed, windDirection, windGust, verticalWindMps, surfacePressure, temperatureC, cssHeight } = tile;
      const style = SKY_PALETTES[kind];
      if (disposed || !style || !canvas.width || !canvas.height || !Number.isFinite(timeSeconds)) return false;
      const night = period === 'night';
      const palette = night ? NIGHT_PALETTES[kind] : style;
      let context = contexts.get(canvas);
      if (!context) {
        context = canvas.getContext('2d', { alpha: true });
        if (!context) return false;
        contexts.set(canvas, context);
      }
      if (context.isContextLost?.()) return false;
      let scene = scenes.get(canvas);
      if (!sameForecast(scene, tile)) {
        const previous = scene;
        cancelCloudJob(canvas);
        canvas.removeAttribute('data-forecast-cloud-ready');
        scene = createScene(tile, style, timeSeconds, cloud, nightModel, !cloudPainter, motion);
        scene.firstCloudFrame = cloudSeconds;
        if (previous?.kind === kind && previous.seed === tile.seed) {
          scene.flow = previous.flow;
          scene.firstCloudFrame = previous.firstCloudFrame;
          if (previous.precipitationForm === tile.precipitationForm) {
            for (let i = 0; i < Math.min(previous.particles.length, scene.particles.length); i++) {
              const { x, y, depthTravel } = previous.particles[i];
              Object.assign(scene.particles[i], { x, y, depthTravel });
            }
            scene.iceWind = previous.iceWind;
          }
        }
        scenes.set(canvas, scene);
      }

      const { width, height } = canvas;
      const foreground = context;
      const proceduralSky = cloudPainter && !scene.appearance.clearSky;
      const asynchronousSky = queuedClouds && proceduralSky;
      let repaint = true;
      if (scene.particles.length || proceduralSky) {
        // The costly sky has its own cadence. Ice, lightning and glass remain on the foreground clock.
        scene.skyBuffer ??= doc.createElement('canvas');
        const background = scene.skyBuffer;
        const resized = background.width !== width || background.height !== height;
        if (resized) {
          background.width = width;
          background.height = height;
        }
        const buffered = background.getContext('2d');
        if (buffered?.isContextLost?.()) return false;
        if (buffered) {
          context = buffered;
          const moonChanged = night && scene.stars.length > 0 && scene.paintedLunar !== lunar;
          const sunChanged = !night && (style.sun || kind === 'cloudy') && scene.paintedSun !== sun;
          const mustPaint = resized || !scene.skyReady || scene.astronomyKey !== tile.lunarContext || moonChanged || sunChanged;
          const due = !proceduralSky || (!gentle && cloudSeconds - scene.lastProceduralSkyPaint >= PROCEDURAL_SKY_PAINT_SECONDS);
          // Keep the stagger from each tile's first paint and catch up from wall time on the next sample.
          // A complete stratus layer hides the buffer. Keep it valid for
          // changes of size, location and light, but skip hidden animation.
          const covered = asynchronousSky && scene.cloudLayer?.ready && scene.appearance.stratus === 1;
          // The two overcast gradients are static. Only the clouds above them evolve.
          const staticSky = asynchronousSky && kind === 'overcast';
          repaint = mustPaint || (paintSky && due && !covered && !staticSky);
        }
      }
      if (repaint) {
        if (!gentle) {
          cloud.advanceCloudLayerFlow(scene.flow, cloudSeconds - scene.firstCloudFrame, tile.cloudWindLayers,
            { continuous: true, surfaceSpeed: tile.cloudSurfaceSpeed ?? windSpeed, appearance: scene.appearance });
        }
        const frame = { width, height, time: scene.flow.elapsed };
        context.clearRect(0, 0, width, height);
        context.imageSmoothingQuality = 'high';
        if (scene.astronomyKey !== tile.lunarContext) {
          if (scene.cloudLayer) cancelCloudJob(canvas);
          scene.astronomyKey = tile.lunarContext;
          const coordinates = tile.lunarContext?.split(',').map(Number) ?? [];
          const valid = coordinates.length === 3 && coordinates.every(Number.isFinite);
          // Keep the cloud field stable across refreshes but distinct by place and period.
          scene.cloudSeed = valid ? cloud.cloudSeed([scene.seed, coordinates[1], coordinates[2], Number(night)]) : scene.seed;
          scene.sunPosition = valid ? astronomy?.solarPosition(...coordinates) : undefined;
          scene.moonPosition = valid ? astronomy?.moonPosition(...coordinates) : undefined;
          scene.twilight = astronomy?.solarTwilight(scene.sunPosition, {
            mode: kind, starCloudCover: scene.appearance.coverage / 100,
            lowCloudCover: scene.appearance.bandCoverage?.[0], visibilityKm: tile.visibilityKm,
          });
          scene.cloudLight = undefined;
        }
        atmosphere(context, frame, palette, scene);
        const glow = scene.twilight;
        if (glow) {
          context.save();
          context.scale(width, height * .52);
          const x = glow.x, y = .84 / .52;
          const afterglow = context.createRadialGradient(x, y, 0, x, y, .72);
          afterglow.addColorStop(0, `rgba(255,222,143,${glow.strength})`);
          afterglow.addColorStop(.38, `rgba(255,${Math.round(155 - glow.evening * 44)},93,${glow.strength * .74})`);
          afterglow.addColorStop(1, 'rgba(255,110,93,0)');
          context.fillStyle = afterglow;
          context.fillRect(0, 0, 1, 1 / .52);
          context.restore();
        }
        if (night && scene.stars.length) {
          const moon = getMoon(tile, scene, scene.moonPosition);
          const starLight = nightModel?.resolveForecastNightStarOpacity({
            kind, cover: tile.cover, visibilityKm: tile.visibilityKm,
            sunElevationDeg: scene.sunPosition?.elevationDeg,
            moonElevationDeg: scene.moonPosition?.elevationDeg,
            moonIlluminatedFraction: moon?.illuminatedFraction,
          }) ?? (kind === 'clear' ? .8 : .42);
          scene.starLight = starLight;
          drawNightSky(context, frame, scene, moon, starLight, nightModel);
        }
        if (!night && (style.sun || kind === 'cloudy')) {
          scene.discOpacity = scene.sunPosition ? astronomy.solarDiscOpacity(scene.sunPosition.elevationDeg) : 1;
          if (scene.discOpacity > 0) drawSun(context, frame, sun, scene);
        }
        if (proceduralSky && !asynchronousSky) {
          scene.cloudLight ??= procedural.light(scene.sunPosition, scene.moonPosition, night, scene.twilight);
          context.save();
          try {
            cloudPainter.paint(context, width, height, {
              appearance: scene.appearance, seed: scene.cloudSeed, time: frame.time,
              tracks: scene.flow.windTracks, extraMixing: scene.flow.extraMixing, light: scene.cloudLight, variant: 'tile',
              projectionScale: TILE_CLOUD_PROJECTION,
            });
          } catch { /* Keep the atmosphere, celestial art and precipitation visible. */ }
          finally { context.restore(); }
        } else if (scene.puffs.length) {
          const key = night ? `night:${kind}` : kind;
          if (!textures.has(key)) textures.set(key, { families: {}, sprites: {} });
          const { families, sprites } = textures.get(key);
          for (const texture of scene.cloudArtwork) {
            families[texture] ??= CLOUD_VARIANTS[texture].filter(name => cloudSources[name]).map(name => {
              sprites[name] ??= tintTexture(doc, cloudSources[name], palette.tint, palette.shade, CLOUD_TEXTURE_LIMIT);
              return { name, sprite: sprites[name] };
            });
          }
          drawClouds(context, frame, families, scene, cloud, gentle);
        }
        if (kind === 'fog' && !asynchronousSky) drawFogVeil(context, frame, night);
        scene.skyReady = true;
        scene.paintedLunar = lunar;
        scene.paintedSun = sun;
        if (proceduralSky) scene.lastProceduralSkyPaint = cloudSeconds;
      }
      let native = false;
      if (asynchronousSky) {
        scene.cloudLight ??= procedural.light(scene.sunPosition, scene.moonPosition, night, scene.twilight);
        queueCloudLayer(tile, scene, scene.cloudLight, gentle, cloudSeconds);
        native = showTilePlanes(canvas, scene, foreground);
      }
      if (night && !gentle && !reduceEffects?.matches && scene.stars.length) syncMeteor(canvas, scene, native);
      else if (meteors.has(canvas)) removeMeteor(canvas);
      if ((!native || gentle) && iceFields.has(canvas)) stopIce(canvas);
      if (native) {
        if (!canvas.hasAttribute('data-forecast-cloud-ready')) canvas.setAttribute('data-forecast-cloud-ready', '');
        if (!scene.particles.length && (kind !== 'storm' || (!scene.flash &&
          (reduceEffects?.matches || !lightning?.forecastLightningAt?.(cloudSeconds - scene.firstCloudFrame, scene.seed))))) return true;
        foreground.clearRect(0, 0, width, height);
        context = foreground;
      } else if (asynchronousSky) {
        // Keep requesting fresh volumes, but do not copy identical sky and
        // cloud buffers while waiting for the worker. Rain has its own layer.
        if (!repaint && !scene.cloudLayer.dirty && !scene.particles.length && kind !== 'storm' && kind !== 'fog') return true;
        scene.cloudLayer.dirty = false;
      }
      const cloudsReady = asynchronousSky && scene.cloudLayer.ready;
      // Lift the whole sky without distorting cloud silhouettes. The snowfield
      // fully covers the lower edge of the translated buffer.
      const skyY = snowfield && scene.particles[0]?.kind === 'blizzard' ? -Math.round(height * .17) : 0;
      if (context !== foreground) {
        context = foreground;
        if (!cloudsReady || scene.appearance.stratus !== 1) {
          context.clearRect(0, 0, width, height);
          context.drawImage(scene.skyBuffer, 0, skyY);
        }
      }
      if (asynchronousSky && !native) {
        if (cloudsReady && scene.cloudLayer.canvas !== canvas) context.drawImage(scene.cloudLayer.canvas, 0, skyY);
        canvas.toggleAttribute('data-forecast-cloud-ready', scene.cloudLayer.ready);
        if (kind === 'fog') drawFogVeil(context, { width, height }, night);
      }
      if (kind === 'storm') {
        const lightningTime = cloudSeconds - scene.firstCloudFrame;
        scene.flash = !gentle && !reduceEffects?.matches &&
          lightning?.drawForecastLightning(context, { width, height, time: lightningTime }, scene.seed);
      }
      if (scene.particles.length) {
        if (!scene.iceWindTarget || scene.windSpeed !== windSpeed || scene.windDirection !== windDirection ||
          scene.windGust !== windGust || scene.verticalWindMps !== verticalWindMps ||
            scene.surfacePressure !== surfacePressure || scene.temperatureC !== temperatureC) {
          scene.windSpeed = windSpeed;
          scene.windDirection = windDirection;
          scene.windGust = windGust;
          scene.verticalWindMps = verticalWindMps;
          scene.surfacePressure = surfacePressure;
          scene.temperatureC = temperatureC;
          scene.iceWindTarget = motion.normalizePrecipitationWind({
            speedKph: windSpeed, directionDegrees: windDirection, gustKph: windGust, verticalMps: verticalWindMps,
            surfacePressure, temperatureC,
          });
        }
        const iceKind = scene.particles[0].kind;
        if (native && !gentle && kind !== 'storm' && syncIce(canvas, scene, tile, timeSeconds, foreground)) return true;
        const sprites = iceKind === 'hail' ? null : snowSprites(iceKind);
        scene.iceWind ??= { ...scene.iceWindTarget };
        if (iceKind === 'blizzard') {
          snowLoading ??= motion.loadSnowfield().then(module => {
            if (disposed) return;
            snowfield = module;
            onArtworkReady?.();
          }).catch(() => { /* Keep the particles if the decorative layer is unavailable. */ });
          if (snowfield) {
            const wind = scene.iceWindTarget;
            const depth = snowfield.snowObscuration(tile.visibilityKm, tile.precipitationRate, wind);
            if (scene.ground?.width !== width || scene.ground?.height !== height ||
                scene.ground.depth !== depth || scene.ground.crosswind !== wind.cross) {
              scene.ground = snowfield.createSnowfield(doc, width, height, night, scene.seed, depth, wind.cross);
            }
            scene.ground.paint(context, timeSeconds, scene.iceWind, gentle, motion.blizzardVisual.speed);
          }
        }
        drawIceParticles(context, { width, height, time: timeSeconds }, scene, sprites, cssHeight, motion, gentle);
      }
      return true;
    },
    dispose() {
      disposed = true;
      for (const canvas of iceFields.keys()) stopIce(canvas);
      for (const canvas of queuedCanvases.keys()) cancelCloudJob(canvas);
      for (const canvas of nativeTiles) cancelCloudJob(canvas);
      for (const canvas of meteors.keys()) removeMeteor(canvas);
      textures.clear();
    },
  };
}

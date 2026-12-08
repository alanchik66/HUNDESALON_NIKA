const ASSET_VERSION = new URL(import.meta.url).search;
const CLOUD_FALLBACK = '/assets/images/weather/cloud-9225a9f1.png';
const CLOUD_ASSETS = {
  cumulus: '/assets/images/weather/cloud-cumulus-hd.webp',
  deck: '/assets/images/weather/cloud-deck-hd.webp',
};
const SUN_ASSET = '/assets/images/weather/forecast-sun.png';
const SUN_FALLBACK = '/assets/images/weather/sun-recovery-poster.png';
const CLOUD_TEXTURE_LIMIT = 640;
const SKY_PALETTES = {
  clear:          { code: 1000, cover: 0,   sky: '66, 116, 153', sun: true },
  'partly-cloudy': { code: 1003, cover: 42,  tint: '#afc6ce', shade: .25, sky: '68, 115, 150', sun: true },
  cloudy:         { code: 1006, cover: 73,  tint: '#a2aeb9', shade: .31, sky: '89, 109, 128' },
  overcast:       { code: 1009, cover: 96,  tint: '#718392', shade: .52, sky: '151, 162, 169' },
  rain:           { code: 1183, cover: 87,  tint: '#596d82', shade: .59, sky: '51, 79, 104', particles: 'rain' },
  fog:            { code: 1135, cover: 76,  tint: '#a9bdc1', shade: .48, sky: '112, 137, 143' },
  snow:           { code: 1213, cover: 82,  tint: '#a1b6ca', shade: .35, sky: '92, 123, 153', particles: 'snow' },
  storm:          { code: 1273, cover: 96,  tint: '#4d596f', shade: .67, sky: '64, 71, 103', particles: 'rain' },
};
const NIGHT_PALETTES = {
  clear:          { sky: '33, 48, 80' },
  'partly-cloudy': { tint: '#3e536d', shade: .80, sky: '35, 54, 80' },
  cloudy:         { tint: '#405063', shade: .82, sky: '33, 45, 59' },
  overcast:       { tint: '#364759', shade: .85, sky: '49, 64, 81' },
  rain:           { tint: '#324b61', shade: .84, sky: '32, 48, 64' },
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
  overcast: [
    { texture: 'deck', centers: [.44], y: .18, width: 1.43, height: .66, opacity: .63, drift: .19 },
    { texture: 'deck', centers: [.61], y: .48, width: 1.34, height: .68, opacity: .76, drift: .42 },
    { texture: 'cumulus', centers: [.15, .95], y: .70, width: .68, height: .39, opacity: .49, drift: .67 },
  ],
  rain: [
    { texture: 'deck', centers: [.51], y: .20, width: 1.62, height: .91, opacity: .75, drift: .21 },
    { texture: 'cumulus', centers: [.22, .98], y: .40, width: .94, height: .86, opacity: .68, drift: .38 },
    { texture: 'deck', centers: [.58], y: .59, width: 1.85, height: 1.02, opacity: .89, drift: .50 },
  ],
  fog: [
    { texture: 'deck', centers: [.52], y: .69, width: 1.57, height: .58, opacity: .24, drift: .17 },
    { texture: 'deck', centers: [.63], y: .94, width: 1.96, height: .64, opacity: .28, drift: .40 },
  ],
  snow: [
    { texture: 'deck', centers: [.53], y: .25, width: 1.56, height: .86, opacity: .67, drift: .15 },
    { texture: 'deck', centers: [.63], y: .60, width: 1.81, height: 1.05, opacity: .79, drift: .31 },
  ],
  storm: [
    { texture: 'deck', centers: [.50], y: .18, width: 1.72, height: .94, opacity: .90, drift: .21 },
    { texture: 'cumulus', centers: [.29, .97], y: .37, width: 1.00, height: .90, opacity: .88, drift: .40 },
    { texture: 'deck', centers: [.59], y: .67, width: 1.96, height: 1.12, opacity: .94, drift: .56 },
  ],
};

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

function createStars(seed, clear) {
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
    image.src = new URL(path + ASSET_VERSION, import.meta.url).href;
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

function createSnowSprite(doc) {
  const sprite = doc.createElement('canvas');
  sprite.width = 32;
  sprite.height = 32;
  const context = sprite.getContext('2d');
  if (!context) return null;
  const flake = context.createRadialGradient(15, 15, 1, 16, 16, 15);
  flake.addColorStop(0, 'rgba(247, 252, 255, .95)');
  flake.addColorStop(.36, 'rgba(220, 237, 247, .65)');
  flake.addColorStop(1, 'rgba(217, 238, 246, 0)');
  context.fillStyle = flake;
  context.fillRect(0, 0, 32, 32);
  context.strokeStyle = 'rgba(239, 248, 255, .72)';
  context.lineWidth = 1.25;
  context.beginPath();
  for (let ray = 0; ray < 6; ray += 1) {
    const angle = ray * Math.PI / 3;
    context.moveTo(16, 16);
    context.lineTo(16 + Math.cos(angle) * 11, 16 + Math.sin(angle) * 11);
  }
  context.stroke();
  return sprite;
}

function createScene(tile, style, time, cloud) {
  const random = randomSource(tile.seed);
  const cover = Number.isFinite(tile.cover) ? clamp(tile.cover, 0, 100) : style.cover;
  const appearance = cloud.resolveCloudAppearance({ current: { cloud: cover, condition: { code: style.code } } });
  const layers = CLOUD_LAYERS[tile.kind] ?? [];
  // A date seed composes banks, gaps and depth independently; condition and actual
  // forecast cover still determine how much of the sky the banks occupy.
  const coverage = appearance.coverage / 100;
  const exposure = tile.kind === 'rain' || tile.kind === 'storm' ? Math.max(.52, coverage) : coverage;
  const horizon = (random() - .5) * .16;
  const portrait = (random() - .5) * .28;
  const puffs = layers.flatMap((layer, band) => layer.centers.map(center => ({
    band, texture: layer.texture, drift: layer.drift,
    x: center + portrait + (random() - .5) * (layer.texture === 'deck' ? .47 : .40),
    y: layer.y + horizon + (random() - .5) * .25,
    width: layer.width * (.72 + random() * .49) * (.79 + exposure * .21),
    height: layer.height * (.71 + random() * .56) * (.74 + exposure * .26),
    opacity: layer.opacity * (.72 + random() * .28) * Math.sqrt(exposure),
    angle: (random() - .5) * (layer.texture === 'deck' ? .12 : .26),
    flip: random() > .5,
    pose: {},
  })));

  const wetness = Number.isFinite(tile.precipitation) ? Math.min(1, Math.sqrt(Math.max(0, tile.precipitation) / 18)) : .42;
  const form = tile.precipitationForm || style.particles;
  const liquid = form === 'rain' || form === 'drizzle' || form === 'sleet';
  const type = form === 'sleet' ? 'snow' : form;
  const particleCount = type === 'snow' || type === 'hail'
    ? Math.round((form === 'sleet' ? 17 : 37) + wetness * 25)
    : 0;
  const particles = Array.from({ length: particleCount }, () => {
    const depth = .17 + random() * .83;
    const speed = type === 'hail' ? .72 + depth * .95 : .18 + depth * .41;
    return {
      type, depth, speed: speed * (.76 + random() * .48), x: -.15 + random() * 1.29,
      start: .22 + random() * .22, phase: random(), size: .62 + random() * .76,
    };
  }).sort((left, right) => left.depth - right.depth);

  return {
    kind: tile.kind, seed: tile.seed, reportedCover: tile.cover, precipitation: tile.precipitation,
    precipitationForm: tile.precipitationForm, rainGlassStrength: liquid ? .32 + .19 * wetness : 0,
    firstFrame: time, flow: cloud.createCloudFlow(), appearance, puffs, particles,
    stars: style.sun || tile.kind === 'cloudy' ? createStars(tile.seed, tile.kind === 'clear') : [],
    layerSeeds: [random() * 4294967296 >>> 0, random() * 4294967296 >>> 0, random() * 4294967296 >>> 0],
    layerPoses: [{}, {}, {}], phase: random() * Math.PI * 2,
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
  const sky = context.createRadialGradient(width * .62, height * .52, 0,
    width * .63, height * .56, Math.max(height * .91, width * .72));
  sky.addColorStop(0, `rgba(${style.sky}, ${.63 + breath})`);
  sky.addColorStop(.56, `rgba(${style.sky}, .33)`);
  sky.addColorStop(1, `rgba(${style.sky}, 0)`);
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
}

function drawSun(context, frame, sprite, scene) {
  const { width, height, time } = frame;
  const x = width * .73;
  const diffuse = scene.kind === 'cloudy';
  const clear = scene.kind === 'clear';
  const y = height * (clear ? .44 : .49);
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
  context.globalAlpha = clear ? .98 : .82;
  context.drawImage(sprite.image, x - size / 2, y - size / 2, size, size);
  context.restore();
}

function drawNightSky(context, { width, height, time }, scene, moon, starLight) {
  const clear = scene.kind === 'clear';
  const x = width * .73, y = height * (moon ? .72 - clamp(moon.elevationDeg, 0, 85) / 85 * .54 : .44);
  const radius = height * .096;
  for (const star of scene.stars) {
    const starX = star.x * width, starY = star.y * height;
    if (moon && Math.hypot(starX - x, starY - y) < radius * 1.05) continue;
    const opacity = star.opacity * (.90 + .10 * Math.sin(star.phase + time * .82)) * starLight;
    context.fillStyle = `rgba(208, 226, 249, ${opacity})`;
    context.beginPath();
    context.arc(starX, starY, star.size * Math.max(.85, height / 84), 0, Math.PI * 2);
    context.fill();
  }

  if (!moon) return;
  const size = radius * 2 / moon.discFraction;
  context.save();
  context.globalAlpha = clear ? 1 : .82;
  context.drawImage(moon.image, x - size / 2, y - size / 2, size, size);
  context.restore();
}

function createForecastMoon(doc, lunar, contextKey, position, nightModel) {
  const [time, latitude, longitude] = contextKey.split(',').map(Number);
  if (![time, latitude, longitude].every(Number.isFinite) || !nightModel?.isForecastMoonAboveHorizon(position)) return null;
  const lighting = lunar.lunarLighting(time, latitude, longitude);
  if (!lighting.valid) return null;
  const discFraction = .88;
  const frame = lunar.renderLunarPixels(lighting, lunar.maps, {
    size: 160, discFraction, screenRoll: 0, displayGrade: true,
  });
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

function drawClouds(context, frame, textures, scene, cloud) {
  for (let band = 0; band < scene.layerSeeds.length; band += 1) {
    cloud.sampleCloudLayer(scene.flow, scene.layerSeeds[band], .35, scene.layerPoses[band], band);
  }
  const density = .84 + scene.appearance.opacity * .16;
  for (const [index, puff] of scene.puffs.entries()) {
    const layer = scene.layerPoses[puff.band];
    const pose = cloud.sampleCloudPuff(scene.flow, scene.layerSeeds[puff.band], index, puff.pose);
    // The drift seam is outside both edges; closer formations continue across
    // the whole window instead of oscillating a few pixels in the same position.
    const width = frame.width * puff.width * layer.scaleX * (1 + (pose.volume - 1) * puff.drift);
    const height = frame.height * puff.height * layer.scaleY;
    const margin = Math.hypot(width, height) / frame.width * .5 + .13;
    const center = cloud.sampleCloudAdvection(scene.flow, puff.x, margin, .66 + puff.drift * 2.4);
    const x = frame.width * (center + (layer.x * .13 + pose.x * .18) * puff.drift);
    const y = frame.height * (puff.y + (layer.y * .39 + pose.y * .49) * puff.drift);
    context.save();
    context.translate(x, y);
    context.rotate(puff.angle + pose.rotation * puff.drift);
    if (puff.flip) context.scale(-1, 1);
    context.globalAlpha = puff.opacity * density * layer.opacity;
    context.drawImage(textures[puff.texture], -width * .5, -height * .5, width, height);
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

function drawIceParticles(context, frame, scene, snowSprite, wind) {
  const { width, height, time } = frame;
  for (const particle of scene.particles) {
    const { type, depth, phase, speed, start, size } = particle;
    const lap = phase + time * speed;
    const progress = wrap(lap);
    const emitter = particle.x + Math.sin(Math.floor(lap) * 2.4 + phase * 46) * .12;
    const fall = progress * (1.16 - start);
    const x = width * emitter, y = height * (start + fall);
    const emergence = ease((y / height - start) * 12);
    const alpha = emergence * (.28 + depth * .65);
    const windSlope = wind * (.54 + depth * .46) + (phase - .5) * .14;
    const hail = type === 'hail';
    const swirl = hail ? 0 : Math.sin(progress * 6.7 + phase * 37) * height * (.020 + depth * .035);
    const diameter = height * (.013 + depth * (hail ? .023 : .042)) * size;
    context.save();
    context.globalAlpha = alpha * (hail ? .82 : .96);
    context.translate(x + fall * height * windSlope + swirl, y);
    if (hail) {
      context.fillStyle = 'rgba(217, 238, 250, .88)';
      context.beginPath();
      context.ellipse(0, 0, diameter * .32, diameter * .40, -Math.atan(windSlope), 0, Math.PI * 2);
      context.fill();
    } else {
      context.rotate(phase * 6 + progress * 2.4);
      context.drawImage(snowSprite, -diameter / 2, -diameter / 2, diameter, diameter);
    }
    context.restore();
  }
}

/** Reuse the live sky texture and motion field across all small perspective views. */
export async function createForecastTileRenderer(doc, onArtworkReady) {
  let cloudFallback;
  const loadCloud = path => loadImage(doc, path).catch(() => {
    cloudFallback ??= loadImage(doc, CLOUD_FALLBACK);
    return cloudFallback;
  });
  const [cumulus, deck, sun, rainGlass, lightning, nightModel, astronomy, cloud] = await Promise.all([
    loadCloud(CLOUD_ASSETS.cumulus),
    loadCloud(CLOUD_ASSETS.deck),
    loadImage(doc, SUN_ASSET).then(image => ({ image, discFraction: 196 / 448 })).catch(() =>
      loadImage(doc, SUN_FALLBACK).then(image => ({ image, discFraction: .34 })).catch(() => null)),
    import(new URL(`./weather-rain-glass.js${ASSET_VERSION}`, import.meta.url).href).catch(() => null),
    import(new URL(`./weather-forecast-lightning.js${ASSET_VERSION}`, import.meta.url).href).catch(() => null),
    import(new URL(`./weather-forecast-night.js${ASSET_VERSION}`, import.meta.url).href).catch(() => null),
    import(new URL(`./weather-solar-time.js${ASSET_VERSION}`, import.meta.url).href).catch(() => null),
    import(new URL(`./weather-cloud-motion.js${ASSET_VERSION}`, import.meta.url).href),
  ]);
  const cloudSources = { cumulus, deck };
  const snowSprite = createSnowSprite(doc);
  const textures = new Map(), scenes = new WeakMap(), contexts = new WeakMap();
  let disposed = false;
  let lunar, lunarLoad;

  function getMoon(tile, scene, position) {
    if (!nightModel?.isForecastMoonAboveHorizon(position)) return null;
    if (!lunarLoad) {
      lunarLoad = Promise.all([
        import(new URL(`./header-weather-moon-scene.js${ASSET_VERSION}`, import.meta.url).href),
        import(new URL(`./weather-lunar-time.js${ASSET_VERSION}`, import.meta.url).href),
      ]).then(async ([surface, orbit]) => {
        const maps = await surface.sharedLunarMaps();
        if (disposed) return;
        lunar = { maps, renderLunarPixels: surface.renderLunarPixels, lunarLighting: orbit.lunarLighting };
        onArtworkReady?.();
      }).catch(() => { /* Keep the night sky and clouds if lunar maps are unavailable. */ });
    }
    if (!lunar) return null;
    if (scene.lunarContext !== tile.lunarContext) {
      scene.moon = createForecastMoon(doc, lunar, tile.lunarContext, position, nightModel);
      scene.lunarContext = tile.lunarContext;
    }
    return scene.moon;
  }

  return {
    render(tile, timeSeconds, gentle = false) {
      const { canvas, kind, period, windSpeed, windDirection, cssWidth, cssHeight } = tile;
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
      let scene = scenes.get(canvas);
      if (!scene || scene.kind !== kind || scene.seed !== tile.seed || scene.reportedCover !== tile.cover ||
        scene.precipitation !== tile.precipitation || scene.precipitationForm !== tile.precipitationForm) {
        scene = createScene(tile, style, timeSeconds, cloud);
        scenes.set(canvas, scene);
      }

      // The application owns the animation clock and stops it when this tile is hidden.
      // Keep that clock in seconds and let the existing cloud field clamp large resume gaps.
      if (!gentle) cloud.advanceCloudFlow(scene.flow, timeSeconds - scene.firstFrame, windSpeed, windDirection);
      const { width, height } = canvas, time = scene.flow.elapsed;
      const frame = { width, height, time };
      context.clearRect(0, 0, width, height);
      context.imageSmoothingQuality = 'high';
      atmosphere(context, frame, palette, scene);
      if (night && scene.stars.length) {
        if (scene.astronomyKey !== tile.lunarContext) {
          scene.astronomyKey = tile.lunarContext;
          const coordinates = tile.lunarContext?.split(',').map(Number) ?? [];
          scene.sunPosition = astronomy?.solarPosition(...coordinates);
          scene.moonPosition = astronomy?.moonPosition(...coordinates);
        }
        const moon = getMoon(tile, scene, scene.moonPosition);
        const starLight = nightModel?.resolveForecastNightStarOpacity({
          kind, cover: tile.cover, visibilityKm: tile.visibilityKm,
          sunElevationDeg: scene.sunPosition?.elevationDeg,
          moonElevationDeg: scene.moonPosition?.elevationDeg,
          moonIlluminatedFraction: moon?.illuminatedFraction,
        }) ?? (kind === 'clear' ? .8 : .42);
        drawNightSky(context, frame, scene, moon, starLight);
      }
      if (!night && (style.sun || kind === 'cloudy')) drawSun(context, frame, sun, scene);
      if (scene.puffs.length) {
        const key = night ? `night:${kind}` : kind;
        if (!textures.has(key)) {
          const family = {};
          for (const { texture } of CLOUD_LAYERS[kind]) {
            family[texture] ??= tintTexture(doc, cloudSources[texture], palette.tint, palette.shade, CLOUD_TEXTURE_LIMIT);
          }
          textures.set(key, family);
        }
        drawClouds(context, frame, textures.get(key), scene, cloud);
      }
      if (kind === 'storm' && !gentle) lightning?.drawForecastLightning(context, frame, scene.seed);
      if (kind === 'fog') drawFogVeil(context, frame, night);
      if (scene.particles.length && snowSprite) {
        const wind = -Math.sin((windDirection || 0) * Math.PI / 180) * clamp((windSpeed || 0) / 37, 0, .66);
        drawIceParticles(context, frame, scene, snowSprite, wind);
      }
      if (rainGlass && scene.rainGlassStrength && cssWidth && cssHeight) {
        context.save();
        context.scale(width / cssWidth, height / cssHeight);
        rainGlass.paintRainGlass(context, cssWidth, cssHeight, timeSeconds - scene.firstFrame, {
          compact: true, strength: scene.rainGlassStrength, seed: scene.seed,
        });
        context.restore();
      }
      return true;
    },
    dispose() {
      disposed = true;
      textures.clear();
    },
  };
}

const motionUrl = new URL('./weather-precipitation-motion.js', import.meta.url);
const assetVersion = new URL(import.meta.url).search;
motionUrl.search = assetVersion;
const waterUrl = new URL('./weather-water-optics.js', import.meta.url);
waterUrl.search = new URL(import.meta.url).search;
const [{ CELL, paintRainAfterimage, paintAirborneDrop, particleFrameDue, waterHighlights }, { drawHailstone, hailParticleDiameter, hailScreenDiameter, hailSizeMm, normalizePrecipitationWind,
  rainDensityTier, rainExposureSeconds, reducedRainSpeedRatio, samplePrecipitationVelocity, snowSize, snowTumble }] =
  await Promise.all([import(waterUrl.href), import(motionUrl.href)]);

const MAX_DPR = 3;
const AIR_PIXEL_BUDGET = 1300000;
const MAX_AIR_CATCH_UP_MS = 400;
const MAX_PARTICLES = 220;
const MIN_VISIBLE_OPACITY = .005;
const FULL_RAIN_BLEED_PX = 12;
const MAX_EXPOSURE_PX = 11;
const RAIN_PARTICLE_LIMIT = [100, 154, 190, MAX_PARTICLES];
const RAIN_DENSITY_GAIN = [1, 1, 1.34, 1.63];
const RAIN_LIGHT_GAIN = [1, 1, 1.13, 1.24];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const number = (value, fallback) => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) ? Number(value) : fallback;
const wrap = (value, size) => ((value % size) + size) % size;
const wetTextures = new WeakMap();

function wetFlakeTextures(document) {
  if (!wetTextures.has(document)) {
    wetTextures.set(document, Array.from({ length: 5 }, (_, index) => {
      const image = document.createElement('img');
      image.decoding = 'async';
      image.src = new URL(`../images/weather/wet-flake-natural-${index}.svg${assetVersion}`, import.meta.url).href;
      return image;
    }));
  }
  return wetTextures.get(document);
}

function appearance(options) {
  const input = options && typeof options === 'object' ? options : {};
  const kind = ['rain', 'drizzle', 'hail', 'mixed'].includes(input.kind) ? input.kind : 'none';
  const categoryRate = { light: .5, moderate: 4, heavy: 12, violent: 35 }[input.intensity];
  const reportedRate = number(input.precipitationMm, null);
  const rate = reportedRate !== null && reportedRate >= 0 ? reportedRate : null;
  const precipitation = clamp(rate ?? categoryRate ?? (kind === 'drizzle' ? .2 : .5), 0, 100);
  const liquid = kind === 'rain' || kind === 'drizzle' || kind === 'mixed';
  const wetOnly = kind === 'mixed' && input.rainEvidence?.form === 'wet-snow';
  const fallbackForm = kind === 'drizzle' ? 'drizzle'
    : !input.rainEvidence && rate === null && (input.intensity === 'heavy' || input.intensity === 'violent')
      ? 'heavy-rain' : undefined;
  const densityTier = liquid ? rainDensityTier({
    ...input.rainEvidence,
    form: input.rainEvidence?.form ?? fallbackForm,
    rateMmPerHour: rate,
  }) : 1;
  const peak = input.rainEvidence?.peakTier;
  const tier = liquid && Number.isInteger(peak) && peak >= 0 && peak <= 3 ? Math.max(densityTier, peak) : densityTier;
  return {
    kind, active: kind !== 'none', showers: input.showers === true && (kind === 'rain' || kind === 'mixed'),
    intensity: clamp(.08 + Math.log1p(precipitation) * .25, .08, 1),
    densityGain: RAIN_DENSITY_GAIN[tier], lightGain: RAIN_LIGHT_GAIN[tier],
    wetOnly, particleLimit: wetOnly ? 82 : liquid ? RAIN_PARTICLE_LIMIT[tier] : MAX_PARTICLES,
    hailMm: kind === 'hail' ? hailSizeMm(input) : null,
    dropKind: kind === 'rain' && input.rainEvidence?.form === 'freezing-rain' ? 'freezing-rain'
      : kind === 'rain' || kind === 'mixed'
      ? tier === 3 ? 'heavy-rain' : tier === 2 ? 'rain-shower' : 'rain' : kind,
    wind: normalizePrecipitationWind({
      speedKph: input.windKph, directionDegrees: input.windDegree,
      gustKph: input.windGustKph, verticalMps: input.verticalWindMps,
      surfacePressure: input.surfacePressure, temperatureC: input.temperatureC,
    }),
  };
}

function droplets(random) {
  return Array.from({ length: MAX_PARTICLES }, (_, index) => {
    const x = random(), y = random();
    // Distribute the opening frame evenly even on narrow screens.
    return {
      x: wrap(index * .618033988749895 + x * .045, 1),
      y: wrap(index * .75487766624669 + y * .045, 1),
      depth: random() ** 1.85, drift: random(),
      size: .8 + random() * .4, phase: random() * Math.PI * 2, mass: random(), opacity: 0,
      velocityX: 0, velocityY: 0, hailMm: null,
    };
  });
}

const RAIN_WORKER = 'nika-liquid-precipitation';
const RAIN_HEARTBEAT_MS = 750;
const RAIN_STALL_MS = 3200;

// The worker and the DOM fallback use the same positions, optics and time step.
// Only the transport and ownership of the drawing surface differ.
function createRainField(document, canvas, panelScene, state) {
  const context = canvas.getContext('2d', { alpha: true, desynchronized: true });
  if (!context) throw new Error('Native rain canvas unavailable.');
  let width = 0, height = 0, scaleX = 1, scaleY = 1;
  let elapsed = 0, lastSlot = 0, lastPaint = null;
  const cadence = {};
  let gentle = false;
  const visual = { intensity: state.intensity, densityGain: state.densityGain, lightGain: state.lightGain, wind: { ...state.wind } };
  // Independent streams keep the menu and the header out of sync.
  let seed = panelScene ? 0x4d454e55 : 0x4e494b41;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const drops = droplets(random);
  const velocity = {};
  const particle = {};
  let initialized = false, activeDrops = 0;

  function count() {
    const density = state.kind === 'drizzle' ? .72 : state.kind === 'hail' ? .65 : 1;
    const showerPulse = state.showers ? 1 + .28 * Math.sin(elapsed * .7) : 1;
    const area = width * height / 850;
    const amount = state.kind === 'drizzle' ? .19 + visual.intensity * 1.18
      : state.kind === 'hail' ? .15 + visual.intensity : .38 + visual.intensity * 1.2;
    const motionDensity = gentle ? .58 : 1;
    return clamp(area * amount * density * showerPulse * motionDensity * visual.densityGain,
      5, Math.min(drops.length, state.particleLimit * motionDensity));
  }

  const isWetFlake = drop => state.kind === 'mixed' && (state.wetOnly || drop.drift < .42);

  function advance(dt) {
    const blend = 1 - Math.exp(-dt * 3);
    visual.intensity += (state.intensity - visual.intensity) * blend;
    visual.densityGain += (state.densityGain - visual.densityGain) * blend;
    visual.lightGain += (state.lightGain - visual.lightGain) * blend;
    for (const field of ['speedMps', 'gustExcessMps', 'cross', 'toward', 'terminalScale']) {
      visual.wind[field] += (state.wind[field] - visual.wind[field]) * blend;
    }
    visual.wind.verticalMps = state.wind.verticalMps;
    // Keep retiring drops in motion through their last visible frame.
    const targetCount = Math.ceil(count());
    const limit = Math.max(activeDrops, targetCount);
    activeDrops = targetCount;
    const sampleTime = elapsed - dt * .5;
    const surfaceScale = clamp(height / 160, .72, 1.4);
    // Project the same air column at every screen height. A fixed pixel cap
    // previously stretched one flight over several seconds on tall phones.
    // These are view scales, not multipliers on the measured wind or gravity.
    const farScale = panelScene ? .22 : .30;
    const parallax = panelScene ? .14 : .18;
    // The entire optical trail has to leave the canvas before a drop recycles.
    const xBleed = FULL_RAIN_BLEED_PX / width;
    const yBleed = FULL_RAIN_BLEED_PX / height;
    for (let index = 0; index < limit; index++) {
      const drop = drops[index];
      drop.opacity += ((index < targetCount ? 1 : 0) - drop.opacity) * blend;
      if (index >= targetCount) {
        if (drop.opacity < MIN_VISIBLE_OPACITY) { drop.opacity = 0; continue; }
        activeDrops = index + 1;
      }
      particle.kind = isWetFlake(drop) ? 'wet-snow' : state.dropKind;
      particle.phase = drop.phase;
      particle.mass = drop.mass;
      particle.hailMm = drop.hailMm;
      samplePrecipitationVelocity(visual.wind, sampleTime, particle, velocity);
      const liquid = particle.kind !== 'hail' && particle.kind !== 'wet-snow';
      const pxPerMetre = liquid && !gentle
        ? height * (farScale + drop.depth * parallax)
        : (21 + drop.depth * 37) * surfaceScale;
      const depth = clamp(drop.depth + velocity.depthMps * dt * .026, 0, 1);
      const moveX = velocity.crossMps * pxPerMetre / width * dt + (drop.x - .5) * (depth - drop.depth) * .38;
      drop.velocityX = dt > 0 ? moveX * width / dt : velocity.crossMps * pxPerMetre;
      drop.velocityY = velocity.fallMps * pxPerMetre *
        (gentle && liquid && velocity.fallMps > 0 ? reducedRainSpeedRatio : 1);
      drop.x += moveX;
      drop.y += drop.velocityY / height * dt;
      drop.depth = depth;
      drop.bend = clamp(velocity.crossMps / 12, -.42, .42);
      // Only reseed once the whole body and wake are outside. Wind may carry
      // a particle through a side before it gets to the bottom.
      const verticalExit = drop.y < -yBleed || drop.y > 1 + yBleed;
      if (!verticalExit && drop.x >= -xBleed && drop.x <= 1 + xBleed) continue;
      if (verticalExit) {
        drop.y = wrap(drop.y + yBleed, 1 + 2 * yBleed) - yBleed;
        drop.x = random();
      } else {
        drop.x = wrap(drop.x + xBleed, 1 + 2 * xBleed) - xBleed;
        drop.y = random();
      }
      drop.depth = random() ** 1.85;
      drop.mass = random();
      drop.phase = random() * Math.PI * 2;
      drop.size = .8 + random() * .4;
      if (state.kind === 'hail') drop.hailMm = hailParticleDiameter(state.hailMm, drop.mass);
    }
  }

  function paint() {
    context.clearRect(0, 0, width, height);
    if (!state.active || !width || !height) return;
    if (!initialized) {
      activeDrops = Math.ceil(count());
      drops.forEach((drop, index) => { drop.opacity = index < activeDrops ? 1 : 0; });
      advance(0);
      initialized = true;
    }
    const hail = state.kind === 'hail', drizzle = state.kind === 'drizzle';
    const motionOpacity = gentle ? .68 : 1;
    const wakeEnabled = !gentle && !drizzle && !hail;
    const panelRain = panelScene && state.kind === 'rain';
    const nearRain = panelRain ? clamp(.53 + (visual.lightGain - 1) * 2, 0, 1) : 0;
    const flakes = state.kind === 'mixed' ? wetFlakeTextures(document) : null;
    const sheet = hail ? null : waterHighlights(document, canvas);
    for (let index = 0; index < activeDrops; index++) {
      const drop = drops[index];
      const depth = drop.depth, x = drop.x * width, y = drop.y * height;
      // Fade just outside the image so drops stay visible at the actual edges.
      const distanceOutside = Math.max(0, -x, x - width, -y, y - height);
      const hasWake = wakeEnabled && depth > (panelRain ? .015 : .095) && drop.velocityY > 0 && !isWetFlake(drop);
      const alphaAtEdge = drop.opacity * Math.max(0, 1 - distanceOutside / (hasWake ? MAX_EXPOSURE_PX : 6));
      if (alphaAtEdge < MIN_VISIBLE_OPACITY) continue;
      if (isWetFlake(drop)) {
        const radius = (1.1 + depth * 2.15) * drop.size * snowSize('wet-snow', drop.mass, drop.phase);
        const alpha = (.24 + depth * .29) * alphaAtEdge * motionOpacity;
        const texture = flakes[Math.floor(drop.phase / (2 * Math.PI) * flakes.length)];
        if (texture?.complete && texture.naturalWidth) {
          context.save();
          context.translate(x, y);
          const tilt = gentle ? 0 : snowTumble('wet-snow', drop.mass, drop.phase, elapsed);
          const height = radius * (1 - .16 * Math.abs(tilt));
          context.rotate(drop.phase + elapsed * (drop.drift - .5) * .8 + tilt * .3);
          context.globalAlpha = Math.min(1, alpha * 1.8);
          context.drawImage(texture, -radius, -height, radius * 2, height * 2);
          context.restore();
          continue;
        }
        const flake = context.createRadialGradient(x - radius * .12, y, 0, x, y, radius);
        flake.addColorStop(0, `rgba(234,244,251,${alpha})`);
        flake.addColorStop(.56, `rgba(215,232,246,${alpha * .62})`);
        flake.addColorStop(1, 'rgba(213,232,246,0)');
        context.fillStyle = flake;
        context.beginPath();
        context.ellipse(x, y, radius, radius * (.72 + .2 * depth), drop.phase, 0, Math.PI * 2);
        context.fill();
        continue;
      }
      if (hail) {
        context.globalAlpha = (.55 + depth * .4) * alphaAtEdge * motionOpacity;
        drawHailstone(context, x, y, hailScreenDiameter(drop.hailMm, depth), drop.phase);
        context.globalAlpha = 1;
        continue;
      }
      // Preserve a visible highlight and a tapered exposure against the grey sky in the menu.
      const foreground = nearRain ? nearRain * clamp(1 - y / 212, 0, 1) : 0;
      const rawRadius = (drizzle ? .29 + depth * .37 : .39 + depth * .55) * drop.size *
        (.77 + drop.mass * .29) * (1 + .1 * foreground);
      const radius = panelRain ? Math.min(1.2, .43 + .83 * rawRadius) : rawRadius;
      const bend = (drop.bend ?? 0) + Math.sin(elapsed + drop.phase) * .09;
      const baseAlpha = panelRain ? .56 + depth * .36 : .42 + depth * .50;
      const opacity = Math.min(1, baseAlpha * alphaAtEdge * motionOpacity * visual.lightGain * (1 + .52 * foreground));
      const flatten = drop.mass * (drizzle ? .045 : .35);
      let headOpacity = opacity;
      if (hasWake) {
        const speed = Math.hypot(drop.velocityX, drop.velocityY);
        const exposure = Math.min(MAX_EXPOSURE_PX, speed * rainExposureSeconds(drop.mass));
        if (exposure > Math.max(1.05, radius * 1.22)) {
          const wakeAlpha = panelRain ? Math.min(1, opacity * 1.26) : opacity;
          if (sheet) {
            // The unit velocity already gives the rotation of the trail.
            // Map it directly to device pixels, including fractional CSS sizes.
            const sin = -drop.velocityX / speed, cos = drop.velocityY / speed;
            context.setTransform(scaleX * cos, scaleY * sin, -scaleX * sin, scaleY * cos, scaleX * x, scaleY * y);
            context.globalAlpha = wakeAlpha;
            context.drawImage(sheet, 0, 8.125 * CELL, CELL, 1.75 * CELL, -radius, -exposure, radius * 2, exposure);
            context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
          } else paintRainAfterimage(context, x, y, radius, drop.velocityX, drop.velocityY, speed, exposure, wakeAlpha);
          headOpacity *= 1 - .12 * exposure / (exposure + radius * 2);
        }
      }
      if (sheet) {
        const col = Math.round(drop.drift * 2) * 5 + Math.round(bend * 4) + 2;
        const row = Math.round(flatten * 20);
        const half = radius / .75;
        context.globalAlpha = headOpacity;
        context.drawImage(sheet, col * CELL, row * CELL, CELL, CELL, x - half, y - half, half * 2, half * 2);
        if (state.kind === 'mixed') context.globalAlpha = 1;
      } else paintAirborneDrop(context, x, y, radius, flatten, bend, drop.drift, headOpacity);
    }
    if (sheet) context.globalAlpha = 1;
  }

  function advanceFrame(timestamp) {
    if (lastPaint === null) {
      lastSlot = lastPaint = timestamp;
      cadence.slot = timestamp;
      return false;
    }
    if (timestamp <= lastPaint) return false;
    // Keep the display clock separate from the velocity of each drop.
    if (gentle) {
      const interval = 1000 / 30;
      const due = lastSlot + interval;
      if (timestamp + .75 < due) return false;
      lastSlot = timestamp >= due + interval ? timestamp : due;
    } else if (!particleFrameDue(timestamp, lastPaint, cadence)) return false;
    const elapsedMs = Math.max(0, timestamp - lastPaint);
    // A dropped display frame does not slow the falling water. Bound only
    // the recovery after a longer stall, and reset the clock on pause.
    const elapsedAir = Math.min(MAX_AIR_CATCH_UP_MS, elapsedMs) / 1000 * (gentle ? .38 : 1);
    // Subdivide long callbacks for gusts and recycling, but paint once.
    const steps = Math.max(1, Math.ceil(elapsedAir * 10));
    const dt = elapsedAir / steps;
    for (let step = 0; step < steps; step++) {
      elapsed += dt;
      advance(dt);
    }
    paint();
    lastPaint = timestamp;
    return true;
  }

  return {
    advanceFrame,
    pause() { lastPaint = null; },
    restore() {
      lastPaint = null;
      context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    },
    configure(next, redraw) {
      state = next.state;
      gentle = next.gentle;
      if (state.kind === 'hail') {
        for (const drop of drops) drop.hailMm = hailParticleDiameter(state.hailMm, drop.mass);
      }
      const resized = canvas.width !== next.pixelWidth || canvas.height !== next.pixelHeight;
      if (resized || width !== next.width || height !== next.height) {
        width = next.width;
        height = next.height;
        // Assigning even the same dimensions clears and reallocates the backing store.
        if (canvas.width !== next.pixelWidth) canvas.width = next.pixelWidth;
        if (canvas.height !== next.pixelHeight) canvas.height = next.pixelHeight;
        scaleX = width ? canvas.width / width : 1;
        scaleY = height ? canvas.height / height : 1;
        context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      }
      if (!state.active) {
        if (initialized && !resized) context.clearRect(0, 0, width, height);
        initialized = false;
        return;
      }
      if (redraw && gentle) {
        visual.intensity = state.intensity;
        Object.assign(visual.wind, state.wind);
        initialized = false;
      }
      if (redraw && next.playing) paint();
    },
  };
}

if (typeof globalThis.document === 'undefined' && globalThis.name === RAIN_WORKER) {
  let field, raf = 0, lastHeartbeat = -Infinity, report = false;
  function tick(timestamp) {
    if (field.advanceFrame(timestamp)) {
      if (timestamp - lastHeartbeat >= RAIN_HEARTBEAT_MS) {
        globalThis.postMessage('paint');
        lastHeartbeat = timestamp;
      } else if (report) globalThis.postMessage('frame');
    }
    raf = globalThis.requestAnimationFrame(tick);
  }
  globalThis.onmessage = ({ data }) => {
    if (!field) {
      if (!globalThis.requestAnimationFrame || !globalThis.cancelAnimationFrame) {
        globalThis.postMessage('unsupported');
        return;
      }
      field = createRainField(globalThis, data.surface, data.panelScene, data.state);
      data.surface.addEventListener('contextlost', () => globalThis.postMessage('unsupported'));
    }
    report = data.report;
    field.configure(data, data.redraw);
    if (!data.playing) {
      globalThis.cancelAnimationFrame(raf);
      field.pause();
      lastHeartbeat = -Infinity;
      raf = 0;
    } else if (!raf) raf = globalThis.requestAnimationFrame(tick);
  };
  // The physics module is an asynchronous import. Transferring a canvas
  // before the listener exists would permanently lose the only surface.
  globalThis.postMessage('ready');
}

/** A transparent foreground. Weather classification stays with the caller. */
export function createHeaderWeatherRainLayer(container, options = {}) {
  const document = container?.ownerDocument;
  if (!document?.createElement || typeof container.appendChild !== 'function') throw new TypeError('Rain layer requires a DOM container.');
  const view = document.defaultView || globalThis;
  const panelScene = container.classList?.contains('weather-header-dropdown__scene');
  const previewHost = view.MutationObserver && container.classList?.contains('weather-header-preview')
    ? container.getRootNode?.().host : null;
  const canvas = document.createElement('canvas');
  canvas.className = 'header-weather-rain-layer';
  canvas.dataset.weatherLayer = 'rain';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute!important;inset:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;pointer-events:none!important;z-index:200!important;transform:none!important;filter:none!important;mix-blend-mode:normal!important;background:transparent!important;';
  let resizeObserver, intersectionObserver, curtainObserver, media, field;
  let disposed = false, raf = 0, width = 0, height = 0, dpr = 1, intersecting = true;
  let worker, plane, deadline, pending, presented = false, failed = false, localLost = false;
  let state = appearance(options), visibilityAttached = false, viewportAttached = false, mediaAttached = false;
  const request = callback => view.requestAnimationFrame(callback);
  const cancel = id => view.cancelAnimationFrame(id);
  const hidden = () => document.hidden || document.visibilityState === 'hidden' ||
    previewHost?.hasAttribute('data-weather-curtain-open');

  function stop() {
    if (raf) cancel(raf);
    raf = 0;
    field?.pause();
  }

  // A transferred canvas can retain its last picture if the worker stops
  // delivering frames. Only actual paints, not config updates, renew the timer.
  function watchWorker(playing, painted = false) {
    if (deadline != null) {
      if (playing && !painted) return;
      view.clearTimeout(deadline);
      deadline = null;
    }
    if (!playing) return;
    const timer = view.setTimeout(() => {
      if (deadline !== timer) return;
      deadline = null;
      if (shouldAnimate()) useLocal();
    }, presented ? RAIN_STALL_MS : 12000);
    deadline = timer;
  }

  function retireWorker() {
    watchWorker(false);
    worker?.terminate();
    if (presented && plane.parentNode) plane.replaceWith(canvas);
    worker = plane = deadline = pending = null;
    presented = false;
  }

  function useLocal() {
    if (disposed) return;
    retireWorker();
    failed = true;
    sync(true);
  }

  // Keep the first DOM frame moving until the dedicated worker has actually
  // painted. Never transfer the fallback canvas or send a bitmap per frame.
  function syncWorker(config) {
    if (failed || !view.Worker || !view.OffscreenCanvas || !canvas.transferControlToOffscreen) return;
    if (config.gentle || (!config.playing && !presented) || !['rain', 'drizzle'].includes(state.kind)) {
      if (worker) retireWorker();
      return;
    }
    try {
      if (worker) {
        if (pending) pending = config;
        else worker.postMessage(config);
        watchWorker(config.playing);
        return;
      }
      if (!config.playing || !canvas.isConnected) return;
      plane = canvas.cloneNode(false);
      plane.dataset.weatherRainEngine = 'worker';
      pending = config;
      worker = new view.Worker(import.meta.url, { type: 'module', name: RAIN_WORKER });
      const channel = worker;
      channel.onerror = channel.onmessageerror = () => { if (channel === worker) useLocal(); };
      channel.onmessage = ({ data }) => {
        if (channel !== worker || disposed) return;
        if (data === 'ready' && pending) {
          try {
            const surface = plane.transferControlToOffscreen();
            channel.postMessage({ ...pending, surface, redraw: true }, [surface]);
            pending = null;
          } catch { useLocal(); }
          return;
        }
        if (data !== 'paint' && data !== 'frame') { useLocal(); return; }
        if (!presented) {
          canvas.replaceWith(plane);
          presented = true;
          stop();
          // Retain the fallback field but release its unused full-size buffer.
          if (canvas.width > 1) canvas.width = 1;
          if (canvas.height > 1) canvas.height = 1;
        }
        if (data === 'paint') watchWorker(shouldAnimate(), true);
        view.__nikaWeatherFrame?.(plane);
      };
      watchWorker(true);
    } catch {
      retireWorker();
      failed = true;
    }
  }

  function isVisible() {
    return container.isConnected !== false && state.active && width > 0 && height > 0;
  }

  function shouldAnimate() {
    return !disposed && isVisible() && intersecting && !hidden();
  }

  function frame(timestamp) {
    raf = 0;
    if (!shouldAnimate()) { stop(); return; }
    if (field.advanceFrame(timestamp)) view.__nikaWeatherFrame?.(canvas);
    raf = request(frame);
  }

  function sync(redraw = false) {
    if (disposed) return;
    const visible = isVisible();
    if (state.active) canvas.dataset.weatherRainCoverage = 'full';
    else delete canvas.dataset.weatherRainCoverage;
    canvas.hidden = !visible;
    canvas.style.setProperty('display', visible ? 'block' : 'none', 'important');
    canvas.style.setProperty('visibility', visible ? 'visible' : 'hidden', 'important');
    const config = {
      state, width, height, panelScene, redraw, playing: shouldAnimate(),
      gentle: Boolean(media?.matches), report: typeof view.__nikaWeatherFrame === 'function',
      pixelWidth: Math.max(1, Math.floor(width * dpr)), pixelHeight: Math.max(1, Math.floor(height * dpr)),
    };
    const wasPresented = presented;
    syncWorker(config);
    if (presented) {
      plane.hidden = !visible;
      plane.style.setProperty('display', visible ? 'block' : 'none', 'important');
      return;
    }
    if (localLost) { stop(); return; }
    field.configure(config, redraw || wasPresented);
    if (!config.playing) { stop(); return; }
    if (!raf) raf = request(frame);
  }

  function resize(redraw = false) {
    if (disposed) return;
    // Transforms move the open/close curtain but should not resize the backing canvas.
    const rect = container.getBoundingClientRect();
    const nextWidth = Math.max(0, number(container.clientWidth, rect.width)), nextHeight = Math.max(0, number(container.clientHeight, rect.height));
    // Use native 3x on small panes and bound the buffers on wider or taller scenes.
    const pixelCap = Math.sqrt(AIR_PIXEL_BUDGET / Math.max(1, nextWidth * nextHeight));
    const nextDpr = Math.min(clamp(number(view.devicePixelRatio, 1), 1, MAX_DPR), pixelCap);
    const changed = nextWidth !== width || nextHeight !== height || nextDpr !== dpr;
    if (changed) {
      width = nextWidth; height = nextHeight; dpr = nextDpr;
    }
    sync(changed || redraw === true);
  }

  const onVisibility = () => sync(true);
  const onLocalLost = () => {
    localLost = true;
    stop();
  };
  const onLocalRestored = () => {
    if (disposed || !localLost) return;
    localLost = false;
    field.restore();
    if (!presented) sync(true);
  };
  const onMotion = () => sync(true);
  const onViewport = () => {
    const rect = container.getBoundingClientRect();
    intersecting = rect.bottom > 0 && rect.right > 0 && rect.top < view.innerHeight && rect.left < view.innerWidth;
    resize(true);
  };

  function dispose() {
    if (disposed) return;
    disposed = true; stop(); retireWorker();
    canvas.removeEventListener?.('contextlost', onLocalLost);
    canvas.removeEventListener?.('contextrestored', onLocalRestored);
    resizeObserver?.disconnect(); intersectionObserver?.disconnect(); curtainObserver?.disconnect();
    if (visibilityAttached) document.removeEventListener('visibilitychange', onVisibility);
    if (viewportAttached) { view.removeEventListener('resize', onViewport); view.removeEventListener('scroll', onViewport, true); }
    if (mediaAttached) { if (media.removeEventListener) media.removeEventListener('change', onMotion); else media.removeListener?.(onMotion); }
    canvas.remove(); field = null;
  }

  try {
    field = createRainField(document, canvas, panelScene, state);
    canvas.addEventListener?.('contextlost', onLocalLost);
    canvas.addEventListener?.('contextrestored', onLocalRestored);
    container.appendChild(canvas);
    media = view.__nikaWeatherMotionMedia || view.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (media?.addEventListener) { media.addEventListener('change', onMotion); mediaAttached = true; }
    else if (media?.addListener) { media.addListener(onMotion); mediaAttached = true; }
    document.addEventListener('visibilitychange', onVisibility); visibilityAttached = true;
    if (previewHost) {
      curtainObserver = new view.MutationObserver(onVisibility);
      curtainObserver.observe(previewHost, { attributes: true, attributeFilter: ['data-weather-curtain-open'] });
    }
    if (view.ResizeObserver) { resizeObserver = new view.ResizeObserver(resize); resizeObserver.observe(container); }
    if (view.IntersectionObserver) {
      intersectionObserver = new view.IntersectionObserver(entries => {
        // A quick hide and reveal can arrive together for this one container.
        if (!entries.length) return;
        intersecting = entries[entries.length - 1].isIntersecting;
        sync(true);
      });
      intersectionObserver.observe(container);
    }
    if (!view.ResizeObserver || !view.IntersectionObserver) { view.addEventListener('resize', onViewport, { passive: true }); view.addEventListener('scroll', onViewport, { passive: true, capture: true }); viewportAttached = true; }
    onViewport();
  } catch (error) { dispose(); throw error; }

  return {
    get canvas() { return presented ? plane : canvas; },
    update(next = {}) {
      if (disposed) return;
      const incoming = appearance(next);
      const changed = Object.keys(incoming.wind).some(key => incoming.wind[key] !== state.wind[key]) ||
        Object.keys(incoming).some(key => key !== 'wind' && incoming[key] !== state[key]);
      // ResizeObserver owns geometry. Repeated clock ticks carry the same
      // weather and must not flush layout or reconfigure the worker.
      if (!changed && resizeObserver && canvas.hidden === !isVisible() &&
          (presented || Boolean(raf) === shouldAnimate())) return;
      state = incoming;
      resize(changed);
    },
    dispose,
  };
}

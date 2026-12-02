const glassUrl = new URL('./weather-rain-glass.js', import.meta.url);
glassUrl.search = new URL(import.meta.url).search;
const { paintRainGlass } = await import(glassUrl.href);

const MAX_DPR = 3;
const AIR_PIXEL_BUDGET = 1300000;
const GLASS_PIXEL_BUDGET = 1750000;
const FRAME_MS = 1000 / 30;
const GENTLE_FRAME_MS = 1000 / 15;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const number = (value, fallback) => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) ? Number(value) : fallback;
const wrap = (value, size) => ((value % size) + size) % size;

function appearance(options) {
  const input = options && typeof options === 'object' ? options : {};
  const kind = ['rain', 'drizzle', 'hail', 'mixed'].includes(input.kind) ? input.kind : 'none';
  const categoryRate = { light: .5, moderate: 4, heavy: 12, violent: 35 }[input.intensity];
  const precipitation = clamp(number(input.precipitationMm, categoryRate ?? (kind === 'drizzle' ? .2 : .5)), 0, 100);
  const wind = clamp(number(input.windKph, 0), 0, 180);
  const direction = wrap(number(input.windDegree, 0), 360) * Math.PI / 180;
  return {
    kind, active: kind !== 'none', showers: input.showers === true && (kind === 'rain' || kind === 'mixed'),
    intensity: clamp(.08 + Math.log1p(precipitation) * .25, .08, 1),
    // Screen-space art calibration; the widget is not a geographic camera.
    slant: -Math.sin(direction) * Math.min(.72, wind / 95),
  };
}

function droplets() {
  let seed = 0x4e494b41;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  return Array.from({ length: 220 }, () => ({ x: random() * 1.2 - .1, y: random() * 1.12 - .06, depth: random() ** 1.85, drift: random(), size: .8 + random() * .4, sway: random() * Math.PI * 2, opacity: 0 }));
}

/** A transparent foreground. Weather classification stays with the caller. */
export function createHeaderWeatherRainLayer(container, options = {}) {
  const document = container?.ownerDocument;
  if (!document?.createElement || typeof container.appendChild !== 'function') throw new TypeError('Rain layer requires a DOM container.');
  const view = document.defaultView || globalThis;
  const surface = options.surface;
  const glassOnly = surface === 'header' || surface === 'drawer' || surface === 'menu';
  const pinned = surface === 'menu';
  const glassProfile = surface === 'header' ? 'header' : 'menu';
  const canvas = document.createElement('canvas');
  canvas.className = 'header-weather-rain-layer';
  canvas.dataset.weatherLayer = glassOnly ? 'rain-glass' : 'rain';
  if (glassOnly) canvas.dataset.weatherGlassSurface = surface;
  canvas.setAttribute('aria-hidden', 'true');
  const layer = surface === 'header' ? 1100 : surface === 'drawer' ? 8 : pinned ? 45 : 200;
  canvas.style.cssText = `position:absolute!important;inset:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;pointer-events:none!important;z-index:${layer}!important;transform:none!important;filter:none!important;mix-blend-mode:normal!important;background:transparent!important;`;
  let context, resizeObserver, intersectionObserver, drawerObserver, media;
  let disposed = false, raf = 0, width = 0, height = 0, dpr = 1;
  let elapsed = 0, lastTick = null, lastPaint = null, intersecting = true;
  let state = appearance(options), visibilityAttached = false, viewportAttached = false, mediaAttached = false;
  let glassRegion = options.glassRegion;
  const visual = { intensity: state.intensity, slant: state.slant };
  const drops = glassOnly ? [] : droplets();
  let initialized = false;
  const request = callback => view.requestAnimationFrame(callback);
  const cancel = id => view.cancelAnimationFrame(id);
  const hidden = () => document.hidden || document.visibilityState === 'hidden';

  function stop() {
    if (raf) cancel(raf);
    raf = 0; lastTick = null; lastPaint = null;
  }

  function count() {
    const density = state.kind === 'drizzle' ? .72 : state.kind === 'hail' ? .65 : 1;
    const showerPulse = state.showers ? 1 + .28 * Math.sin(elapsed * .7) : 1;
    const area = width * height / 850;
    const amount = state.kind === 'drizzle' ? .19 + visual.intensity * 1.18
      : state.kind === 'hail' ? .15 + visual.intensity : .38 + visual.intensity * 1.2;
    return clamp(area * amount * density * showerPulse * (media?.matches ? .58 : 1), 5, drops.length);
  }

  const isWetFlake = drop => state.kind === 'mixed' && drop.drift < .42;

  function speed(drop) {
    const scale = clamp(height / 160, .72, 1.4);
    if (isWetFlake(drop)) return (26 + drop.depth * 56) * scale * drop.size;
    return (state.kind === 'drizzle' ? 65 + drop.depth * 110 : state.kind === 'hail' ? 180 + drop.depth * 330 : 125 + drop.depth * 310) * scale * drop.size;
  }

  function advance(dt) {
    const blend = 1 - Math.exp(-dt * 3);
    visual.intensity += (state.intensity - visual.intensity) * blend;
    visual.slant += (state.slant - visual.slant) * blend;
    if (glassOnly) return;
    const targetCount = count();
    for (let index = 0; index < drops.length; index++) {
      const drop = drops[index], vy = speed(drop);
      drop.opacity += ((index < targetCount ? 1 : 0) - drop.opacity) * blend;
      drop.y += vy / height * dt;
      const flake = isWetFlake(drop);
      const sway = Math.sin(elapsed * .8 + drop.sway) * (flake ? .18 : .014);
      drop.x += vy * (visual.slant * (flake ? 1.75 : 1) + sway) / width * dt;
      // Recycling happens outside the visible sky, never in its interior.
      if (drop.y > 1.12) { drop.y -= 1.24; drop.x = wrap(drop.x + .37 + drop.drift * .43, 1.2) - .1; }
      if (drop.x < -.12) drop.x += 1.24;
      else if (drop.x > 1.12) drop.x -= 1.24;
    }
  }

  function paint() {
    context.clearRect(0, 0, width, height);
    if (!state.active || !width || !height) return;
    if (glassOnly) {
      paintRainGlass(context, width, height, elapsed, {
        surface: glassProfile,
        seed: surface === 'header' ? 71 : surface === 'drawer' ? 137 : 29,
        strength: (state.kind === 'drizzle' || state.kind === 'mixed' ? .35 : .49) + visual.intensity * .56,
        opacity: (surface === 'header' ? 1 : .93) * (media?.matches ? .74 : 1),
      });
      return;
    }
    if (!initialized) { const initialCount = count(); drops.forEach((drop, index) => { drop.opacity = index < initialCount ? 1 : 0; }); initialized = true; }
    const hail = state.kind === 'hail', drizzle = state.kind === 'drizzle';
    const motionOpacity = media?.matches ? .68 : 1;
    for (const drop of drops) {
      if (drop.opacity < .005) continue;
      const depth = drop.depth, x = drop.x * width, y = drop.y * height;
      if (isWetFlake(drop)) {
        const radius = (.6 + depth * 1.65) * drop.size;
        const alpha = (.17 + depth * .25) * drop.opacity;
        const flake = context.createRadialGradient(x - radius * .12, y, 0, x, y, radius);
        flake.addColorStop(0, `rgba(234,244,251,${alpha})`);
        flake.addColorStop(.56, `rgba(215,232,246,${alpha * .62})`);
        flake.addColorStop(1, 'rgba(213,232,246,0)');
        context.fillStyle = flake;
        context.beginPath();
        context.ellipse(x, y, radius, radius * (.72 + .2 * depth), drop.sway, 0, Math.PI * 2);
        context.fill();
        continue;
      }
      const slant = visual.slant + Math.sin(elapsed * .8 + drop.sway) * .014;
      // In an exposure the soft trace and the clear-water leading bead are separate.
      const exposure = hail ? .006 : (drizzle ? .012 : .014) + drop.drift * .006;
      const length = Math.min(9.2, speed(drop) * exposure);
      const alpha = (.11 + depth * .24) * (.63 + drop.drift * .37) * drop.opacity * motionOpacity;
      const gradient = context.createLinearGradient(x - slant * length, y - length, x, y);
      gradient.addColorStop(0, 'rgba(177,199,210,0)');
      gradient.addColorStop(.37, `rgba(157,184,199,${alpha * .21})`);
      gradient.addColorStop(.78, `rgba(184,206,214,${alpha * .63})`);
      gradient.addColorStop(1, `rgba(199,217,221,${alpha * .37})`);
      context.strokeStyle = gradient;
      context.lineWidth = hail ? .5 + depth * .7 : (.24 + depth * .44) * drop.size;
      context.lineCap = 'round';
      context.beginPath(); context.moveTo(x - slant * length, y - length); context.lineTo(x, y); context.stroke();
      const radius = (hail ? .65 + depth * 1.35 : .19 + depth * .29) * drop.size;
      context.fillStyle = hail ? `rgba(185,204,217,${(.2 + depth * .32) * drop.opacity})` : `rgba(211,226,228,${alpha * (.75 + depth * .25)})`;
      context.beginPath(); context.ellipse(x, y, radius, radius * (hail ? .85 : 1 - depth * .15), -Math.atan(slant), 0, Math.PI * 2); context.fill();
      if (hail) {
        context.fillStyle = `rgba(245,249,251,${(.28 + depth * .28) * drop.opacity})`;
        context.beginPath(); context.ellipse(x - radius * .25, y - radius * .3, radius * .42, radius * .33, 0, 0, Math.PI * 2); context.fill();
      }
    }
    if (!hail && glassRegion?.getAttribute('data-weather-native-glass') !== 'ready') paintRainGlass(context, width, height, elapsed, {
      seed: width > 0 && height > 105 ? 29 : 71,
      strength: (state.kind === 'mixed' ? .18 : .28) + visual.intensity * .6,
      compact: height < 105,
    });
  }

  function isVisible() {
    return container.isConnected !== false && state.active && width > 0 && height > 0 &&
      (!glassOnly || state.kind !== 'hail') && (surface !== 'drawer' || container.classList.contains('active'));
  }

  function shouldAnimate() {
    return !disposed && isVisible() && intersecting && !hidden();
  }

  function frame(timestamp) {
    raf = 0;
    if (!shouldAnimate()) { stop(); return; }
    if (lastTick === null) { lastTick = timestamp; lastPaint = timestamp; }
    else {
      const gentle = Boolean(media?.matches);
      const dt = clamp((timestamp - lastTick) / 1000, 0, .1) * (gentle ? .38 : 1);
      elapsed += dt; advance(dt); lastTick = timestamp;
      if (timestamp - lastPaint >= (gentle ? GENTLE_FRAME_MS : FRAME_MS) - .01) { paint(); lastPaint = timestamp; }
    }
    raf = request(frame);
  }

  function sync(redraw = false) {
    if (disposed) return;
    const visible = isVisible();
    canvas.hidden = !visible;
    canvas.style.setProperty('display', visible ? 'block' : 'none', 'important');
    if (!glassOnly) canvas.style.setProperty('visibility', visible ? 'visible' : 'hidden', 'important');
    if (!visible) { stop(); context.clearRect(0, 0, width, height); return; }
    if (redraw && media?.matches) { visual.intensity = state.intensity; visual.slant = state.slant; initialized = false; }
    if (redraw && intersecting && !hidden()) paint();
    if (!shouldAnimate()) { stop(); return; }
    if (!raf) raf = request(frame);
  }

  function resize(redraw = false) {
    if (disposed) return;
    // Transforms move the open/close curtain but should not resize the backing canvas.
    const rect = container.getBoundingClientRect();
    const nextWidth = Math.max(0, number(container.clientWidth, rect.width)), nextHeight = Math.max(0, number(container.clientHeight, rect.height));
    // Use native 3x on small panes and bound the buffers on wider or taller scenes.
    const budget = glassOnly ? GLASS_PIXEL_BUDGET : AIR_PIXEL_BUDGET;
    const pixelCap = Math.sqrt(budget / Math.max(1, nextWidth * nextHeight));
    const nextDpr = Math.min(clamp(number(view.devicePixelRatio, 1), 1, MAX_DPR), pixelCap);
    const changed = nextWidth !== width || nextHeight !== height || nextDpr !== dpr;
    if (changed) {
      width = nextWidth; height = nextHeight; dpr = nextDpr;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      context.setTransform(width ? canvas.width / width : 1, 0, 0, height ? canvas.height / height : 1, 0, 0);
    }
    if (pinned) pinGlass();
    sync(changed || redraw === true);
  }

  const pinGlass = () => {
    // The full panel scrolls, while the water sits on the stationary front glass.
    const max = Math.max(0, number(container.scrollHeight, height) - height);
    const top = clamp(number(container.scrollTop, 0), 0, max);
    canvas.style.setProperty('translate', `0 ${top}px`, 'important');
  };
  const onVisibility = () => sync(true);
  const onMotion = () => sync(true);
  const onViewport = () => {
    const rect = container.getBoundingClientRect();
    intersecting = rect.bottom > 0 && rect.right > 0 && rect.top < view.innerHeight && rect.left < view.innerWidth;
    resize(true);
  };

  function dispose() {
    if (disposed) return;
    disposed = true; stop();
    resizeObserver?.disconnect(); intersectionObserver?.disconnect(); drawerObserver?.disconnect();
    if (pinned) container.removeEventListener('scroll', pinGlass);
    if (visibilityAttached) document.removeEventListener('visibilitychange', onVisibility);
    if (viewportAttached) { view.removeEventListener('resize', onViewport); view.removeEventListener('scroll', onViewport, true); }
    if (mediaAttached) { if (media.removeEventListener) media.removeEventListener('change', onMotion); else media.removeListener?.(onMotion); }
    canvas.remove(); context = null;
  }

  try {
    context = canvas.getContext('2d', { alpha: true, desynchronized: true });
    if (!context) throw new Error('Native rain canvas unavailable.');
    container.appendChild(canvas);
    if (pinned) {
      container.addEventListener('scroll', pinGlass, { passive: true });
    }
    if (surface === 'drawer' && view.MutationObserver) {
      drawerObserver = new view.MutationObserver(onViewport);
      drawerObserver.observe(container, { attributes: true, attributeFilter: ['class'] });
    }
    media = view.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (media?.addEventListener) { media.addEventListener('change', onMotion); mediaAttached = true; }
    else if (media?.addListener) { media.addListener(onMotion); mediaAttached = true; }
    document.addEventListener('visibilitychange', onVisibility); visibilityAttached = true;
    if (view.ResizeObserver) { resizeObserver = new view.ResizeObserver(resize); resizeObserver.observe(container); }
    if (view.IntersectionObserver) {
      const target = surface === 'header' ? canvas : container;
      intersectionObserver = new view.IntersectionObserver(entries => { const entry = entries.find(item => item.target === target); if (entry) { intersecting = entry.isIntersecting; sync(true); } });
      intersectionObserver.observe(target);
    }
    if (!view.ResizeObserver || !view.IntersectionObserver) { view.addEventListener('resize', onViewport, { passive: true }); view.addEventListener('scroll', onViewport, { passive: true, capture: true }); viewportAttached = true; }
    onViewport();
  } catch (error) { dispose(); throw error; }

  return {
    update(next = {}) {
      if (disposed) return;
      const incoming = appearance(next), changed = Object.keys(incoming).some(key => incoming[key] !== state[key]);
      const firstRain = surface === 'header' && incoming.active && !state.active;
      glassRegion = next?.glassRegion;
      state = incoming;
      if (firstRain) onViewport();
      else resize(changed);
    },
    dispose,
  };
}

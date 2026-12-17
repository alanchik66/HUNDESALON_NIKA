const motionUrl = new URL('./weather-precipitation-motion.js', import.meta.url);
motionUrl.search = new URL(import.meta.url).search;
const { paintBlizzardFlake, prepareSnowGusts, sampleSnowGust } = await import(motionUrl.href);

// Eye-height view. Near snow moves independently of the slower curtains at
// the horizon. Generate the textures only when the view or its weather changes.
function surface(doc, width, height) {
  if (!doc) return new globalThis.OffscreenCanvas(width, height);
  const canvas = doc.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.setAttribute('data-weather-layer', 'snowfield');
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  return canvas;
}

// Dimensionless art control, not a visibility observation. Like optical
// transmission, remaining contrast falls exponentially with optical depth.
export function snowObscuration(visibilityKm, rateMmPerHour, wind) {
  const valid = value => Number.isFinite(value) && value >= 0;
  const snow = valid(rateMmPerHour) ? 1 - Math.exp(-rateMmPerHour / 2.8) : .35;
  const lift = Math.min(1, (wind.speedMps + wind.gustExcessMps * .35) / 18);
  const distance = valid(visibilityKm) ? .34 / Math.max(.06, visibilityKm) : .33;
  return 1 - Math.exp(-(.10 + distance + .59 * snow + .24 * lift));
}

// In a tall menu the horizon recedes without stretching the small foreground ridges.
export function snowPerspective(width, height) {
  const relief = Math.min(height * .56, width * .52);
  const horizon = 1 - relief * .69 / height;
  const ceiling = Math.min(.38, horizon - .23);
  return { relief, horizon, ceiling };
}

function terrain(ctx, width, fullHeight, night, random, depth, layout) {
  const { relief: height, horizon, ceiling } = layout;
  const colors = night ? ['#aac5e2', '#546c88', '#243c5a', '#17283e']
    : ['#eff6fb', '#bbcede', '#7b96b1', '#536e88'];
  const [light, haze, shadow, deep] = colors;
  const air = ctx.createLinearGradient(0, 0, 0, fullHeight);
  const tint = (color, opacity) => color + Math.round(255 * opacity).toString(16).padStart(2, '0');
  // Fade the underside of the cloud deck into a separate column of air.
  air.addColorStop(0, tint(haze, .05 + depth * .34));
  air.addColorStop(ceiling * .51, tint(shadow, .16 + depth * .35));
  air.addColorStop(ceiling * .8, tint(shadow, .52 + depth * .32));
  air.addColorStop(ceiling, tint(haze, .86 + depth * .14));
  air.addColorStop(ceiling + .065, haze);
  air.addColorStop(horizon, night ? '#637994' : '#becfdf');
  air.addColorStop(horizon + (1 - horizon) * .09, night ? '#5d7490' : '#b6cadd');
  air.addColorStop(1 - height * .21 / fullHeight, shadow);
  air.addColorStop(1, deep);
  ctx.fillStyle = air;
  ctx.fillRect(0, 0, width, fullHeight);
  ctx.save();
  ctx.translate(0, fullHeight - height);

  // Foreshortened distant relief and a few irregular, asymmetric lee slopes.
  for (let layer = 0; layer < 4; layer++) {
    const base = [.49, .57, .72, .93][layer] * height;
    const amplitude = [.032, .063, .095, .118][layer] * height;
    const phase = random() * Math.PI * 2;
    const crest = (.15 + random() * .7) * width;
    const side = random() > .5 ? 1 : -1;
    const span = Math.min(width, height * 3);
    const line = new globalThis.Path2D();
    for (let x = 0; x <= width; x++) {
      const t = x / span;
      const d = (x - crest) / span * side;
      const ridge = Math.exp(-d * d * (d < 0 ? 13 : 66));
      const ripple = .22 * Math.sin(9 * t + phase) + .11 * Math.sin(18 * t - phase)
        + .029 * Math.cos(47 * t + phase) + .007 * Math.sin(139 * t + phase);
      line.lineTo(x, base - amplitude * (ridge + ripple));
    }
    const slope = new globalThis.Path2D(line);
    slope.lineTo(width, height);
    slope.lineTo(0, height);
    slope.closePath();
    const shading = ctx.createLinearGradient(0, base - amplitude, 0, base + amplitude * 1.4);
    shading.addColorStop(0, light);
    shading.addColorStop(.38, haze);
    shading.addColorStop(.83, shadow);
    shading.addColorStop(1, deep);
    const contrast = Math.exp(-depth * [4, 2.2, 1.05, .58][layer]);
    ctx.globalAlpha = [.24, .42, .63, .76][layer] * contrast;
    ctx.fillStyle = shading;
    ctx.fill(slope);
    ctx.save();
    ctx.clip(slope);
    ctx.strokeStyle = light;
    ctx.lineWidth = Math.max(.7, height * .005);
    ctx.stroke(line);
    for (let j = 0; j < 20; j++) {
      ctx.setTransform(1, 0, 0, 1, (random() - .5) * width * .09, fullHeight - height + random() * amplitude * 1.7);
      ctx.globalAlpha = contrast * (.018 + random() * .05);
      ctx.stroke(line);
    }
    ctx.restore();
  }
  ctx.restore();
}

// Seamless strip of translucent, wind-stretched plumes. Use matching copies
// across both boundaries so the wrap does not move the underlying ridges.
function powder(ctx, width, height, night, random) {
  const ice = night ? '#a9c5e1' : '#f1faff';
  const plume = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  plume.addColorStop(0, ice + '77');
  plume.addColorStop(.5, ice + '32');
  plume.addColorStop(1, ice + '00');
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  ctx.fillStyle = plume;
  for (let i = 0; i < 80; i++) {
    const x = random() * width, y = (.5 + random() * .51) * height;
    const w = (.07 + random() * .32) * width, h = (.012 + random() ** 3 * .14) * height;
    const lift = (random() - .5) * (h + .09 * height);
    for (let offset = -width; offset < width * 2; offset += width) {
      if (x + offset + w <= 0 || x + offset - w >= width) continue;
      ctx.setTransform(w, lift, 0, h, x + offset, y);
      ctx.fillRect(-1, -1, 2, 2);
    }
  }
  ctx.restore();
}

function driftRate(wind) {
  return wind.cross * Math.min(.78, (wind.speedMps + wind.gustExcessMps * .25) * .032);
}

// Smooth, horizontally periodic turbulence. Sampling a closed lattice lets
// the moving curtain wrap without a seam, including on fractional pixels.
function snowNoise(random) {
  const values = Float32Array.from({ length: 64 * 64 }, () => random() - .5);
  const smooth = t => t * t * (3 - 2 * t);
  return (x, y, period) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const a = ix & (period - 1), b = (ix + 1) & (period - 1);
    const row = (iy & 63) * 64, next = ((iy + 1) & 63) * 64;
    const u = smooth(x - ix), v = smooth(y - iy);
    return (values[row + a] * (1 - u) + values[row + b] * u) * (1 - v)
      + (values[next + a] * (1 - u) + values[next + b] * u) * v;
  };
}

function distantSnow(doc, width, height, night, random, depth, layout, crosswind) {
  const top = layout.ceiling - .18;
  const bottom = layout.horizon + (1 - layout.horizon) * .68;
  const span = bottom - top;
  const w = Math.min(640, width), h = Math.min(200, Math.ceil(height * span));
  const canvas = surface(doc, w * 2, h);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const noise = snowNoise(random);
    const pixels = ctx.createImageData(w, h);
    const [red, green, blue] = night ? [172, 197, 222] : [246, 250, 255];
    const bands = width > height * 2.4 ? 8 : 4;
    for (let y = 0; y < h; y++) {
      const v = (y + .5) / h;
      const elevation = layout.horizon - (top + span * v);
      const envelope = Math.sin(Math.PI * v) ** 2;
      for (let x = 0; x < w; x++) {
        const u = x / w - elevation * crosswind * .32;
        const roll = noise(u * bands, v * 3, bands);
        const fold = noise(u * 16 + roll, v * 7, 16);
        const wisps = noise(u * 32, v * 26 + fold * 2, 32);
        const streak = noise(u * 64, v * 52 + roll * 6 + fold * 4, 64);
        const distance = (elevation - roll * .23 - fold * .08) / (.095 + depth * .18);
        const plume = Math.exp(-distance * distance);
        const grain = random() - .5;
        const opacity = envelope * (.25 + depth * .76) * (.44 + .73 * plume)
          * (.72 + roll * 1.12 + fold * .52 + wisps * .35 + streak * .23 + grain * .23);
        const i = (y * w + x) * 4;
        pixels.data[i] = red;
        pixels.data[i + 1] = green;
        pixels.data[i + 2] = blue;
        pixels.data[i + 3] = 255 * opacity;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    ctx.putImageData(pixels, w, 0);
  }
  return { canvas, top, span };
}

// Cache a small set of soft powder and ice stamps. Only their projected
// positions are animated. The relief and the distant snow remain independent.
function gustPainter(doc, width, height, night, seed, horizon, depth, random) {
  const stamp = surface(doc, 384, 64);
  const c = stamp.getContext('2d');
  if (!c) return () => {};
  const colors = night ? ['#182c47', '#bacfe9'] : ['#506b88', '#f8fdff'];
  colors.forEach((color, i) => {
    const x = 32 + i * 64;
    const g = c.createRadialGradient(x, 32, 0, x, 32, 32);
    g.addColorStop(0, color);
    g.addColorStop(.4, color + '80');
    g.addColorStop(1, color + '00');
    c.fillStyle = g;
    c.fillRect(i * 64, 0, 64, 64);
  });
  for (let i = 0; i < 4; i++) paintBlizzardFlake(c, i * 3, 160 + i * 64, 32, 64);
  // Three distant lanes, two intermediate and two close to the observer.
  // Keep the particle budget shared between all gusts, including off-screen tails.
  const gusts = Array.from({ length: 7 }, (_, lane) => ({
    grains: Array.from({ length: 24 + lane * 5 }, (_, i) => ({
      start: random(), rate: .83 + random() * .32, size: .62 + random() * .83,
      phase: (random() - .5) * (i % 3 ? 1.8 : 6.28), offset: (random() - .5) * .44,
      loft: i % 4 ? .63 + random() * .64 : random() * .36,
      ice: i % 5 >= 3, stampX: 128 + (i % 4) * 64,
    })),
  }));
  // A fixed multiscale opacity field travels with the airborne powder.
  // Never regenerate noise between frames, which would shimmer on small tiles.
  const noise = snowNoise(random);
  const texture = c.getImageData(64, 0, 64, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const relief = .83 + noise(x * .11, y * .21, 64) * .68 +
        noise(x * .34, y * .58, 64) * .49 + (random() - .5) * .46;
      texture.data[4 * (y * 64 + x) + 3] *= relief;
    }
  }
  c.putImageData(texture, 64, 0);
  return (ctx, time, wind) => {
    prepareSnowGusts(gusts, wind, time, width / height, horizon, seed);
    ctx.save();
    for (const gust of gusts) {
      if (!gust.strength) continue;
      const span = gust.width * height;
      const contrast = .87 + .13 * gust.near - .22 * depth * (1 - gust.near);
      const stretch = .56 + .44 * Math.abs(gust.cross);
      for (const grain of gust.grains) {
        sampleSnowGust(grain, gust, grain);
        if (grain.ice) continue;
        const w = span * grain.size * (.46 - .24 * grain.lift) * stretch;
        const h = span * grain.size * (.084 + .175 * grain.lift);
        ctx.globalAlpha = grain.alpha * contrast * .108;
        ctx.drawImage(stamp, 0, 0, 64, 64, grain.x * height - w * .5, grain.y * height - h * .22, w, h * 1.45);
      }
      for (const grain of gust.grains) {
        const { x, y, lift, alpha, size, ice } = grain;
        const h = ice ? Math.max(1, span * size * .0088) : span * size * (.053 + .082 * lift);
        const w = ice ? h * (1 + .32 * Math.abs(gust.cross)) : span * size * (.433 - .207 * lift) * stretch;
        ctx.globalAlpha = alpha * contrast * (ice ? .86 : .47 + lift * .32);
        // Bend the bright wisps along the rising and breaking sides of a wave.
        if (!ice) {
          ctx.save();
          ctx.transform(1, grain.slope, 0, 1, x * height, y * height);
          ctx.drawImage(stamp, 64, 0, 64, 64, -w * .5, -h * .5, w, h);
          ctx.restore();
        } else {
          ctx.drawImage(stamp, grain.stampX, 0, 64, 64, x * height - w * .5, y * height - h * .5, w, h);
        }
      }
    }
    ctx.restore();
  };
}

export function createSnowfield(doc, width, height, night, seed, depth, crosswind) {
  const gustSeed = seed;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const layout = snowPerspective(width, height);
  const land = surface(doc, width, height);
  const h = Math.ceil(layout.relief);
  const spray = surface(doc, width * 2, h);
  const ground = land.getContext('2d'), airborne = spray.getContext('2d');
  if (ground && airborne) {
    terrain(ground, width, height, night, random, depth, layout);
    powder(airborne, width, h, night, random);
    airborne.drawImage(spray, 0, 0, width, h, width, 0, width, h);
  }
  const far = distantSnow(doc, width, height, night, random, depth, layout, crosswind);
  let phase = random(), lastTime;
  const offset = random();
  const powderPhase = (seed % 628) / 100;
  const paintGusts = gustPainter(doc, width, height, night, gustSeed, layout.horizon, depth, random);
  const shift = value => ((value % 1 + 1) % 1 - 1) * width;
  return {
    width, height, depth, crosswind, land, far, spray, paintGusts,
    paint(ctx, seconds, wind, gentle, speed) {
      const dt = Math.max(0, Math.min(.25, seconds - (lastTime ?? seconds)));
      lastTime = seconds;
      if (!gentle) phase += dt * driftRate(wind) * speed;
      const moving = !gentle && wind.speedMps > 0;
      const time = seconds * speed;
      ctx.drawImage(land, 0, 0);
      ctx.save();
      ctx.globalAlpha = moving ? .79 + .2 * Math.sin(time * .82 + offset * 6.28) : .78;
      ctx.drawImage(far.canvas, shift(phase * .14 + offset), far.top * height, width * 2, far.span * height);
      ctx.globalAlpha = moving ? .68 + .27 * Math.sin(time * 1.65 + powderPhase) : .32;
      ctx.drawImage(spray, shift(phase), height - h);
      ctx.restore();
      if (moving) paintGusts(ctx, time, wind);
    },
  };
}

// Keep the full-size background on the compositor.
export function mountSnowfield(node, night, seed, wind, speed, visibilityKm, rateMmPerHour) {
  const doc = node.ownerDocument;
  const reduced = globalThis.matchMedia('(prefers-reduced-motion: reduce)');
  const depth = snowObscuration(visibilityKm, rateMmPerHour, wind);
  const animations = [];
  let observerView, frame = 0;
  const stop = () => {
    observerView?.disconnect();
    observerView = null;
    if (frame) globalThis.cancelAnimationFrame(frame);
    frame = 0;
    for (const animation of animations.splice(0)) animation.cancel();
  };
  let field;
  const update = () => {
    const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
    const width = Math.round(node.clientWidth * dpr), height = Math.round(node.clientHeight * dpr);
    if (!width || !height || (field?.width === width && field.height === height)) return;
    field = createSnowfield(doc, width, height, night, seed, depth, wind.cross);
    const view = doc.createElement('div');
    view.style.cssText = 'position:absolute;inset:0;overflow:hidden';
    view.style.opacity = night ? '.72' : height > width * .75 ? '.41' : '.54';
    const feather = 'linear-gradient(180deg, #000 88%, transparent 100%)';
    view.style.webkitMaskImage = feather;
    view.style.maskImage = feather;
    const strip = (canvas, top, span, opacity) => {
      const holder = doc.createElement('div');
      holder.style.cssText = 'position:absolute;left:0;width:200%';
      holder.style.top = top * 100 + '%';
      holder.style.height = span * 100 + '%';
      holder.style.opacity = String(opacity);
      holder.append(canvas);
      return holder;
    };
    const far = strip(field.far.canvas, field.far.top, field.far.span, .78);
    const fraction = field.spray.height / height;
    const sheet = strip(field.spray, 1 - fraction, fraction, .32);
    view.append(field.land, far, sheet);
    stop();
    node.replaceChildren(view);
    if (!reduced.matches && wind.speedMps > 0) {
      const rate = driftRate(wind) * speed;
      const move = (layer, relative, duration, low, high) => {
        if (rate) animations.push(layer.animate([{ transform: 'translateX(-50%)' }, { transform: 'translateX(0)' }],
          { duration: 1000 / Math.abs(rate * relative), direction: rate > 0 ? 'normal' : 'reverse', iterations: Infinity }));
        animations.push(layer.animate([{ opacity: low }, { opacity: high }],
          { duration: duration / speed, easing: 'ease-in-out', direction: 'alternate', iterations: Infinity }));
      };
      move(far, .14, 3830, .59, .99);
      move(sheet, 1, 1900, .4, .94);
      // Only the ground and the air directly above it contain these gusts.
      const { horizon } = snowPerspective(width, height);
      const sky = Math.max(0, Math.floor(height * (1 - 2.45 * (1 - horizon))));
      const plume = surface(doc, width, height - sky);
      plume.setAttribute('data-weather-layer', 'snow-gusts');
      plume.style.cssText += ';position:absolute;bottom:0;left:0;pointer-events:none';
      plume.style.height = (height - sky) / height * 100 + '%';
      const ctx = plume.getContext('2d');
      if (!ctx) return;
      ctx.translate(0, -sky);
      node.append(plume);
      const draw = now => {
        ctx.clearRect(0, sky, width, height - sky);
        field.paintGusts(ctx, now * .001 * speed, wind);
        frame = globalThis.requestAnimationFrame(draw);
      };
      const play = visible => {
        if (frame) globalThis.cancelAnimationFrame(frame);
        frame = visible ? globalThis.requestAnimationFrame(draw) : 0;
      };
      if (globalThis.IntersectionObserver) {
        observerView = new globalThis.IntersectionObserver(([entry]) => {
          if (plume.parentNode === node) play(entry.isIntersecting);
        });
        observerView.observe(node);
      } else play(true);
    }
  };
  const reset = () => { field = null; update(); };
  const observer = new ResizeObserver(update);
  observer.observe(node);
  reduced.addEventListener('change', reset);
  return () => {
    observer.disconnect();
    reduced.removeEventListener('change', reset);
    stop();
    node.replaceChildren();
  };
}

// Align expensive particle paints to display frames. At 60, 90, 120 and
// 144 Hz this selects 30, 45, 40 and 48 paints/s. A slower display keeps
// every callback. Physics uses the interval between actual paints.
export function particleFrameDue(now, last, clock) {
  // Carry the 30 Hz deadline across slightly late callbacks (e.g. 55 Hz
  // displays), but never queue extra paints to catch up after a stall.
  const deadline = (clock.slot ?? last) + 1000 / 30;
  if (last != null && (now <= last || (now - last < 19.9 && now + .1 < deadline))) return false;
  clock.slot = last == null || now - last > 50 ? now : Math.min(now, deadline);
  return true;
}

// Rendered once by tools/render-weather-water-atlas.mjs with the original optical
// shader. Each rain worker can decode it without creating a WebGL context.
let material;
let loading;
function loadMaterial() {
  if (loading || typeof createImageBitmap !== 'function' || !/^https?:/.test(import.meta.url)) return;
  const url = new URL('../images/weather/rain-optics-v1.png', import.meta.url);
  loading = fetch(url).then(response => response.ok ? response.blob() : null)
    .then(blob => blob && globalThis.createImageBitmap(blob))
    .then(image => {
      if (!image) return;
      if (image.width === 15 * CELL && image.height === 10 * CELL) material = image;
      else image.close();
    }).catch(() => { /* Keep the native Canvas highlights if unavailable. */ });
}

// Integrate a brief exposure along the projected flight, strongest where it meets the drop.
export function paintRainAfterimage(context, x, y, radius, velocityX, velocityY, speed, length, opacity) {
  const forwardX = velocityX / speed, forwardY = velocityY / speed;
  const tipX = x - forwardX * length, tipY = y - forwardY * length;
  const spreadX = forwardY * radius * .71, spreadY = forwardX * radius * .71;
  // Both shoulders narrow towards the same point on the velocity axis.
  const midX = (tipX + x) * .5, midY = (tipY + y) * .5;
  const gradient = context.createLinearGradient(tipX, tipY, x, y);
  gradient.addColorStop(0, 'rgba(204,222,230,0)');
  gradient.addColorStop(.34, `rgba(192,216,231,${opacity * .20})`);
  gradient.addColorStop(.73, `rgba(211,231,242,${opacity * .48})`);
  gradient.addColorStop(1, `rgba(220,237,245,${opacity * .69})`);
  context.fillStyle = gradient;
  context.beginPath();
  context.moveTo(tipX, tipY);
  context.quadraticCurveTo(midX + spreadX * .43, midY - spreadY * .43, x + spreadX, y - spreadY);
  context.lineTo(x - spreadX, y + spreadY);
  context.quadraticCurveTo(midX - spreadX * .43, midY + spreadY * .43, tipX, tipY);
  context.closePath();
  context.fill();
}

export function paintAirborneDrop(context, x, y, radius, flatten, bend, sparkle, opacity) {
  // A rounded dome with a broader, flatter underside. The brightest sky
  // reflection stays inside the water body so there is no luminous rim.
  const dome = radius * (1 - flatten * .2);
  const base = radius * (1 - flatten);
  const glowX = x - radius * (.31 + bend * .22);
  const light = context.createLinearGradient(glowX, y - dome, x + radius * .54, y + base);
  light.addColorStop(0, `rgba(210,226,235,${opacity * .11})`);
  light.addColorStop(.29, `rgba(235,248,255,${opacity * (.72 + sparkle * .09)})`);
  light.addColorStop(.53, `rgba(193,217,232,${opacity * .49})`);
  light.addColorStop(.82, `rgba(148,173,189,${opacity * .21})`);
  light.addColorStop(1, `rgba(119,143,158,${opacity * .09})`);
  context.fillStyle = light;
  const baseBreadth = radius * (.55 + flatten * .62);
  context.beginPath();
  context.moveTo(x - radius, y);
  context.bezierCurveTo(x - radius, y - dome * .56, x - radius * .56, y - dome, x, y - dome);
  context.bezierCurveTo(x + radius * .56, y - dome, x + radius, y - dome * .56, x + radius, y);
  context.bezierCurveTo(x + radius, y + base * .60, x + baseBreadth, y + base, x, y + base);
  context.bezierCurveTo(x - baseBreadth, y + base, x - radius, y + base * .60, x - radius, y);
  context.closePath();
  context.fill();
}

// The glass and the widget share one small sheet of water highlights.
// Only the optics are cached. Positions, sizes, exposure and wind stay continuous.
const rainOptics = new WeakMap();
export const CELL = 32;
export function waterHighlights(document, foreground) {
  if (material) {
    if (rainOptics.has(document)) {
      rainOptics.get(document).close?.();
      rainOptics.delete(document);
    }
    return material;
  }
  loadMaterial();
  if (rainOptics.has(document)) return rainOptics.get(document);
  const Surface = document.defaultView?.OffscreenCanvas ?? globalThis.OffscreenCanvas;
  let sheet = null;
  // Some WebKit versions expose OffscreenCanvas without a working 2D context.
  // Cache the same full-resolution highlights on a detached canvas in that case.
  for (const offscreen of Surface ? [true, false] : [false]) {
    try {
      const canvas = offscreen ? new Surface(15 * CELL, 10 * CELL) : document.createElement('canvas');
      if (canvas === foreground) continue;
      if (!offscreen) {
        canvas.width = 15 * CELL;
        canvas.height = 10 * CELL;
      }
      const brush = canvas.getContext('2d');
      if (!brush) continue;
      brush.clearRect(0, 0, canvas.width, canvas.height);
      // Keep a transparent gutter around each contour for bilinear sampling.
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 15; col++) {
          paintAirborneDrop(brush, (col + .5) * CELL, (row + .5) * CELL, CELL * .375, row * .05,
            (col % 5 - 2) * .25, Math.floor(col / 5) * .5, 1);
        }
      }
      paintRainAfterimage(brush, .5 * CELL, 9.875 * CELL, .5 * CELL, 0, 1, 1, 1.75 * CELL, 1);
      sheet = canvas;
      // The worker samples the same atlas hundreds of times per frame. Give
      // it an immutable source for its lifetime, never a bitmap per drop.
      if (offscreen && document === globalThis && canvas.transferToImageBitmap) {
        try {
          sheet = canvas.transferToImageBitmap();
        } catch { sheet = canvas; }
      }
      // A live 2D sheet still depends on the backing store. A transferred
      // bitmap is independent and released with the dedicated worker.
      if (sheet === canvas) canvas.addEventListener?.('contextlost', () => rainOptics.delete(document), { once: true });
      break;
    } catch { /* Fall back to the detached canvas, then to direct vector painting. */ }
  }
  if (sheet) rainOptics.set(document, sheet);
  return sheet;
}

// At 32 CSS pixels a water bead may be barely one pixel wide. Keep a
// 12-sample diameter even for DPR 1 and let the compositor filter the image.
export function paintWaterSprite(canvas, mass, sparkle, trail) {
  const document = canvas.ownerDocument;
  const sheet = waterHighlights(document, canvas);
  const height = Math.round(Math.max(0, Math.min(24, trail)) * 6);
  canvas.width = 16;
  canvas.height = height + 16;
  const brush = canvas.getContext('2d');
  if (!brush) return false;
  const col = Math.round(sparkle * 2) * 5 + Math.round(mass * 4);
  const row = Math.round(mass * 7);
  if (sheet) {
    if (height) brush.drawImage(sheet, 0, 8.125 * CELL, CELL, 1.75 * CELL, 2, 8, 12, height);
    brush.drawImage(sheet, col * CELL, row * CELL, CELL, CELL, 0, height, 16, 16);
  } else {
    if (height) paintRainAfterimage(brush, 8, height + 8, 6, 0, 1, 1, height, 1);
    paintAirborneDrop(brush, 8, height + 8, 6, row * .05, mass - .5, sparkle, 1);
  }
  canvas.dataset.waterOptics = sheet && sheet === material ? 'webgl' : 'canvas';
  // Hourly sprites move as a unit and normally paint only once. Upgrade
  // the first frame in place without restarting the current flight.
  if (loading && !material) {
    void loading.then(() => {
      if (material && canvas.isConnected) paintWaterSprite(canvas, mass, sparkle, trail);
    });
  }
  return true;
}

// Short rain flights share a display clock. Main-thread work is limited to
// mounting a surface, visibility changes and recovery, never a message per drop.
const WATER_WORKER = 'nika-forecast-water';
const ICE_WORKER = 'nika-forecast-snow';
const pools = new WeakMap(), icePools = new WeakMap();

function paintWaterField(field, atlas, timestamp) {
  const { ctx, width, height, tracks, surface } = field;
  const dx = surface.width / width, dy = surface.height / height;
  ctx.resetTransform();
  ctx.clearRect(0, 0, surface.width, surface.height);
  for (const track of tracks) {
    const age = field.elapsed / track.duration + track.phase;
    const lap = Math.floor(age), t = age - lap;
    if (lap !== track.lap) {
      // Recycle outside the visible flight. Vary the starting point on each pass.
      if (track.lap !== undefined) {
        track.seed = (Math.imul(track.seed, 1664525) + 1013904223) >>> 0;
        track.origin = (track.origin + .16 + .68 * track.seed / 4294967296) % 1;
      }
      track.lap = lap;
    }
    const p = track.points;
    let i = 1;
    while (i < p.length - 1 && p[i][0] < t) i++;
    const a = p[i - 1], b = p[i], f = (t - a[0]) / (b[0] - a[0]);
    const x = track.left + track.span * track.origin + a[1] + f * (b[1] - a[1]);
    const y = a[2] + f * (b[2] - a[2]);
    const scale = a[3] + f * (b[3] - a[3]);
    const opacity = Math.max(0, Math.min(1, t / .09, (1 - t) / .12)) * track.opacity;
    const w = track.width * scale, h = track.height * scale;
    const trail = track.trail * scale;
    if (x < -trail - w || x > width + trail + w || y < -h || y > height + h + trail) continue;
    // The projected bearing is constant along each linear segment.
    if (a[4] === undefined) {
      const angle = Math.atan2(a[1] - b[1], Math.max(.01, b[2] - a[2]));
      a[4] = Math.sin(angle);
      a[5] = Math.cos(angle);
    }
    const s = a[4], c = a[5];
    ctx.setTransform(dx * c, dy * s, -dx * s, dy * c, dx * x, dy * y);
    ctx.globalAlpha = opacity;
    if (trail > 0) ctx.drawImage(atlas, 0, 8.125 * CELL, CELL, 1.75 * CELL, -w / 2, -trail, w, trail);
    ctx.drawImage(atlas, track.col * CELL, track.row * CELL, CELL, CELL, -w * 2 / 3, -h * 2 / 3, w * 4 / 3, h * 4 / 3);
  }
  field.last = timestamp;
}

if (typeof document === 'undefined' && [WATER_WORKER, ICE_WORKER].includes(globalThis.name)) {
  const ice = globalThis.name === ICE_WORKER;
  let loadIce;
  const fields = new Map();
  let frame = 0;
  const run = now => {
    frame = 0;
    // The backing store can be discarded independently of the visible fields.
    const atlas = ice ? null : waterHighlights(globalThis);
    if (!ice && !atlas) { globalThis.postMessage({ failed: true }); return; }
    for (const field of fields.values()) {
      if (!field.playing || (ice && !field.paint) || !particleFrameDue(now, field.last, field)) continue;
      if (field.last !== null) field.elapsed += Math.max(0, now - field.last) / 1000;
      if (ice) {
        field.paint(field.elapsed);
        field.last = now;
      } else paintWaterField(field, atlas, now);
      if (field.report == null || now - field.report >= 750) {
        globalThis.postMessage({ id: field.id, frames: field.frames, time: now });
        field.report = now;
      }
      field.frames++;
    }
    if ([...fields.values()].some(f => f.playing && (!ice || f.paint))) frame = globalThis.requestAnimationFrame(run);
  };
  globalThis.onmessage = ({ data }) => {
    const { id, surface, playing } = data;
    if (data.remove) fields.delete(id);
    else if (surface) {
      const atlas = ice ? null : waterHighlights(globalThis, surface);
      const ctx = surface.getContext('2d');
      if (!ctx || (!ice && !atlas) || !globalThis.requestAnimationFrame) { globalThis.postMessage({ failed: true }); return; }
      surface.addEventListener('contextlost', () => globalThis.postMessage({ failed: true }));
      const field = { ...data, ctx, elapsed: 0, last: null, frames: 0 };
      fields.set(id, field);
      if (ice) {
        // Keep accepting visibility and disposal messages during module loading.
        const url = new URL('./weather-forecast-tile-renderer.js', import.meta.url);
        url.search = new URL(import.meta.url).search;
        loadIce ??= import(url.href);
        loadIce.then(module => module.createIceTilePainter(ctx, data.snow)).then(paint => {
          if (fields.get(id) !== field) return;
          field.paint = paint;
          if (field.playing && !frame) frame = globalThis.requestAnimationFrame(run);
        }).catch(() => { if (fields.get(id) === field) globalThis.postMessage({ failed: true }); });
      }
    } else if (fields.has(id)) Object.assign(fields.get(id), { playing, last: null, report: null });
    if (playing && !frame) frame = globalThis.requestAnimationFrame(run);
  };
}

function createParticlePool(view, registry, name) {
  const worker = new view.Worker(import.meta.url, { type: 'module', name });
  const entries = new Map();
  const close = () => {
    worker.terminate();
    view.clearInterval(timer);
    registry.delete(view);
  };
  const recover = () => {
    if (registry.get(view)?.worker !== worker) return;
    close();
    for (const entry of entries.values()) entry.fallback();
    entries.clear();
  };
  const timer = view.setInterval(() => {
    const now = view.performance.now();
    for (const entry of entries.values()) {
      // Loading a module can take longer than a steady-state heartbeat.
      // Only extend the deadline while a local canvas is already animating.
      const deadline = entry.warming() ? 12000 : 3200;
      if (entry.playing && !view.document.hidden && now - entry.seen > deadline) return recover();
    }
  }, 1250);
  worker.onerror = worker.onmessageerror = recover;
  worker.onmessage = ({ data }) => {
    if (data.failed) return recover();
    const entry = entries.get(data.id);
    if (!entry) return;
    entry.seen = view.performance.now();
    if (entry.first) { entry.first = false; entry.ready(); }
  };
  const pool = { worker, entries, close, next: 0 };
  registry.set(view, pool);
  return pool;
}

// Some WebKit ports support ordinary Canvas but cannot transfer it to a
// worker. Batch the same full-resolution tracks on one shared display clock.
const localWater = new WeakMap();
function mountLocalWater(view, layer, field, ready, fallback) {
  const { surface } = field;
  field.ctx = surface.getContext('2d');
  if (!field.ctx) return null;
  let clock = localWater.get(view);
  if (!clock) {
    const active = new Set();
    let frame = null;
    const advance = now => {
      frame = null;
      for (const draw of active) draw(now);
      if (active.size && frame === null) frame = view.requestAnimationFrame(advance);
    };
    clock = {
      start(draw) {
        active.add(draw);
        if (frame === null) frame = view.requestAnimationFrame(advance);
      },
      stop(draw) {
        active.delete(draw);
        if (!active.size && frame !== null) {
          view.cancelAnimationFrame(frame);
          frame = null;
        }
      },
    };
    localWater.set(view, clock);
  }
  if (!waterHighlights(layer.ownerDocument, surface)) return null;
  let disposed = false, started = false;
  field.elapsed = 0;
  field.last = null;
  const draw = now => {
    if (!particleFrameDue(now, field.last, field)) return;
    try {
      if (field.last !== null) field.elapsed += Math.max(0, now - field.last) / 1000;
      const atlas = waterHighlights(layer.ownerDocument, surface);
      if (!atlas) return recover();
      paintWaterField(field, atlas, now);
      if (!started) {
        started = true;
        ready();
        layer.appendChild(surface);
      }
    } catch { recover(); }
  };
  const dispose = () => {
    disposed = true;
    clock.stop(draw);
    surface.removeEventListener('contextlost', recover);
    surface.remove();
  };
  const recover = () => {
    if (disposed) return;
    dispose();
    fallback();
  };
  surface.addEventListener('contextlost', recover);
  return {
    play(active) {
      if (disposed) return;
      if (active) clock.start(draw);
      else { clock.stop(draw); field.last = null; }
    },
    dispose,
  };
}

export function supportsWaterField(view) {
  return !!(view?.Worker && view.requestAnimationFrame && view.HTMLCanvasElement?.prototype.getContext);
}

export function mountWaterField(layer, width, height, tracks, ready, fallback, { immediate = false } = {}) {
  if (!tracks.length) return null;
  return mountParticleField(layer, width, height, { tracks }, ready, fallback, immediate);
}

export function mountIceField(canvas, snow, ready, fallback) {
  return mountParticleField(canvas.parentElement, canvas.width, canvas.height, { snow }, ready, fallback);
}

function mountParticleField(layer, width, height, payload, ready, fallback, immediate) {
  const view = layer?.ownerDocument?.defaultView;
  if (!supportsWaterField(view)) return null;
  const ice = !!payload.snow;
  const registry = ice ? icePools : pools;
  let pool, id;
  const canvas = layer.ownerDocument.createElement('canvas');
  // A transferred canvas cannot be reused for a 2D context. Recover the
  // entire field on the shared display clock before falling back to DOM drops.
  const localField = (notify = ready) => {
    if (ice) return null;
    try {
      const surface = canvas.cloneNode(false);
      surface.dataset.waterEngine = 'local';
      return mountLocalWater(view, layer, { surface, width, height, tracks: payload.tracks }, notify, fallback);
    } catch { return null; }
  };
  try {
    const dpr = ice ? 1 : Math.min(4, Math.max(width <= 32 ? 3 : 2, view.devicePixelRatio || 1));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.cssText = 'display:block;position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    if (ice) {
      canvas.dataset.iceField = payload.snow.kind;
      canvas.style.opacity = '.8';
    } else canvas.dataset.waterField = String(payload.tracks.length);
    if (!view.OffscreenCanvas || !canvas.transferControlToOffscreen) {
      if (ice) return null;
      canvas.dataset.waterEngine = 'local';
      return mountLocalWater(view, layer, { surface: canvas, width, height, tracks: payload.tracks }, ready, fallback);
    }
    canvas.dataset.waterEngine = 'worker';
    const surface = canvas.transferControlToOffscreen();
    pool = registry.get(view) ?? createParticlePool(view, registry, ice ? ICE_WORKER : WATER_WORKER);
    id = ++pool.next;
    // Daily tiles have no placeholder rain. Use the same trajectories and
    // shared local clock until the first worker frame, without doubling drops.
    let startup;
    const stopStartup = () => { startup?.dispose(); startup = null; };
    let recovered;
    const entry = {
      playing: false, first: true, seen: 0,
      warming: () => Boolean(startup),
      ready() { stopStartup(); ready(); layer.appendChild(canvas); },
      fallback() {
        stopStartup();
        canvas.remove();
        recovered = localField(entry.first ? ready : () => {});
        if (recovered) recovered.play(entry.playing);
        else fallback();
      },
    };
    pool.entries.set(id, entry);
    pool.worker.postMessage({ id, surface, width, height, ...payload, playing: false }, [surface]);
    return {
      play(playing) {
        if (recovered) return recovered.play(playing);
        if (!pool.entries.has(id) || entry.playing === playing) return;
        entry.playing = playing;
        entry.seen = view.performance.now();
        pool.worker.postMessage({ id, playing });
        if (immediate && entry.first && playing && !startup) {
          const local = canvas.cloneNode(false);
          local.dataset.waterEngine = 'local';
          startup = mountLocalWater(view, layer, { surface: local, width, height, tracks: payload.tracks }, () => {}, stopStartup);
        }
        startup?.play(playing);
      },
      dispose() {
        recovered?.dispose();
        recovered = null;
        stopStartup();
        canvas.remove();
        if (!pool.entries.delete(id)) return;
        if (pool.entries.size) pool.worker.postMessage({ id, remove: true });
        else pool.close();
      },
    };
  } catch {
    if (pool) {
      pool.entries.delete(id);
      if (!pool.entries.size) pool.close();
    }
    return localField();
  }
}

// A single optical bake per document or rain worker. Never allocate a GL context
// per particle or read pixels back during a flight. Coordinates point downwards.
const vertexSource = `
attribute vec2 point;
void main() { gl_Position = vec4(point, 0.0, 1.0); }`;

const waterSource = `
precision highp float;
uniform float cell;
void main() {
  vec2 texel = vec2(gl_FragCoord.x, 10.0 * cell - gl_FragCoord.y) / cell;
  vec2 index = floor(texel);
  if (index.y >= 8.0) {
    // Separate optical exposure from the water body so wind and speed can
    // change the direction and length continuously without stretching water.
    float t = clamp((texel.y - 8.125) / 1.75, 0.0, 1.0);
    float x = abs(texel.x * 2.0 - 1.0) / (.07 + .72 * t);
    float core = exp(-x * x * 3.2);
    float energy = t * (.37 + .46 * t) * (.90 + .10 * cos(13.0 * t));
    gl_FragColor = vec4(mix(vec3(.69,.81,.91), vec3(.96,.99,1.), core),
        energy * (.58 * core + .42 * (1.0 - smoothstep(.16, 1.0, x))));
    return;
  }
  float flattening = index.y * .05;
  float lean = (mod(index.x, 5.0) - 2.0) * .25;
  float light = floor(index.x / 5.0) * .5;
  vec2 p = (fract(texel) - .5) / .375;
  p.x -= lean * .11 * p.y;
  // A small drop is nearly spherical. With increasing mass the underside
  // broadens and flattens, while the crown remains a curved cap.
  float h = 1.0 - flattening * mix(.2, 1.0, smoothstep(-.05, .32, p.y));
  vec2 q = p / vec2(1.0 + flattening * .14 * p.y, h);
  float mask = 1.0 - smoothstep(.94, 1.06, length(q));
  vec3 n = normalize(vec3(q.x, q.y/h, sqrt(max(.0001, 1.0-dot(q,q)))));
  vec3 eye = vec3(0.,0.,-1.);
  vec3 reflection = reflect(eye,n);
  vec3 ray = refract(eye,n,1.0/1.333);
  vec3 exitNormal = normalize(n - 2.0 * dot(n,ray) * ray);
  vec3 transmitted = refract(ray,-exitNormal,1.333);
  // A virtual sky and horizon, not a capture of the user's surroundings.
  float sky = smoothstep(-.33,.36,-transmitted.y + .10 * lean);
  float fresnel = .0204 + .9796 * pow(max(0.,1.0 - n.z),5.0);
  vec3 key = normalize(vec3(-.44 + lean*.45,-.66,.56));
  float glint = pow(max(0., dot(reflection,key)),10.0);
  float focus = exp(-45.0 * pow(abs(q.y - .38 + .23*q.x*q.x + .14*lean),2.0));
  float bounce = smoothstep(-.42,.45,-reflection.y);
  vec3 glass = mix(vec3(.30,.46,.59),vec3(.83,.94,1.),sky);
  vec3 color = mix(glass,vec3(.32,.44,.53) + .64*bounce,fresnel);
  color += (.39 + .27*light) * glint + .18*focus;
  float alpha = mask * (.32 + .31*sky + .23*focus + .65*glint + .09*light);
  gl_FragColor = vec4(min(vec3(1.),color),min(1.,alpha));
}`;

function bakeWater(view, document, target, width, height) {
  if (!view?.WebGLRenderingContext) return false;
  let gl;
  try {
    const surface = view.OffscreenCanvas ? new view.OffscreenCanvas(width, height) : document.createElement('canvas');
    surface.width = width;
    surface.height = height;
    gl = surface.getContext('webgl', {
      alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: false,
      powerPreference: 'low-power', failIfMajorPerformanceCaveat: true,
    });
    if (!gl) return false;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, waterSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.uniform1f(gl.getUniformLocation(program, 'cell'), CELL);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const point = gl.getAttribLocation(program, 'point');
    gl.enableVertexAttribArray(point);
    gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) return false;
    target.drawImage(surface, 0, 0);
    return target.getImageData(CELL / 2, CELL / 2, 1, 1).data[3] > 0;
  } catch {
    return false;
  } finally {
    gl?.getExtension?.('WEBGL_lose_context')?.loseContext();
  }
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
const gpuSheets = new WeakSet();
export const CELL = 32;
export function waterHighlights(document, foreground) {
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
      if (bakeWater(document.defaultView ?? globalThis, document, brush, canvas.width, canvas.height)) {
        gpuSheets.add(canvas);
      } else {
        brush.clearRect(0, 0, canvas.width, canvas.height);
        // Keep a transparent gutter around each contour for bilinear sampling.
        for (let row = 0; row < 8; row++) {
          for (let col = 0; col < 15; col++) {
            paintAirborneDrop(brush, (col + .5) * CELL, (row + .5) * CELL, CELL * .375, row * .05,
              (col % 5 - 2) * .25, Math.floor(col / 5) * .5, 1);
          }
        }
        paintRainAfterimage(brush, .5 * CELL, 9.875 * CELL, .5 * CELL, 0, 1, 1, 1.75 * CELL, 1);
      }
      // A discarded backing store must never leave the next frame empty.
      canvas.addEventListener?.('contextlost', () => rainOptics.delete(document), { once: true });
      sheet = canvas;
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
  canvas.dataset.waterOptics = sheet && gpuSheets.has(sheet) ? 'webgl' : 'canvas';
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
      if (!field.playing || (ice && !field.paint)) continue;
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
      if (entry.playing && !view.document.hidden && now - entry.seen > 3200) return recover();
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

export function mountWaterField(layer, width, height, tracks, ready, fallback) {
  if (!tracks.length) return null;
  return mountParticleField(layer, width, height, { tracks }, ready, fallback);
}

export function mountIceField(canvas, snow, ready, fallback) {
  return mountParticleField(canvas.parentElement, canvas.width, canvas.height, { snow }, ready, fallback);
}

function mountParticleField(layer, width, height, payload, ready, fallback) {
  const view = layer?.ownerDocument?.defaultView;
  if (!supportsWaterField(view)) return null;
  const ice = !!payload.snow;
  const registry = ice ? icePools : pools;
  let pool, id;
  const canvas = layer.ownerDocument.createElement('canvas');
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
    const entry = {
      playing: false, first: true, seen: 0,
      ready() { ready(); layer.appendChild(canvas); },
      fallback() { canvas.remove(); fallback(); },
    };
    pool.entries.set(id, entry);
    pool.worker.postMessage({ id, surface, width, height, ...payload, playing: false }, [surface]);
    return {
      play(playing) {
        if (!pool.entries.has(id) || entry.playing === playing) return;
        entry.playing = playing;
        entry.seen = view.performance.now();
        pool.worker.postMessage({ id, playing });
      },
      dispose() {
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
    return null;
  }
}

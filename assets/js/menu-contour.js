// The assistant's neon ribbon, adapted to capsule controls and the rounded menu.
// This module owns decoration only: it never changes a control's action or ARIA.
export const MENU_CONTOUR_COLORS = Object.freeze([
  'rgb(255, 64, 95)', 'rgb(255, 102, 55)', 'rgb(255, 160, 48)',
  'rgb(255, 211, 67)', 'rgb(228, 255, 94)', 'rgb(128, 245, 116)',
  'rgb(56, 234, 163)', 'rgb(45, 232, 213)', 'rgb(62, 212, 255)',
  'rgb(80, 166, 255)', 'rgb(111, 122, 255)', 'rgb(164, 99, 255)',
  'rgb(213, 91, 248)', 'rgb(255, 87, 210)', 'rgb(255, 105, 161)',
]);
export const MENU_CONTOUR_TIMING = Object.freeze({ cycleMs: 6400, hueMs: 12800 });
export const MENU_CONTOUR_FILTER = 'drop-shadow(0 0 0.45px rgba(213, 255, 235, 0.73)) drop-shadow(0 0 1.15px rgba(0, 201, 130, 0.48)) drop-shadow(0 0 2px rgba(0, 138, 95, 0.2))';
const TAIL = 78 / 180;
const PAD = 16;
const PAINT_INTERVAL = 1000 / 50;
const MAX_INTERVAL = 1000 / 30;
const FALLBACK_SCALE = 0.325 / 0.48;
const RIBBON_HALF_WIDTH = 0.32;
const FALLBACK_HALF_WIDTH = RIBBON_HALF_WIDTH * FALLBACK_SCALE;
const TRAIL_SIGMA = 0.86;
const VISIBLE_TIP_LENGTH = 0.18;
const LOCATION_BUTTON = '.weather-location-selector__current--compact';
const WEATHER_HOST = '.header-weather-widget[data-weather-widget]';
const isSocialBar = target => target.classList.contains('social-bar');
const isOpeningContour = target => target.getAttribute('data-opening-contour') !== null;
const isContourTarget = target => isOpeningContour(target) || target.id === 'mobile-nav' ||
  target.getAttribute('data-price-breeds-toggle') !== null ||
  target.classList.contains('weather-header-card__toggle') || isSocialBar(target);
const instances = new WeakMap();
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const period = (time, duration) => ((time % duration) + duration) % duration / duration;
const positive = (value, fallback) => Number.isFinite(value) && value > 0 ? value : fallback;

function geometry(width, height, cornerRadius) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const maximum = Math.min(width, height) / 2;
  const radius = Number.isFinite(cornerRadius) ? clamp(cornerRadius, 0, maximum) : maximum;
  const edge = width / 2 - radius;
  const vertical = height - 2 * radius;
  const arc = Math.PI * radius / 2;
  return { width, height, radius, edge, vertical, arc, length: 2 * edge + 2 * arc + vertical };
}

function pointOnCapsule(shape, fraction, side) {
  const { width, height, radius, edge, vertical, arc, length } = shape;
  let distance = clamp(fraction) * length;
  let x, y, nx, ny;
  if (distance <= edge) [x, y, nx, ny] = [width / 2 - distance, height, 0, 1];
  else if ((distance -= edge) <= arc) {
    const angle = Math.PI / 2 + distance / radius;
    [nx, ny] = [Math.cos(angle), Math.sin(angle)];
    [x, y] = [radius + nx * radius, height - radius + ny * radius];
  } else if ((distance -= arc) <= vertical) [x, y, nx, ny] = [0, height - radius - distance, -1, 0];
  else if ((distance -= vertical) <= arc) {
    const angle = Math.PI + distance / radius;
    [nx, ny] = [Math.cos(angle), Math.sin(angle)];
    [x, y] = [radius + nx * radius, radius + ny * radius];
  } else [x, y, nx, ny] = [radius + distance - arc, 0, 0, -1];
  return side > 0 ? { x: width - x, y, nx: -nx, ny } : { x, y, nx, ny };
}

export function capsulePoint(width, height, fraction, side = -1, cornerRadius) {
  const shape = geometry(width, height, cornerRadius);
  return shape && Number.isFinite(fraction) ? pointOnCapsule(shape, fraction, side) : null;
}

export function contourHalfWidth(progress, halfWidth = FALLBACK_HALF_WIDTH) {
  return progress <= 0 || progress >= 1 ? 0 : halfWidth * Math.sin(progress * Math.PI) ** 2;
}

function ease(value) {
  const x = clamp(value);
  let t = x;
  for (let index = 0; index < 6; index += 1) {
    const inverse = 1 - t;
    const position = 1.26 * inverse * inverse * t + 1.74 * inverse * t * t + t ** 3;
    const derivative = 1.26 * inverse * inverse + 0.96 * inverse * t + 1.26 * t * t;
    t = clamp(t - (position - x) / Math.max(derivative, 0.001));
  }
  return 3 * (1 - t) * t * t + t ** 3;
}

function flash(phase, stops) {
  let index = 1;
  while (index < stops.length - 1 && phase > stops[index][0]) index += 1;
  const [start, alpha, scale] = stops[index - 1];
  const [end, nextAlpha, nextScale] = stops[index];
  const progress = ease((phase - start) / (end - start));
  return { opacity: alpha + (nextAlpha - alpha) * progress, scale: scale + (nextScale - scale) * progress };
}

function unclippedPoint(shape, fraction, side) {
  return fraction < 0 ? pointOnCapsule(shape, -fraction, -side)
    : fraction > 1 ? pointOnCapsule(shape, 2 - fraction, -side) : pointOnCapsule(shape, fraction, side);
}

function ribbon(shape, head, side, halfWidth) {
  const first = Math.max(0, (TAIL - head) / TAIL);
  const last = Math.min(1, (1 + TAIL - head) / TAIL);
  if (first >= last) return [];
  const outer = [], inner = [];
  for (let index = 0; index <= 32; index += 1) {
    const visibleProgress = index / 32;
    const progress = first + (last - first) * visibleProgress;
    const point = pointOnCapsule(shape, head - TAIL + TAIL * progress, side);
    // Close the visible fragment at a point even when it starts or ends inside the full ribbon.
    const taper = clamp(Math.min(visibleProgress, 1 - visibleProgress) / VISIBLE_TIP_LENGTH);
    const width = contourHalfWidth(progress, halfWidth) * taper ** 2 * (3 - 2 * taper);
    outer.push([point.x + point.nx * width, point.y + point.ny * width]);
    inner.push([point.x - point.nx * width, point.y - point.ny * width]);
  }
  return outer.concat(inner.reverse());
}

function contourMotion(timeMs, timing) {
  const time = Number.isFinite(timeMs) ? timeMs : 0;
  const phase = period(time, positive(timing.cycleMs, 6400));
  const head = phase <= 0.84 ? ease(phase / 0.84) : 1 + TAIL * ease((phase - 0.84) / 0.16);
  const trailOpacity = phase < 0.12 ? phase / 0.12 * 0.36 : phase <= 0.82 ? 0.36 : (1 - phase) / 0.18 * 0.36;
  return {
    phase, head, hue: period(time, positive(timing.hueMs, 12800)) * 360, trailOpacity,
    halo: 1 + Math.sin(phase * Math.PI) ** 2 * 0.25,
    origin: flash(phase, [[0, 0, 0.15], [0.02, 1, 0.75], [0.08, 0.32, 0.95], [0.18, 0, 1.1], [1, 0, 1.1]]),
    meeting: flash(phase, [[0, 0, 0.2], [0.84, 0, 0.2], [0.87, 1, 1], [0.92, 0.42, 1.25], [1, 0, 1.6]]),
  };
}

export function buildContourFrame(width, height, timeMs, timing = MENU_CONTOUR_TIMING, halfWidth = FALLBACK_HALF_WIDTH, cornerRadius) {
  const shape = geometry(width, height, cornerRadius);
  if (!shape) return null;
  const motion = contourMotion(timeMs, timing);
  const { head } = motion;
  return {
    ...motion,
    branches: [-1, 1].map(side => ({ side, polygon: ribbon(shape, head, side, halfWidth), trail: ribbon(shape, head - 0.1, side, halfWidth),
      gradient: { start: unclippedPoint(shape, head - TAIL, side), end: unclippedPoint(shape, head, side) } })),
  };
}

function milliseconds(value, fallback) {
  const text = String(value || '').trim();
  return positive(Number.parseFloat(text) * (text.endsWith('ms') ? 1 : 1000), fallback);
}

export function readContourReference(document, window) {
  const stops = [...(document.querySelectorAll('#hundesalon-ai-chat-rim-gradient stop') || [])];
  const colors = stops.map(stop => stop.getAttribute('stop-color'));
  const trace = document.querySelector('#hundesalon-ai-chat .hn-ai-launcher-rim-trace');
  const durations = trace && String(window.getComputedStyle(trace).animationDuration || '').split(',');
  const rim = document.querySelector('#hundesalon-ai-chat .hn-ai-launcher-rim');
  const style = rim && window.getComputedStyle(rim);
  // Computed width excludes the launcher's hover transform and still works when
  // it is hidden. View-box lengths become CSS pixels through this scale only.
  const pixels = value => typeof value === 'string' && value.trim().endsWith('px') ? Number.parseFloat(value) : NaN;
  let width = pixels(style?.width);
  if (!(width > 0) && rim?.parentElement) {
    // display:none can leave the SVG's percentage width unresolved. The parent
    // has a definite CSS width and the same absolute gap at both SVG edges.
    const parentWidth = pixels(window.getComputedStyle(rim.parentElement).width), left = pixels(style?.left);
    if (parentWidth > 0 && Number.isFinite(left)) width = parentWidth - 2 * left;
  }
  const scale = positive(width / positive(rim?.viewBox?.baseVal?.width, 100), FALLBACK_SCALE);
  return {
    colors: colors.length === 15 && colors.every(Boolean) ? colors : MENU_CONTOUR_COLORS,
    cycleMs: milliseconds(durations?.[0], 6400), hueMs: milliseconds(durations?.[1], 12800),
    scale, halfWidth: RIBBON_HALF_WIDTH * scale, filter: style?.filter && style.filter !== 'none' ? style.filter : MENU_CONTOUR_FILTER,
  };
}

function rotateColor(color, degrees) {
  const rgb = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  if (rgb?.length !== 3 || rgb.some(value => !Number.isFinite(value))) return null;
  const angle = degrees * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  // CSS hue-rotate is an sRGB colour matrix, not HSL hue substitution.
  return [
    [.213 + .787 * c - .213 * s, .715 - .715 * c - .715 * s, .072 - .072 * c + .928 * s],
    [.213 - .213 * c + .143 * s, .715 + .285 * c + .140 * s, .072 - .072 * c - .283 * s],
    [.213 - .213 * c - .787 * s, .715 - .715 * c + .715 * s, .072 + .928 * c + .072 * s],
  ].map(row => row.reduce((sum, coefficient, index) => sum + coefficient * rgb[index], 0));
}

export function contourGradientStops(colors, degrees) {
  const denominator = Math.max(1, colors.length - 1);
  const rotated = colors.map(color => rotateColor(color, Number.isFinite(degrees) ? degrees : 0));
  if (rotated.some(color => !color)) return colors.map((color, index) => ({ offset: index / denominator, color }));
  const stops = [];
  for (let index = 0; index < rotated.length - 1; index += 1) {
    const from = rotated[index], to = rotated[index + 1], cuts = new Set([0, 1]);
    // Clamping only the original stops changes interpolation. Split at every
    // gamut crossing so this equals hue-rotate after the complete gradient.
    for (let channel = 0; channel < 3; channel += 1) for (const boundary of [0, 255]) {
      const crossing = (boundary - from[channel]) / (to[channel] - from[channel]);
      if (crossing > 0 && crossing < 1) cuts.add(crossing);
    }
    for (const progress of [...cuts].sort((a, b) => a - b)) {
      if (index && progress === 0) continue;
      const rgb = from.map((value, channel) => clamp(value + (to[channel] - value) * progress, 0, 255));
      stops.push({ offset: (index + progress) / denominator, color: `rgb(${rgb.join(' ')})` });
    }
  }
  return stops;
}

function polygon(context, points) {
  if (!points.length) return false;
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  context.closePath();
  return true;
}

function drawFlash(context, x, y, pulse, size, ratio) {
  if (pulse.opacity <= 0) return;
  context.save();
  context.translate(x, y);
  context.scale(pulse.scale, pulse.scale);
  context.globalAlpha = pulse.opacity * .76;
  const glow = context.createRadialGradient(0, 0, 0, 0, 0, size * 1.8);
  [['0', '#f8fff6'], ['0.12', '#dbffef'], ['0.36', '#53ffb5'], ['0.68', '#00ce8733'], ['1', '#00875900']]
    .forEach(([offset, color]) => glow.addColorStop(Number(offset), color));
  context.fillStyle = glow;
  context.shadowColor = 'rgba(0,230,147,.38)';
  context.shadowBlur = 2.4 * ratio;
  polygon(context, [[0, -size], [size * 0.1, -size * 0.1], [size, 0], [size * 0.1, size * 0.1], [0, size], [-size * 0.1, size * 0.1], [-size, 0], [-size * 0.1, -size * 0.1]]);
  context.fill();
  context.beginPath();
  context.arc(0, 0, 0.42, 0, Math.PI * 2);
  context.fillStyle = '#f6fff9';
  context.fill();
  context.restore();
}

function frameColors(reference, hue) {
  if (reference.colorTime !== hue) {
    reference.colorTime = hue;
    reference.colorStops = contourGradientStops(reference.colors, hue);
  }
  return reference.colorStops;
}

// Both edges share a gradient and a clock, even when their thickness differs.
function drawSocialEdges(record, elapsed, reference) {
  const { canvas, context, timing, topRows } = record;
  const { width, height } = canvas;
  const motion = contourMotion(elapsed, timing);
  const colors = frameColors(reference, motion.hue);
  const center = width / 2;
  const paint = (gradient, x, length, alpha) => {
    context.globalAlpha = alpha;
    context.fillStyle = gradient;
    context.fillRect(x, 0, length, topRows);
  };
  // Clear the extra mobile row when switching back to desktop without resizing the buffer.
  context.clearRect(0, 0, width, 2);
  context.clearRect(0, height - 1, width, 1);
  const track = context.createLinearGradient(0, 0, width, 0);
  for (const stop of colors) track.addColorStop(stop.offset, stop.color);
  paint(track, 0, width, 0.5);

  // Clip each leg separately so the tail keeps moving through the turn.
  const tail = motion.head - TAIL;
  for (const side of [-1, 1]) {
    for (const leg of [0, 0.5]) {
      const start = Math.max(leg, tail), end = Math.min(leg + 0.5, motion.head);
      if (end <= start) continue;
      const x = t => center + side * width * (leg ? 1 - t : t);
      const ray = context.createLinearGradient(x(tail), 0, x(motion.head), 0);
      ray.addColorStop(0, 'transparent');
      for (const stop of colors) ray.addColorStop(0.12 + stop.offset * 0.76, stop.color);
      ray.addColorStop(1, 'transparent');
      paint(ray, x(start), x(end) - x(start), 1);
    }
  }
  const pulse = motion.origin.opacity ? motion.origin : motion.meeting;
  if (pulse.opacity > 0) {
    const radius = 12 * record.ratio * pulse.scale;
    const flash = context.createLinearGradient(center - radius, 0, center + radius, 0);
    flash.addColorStop(0, 'transparent');
    flash.addColorStop(0.5, '#f6fff9');
    flash.addColorStop(1, 'transparent');
    paint(flash, center - radius, 2 * radius, pulse.opacity);
  }
  // Copy the finished row so gradient dithering cannot differ between edges.
  context.globalAlpha = 1;
  context.drawImage(canvas, 0, 0, width, 1, 0, height - 1, width, 1);
  return motion;
}

function contourOutline(width, height, cornerRadius) {
  const shape = geometry(width - 1, height - 1, cornerRadius);
  const outline = [];
  for (const side of [-1, 1]) {
    for (let index = 0; index <= 48; index += 1) {
      const { x, y } = pointOnCapsule(shape, (side < 0 ? index : 48 - index) / 48, side);
      outline.push([x, y]);
    }
  }
  return outline;
}

function draw(record, elapsed, reference) {
  if (record.social) return drawSocialEdges(record, elapsed, reference);
  const { context, width, height, ratio, pad } = record;
  const frame = buildContourFrame(width - 1, height - 1, elapsed, record.timing, record.halfWidth, record.cornerRadius);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width + pad * 2, height + pad * 2);
  context.save();
  context.globalCompositeOperation = 'source-over';
  context.translate(pad + 0.5, pad + 0.5);
  polygon(context, record.outline);
  context.lineWidth = 0.23;
  context.strokeStyle = 'rgba(0,220,150,.04)';
  context.shadowColor = `rgba(0,220,150,${0.12 * frame.halo})`;
  context.shadowBlur = 2.8 * ratio;
  context.stroke();
  context.shadowColor = 'transparent';
  context.shadowBlur = 0;
  const colors = frameColors(reference, frame.hue);
  for (const branch of frame.branches) {
    if (branch.trail.length) {
      // Paint only the native Gaussian shadow. The solid source is off-canvas;
      // shadowBlur=2*sigma and offsets use backing pixels, independent of CTM.
      const shift = width + pad * 2;
      context.save();
      context.translate(-shift, 0);
      context.globalAlpha = frame.trailOpacity * .72;
      context.fillStyle = '#00e897';
      context.shadowColor = '#00e897';
      context.shadowOffsetX = shift * ratio;
      context.shadowBlur = 2 * TRAIL_SIGMA * reference.scale * ratio;
      polygon(context, branch.trail);
      context.fill();
      context.restore();
    }
    if (polygon(context, branch.polygon)) {
      const { start, end } = branch.gradient;
      const gradient = context.createLinearGradient(start.x, start.y, end.x, end.y);
      colors.forEach(stop => gradient.addColorStop(stop.offset, stop.color));
      context.globalAlpha = 1;
      context.fillStyle = gradient;
      context.fill();
    }
  }
  context.globalAlpha = 1;
  const size = clamp(height * 0.10, 2.1, 3.45);
  drawFlash(context, (width - 1) / 2, height - 1, frame.origin, size, ratio);
  drawFlash(context, (width - 1) / 2, 0, frame.meeting, size, ratio);
  context.restore();
  return frame;
}

export const MENU_CONTOUR_STYLES = `
.header .social-bar,
.weather-forecast-card__rim {
  --social-rgb-stops: ${MENU_CONTOUR_COLORS.join(', ')};
  --social-rgb-cycle: ${MENU_CONTOUR_TIMING.cycleMs}ms;
  --social-rgb-hue: ${MENU_CONTOUR_TIMING.hueMs}ms;
}
:is([data-price-breeds-toggle], .weather-header-card__toggle)[data-menu-contour] { position:relative; overflow:visible!important; isolation:isolate; border-radius:999px!important; }
:is([data-opening-contour], #mobile-nav, [data-price-breeds-toggle], .weather-header-card__toggle)[data-menu-contour] > canvas.site-menu-contour,
.weather-header-preview :is([data-price-breeds-toggle], .weather-header-card__toggle)[data-menu-contour] > canvas.site-menu-contour {
  position:absolute!important; inset:auto!important; display:block!important;
  min-width:0!important; min-height:0!important; max-width:none!important; max-height:none!important;
  border:0!important; border-radius:0!important; background:transparent!important;
  clip-path:none!important; -webkit-mask:none!important; mask:none!important;
  transform:none!important; filter:var(--menu-contour-filter,${MENU_CONTOUR_FILTER})!important; opacity:1!important; pointer-events:none!important; z-index:2;
}
:is([data-price-breeds-toggle], .weather-header-card__toggle)[data-menu-contour='ready']::before { display:none!important; }
/* Follow the 32px glass, with a 2px halo gap inside the 44px touch target. */
.weather-header-dropdown ${LOCATION_BUTTON} > .hn-ai-launcher-rim {
  position: absolute !important;
  inset: 4px !important;
  margin: 0 !important; /* Neutralize the button’s space-x-1 between children. */
  width: calc(100% - 8px) !important;
  height: calc(100% - 8px) !important;
  min-width: 0 !important;
  overflow: visible !important;
  fill: none;
  filter: ${MENU_CONTOUR_FILTER};
  pointer-events: none;
  z-index: 1;
}
#mobile-nav[data-menu-contour='ready']::after { display:none!important; }
`;

export function initMenuContours(environment = globalThis, createLauncherRim) {
  const window = environment.window || environment;
  const document = environment.document || window.document;
  if (!document || typeof window.requestAnimationFrame !== 'function') return null;
  if (instances.has(document)) return instances.get(document);
  const Mutation = environment.MutationObserver || window.MutationObserver;
  const Intersection = environment.IntersectionObserver || window.IntersectionObserver;
  const Resize = environment.ResizeObserver || window.ResizeObserver;
  const reducedOpeningMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const bindings = new WeakMap(), failed = new WeakSet(), records = new Set(), roots = new Map();
  const locationRims = new Map();
  let nextRimId = 0;
  let reference = readContourReference(document, window);
  let disposed = false, suspended = false, frameId = 0, scanPending = false, origin = null;
  const addStyle = root => {
    const container = root === document ? document.head : root;
    if (!container || root.querySelector('style[data-menu-contour-styles]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-menu-contour-styles', '');
    style.textContent = MENU_CONTOUR_STYLES;
    container.appendChild(style);
  };
  const remove = record => {
    intersection?.unobserve(record.target);
    resize?.unobserve(record.target);
    record.stateObserver?.disconnect();
    record.canvas.removeEventListener('contextlost', record.onLost);
    record.canvas.removeEventListener('contextrestored', record.onRestored);
    if (record.retry !== null) window.clearTimeout(record.retry);
    if (record.width && record.canvas.width) record.canvas.width = 0;
    record.context = null;
    record.canvas.remove();
    record.target.removeAttribute('data-menu-contour');
    bindings.delete(record.target);
    records.delete(record);
  };
  // Reading innerWidth or visualViewport between canvas writes can force
  // layout of the entire page. Refresh on zoom, resize and lifecycle scans.
  let mobileLayout, pixelRatio;
  const refreshViewport = () => {
    mobileLayout = window.innerWidth <= 900;
    pixelRatio = Math.min(3, positive(window.devicePixelRatio, 1) * positive(window.visualViewport?.scale, 1));
  };
  // Even assigning the current size resets the canvas and its drawing state.
  const sizeBuffer = (canvas, width, height) => {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  };
  const measure = record => {
    const width = record.target.offsetWidth, height = record.target.offsetHeight;
    if (!(width > 1 && height > 1)) return false;
    const style = window.getComputedStyle(record.target);
    const ratio = pixelRatio;
    record.width = width; record.height = height; record.ratio = ratio;
    record.timing = { cycleMs: milliseconds(style.getPropertyValue('--menu-contour-cycle'), reference.cycleMs), hueMs: reference.hueMs };
    if (record.social) {
      const inset = Number.parseFloat(style.getPropertyValue('--social-divider-inset')) || 0;
      sizeBuffer(record.canvas, Math.round(width * ratio), Math.max(2, Math.round((height - 2 * inset) * ratio)));
      // Keep the bottom hairline intact. Only the mobile edge over the sky needs extra coverage.
      record.topRows = mobileLayout && ratio >= 2 && record.canvas.height > 2 ? 2 : 1;
      record.canvas.style.setProperty('opacity', String(Math.min(1, 0.3 * ratio)));
      record.dirty = false;
      return true;
    }
    record.halfWidth = positive(Number.parseFloat(style.getPropertyValue('--menu-contour-half-width')), record.panel ? .17 : reference.halfWidth);
    const opening = isOpeningContour(record.target);
    if (record.target.classList.contains('opening-button-contour') || record.target.classList.contains('weather-header-card__toggle')) record.halfWidth *= 0.5;
    record.cornerRadius = record.panel || opening ? Math.max(0, (Number.parseFloat(style.borderTopLeftRadius) || 0) - 0.5) : undefined;
    record.outline = contourOutline(width, height, record.cornerRadius);
    // The opening dialog has only 4px below the card on short phones.
    const pad = opening ? 4 : PAD;
    record.pad = pad;
    sizeBuffer(record.canvas, Math.ceil((width + pad * 2) * ratio), Math.ceil((height + pad * 2) * ratio));
    record.canvas.style.setProperty('--menu-contour-filter', reference.filter);
    for (const [name, value] of Object.entries({
      left: -pad - (Number.parseFloat(style.borderLeftWidth) || 0), top: -pad - (Number.parseFloat(style.borderTopWidth) || 0),
      width: width + pad * 2, height: height + pad * 2,
    })) record.canvas.style.setProperty(name, `${value}px`, 'important');
    record.dirty = false;
    return true;
  };
  const active = record => {
    if (record.lost || record.retry !== null) return false;
    // IntersectionObserver still reports the underlying price buttons and
    // the translated header as visible while the mobile curtain is open.
    if (mobileLayout && document.body?.classList.contains('header-weather-expanded') &&
        !record.panel && !isOpeningContour(record.target)) return false;
    return !record.panel || (record.target.classList.contains('active') &&
      record.target.getAttribute('aria-hidden') === 'false' && !record.target.hidden && !record.target.inert);
  };
  const hasVisible = () => [...records].some(record => record.visible && record.target.isConnected && active(record));
  const inView = target => {
    const bounds = target.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < window.innerHeight;
  };
  const run = () => {
    if (disposed || suspended || document.hidden || !hasVisible()) {
      if (frameId) window.cancelAnimationFrame(frameId);
      frameId = 0;
    } else if (!frameId) frameId = window.requestAnimationFrame(tick);
  };
  const acquire = record => {
    if (!record.context) {
      record.context = record.canvas.getContext('2d');
      if (!record.context) {
        // A temporary resource limit may yield null with no restoration event.
        // Leave the CSS rim intact, retrying outside the paint loop.
        record.retry = window.setTimeout(() => {
          record.retry = null;
          if (records.has(record)) run();
        }, record.delay);
        record.delay = Math.min(5000, record.delay * 2);
        return false;
      }
      record.delay = 250;
    }
    if (record.context.isContextLost?.()) { record.onLost(); return false; }
    return true;
  };
  const tick = timestamp => {
    frameId = 0;
    if (disposed || suspended || document.hidden) return;
    if (origin === null) origin = timestamp;
    const noticeOpen = document.documentElement.classList.contains('booking-opening-notice-open');
    for (const record of [...records]) {
      // React can reuse a recovery DIV as the card without removing our attributes.
      if (!record.target.isConnected || !isContourTarget(record.target)) { remove(record); continue; }
      if (!record.visible || !active(record) || (noticeOpen && !isOpeningContour(record.target))) {
        record.lastTimestamp = null;
        continue;
      }
      try {
        // Paint on display ticks (30 Hz at 60, 40 at 120, 45 at 90).
        // A late tick can advance the next deadline, never queue extra draws.
        if (!record.dirty && record.lastTimestamp !== null && timestamp + .1 < record.nextPaint) continue;
        if ((record.dirty || pixelRatio !== record.ratio) && !measure(record)) { record.visible = false; record.lastTimestamp = null; continue; }
        if (!acquire(record)) continue;
        if (record.panel && record.lastTimestamp !== null) record.elapsed += Math.max(0, timestamp - record.lastTimestamp);
        record.nextPaint = record.lastTimestamp === null ? timestamp + PAINT_INTERVAL
          : clamp(record.nextPaint + MAX_INTERVAL, timestamp + 12, timestamp + PAINT_INTERVAL);
        record.lastTimestamp = timestamp;
        draw(record, record.panel ? record.elapsed : timestamp - origin, reference);
        if (record.target.getAttribute('data-menu-contour') !== 'ready') record.target.setAttribute('data-menu-contour', 'ready');
      } catch {
        if (record.context?.isContextLost?.()) record.onLost();
        else { failed.add(record.target); remove(record); }
      }
    }
    run();
  };
  const intersection = Intersection && new Intersection(entries => {
    for (const entry of entries) {
      const record = bindings.get(entry.target);
      if (record) { record.visible = entry.isIntersecting; if (!record.visible) record.lastTimestamp = null; }
    }
    run();
  });
  const resize = Resize && new Resize(entries => {
    refreshReference();
    for (const entry of entries) {
      const record = bindings.get(entry.target);
      if (record) { record.dirty = true; if (!intersection) record.visible = inView(record.target); }
    }
    run();
  });
  const bind = target => {
    if (bindings.has(target) || failed.has(target) || !target.isConnected || !isContourTarget(target)) return;
    const canvas = document.createElement('canvas');
    if (typeof canvas.getContext !== 'function') { failed.add(target); return; }
    const social = isSocialBar(target);
    canvas.className = social ? 'social-divider-edges' : 'site-menu-contour';
    canvas.setAttribute('aria-hidden', 'true');
    const record = { target, canvas, context: null, social, visible: inView(target), panel: target.id === 'mobile-nav',
      lost: false, retry: null, delay: 250,
      dirty: true, ratio: 0, width: 0, height: 0,
      elapsed: 0, lastTimestamp: null };
    // Let the browser restore 2D contexts. Cancelling contextlost opts out.
    record.onLost = () => {
      if (record.lost) return;
      record.lost = true;
      record.context = null;
      record.lastTimestamp = null;
      target.setAttribute('data-menu-contour', 'pending');
      run();
    };
    record.onRestored = () => {
      if (record.retry !== null) window.clearTimeout(record.retry);
      record.retry = null;
      record.context = null;
      record.lost = false;
      record.dirty = true;
      run();
    };
    canvas.addEventListener('contextlost', record.onLost);
    canvas.addEventListener('contextrestored', record.onRestored);
    bindings.set(target, record); records.add(record);
    addStyle(target.getRootNode());
    target.setAttribute('data-menu-contour', 'pending');
    target.appendChild(canvas);
    intersection?.observe(target); resize?.observe(target);
    if (record.panel && Mutation) {
      record.stateObserver = new Mutation(() => {
        record.dirty = true;
        if (!active(record)) record.lastTimestamp = null;
        if (!intersection) record.visible = inView(target);
        run();
      });
      record.stateObserver.observe(target, { attributes: true, attributeFilter: ['class', 'aria-hidden', 'hidden', 'inert'] });
    }
  };
  // A text tick, canvas swap or animated forecast must not force a new
  // document-wide scan and a synchronous read of the launcher's CSS.
  const affectsContours = (mutations, selector) => {
    if (!mutations.length) return true;
    const relevant = node => node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector));
    return mutations.some(mutation => mutation.type === 'attributes' ||
      Array.from(mutation.addedNodes).some(relevant) || Array.from(mutation.removedNodes).some(relevant));
  };
  const pageTargets = WEATHER_HOST + ', [data-price-breeds-toggle], .social-bar, #mobile-nav, [data-opening-contour], ' +
    '.site-menu-contour, .social-divider-edges, #hundesalon-ai-chat, .hn-ai-launcher-rim, #hundesalon-ai-chat-rim-gradient, stop';
  const scheduleScan = () => {
    if (scanPending || disposed) return;
    scanPending = true;
    Promise.resolve().then(() => { scanPending = false; if (!disposed) scan(); });
  };
  const refreshReference = () => {
    const next = readContourReference(document, window);
    if (next.scale === reference.scale && next.filter === reference.filter && next.cycleMs === reference.cycleMs
      && next.hueMs === reference.hueMs && next.colors.join('|') === reference.colors.join('|')) return;
    reference = next;
    for (const record of records) record.dirty = true;
  };
  const scan = () => {
    if (disposed) return;
    refreshViewport();
    refreshReference();
    for (const record of [...records]) if (!record.target.isConnected || !isContourTarget(record.target) || record.canvas.parentNode !== record.target) remove(record);
    for (const record of records) {
      if (!intersection) record.visible = inView(record.target);
      if (!resize) record.dirty = true;
    }
    for (const [button, rim] of locationRims) {
      if (!button.isConnected || !button.matches(LOCATION_BUTTON) || rim.parentNode !== button) {
        rim.remove();
        locationRims.delete(button);
      }
    }
    for (const [root, entry] of roots) if (!entry.host.isConnected || entry.host.shadowRoot !== root) { entry.observer?.disconnect(); roots.delete(root); }
    document.querySelectorAll('[data-price-breeds-toggle]').forEach(bind);
    document.querySelectorAll('.header .social-bar').forEach(bind);
    document.querySelectorAll('#mobile-nav').forEach(bind);
    document.querySelectorAll('[data-opening-contour]').forEach(target => {
      if (!reducedOpeningMotion?.matches) bind(target);
      else if (bindings.has(target)) remove(bindings.get(target));
    });
    document.querySelectorAll(WEATHER_HOST).forEach(host => {
      const root = host.shadowRoot;
      if (!root) return;
      if (!roots.has(root)) {
        const observer = Mutation && new Mutation(records => {
          if (affectsContours(records, `.weather-header-card__toggle, .site-menu-contour, ${LOCATION_BUTTON}, .hn-ai-launcher-rim`)) scheduleScan();
        });
        observer?.observe(root, { childList: true, subtree: true });
        roots.set(root, { host, observer });
      }
      root.querySelectorAll('.weather-header-card__toggle').forEach(bind);
      if (createLauncherRim) root.querySelectorAll(LOCATION_BUTTON).forEach(button => {
        if (locationRims.has(button)) return;
        addStyle(root);
        const rim = createLauncherRim(`weather-location-${++nextRimId}`);
        button.appendChild(rim);
        locationRims.set(button, rim);
      });
    });
    run();
  };
  const observer = Mutation && new Mutation(records => {
    if (affectsContours(records, pageTargets)) scheduleScan();
  });
  const pause = () => {
    if (frameId) window.cancelAnimationFrame(frameId);
    frameId = 0;
    for (const record of records) record.lastTimestamp = null;
  };
  const visibility = () => { if (document.hidden) pause(); else { scan(); run(); } };
  const pageHide = event => { suspended = true; pause(); if (!event.persisted) api.dispose(); };
  const pageShow = () => { suspended = false; scan(); run(); };
  const viewport = () => {
    refreshViewport();
    refreshReference();
    for (const record of records) record.dirty = true;
    if (!intersection) scan(); else run();
  };
  const api = {
    refresh: scan,
    getDiagnostics: () => ({ bound: records.size, visible: [...records].filter(record => record.visible && active(record)).length, running: Boolean(frameId),
      cycleMs: reference.cycleMs, colorCount: reference.colors.length }),
    dispose() {
      if (disposed) return;
      disposed = true; pause(); observer?.disconnect(); intersection?.disconnect(); resize?.disconnect();
      for (const entry of roots.values()) entry.observer?.disconnect();
      roots.clear();
      for (const rim of locationRims.values()) rim.remove();
      locationRims.clear();
      for (const record of [...records]) remove(record);
      document.removeEventListener('visibilitychange', visibility);
      reducedOpeningMotion?.removeEventListener('change', scheduleScan);
      window.removeEventListener('site-shell:weather-ready', scheduleScan);
      window.removeEventListener('site-shell:weather-toggle', run);
      window.removeEventListener('pagehide', pageHide); window.removeEventListener('pageshow', pageShow);
      window.removeEventListener('resize', viewport); window.visualViewport?.removeEventListener('resize', viewport);
      instances.delete(document);
    },
  };
  instances.set(document, api);
  observer?.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-weather-mounted'] });
  document.addEventListener('visibilitychange', visibility);
  reducedOpeningMotion?.addEventListener('change', scheduleScan);
  window.addEventListener('site-shell:weather-ready', scheduleScan);
  window.addEventListener('site-shell:weather-toggle', run);
  window.addEventListener('pagehide', pageHide); window.addEventListener('pageshow', pageShow);
  window.addEventListener('resize', viewport, { passive: true }); window.visualViewport?.addEventListener('resize', viewport, { passive: true });
  scan();
  return api;
}

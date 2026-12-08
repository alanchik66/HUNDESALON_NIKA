// Decorative lightning for forecast scenes, not a depiction of live strikes.
const PERIOD = 12;
const PRIMARY = .09;
const RETURN_START = .145;
const RETURN_END = .23;

function sample(value) {
  value = Math.imul(value ^ value >>> 16, 0x7feb352d);
  value = Math.imul(value ^ value >>> 15, 0x846ca68b);
  return ((value ^ value >>> 16) >>> 0) / 4294967296;
}

export function forecastLightningAt(time, seed) {
  if (!Number.isFinite(time) || time < 0) return null;
  const event = Math.floor(time / PERIOD);
  const eventSeed = (seed ^ Math.imul(event + 1, 0x9e3779b9)) >>> 0;
  // Jitter within distant buckets, so there are always several quiet seconds
  // between events and never more than two low-contrast pulses per second.
  const age = time - event * PERIOD - (3.15 + sample(eventSeed) * 5);
  const stroke = age >= 0 && age < PRIMARY ? (1 - age / PRIMARY) ** 2
    : age >= RETURN_START && age < RETURN_END ? .30 * (1 - (age - RETURN_START) / (RETURN_END - RETURN_START)) ** 2 : 0;
  if (!stroke) return null;
  return {
    strength: stroke, seed: eventSeed,
    x: .30 + sample(eventSeed ^ 0x41859283) * .54,
    y: .22 + sample(eventSeed ^ 0x37536e1d) * .20,
    sheet: sample(eventSeed ^ 0x3e7dd13c) < .57,
  };
}

function addPath(context, points) {
  const [first, ...rest] = points;
  context.moveTo(first.x, first.y);
  for (const point of rest) context.lineTo(point.x, point.y);
}

function boltPaths(origin, height, seed) {
  const steps = 7 + Math.floor(sample(seed ^ 0x203ad31b) * 5);
  const length = height * (.20 + sample(seed ^ 0xb83f223e) * .11);
  const lean = (sample(seed ^ 0x23205a54) - .5) * length * .82;
  const trunk = [origin];
  let wander = 0;
  for (let index = 1; index <= steps; index++) {
    const noise = sample(seed ^ Math.imul(index, 0x12779417)) - .5;
    wander = wander * .58 + noise * length * .34;
    trunk.push({ x: origin.x + lean * index / steps + wander, y: origin.y + length * index / steps });
  }

  const paths = [trunk];
  for (let fork = 0; fork < 2; fork++) {
    const k = seed ^ Math.imul(fork + 1, 0xae35a7bd);
    const start = trunk[Math.floor(steps * (.31 + .25 * fork))];
    const branch = [start];
    const direction = fork === 0 ? -1 : 1;
    const run = length * (.13 + sample(k) * .19);
    for (let index = 1; index <= 4; index++) {
      const t = index / 4;
      const kink = (sample(k ^ Math.imul(index, 0x12f769dd)) - .5) * run * .42;
      branch.push({ x: start.x + direction * run * t + kink, y: start.y + run * (t + .14 * t * t) });
    }
    paths.push(branch);
  }
  return paths;
}

export function drawForecastLightning(context, frame, seed) {
  const { width, height, time } = frame;
  if (width <= 0 || height <= 0) return false;
  const event = forecastLightningAt(time, seed);
  if (!event) return false;
  const { strength, sheet } = event;
  const origin = { x: width * event.x, y: height * event.y };
  const radius = Math.max(1, Math.min(height * .43, width * .26));
  context.save();
  // Light is scattered around the top of the cloud, not across the whole card.
  const glow = context.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, radius);
  glow.addColorStop(0, `rgba(198, 213, 237, ${strength * (sheet ? .24 : .22)})`);
  glow.addColorStop(.4, `rgba(184, 203, 233, ${strength * .10})`);
  glow.addColorStop(1, 'rgba(184, 203, 233, 0)');
  context.fillStyle = glow;
  context.fillRect(origin.x - radius, origin.y - radius, radius * 2, radius * 2);

  if (!sheet) {
    const paths = boltPaths(origin, height, event.seed);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    for (const [index, points] of paths.entries()) {
      context.beginPath();
      addPath(context, points);
      context.lineWidth = Math.max(.55, height * (index ? .007 : .010));
      context.strokeStyle = `rgba(177, 200, 237, ${strength * (index ? .16 : .23)})`;
      context.stroke();
      context.lineWidth = Math.max(.28, height * (index ? .0022 : .0034));
      context.strokeStyle = `rgba(236, 243, 255, ${strength * (index ? .39 : .63)})`;
      context.stroke();
    }
  }
  context.restore();
  return true;
}

/** The full scene uses the same low-contrast timeline without a second WebGL renderer. */
export function mountWeatherLightning(canvas, seed) {
  const doc = canvas.ownerDocument, view = doc.defaultView;
  const context = canvas.getContext('2d');
  if (!view || !context || !view.requestAnimationFrame) return () => {};
  const reduced = view.matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0, last = null, elapsed = 0, visible = true, painted = false, disposed = false;
  function clear() {
    if (painted) context.clearRect(0, 0, canvas.width, canvas.height);
    painted = false;
  }
  function stop() {
    if (raf) view.cancelAnimationFrame(raf);
    raf = 0;
    last = null;
    clear();
  }
  function tick(now) {
    raf = 0;
    if (disposed || reduced.matches || doc.hidden || !visible || !canvas.isConnected) { stop(); return; }
    if (last !== null) elapsed += Math.min(.09, (now - last) / 1000);
    last = now;
    const event = forecastLightningAt(elapsed, seed);
    clear();
    if (event) {
      const dpr = Math.min(1.75, view.devicePixelRatio || 1);
      const width = Math.round(canvas.clientWidth * dpr), height = Math.round(canvas.clientHeight * dpr);
      if (width > 0 && height > 0) {
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        painted = drawForecastLightning(context, { width, height, time: elapsed }, seed);
      }
    }
    raf = view.requestAnimationFrame(tick);
  }
  function sync() {
    if (disposed || reduced.matches || doc.hidden || !visible) stop();
    else if (!raf) raf = view.requestAnimationFrame(tick);
  }
  const observer = view.IntersectionObserver ? new view.IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting);
    sync();
  }) : null;
  observer?.observe(canvas);
  doc.addEventListener('visibilitychange', sync);
  if (reduced.addEventListener) reduced.addEventListener('change', sync);
  else reduced.addListener?.(sync);
  sync();
  return () => {
    disposed = true;
    stop();
    observer?.disconnect();
    doc.removeEventListener('visibilitychange', sync);
    if (reduced.removeEventListener) reduced.removeEventListener('change', sync);
    else reduced.removeListener?.(sync);
  };
}

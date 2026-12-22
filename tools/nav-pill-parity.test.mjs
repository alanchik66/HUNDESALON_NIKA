import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { capsulePoint, contourHalfWidth, buildContourFrame, contourGradientStops, readContourReference, initMenuContours,
  MENU_CONTOUR_COLORS, MENU_CONTOUR_TIMING, MENU_CONTOUR_FILTER, MENU_CONTOUR_STYLES } from '../assets/js/menu-contour.js';

const source = readFileSync(new URL('../assets/js/main.js', import.meta.url), 'utf8');

test('price categories use the same plasma effect as gallery tabs', () => {
  const effects = source.slice(source.indexOf('const isNavPillActive ='), source.indexOf('const siteArrowActivationAnimations ='));
  assert.ok(effects.includes('.filter-btn'));
  assert.ok(effects.includes("addEventListener('mouseenter'"));
  assert.ok(effects.includes("addEventListener('focus'"));
  assert.ok(effects.includes('playNavPillClickFlash(link);'));
  assert.ok(!effects.includes('data-price-section-action'));
  assert.ok(!source.includes('mountPlasmaGlobe'));
});

test('capsule contours follow wide, tiny and circular buttons with mirrored outward normals', () => {
  for (const [width, height] of [[240, 44], [74, 18], [64, 64], [30, 80]]) {
    assert.deepEqual(capsulePoint(width, height, 0), { x: width / 2, y: height, nx: 0, ny: 1 });
    const top = capsulePoint(width, height, 1);
    assert.ok(Math.abs(top.x - width / 2) < 1e-9 && Math.abs(top.y) < 1e-9);
    for (let index = 0; index <= 100; index += 1) {
      const left = capsulePoint(width, height, index / 100);
      const right = capsulePoint(width, height, index / 100, 1);
      assert.ok(left.x >= -1e-9 && left.x <= width / 2 + 1e-9 && left.y >= -1e-9 && left.y <= height + 1e-9);
      assert.ok(Math.abs(left.x + right.x - width) < 1e-9);
      assert.equal(left.y, right.y);
      assert.ok(Math.abs(Math.hypot(left.nx, left.ny) - 1) < 1e-9);
    }
  }
  assert.equal(capsulePoint(0, 20, 0), null);
  assert.equal(capsulePoint(20, NaN, 0), null);
  assert.equal(contourHalfWidth(0), 0);
  assert.equal(contourHalfWidth(1), 0);
  assert.equal(contourHalfWidth(0.5), .32 * (.325 / .48));
  assert.ok(contourHalfWidth(0.01) < 0.002, 'both tips taper below a visible round line cap');
});

test('the real contour frame preserves the assistant cycle, trailing ribbon and separate origin and meeting flashes', () => {
  const frame = phase => buildContourFrame(240, 44, phase * MENU_CONTOUR_TIMING.cycleMs);
  assert.equal(frame(0).head, 0);
  assert.equal(frame(0.84).head, 1, 'the heads meet exactly at the upper midpoint');
  assert.equal(frame(0.02).origin.opacity, 1);
  assert.equal(frame(0.02).meeting.opacity, 0);
  assert.equal(frame(0.87).meeting.opacity, 1);
  assert.equal(frame(0.87).origin.opacity, 0);
  assert.equal(frame(0.5).trailOpacity, 0.36);
  assert.equal(frame(0).trailOpacity, 0);
  assert.deepEqual({ ...frame(0), hue: 180 }, frame(1), 'the geometry repeats while its slower colour cycle continues');
  assert.deepEqual(frame(0), frame(2), 'geometry and colour repeat together without a seam after 12.8 seconds');
  assert.equal(buildContourFrame(240, 44, 6400).hue, 180);
  assert.equal(buildContourFrame(240, 44, 12800).hue, 0);
  assert.equal(buildContourFrame(0, 44, 0), null);
  const middle = frame(0.5);
  assert.ok(middle.branches.every(branch => branch.polygon.length === 66 && branch.trail.length === 66));
  assert.notDeepEqual(middle.branches[0].polygon, middle.branches[0].trail, 'the emerald afterglow follows behind the moving light');
  const [left, right] = middle.branches;
  left.polygon.forEach(([x, y], index) => {
    assert.ok(Math.abs(x + right.polygon[index][0] - 240) < 1e-9);
    assert.ok(Math.abs(y - right.polygon[index][1]) < 1e-9);
  });
});

test('rounded rectangular contours follow actual menu corners and retain mirrored bottom-to-top paths', () => {
  const width = 360, height = 420, radius = 28;
  const edge = width / 2 - radius, arc = Math.PI * radius / 2, vertical = height - 2 * radius;
  const length = 2 * edge + 2 * arc + vertical;
  for (const [distance, x, y] of [[0, 180, 420], [edge, 28, 420], [edge + arc, 0, 392],
    [edge + arc + vertical, 0, 28], [edge + 2 * arc + vertical, 28, 0], [length, 180, 0]]) {
    const left = capsulePoint(width, height, distance / length, -1, radius);
    const right = capsulePoint(width, height, distance / length, 1, radius);
    assert.ok(Math.abs(left.x - x) < 1e-9 && Math.abs(left.y - y) < 1e-9);
    assert.ok(Math.abs(left.x + right.x - width) < 1e-9 && left.y === right.y);
    assert.ok(Math.abs(Math.hypot(left.nx, left.ny) - 1) < 1e-9);
  }
  const rectangular = buildContourFrame(width, height, 3200, MENU_CONTOUR_TIMING, 1, radius);
  const capsule = buildContourFrame(width, height, 3200);
  assert.notDeepEqual(rectangular.branches[0].polygon, capsule.branches[0].polygon);
  assert.equal(rectangular.head, capsule.head, 'corner geometry does not change the shared cycle');
  assert.deepEqual(capsulePoint(width, height, 0.5, -1, 500), capsulePoint(width, height, 0.5), 'oversized radii clamp to the capsule limit');
  for (const corner of [0, -2, radius]) {
    for (const branch of buildContourFrame(width, height, 3200, MENU_CONTOUR_TIMING, 1, corner).branches) {
      assert.ok(branch.polygon.every(point => point.every(Number.isFinite)), 'square and rounded corners never divide by zero');
    }
  }
});

test('both ends of each visible ribbon and afterglow taper to points through the entire cycle', () => {
  for (const [width, height, radius] of [[240, 44], [64, 64], [360, 420, 28]]) {
    for (const phase of [.2, .3, .5, .82, .9, .95]) {
      const { branches } = buildContourFrame(width, height, phase * MENU_CONTOUR_TIMING.cycleMs, MENU_CONTOUR_TIMING, 1, radius);
      for (const points of branches.flatMap(({ polygon, trail }) => [polygon, trail])) {
        if (!points.length) continue;
        const widths = points.slice(0, points.length / 2).map(([x, y], index) => {
          const [innerX, innerY] = points[points.length - 1 - index];
          return Math.hypot(x - innerX, y - innerY);
        });
        const peak = Math.max(...widths);
        assert.ok(peak > 0);
        assert.equal(widths[0], 0);
        assert.equal(widths.at(-1), 0);
        assert.ok(widths[1] < peak * .16 && widths.at(-2) < peak * .16, 'each tip stays thin just inside its endpoint');
      }
    }
  }
});

function events(target = {}) {
  const listeners = new Map();
  return Object.assign(target, {
    listeners,
    addEventListener(name, callback) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(callback); },
    removeEventListener(name, callback) { listeners.get(name)?.delete(callback); },
    fire(name, event = {}) { for (const callback of [...(listeners.get(name) || [])]) callback(event); },
  });
}

function contourEnvironment({ count = 1, contextFailure = false, assistantWidth, nav = false } = {}) {
  const frames = new Map(), observers = { mutation: [], intersection: [], resize: [] };
  const document = events({ hidden: false, targets: [], hosts: [] });
  class Node {
    constructor(tag, root = document) {
      this.tag = tag; this.root = root; this.children = []; this.attributes = new Map(); this.attributeWrites = 0;
      this.values = new Map(); this.style = { setProperty: (name, value) => this.values.set(name, value) };
      this.isConnected = true;
      this.classNames = new Set();
      this.classList = { contains: name => this.classNames.has(name), add: name => this.classNames.add(name), remove: name => this.classNames.delete(name) };
    }
    appendChild(node) { this.children.push(node); node.parentNode = this; node.root = this.root; return node; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(node => node !== this); this.parentNode = null; this.isConnected = false; }
    setAttribute(name, value) { this.attributes.set(name, value); this.attributeWrites += 1; }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    getRootNode() { return this.root; }
    querySelector(selector) { return selector === 'style[data-menu-contour-styles]' ? this.children.find(node => node.attributes.has('data-menu-contour-styles')) || null : null; }
  }
  const makeContext = () => {
    const statistics = { draws: 0, transforms: [], fills: [], gradients: [], strips: [], copies: [] };
    const states = [], names = ['globalAlpha', 'globalCompositeOperation', 'fillStyle', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY'];
    let transform = [1, 0, 0, 1, 0, 0], points = [];
    const point = (x, y) => [transform[0] * x + transform[2] * y + transform[4], transform[1] * x + transform[3] * y + transform[5]];
    const gradient = (kind, coordinates) => {
      const value = { kind, coordinates, stops: [], addColorStop(offset, color) {
        assert.ok(Number.isFinite(offset) && offset >= 0 && offset <= 1);
        this.stops.push({ offset, color });
      } };
      statistics.gradients.push(value);
      return value;
    };
    const target = {
      statistics,
      globalAlpha: 1, globalCompositeOperation: 'source-over', shadowColor: 'transparent', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
      clearRect() { if (contextFailure) throw Error('Canvas disabled'); statistics.draws += 1; },
      fillRect(x, y, width, height) { statistics.strips.push({ x, y, width, height, paint: this.fillStyle }); },
      drawImage(source, ...rects) { statistics.copies.push({ source, rects, alpha: this.globalAlpha }); },
      setTransform(...values) { statistics.transforms.push(values); transform = values; },
      translate(x, y) { const [px, py] = point(x, y); transform = [...transform.slice(0, 4), px, py]; },
      scale(x, y) { transform = [transform[0] * x, transform[1] * x, transform[2] * y, transform[3] * y, ...transform.slice(4)]; },
      save() { states.push({ transform: [...transform], values: names.map(name => this[name]) }); },
      restore() { const state = states.pop(); transform = state.transform; names.forEach((name, index) => { this[name] = state.values[index]; }); },
      beginPath() { points = []; }, moveTo(x, y) { points.push(point(x, y)); }, lineTo(x, y) { points.push(point(x, y)); },
      fill() { statistics.fills.push({ points: [...points], transform: [...transform], ...Object.fromEntries(names.map(name => [name, this[name]])) }); },
      createLinearGradient: (...values) => gradient('linear', values), createRadialGradient: (...values) => gradient('radial', values),
    };
    const context = new Proxy(target, { get: (value, name) => name in value ? value[name] : () => {} });
    return context;
  };
  const makeAssistant = width => ({ width, filter: MENU_CONTOUR_FILTER,
    rim: { getBoundingClientRect() { throw Error('A hover-transformed box is not the reference geometry'); } }, trace: {} });
  let assistant = assistantWidth == null ? null : makeAssistant(assistantWidth);
  document.head = new Node('head'); document.documentElement = new Node('html');
  document.createElement = tag => {
    const node = new Node(tag);
    if (tag === 'canvas') {
      events(node);
      node.context = makeContext(); node.requests = 0; node.sizes = [];
      node.getContext = () => { node.requests++; return node.context; };
      for (const key of ['width', 'height']) {
        let value = key === 'width' ? 300 : 150;
        Object.defineProperty(node, key, {
          get: () => value,
          set: next => { node.sizes.push([key, next]); value = next; },
        });
      }
    }
    return node;
  };
  document.querySelector = selector => selector === 'style[data-menu-contour-styles]' ? document.head.querySelector(selector)
    : selector === '#hundesalon-ai-chat .hn-ai-launcher-rim' ? assistant?.rim || null
      : selector === '#hundesalon-ai-chat .hn-ai-launcher-rim-trace' ? assistant?.trace || null : null;
  document.querySelectorAll = selector => selector === '[data-price-breeds-toggle]' ? document.targets.filter(target => target.isConnected)
    : selector === '.header .social-bar' ? document.social ? [document.social] : []
    : selector === '.header-weather-widget[data-weather-widget]' ? document.hosts.filter(host => host.isConnected)
      : selector === '#mobile-nav' ? document.nav?.isConnected ? [document.nav] : []
      : assistant && selector === '#hundesalon-ai-chat-rim-gradient stop'
        ? MENU_CONTOUR_COLORS.map(color => ({ getAttribute: () => color })) : [];
  class Observer {
    constructor(callback, type) { this.callback = callback; this.targets = new Set(); this.options = new Map(); observers[type].push(this); }
    observe(target, options) { this.targets.add(target); this.options.set(target, options); }
    unobserve(target) { this.targets.delete(target); }
    disconnect() { this.targets.clear(); this.disconnected = true; }
    emit(entries) { this.callback(entries); }
  }
  let nextFrame = 0;
  const window = events({
    document, innerHeight: 900, devicePixelRatio: 3, visualViewport: events({ scale: 1 }),
    getComputedStyle: node => node === assistant?.rim ? { width: `${assistant.width}px`, filter: assistant.filter }
      : node === assistant?.trace ? { animationDuration: '6.4s, 12.8s' }
        : { borderLeftWidth: '1px', borderTopWidth: '1px', borderTopLeftRadius: node === document.nav ? `${node.radius}px` : '999px', getPropertyValue: name => node.values?.get(name) || '' },
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; }, cancelAnimationFrame: id => frames.delete(id),
  });
  const environment = {
    window, document,
    MutationObserver: class extends Observer { constructor(callback) { super(callback, 'mutation'); } },
    IntersectionObserver: class extends Observer { constructor(callback) { super(callback, 'intersection'); } },
    ResizeObserver: class extends Observer { constructor(callback) { super(callback, 'resize'); } },
  };
  const makeTarget = (root = document, top = 100, width = 140, height = 44) => {
    const target = new Node(root === document ? 'button' : 'div', root);
    if (root === document) target.setAttribute('data-price-breeds-toggle', '');
    else target.classList.add('weather-header-card__toggle');
    target.offsetWidth = width; target.offsetHeight = height;
    target.top = top;
    target.setAttribute('aria-expanded', 'false');
    target.getBoundingClientRect = () => ({ width: target.offsetWidth * 0.8, height: target.offsetHeight * 0.8, top: target.top, bottom: target.top + target.offsetHeight * 0.8 });
    return target;
  };
  for (let index = 0; index < count; index += 1) document.targets.push(makeTarget(document, index < 2 ? 100 : 2000));
  if (nav) {
    document.nav = makeTarget(document, 100, 360, 420);
    document.nav.id = 'mobile-nav'; document.nav.radius = 28; document.nav.inert = true;
    document.nav.setAttribute('aria-hidden', 'true');
  }
  const host = new Node('weather-host');
  const shadow = new Node('shadow'); shadow.root = shadow; shadow.targets = [makeTarget(shadow, 100, 74, 18)];
  shadow.querySelectorAll = selector => selector === '.weather-header-card__toggle'
    ? shadow.targets.filter(target => target.isConnected && target.classList.contains('weather-header-card__toggle')) : [];
  host.shadowRoot = shadow; document.hosts.push(host);
  return {
    environment, document, window, frames, observers, host, shadow, makeTarget,
    get assistant() { return assistant; }, mountAssistant(width) { assistant = makeAssistant(width); return assistant; },
    step(time) { const batch = [...frames.values()]; frames.clear(); batch.forEach(callback => callback(time)); },
  };
}

test('the compact location button reuses the launcher SVG once, without an extra canvas or an intercepted click', () => {
  const h = contourEnvironment({ count: 0 });
  const button = h.makeTarget(h.shadow, 100, 44, 44);
  const selector = '.weather-location-selector__current--compact';
  button.classList.remove('weather-header-card__toggle');
  button.classList.add(selector.slice(1));
  button.matches = value => value === selector && button.classList.contains(value.slice(1));
  const select = h.shadow.querySelectorAll;
  h.shadow.querySelectorAll = value => value === selector && button.matches(value) ? [button] : select(value);
  const pin = h.document.createElement('img');
  button.appendChild(pin);
  const ids = [];
  const api = initMenuContours(h.environment, id => {
    ids.push(id);
    return h.document.createElement('svg');
  });
  api.refresh();
  assert.equal(button.children.length, 2);
  assert.equal(button.children[0], pin);
  assert.equal(button.children[1].tag, 'svg');
  assert.match(MENU_CONTOUR_STYLES, /current--compact > \.hn-ai-launcher-rim\s*\{[^}]*pointer-events: none/);
  assert.match(MENU_CONTOUR_STYLES, /current--compact > \.hn-ai-launcher-rim\s*\{[^}]*margin: 0 !important/);
  button.children[1].remove();
  api.refresh();
  assert.equal(button.children.length, 2);
  assert.equal(new Set(ids).size, 2, 'replacement gradients have a fresh ID');
  button.classList.remove(selector.slice(1));
  api.refresh();
  assert.deepEqual(button.children, [pin]);
  button.classList.add(selector.slice(1));
  api.refresh();
  api.dispose();
  assert.deepEqual(button.children, [pin]);
});

test('social edges share the weather clock, palette and identical device rows as the rays turn', () => {
  for (const ratio of [1, 2, 3]) {
    const h = contourEnvironment({ count: 0 });
    h.window.devicePixelRatio = ratio;
    const bar = h.makeTarget();
    h.document.social = bar;
    bar.removeAttribute('data-price-breeds-toggle');
    bar.classList.add('social-bar');
    bar.values.set('--social-divider-inset', '2px');
    const api = initMenuContours(h.environment);
    h.step(100);
    const canvas = bar.children[0];
    assert.equal(canvas.className, 'social-divider-edges');
    assert.equal(canvas.getAttribute('aria-hidden'), 'true');
    assert.equal(canvas.height, 40 * ratio);
    assert.equal(Number(canvas.values.get('opacity')), .3 * ratio);
    const { strips, copies } = canvas.context.statistics;
    for (const phase of [.02, .25, .48, .72, .87]) {
      strips.length = 0;
      copies.length = 0;
      h.step(100 + phase * MENU_CONTOUR_TIMING.cycleMs);
      assert.equal(h.frames.size, 1);
      assert.ok(strips.length >= 3);
      assert.ok(strips.every(strip => strip.height === 1 && strip.y === 0));
      assert.equal(copies.length, 1);
      assert.equal(copies[0].source, canvas);
      assert.equal(copies[0].alpha, 1);
      assert.deepEqual(copies[0].rects, [0, 0, canvas.width, 1, 0, canvas.height - 1, canvas.width, 1]);
      const { fills } = h.shadow.targets[0].children[0].context.statistics;
      const weather = fills.filter(fill => fill.fillStyle?.kind === 'linear').at(-1);
      assert.deepEqual(strips[0].paint.stops, weather.fillStyle.stops);
    }
    api.dispose();
    assert.equal(bar.children.length, 0);
  }
});

test('only the upper social divider gains a row on dense mobile screens, including after resize', () => {
  const h = contourEnvironment({ count: 0 });
  const bar = h.makeTarget();
  bar.removeAttribute('data-price-breeds-toggle');
  bar.classList.add('social-bar');
  h.document.social = bar;
  const api = initMenuContours(h.environment);
  const canvas = bar.children[0];
  const { strips, copies } = canvas.context.statistics;
  let time = 0;
  for (const [width, ratio, rows] of [[375, 3, 2], [901, 3, 1], [900, 2, 2], [390, 1, 1], [412, 2.625, 2]]) {
    strips.length = copies.length = 0;
    h.window.innerWidth = width;
    h.window.devicePixelRatio = ratio;
    h.window.fire('resize');
    time += 150;
    h.step(time);
    assert.ok(strips.length && strips.every(strip => strip.y === 0 && strip.height === rows));
    assert.equal(copies.length, 1);
    assert.deepEqual(copies[0].rects, [0, 0, canvas.width, 1, 0, canvas.height - 1, canvas.width, 1]);
  }
  api.dispose();
});

test('all breed buttons and the open weather shadow root bind once without changing actions or ARIA', () => {
  const h = contourEnvironment({ count: 24 });
  const api = initMenuContours(h.environment);
  assert.equal(initMenuContours(h.environment), api);
  assert.deepEqual(api.getDiagnostics(), { bound: 25, visible: 3, running: true, cycleMs: 6400, colorCount: 15 });
  assert.equal(h.frames.size, 1);
  for (const target of [...h.document.targets, ...h.shadow.targets]) {
    assert.equal(target.children.filter(node => node.tag === 'canvas').length, 1);
    assert.equal(target.getAttribute('aria-expanded'), 'false');
    assert.equal(target.getAttribute('data-menu-contour'), 'pending', 'the old contour stays until a successful paint');
  }
  h.step(1000);
  assert.equal(h.document.targets[0].getAttribute('data-menu-contour'), 'ready');
  assert.equal(h.shadow.targets[0].getAttribute('data-menu-contour'), 'ready');
  assert.equal(h.document.targets[23].getAttribute('data-menu-contour'), 'pending', 'offscreen targets consume no drawing loop');
  assert.equal(h.document.head.children.length, 1);
  assert.equal(h.shadow.children.filter(node => node.tag === 'style').length, 1);
  const target = h.shadow.targets[0], canvas = target.children[0];
  assert.equal(canvas.getAttribute('aria-hidden'), 'true');
  assert.equal(canvas.width, (74 + 32) * 3);
  assert.equal(canvas.values.get('width'), '106px', 'a scaled parent cannot shrink or double the local canvas geometry');
  const writes = target.attributeWrites;
  h.step(1200);
  assert.equal(target.attributeWrites, writes, 'animation frames must not cause weather DOM-observer feedback');
  api.dispose();
});

test('only visible, active controls acquire a context and unchanged backing dimensions survive resize', () => {
  const h = contourEnvironment({ count: 27, nav: true });
  const api = initMenuContours(h.environment);
  const targets = [...h.document.targets, ...h.shadow.targets, h.document.nav];
  const canvases = targets.map(target => target.children[0]);
  assert.ok(canvases.every(canvas => !canvas.requests && !canvas.sizes.length));
  h.step(0);
  assert.equal(canvases.filter(canvas => canvas.requests).length, 3);
  assert.ok(canvases.slice(2, 27).every(canvas => !canvas.requests && !canvas.sizes.length));
  assert.equal(canvases.at(-1).requests, 0, 'a closed drawer has no backing store');
  const target = targets[26], canvas = canvases[26];
  h.observers.intersection[0].emit([{ target, isIntersecting: true }]);
  h.step(30);
  assert.equal(canvas.requests, 1);
  assert.equal(canvas.sizes.length, 2);
  h.window.fire('resize'); h.step(60);
  assert.equal(canvas.sizes.length, 2, 'same size does not clear or reallocate the buffer');
  target.offsetHeight += 1;
  h.observers.resize[0].emit([{ target }]); h.step(90);
  assert.equal(canvas.sizes.length, 3);
  assert.equal(canvas.sizes.at(-1)[0], 'height');
  assert.equal(canvas.requests, 1);
  api.dispose();
  assert.equal(canvas.width, 0);
});

test('a missing canvas context backs off without a paint loop and disposal cancels retries', () => {
  const h = contourEnvironment({ count: 0 });
  const timers = new Map();
  h.window.setTimeout = (callback, delay) => { timers.set(delay, callback); return delay; };
  h.window.clearTimeout = id => timers.delete(id);
  const api = initMenuContours(h.environment);
  const toggle = h.shadow.targets[0], canvas = toggle.children[0], context = canvas.context;
  canvas.context = null; h.step(0);
  assert.equal(toggle.getAttribute('data-menu-contour'), 'pending');
  assert.equal(h.frames.size, 0);
  assert.equal(timers.size, 1);
  api.refresh();
  assert.equal(h.frames.size, 0);
  const retry = timers.get(250); timers.delete(250);
  canvas.context = context; retry(); h.step(250);
  assert.equal(toggle.getAttribute('data-menu-contour'), 'ready');
  assert.equal(canvas.requests, 2);
  assert.deepEqual(canvas.sizes, [['width', 318]], 'the 150px default height is already correct');
  canvas.fire('contextlost'); canvas.context = null; canvas.fire('contextrestored'); h.step(270);
  assert.equal(timers.size, 1);
  api.dispose();
  assert.equal(timers.size, 0);
});

test('a lost canvas restores its existing rim without suppressing unrelated controls or reusing stale state', () => {
  const h = contourEnvironment();
  const api = initMenuContours(h.environment);
  const target = h.document.targets[0], canvas = target.children[0], other = h.shadow.targets[0].children[0];
  h.step(0);
  canvas.fire('contextlost', { preventDefault() { assert.fail('2D restoration must stay enabled'); } });
  h.step(40);
  assert.equal(canvas.context.statistics.draws, 1);
  assert.equal(other.context.statistics.draws, 2);
  assert.equal(target.getAttribute('data-menu-contour'), 'pending');
  other.fire('contextlost');
  assert.equal(h.frames.size, 0);
  canvas.fire('contextrestored'); h.step(2000);
  assert.equal(target.getAttribute('data-menu-contour'), 'ready');
  assert.equal(canvas.requests, 2);
  assert.equal(canvas.sizes.length, 2);
  assert.equal(canvas.context.statistics.draws, 2);
  canvas.context.isContextLost = () => true;
  h.step(2100);
  assert.equal(h.frames.size, 0, 'loss detected before the browser event stops the clock');
  api.dispose();
  assert.ok([...canvas.listeners.values()].every(group => !group.size));
  canvas.fire('contextrestored');
  assert.equal(h.frames.size, 0);
});

test('contours use wall time at display divisors between 30 and 50 Hz and never replay missed frames', () => {
  for (const hz of [20, 30, 40, 50, 55, 59, 60, 75, 90, 100, 120, 144, 165, 240]) {
    const h = contourEnvironment({ count: 0 });
    const api = initMenuContours(h.environment);
    const { statistics } = h.shadow.targets[0].children[0].context;
    for (let frame = 0; frame <= hz; frame++) h.step(frame * 1000 / hz);
    const paints = statistics.draws - 1;
    assert.ok(paints >= Math.min(hz, 30) && paints <= Math.min(hz, 50), hz + ' Hz produced ' + paints + ' updates/s');
    const before = statistics.draws;
    h.step(3200);
    assert.equal(statistics.draws, before + 1);
    const expected = buildContourFrame(73, 17, 3200);
    const painted = statistics.fills.filter(fill => fill.fillStyle?.kind === 'linear').at(-2);
    assert.deepEqual(painted.fillStyle.stops, contourGradientStops(MENU_CONTOUR_COLORS, expected.hue));
    api.dispose();
  }
});

test('a recovery toggle reused as the weather card loses its contour while the real DIV toggle binds normally', () => {
  for (const cleanup of ['tick', 'scan']) {
    const h = contourEnvironment({ count: 0 });
    const reused = h.shadow.targets[0];
    const api = initMenuContours(h.environment);
    h.step(0);
    assert.equal(reused.tag, 'div', 'weather controls are DIVs, so eligibility cannot depend on a button tag');
    assert.equal(reused.getAttribute('data-menu-contour'), 'ready');
    const canvas = reused.children[0], draws = canvas.context.statistics.draws;
    reused.classList.remove('weather-header-card__toggle');
    reused.classList.add('weather-header-card');
    reused.offsetWidth = 351; reused.offsetHeight = 78;
    if (cleanup === 'tick') h.step(100);
    else api.refresh();
    assert.equal(reused.getAttribute('data-menu-contour'), null, `${cleanup} releases attributes from a repurposed connected node`);
    assert.equal(reused.children.includes(canvas), false);
    assert.equal(canvas.context.statistics.draws, draws, 'the weather card is never painted as a giant capsule');
    assert.equal(h.observers.intersection[0].targets.has(reused), false);
    assert.equal(h.observers.resize[0].targets.has(reused), false);
    const toggle = h.makeTarget(h.shadow, 100, 74, 18);
    h.shadow.targets.push(toggle);
    api.refresh(); h.step(200);
    assert.equal(api.getDiagnostics().bound, 1);
    assert.equal(toggle.tag, 'div');
    assert.equal(toggle.getAttribute('data-menu-contour'), 'ready');
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(toggle.children[0].width, (74 + 32) * 3);
    api.dispose();
  }
});

test('the menu contour preserves rounded panel styles and paints only an open accessible drawer', () => {
  const h = contourEnvironment({ count: 0, nav: true });
  h.document.hosts = [];
  const nav = h.document.nav;
  const api = initMenuContours(h.environment);
  const state = h.observers.mutation.find(observer => observer.targets.has(nav));
  assert.deepEqual(state.options.get(nav), { attributes: true, attributeFilter: ['class', 'aria-hidden', 'hidden', 'inert'] });
  assert.deepEqual(h.observers.mutation[0].options.get(h.document.documentElement).attributeFilter, ['data-weather-mounted'], 'class observation stays local to the drawer');
  assert.deepEqual(api.getDiagnostics(), { bound: 1, visible: 0, running: false, cycleMs: 6400, colorCount: 15 });
  assert.equal(nav.getAttribute('aria-hidden'), 'true');
  assert.equal(nav.getAttribute('data-menu-contour'), 'pending');
  assert.match(MENU_CONTOUR_STYLES, /:is\(\[data-price-breeds-toggle\], \.weather-header-card__toggle\)\[data-menu-contour\]\s*\{[^}]*border-radius:999px/);
  assert.match(MENU_CONTOUR_STYLES, /:is\(\[data-price-breeds-toggle\], \.weather-header-card__toggle\)\[data-menu-contour='ready'\]::before/);
  assert.match(MENU_CONTOUR_STYLES, /#mobile-nav\[data-menu-contour='ready'\]::after\s*\{\s*display:none!important/);

  nav.classList.add('active'); nav.setAttribute('aria-hidden', 'false');
  state.emit([{ target: nav }]);
  assert.equal(h.frames.size, 0, 'the class alone cannot animate an inert drawer');
  nav.inert = false; state.emit([{ target: nav }]);
  assert.equal(h.frames.size, 1);
  h.step(1000); h.step(2000);
  const canvas = nav.children[0], core = canvas.context.statistics.fills.filter(fill => fill.fillStyle?.kind === 'linear').at(-2);
  const expected = buildContourFrame(359, 419, 1000, MENU_CONTOUR_TIMING, .17, 27.5);
  core.points.forEach(([x, y], index) => {
    assert.ok(Math.abs(x / 3 - 16.5 - expected.branches[0].polygon[index][0]) < 1e-9);
    assert.ok(Math.abs(y / 3 - 16.5 - expected.branches[0].polygon[index][1]) < 1e-9);
  });
  assert.equal(nav.getAttribute('data-menu-contour'), 'ready');
  const draws = canvas.context.statistics.draws;
  nav.classList.remove('active'); nav.setAttribute('aria-hidden', 'true'); nav.inert = true;
  state.emit([{ target: nav }]); h.step(20000);
  assert.equal(h.frames.size, 0);
  assert.equal(canvas.context.statistics.draws, draws, 'closed drawers consume no paint frames');
  nav.classList.add('active'); nav.setAttribute('aria-hidden', 'false'); nav.inert = false;
  state.emit([{ target: nav }]); h.step(21000);
  const resumed = canvas.context.statistics.fills.filter(fill => fill.fillStyle?.kind === 'linear').at(-2);
  assert.deepEqual(resumed.points, core.points, 'opening resumes the perimeter without counting the closed interval');
  api.dispose();
  assert.equal(state.disconnected, true);
  assert.equal(nav.children.length, 0);
  assert.equal(nav.getAttribute('data-menu-contour'), null);
});

test('menu visibility, resize and disposal retain its shared cycle and release its target observer', () => {
  const h = contourEnvironment({ count: 0, nav: true });
  h.document.hosts = [];
  const nav = h.document.nav;
  nav.classList.add('active'); nav.setAttribute('aria-hidden', 'false'); nav.inert = false;
  const api = initMenuContours(h.environment);
  const state = h.observers.mutation.find(observer => observer.targets.has(nav));
  h.step(0); h.step(2000);
  const canvas = nav.children[0], cores = () => canvas.context.statistics.fills.filter(fill => fill.fillStyle?.kind === 'linear');
  const beforeHidden = cores().at(-2).points;
  h.document.hidden = true; h.document.fire('visibilitychange');
  assert.equal(h.frames.size, 0);
  h.document.hidden = false; h.document.fire('visibilitychange'); h.step(30000);
  assert.deepEqual(cores().at(-2).points, beforeHidden, 'background time does not advance the menu ribbon');
  nav.hidden = true; state.emit([{ target: nav }]);
  assert.equal(h.frames.size, 0);
  nav.hidden = false; state.emit([{ target: nav }]); h.step(40000);
  assert.deepEqual(cores().at(-2).points, beforeHidden);
  h.observers.intersection[0].emit([{ target: nav, isIntersecting: false }]);
  assert.equal(h.frames.size, 0);
  h.observers.intersection[0].emit([{ target: nav, isIntersecting: true }]); h.step(41000);
  assert.deepEqual(cores().at(-2).points, beforeHidden, 'offscreen time is paused too');
  nav.offsetWidth = 420; nav.offsetHeight = 300; nav.radius = 20;
  nav.values.set('--menu-contour-half-width', '2px');
  h.observers.resize[0].emit([{ target: nav }]); h.step(42000);
  assert.equal(canvas.width, (420 + 32) * 3);
  assert.equal(canvas.height, (300 + 32) * 3);
  const expected = buildContourFrame(419, 299, 3000, MENU_CONTOUR_TIMING, 2, 19.5);
  cores().at(-2).points.forEach(([x, y], index) => {
    assert.ok(Math.abs(x / 3 - 16.5 - expected.branches[0].polygon[index][0]) < 1e-9);
    assert.ok(Math.abs(y / 3 - 16.5 - expected.branches[0].polygon[index][1]) < 1e-9);
  });
  api.dispose();
  assert.equal(h.frames.size, 0);
  assert.ok(Object.values(h.observers).flat().every(observer => observer.disconnected));
  assert.equal(h.observers.intersection[0].targets.has(nav), false);
  assert.equal(h.observers.resize[0].targets.has(nav), false);
});

test('weather artwork and text changes do not force a full contour reference measurement', async () => {
  const h = contourEnvironment();
  const api = initMenuContours(h.environment);
  const original = h.document.querySelectorAll;
  let scans = 0;
  h.document.querySelectorAll = selector => {
    if (selector === '#hundesalon-ai-chat-rim-gradient stop') scans++;
    return original(selector);
  };
  const mutation = node => [{ type: 'childList', addedNodes: [node], removedNodes: [] }];
  h.observers.mutation[0].emit(mutation({ nodeType: 3 }));
  h.observers.mutation.at(-1).emit(mutation({ nodeType: 1, matches: () => false, querySelector: () => null }));
  await Promise.resolve();
  assert.equal(scans, 0);
  h.observers.mutation.at(-1).emit(mutation({
    nodeType: 1, matches: () => false, querySelector: selector => selector.includes('.weather-header-card__toggle'),
  }));
  await Promise.resolve();
  assert.equal(scans, 1, 'a new subtree containing a weather trigger is still discovered');
  api.dispose();
});

test('steady contour frames do not read viewport geometry between paints', () => {
  const h = contourEnvironment({ count: 3 });
  let reads = 0;
  Object.defineProperty(h.window, 'innerWidth', { get() { reads++; return 390; } });
  Object.defineProperty(h.window.visualViewport, 'scale', { get() { reads++; return 1; } });
  const api = initMenuContours(h.environment);
  h.step(0);
  reads = 0;
  for (let frame = 1; frame <= 120; frame++) h.step(frame * 1000 / 120);
  assert.equal(reads, 0);
  assert.equal(api.getDiagnostics().running, true);
  h.window.visualViewport.fire('resize');
  assert.ok(reads > 0);
  api.dispose();
});

test('mobile weather releases the background contour loop and restores it on close or desktop resize', () => {
  const h = contourEnvironment();
  h.window.innerWidth = 390;
  const classes = new Set();
  h.document.body = { classList: { contains: name => classes.has(name) } };
  const api = initMenuContours(h.environment);
  h.step(0);
  assert.equal(h.frames.size, 1);
  classes.add('header-weather-expanded');
  h.window.fire('site-shell:weather-toggle');
  assert.equal(h.frames.size, 0);
  h.window.innerWidth = 1024;
  h.window.fire('resize');
  assert.equal(h.frames.size, 1);
  h.window.innerWidth = 390;
  h.window.fire('resize');
  assert.equal(h.frames.size, 0);
  classes.delete('header-weather-expanded');
  h.window.fire('site-shell:weather-toggle');
  assert.equal(h.frames.size, 1);
  api.dispose();
});

test('one contour loop pauses offscreen and hidden, restores through BFCache and cleans replaced controls', async () => {
  const h = contourEnvironment();
  const api = initMenuContours(h.environment);
  h.step(0);
  const intersection = h.observers.intersection[0];
  const targets = [...h.document.targets, ...h.shadow.targets];
  intersection.emit(targets.map(target => ({ target, isIntersecting: false })));
  assert.equal(h.frames.size, 0);
  intersection.emit([{ target: targets[0], isIntersecting: true }]);
  assert.equal(h.frames.size, 1);
  h.document.hidden = true; h.document.fire('visibilitychange');
  assert.equal(h.frames.size, 0);
  h.document.hidden = false; h.document.fire('visibilitychange');
  h.window.fire('pagehide', { persisted: true });
  assert.equal(h.frames.size, 0);
  assert.equal(api.getDiagnostics().bound, 2);
  h.window.fire('pageshow', { persisted: true });
  assert.equal(h.frames.size, 1);
  const previous = h.shadow.targets[0]; previous.isConnected = false;
  h.shadow.targets = [h.makeTarget(h.shadow, 100, 100, 18)];
  h.observers.mutation.at(-1).emit([]);
  await Promise.resolve();
  assert.equal(api.getDiagnostics().bound, 2);
  assert.equal(previous.children.length, 0);
  assert.equal(intersection.targets.has(previous), false);
  h.step(100);
  assert.equal(h.shadow.targets[0].getAttribute('data-menu-contour'), 'ready');
  h.window.fire('pagehide', { persisted: false });
  api.refresh();
  assert.equal(api.getDiagnostics().bound, 0);
  assert.equal(h.frames.size, 0);
  assert.ok(Object.values(h.observers).flat().every(observer => observer.disconnected));
});

test('without observer APIs visibility and text-size changes recover on explicit scans and viewport resize', async () => {
  const h = contourEnvironment({ count: 3 });
  delete h.environment.IntersectionObserver;
  delete h.environment.ResizeObserver;
  const api = initMenuContours(h.environment);
  h.step(0);
  for (const target of [...h.document.targets, ...h.shadow.targets]) target.top = 2000;
  h.window.fire('resize');
  assert.equal(h.frames.size, 0);
  const target = h.document.targets[2];
  target.top = 100;
  h.window.fire('resize');
  assert.equal(h.frames.size, 1);
  h.step(100);
  assert.equal(target.getAttribute('data-menu-contour'), 'ready');
  target.offsetWidth = 220;
  h.observers.mutation[0].emit([]);
  await Promise.resolve();
  h.step(200);
  assert.equal(target.children[0].width, (220 + 32) * 3);
  api.dispose();
});

test('resize preserves crisp backing dimensions and an unsuccessful paint keeps the old rim available', () => {
  const h = contourEnvironment();
  const api = initMenuContours(h.environment);
  h.step(0);
  const target = h.document.targets[0], canvas = target.children[0];
  target.offsetWidth = 200;
  h.observers.resize[0].emit([{ target }]);
  h.step(10);
  assert.equal(canvas.width, 232 * 3);
  assert.equal(canvas.values.get('width'), '232px');
  api.dispose();
  const failed = contourEnvironment({ contextFailure: true });
  const recovery = initMenuContours(failed.environment);
  failed.step(0);
  assert.equal(failed.document.targets[0].getAttribute('data-menu-contour'), null);
  assert.equal(failed.frames.size, 0);
  recovery.refresh();
  assert.equal(recovery.getDiagnostics().bound, 0, 'a failed decoration cannot enter a DOM-observer retry loop');
  recovery.dispose();
});

test('the exact assistant palette and computed periods feed the reusable contour without depending on its visibility', () => {
  const assistant = readFileSync(new URL('../assets/js/ai-chat.js', import.meta.url), 'utf8');
  const colors = new Function(`return [${assistant.match(/const rimColors = \[([^]*?)\];/)[1]}];`)();
  assert.deepEqual(MENU_CONTOUR_COLORS, colors);
  const launcherHalfWidth = Number(assistant.match(/width = step === 0 \|\| step === 32 \? 0 : ([\d.]+) \* Math.sin/)?.[1]);
  const document = {
    querySelectorAll: selector => {
      assert.equal(selector, '#hundesalon-ai-chat-rim-gradient stop', 'the SVG tip mask does not enter the colour palette');
      return colors.map(color => ({ getAttribute: () => color }));
    },
    querySelector: () => ({ hidden: true }),
  };
  const reference = readContourReference(document, { getComputedStyle: () => ({ animationDuration: '6.4s, 12.8s' }) });
  assert.deepEqual(reference, { colors, cycleMs: 6400, hueMs: 12800,
    scale: .325 / .48, halfWidth: launcherHalfWidth * (.325 / .48), filter: MENU_CONTOUR_FILTER });
});

test('a hidden reference resolves its SVG percentage width through definite CSS geometry without using a transformed box', () => {
  const parent = {}, rim = { parentElement: parent, viewBox: { baseVal: { width: 100 } },
    getBoundingClientRect() { throw Error('Hidden or hovered bounds cannot calibrate the ribbon'); } }, trace = {};
  const document = { querySelectorAll: () => [], querySelector: selector => selector.endsWith('-trace') ? trace : rim };
  const reference = readContourReference(document, { getComputedStyle: node => node === parent ? { width: '44px' }
    : node === rim ? { width: 'calc(100% + 7.0375px)', left: '-3.51875px', filter: MENU_CONTOUR_FILTER }
      : { animationDuration: '6.4s, 12.8s' } });
  assert.equal(reference.scale, .510375);
  assert.equal(reference.halfWidth, .32 * .510375);
});

test('the actual draw paints one source-over RGB core per side and only a blurred native trail at every backing ratio', () => {
  for (const ratio of [1, 2.5, 3]) {
    const h = contourEnvironment({ assistantWidth: 51.0375 });
    h.window.devicePixelRatio = ratio;
    const api = initMenuContours(h.environment);
    h.step(0); h.step(3200);
    for (const target of [h.document.targets[0], h.shadow.targets[0]]) {
      const canvas = target.children[0], fills = canvas.context.statistics.fills;
      const cores = fills.filter(fill => fill.fillStyle?.kind === 'linear');
      const trails = fills.filter(fill => fill.fillStyle === '#00e897');
      assert.equal(cores.length, 2, 'each mirrored RGB core is filled once, not once per shadow');
      assert.equal(trails.length, 2);
      assert.ok(fills.every(fill => fill.globalCompositeOperation === 'source-over'), 'additive painting must not whiten the core or its antialiased edge');
      assert.equal(canvas.values.get('--menu-contour-filter'), MENU_CONTOUR_FILTER, 'the assistant group filter applies after complete canvas composition');
      const halfWidth = .32 * .510375 * (target === h.shadow.targets[0] ? .5 : 1);
      const expected = buildContourFrame(target.offsetWidth - 1, target.offsetHeight - 1, 3200, MENU_CONTOUR_TIMING, halfWidth);
      for (let side = 0; side < 2; side += 1) {
        const core = cores[side], trail = trails[side];
        assert.equal(core.shadowBlur, 0); assert.equal(core.shadowColor, 'transparent');
        assert.equal(core.globalAlpha, 1);
        const outer = core.points[16], inner = core.points[49];
        assert.ok(Math.abs(Math.hypot(outer[0] - inner[0], outer[1] - inner[1]) / ratio - 2 * halfWidth) < 1e-10, 'only the weather button uses a half-width ribbon');
        assert.ok(trail.points.every(([x]) => x < 0), 'the solid trail source stays outside the bitmap');
        assert.ok(Math.abs(trail.shadowBlur - 2 * .86 * .510375 * ratio) < 1e-12, 'native shadow sigma matches the reference SVG blur');
        trail.points.forEach(([x, y], index) => {
          assert.ok(Math.abs((x + trail.shadowOffsetX) / ratio - expected.branches[side].trail[index][0] - 16.5) < 1e-9);
          assert.ok(Math.abs(y / ratio - expected.branches[side].trail[index][1] - 16.5) < 1e-9);
        });
      }
      const [left, right] = cores.map(fill => fill.fillStyle);
      assert.deepEqual(left.stops, right.stops, 'both mirrored ribbons carry the same complete colour spectrum');
      assert.ok(Math.abs(left.coordinates[0] + right.coordinates[0] - (target.offsetWidth - 1)) < 1e-9);
      assert.ok(Math.abs(left.coordinates[2] + right.coordinates[2] - (target.offsetWidth - 1)) < 1e-9);
      assert.equal(left.coordinates[1], right.coordinates[1]);
      assert.equal(left.coordinates[3], right.coordinates[3]);
    }
    api.dispose();
  }
});

test('gradient anchors continue behind the half-path clips instead of stretching the palette over a visible fragment', () => {
  for (const [width, height] of [[240, 44], [74, 18], [64, 64]]) for (const phase of [.02, .5, .87, .98]) {
    const [left, right] = buildContourFrame(width, height, phase * 6400).branches;
    for (const end of ['start', 'end']) {
      assert.ok(Math.abs(left.gradient[end].x + right.gradient[end].x - width) < 1e-9);
      assert.equal(left.gradient[end].y, right.gradient[end].y);
    }
    if (phase === .02) assert.ok(left.gradient.start.x > width / 2, 'the entering tail still anchors on the hidden opposite half');
    if (phase >= .87) assert.ok(left.gradient.end.x > width / 2, 'the exiting head continues beyond the top midpoint');
  }
});

test('CSS hue-rotate preserves its sRGB matrix and gamut crossings between palette stops', () => {
  const stops = contourGradientStops(['rgb(255, 0, 0)', 'rgb(0, 0, 255)'], 90);
  const parse = color => color.match(/[\d.e+-]+/g).map(Number);
  const sample = offset => {
    let index = 1;
    while (index < stops.length - 1 && stops[index].offset < offset) index += 1;
    const left = stops[index - 1], right = stops[index];
    const progress = (offset - left.offset) / (right.offset - left.offset);
    const from = parse(left.color), to = parse(right.color);
    return from.map((value, channel) => value + (to[channel] - value) * progress);
  };
  // W3C hueRotate matrix at 90deg, applied to the interpolated red/blue input.
  // Rotating/clamping only the two endpoints would give a different mid-colour.
  for (const [offset, expected] of [[0, [0, 90.78, 0]], [.5, [127.5, 18.4875, 0]], [.75, [191.25, 0, 0]], [.9, [229.5, 0, 18.411]], [1, [255, 0, 36.72]]]) {
    sample(offset).forEach((value, channel) => assert.ok(Math.abs(value - expected[channel]) < 1e-8));
  }
  assert.ok(stops.some(stop => Math.abs(stop.offset - .356 / .567) < 1e-12));
  assert.ok(stops.some(stop => Math.abs(stop.offset - .574 / .718) < 1e-12));
  assert.ok(stops.every((stop, index) => stop.offset >= 0 && stop.offset <= 1 && (!index || stop.offset >= stops[index - 1].offset)));
});

test('late mounting, target and viewport resize recalibrate width without reading hover-transformed bounds', async () => {
  const h = contourEnvironment();
  const api = initMenuContours(h.environment);
  h.step(0); h.step(3200);
  const context = h.document.targets[0].children[0].context;
  const drawnWidth = () => {
    const core = context.statistics.fills.filter(fill => fill.fillStyle?.kind === 'linear').at(-1);
    return Math.hypot(core.points[16][0] - core.points[49][0], core.points[16][1] - core.points[49][1]) / 3;
  };
  assert.ok(Math.abs(drawnWidth() - 2 * .32 * (.325 / .48)) < 1e-10, 'a not-yet-mounted assistant uses the compatible fallback');
  h.mountAssistant(51.0375);
  h.observers.mutation[0].emit([]); await Promise.resolve(); h.step(3300);
  assert.ok(Math.abs(drawnWidth() - 2 * .32 * .510375) < 1e-10);
  h.assistant.width = 68.24;
  h.observers.resize[0].emit([{ target: h.document.targets[0] }]); h.step(3400);
  assert.ok(Math.abs(drawnWidth() - 2 * .32 * .6824) < 1e-10, 'the untransformed computed SVG width updates after viewport changes');
  h.assistant.width = 51.0375;
  h.window.fire('resize'); h.step(3500);
  assert.ok(Math.abs(drawnWidth() - 2 * .32 * .510375) < 1e-10);
  api.dispose();
});

test('the optional contour bootstrap preserves the script cache query and contains rejected imports', async () => {
  const assistant = readFileSync(new URL('../assets/js/ai-chat.js', import.meta.url), 'utf8');
  const setup = assistant.match(/  const contourModuleUrl = [^\n]+\n  contourModuleUrl.search = [^\n]+/)[0];
  const resolve = new Function('document', 'window', `${setup}; return contourModuleUrl.href;`);
  const href = resolve({ currentScript: { src: 'https://example.test/assets/js/ai-chat.js?v=release-123&channel=preview' } }, { location: { href: 'https://example.test/ru/' } });
  assert.equal(href, 'https://example.test/assets/js/menu-contour.js?v=release-123&channel=preview');
  assert.equal(resolve({ currentScript: null }, { location: { href: 'https://example.test/ru/?v=page' } }), 'https://example.test/assets/js/menu-contour.js');
  const bootstrap = assistant.match(/  const startMenuContours = \(\) => \{[^]*?\n  \};/)[0].replace('import(', 'load(');
  const createRim = () => {};
  const start = new Function('contourModuleUrl', 'load', 'createLauncherRim', `${bootstrap}; return startMenuContours;`);
  let initializations = 0;
  start(new URL(href), async () => ({
    initMenuContours: (_, factory) => { assert.equal(factory, createRim); initializations += 1; },
  }), createRim)();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(initializations, 1);
  start(new URL(href), async () => { throw Error('Optional import unavailable'); }, createRim)();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(initializations, 1);
});

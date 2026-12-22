import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import postcss from 'postcss';
import { MENU_CONTOUR_COLORS, MENU_CONTOUR_STYLES, MENU_CONTOUR_TIMING } from '../assets/js/menu-contour.js';

const filenames = ['style.css', 'page-modules.css', 'ai-chat.css', 'shop.css', 'social-page.css', 'telegram-menu.css', 'price-booking-flow.css', 'reviews-page.css'];
const stylesheet = async filename => postcss.parse(await readFile(new URL(`../assets/css/${filename}`, import.meta.url), 'utf8'));
const rulesFor = (root, selector) => {
  const rules = [];
  root.walkRules(rule => { if (rule.selector === selector) rules.push(rule); });
  return rules;
};
const declaration = (rule, property) => rule?.nodes.find(node => node.type === 'decl' && node.prop === property)?.value;

test('moving icons retain a single halo and glass controls animate without resizing their shadow', async () => {
  const root = await stylesheet('style.css');
  const frames = name => root.nodes.find(node => node.name === 'keyframes' && node.params === name).nodes;
  for (const name of ['siteArrowDirectionalBounce', 'siteArrowAxisBounce', 'siteSelectArrowDirectionalBounce', 'iconMetalShimmer']) {
    const filters = frames(name).map(rule => declaration(rule, 'filter')).filter(Boolean);
    assert.ok(filters.length >= 2, name);
    for (const filter of filters) assert.equal(filter.match(/drop-shadow\(/g)?.length, 1, name);
  }
  for (const name of ['navPillBreath', 'navLiquidMatteBreath']) {
    const values = property => new Set(frames(name).map(rule => declaration(rule, property)).filter(Boolean));
    assert.ok(values('opacity').size >= 2, name);
    assert.ok(values('box-shadow').size <= 1, name);
    assert.equal(values('filter').size, 0, name);
  }
});

test('authored page and component styles do not cancel motion through OS or performance preferences', async () => {
  for (const filename of filenames) {
    const root = await stylesheet(filename);
    root.walkAtRules('media', rule => {
      assert.doesNotMatch(rule.params, /prefers-reduced-motion/, `${filename}: normal motion must not depend on the system preference`);
    });
    root.walkRules(rule => {
      if (!/html\.site-perf-(?:lite|balanced)/.test(rule.selector)) return;
      rule.walkDecls(decl => {
        if (/^(?:animation|animation-name|transition)$/.test(decl.prop)) {
          assert.notEqual(decl.value, 'none', `${filename}: ${rule.selector} must retain its authored motion`);
        }
        if (decl.prop === 'transform' && decl.important) {
          assert.notEqual(decl.value, 'none', `${filename}: performance styles must not cancel hover or entry transforms`);
        }
      });
    });
  }
});

test('scroll arrows retain their directional bounce, mobile rhythm and interaction visibility', async () => {
  const root = await stylesheet('style.css');
  const base = rulesFor(root, '.site-icon-arrow')[0];
  assert.equal(declaration(base, 'animation'), 'siteArrowDirectionalBounce 2.35s ease-in-out infinite');
  const mobile = rulesFor(root, '.price-scroll-controls .site-icon-arrow').find(rule => declaration(rule, 'animation-duration'));
  assert.match(mobile.parent.params, /900px/);
  assert.equal(declaration(mobile, 'animation-duration'), '4s');
  assert.equal(declaration(mobile, '--site-arrow-bounce-peak'), '7px');
  assert.equal(declaration(mobile, '--site-arrow-bounce-settle'), '0px');
  assert.equal(declaration(mobile, '--site-arrow-bounce-return'), '2px');
  assert.equal(declaration(rulesFor(root, '.price-scroll-controls [data-price-scroll=\'top\'] .site-icon-arrow')[0], '--arrow-rotate'), 'rotate(180deg)');
  assert.equal(declaration(rulesFor(root, '.site-scroll-root.site-scroll-active ~ .price-scroll-controls').at(-1), '--scroll-control-opacity'), '0.7');
  assert.equal(declaration(rulesFor(root, '.price-scroll-controls button:is(:active, :focus-visible)').at(-1), '--scroll-control-opacity'), '1');
});

test('social controls keep the desktop fade and a full-strength mobile top edge on one RGB canvas', async () => {
  const root = await stylesheet('style.css');
  const [shared, line] = root.nodes.filter(rule => rule.type === 'rule' &&
    rule.selectors.includes('.social-bar::before') && rule.selectors.includes('.social-bar::after'));
  const [upper] = rulesFor(root, '.social-bar::before');
  const [lower] = rulesFor(root, '.social-bar::after');
  assert.equal(declaration(upper, 'top'), 'var(--social-divider-inset, 0px)');
  assert.equal(declaration(lower, 'bottom'), declaration(upper, 'top'));
  assert.ok(shared.selectors.includes('.social-bar > canvas.social-divider-edges'));
  assert.equal(declaration(shared, 'position'), 'absolute');
  assert.equal(declaration(shared, 'inset-inline'), '0');
  assert.equal(declaration(shared, 'pointer-events'), 'none');
  const retina = root.nodes.find(rule => rule.name === 'media' && rule.params === '(resolution >= 2dppx)' &&
    rule.nodes.some(child => child.selectors?.includes('.social-bar::before')))
    .nodes.find(rule => rule.selectors?.includes('.social-bar::after') && rule.selectors.includes('.social-bar::before'));
  assert.equal(declaration(retina, 'transform'), 'scaleY(0.3)');
  const [canvas] = rulesFor(root, '.social-bar > canvas.social-divider-edges');
  assert.equal(declaration(shared, '--divider-top'),
    'linear-gradient(90deg, transparent 3%, var(--social-divider-top-color, rgb(0 0 0 / 55%)) 12% 88%, transparent 97%)');
  const mobile = rulesFor(root, '.social-bar').find(rule => declaration(rule, '--social-divider-top-color'));
  assert.equal(mobile.parent.params, '(width <= 900px)');
  assert.equal(declaration(mobile, '--social-divider-top-color'), '#000');
  const fallback = mobile.parent.nodes.find(rule => rule.selector === '.social-bar::before');
  assert.equal(declaration(fallback, 'transform'), 'scaleY(0.75)');
  assert.equal(declaration(fallback, 'opacity'), '0.64');
  assert.equal(declaration(shared, '--divider-bottom'), 'linear-gradient(90deg, transparent, #000 9%, #000 91%, transparent)');
  assert.equal(declaration(canvas, '--divider-mask').replace(/\s+/g, ' '),
    'var(--divider-top) top / 100% 50% no-repeat, var(--divider-bottom) bottom / 100% 50% no-repeat');
  for (const prefix of ['', '-webkit-']) {
    assert.equal(declaration(canvas, prefix + 'mask'), 'var(--divider-mask)');
    assert.equal(declaration(upper, prefix + 'mask-image'), 'var(--divider-top)');
    assert.equal(declaration(lower, prefix + 'mask-image'), 'var(--divider-bottom)');
  }
  for (const edge of [upper, lower]) {
    assert.ok(edge.nodes.every(node => ['top', 'bottom', 'transform-origin', 'mask-image', '-webkit-mask-image'].includes(node.prop)));
  }
  assert.equal(declaration(line, 'content'), "''");
  assert.equal(declaration(line, 'height'), '1px');
  assert.equal(declaration(line, 'box-shadow'), undefined);
  assert.match(declaration(line, 'background'), /var\(--social-rgb-stops,/);
  const animation = declaration(line, 'animation');
  assert.match(animation, /social-divider-flow var\(--social-rgb-cycle,/);
  assert.match(animation, /social-divider-hue var\(--social-rgb-hue,/);
  const palette = postcss.parse(MENU_CONTOUR_STYLES).nodes.find(rule =>
    rule.type === 'rule' && rule.selectors.includes('.header .social-bar'));
  assert.ok(palette?.selectors.includes('.weather-forecast-card__rim'), 'forecast and social edges use the same palette and clock');
  assert.equal(declaration(palette, '--social-rgb-stops'), MENU_CONTOUR_COLORS.join(', '));
  assert.equal(declaration(palette, '--social-rgb-cycle'), `${MENU_CONTOUR_TIMING.cycleMs}ms`);
  assert.equal(declaration(palette, '--social-rgb-hue'), `${MENU_CONTOUR_TIMING.hueMs}ms`);
  assert.equal(declaration(rulesFor(root, '.header .social-bar-inner').at(-1), 'min-height'), '44px');
});

test('mobile social rollout and continuous wave preserve their original time and rotation', async () => {
  const root = await stylesheet('style.css');
  const list = rulesFor(root, '.header .social-bar-inner .social-icons-wrap .social-icons')[0];
  assert.equal(declaration(list, '--social-rollout-duration'), '1800ms');
  assert.equal(declaration(list, '--social-rollout-stagger'), '120ms');
  let rollout;
  let wave;
  root.walkAtRules('keyframes', rule => {
    if (rule.params === 'social-icon-rollout') rollout = rule;
    if (rule.params === 'social-icon-idle-wave') wave = rule;
  });
  assert.match(declaration(rollout.nodes.find(rule => rule.selector === '0%'), 'transform'), /rotate\(1440deg\)/);
  assert.match(declaration(rollout.nodes.find(rule => rule.selector === '100%'), 'transform'), /rotate\(0deg\)/);
  assert.ok(wave);
  const waves = [];
  root.walkDecls('animation', decl => { if (decl.value.includes('social-icon-idle-wave')) waves.push(decl.value); });
  assert.ok(waves.some(value => /social-icon-idle-wave 4s ease-in-out infinite both/.test(value)));
});

test('normal visibility gates and established nonzero performance timings are preserved', async () => {
  const root = await stylesheet('style.css');
  assert.match(declaration(rulesFor(root, '#mobile-nav::before')[0], 'animation'), /infinite alternate paused/);
  assert.equal(declaration(rulesFor(root, '#mobile-nav.active::before')[0], 'animation-play-state'), 'running');
  const durations = [];
  root.walkRules(rule => {
    if (!/html\.site-perf-(?:lite|balanced)/.test(rule.selector)) return;
    rule.walkDecls('animation-duration', decl => durations.push(decl.value));
  });
  assert.deepEqual(durations, ['72s', '12s', '22s']);
  const shop = await stylesheet('shop.css');
  const hover = [];
  shop.walkAtRules('media', rule => { if (rule.params.includes('hover: hover')) hover.push(rule.params); });
  assert.ok(hover.includes('(hover: hover)'), 'shop hover interaction must retain its pointer capability guard');
});

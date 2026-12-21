import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { openingNotice } from '../functions/_lib/opening-notice.js';
import { renderAdminPage } from '../functions/_lib/admin-page.js';
import { defaultSiteSettings, settingsSnapshot } from '../functions/_lib/site-settings.js';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const out = 'test-results/opening-material';
const origin = 'http://nika.test';
const locales = ['de', 'ru', 'en', 'uk'];
const assetVersion = '20261205-prod-e9a672fc0273-c5bd840f';
const snapshot = settingsSnapshot(defaultSiteSettings());
const writes = [];
const versionedAssets = new Set();
let level = 0;
let bookingOpen = false;

async function assertOpeningLayout(dialog, width, height) {
  const photo = dialog.locator('.opening-photo');
  await photo.evaluate(img => img.decode());
  const image = await photo.evaluate(img => {
    const style = getComputedStyle(img);
    return { width: img.naturalWidth, height: img.naturalHeight, fit: style.objectFit, mask: style.maskImage };
  });
  assert.deepEqual(image, { width: 960, height: 640, fit: 'contain', mask: 'none' });

  const [box, frame, card] = await Promise.all([
    dialog.boundingBox(), photo.boundingBox(), dialog.locator('.opening-card').boundingBox(),
  ]);
  for (const rect of [box, frame, card]) {
    assert.ok(rect.x >= -1 && rect.y >= -1 && rect.x + rect.width <= width + 1 && rect.y + rect.height <= height + 1,
      `The layout stays inside the ${width}×${height} viewport: ${JSON.stringify(rect)}`);
  }
  assert.ok(frame.y + frame.height <= card.y + 1 || frame.x + frame.width <= card.x + 1,
    'The card does not overlap the portrait');
  await assertSocialButtons(dialog, width, height);
}

async function assertSocialButtons(dialog, width, height) {
  const links = dialog.locator('.booking-opening-notice__social a');
  assert.equal(await links.count(), 7);
  const boxes = await links.evaluateAll(items => Promise.all(items.map(async link => {
    const icon = link.querySelector('i');
    const source = getComputedStyle(icon).backgroundImage.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
    if (!source) throw new Error('Social icon missing on ' + link.getAttribute('href'));
    const image = new Image();
    image.src = source;
    await image.decode();
    const rect = link.getBoundingClientRect();
    return {
      left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
      width: rect.width, height: rect.height,
      hit: link.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)),
    };
  })));
  for (const [index, box] of boxes.entries()) {
    assert.ok(box.hit && box.width >= 43.9 && box.height >= 43.9 &&
      box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height,
    `Social control ${index} at ${width}×${height}: ${JSON.stringify(box)}`);
  }
}

async function assertOpeningRims(dialog) {
  assert.equal(await dialog.locator('.opening-rim').count(), 0);
  for (const selector of ['.opening-card', '.opening-button-contour']) {
    const rim = dialog.locator(selector + '[data-menu-contour="ready"] > canvas.site-menu-contour');
    await rim.waitFor({ state: 'visible' });
    assert.equal(await rim.getAttribute('aria-hidden'), 'true');
    assert.equal(await rim.evaluate(canvas => getComputedStyle(canvas).pointerEvents), 'none');
    const moved = await rim.evaluate(async canvas => {
      const before = canvas.toDataURL();
      for (let frame = 0; frame < 60; frame++) {
        await new Promise(requestAnimationFrame);
        if (frame % 3 === 2 && before !== canvas.toDataURL()) return true;
      }
      return false;
    }, undefined, { timeout: 15000 });
    assert.ok(moved, selector + ' should paint different frames');
  }
}

async function assertFirstOpeningTouch(home, cdp) {
  assert.equal(await home.locator('.nav-plasma--active').count(), 0);
  const box = await home.boundingBox();
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  });
  await home.locator('.nav-plasma-touch--pointer.active').first().waitFor();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await home.locator('.nav-plasma--active').waitFor({ state: 'detached' });
}

await mkdir(out, { recursive: true });
try {
  const context = await browser.newContext({ serviceWorkers: 'block', hasTouch: true, reducedMotion: 'reduce' });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/admin/settings') {
      if (route.request().method() === 'PATCH') {
        const change = route.request().postDataJSON();
        assert.equal(change.revision, snapshot.revision);
        writes.push(change.matte);
        snapshot.matte = change.matte;
        snapshot.revision++;
      }
      return route.fulfill({ json: snapshot });
    }
    assert.equal(route.request().method(), 'GET');
    if (url.pathname === '/admin') return route.fulfill({ contentType: 'text/html', body: renderAdminPage() });
    const locale = url.pathname.split('/')[1];
    if (url.pathname.endsWith('/onlayn-bronirovanie')) {
      if (bookingOpen) return route.fulfill({ contentType: 'text/html', body: await readFile('./' + locale + '/onlayn-bronirovanie.html') });
      const response = openingNotice(locale, level, 'GET', url, assetVersion);
      return route.fulfill({ status: response.status, contentType: 'text/html', body: await response.text() });
    }
    if (url.pathname === '/config/booking-status.json') return route.fulfill({ json: { open: bookingOpen } });
    if (locales.includes(locale) && url.pathname === `/${locale}/prays-list`) {
      return route.fulfill({ contentType: 'text/html', body: await readFile(`./${locale}/prays-list.html`) });
    }
    if (url.pathname === '/ru/') {
      const html = (await readFile('./ru/index.html', 'utf8')).replace('data-opening-material>', 'data-opening-material style="--opening-matte:' + level + '">');
      return route.fulfill({ contentType: 'text/html', body: html });
    }
    if (!url.pathname.startsWith('/assets/')) return route.abort();
    if (url.searchParams.get('v') === assetVersion) versionedAssets.add(url.pathname);
    const mime = { js: 'text/javascript', css: 'text/css', webp: 'image/webp', png: 'image/png' }[url.pathname.split('.').at(-1)];
    if (!mime) return route.abort();
    try {
      return await route.fulfill({ contentType: mime, body: await readFile('.' + url.pathname) });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return route.abort();
    }
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const viewports = [[320, 480], [320, 568], [390, 844], [480, 320], [568, 320], [768, 540], [768, 1024], [844, 390], [1024, 768], [1440, 900]];
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    for (const locale of locales) {
      for (level of [0, 100]) {
        await page.goto(origin + '/' + locale + '/onlayn-bronirovanie');
        const dialog = page.locator('dialog:modal');
        await dialog.waitFor();
        assert.equal(await dialog.locator('.opening-button-contour a:focus').count(), 1);
        await assertOpeningLayout(dialog, width, height);
        assert.deepEqual(await page.evaluate(() => document.getAnimations().map(a => [a.animationName, a.effect.target?.nodeName, a.effect.pseudoElement])), []);
        if (width === 390 && locale === 'ru') await page.screenshot({ path: out + '/ru-' + level + '.png' });
      }
    }
  }
  await page.goto(origin + '/ru/onlayn-bronirovanie');
  await page.keyboard.press('Escape');
  await page.waitForURL(origin + '/ru/');
  await page.goto(origin + '/ru/onlayn-bronirovanie');
  await page.keyboard.press('Enter');
  await page.waitForURL(origin + '/ru/');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  level = 0;
  await page.goto(origin + '/ru/onlayn-bronirovanie');
  const notice = page.locator('dialog');
  await assertOpeningRims(notice);
  for (const file of ['css/style.css', 'css/opening-material.css', 'js/opening-notice.js', 'js/nav-plasma.js', 'js/menu-contour.js']) {
    assert.ok(versionedAssets.has('/assets/' + file), 'The notice requested a versioned ' + file);
  }
  const home = notice.locator('.opening-button-contour a');
  await notice.locator('h1').tap();
  await page.screenshot({ path: out + '/mobile-whole-photo.png' });
  await assertFirstOpeningTouch(home, cdp);
  await home.tap();
  await page.waitForURL(origin + '/ru/');
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.goto(origin + '/ru/onlayn-bronirovanie');
  await notice.locator('h1').click();
  const box = await home.boundingBox();
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  await home.locator('.nav-plasma-touch--pointer.active').first().waitFor();
  const before = await home.locator('.nav-plasma--active').evaluate(el => el.style.getPropertyValue('--plasma-x'));
  await page.mouse.move(box.x + box.width - 8, box.y + box.height / 2, { steps: 6 });
  assert.notEqual(await home.locator('.nav-plasma--active').evaluate(el => el.style.getPropertyValue('--plasma-x')), before);
  await page.mouse.move(8, 8);
  await home.locator('.nav-plasma--active').waitFor({ state: 'detached' });
  const frames = out + '/hover-frames';
  if (process.env.OPENING_RECORD) {
    await mkdir(frames, { recursive: true });
    await page.clock.install();
    for (let i = 0; i < 128; i++) {
      if (i >= 12 && i < 110) await page.mouse.move(box.x + box.width * (.50 + .40 * Math.sin((i - 12) / 14)), box.y + box.height * (.50 + .25 * Math.sin(i / 9)));
      if (i === 110) await page.mouse.move(8, 8);
      await page.clock.runFor(100);
      await page.screenshot({ path: frames + '/' + String(i).padStart(3, '0') + '.png' });
    }
  }
  await page.keyboard.press('Tab');
  await home.focus();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await notice.locator('canvas.site-menu-contour').first().waitFor({ state: 'detached' });
  await home.locator('.nav-plasma--active').waitFor({ state: 'detached' });
  for (const background of ['white', 'black']) {
    await page.evaluate(color => document.body.style.setProperty('background', color, 'important'), background);
    assert.equal(await home.isVisible(), true);
    if (process.env.OPENING_RECORD) {
      const copy = notice.locator('p');
      await copy.evaluate(el => { el.style.color = 'transparent'; });
      await copy.screenshot({ path: out + '/background-' + background + '.png' });
      await copy.evaluate(el => el.style.removeProperty('color'));
    }
    assert.equal(await home.evaluate(el => getComputedStyle(el).outlineStyle), 'solid');
    assert.equal(await notice.locator('.opening-card').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(8, 15, 13, 0.576)');
  }
  const tile = page.locator('.service-card[data-opening-material]');
  for (level of [0, 100]) {
    await page.goto(origin + '/ru/');
    assert.equal(await tile.count(), 1);
    assert.equal(await tile.evaluate(el => getComputedStyle(el).backdropFilter), 'blur(' + (6 + level * 0.22) + 'px)');
  }
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  await page.goto(origin + '/ru/onlayn-bronirovanie');
  assert.equal(await page.locator('.opening-card').evaluate(el => getComputedStyle(el).backdropFilter), 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await cdp.send('Emulation.setEmulatedMedia', { features: [] });
  for (const locale of locales) {
    const url = `${origin}/${locale}/prays-list`;
    await page.goto(url);
    await page.locator('[data-price-modal-booking]').dispatchEvent('click');
    const dialog = page.locator('dialog.booking-opening-notice:modal');
    await dialog.waitFor();
    assert.equal(page.url(), url);
    assert.equal(await dialog.locator('.opening-button-contour a').getAttribute('href'), `/${locale}/`);
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of viewports) {
      await checkPriceDialog(dialog, locale, width, height);
    }
  }

  async function checkPriceDialog(dialog, locale, width, height) {
    await page.setViewportSize({ width, height });
    await assertOpeningLayout(dialog, width, height);
    assert.equal(await dialog.locator('summary').count(), 0);
    if (locale === 'de') {
      const wrapped = await dialog.locator('.booking-opening-notice__actions > *').evaluateAll(controls =>
        controls.filter(control => {
          const label = document.createRange();
          label.selectNodeContents(control);
          const bounds = control.getBoundingClientRect();
          const rects = [...label.getClientRects()];
          return new Set(rects.map(rect => Math.round(rect.top))).size > 1 ||
            rects.some(rect => rect.left < bounds.left - 1 || rect.right > bounds.right + 1);
        }).map(control => control.textContent.trim()));
      assert.deepEqual(wrapped, [], `German action labels fit at ${width}×${height}`);
    }
    const links = dialog.locator('.booking-opening-notice__actions > *, .booking-opening-notice__social a');
    assert.ok(await links.count() > 3, 'Price, terms, Continue and social links are present');
    for (const link of await links.all()) {
      assert.equal(await link.isVisible(), true);
      const bounds = await link.boundingBox();
      assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= height, 'The control is reachable on the first screen');
    }
    const allSocials = dialog.locator('.booking-opening-notice__social :is(.social-link-primary, .social-link--primary)');
    assert.equal(await allSocials.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      const label = element.ownerDocument.createRange();
      label.selectNodeContents(element);
      return [...label.getClientRects()].every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1);
    }), true, 'The all-socials label fits in its own link');
    if (height >= 720) {
      const gaps = await dialog.evaluate(element => {
        const bounds = selector => element.querySelector(selector).getBoundingClientRect();
        const actions = bounds('.booking-opening-notice__actions');
        const icons = [...element.querySelectorAll('.booking-opening-notice__social a')];
        const more = icons.pop().getBoundingClientRect();
        const row = icons.map(icon => icon.getBoundingClientRect());
        return [
          actions.top - bounds('.opening-button-contour').bottom,
          Math.min(...row.map(rect => rect.top)) - actions.bottom,
          more.top - Math.max(...row.map(rect => rect.bottom)),
          bounds('.opening-card').bottom - more.bottom,
        ];
      });
      assert.ok(gaps.every(gap => gap >= 10), `Separate controls for ${locale} at ${width}×${height}: ${gaps}`);
    }
    await assertOpeningRims(dialog);
    if (width === 390) {
      const embeddedHome = dialog.locator('.opening-button-contour a');
      await embeddedHome.locator('xpath=self::*[@data-nav-pill-bound="1"]').waitFor({ state: 'attached' });
      await assertFirstOpeningTouch(embeddedHome, cdp);
    }
    if (width <= 640) {
      const fitsViewport = await dialog.evaluate(element =>
        element.scrollWidth === element.clientWidth && element.scrollHeight === element.clientHeight);
      assert.equal(fitsViewport, true, 'The mobile dialog fits without overflow from the animated contour');
    }
    await page.screenshot({ path: `${out}/entry-${locale}-${width}x${height}.png` });
  }
  bookingOpen = true;
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const locale of locales) {
      await page.goto(origin + '/' + locale + '/onlayn-bronirovanie');
      const consent = page.locator('[data-cookie-choice="necessary"]:visible');
      if (await consent.count()) await consent.click();
      await page.locator('#open-booking-btn').click();
      await page.locator('#booking-modal[aria-hidden="false"]').waitFor();
    }
  }
  await page.goto(origin + '/admin');
  const slider = page.locator('#material-level');
  await slider.focus();
  await slider.press('End');
  assert.equal(await page.locator('#material-value').textContent(), '100%');
  assert.deepEqual(writes, []);
  await page.locator('#material-save').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Сохранено'));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#material-level').value === '100');
  await page.locator('#material-reset').click();
  assert.deepEqual(writes, [100]);
  await page.locator('#material-save').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Сохранено'));
  assert.deepEqual(writes, [100, 0]);
  console.log('Closed layouts at ' + viewports.length + ' sizes, social controls, 8 open booking flows, price entry, reduced transparency, keyboard dismissal and owner preview/save/reset passed.');
} finally {
  await browser.close();
}

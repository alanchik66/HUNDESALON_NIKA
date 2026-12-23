import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { renderAdminPage } from '../functions/_lib/admin-page.js';
import { defaultSiteSettings, settingsSnapshot } from '../functions/_lib/site-settings.js';
import { startStaticTestServer } from './lib/static-test-server.mjs';

async function openTestSite(t) {
  const server = await startStaticTestServer(fileURLToPath(new URL('../', import.meta.url)));
  let browser;
  // Chromium may still hold an active response when the assertions finish.
  t.after(async () => {
    try {
      await browser?.close();
    } finally {
      await server.close();
    }
  });
  browser = await chromium.launch();
  return { server, browser };
}

test('price selection and totals work independently of the booking section', async t => {
  const { server, browser } = await openTestSite(t);
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const errors = [];
  let defaultLead;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== server.baseUrl || request.method() !== 'GET') return route.abort();
    if (request.resourceType() !== 'document' || !url.searchParams.has('sections')) return route.continue();
    // Public site settings remove links to disabled sections before the price script runs.
    const response = await route.fetch();
    const closed = url.searchParams.get('sections') === 'closed';
    const html = await response.text();
    const body = closed ? html
      .replace('<html ', '<html data-disabled-sections="booking shop" ')
      .replace('</head>', `<template id="price-editorial-copy"><span data-price-copy="heroLead">${defaultLead}</span></template></head>`)
      .replace(/<a\b[^>]*\bdata-price-modal-booking\b[^>]*>[\s\S]*?<\/a>/i, '')
      : html.replace('<html ', '<html data-disabled-sections="promotions" ');
    await route.fulfill({ response, body });
  });

  for (const mode of ['unset', 'open', 'closed']) {
    const closed = mode === 'closed';
    const query = mode === 'unset' ? '' : '?sections=' + mode;
    await page.goto(server.baseUrl + '/ru/prays-list.html' + query, { waitUntil: 'domcontentloaded' });
    await page.locator('#mobile-nav').waitFor({ state: 'attached' });
    assert.equal(await page.locator('#mobile-nav a[href$="shop.html"], #mobile-nav a[href$="/shop"], #mobile-nav a[href="shop"], .header .nav-shop').count(), mode === 'open' ? 2 : 0, mode);
    const lead = await page.locator('.price-page-hero__lead').innerText();
    if (closed) assert.doesNotMatch(lead, /онлайн-запис/i);
    else defaultLead = lead;
    const card = page.locator('.price-card:has([data-price-breeds-toggle])').first();
    await card.locator('[data-price-breeds-toggle]').evaluate(button => button.click());
    await card.locator('[data-price-breed-select]').first().evaluate(button => button.click());
    const modal = page.locator('#booking-modal.active');
    await modal.locator('[data-booking-price-selection]').waitFor({ state: 'visible' });
    assert.ok(await modal.locator('[data-price-modal-breed] option').count());
    assert.equal(await modal.locator('.step-indicator').count(), closed ? 0 : 1);
    assert.equal(await modal.locator('[data-price-modal-booking]').count(), closed ? 0 : 1);
    const quote = modal.locator('[data-price-modal-selected-price]');
    const total = async () => Number(await quote.getAttribute('data-total-amount'));
    const primary = modal.locator('[data-price-modal-service-options] label').first();
    const extra = modal.locator('[data-price-modal-additional-service-options] label[data-service-index="2"]');
    await primary.evaluate(label => label.click());
    const base = await total();
    assert.ok(base > 0);
    assert.equal(await modal.locator('[data-price-modal-service-conditions-consent]').evaluate(el => el.required), !closed);
    await extra.evaluate(label => label.click());
    assert.ok(await total() > base);
    await extra.evaluate(label => label.click());
    assert.equal(await total(), base);
    assert.equal(await modal.locator('#booking-form:visible').count(), 0);
    await modal.locator('[data-price-modal-close]').evaluate(button => button.click());
    await modal.waitFor({ state: 'hidden' });
  }
  assert.deepEqual(errors, []);
});

test('mobile admin keeps a closed shop off until confirmation and preserves the appearance draft', async t => {
  const { server, browser } = await openTestSite(t);
  const page = await browser.newPage({ viewport: { width: 320, height: 690 }, hasTouch: true, isMobile: true });
  const state = defaultSiteSettings();
  state.sections.shop = false;
  const writes = [];
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== server.baseUrl) return route.abort();
    if (url.pathname === '/admin/') return route.fulfill({ contentType: 'text/html', body: renderAdminPage() });
    if (url.pathname !== '/api/admin/settings') return route.continue();
    if (request.method() === 'PATCH') {
      const change = request.postDataJSON();
      writes.push(change);
      state.sections.shop = change.enabled;
      state.revision++;
    }
    return route.fulfill({ json: settingsSnapshot(state) });
  });

  await page.goto(server.baseUrl + '/admin/');
  const shop = page.getByRole('switch', { name: 'Магазин', exact: true });
  await shop.waitFor();
  const box = await shop.boundingBox();
  assert.ok(box.y + box.height <= page.viewportSize().height && box.width > box.height);
  assert.equal(await shop.isChecked(), false);
  await page.locator('#material-level').press('End');
  await shop.tap();
  await page.locator('#discard-stay').tap();
  await page.locator('#discard-dialog').waitFor({ state: 'hidden' });
  assert.equal(await shop.isChecked(), false);
  assert.deepEqual(writes, []);

  const search = page.locator('#search');
  await search.focus();
  await search.evaluate(field => field.scrollIntoView({ block: 'start', behavior: 'instant' }));
  const start = (await search.boundingBox()).y;
  await search.fill('а');
  assert.ok(Math.abs((await search.boundingBox()).y - start) < 2);
  await search.fill('магазин');
  assert.equal(await shop.count(), 1);
  await shop.tap();
  const revision = state.revision;
  await page.locator('#discard-action').tap();
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('Сохранено'));
  assert.deepEqual(writes, [{ key: 'shop', enabled: true, revision }]);
  assert.equal(await shop.isChecked(), true);
  assert.equal(await page.locator('#material-level').inputValue(), '100');
  assert.ok(await page.locator('#material-save').isEnabled());
  await page.locator('#material-cancel').tap();
  assert.equal(await page.locator('#material-level').inputValue(), String(state.matte));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startStaticTestServer } from './lib/static-test-server.mjs';

test('price selection and totals work independently of the booking section', async t => {
  const server = await startStaticTestServer(fileURLToPath(new URL('../', import.meta.url)));
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const errors = [];
  let defaultLead;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== server.baseUrl || request.method() !== 'GET') return route.abort();
    if (request.resourceType() !== 'document' || !url.searchParams.has('closed')) return route.continue();
    // Public site settings remove links to disabled sections before the price script runs.
    const response = await route.fetch();
    const body = (await response.text())
      .replace('<html ', '<html data-disabled-sections="booking shop" ')
      .replace('</head>', `<template id="price-editorial-copy"><span data-price-copy="heroLead">${defaultLead}</span></template></head>`)
      .replace(/<a\b[^>]*\bdata-price-modal-booking\b[^>]*>[\s\S]*?<\/a>/i, '');
    await route.fulfill({ response, body });
  });

  for (const closed of [false, true]) {
    await page.goto(server.baseUrl + '/ru/prays-list.html' + (closed ? '?closed' : ''), { waitUntil: 'domcontentloaded' });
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

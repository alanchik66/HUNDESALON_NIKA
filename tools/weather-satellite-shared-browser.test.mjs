import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { startStaticTestServer } from './lib/static-test-server.mjs';
import { onRequest } from '../functions/api/weather.js';

test('homepage and current weather panel share one regional raster and retain weather on outage', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const now = Date.now();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async href => {
    const url = new URL(href);
    if (url.hostname !== 'api.brightsky.dev') return new Response(null, { status: 503 });
    const row = { temperature: 7, cloud_cover: 50, relative_humidity: 75, icon: 'cloudy',
      pressure_msl: 1015, visibility: 10000, source_id: 1 };
    const hourly = Array.from({ length: 130 }, (_, hour) => ({
      ...row, timestamp: new Date(Math.floor(now / 3600000) * 3600000 + hour * 3600000).toISOString(),
    }));
    return Response.json({ weather: url.pathname === '/weather' ? hourly
      : { ...row, timestamp: new Date(now - 300000).toISOString() },
    sources: [{ id: 1, station_name: 'Synthetic' }] });
  };
  let weather;
  try {
    const response = await onRequest({ env: {}, request: new Request(
      'https://weather.test/api/weather?latitude=51.34&longitude=12.37&timezone=Europe%2FBerlin&lang=ru') });
    assert.equal(response.status, 200);
    weather = await response.json();
  } finally { globalThis.fetch = originalFetch; }

  const png = await sharp({ create: { width: 16, height: 16, channels: 4, background: '#ffffffff' } }).png().toBuffer();
  const observedAt = new Date(now - 600000).toISOString();
  const source = { source: 'eumetsat-msg', observedAt, bbox: [5, 47, 16, 55.8],
    width: 16, height: 16, maskPng: png.toString('base64'), cloudTopPng: null };
  const server = await startStaticTestServer(root + 'dist');
  let browser;
  try {
    browser = await chromium.launch();
    for (const available of [true, false]) {
      const context = await browser.newContext({ viewport: { width: 1365, height: 850 }, serviceWorkers: 'block' });
      const page = await context.newPage();
      const rasterCalls = [];
      const vendorRequests = [];
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(server.baseUrl).origin) {
          if (/eumetsat\.int|brightsky\.dev/.test(url.hostname)) vendorRequests.push(url.href);
          return route.abort();
        }
        if (url.pathname === '/api/satellite-clouds') {
          rasterCalls.push(url.search);
          return route.fulfill(available ? { json: source } : { status: 503, json: { error: 'fixture_outage' } });
        }
        if (url.pathname === '/api/weather') return route.fulfill({ json: weather });
        return route.continue();
      });
      await page.goto(server.baseUrl + '/ru/', { waitUntil: 'domcontentloaded' });
      const host = page.locator('.header-weather-widget');
      const preview = host.locator('.weather-header-preview');
      await page.waitForSelector('.header-weather-widget[data-weather-mounted="true"]');
      await preview.waitFor({ state: 'attached', timeout: 20000 });
      await host.locator('.weather-header-card__toggle,.weather-header-trigger').first().waitFor({ state: 'attached', timeout: 10000 });
      await host.locator('.weather-header-trigger .weather-header-card__toggle').evaluate(button => button.click());
      const panel = host.locator('.weather-header-dropdown__hero');
      await panel.waitFor({ state: 'visible', timeout: 16000 });
      await page.waitForFunction(() => document.querySelector('.header-weather-widget')?.__weatherRegionalCloud?.requestedAt > 0);
      if (available) {
        await page.waitForFunction(() => {
          const root = document.querySelector('.header-weather-widget')?.shadowRoot;
          return root?.querySelector('.weather-header-preview')?.dataset.weatherRegionalCloudAt &&
            root?.querySelector('.weather-header-dropdown__hero')?.dataset.weatherRegionalCloudAt;
        });
      }
      assert.equal(await preview.getAttribute('data-weather-regional-cloud-at'), available ? observedAt : null);
      assert.equal(await panel.getAttribute('data-weather-regional-cloud-at'), available ? observedAt : null);
      assert.ok(await host.locator('.weather-header-dropdown__forecast-pill').count());
      assert.equal(await host.evaluate(el => el.__weatherWidgetInstance.getState().weather.current.temp_c), 7);
      assert.deepEqual(rasterCalls, ['']);
      assert.deepEqual(vendorRequests, []);
      await context.close();
    }
  } finally {
    await browser?.close();
    await server.close();
  }
});

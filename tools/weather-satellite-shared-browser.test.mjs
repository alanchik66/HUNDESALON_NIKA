import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { startBrowserTestServer } from './lib/browser-test-site.mjs';
import { onRequest } from '../functions/api/weather.js';
import { onRequest as getRegionalClouds } from '../functions/api/satellite-clouds.js';

test('homepage and current weather panel share one regional raster and retain weather on outage', async () => {
  const now = Date.now();
  const originalFetch = globalThis.fetch;
  // The western half of this shared grid is clear, the eastern half cloudy.
  const png = await sharp({ create: { width: 192, height: 384, channels: 4, background: '#008200ff' } })
    .extend({ right: 192, background: '#ffffffff' }).png().toBuffer();
  const transparentPng = await sharp({ create: { width: 384, height: 384, channels: 4, background: '#00000000' } }).png().toBuffer();
  const observedAt = new Date(now - 600000).toISOString();
  const points = [[51.34, 12.37], [53.55, 9.99]];
  async function fixtures(latitude, longitude, variant) {
    const available = variant === 'cloudy' || variant === 'transparent';
    const eumetsat = [];
    globalThis.fetch = async href => {
      const url = new URL(href);
      if (url.hostname === 'view.eumetsat.int') {
        eumetsat.push(url);
        const kind = url.searchParams.get('request');
        if (kind === 'GetCapabilities') return new Response(['clm', 'cth'].map(layer =>
          '<Layer><Name>' + layer + '</Name><Dimension name="time" default="' + observedAt + '"/></Layer>').join(''),
        { headers: { 'Content-Type': 'text/xml' } });
        if (kind === 'GetMap' && available) return new Response(variant === 'transparent' ? transparentPng : png, { headers: { 'Content-Type': 'image/png' } });
        if (kind === 'GetMap' && variant === 'exception') return new Response(
          '<ServiceExceptionReport><ServiceException>Unavailable</ServiceException></ServiceExceptionReport>',
          { headers: { 'Content-Type': 'application/vnd.ogc.se_xml' } });
        return new Response(null, { status: 503 });
      }
      if (url.hostname !== 'api.brightsky.dev') return new Response(null, { status: 503 });
      const row = { temperature: 7, cloud_cover: 90, relative_humidity: 75, icon: 'cloudy',
        pressure_msl: 1015, visibility: 10000, source_id: 1 };
      const hourly = Array.from({ length: 130 }, (_, hour) => ({
        ...row, timestamp: new Date(Math.floor(now / 3600000) * 3600000 + hour * 3600000).toISOString(),
      }));
      return Response.json({ weather: url.pathname === '/weather' ? hourly
        : { ...row, timestamp: new Date(now - 300000).toISOString() },
      sources: [{ id: 1, station_name: 'Synthetic', dwd_station_id: '01078', wmo_station_id: '10400', observation_type: 'synop' }] });
    };
    try {
      const response = await onRequest({ env: {}, request: new Request(
        'https://weather.test/api/weather?latitude=' + latitude + '&longitude=' + longitude + '&timezone=Europe%2FBerlin&lang=ru') });
      assert.equal(response.status, 200);
      const weather = await response.json();
      assert.equal(weather.weatherMeta.fieldSources.cloudCover.wmoStationId, '10400');
      assert.equal(weather.current.cloud, 90);
      assert.deepEqual(eumetsat, [], 'station-backed weather enrichment must not call EUMETSAT');
      const raster = await getRegionalClouds({ request: new Request('https://weather.test/api/satellite-clouds') });
      assert.equal(raster.status, available ? 200 : 503);
      assert.deepEqual(eumetsat.map(url => url.searchParams.get('request')).sort(), ['GetCapabilities', 'GetMap', 'GetMap']);
      for (const url of eumetsat.filter(url => url.searchParams.get('request') === 'GetMap')) {
        assert.equal(url.searchParams.get('bbox'), '5,47,16,55.8');
        assert.equal(url.searchParams.get('crs'), 'CRS:84');
        assert.equal(url.searchParams.get('exceptions'), 'XML');
        assert.equal(url.searchParams.has('i'), false);
        assert.equal(url.searchParams.has('j'), false);
        assert.ok(!url.href.includes(String(latitude)) && !url.href.includes(String(longitude)));
      }
      return { weather, status: raster.status, source: await raster.json() };
    } finally { globalThis.fetch = originalFetch; }
  }

  const server = await startBrowserTestServer({ sourceRoot: 'dist' });
  let browser;
  try {
    browser = await chromium.launch();
    for (const [latitude, longitude] of points) for (const variant of ['cloudy', 'outage', 'exception', 'transparent']) {
      const available = variant === 'cloudy';
      const { weather, source, status } = await fixtures(latitude, longitude, variant);
      const exception = available && await fixtures(latitude, longitude, 'exception');
      const context = await browser.newContext({
        viewport: { width: 1365, height: 850 }, serviceWorkers: 'block',
        geolocation: { latitude, longitude }, permissions: ['geolocation'],
      });
      const page = await context.newPage();
      // Browser geolocation timestamps come from the real device clock. A later
      // case must not interpret a fresh fix as a point from the future.
      await page.clock.install({ time: Date.now() });
      const rasterCalls = [];
      let cloudModuleUrl;
      const vendorRequests = [];
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(server.baseUrl).origin) {
          if (/eumetsat\.int|brightsky\.dev/.test(url.hostname)) vendorRequests.push(url.href);
          return route.abort();
        }
        if (url.pathname.endsWith('/header-weather-satellite-clouds.js')) cloudModuleUrl = url.href;
        if (url.pathname === '/api/satellite-clouds') {
          rasterCalls.push(url.search);
          if (available && rasterCalls.length > 1) return route.fulfill({ status: exception.status, json: exception.source });
          return route.fulfill({ status, json: source });
        }
        if (url.pathname === '/api/weather') return route.fulfill({ json: weather });
        return route.continue();
      });
      const initialRaster = page.waitForResponse(response => new URL(response.url()).pathname === '/api/satellite-clouds');
      await page.goto(server.baseUrl + '/ru/', { waitUntil: 'domcontentloaded' });
      const host = page.locator('.header-weather-widget');
      const preview = host.locator('.weather-header-preview');
      await page.waitForSelector('.header-weather-widget[data-weather-mounted="true"]');
      await preview.waitFor({ state: 'attached', timeout: 30000 });
      await host.locator('.weather-header-card__toggle,.weather-header-trigger').first().waitFor({ state: 'attached', timeout: 10000 });
      await host.locator('.weather-header-trigger .weather-header-card__toggle').evaluate(button => button.click());
      const panel = host.locator('.weather-header-dropdown__hero');
      await panel.waitFor({ state: 'visible', timeout: 16000 });
      await page.waitForFunction(() => document.querySelector('.header-weather-widget')?.__weatherRegionalCloud?.requestedAt > 0);
      await initialRaster;
      assert.ok(cloudModuleUrl, 'regional cloud module loaded');
      const readObservation = () => page.evaluate(async ({ moduleUrl, latitude, longitude }) => {
        const { readRegionalCloudObservation } = await import(moduleUrl);
        return readRegionalCloudObservation(document, { latitude, longitude });
      }, { moduleUrl: cloudModuleUrl, latitude, longitude });
      if (!available) assert.equal(await readObservation(), null);
      if (available) {
        await page.waitForFunction(() => {
          const root = document.querySelector('.header-weather-widget')?.shadowRoot;
          return root?.querySelector('.weather-header-preview')?.dataset.weatherRegionalCloudAt &&
            root?.querySelector('.weather-header-dropdown__hero')?.dataset.weatherRegionalCloudAt;
        });
      }
      assert.equal(await preview.getAttribute('data-weather-regional-cloud-at'), available ? observedAt : null);
      assert.equal(await panel.getAttribute('data-weather-regional-cloud-at'), available ? observedAt : null);
      assert.deepEqual(await host.evaluate(el => el.dataset.weatherLocation.split(',').map(Number)), [latitude, longitude]);
      if (available) {
        assert.equal(await host.evaluate(el => el.__weatherRegionalCloud.observation.fraction), longitude > 10.5 ? 1 : 0);
      }
      assert.ok(await host.locator('.weather-header-dropdown__forecast-pill').count());
      assert.equal(await host.evaluate(el => el.__weatherWidgetInstance.getState().weather.current.temp_c), 7);
      assert.deepEqual(rasterCalls, ['']);
      if (available) {
        const refresh = page.waitForResponse(response => new URL(response.url()).pathname === '/api/satellite-clouds');
        await page.clock.fastForward(6 * 60_000);
        assert.equal((await refresh).status(), 503);
        // Wait for the shared loader to settle and report the last real observation.
        assert.equal((await readObservation())?.observedAt, observedAt);
        assert.equal(await preview.getAttribute('data-weather-regional-cloud-at'), observedAt);
        assert.equal(await panel.getAttribute('data-weather-regional-cloud-at'), observedAt);
        assert.equal(await host.evaluate(el => el.__weatherWidgetInstance.getState().weather.current.temp_c), 7);
        assert.deepEqual(rasterCalls, ['', '']);
      }
      assert.deepEqual(vendorRequests, []);
      await context.close();
    }
  } finally {
    await browser?.close();
    await server.close();
  }
});

import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

import { startBrowserTestServer } from './lib/browser-test-site.mjs';

const routes = [
  '/de/',
  '/ru/prays-list.html',
  '/en/onlayn-bronirovanie.html',
  '/uk/kontakty.html',
  '/reviews.html',
  ...['de', 'en', 'ru', 'uk'].map(locale => `/${locale}/reyting.html`),
];
const reports = [];
const server = await startBrowserTestServer();
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });

try {
  for (const route of routes) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    // Exercise the accessible booking form with an isolated open-salon fixture.
    await context.route(server.baseUrl + '/config/booking-status.json', route =>
      route.fulfill({ json: { open: true } }));
    const page = await context.newPage();
    const pageErrors = [];
    const failedRequests = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('requestfailed', request => {
      if (request.url().startsWith(server.baseUrl)) {
        failedRequests.push({ url: request.url(), error: request.failure()?.errorText });
      }
    });
    console.log(`[a11y-smoke] Checking ${route}`);
    await page.goto(`${server.baseUrl}${route}`, { waitUntil: 'domcontentloaded', timeout: 30000 });

    // The universal QR chooser has no locale, so site-shell intentionally omits its localized header.
    let weatherHostRole = null;
    if (route !== '/reviews.html') {
      try {
        weatherHostRole = await page.locator('.header-weather-widget').getAttribute('role');
      } catch (error) {
        const startup = await page.evaluate(() => ({
          url: location.href,
          readyState: document.readyState,
          headerCount: document.querySelectorAll('header.header').length,
          shellAvailable: typeof window.SiteShell?.init === 'function',
          scriptSources: Array.from(document.scripts, script => script.src).filter(Boolean),
        }));
        throw new Error(`${route}: weather header startup failed: ${JSON.stringify({ startup, pageErrors, failedRequests })}`,
          { cause: error });
      }
    }
    if (route !== '/reviews.html') {
      assert.equal(weatherHostRole, 'group', `${route}: the named weather widget must expose a group role`);
    }

    const cookieAccept = page.locator('[data-cookie-choice="accept"]');
    if (await cookieAccept.count()) await cookieAccept.first().click();

    if (route.includes('prays-list')) {
      const card = page.locator('[data-price-categories] .price-card:visible').first();
      await card.locator('[data-price-open]:visible, [data-price-card-toggle]:visible').first().waitFor({ timeout: 15000 });
      const open = card.locator('[data-price-open]');
      if (!(await open.isVisible())) await card.locator('[data-price-card-toggle]').click();
      await open.click();
      const bookingModal = page.locator('#booking-modal[data-price-booking-flow].active');
      await bookingModal.waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForFunction(() => document.querySelector('#booking-modal')?.dataset.bookingStep === '0');
      // Allow the already queued initial focus callback to finish before testing deliberate keyboard focus.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
      await page.waitForFunction(() => {
        const activeStep = document.querySelector('#booking-modal .booking-step.active');
        return activeStep?.contains(document.activeElement);
      }, null, { polling: 'raf' });
      assert.equal(await bookingModal.getAttribute('role'), 'dialog');
      assert.equal(await bookingModal.getAttribute('aria-modal'), 'true');
      assert.equal(await bookingModal.getAttribute('aria-hidden'), 'false');
      assert.equal(await bookingModal.locator('.booking-step.active').count(), 1);
      assert.equal(await page.locator('#client-registration-modal').count(), 0);
      const closeButton = bookingModal.locator('.modal-close');
      assert.ok(await closeButton.getAttribute('aria-label'), 'the close control must have an accessible name');
      await closeButton.focus();
      assert.equal(await closeButton.evaluate(element => element === document.activeElement), true,
        'the close control must own focus before testing the dialog focus loop');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await bookingModal.evaluate(element => element.contains(document.activeElement)), true,
        'reverse Tab must stay inside the unified dialog');
      assert.equal(await closeButton.evaluate(element => element === document.activeElement), false,
        'reverse Tab must move from the close control to another control inside the dialog');
      await page.keyboard.press('Tab');
      assert.equal(await closeButton.evaluate(element => element === document.activeElement), true,
        'Tab must wrap from the last control back to the close button');
    }

    const analysis = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const blocking = analysis.violations.filter(item => item.impact === 'critical' || item.impact === 'serious');
    reports.push({
      route,
      weatherHostRole,
      blocking: blocking.map(item => ({
        id: item.id,
        impact: item.impact,
        help: item.help,
        targets: item.nodes.flatMap(node => node.target.map(String)).slice(0, 8),
      })),
    });
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}

const failures = reports.filter(report => report.blocking.length > 0);
console.log(JSON.stringify({ ok: failures.length === 0, reports }, null, 2));
if (failures.length > 0) process.exitCode = 1;

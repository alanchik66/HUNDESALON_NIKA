import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, devices } from 'playwright';

const baseUrl = process.argv[2] || 'http://127.0.0.1:8788';
const origin = new URL(baseUrl).origin;
const outputDir = 'test-results/booking-auto-species';
const supportedLocales = ['ru', 'uk', 'en', 'de'];
const locales = (process.argv[3] ? process.argv[3].split(',') : supportedLocales)
  .filter(locale => supportedLocales.includes(locale));

const getFutureDate = () => {
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return [...document.querySelectorAll('.calendar-day[data-date]:not(.is-disabled)')]
    .map(button => button.dataset.date)
    .find(date => date > todayIso) || '';
};

const readPetProfile = () => {
  const form = document.querySelector('#booking-form');
  const species = form?.querySelector('input[name="pet_species"][data-booking-pet-species]');
  const breed = form?.querySelector('[name="pet_breed"]');
  const payload = form ? new FormData(form) : null;
  const activeStep = document.querySelector('#step-3.active');
  return {
    speciesSelectCount: form?.querySelectorAll('select[name="pet_species"]').length || 0,
    speciesVisibleInputCount: form?.querySelectorAll('input[name="pet_species"]:not([type="hidden"])').length || 0,
    speciesDisplayCount: form?.querySelectorAll('[data-booking-pet-species-display]').length || 0,
    speciesType: species?.type || '',
    speciesKey: species?.value || '',
    submittedSpecies: payload?.getAll('pet_species') || [],
    breed: breed?.value || '',
    breedReadonly: Boolean(breed?.readOnly),
    submittedBreeds: payload?.getAll('pet_breed') || [],
    activeStepHeight: activeStep?.clientHeight || 0,
    activeStepScrollHeight: activeStep?.scrollHeight || 0,
    pageOverflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
};

const assertPetProfile = (state, species, breed, label) => {
  assert.equal(state.speciesSelectCount, 0, `${label}: duplicate species select`);
  assert.equal(state.speciesVisibleInputCount, 0, `${label}: duplicate visible species input`);
  assert.equal(state.speciesDisplayCount, 0, `${label}: duplicate readonly species display`);
  assert.equal(state.speciesType, 'hidden', `${label}: automatic species field must be hidden`);
  assert.equal(state.speciesKey, species, `${label}: automatic species key`);
  assert.deepEqual(state.submittedSpecies, [species], `${label}: submitted species`);
  assert.equal(state.breed, breed, `${label}: selected breed`);
  assert.equal(state.breedReadonly, true, `${label}: breed must remain readonly`);
  assert.deepEqual(state.submittedBreeds, [breed], `${label}: submitted breed`);
};

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [];
const newBookingContext = async options => {
  const context = await browser.newContext(options);
  await context.route(
    url => url.origin === origin && url.pathname === '/config/booking-status.json',
    route => route.fulfill({ json: { open: true } })
  );
  return context;
};

try {
  for (const locale of locales) {
    for (const mode of ['desktop', 'mobile']) {
      const mobile = mode === 'mobile';
      const context = await newBookingContext({
        viewport: mobile ? devices['iPhone 13'].viewport : { width: 1440, height: 1000 },
        isMobile: mobile,
        hasTouch: mobile,
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));

      try {
        await page.goto(`${baseUrl}/${locale}/onlayn-bronirovanie.html`, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
        const cookieAccept = page.locator('[data-cookie-choice="accept"]');
        if (await cookieAccept.count()) await cookieAccept.first().click();

        await page.locator('#open-booking-btn').click();
        await page.waitForSelector('#booking-modal.active', { timeout: 15000 });
        await page.waitForSelector('[data-booking-breed]', { timeout: 15000 });
        const expectedBreed = await page.locator('[data-booking-breed]').evaluate(
          select => select.selectedOptions[0]?.textContent.trim() || ''
        );
        assert.ok(expectedBreed, `${locale} ${mode}: selected catalog breed is missing`);
        await page.locator('[data-booking-client-type]').selectOption('new');
        await page.locator('[data-booking-coat-condition]').selectOption('good');
        await page.locator('[data-booking-behavior]').selectOption('calm');
        await page.locator('#next-step-1').click();
        await page.waitForSelector('#step-2.active', { timeout: 15000 });

        const futureDate = await page.evaluate(getFutureDate);
        if (!futureDate) throw new Error(`${locale} ${mode}: future date missing`);
        await page.locator(`[data-date="${futureDate}"]`).click();
        await page.waitForFunction(
          () => document.querySelector('[data-booking-availability-status]')?.dataset.state !== 'loading',
          null,
          { timeout: 15000 }
        );
        await page.waitForFunction(
          () => document.querySelectorAll('#time-slots-container .time-slot').length > 0,
          null,
          { timeout: 15000 }
        );
        await page.locator('#time-slots-container .time-slot').first().click();
        await page.locator('#next-step-2').click();
        await page.waitForSelector('#step-3.active', { timeout: 15000 });
        await page.waitForTimeout(1000);

        const state = await page.evaluate(readPetProfile);
        assertPetProfile(state, 'dog', expectedBreed, `${locale} ${mode}`);
        if (state.pageOverflowX) throw new Error(`${locale} ${mode}: horizontal overflow`);
        if (pageErrors.length) throw new Error(`${locale} ${mode}: ${pageErrors.join(' | ')}`);

        if (locale === 'ru') {
          await page.screenshot({ path: `${outputDir}/ru-${mode}-step-3-auto.png`, fullPage: false });
        }
        results.push({ locale, mode, ...state });
      } finally {
        await context.close();
      }
    }
  }

  if (locales.includes('ru')) {
    const speciesCases = [
      { label: 'Кошки', key: 'cat' },
      { label: 'Морские свинки', key: 'guinea_pig' },
      { label: 'Кролики', key: 'rabbit' },
    ];
    const context = await newBookingContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    try {
      await page.goto(`${baseUrl}/ru/onlayn-bronirovanie.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const cookieAccept = page.locator('[data-cookie-choice="accept"]');
      if (await cookieAccept.count()) await cookieAccept.first().click();
      await page.locator('#open-booking-btn').click();
      await page.waitForSelector('[data-booking-breed]', { timeout: 15000 });

      for (const speciesCase of speciesCases) {
        const option = await page.locator('[data-booking-breed] option').evaluateAll((options, label) => {
          const match = options.find(item => item.textContent?.includes(label));
          return match ? { value: match.value, label: match.textContent.trim() } : null;
        }, speciesCase.label);
        if (!option?.value) throw new Error(`ru species case option missing: ${speciesCase.label}`);
        await page.locator('[data-booking-breed]').selectOption(option.value);
        const state = await page.evaluate(readPetProfile);
        assertPetProfile(state, speciesCase.key, option.label, `ru ${speciesCase.label}`);
        results.push({ locale: 'ru', mode: `species-${speciesCase.key}`, ...state });
      }
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify({ ok: true, results }, null, 2));

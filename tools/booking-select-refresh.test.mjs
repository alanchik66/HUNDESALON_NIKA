import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { chromium, webkit } from 'playwright';
import { resolveBrowserTestSite, startBrowserTestServer } from './lib/browser-test-site.mjs';

const engines = { chromium, webkit };
const selectedEngines = (process.env.BOOKING_SELECT_ENGINES || 'chromium,webkit').split(',');
// The entrance loader can delay first interactions and direct links for up to 15 seconds.
const bookingEntranceTimeout = 20000;
const outputRoot = path.resolve(
  process.env.BOOKING_SELECT_OUTPUT || 'output/release-2026-11-17/remediation/select-fix'
);

for (const name of selectedEngines) {
  if (process.env.BOOKING_SELECT_PHASES !== 'fallback')
    test(
      `${name}: mounted booking selects enhance once and preserve native change behavior`,
      { timeout: 130000 },
      async () => {
        const out = path.join(outputRoot, name);
        await mkdir(out, { recursive: true });
        const result = {
          engine: name,
          status: 'running',
          checkpoints: [],
          pointers: [],
          errors: [],
          blockedMutations: [],
          cleanup: {},
        };
        let server, browser, context, page;
        const save = () => writeFile(path.join(out, 'results.json'), JSON.stringify(result, null, 2));
        const checkpoint = async name => {
          result.checkpoints.push(name);
          await save();
        };
        // Verify the hit point directly when the animated dialog holds a nested scrollport.
        const nativePointer = async (locator, waitForClickResult) => {
          await locator.waitFor({ state: 'visible', timeout: 5000 });
          const sample = scroll => locator.evaluate((element, scroll) => {
            if (scroll) element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
            const bounds = element.getBoundingClientRect(),
              root = element.getRootNode();
            const hit = root.elementFromPoint?.(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
            const closeTarget = element.matches('.modal-close');
            const ancestors = [];
            if (closeTarget)
              for (let parent = element.parentElement; parent; parent = parent.parentElement) {
                const style = getComputedStyle(parent);
                ancestors.push({
                  tag: parent.tagName,
                  id: parent.id,
                  className: parent.className,
                  transform: style.transform,
                  animationName: style.animationName,
                  animationDuration: style.animationDuration,
                });
              }
            return {
              bounds: bounds.toJSON(),
              transform: getComputedStyle(element).transform,
              hitTarget: hit === element || element.contains(hit),
              hitTag: hit?.tagName,
              closeTarget,
              backTarget: element.matches('#prev-step-2, #prev-step-3'),
              ancestors,
            };
          }, scroll);
          const samples = [await sample(true)];
          const needsStablePosition = samples[0].closeTarget || samples[0].backTarget;
          const stationary = (a, b) => Math.abs(a.bounds.x - b.bounds.x) < 0.5 && Math.abs(a.bounds.y - b.bounds.y) < 0.5;
          if (samples[0].backTarget) {
            // Both back buttons occupy the same slot. Start the new button's
            // hover before measuring its final position on the restored step.
            const { x, y, width, height } = samples[0].bounds;
            await page.mouse.move(x + width / 2, y + height / 2);
          }
          for (let index = 1; index < 3 && (needsStablePosition || !samples.at(-1).hitTarget); index++) {
            await page.waitForTimeout(150);
            samples.push(await sample(false));
          }
          while (samples[0].backTarget && samples.length < 8 && !stationary(samples.at(-1), samples.at(-2))) {
            await page.waitForTimeout(150);
            samples.push(await sample(false));
          }
          result.pointers.push({ target: locator.toString(), samples });
          await save();
          const final = samples.at(-1),
            previous = samples.at(-2);
          assert.ok(final.hitTarget, 'native pointer point belongs to target');
          if (needsStablePosition)
            assert.ok(
              stationary(final, previous),
              'dialog navigation target remains stationary before the native pointer click'
            );
          await Promise.all([
            waitForClickResult?.(),
            page.mouse.click(final.bounds.x + final.bounds.width / 2, final.bounds.y + final.bounds.height / 2),
          ]);
        };
        const mountedSelects = () =>
          page.locator('#booking-modal .booking-selection select:not([hidden])').evaluateAll(selects =>
            selects.map(select => ({
              field: [...select.attributes].find(attribute => attribute.name.startsWith('data-booking-'))?.name,
              wrappers: select.closest('.site-select') ? 1 : 0,
              nested: select.closest('.site-select')?.parentElement?.closest('.site-select') ? 1 : 0,
               triggers: select.closest('.site-select')?.querySelectorAll('.site-select__trigger').length || 0,
              nativeHidden: getComputedStyle(select).clipPath !== 'none',
            }))
          );
        const assertMounted = rows => {
          assert.equal(rows.length, 5, 'coat, breed and three risk fields remain present');
          assert.ok(
            rows.every(row => row.wrappers === 1 && row.nested === 0 && row.triggers === 1 && row.nativeHidden),
            'every mounted visible field uses exactly one shared select control'
          );
        };
        const waitForBookingClosed = () => page.waitForFunction(
          () =>
            !document.querySelector('#booking-modal')?.classList.contains('active') &&
            !document.body.classList.contains('booking-modal-open'),
          null,
          { timeout: 4000, polling: 50 }
        );
        try {
          server = await startBrowserTestServer({ port: 0 });
          result.origin = server.baseUrl;
          result.testSite = server.scope;
          result.physicalDevice = false;
          browser = await engines[name].launch({ headless: true, timeout: 10000 });
          context = await browser.newContext({
            viewport: { width: 375, height: 900 },
            deviceScaleFactor: 2,
            isMobile: true,
            hasTouch: true,
            locale: 'ru',
            serviceWorkers: 'block',
          });
          await context.addInitScript(() =>
            Object.defineProperty(navigator, 'geolocation', {
              value: {
                getCurrentPosition(_success, error) {
                  setTimeout(() => error?.({ code: 1, message: 'Isolated booking QA: no real GPS' }), 0);
                },
                watchPosition() {
                  return 1;
                },
                clearWatch() {},
              },
            })
          );
          await context.addInitScript(() => {
            // Weather is covered separately. Keep its startup reads off WebKit's navigation transport.
            const fixtureBody = JSON.stringify({ error: 'No weather location in the booking QA fixture' });
            const isWeatherRead = (method, input) => {
              if (String(method).toUpperCase() !== 'GET') return false;
              try {
                const url = new URL(input, location.href);
                const localWeather = url.origin === location.origin &&
                  ['/api/weather', '/reverse-geocode'].includes(url.pathname);
                const astronomy = url.origin === 'https://api.sunrise-sunset.org' && url.pathname === '/json';
                return localWeather || astronomy;
              } catch {
                return false;
              }
            };
            const nativeFetch = window.fetch;
            window.fetch = (input, options) => {
              const request = input instanceof window.Request ? input : null;
              if (!isWeatherRead(options?.method ?? request?.method ?? 'GET', request?.url ?? input)) {
                return nativeFetch.call(window, input, options);
              }
              return Promise.resolve(new window.Response(fixtureBody, {
                status: 404,
                headers: { 'content-type': 'application/json' },
              }));
            };

            const fixtureXhrs = new WeakSet();
            const xhr = window.XMLHttpRequest.prototype;
            const nativeOpen = xhr.open;
            const nativeSend = xhr.send;
            xhr.open = function (method, url, ...options) {
              const result = nativeOpen.call(this, method, url, ...options);
              if (isWeatherRead(method, url) && options[0] !== false) fixtureXhrs.add(this);
              else fixtureXhrs.delete(this);
              return result;
            };
            xhr.send = function (body) {
              if (!fixtureXhrs.delete(this)) return nativeSend.call(this, body);
              window.queueMicrotask(() => {
                const reply = { readyState: 4, status: 404, statusText: 'Not Found', responseText: fixtureBody };
                for (const [field, value] of Object.entries(reply)) {
                  Object.defineProperty(this, field, { configurable: true, value });
                }
                try {
                  this.dispatchEvent(new Event('loadend'));
                } finally {
                  for (const field of Object.keys(reply)) delete this[field];
                }
              });
            };
          });
          const origin = new URL(server.baseUrl);
          await context.route('**/*', route => {
            const request = route.request(),
              url = new URL(request.url());
            if (url.pathname === '/assets/js/site-select.js') {
              (result.selectModuleRequests ||= []).push(url.href);
            }
            if (!['GET', 'HEAD'].includes(request.method())) {
              result.blockedMutations.push({ method: request.method(), pathname: url.pathname });
              return route.abort();
            }
            if (!server.artifact && url.pathname === '/assets/js/header-weather-moon-work.js') {
              // Keep rapid document navigations independent of the lunar worker lifecycle.
              return route.fulfill({
                contentType: 'text/javascript',
                body: 'export const createLunarWorkClient = () => ({ render: async () => null, dispose() {} });',
              });
            }
            if (url.pathname === '/booking-availability')
              return route.fulfill({ json: { success: true, configured: true, busyIntervals: [] } });
            if (url.origin === origin.origin && url.pathname === '/config/booking-status.json')
              return route.fulfill({ json: { open: true } });
            if (url.pathname === '/assets/js/local-dev-refresh.js') return route.fulfill({ body: '// isolated QA' });
            return url.origin === origin.origin || ['fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)
              ? route.continue()
              : route.abort();
          });
          page = await context.newPage();
          page.setDefaultTimeout(5000);
          page.on('pageerror', error => result.errors.push(error.message));
          await page.goto(server.baseUrl + '/ru/onlayn-bronirovanie.html', {
            waitUntil: 'domcontentloaded',
            timeout: 12000,
          });
          await page.waitForFunction(
            () => !window.NikaSiteLoader?.active,
            null,
            { timeout: bookingEntranceTimeout, polling: 50 }
          );
          await nativePointer(page.locator('[data-cookie-choice="necessary"]'));
          await page.locator('.cookie-consent').waitFor({ state: 'hidden', timeout: 5000 });
          await checkpoint('native-necessary-consent');
          await nativePointer(page.locator('#open-booking-btn'));
          // This readiness flag is timer-driven, independent of the browser's paint scheduler.
          await page.waitForFunction(
            () => document.querySelector('#booking-modal')?.classList.contains('is-alive'),
            null,
            { timeout: 4000, polling: 50 }
          );
          result.initialMount = await mountedSelects();
          assertMounted(result.initialMount);
          const expectedSelectModule = await page.evaluate(() => {
            const script = Array.from(document.scripts).find(candidate => {
              const src = new URL(candidate.src, document.baseURI);
              return src.origin === location.origin && src.pathname === '/assets/js/main.js';
            });
            const main = new URL(script.src);
            main.pathname = '/assets/js/site-select.js';
            return main.href;
          });
          assert.deepEqual(result.selectModuleRequests, [expectedSelectModule],
            'managed selectors load one local module with the same asset version as main');
          await checkpoint('first-mount-measured');

          const mobileLayout = await page.waitForFunction(() => {
            const modal = document.getElementById('booking-modal');
            const selection = modal.querySelector('.booking-selection').getBoundingClientRect();
            const rect = element => element.getBoundingClientRect();
            const actions = Array.from(modal.querySelectorAll('#step-1 .modal-buttons > button'), button => {
              const bounds = rect(button);
              return { leftOffset: bounds.left - selection.left, rightOffset: bounds.right - selection.right };
            });
            // Opening motion can project elements at different heights onto different horizontal coordinates.
            if (actions.some(action => Math.abs(action.leftOffset) >= 2 || Math.abs(action.rightOffset) >= 2)) {
              return false;
            }
            return {
              steps: Array.from(modal.querySelectorAll('.step-indicator .step'), step => ({
                top: rect(step).top, label: step.textContent.trim(),
              })),
              windowActions: Array.from(modal.querySelectorAll('.booking-window-actions .booking-window-action'), button => ({
                bottom: rect(button).bottom, label: button.getAttribute('aria-label'),
              })),
              cardTracks: Array.from(
                modal.querySelectorAll('[data-booking-service-buttons], [data-booking-extras]'),
                list => getComputedStyle(list).gridAutoRows
              ),
              actions,
            };
          }, null, { timeout: 4000, polling: 50 });
          result.mobileLayout = await mobileLayout.jsonValue();
          const { steps, cardTracks, actions, windowActions } = result.mobileLayout;
          assert.equal(steps.length, 3);
          assert.ok(steps.every(step => step.label && !/^\d+\./.test(step.label) && Math.abs(step.top - steps[0].top) < 2));
          assert.deepEqual(windowActions.map(button => button.label), ['Свернуть запись', 'Закрыть без сохранения']);
          assert.ok(windowActions.every(button => button.bottom <= steps[0].top + 1));
          assert.deepEqual(cardTracks, ['auto', 'auto']);
          assert.equal(actions.length, 2);
          assert.ok(actions.every(action => Math.abs(action.leftOffset) < 2 && Math.abs(action.rightOffset) < 2));
          await checkpoint('mobile-booking-layout-measured');

          const breedPicker = page.locator('[data-booking-breed-picker]');
          const breedSearch = breedPicker.getByRole('combobox', { name: 'Поиск породы' });
          const breedSelect = breedPicker.locator('[data-booking-breed]');
          const browseBreeds = breedPicker.getByRole('button', { name: 'Список пород и категорий' });
          const breedResults = breedPicker.getByRole('listbox', { name: 'Поиск породы' });
          const labrador = breedResults.getByRole('option', { name: 'Лабрадор-ретривер', exact: true });
          const assertBreedAtRest = async (entry, expectedBreed) => {
            await page.waitForFunction(() => document.activeElement?.matches('#step-1 > h3'));
            const state = await breedSearch.evaluate(input => ({
              value: input.value, start: input.selectionStart, end: input.selectionEnd,
              focused: input === document.activeElement,
            }));
            assert.equal(state.focused, false, `${entry}: the search must wait for user focus`);
            assert.equal(state.start, state.end, `${entry}: the confirmed name must not be selected`);
            if (expectedBreed) assert.equal(state.value, expectedBreed);
            (result.breedEntryFocus ||= {})[entry] = state;
          };
          const initialBreed = await breedSelect.inputValue();
          const viewportAtSearch = () => breedSearch.evaluate(input => ({
            size: parseFloat(getComputedStyle(input).fontSize),
            scale: window.visualViewport.scale,
            left: window.visualViewport.offsetLeft,
            width: window.visualViewport.width,
            documentWidth: document.documentElement.scrollWidth,
          }));
          const initialViewport = await viewportAtSearch();
          assert.ok(initialViewport.size >= 18, 'give mobile search a margin over the iOS focus threshold');
          const initialBreedLabel = await breedSelect.evaluate(select => select.selectedOptions[0].textContent.trim());
          const breedPhoto = breedPicker.locator('.booking-selection__photo img');
          await breedPhoto.evaluate(image => image.decode());
          assert.equal(await breedPhoto.getAttribute('alt'), initialBreedLabel);
          const initialPhoto = await breedPhoto.getAttribute('src');
          await breedSelect.evaluate(select => {
            window.__bookingBreedChanges = 0;
            select.addEventListener('change', () => window.__bookingBreedChanges++);
          });
          assert.equal(await breedSearch.inputValue(), initialBreedLabel);
          await assertBreedAtRest('open', initialBreedLabel);
          assert.equal(await breedPicker.getByText('Порода или категория', { exact: true }).count(), 0);

          await nativePointer(browseBreeds);
          await breedResults.waitFor();
          assert.ok(await breedResults.getByRole('option').count() > 100, 'the inline arrow opens the full list');
          const nextBreed = breedResults.getByRole('option').nth(1);
          await nextBreed.dispatchEvent('pointerover', { pointerType: 'mouse' });
          assert.equal(await breedPhoto.getAttribute('alt'), (await nextBreed.innerText()).trim());
          assert.notEqual(await breedPhoto.getAttribute('src'), initialPhoto);
          assert.equal(await breedSelect.inputValue(), initialBreed, 'preview does not change the order');
          await nativePointer(browseBreeds);
          assert.equal(await breedPhoto.getAttribute('src'), initialPhoto);
          await nativePointer(breedSearch);
          assert.equal(await breedSearch.evaluate(input => input.selectionStart === input.selectionEnd), true,
            'a tap places the caret without selecting the entire confirmed name');
          const cancelledComposition = await breedSearch.evaluate(input => {
            input.dispatchEvent(new window.CompositionEvent('compositionstart'));
            const duringComposition = input.value;
            input.dispatchEvent(new window.CompositionEvent('compositionend'));
            return [duringComposition, input.value];
          });
          assert.deepEqual(cancelledComposition, ['', initialBreedLabel], 'a cancelled composition preserves the breed');
          await page.keyboard.insertText('Лаб');
          assert.equal(await breedSearch.inputValue(), 'Лаб', 'typing replaces the displayed selection');
          await labrador.waitFor();
          // Bounding rectangles include the step and modal entrance transforms.
          // Measure their final boxes after those finite animations have settled.
          await breedPicker.evaluate(async picker => {
            await document.fonts.ready;
            const surfaces = [picker.closest('.booking-step'), picker.closest('.modal-content')];
            await Promise.all(surfaces.flatMap(el => el.getAnimations())
              .filter(animation => Number.isFinite(animation.effect.getComputedTiming().endTime))
              .map(animation => animation.finished));
          });
          result.breedSearch = await breedPicker.evaluate(picker => {
            const rect = selector => picker.querySelector(selector).getBoundingClientRect();
            const search = rect('[data-booking-search]');
            const toggle = rect('.site-select__trigger');
            return {
              inputCount: picker.querySelectorAll('input').length,
              menuOffset: rect('.site-select__menu').top - search.bottom,
              menuBottom: rect('.site-select__menu').bottom,
              search: search.toJSON(), toggle: toggle.toJSON(),
              inlineToggle: Math.abs(toggle.right - search.right) < 1 &&
                Math.abs(toggle.top - search.top) < 1 && Math.abs(toggle.bottom - search.bottom) < 1 &&
                toggle.width >= 43,
              coatTop: picker.nextElementSibling.getBoundingClientRect().top,
            };
          });
          assert.equal(result.breedSearch.inputCount, 1, 'one search field serves the breed picker');
          assert.ok(result.breedSearch.menuOffset >= 0 && result.breedSearch.menuOffset <= 10);
          assert.ok(result.breedSearch.inlineToggle, JSON.stringify(result.breedSearch));
          assert.deepEqual(await viewportAtSearch(), initialViewport, 'typing does not enlarge or pan the viewport');
          assert.ok(result.breedSearch.menuBottom < result.breedSearch.coatTop);
          assert.equal(await breedSelect.inputValue(), initialBreed, 'typing preserves the selected breed');

          await breedSearch.fill('несуществующая порода 123456');
          const noBreeds = breedPicker.getByRole('status').filter({ hasText: 'Породы не найдены' });
          await noBreeds.waitFor({ state: 'visible' });
          assert.equal(await breedPhoto.count(), 0, 'an empty result cannot show the previous breed');
          await breedSearch.press('Escape');
          assert.equal(await breedPhoto.getAttribute('src'), initialPhoto);
          assert.equal(await breedSearch.getAttribute('aria-expanded'), 'false');
          assert.equal(await breedSearch.inputValue(), initialBreedLabel, 'Escape restores the confirmed breed');
          assert.equal(await breedSearch.evaluate(input => input.selectionStart === input.selectionEnd), true,
            'restoring the confirmed name leaves the caret collapsed');
          assert.equal(await page.locator('#booking-modal').getAttribute('aria-hidden'), 'false');

          await breedSearch.fill('лабрадор ретривер');
          const labradorValue = await labrador.getAttribute('data-value');
          await breedPhoto.evaluate(image => image.decode());
          assert.equal(await breedPhoto.getAttribute('alt'), 'Лабрадор-ретривер');
          const labradorPhoto = await breedPhoto.getAttribute('src');
          assert.notEqual(labradorPhoto, initialPhoto);
          const [photoRect, listRect] = await Promise.all([breedPhoto.boundingBox(), breedResults.boundingBox()]);
          assert.ok(photoRect.width > 0 && photoRect.x >= listRect.x + listRect.width, 'photo sits to the right of the list');
          await breedSearch.press('ArrowDown');
          assert.equal(await breedSearch.getAttribute('aria-activedescendant'), await labrador.getAttribute('id'));
          await breedSearch.press('Enter');
          assert.equal(await breedSelect.inputValue(), labradorValue);
          assert.equal(await breedSearch.getAttribute('aria-expanded'), 'false');
          assert.equal(await breedSearch.inputValue(), 'Лабрадор-ретривер');
          assert.equal(await breedPhoto.getAttribute('src'), labradorPhoto, 'confirmation keeps the previewed photo');
          assert.deepEqual(await viewportAtSearch(), initialViewport, 'selection leaves the viewport unchanged');
          await nativePointer(browseBreeds);
          await breedResults.waitFor();
          assert.ok(await breedResults.getByRole('option').count() > 100, 'the full list reopens after choosing a breed');
          await nativePointer(browseBreeds);
          await breedSearch.fill('пудель');
          await breedSearch.press('Tab');
          assert.equal(await breedSearch.getAttribute('aria-expanded'), 'false');
          assert.equal(await breedSearch.inputValue(), 'Лабрадор-ретривер', 'leaving the field discards the draft');
          assert.equal(await page.evaluate(() => window.__bookingBreedChanges), 1, 'only a confirmed breed updates the form');
          await checkpoint('inline-breed-search-and-keyboard-selection');

          const breedRow = breedPicker.locator('.booking-selection__breed-row');
          await breedRow.evaluate(row => {
            if (row.contains(document.activeElement)) document.activeElement.blur();
            row.scrollIntoView({ block: 'center', behavior: 'instant' });
          });
          assert.equal(await breedRow.evaluate(row => row.matches(':focus-within')), false);
          const rim = breedRow.locator('.booking-selection__breed-rim');
          const assertContourMotion = async () => {
            const contour = await rim.evaluate(element => {
              const style = getComputedStyle(element, '::before');
              return {
                image: style.backgroundImage,
                width: getComputedStyle(element).paddingTop,
                animation: style.animationName,
                duration: style.animationDuration,
                transform: style.transform,
              };
            });
            assert.match(contour.image, /conic-gradient/);
            assert.equal(contour.width, '0.5px');
            assert.equal(contour.animation, 'booking-breed-rim-turn');
            assert.equal(contour.duration, '6.4s');
            await page.waitForFunction(initial => {
              const element = document.querySelector('#booking-modal .booking-selection__breed-rim');
              const current = getComputedStyle(element, '::before').transform;
              return current !== 'none' && current !== initial;
            }, contour.transform);
          };
          await assertContourMotion();
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await assertContourMotion();
          await page.emulateMedia({ reducedMotion: 'no-preference' });
          await checkpoint('breed-contour-visible-with-and-without-motion');

          const coat = page.locator('[data-booking-coat-filter]');
          const value = await coat.evaluate(select => [...select.options].find(option => option.value)?.value);
          assert.ok(value, 'coat filter has a real non-placeholder option');
          await coat.evaluate(select => {
            window.__bookingSelectChangeCount = 0;
            select.addEventListener('change', () => window.__bookingSelectChangeCount++);
          });
          const wrapper = coat.locator('..');
          await nativePointer(wrapper.locator(':scope > .site-select__trigger'));
          await nativePointer(wrapper.locator(`.site-select__option[data-value="${value}"]`));
          assert.equal(await coat.inputValue(), value, 'custom option updates native selection');
          assert.equal(
            await page.evaluate(() => window.__bookingSelectChangeCount),
            1,
            'one choice emits exactly one native change'
          );
          await checkpoint('native-option-change-once');
          result.fixedFrameProbe = await page.locator('#booking-modal').evaluate(modal => {
            const frame = modal.querySelector('.modal-content');
            const close = modal.querySelector('.modal-close');
            const measure = () => ({
              frameScrollTop: frame.scrollTop,
              frameScrollHeight: frame.scrollHeight,
              frameClientHeight: frame.clientHeight,
              frameTop: frame.getBoundingClientRect().top,
              frameOverflowY: getComputedStyle(frame).overflowY,
              close: close.getBoundingClientRect().toJSON(),
            });
            const before = measure();
            frame.scrollTop += 103;
            return {
              kind: 'controlled-programmatic-focus-scroll',
              gestureProof: false,
              requestedDelta: 103,
              before,
              after: measure(),
            };
          });
          await checkpoint('controlled-frame-scroll-measured');
          assert.equal(
            result.fixedFrameProbe.after.frameScrollTop,
            0,
            'the modal frame must reject programmatic scrolling'
          );
          assert.ok(
            Math.abs(result.fixedFrameProbe.after.close.y - result.fixedFrameProbe.before.close.y) <= 0.5,
            'programmatic frame scrolling must not move the close control'
          );
          result.innerStepScrollProbe = await page.locator('#booking-modal').evaluate(modal => {
            const frame = modal.querySelector('.modal-content');
            const step = modal.querySelector('#step-1.booking-step.active');
            const close = modal.querySelector('.modal-close');
            const before = { scrollTop: step.scrollTop, close: close.getBoundingClientRect().toJSON() };
            const range = step.scrollHeight - step.clientHeight;
            step.scrollTop += 120;
            const box = close.getBoundingClientRect();
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return {
              kind: 'controlled-programmatic-inner-scroll',
              gestureProof: false,
              range,
              requestedDelta: 120,
              before,
              after: {
                scrollTop: step.scrollTop,
                frameScrollTop: frame.scrollTop,
                close: box.toJSON(),
                closeOwnsCenter: hit === close || close.contains(hit),
              },
            };
          });
          await checkpoint('controlled-inner-step-scroll-measured');
          assert.ok(result.innerStepScrollProbe.range > 0, 'the active step must have real scrollable content');
          assert.ok(
            result.innerStepScrollProbe.after.scrollTop > result.innerStepScrollProbe.before.scrollTop,
            'the active step must accept forward scrolling'
          );
          assert.equal(
            result.innerStepScrollProbe.after.frameScrollTop,
            0,
            'inner scrolling must leave the modal frame fixed'
          );
          assert.ok(
            Math.abs(result.innerStepScrollProbe.after.close.y - result.innerStepScrollProbe.before.close.y) <= 0.5,
            'inner scrolling must not move the close control'
          );
          assert.equal(
            result.innerStepScrollProbe.after.closeOwnsCenter,
            true,
            'the close control must own its center after inner scrolling'
          );
          const breedBeforeMinimize = await breedSearch.inputValue();
          await breedSearch.focus();
          await nativePointer(page.locator('#booking-modal [data-booking-minimize]'));
          await waitForBookingClosed();
          const resumeDock = page.locator('[data-booking-draft-resume]');
          await resumeDock.waitFor({ state: 'visible' });
          await checkpoint('native-minimize-unlocks-page');
          await nativePointer(page.locator('#open-booking-btn'));
          await page.waitForFunction(
            () => document.querySelector('#booking-modal')?.classList.contains('is-alive'),
            null,
            { timeout: 4000, polling: 50 }
          );
          result.secondMount = await mountedSelects();
          assertMounted(result.secondMount);
          await assertBreedAtRest('resume', breedBeforeMinimize);
          await checkpoint('reopen-without-duplicate-wrappers');

          await nativePointer(page.locator('#step-1.active [data-booking-close]'));
          await waitForBookingClosed();
          await resumeDock.waitFor({ state: 'hidden' });
          await page.evaluate(() => sessionStorage.clear());
          await page.goto('about:blank');
          await page.goto(server.baseUrl + '/ru/onlayn-bronirovanie.html#open-booking-btn', {
            waitUntil: 'domcontentloaded',
            timeout: 12000,
          });
          const waitForBookingEntry = step => page.waitForFunction(
            step => {
              const dialog = document.querySelector('#booking-modal.active.is-alive[aria-hidden="false"]');
              return !window.NikaSiteLoader?.active &&
                dialog?.querySelector(`#step-${step}.active`)?.getBoundingClientRect().height > 0 &&
                dialog.contains(document.activeElement);
            },
            step,
            { timeout: bookingEntranceTimeout, polling: 50 }
          );
          await waitForBookingEntry(1);
          result.directEntry = await mountedSelects();
          assertMounted(result.directEntry);
          await assertBreedAtRest('direct-link', initialBreedLabel);
          await checkpoint('direct-link-opens-first-step');

          const modal = page.locator('#booking-modal');
          // A restored panel becomes active before its slide transition ends.
          const waitForStep = (step, timeout) => page.locator(
            `#booking-modal:not(.is-step-forward, .is-step-back, .is-transitioning) #step-${step}.active`
          ).waitFor({ state: 'visible', timeout });
          await nativePointer(modal.locator('[data-booking-service-buttons] button').first());
          await modal.locator('[data-booking-client-type]').selectOption('returning', { force: true });
          await modal.locator('[data-booking-coat-condition]').selectOption('good', { force: true });
          await modal.locator('[data-booking-behavior]').selectOption('calm', { force: true });
          await nativePointer(modal.locator('#next-step-1'));
          await waitForStep(2);

          const nextWorkingDate = await page.evaluate(() => {
            const catalog = window.PriceBookingCatalog.build(document.documentElement.lang);
            const date = new Date();
            for (let days = 0; days < 7; days += 1) {
              date.setDate(date.getDate() + 1);
              const isoDate = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
                .map(part => String(part).padStart(2, '0')).join('-');
              if (catalog.getBookingWorkingHours(isoDate)) return isoDate;
            }
            throw new Error('Booking schedule has no working day in the next week');
          });
          const dateChoice = modal.locator(`.calendar-day[data-date="${nextWorkingDate}"]`);
          const dateInput = modal.locator('#selected-date');
          const waitForAvailability = () => page.waitForResponse(
            response => new URL(response.url()).pathname === '/booking-availability',
            { timeout: 5000 }
          );
          if (await dateChoice.count()) await nativePointer(dateChoice, waitForAvailability);
          else {
            await Promise.all([
              waitForAvailability(),
              dateInput.evaluate((input, value) => {
                input.value = value;
                input.dispatchEvent(new Event('change', { bubbles: true }));
               }, nextWorkingDate),
            ]);
          }
          await page.waitForFunction(
            () => document.querySelector('[data-booking-availability-status]')?.dataset.state === 'configured',
            null,
            { timeout: 5000, polling: 50 }
          );
          await nativePointer(modal.locator('.time-slot').first());
          const timeInput = modal.locator('#selected-time');
          const chosenTime = await timeInput.inputValue();
          assert.ok(chosenTime, 'the fixture offers a real appointment time');
          await nativePointer(modal.locator('#next-step-2'));
          await waitForStep(3);

          const form = modal.locator('#booking-form');
          const contact = {
            name: 'Тест черновика',
            email: 'booking-draft@example.test',
            phone: '+490000000000',
            message: 'Комментарий к пробной записи',
          };
          for (const [field, value] of Object.entries(contact)) {
            await form.locator(`[name="${field}"]`).fill(value);
          }
          const photo = {
            name: 'draft-pet.png',
            mimeType: 'image/png',
            buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64'),
          };
          await form.locator('[name="pet_photo"]').setInputFiles(photo);
          const nameInput = await form.locator('[name="name"]').elementHandle();
          const minimizeBooking = modal.locator('[data-booking-minimize]');
          await minimizeBooking.waitFor({ state: 'visible' });
          await minimizeBooking.press('Enter');
          await waitForBookingClosed();
          await nativePointer(resumeDock);
          await waitForStep(3);
          await waitForBookingEntry(3);
          await resumeDock.waitFor({ state: 'hidden' });
          assert.equal(
            await nameInput.evaluate(input => input === document.querySelector('#booking-form [name="name"]')),
            true,
            'minimize and resume keep the same form mounted in the current document'
          );
          await nameInput.dispose();
          assert.equal(await form.locator('[name="email"]').inputValue(), contact.email);
          await checkpoint('same-page-draft-resumes-current-step');

          contact.message = 'Последние изменения перед переходом';
          await form.locator('[name="message"]').fill(contact.message);
          await minimizeBooking.press('Enter');
          await waitForBookingClosed();
          await Promise.all([
            page.waitForURL('**/ru/kontakty.html', { waitUntil: 'domcontentloaded', timeout: 12000 }),
            page.locator('.footer-nav a[href$="kontakty.html"]').press('Enter'),
          ]);
          await resumeDock.waitFor({ state: 'visible' });
          assert.equal(await resumeDock.getAttribute('href'), '/ru/onlayn-bronirovanie.html#booking-draft');
          await nativePointer(resumeDock);
          await waitForStep(3, bookingEntranceTimeout);
          // A restored step can already be visible during the entrance animation.
          // Wait for the new document to hand focus to the dialog before checking files.
          await waitForBookingEntry(3);
          await resumeDock.waitFor({ state: 'hidden' });
          assert.equal(new URL(page.url()).pathname, '/ru/onlayn-bronirovanie.html');
          for (const [field, value] of Object.entries(contact)) {
            assert.equal(await form.locator(`[name="${field}"]`).inputValue(), value, `restored contact field: ${field}`);
          }
          assert.equal(await dateInput.inputValue(), nextWorkingDate);
          assert.equal(await timeInput.inputValue(), chosenTime);
          await page.waitForFunction(
            name => document.querySelector('#booking-form [name="pet_photo"]')?.files?.[0]?.name === name,
            photo.name,
            { timeout: 5000, polling: 50 }
          );
          const restoredPhoto = await form.locator('[name="pet_photo"]').evaluate(async input => {
            const file = input.files[0];
            return { mimeType: file.type, bytes: Array.from(new Uint8Array(await file.arrayBuffer())) };
          });
          assert.equal(restoredPhoto.mimeType, photo.mimeType);
          assert.deepEqual(restoredPhoto.bytes, [...photo.buffer], 'the restored attachment keeps its original bytes');
          await checkpoint('cross-page-draft-restores-appointment-contacts-and-photo');

          await nativePointer(modal.locator('#prev-step-3'));
          await waitForStep(2);
          await nativePointer(modal.locator('#prev-step-2'));
          await waitForStep(1);
          await assertBreedAtRest('return-to-step');
          await nativePointer(modal.locator('#step-1 [data-booking-close]'));
          await waitForBookingClosed();
          await resumeDock.waitFor({ state: 'hidden' });
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 12000 });
          await page.waitForFunction(() => Boolean(window.HundesalonBookingDraft));
          assert.equal(await page.evaluate(() => window.HundesalonBookingDraft.read()), null);
          await resumeDock.waitFor({ state: 'hidden' });
          await checkpoint('explicit-cancel-discards-draft-after-reload');

          assert.deepEqual(result.errors, [], 'no uncaught JS errors');
          assert.deepEqual(result.blockedMutations, [], 'test does not attempt submissions');

          result.status = 'pass';
        } catch (error) {
          result.status = 'fail';
          result.error = error.stack;
          if (page) await page.screenshot({ path: path.join(out, 'failure.png'), timeout: 1500 }).catch(() => {});
          throw error;
        } finally {
          if (context) {
            await context.close();
            result.cleanup.context = 'closed';
          }
          if (browser) {
            await browser.close();
            result.cleanup.browser = 'closed';
          }
          if (server) {
            await server.close();
            result.cleanup.server = 'closed';
          }
          await save();
        }
      }
    );

  if (process.env.BOOKING_SELECT_PHASES !== 'flow')
    test(`${name}: native booking fallback paints readable dark and light fields`, { timeout: 15000 }, async () => {
      const out = path.join(outputRoot, name, 'fallback');
      await mkdir(out, { recursive: true });
      const result = { status: 'running', fallback: [], cleanup: {} };
      const browser = await engines[name].launch({ headless: true, timeout: 5000 });
      const context = await browser.newContext({
        viewport: { width: 375, height: 900 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        serviceWorkers: 'block',
      });
      try {
        const page = await context.newPage();
        const site = await resolveBrowserTestSite();
        result.testSite = site.scope;
        result.physicalDevice = false;
        const css = await readFile(path.join(site.root, 'assets/css/page-modules.css'), 'utf8');
        await page.setContent(
          `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="booking-modal" class="active"><div class="modal-content"><label class="booking-selection__field"><span>Native fallback</span><select data-site-select-skip><option>Порода</option></select></label></div></div></body></html>`
        );
        assert.equal(
          await page.evaluate(() => window.innerWidth),
          375,
          'fallback fixture uses the actual mobile viewport'
        );
        await page.waitForFunction(
          () =>
            ['#booking-modal', '#booking-modal .modal-content'].every(
              selector => getComputedStyle(document.querySelector(selector)).opacity === '1'
            ),
          null,
          { timeout: 3000, polling: 50 }
        );
        for (const theme of ['dark', 'light']) {
          await page.evaluate(theme => document.body.classList.toggle('light', theme === 'light'), theme);
          const appearance = await page.locator('select').evaluate(select => {
            const style = getComputedStyle(select);
            return { color: style.color, backgroundColor: style.backgroundColor, colorScheme: style.colorScheme };
          });
          assert.equal(appearance.colorScheme, theme, 'native fallback uses the intended browser color scheme');
          const frame = await page.screenshot({ path: path.join(out, `native-fallback-${theme}.png`), timeout: 3000 });
          const pixel = await page.evaluate(async base64 => {
            const image = new Image();
            image.src = 'data:image/png;base64,' + base64;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const drawing = canvas.getContext('2d');
            drawing.drawImage(image, 0, 0);
            const rect = document.querySelector('select').getBoundingClientRect();
            return [
              ...drawing.getImageData(
                Math.round((rect.left + rect.width * 0.72) * window.devicePixelRatio),
                Math.round((rect.top + rect.height / 2) * window.devicePixelRatio),
                1,
                1
              ).data,
            ];
          }, frame.toString('base64'));
          result.fallback.push({ theme, ...appearance, pixel });
          assert.ok(
            theme === 'dark' ? Math.max(...pixel.slice(0, 3)) < 80 : Math.min(...pixel.slice(0, 3)) > 160,
            'rendered native fallback background follows theme'
          );
        }
        result.status = 'pass';
      } catch (error) {
        result.status = 'fail';
        result.error = error.stack;
        throw error;
      } finally {
        await context.close();
        result.cleanup.context = 'closed';
        await browser.close();
        result.cleanup.browser = 'closed';
        await writeFile(path.join(out, 'results.json'), JSON.stringify(result, null, 2));
      }
    });
}

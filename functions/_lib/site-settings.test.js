import { bookingIsOpen } from './booking-status.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { withResourceQuotaDatabase } from '../../tools/lib/resource-quota-test-db.mjs';
import { onRequest as session } from '../api/admin/session.js';
import { onRequest as settings } from '../api/admin/settings.js';
import { managedSiteResponse } from './public-site-settings.js';
import { onRequest as middleware } from '../_middleware.js';
import { hashPaymentStatusToken } from './payment-config.js';
import { createPaymentOrder } from './payment-orders.js';
import { bookingOpenFor, readSiteSettings, saveSettingsChange, sectionForPath, settingsSnapshot } from './site-settings.js';

const origin = 'https://hundesalon-nika.com';
const ownerOrigin = 'http://127.0.0.1:8796';
const key = 'local-test-key-'.repeat(4);
const migration = readFileSync(new URL('../../migrations/0013_site_settings.sql', import.meta.url), 'utf8');

function fixture() {
  const db = withResourceQuotaDatabase({}, { migrated: false });
  db.sqlite.exec(migration);
  db.batch = async statements => Promise.all(statements.map(s => s.run()));
  return { CHAT_DB: db, SITE_ADMIN_KEY: key };
}

function req(path, method = 'GET', body, options = {}, requestOrigin = origin) {
  return new Request(requestOrigin + path, {
    method,
    headers: { Origin: requestOrigin, 'Content-Type': 'application/json', ...options },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const ownerRequest = (path, method, body, headers) => req(path, method, body, headers, ownerOrigin);

function edgeCaches(t) {
  const counts = new Map();
  const original = globalThis.caches;
  globalThis.caches = {
    default: {
      async match(k) {
        return counts.has(k.url) ? new Response(counts.get(k.url)) : undefined;
      },
      async put(k, v) {
        counts.set(k.url, await v.text());
      },
    },
  };
  t.after(() => {
    globalThis.caches = original;
  });
}

test('WebKit can fetch loopback HTTP assets while HTTPS sites retain their upgrade policy', async () => {
  for (const [base, upgrade] of [
    ['http://127.0.0.1:8788', false],
    ['http://localhost:8788', false],
    ['https://hundesalon-nika.com', true],
    ['http://example.invalid', true],
  ]) {
    const response = await middleware({
      request: new Request(base + '/assets/js/site-shell.js'),
      next: () => new Response(''),
    });
    const policy = response.headers.get('Content-Security-Policy');
    assert.equal(policy.includes('upgrade-insecure-requests'), upgrade, base);
    assert.ok(policy.includes("object-src 'none'"));
  }
});

test('only an owner session can see drafts or update settings; logout revokes the token', async t => {
  edgeCaches(t);
  const env = fixture();
  const get = cookie =>
    settings({ env, request: ownerRequest('/api/admin/settings', 'GET', undefined, { Cookie: cookie }) });
  assert.equal((await get('')).status, 401);
  assert.equal(
    (
      await session({
        env,
        request: ownerRequest('/api/admin/session', 'POST', { key }, { Origin: 'https://elsewhere.invalid' }),
      })
    ).status,
    403
  );
  assert.equal(
    (await session({ env, request: ownerRequest('/api/admin/session', 'POST', { key: 'wrong' }) })).status,
    401
  );
  const login = await session({ env, request: ownerRequest('/api/admin/session', 'POST', { key }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('Set-Cookie').split(';')[0];
  assert.match(
    login.headers.get('Set-Cookie'),
    /^nika-admin-local=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+$/
  );
  const active = await get(cookie);
  assert.equal(active.status, 200);
  assert.equal(active.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(active.headers.get('Vary'), '*');
  const defaults = await active.json();
  assert.equal(defaults.revision, 0);
  assert.equal(defaults.offers.length, 3);
  assert.ok(defaults.offers.every(offer => !offer.enabled));
  assert.equal(defaults.settings.find(x => x.key === 'promotions').enabled, false);
  assert.equal(defaults.settings.find(x => x.key === 'shop').slug, 'shop');
  assert.equal(defaults.settings.find(x => x.key === 'shop').enabled, false);
  const patch = (body, more = {}) =>
    settings({ env, request: ownerRequest('/api/admin/settings', 'PATCH', body, { Cookie: cookie, ...more }) });
  assert.equal(
    (await patch({ revision: 0, key: 'promotions', enabled: true }, { Origin: 'https://elsewhere.invalid' })).status,
    403
  );
  assert.equal((await patch({ revision: 0, key: 'admin', enabled: false })).status, 400);
  const [first, other] = await Promise.all([
    patch({ revision: 0, key: 'promotions', enabled: true }),
    patch({ revision: 0, key: 'blog', enabled: false }),
  ]);
  assert.deepEqual([first.status, other.status].sort(), [200, 409]);
  const offer = defaults.offers[0];
  assert.equal((await patch({ revision: 1, offer: { ...offer, locales: {} } })).status, 400);
  offer.locales.ru.title = 'Открытый & честный <текст>';
  const updated = await patch({ revision: 1, offer: { ...offer, enabled: true } });
  assert.equal(updated.status, 200);
  const stored = await (await get(cookie)).json();
  assert.equal(stored.offers[0].locales.ru.title, offer.locales.ru.title);
  assert.equal(stored.offers[0].enabled, true);
  assert.equal(stored.revision, 2);
  assert.equal(
    (
      await settings({
        env: { ...env, SITE_ADMIN_KEY: key + 'changed' },
        request: ownerRequest('/api/admin/settings', 'GET', undefined, { Cookie: cookie }),
      })
    ).status,
    401
  );
  assert.equal(
    (await session({ env, request: ownerRequest('/api/admin/session', 'DELETE', undefined, { Cookie: cookie }) }))
      .status,
    200
  );
  assert.equal((await get(cookie)).status, 401);
});

test('session fails closed without the owner key and limits repeated guesses', async t => {
  edgeCaches(t);
  const env = fixture(),
    request = () => ownerRequest('/api/admin/session', 'POST', { key: 'wrong' });
  assert.equal((await session({ env: { ...env, SITE_ADMIN_KEY: '' }, request: request() })).status, 503);
  for (let n = 0; n < 10; n++) assert.equal((await session({ env, request: request() })).status, 401);
  assert.equal((await session({ env, request: request() })).status, 429);
});

test('managed public routes respect an initial rollout, changed settings, and a database outage', async () => {
  const env = fixture();
  const sandbox = (
    env,
    path,
    method = 'GET',
    body,
    html = '<urlset><url><loc>' + origin + '/ru/blog/blog</loc></url></urlset>'
  ) => {
    const request = req(path, method, body);
    return managedSiteResponse(
      { env, request, next: async () => new Response(html, { headers: { 'Content-Type': 'application/xml' } }) },
      new URL(request.url)
    );
  };
  for (const path of ['/ru/promotions', '/de/promotions.html', '/en/promotions/', '/uk/%70romotions']) {
    assert.equal((await sandbox(env, path)).status, 404);
    assert.equal((await sandbox({}, path)).status, 404);
  }
  assert.equal((await sandbox(env, '/functions/_lib/promotion-defaults.json')).status, 404);
  const missing = withResourceQuotaDatabase({}, { migrated: false });
  assert.equal(
    settingsSnapshot(await readSiteSettings({ CHAT_DB: missing })).settings.find(row => row.key === 'promotions')
      .enabled,
    false
  );
  assert.equal((await sandbox({ CHAT_DB: missing, SITE_ADMIN_KEY: key }, '/ru/promotions')).status, 503);
  assert.equal(
    (
      await sandbox(
        {
          CHAT_DB: {
            prepare() {
              throw new Error('db not reachable');
            },
          },
        },
        '/ru/blog/blog'
      )
    ).status,
    503
  );
  let current = await readSiteSettings(env);
  assert.equal((await sandbox({}, '/ru/shop')).status, 404);
  assert.equal((await sandbox(env, '/de/shop')).status, 404);
  current = (await saveSettingsChange(env, current, { revision: current.revision, key: 'shop', enabled: true })).state;
  assert.equal((await sandbox(env, '/de/shop')).status, 200);
  for (const [key, enabled] of [
    ['promotions', true],
    ['booking', false],
    ['reviews', false],
    ['shop', false],
    ['aiChat', false],
    ['newsletter', false],
    ['blog', false],
  ]) {
    current = (await saveSettingsChange(env, current, { revision: current.revision, key, enabled })).state;
  }
  const xml = await (await sandbox(env, '/sitemap.xml')).text();
  assert.doesNotMatch(xml, /blog\/blog/);
  assert.equal((xml.match(/<loc>[^<]+\/promotions<\/loc>/g) || []).length, 4);
  const shopMap = '<urlset><url><loc>' + origin + '/ru/shop</loc></url><url><loc>' + origin + '/en/shop.html</loc></url></urlset>';
  assert.doesNotMatch(await (await sandbox(env, '/sitemap.xml', 'GET', undefined, shopMap)).text(), /\/shop/);
  for (const lang of ['de', 'en', 'ru', 'uk']) {
    for (const suffix of ['', '.html', '/']) {
      const path = '/' + lang + '/shop' + suffix;
      for (const method of ['GET', 'HEAD']) {
        const response = await sandbox(env, path, method);
        assert.equal(response.status, 404, path);
        assert.match(response.headers.get('Cache-Control'), /no-store/);
      }
    }
  }
  const rootReviews =
    '<urlset><url><loc>' + origin + '/reviews</loc></url><url><loc>' + origin + '/reviews.html</loc></url></urlset>';
  assert.doesNotMatch(await (await sandbox(env, '/sitemap.xml', 'GET', undefined, rootReviews)).text(), /\/reviews/);
  for (const path of [
    '/ru/blog/blog',
    '/de/blog/anything.html',
    '/reviews',
    '/reviews.html',
    '/api/ai-chat-upload-chunk',
    '/subscribe',
    '/booking-availability',
    '/upload',
    '/payment',
  ]) {
    assert.equal((await sandbox(env, path)).status, 404, path);
  }
  assert.equal((await sandbox(env, '/sendmail', 'POST', { form_type: 'client_registration' })).status, 404);
  assert.equal((await sandbox(env, '/sendmail', 'POST', { form_type: 'feedback' })).status, 404);
  assert.equal(await sandbox(env, '/sendmail', 'POST', { form_type: 'contact' }), null);
  assert.equal((await sandbox(env, '/message-draft', 'POST', { draft: { formType: 'feedback' } })).status, 404);
  assert.equal(await sandbox(env, '/message-draft', 'POST', { draft: { formType: 'contact' } }), null);
  assert.equal(await sandbox(env, '/message-draft', 'POST', { messages: [] }), null);
  assert.equal(await sandbox(env, '/payment-webhook', 'POST', {}), null);
  assert.equal(await sandbox(env, '/payment-status'), null);
  assert.equal(await sandbox(env, '/api/booking-confirm'), null);
  assert.equal(sectionForPath('/de/agb'), null);
  assert.equal(sectionForPath('/reviews/'), 'reviews');
  assert.equal(sectionForPath('/reviews.html'), 'reviews');
  assert.equal(sectionForPath('/reviews/anything'), null);
  assert.equal(sectionForPath('/en/blog/strizhka-koshek.html'), 'blog');
});

test('closing booking keeps the contact map available in every locale', async t => {
  const env = fixture();
  const state = await readSiteSettings(env);
  const bookingClosed = await saveSettingsChange(env, state, { revision: state.revision, key: 'booking', enabled: false });
  assert.equal(bookingClosed.status, 200);
  const removals = new Set();
  let openingNote = '';
  const previous = globalThis.HTMLRewriter;
  globalThis.HTMLRewriter = class {
    on(selector, handler) {
      if (selector === '.contacts-info h1') {
        handler.element({ after: content => { openingNote = content; } });
      }
      for (const target of selector.split(',').map(part => part.trim())) {
        if (['.contacts-map', '[data-visiting-hours]', '#contact-form'].includes(target)) {
          handler.element({ remove: () => removals.add(target) });
        }
      }
      return this;
    }
    transform(response) {
      return response;
    }
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.HTMLRewriter;
    else globalThis.HTMLRewriter = previous;
  });
  const view = path => {
    const request = req(path);
    const next = () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } });
    return managedSiteResponse({ env, request, next }, new URL(request.url));
  };
  for (const locale of ['de', 'en', 'ru', 'uk']) {
    removals.clear();
    openingNote = '';
    assert.equal((await view(`/${locale}/kontakty`)).status, 200);
    assert.deepEqual([...removals], ['[data-visiting-hours]'], locale);
    assert.match(openingNote, /^<p class="contacts-opening-note">[^<]+<\/p>$/u, locale);
  }
  assert.equal(await view('/api/maps-config'), null);
  const contactsHidden = await saveSettingsChange(env, bookingClosed.state, { revision: bookingClosed.state.revision, key: 'contacts', enabled: false });
  assert.equal(contactsHidden.status, 200);
  assert.equal((await view('/ru/kontakty')).status, 404);
  assert.equal((await view('/api/maps-config')).status, 404);
});

test('Telegram button visibility follows the managed destinations and keeps external support', async t => {
  const env = fixture();
  const source = readFileSync(new URL('../../telegram-menu.html', import.meta.url), 'utf8');
  const routes = [...source.matchAll(/<button\b[^>]*\bdata-route="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(routes, ['booking', 'prices', 'contact', 'support']);
  let buttonHandler;
  const previous = globalThis.HTMLRewriter;
  globalThis.HTMLRewriter = class {
    on(selector, handler) {
      if (selector === 'button[data-route]') buttonHandler = handler;
      return this;
    }
    transform(response) {
      return response;
    }
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.HTMLRewriter;
    else globalThis.HTMLRewriter = previous;
  });
  let state = await readSiteSettings(env);
  const check = async (path, expected) => {
    buttonHandler = undefined;
    const request = req(path);
    const next = () => new Response(source, { headers: { 'Content-Type': 'text/html' } });
    const response = await managedSiteResponse({ env, request, next }, new URL(request.url));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    const visible = routes.filter(route => {
      let removed = false;
      buttonHandler?.element({
        getAttribute: () => route,
        remove: () => {
          removed = true;
        },
      });
      return !removed;
    });
    assert.deepEqual(visible, expected);
  };
  await check('/telegram-menu', routes);
  for (const key of ['booking', 'contacts', 'prices']) {
    state = (await saveSettingsChange(env, state, { revision: state.revision, key, enabled: false })).state;
  }
  await check('/telegram-menu.html?lang=ru', ['support']);
  state = (await saveSettingsChange(env, state, { revision: state.revision, key: 'prices', enabled: true })).state;
  await check('/telegram-menu/', ['prices', 'support']);
});

test('disabling bookings preserves only the authorized status view for existing Stripe returns', async t => {
  edgeCaches(t);
  const env = fixture();
  for (const filename of ['0011_payment_orders.sql', '0014_site_page_copy.sql']) {
    env.CHAT_DB.sqlite.exec(readFileSync(new URL('../../migrations/' + filename, import.meta.url), 'utf8'));
  }
  const state = await readSiteSettings(env);
  await saveSettingsChange(env, state, { revision: state.revision, key: 'booking', enabled: false });
  const token = 'A'.repeat(43);
  const id = crypto.randomUUID();
  const stored = await createPaymentOrder(env, {
    id,
    tokenHash: await hashPaymentStatusToken(token),
    booking: { lang: 'ru', name: 'Fixture Customer' },
    amount: 2000,
    mode: 'test',
    expiresAt: Date.now() + 3600000,
  });
  assert.equal(stored.ok, true);
  let throttled = false;
  const cache = globalThis.caches.default;
  const readCache = cache.match.bind(cache);
  t.mock.method(cache, 'match', request =>
    throttled && new URL(request.url).pathname.startsWith('/payment-return/')
      ? new Response('90')
      : readCache(request)
  );
  let orderReads = 0;
  const prepare = env.CHAT_DB.prepare.bind(env.CHAT_DB);
  t.mock.method(env.CHAT_DB, 'prepare', sql => {
    if (sql.includes('FROM payment_orders')) orderReads++;
    return prepare(sql);
  });

  const handlers = new Map();
  const previous = globalThis.HTMLRewriter;
  globalThis.HTMLRewriter = class {
    on(selector, handler) {
      handlers.set(selector, handler);
      return this;
    }
    transform(response) {
      return response;
    }
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.HTMLRewriter;
    else globalThis.HTMLRewriter = previous;
  });
  const booking = '/ru/onlayn-bronirovanie';
  const query = '?order=' + id + '&token=' + token;
  let assetReads = 0;
  const view = (path, method = 'GET') => middleware({
    env,
    request: req(path, method),
    next: () => {
      assetReads++;
      return new Response(method === 'HEAD' ? null : '<!doctype html><html></html>', {
        headers: { 'Content-Type': 'text/html', 'ETag': 'fixture', 'Cache-Control': 'public, max-age=3600' },
      });
    },
  });
  for (const path of [
    booking,
    booking + query,
    booking + query + '&payment=unknown',
    booking + query + '&payment=success&token=' + token,
    booking + query.replace(token, 'B'.repeat(43)) + '&payment=success',
    booking + query.replace(id, crypto.randomUUID()) + '&payment=success',
    booking + '.html' + query + '&payment=success',
    '/en/onlayn-bronirovanie' + query + '&payment=success',
  ]) {
    assert.equal((await view(path)).status, 404, path);
  }
  assert.equal((await view(booking + query + '&payment=success', 'POST')).status, 404);
  assert.equal((await view('/payment', 'POST')).status, 404);
  assert.equal(assetReads, 0);
  const readsBeforeThrottle = orderReads;
  throttled = true;
  assert.equal((await view(booking + query + '&payment=success')).status, 404);
  assert.equal(orderReads, readsBeforeThrottle);
  throttled = false;

  for (const [method, payment] of [['GET', 'success'], ['HEAD', 'cancelled']]) {
    const response = await view(booking + query + '&payment=' + payment, method);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    assert.equal(response.headers.get('ETag'), null);
    assert.doesNotMatch(await response.text(), /Fixture Customer/);
  }
  assert.equal(assetReads, 2);
  let mount;
  handlers.get('.booking-hero').element({ replace(html) { mount = html; } });
  assert.equal(mount, '<main data-booking-payment-return></main>');
  let removed = false;
  handlers.get('#booking-modal, [data-newsletter-section]').element({ remove() { removed = true; } });
  assert.equal(removed, true);
  const removedBy = (selector, attributes) => {
    let removed = false;
    handlers.get(selector).element({
      getAttribute: name => attributes[name] ?? null,
      hasAttribute: name => Object.hasOwn(attributes, name),
      remove() { removed = true; },
    });
    return removed;
  };
  const cleanReturn = () => {
    assert.equal(removedBy('script[src]', { src: '../assets/js/analytics.js?v=fixture' }), true);
    assert.equal(removedBy('script[src]', { src: 'https://tracker.example.test/pixel.js' }), true);
    assert.equal(removedBy('script[src]', { src: '../assets/js/page-modules.js?v=fixture' }), false);
    assert.equal(removedBy('link[href]', { href: 'https://fonts.googleapis.com/css2', rel: 'stylesheet' }), true);
    assert.equal(removedBy('link[href]', { href: origin + booking, rel: 'canonical' }), false);
  };
  cleanReturn();
  const disabledState = await readSiteSettings(env);
  await saveSettingsChange(env, disabledState, { revision: disabledState.revision, key: 'booking', enabled: true });
  handlers.clear();
  const reopenedReturn = await view(booking + query + '&payment=cancelled');
  assert.equal(reopenedReturn.status, 200);
  assert.equal(reopenedReturn.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(handlers.has('.booking-hero'), !bookingIsOpen, 'closed booking exposes only authorized payment status');
  cleanReturn();
  if (!bookingIsOpen) {
    const readsBeforeInvalidReturns = assetReads;
    for (const invalid of [
      '?order=invalid&token=invalid',
      query,
      query.replace(token, 'B'.repeat(43)) + '&payment=success',
    ]) {
      const notice = await view(booking + invalid);
      assert.equal(notice.status, 200);
      assert.equal(notice.headers.get('X-Robots-Tag'), 'noindex, nofollow');
      assert.match(await notice.text(), /class="opening-page"/);
    }
    const head = await view(booking + '?order=invalid&token=invalid', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    assert.equal(await head.text(), '');
    assert.equal(assetReads, readsBeforeInvalidReturns, 'invalid returns do not load the booking app');
  }
  handlers.clear();
  assert.equal((await view(booking)).status, 200);
  assert.equal(handlers.has('script[src]'), false, 'ordinary booking retains consented analytics');
});

test('booking pause is revisioned, independent of price visibility and enforced on every request', async () => {
  const env = fixture();
  const status = (method = 'GET') => middleware({
    env, request: req('/config/booking-status.json', method),
    next: () => assert.fail('never serve a stale static flag'),
  });
  let state = await readSiteSettings(env);
  assert.equal(state.bookingStage, bookingIsOpen ? 'open' : 'entry');
  for (const bookingStage of ['hidden', '', 'OPEN', true, null, {}, ['open']]) {
    assert.equal((await saveSettingsChange(env, state, { revision: 0, bookingStage })).status, 400);
  }
  assert.equal((await saveSettingsChange(env, state, { revision: 0, bookingStage: 'open', matte: 50 })).status, 400);
  const change = async patch => {
    const result = await saveSettingsChange(env, state, { revision: state.revision, ...patch });
    assert.equal(result.status, 200);
    state = await readSiteSettings(env);
    assert.deepEqual(result.state, state);
  };
  for (const stage of ['entry', 'pet', 'schedule', 'contacts', 'submit', 'open']) {
    await change({ bookingStage: stage });
    assert.equal(settingsSnapshot(state).bookingStage, stage);
    const response = await status();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.deepEqual(await response.json(), { open: stage === 'open', stage });
    assert.equal(await bookingOpenFor(env), stage === 'open');
    for (const lang of ['de', 'en', 'ru', 'uk']) {
      const request = req('/' + lang + '/onlayn-bronirovanie');
      const page = await managedSiteResponse(
        { env, request, next: () => new Response('booking app') }, new URL(request.url)
      );
      assert.equal(page.status, 200);
      assert.equal((await page.text()) === 'booking app', stage !== 'entry');
    }
  }
  assert.equal((await status('HEAD')).body, null);
  assert.equal((await status('POST')).status, 405);
  await change({ key: 'booking', enabled: false });
  assert.deepEqual(await (await status()).json(), { open: false, stage: 'hidden' });
  assert.equal(await bookingOpenFor(env), false);
  assert.equal((await saveSettingsChange(env, state, { revision: 0, bookingStage: 'open' })).status, 409);
  await change({ bookingStage: 'submit' });
  await change({ key: 'booking', enabled: true });
  await change({ key: 'shop', enabled: false });
  await change({ matte: 40 });
  assert.equal(settingsSnapshot(state).settings.find(row => row.key === 'prices').enabled, true);
  assert.deepEqual(await (await status()).json(), { open: false, stage: 'submit' });
  env.CHAT_DB.sqlite.exec("UPDATE site_settings SET payload = '{\"bookingStage\":\"invalid\"}' WHERE id = 1");
  assert.equal(await bookingOpenFor(env), false);
  env.CHAT_DB.sqlite.exec('DROP TABLE site_settings');
  assert.equal(await bookingOpenFor(env), false);
  assert.equal((await status()).status, 503);
});

test('material persists independently of booking and rejects invalid or stale edits', async () => {
  const env = fixture();
  let state = await readSiteSettings(env);
  assert.equal(state.matte, 0);
  for (const matte of ['20', -1, 101, 0.5, null]) {
    assert.equal((await saveSettingsChange(env, state, { matte, revision: 0 })).status, 400);
  }
  assert.equal((await saveSettingsChange(env, state, { matte: 0, key: 'booking', enabled: true, revision: 0 })).status, 400);
  for (const matte of [0, 100, 70]) {
    const old = state;
    assert.equal((await saveSettingsChange(env, old, { matte, revision: old.revision })).status, 200);
    assert.equal((await saveSettingsChange(env, old, { matte: 50, revision: old.revision })).status, 409);
    state = await readSiteSettings(env);
    assert.equal(settingsSnapshot(state).matte, matte);
    assert.deepEqual(state.sections, old.sections);
  }
});

test('closed booking publishes a localized canonical notice only while the booking section is visible', async () => {
  if (bookingIsOpen) return;
  const env = fixture();
  const state = await readSiteSettings(env);
  assert.equal(state.sections.booking, undefined);
  const xml = readFileSync(new URL('../../sitemap.xml', import.meta.url), 'utf8');
  const locales = ['de', 'en', 'ru', 'uk'];
  const bookingPath = locale => '/' + locale + '/onlayn-bronirovanie';
  const visit = (path, host = origin, method = 'GET') => middleware({
    env,
    request: req(path, method, undefined, {}, host),
    next() {
      assert.equal(path, '/sitemap.xml', 'the notice does not load the booking app');
      return new Response(xml, { headers: { 'Content-Type': 'application/xml' } });
    },
  });
  const sitemap = await (await visit('/sitemap.xml')).text();
  for (const locale of locales) {
    const path = bookingPath(locale);
    assert.ok(sitemap.includes('<loc>' + origin + path + '</loc>'));
    for (const suffix of ['', '.html', '/']) {
      const response = await visit(path + suffix);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
      assert.doesNotMatch(response.headers.get('X-Robots-Tag') || '', /noindex/i);
      const html = await response.text();
      assert.ok(html.includes('<html lang="' + locale + '">'));
      assert.ok(html.includes('href="/' + locale + '/"'));
      assert.ok(html.includes('<link rel="canonical" href="' + origin + path + '">'));
      for (const alternate of [...locales, 'x-default']) {
        const target = alternate === 'x-default' ? 'de' : alternate;
        assert.ok(html.includes('hreflang="' + alternate + '" href="' + origin + bookingPath(target) + '"'));
      }
      assert.match(html, /<dialog open/);
      const source = readFileSync(new URL(`../../${locale}/index.html`, import.meta.url), 'utf8');
      const contacts = source.match(/<div class="footer-socials">([\s\S]*?)<\/div>/)[1];
      for (const [, href] of contacts.matchAll(/href="([^"]+)"/g)) {
        assert.ok(html.includes('href="' + (href === 'social.html' ? '/' + locale + '/' : '') + href + '"'));
      }
      assert.doesNotMatch(html, /<form|booking-form|stripe|analytics|turnstile/i);
    }
    const head = await visit(path, origin, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    for (const host of [ownerOrigin, 'https://preview.hundesalon-nika.com']) {
      assert.equal((await visit(path, host)).headers.get('X-Robots-Tag'), 'noindex, nofollow');
    }
    assert.equal((await visit(path + '?from=campaign')).headers.get('X-Robots-Tag'), 'noindex, nofollow');
  }
  const hidden = await saveSettingsChange(env, state, { revision: state.revision, key: 'social', enabled: false });
  const visibleContacts = await (await visit(bookingPath('ru'))).text();
  assert.doesNotMatch(visibleContacts, /href="\/ru\/social\.html"/);
  assert.match(visibleContacts, /href="tel:/);
  assert.match(visibleContacts, /href="mailto:/);
  await saveSettingsChange(env, hidden.state, { revision: hidden.state.revision, key: 'booking', enabled: false });
  assert.doesNotMatch(await (await visit('/sitemap.xml')).text(), /onlayn-bronirovanie/);
  for (const locale of locales) {
    assert.equal((await visit(bookingPath(locale))).status, 404);
  }
});

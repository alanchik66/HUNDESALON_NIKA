import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { PREVIEW_BUILD_REFRESH_PATH, PREVIEW_BUILD_REFRESH_SCRIPT } from '../../tools/lib/preview-build-refresh.js';
import { handlePreview, isPreviewAsset } from './index.mjs';

const origin = 'https://preview.hundesalon-nika.com';
const request = (path, options) => new Request(origin + path, options);

test('write methods, administrative paths and service workers never reach the site', async () => {
  const fail = () => assert.fail('Blocked requests must not contact an origin');
  const assets = { fetch: fail };
  assert.equal((await handlePreview(request('/sendmail', { method: 'POST' }), assets, { fetchUpstream: fail })).status, 405);
  for (const path of ['/api/admin/settings', '/admin/', '/functions/sendmail.js', '/assets/js/site-admin.js', '/ru/sw.js', '/assets/%2fhidden', '/assets/.env', '/assets/config.json.map', '/ru/shop', '/de/promotions.html']) {
    assert.ok((await handlePreview(request(path), assets, { fetchUpstream: fail })).status >= 400, path);
  }
  assert.equal(isPreviewAsset('/3d-weather-codrops-main/dist-widget/scene.mjs'), true);
});

test('health is served by the cloud asset binding and reports its build', async () => {
  const version = '20261126-prod-d4ccd30-de3dd222';
  const response = await handlePreview(request('/__preview_health'), { fetch: async req => {
    assert.equal(new URL(req.url).pathname, '/config/deploy-asset-version.txt');
    return new Response(version);
  } });
  assert.equal(response.headers.get('x-hundesalon-origin'), 'cloudflare-hosted-preview');
  assert.deepEqual(await response.json(), { project: 'HUNDESALON_NIKA', role: 'hosted-preview', backendReady: true, publicReadOnly: true, version });
  assert.equal((await handlePreview(request('/__preview_health'), { fetch: async () => new Response('') })).status, 503);
});

test('guest HTML has one refresh script, served with no-store by the Worker', async () => {
  const assets = { fetch: async () => new Response('<html><head></head></html>', {
    headers: { 'Content-Type': 'text/html' },
  }) };
  const handlers = new Map();
  const rewriter = () => ({
    on(selector, handler) {
      handlers.set(selector, handler);
      return this;
    },
    transform(response) {
      let copies = 1;
      handlers.get('script[src="' + PREVIEW_BUILD_REFRESH_PATH + '"]').element({ remove() { copies -= 1; } });
      handlers.get('head').element({ append(html) { if (html.includes(PREVIEW_BUILD_REFRESH_PATH)) copies += 1; } });
      assert.equal(copies, 1);
      return response;
    },
  });
  assert.equal((await handlePreview(request('/ru/'), assets, { rewriter })).status, 200);
  const fail = () => assert.fail('The build refresh script should not call either origin');
  const response = await handlePreview(request(PREVIEW_BUILD_REFRESH_PATH), { fetch: fail }, { fetchUpstream: fail });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(await response.text(), PREVIEW_BUILD_REFRESH_SCRIPT);
  const head = await handlePreview(request(PREVIEW_BUILD_REFRESH_PATH, { method: 'HEAD' }), { fetch: fail });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

for (const role of ['hosted-preview', 'remote-preview']) test(`${role} defers while hidden, editing or holding a draft and reloads a version once`, async () => {
  const version = '20261202-prod-d4ccd30-af3bcef0';
  const next = '20261203-prod-d4ccd30-97935f27';
  const status = { project: 'HUNDESALON_NIKA', role, backendReady: true, publicReadOnly: true, version };
  const events = new Map();
  const values = new Map();
  const form = {};
  const field = { form, isConnected: true, closest: selector => selector === '#booking-modal' ? null : field };
  let draft = null;
  let latest = status;
  let reloads = 0;
  let polls = 0;
  let tick;
  const document = {
    hidden: true,
    activeElement: null,
    querySelector: selector => selector.startsWith('meta') ? { content: version } : null,
    addEventListener: (name, listener) => events.set(name, listener),
  };
  const context = {
    AbortController, URL, document,
    fetch: async (pathname, options) => {
      assert.equal(options.cache, 'no-store');
      assert.equal(options.redirect, 'error');
      if (pathname === '/config/deploy-asset-version.txt') {
        assert.equal(role, 'remote-preview');
        return new Response(latest.version);
      }
      assert.equal(pathname, '/__preview_health');
      polls += 1;
      return Response.json(role === 'remote-preview' ? { ...latest, version: undefined } : latest);
    },
    window: {
      location: { hostname: 'preview.hundesalon-nika.com', reload: () => { reloads += 1; } },
      HundesalonBookingDraft: { read: () => draft },
      sessionStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
      setInterval: callback => { tick = callback; },
      setTimeout, clearTimeout, addEventListener() {},
    },
  };
  const settle = () => new Promise(resolve => setImmediate(resolve));
  runInNewContext(PREVIEW_BUILD_REFRESH_SCRIPT, context);
  assert.equal(polls, 0);
  document.hidden = false;
  events.get('visibilitychange')();
  await settle();
  assert.equal(polls, 1);
  latest = { ...status, version: next, backendReady: false };
  tick();
  await settle();
  assert.equal(reloads, 0);
  latest = { ...status, version: next };
  draft = {};
  tick();
  await settle();
  assert.equal(polls, 2);
  draft = null;
  events.get('input')({ target: field });
  tick();
  await settle();
  assert.equal(polls, 2);
  events.get('reset')({ target: form });
  tick();
  await settle();
  assert.equal(reloads, 1);
  delete context.window.__nikaPreviewBuildRefresh;
  runInNewContext(PREVIEW_BUILD_REFRESH_SCRIPT, context);
  await settle();
  assert.equal(reloads, 1, 'a stale document on the next navigation must not cause another reload');
});

test('only public query parameters and harmless headers cross to the fixed upstream', async () => {
  const response = await handlePreview(request('/api/weather?lang=ru&latitude=51&token=unused', {
    headers: { Cookie: 'session=unused', Authorization: 'Bearer unused' },
  }), {}, { fetchUpstream: async (url, options) => {
    assert.equal(url.href, 'https://hundesalon-nika.com/api/weather?latitude=51&lang=ru');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.has('cookie'), false);
    assert.equal(options.headers.has('authorization'), false);
    return Response.json({ ok: true }, { headers: { 'Set-Cookie': 'x=unused' } });
  } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.has('set-cookie'), false);
  assert.match(response.headers.get('x-robots-tag'), /noindex/);
  const redirect = await handlePreview(request('/payment'), {}, { fetchUpstream: async () => Response.redirect('https://example.org') });
  assert.equal(redirect.status, 502);
});

test('the map is the only embeddable HTML served by the asset binding', async () => {
  const assets = { fetch: async () => new Response(null, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }) };
  for (const path of ['/assets/frames/contact-map', '/assets/frames/contact-map.html']) {
    const response = await handlePreview(request(path, { method: 'HEAD' }), assets);
    assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
  }
  const contact = await handlePreview(request('/ru/kontakty', { method: 'HEAD' }), assets);
  assert.equal(contact.headers.get('x-frame-options'), 'DENY');
});

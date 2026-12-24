import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { onRequest } from './_middleware.js';

test('permits external embedding only for the public email image allowlist', async () => {
  for (const [path, type, expected] of [
    ['/assets/images/email/logo.png', 'image/png', 'cross-origin'],
    ['/assets/images/email/whatsapp.png', 'image/png', 'cross-origin'],
    ['/assets/images/brand/logo.png', 'image/png', 'same-origin'],
    ['/assets/images/email/private.png', 'image/png', 'same-origin'],
    ['/assets/images/email/logo.png', 'text/html', 'same-origin'],
  ]) {
    const response = await onRequest({
      request: new Request(`https://hundesalon-nika.com${path}`),
      next: async () => new Response('fixture', { headers: { 'Content-Type': type } }),
    });
    assert.equal(response.headers.get('Cross-Origin-Resource-Policy'), expected, `${path}: ${type}`);
  }
});

function parseWildcardSecurityHeaders(source) {
  const lines = String(source).split(/\r?\n/);
  const blockStart = lines.findIndex(line => line.trim() === '/*');
  assert.notEqual(blockStart, -1, 'Expected a wildcard security-header block in _headers');

  const headers = new Map();
  for (const line of lines.slice(blockStart + 1)) {
    if (line.trim() && !/^\s/.test(line)) break;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf(':');
    if (separator > 0) {
      headers.set(trimmed.slice(0, separator), trimmed.slice(separator + 1).trim());
    }
  }
  return headers;
}

test('adds security headers to Function responses without changing API or CORS headers', async () => {
  const response = await onRequest({
    request: new Request('https://hundesalon-nika.com/message-draft', { method: 'POST' }),
    next: async () =>
      new Response(JSON.stringify({ success: true }), {
        status: 202,
        headers: {
          'Access-Control-Allow-Origin': 'https://hundesalon-nika.com',
          'Cache-Control': 'no-store',
          'Content-Type': 'application/json; charset=utf-8',
          Vary: 'Origin',
        },
      }),
  });

  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { success: true });
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://hundesalon-nika.com');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Content-Type'), 'application/json; charset=utf-8');
  assert.equal(response.headers.get('Vary'), 'Origin');

  const staticHeaders = parseWildcardSecurityHeaders(await readFile(new URL('../_headers', import.meta.url), 'utf8'));
  assert.equal(staticHeaders.size, 10);
  for (const [name, value] of staticHeaders) {
    assert.equal(response.headers.get(name), value, `${name} must match _headers`);
  }
});

test('only the contact map frame may render the Google Maps share embed', async () => {
  for (const path of ['/assets/frames/contact-map', '/assets/frames/contact-map.html', '/ru/kontakty', '/assets/frames/contact-map-other']) {
    const response = await onRequest({
      request: new Request('https://hundesalon-nika.com' + path),
      next: async () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } }),
    });
    const policy = response.headers.get('Content-Security-Policy');
    const frames = policy.split(';').map(directive => directive.trim()).find(directive => directive.startsWith('frame-src '));
    if (path.endsWith('contact-map') || path.endsWith('contact-map.html')) {
      assert.equal(frames, "frame-src 'self' https://www.google.com/maps/embed");
      assert.match(policy, /script-src 'nonce-[A-Za-z0-9+/]{22}==' 'self'/);
      assert.doesNotMatch(policy, /script-src [^;]*'unsafe-inline'/);
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    } else {
      assert.doesNotMatch(frames, /google\.com/);
      assert.doesNotMatch(policy, /'nonce-/);
    }
    assert.ok(policy.includes("frame-ancestors 'self'"));
  }
});

test('map script nonces are unique per successful HTML response and never added to redirects or errors', async () => {
  const frame = (status = 200, type = 'text/html; charset=utf-8') => onRequest({
    request: new Request('https://hundesalon-nika.com/assets/frames/contact-map?v=test'),
    next: async () => new Response('body', { status, headers: {
      'Content-Type': type, 'Cache-Control': 'public', ETag: '"cached"', 'Last-Modified': new Date(0).toUTCString(),
    } }),
  });
  const first = await frame();
  assert.notEqual(first.headers.get('Content-Security-Policy'), (await frame()).headers.get('Content-Security-Policy'));
  assert.equal(first.headers.has('ETag'), false);
  assert.equal(first.headers.has('Last-Modified'), false);
  for (const response of [await frame(301), await frame(404), await frame(200, 'application/json')]) {
    assert.doesNotMatch(response.headers.get('Content-Security-Policy'), /'nonce-/);
  }
});

test('public pages allow the embedded chat sound and opt out of cache-only prefetch', async () => {
  const headers = parseWildcardSecurityHeaders(await readFile(new URL('../_headers', import.meta.url), 'utf8'));
  const policy = headers.get('Content-Security-Policy');
  for (const path of ['/de/', '/en/', '/ru/nashi-uslugi', '/uk/onlayn-bronirovanie', '/reviews']) {
    const request = new Request('https://hundesalon-nika.com' + path);
    const response = await onRequest({
      request, env: {},
      next: async () => new Response('page', { headers: {
        'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': policy,
      } }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Security-Policy'), policy + "; media-src 'self' data:");
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    assert.equal(response.headers.get('Speculation-Rules'), '"/config/no-prefetch.json"');
  }
  for (const method of ['GET', 'HEAD']) {
    const request = new Request('https://hundesalon-nika.com/config/no-prefetch.json', { method });
    const response = await onRequest({ request });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'application/speculationrules+json');
    assert.equal(response.headers.has('Speculation-Rules'), false);
    if (method === 'HEAD') assert.equal(response.body, null);
    else assert.deepEqual(await response.json(), { prefetch: [] });
  }
});

test('preserves custom rules and leaves frames, errors and non-HTML responses restricted', async () => {
  const custom = { 'Content-Security-Policy': "default-src 'none'", 'Speculation-Rules': '"/custom.json"' };
  for (const [path, status, type, extra] of [
    ['/de/', 200, 'text/html', custom],
    ['/ru/', 404, 'text/html', {}],
    ['/uk/', 200, 'application/json', {}],
    ['/assets/frames/contact-map', 200, 'text/html', {}],
  ]) {
    const response = await onRequest({
      request: new Request('https://hundesalon-nika.com' + path),
      next: async () => new Response('fixture', { status, headers: { 'Content-Type': type, ...extra } }),
    });
    const policy = response.headers.get('Content-Security-Policy');
    assert.doesNotMatch(policy, /media-src/);
    if (extra === custom) assert.equal(policy, custom['Content-Security-Policy']);
    assert.equal(response.headers.get('Speculation-Rules'), extra['Speculation-Rules'] || null);
  }
});

test('static and Function HTML CSP allow only approved frames without broadening script execution', async () => {
  const staticHeaders = parseWildcardSecurityHeaders(await readFile(new URL('../_headers', import.meta.url), 'utf8'));
  const response = await onRequest({
    request: new Request('https://hundesalon-nika.com/de/onlayn-bronirovanie'),
    env: {},
    next: async () =>
      new Response('<!doctype html><title>Booking</title>', {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }),
  });
  assert.equal(response.status, 200);
  const turnstileScript = new URL('https://challenges.cloudflare.com/turnstile/v0/api.js');
  const turnstileFrame = new URL('https://challenges.cloudflare.com/turnstile/v0/widget');
  const allowedFrameOrigins = [
    "'self'",
    turnstileFrame.origin,
    'https://open.spotify.com',
    'https://embed.music.apple.com',
    'https://www.instagram.com',
    'https://www.facebook.com',
    'https://www.tiktok.com',
  ];
  for (const policy of [
    staticHeaders.get('Content-Security-Policy'),
    response.headers.get('Content-Security-Policy'),
  ]) {
    const directives = new Map(
      policy.split(';').map(value => {
        const [name, ...sources] = value.trim().split(/\s+/);
        return [name, sources];
      })
    );
    assert.ok(directives.get('script-src').includes(turnstileScript.origin));
    assert.deepEqual(directives.get('frame-src'), allowedFrameOrigins,
      'Only same-origin map documents, Turnstile, music embeds and the three social video players can load as frames');
    assert.ok(directives.get('connect-src').includes("'self'"), 'Pre-clearance can reach its same-origin endpoint');
    for (const source of ['*', "'unsafe-inline'", "'unsafe-eval'"]) {
      assert.equal(directives.get('script-src').includes(source), false);
    }
    assert.deepEqual(directives.get('object-src'), ["'none'"]);
    assert.deepEqual(directives.get('frame-ancestors'), ["'self'"]);
    assert.deepEqual(directives.get('form-action'), ["'self'"]);
  }
});

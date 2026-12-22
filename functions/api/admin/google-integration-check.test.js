import assert from 'node:assert/strict';
import test from 'node:test';
import { openAdminSession } from '../../_lib/site-admin-auth.js';
import { onRequest } from './google-integration-check.js';

const origin = 'http://127.0.0.1:8796';
const endpoint = '/api/admin/google-integration-check';
const env = {
  SITE_ADMIN_KEY: 'test-only-key-' + '0'.repeat(32),
  CHAT_DB: {
    prepare: () => ({ bind: () => ({ first: async () => ({ expires_at: 4e9 }) }) }),
    batch: async () => {},
  },
  GOOGLE_OAUTH_CLIENT_ID: 'synthetic-client',
  GOOGLE_OAUTH_CLIENT_SECRET: 'synthetic-secret',
  GOOGLE_OAUTH_REFRESH_TOKEN: 'synthetic-refresh',
  SHEET_ID: 'synthetic-sheet',
  GOOGLE_CALENDAR_ID: 'synthetic-calendar@example.invalid',
};
const login = await openAdminSession(new Request(origin), env);
const cookie = login.headers.get('Set-Cookie').split(';', 1)[0];

function setup(t, respond) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push({ url: new URL(url), opts });
    return respond(calls.at(-1), calls.length);
  });
  const old = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', {
    configurable: true,
    value: { default: { match: async () => null, put: async () => {} } },
  });
  t.after(() => old ? Object.defineProperty(globalThis, 'caches', old) : delete globalThis.caches);
  return calls;
}

const run = (options = {}, config = env, target = origin) => onRequest({
  request: new Request(target + endpoint, {
    method: 'POST', headers: { Origin: target, Cookie: cookie }, ...options,
  }),
  env: config,
});

test('public host, missing session, foreign origin and GET never contact Google', async t => {
  const calls = setup(t, () => assert.fail('unexpected fetch'));
  assert.equal((await run({}, env, 'https://hundesalon-nika.com')).status, 404);
  assert.equal((await run({ headers: { Origin: origin } })).status, 401);
  assert.equal((await run({ headers: { Origin: 'https://example.invalid', Cookie: cookie } })).status, 403);
  assert.equal((await run({ method: 'GET' })).status, 405);
  assert.equal(calls.length, 0);
});

test('refreshes directly every time and reads only sheet and calendar identifiers', async t => {
  const calls = setup(t, ({ url, opts }) => {
    if (url.hostname === 'oauth2.googleapis.com') {
      assert.equal(opts.method, 'POST');
      assert.equal(opts.redirect, 'error');
      assert.equal(opts.body.get('grant_type'), 'refresh_token');
      return Response.json({ access_token: 'synthetic-access' });
    }
    assert.equal(opts.method, 'GET');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers.Authorization, 'Bearer synthetic-access');
    assert.equal(url.search, url.hostname === 'sheets.googleapis.com' ? '?fields=spreadsheetId' : '?fields=id');
    return Response.json({ privateValue: 'must-not-leak' });
  });
  for (let i = 0; i < 2; i++) {
    const result = await run();
    assert.match(result.headers.get('Cache-Control'), /no-store/);
    assert.deepEqual(await result.json(), { ok: true, checks: { oauth: 'ok', sheets: 'ok', calendar: 'ok' } });
  }
  assert.equal(calls.length, 6);
  assert.equal(calls.filter(({ url }) => url.hostname === 'oauth2.googleapis.com').length, 2);
});

test('does not contact resources when OAuth refresh fails', async t => {
  const calls = setup(t, () => Response.json({ error: 'invalid_grant', error_description: 'private value' }, { status: 400 }));
  assert.deepEqual(await (await run()).json(), {
    ok: false, checks: { oauth: 'refresh_failed', sheets: 'not_checked', calendar: 'not_checked' },
  });
  assert.equal(calls.length, 1);
});

test('reports independent provider failures without exposing provider messages', async t => {
  setup(t, ({ url }) => url.hostname === 'oauth2.googleapis.com'
    ? Response.json({ access_token: 'synthetic-access' })
    : Response.json({ confidential: 'hidden' }, { status: url.hostname === 'sheets.googleapis.com' ? 403 : 404 }));
  assert.deepEqual(await (await run()).json(), {
    ok: false, checks: { oauth: 'ok', sheets: 'access_denied', calendar: 'not_found' },
  });
});

test('missing configuration does not fall back to a temporary access token', async t => {
  const calls = setup(t, () => assert.fail('unexpected fetch'));
  assert.deepEqual(await (await run({}, { ...env, GOOGLE_OAUTH_REFRESH_TOKEN: '', GOOGLE_OAUTH_ACCESS_TOKEN: 'fallback' })).json(), {
    ok: false, checks: { oauth: 'not_configured', sheets: 'not_checked', calendar: 'not_checked' },
  });
  assert.equal(calls.length, 0);
});

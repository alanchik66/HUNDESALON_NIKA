import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runPublicSeoAudit } from './google-search-console-audit.js';
import { analyzePublicSeo } from './seo-search-watch.mjs';

const origin = 'https://hundesalon-nika.com';
const homes = ['de', 'en', 'ru', 'uk'].map(locale => `${origin}/${locale}/`);

function publicResponse(url, options) {
  assert.equal(new URL(url).origin, origin);
  assert.equal(options.redirect, 'manual');
  assert.equal(options.headers['Cache-Control'], 'no-cache');
  if (url === origin + '/') return Response.redirect(homes[0], 301);
  if (url === origin + '/robots.txt') return new Response('Sitemap: ' + origin + '/sitemap.xml');
  if (url === origin + '/sitemap.xml') {
    const urls = [...homes, origin + '/de/contact'];
    return new Response(urls.map(item => `<loc>${item}</loc>`).join(''));
  }
  if (!homes.includes(url)) return new Response('asset');
  return new Response(`<link rel="canonical" href="${url}">
    /assets/images/favicon/favicon.ico /site.webmanifest social-preview-1200x630.png
    <script type="application/ld+json">{"@graph":[{"@type":"WebSite"},{"@type":"Organization"},
    {"@type":"LocalBusiness","address":{"addressLocality":"Leipzig"},"logo":"logo-from-card-crown-512.png"}]}</script>`);
}

test('fresh public readiness covers four locales without writing files or claiming indexing', async t => {
  const write = t.mock.method(fs, 'writeFileSync', () => assert.fail('Unexpected write'));
  const fetch = t.mock.fn(publicResponse);
  const summary = await runPublicSeoAudit(fetch);
  assert.equal(summary.ok, true);
  assert.equal(summary.urlCount, 5);
  assert.equal(summary.failureCount, 0);
  assert.equal(summary.warningCount, 0);
  assert.equal(summary.indexing, 'unverified');
  assert.equal(analyzePublicSeo(summary).issueCount, 0);
  for (const home of homes) assert.ok(fetch.mock.calls.some(call => call.arguments[0] === home));
  assert.equal(write.mock.callCount(), 0);
});

test('a stale green report cannot make an interrupted check pass', async t => {
  const oldReport = JSON.stringify({ generatedAt: '2021-01-01', failures: [], warnings: [] });
  const read = t.mock.method(fs, 'readFileSync', () => oldReport);
  const summary = await runPublicSeoAudit(async () => { throw new Error('offline'); });
  const analysis = analyzePublicSeo(summary);
  assert.equal(read.mock.callCount(), 0);
  assert.equal(summary.ok, false);
  assert.equal(summary.error, 'audit-unavailable');
  assert.equal(analysis.issueCount, null);
  assert.equal(analysis.indexing, 'unverified');
  assert.doesNotMatch(analysis.recommendation, /PASS|в норме/);
});

test('observed failures are counted in full and bounded in output, without leaking into later runs', async () => {
  const summary = await runPublicSeoAudit((url, options) =>
    homes.includes(url) ? new Response('invalid HTML') : publicResponse(url, options));
  assert.equal(summary.ok, false);
  assert.ok(summary.failureCount > 10);
  assert.equal(summary.failures.length, 10);
  assert.equal(analyzePublicSeo(summary).issueCount, summary.failureCount + summary.warningCount);
  assert.equal((await runPublicSeoAudit(publicResponse)).ok, true);
});

test('public CLI returns one JSON line, no files and a distinct failure code on network errors', () => {
  const stub = `import fs from 'node:fs';
    fs.writeFileSync = () => process.exit(9);
    globalThis.fetch = () => { throw new DOMException('timeout', 'TimeoutError'); };`;
  const result = spawnSync(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(stub),
    fileURLToPath(new URL('./google-search-console-audit.js', import.meta.url)), '--public-only',
  ], { encoding: 'utf8', timeout: 10000 });
  assert.equal(result.status, 2, result.stderr);
  assert.equal(result.stdout.trim().split('\n').length, 1);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.error, 'timeout');
  assert.equal(summary.ok, false);
});

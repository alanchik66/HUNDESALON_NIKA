import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkCommands, checklistCoverage, evidence, hasCredentialLiteral, pinStatus } from './lib/release-method-audit.mjs';
import { pageMetadata } from './lib/localized-metadata.mjs';

import { postReleaseChecks, publicEvidence } from './release-reference-methods.mjs';

test('public headers require two distinct routes and never certify private settings or indexing', () => {
  const seo = { ok: true, indexing: 'unverified', generatedAt: new Date().toISOString(), urlCount: 88 };
  const page = { check: 'Live headers /', status: 'ok' };
  const form = { check: 'Live headers /sendmail', status: 'ok' };
  const report = publicEvidence(seo, [page, form, { check: 'Account', status: 'unknown' }]);
  assert.ok(report.passed);
  assert.deepEqual(report.unknown, ['Account', 'Google indexing']);
  assert.ok(report.observations.every(row => row.source.startsWith('https://hundesalon-nika.com/') && row.at));
  assert.equal(publicEvidence(seo, [page, page]).passed, false);
  assert.equal(publicEvidence({ ...seo, ok: false }, [page, form]).passed, false);
});

test('post-release checks bind the report to the verified commit and fail closed on interruption', async () => {
  const commit = 'a'.repeat(40);
  let latest;
  const save = (name, data) => { latest = data; return name; };
  const ok = () => ({ passed: true, seo: { urlCount: 4 }, unknown: [] });
  assert.equal((await postReleaseChecks(commit, ok, save)).urls, 4);
  assert.equal(latest.verifiedCommit, commit);
  await assert.rejects(postReleaseChecks(commit, () => { throw Error('network'); }, save), /readiness failed/);
  assert.equal(latest.passed, false);
  assert.equal(latest.error, 'unavailable');
  await assert.rejects(postReleaseChecks('main', ok, save), /verified commit/);
});

const home = 'https://hundesalon-nika.com/ru/';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const manifest = JSON.parse(read('config/release-reference-methods.json'));
const scripts = JSON.parse(read('package.json')).scripts;

test('declared commands are checked as data, not executed or trusted as QA receipts', () => {
  assert.ok(checkCommands(manifest, scripts).declaredCommands > 0);
  for (const command of ['npm run unknown', 'npm run lint && echo OK', 'npm run constructor', 'sh remote']) {
    assert.throws(() => checkCommands({ repositories: [{ name: 'probe', commands: [command] }] }, scripts), /Unsupported/);
  }
  assert.equal(pinStatus('a', 'a'), 'reviewed');
  const repo = manifest.repositories[0];
  const failed = evidence(repo, () => { throw Object.assign(Error('untrusted command output'), { cmd: 'git' }); }, 'now');
  assert.equal(failed.status, 'failed');
  assert.doesNotMatch(JSON.stringify(failed), /untrusted command/);
  assert.equal(evidence(repo, undefined, 'now').status, 'failed');
});

test('mapping covers every item in the pinned web checklist once without claiming it passed', () => {
  const source = manifest.repositories.find(repo => repo.name === 'web-audit').source;
  const doc = read('docs/RELEASE_METHODS.md');
  const coverage = checklistCoverage(doc, source);
  assert.equal(coverage.mappedItems, 85);
  assert.ok(coverage.byScope['Внешнее'] > 0);
  assert.throws(() => checklistCoverage(doc, source + 'moved'), /source/);
  assert.throws(() => checklistCoverage(doc.replace('| 1, 12, 13 |', '| 12, 13 |'), source), /Incomplete/);
  assert.throws(() => checklistCoverage(doc.replace('| 1, 12, 13 |', '| 1, 12, 12 |'), source), /duplicate/);
});

test('each method has observations, a source and explicit limits', () => {
  for (const repo of manifest.repositories) {
    assert.ok(repo.commands.length && repo.control && repo.method && repo.exclusions.every(reason => reason.trim()));
    assert.ok(repo.source.includes('/blob/' + repo.sha + '/'));
  }
  assert.match(scripts.validate, /run check:release-references/);
  assert.match(scripts['check:release-references'], /seo-readiness.test.mjs/);
});

test('masked scan catches synthetic credentials without disclosing any values', () => {
  assert.equal(hasCredentialLiteral('const value = env.SERVICE_ID'), false);
  assert.equal(hasCredentialLiteral('gh' + 'p_' + 'X'.repeat(34)), true);
  assert.equal(hasCredentialLiteral('-----BEGIN ' + 'PRIVATE KEY-----'), true);
  assert.equal(hasCredentialLiteral(".replace(/-----BEGIN " + "PRIVATE KEY-----/g, '')"), false);
});

test('site metadata preserves manual cards, tolerates wrapped attributes and is idempotent', () => {
  const page = read('ru/prays-list.html');
  const enriched = pageMetadata(page, home + 'prays-list');
  assert.match(enriched, /property="og:image"/);
  assert.match(enriched, /name="twitter:card"/);
  assert.equal(pageMetadata(enriched, home + 'prays-list'), enriched);
  assert.equal(pageMetadata(read('ru/index.html'), home), read('ru/index.html'));
});

test('metadata insertion ignores head delimiters and links inside comments and script text', () => {
  const url = home + 'prays-list';
  const example = '<link rel="preconnect" href="https://api.open-meteo.com">';
  const fixture = '<!-- </head> ' + example + ' -->\r\n<script>const sample = \'' + example + '\';</script >';
  const source = read('ru/prays-list.html').replace('<head>', '<head>' + fixture);
  const enriched = pageMetadata(source, url);
  assert.ok(enriched.includes('<head>' + fixture));
  assert.ok(enriched.indexOf('property="og:image"') > enriched.indexOf(fixture));
  assert.equal(pageMetadata(enriched, url), enriched);
  assert.throws(() => pageMetadata(source.replace('</body>',
    '<script type="module" src="//www.clarity.ms/tag/probe"></script></body>'), url), /before choice/);
  assert.throws(() => pageMetadata(read('ru/prays-list.html').replace('</head>', ''), url), /Missing head end/);
});

test('wrong canonicals, language links, noindex and early tracking connections block a release', () => {
  const source = read('ru/index.html');
  assert.throws(() => pageMetadata(source, home + 'other'), /canonical/);
  assert.throws(() => pageMetadata(source.replace('hreflang="uk"', 'hreflang="en"'), home), /hreflang/);
  for (const [markup, expected] of [
    ['<meta content="noindex,follow" name="robots">', /noindex/],
    ['<link href="https://api.open-meteo.com" rel="preconnect">', /obsolete weather/],
    ['<link href="//geocoding-api.open-meteo.com" rel="dns-prefetch">', /obsolete weather/],
    ['<link href="https://www.googletagmanager.com" rel="preconnect">', /before choice/],
    ['<link rel="dns-prefetch" href="//www.google-analytics.com">', /before choice/],
    ['<script src="https://www.googletagmanager.com/gtag/js?id=G-TEST"></script>', /before choice/],
    ['<script src=//www.clarity.ms/tag/probe></script>', /before choice/],
  ]) assert.throws(() => pageMetadata(source.replace('</head>', markup + '</head>'), home), expected);
});

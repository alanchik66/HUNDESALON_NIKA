import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertBrowserArtifactUnchanged, browserArtifactCommands, snapshotBrowserArtifact } from './lib/browser-artifact-gate.mjs';
import { resolveBrowserTestSite, startBrowserTestServer } from './lib/browser-test-site.mjs';

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'nika-browser-artifact-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const workspace = path.join(directory, 'workspace');
  const dist = path.join(workspace, 'dist');
  await mkdir(dist, { recursive: true });
  return { directory, workspace, dist };
}

test('browser artifact selection fails closed instead of falling back to source or another root', async t => {
  const { directory, workspace, dist } = await fixture(t);
  const source = await resolveBrowserTestSite({ workspace, env: {} });
  assert.deepEqual(source, { root: workspace, artifact: false, scope: 'source-fixture' });
  for (const root of ['dist', dist, './dist']) {
    assert.deepEqual(await resolveBrowserTestSite({ workspace, env: { BROWSER_TEST_ROOT: root } }),
      { root: dist, artifact: true, scope: 'production-artifact' });
  }
  for (const root of ['', '.', '..', directory, 'output/copied-dist']) {
    await assert.rejects(resolveBrowserTestSite({ workspace, env: { BROWSER_TEST_ROOT: root } }), /workspace\/dist/);
  }
  await assert.rejects(resolveBrowserTestSite({ workspace, env: { BROWSER_TEST_ROOT: 'dist' }, sourceRoot: '.' }), /cannot override/);
  await assert.rejects(resolveBrowserTestSite({ workspace, env: {}, sourceRoot: '..' }), /inside the workspace/);
  await rm(dist, { recursive: true });
  await assert.rejects(resolveBrowserTestSite({ workspace, env: { BROWSER_TEST_ROOT: 'dist' } }), /ENOENT/);
});

test('artifact selection rejects a linked dist even when its target is another workspace directory', async t => {
  const { workspace, dist } = await fixture(t);
  const other = path.join(workspace, 'other-artifact');
  await mkdir(other);
  await rm(dist, { recursive: true });
  await symlink(other, dist, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(resolveBrowserTestSite({ workspace, env: { BROWSER_TEST_ROOT: 'dist' } }), /must not be a symlink/);
});

test('browser release server cannot request module replacement or HTML rewriting', async () => {
  await assert.rejects(startBrowserTestServer({ weatherModuleDirectory: 'output/weather-production' }), /cannot replace/);
  await assert.rejects(startBrowserTestServer({ preserveHtml: false }), /cannot replace/);
});

test('full artifact snapshot catches modified, added and deleted files outside the public receipt', async t => {
  const { dist } = await fixture(t);
  await mkdir(path.join(dist, 'assets'));
  await writeFile(path.join(dist, 'index.html'), '<!doctype html>');
  await writeFile(path.join(dist, 'assets/image.svg'), '<svg/>');
  await writeFile(path.join(dist, '_worker.js'), 'export default {};');
  const before = await snapshotBrowserArtifact(dist);
  assert.deepEqual(Object.keys(before), ['_worker.js', 'assets/image.svg', 'index.html']);
  await assertBrowserArtifactUnchanged(dist, before);
  await writeFile(path.join(dist, 'assets/image.svg'), '<svg>changed</svg>');
  await assert.rejects(assertBrowserArtifactUnchanged(dist, before), /assets\/image\.svg/);
  await writeFile(path.join(dist, 'assets/image.svg'), '<svg/>');
  await writeFile(path.join(dist, 'new.html'), 'added');
  await assert.rejects(assertBrowserArtifactUnchanged(dist, before), /new\.html/);
  await rm(path.join(dist, 'new.html'));
  await rm(path.join(dist, '_worker.js'));
  await assert.rejects(assertBrowserArtifactUnchanged(dist, before), /_worker\.js/);
});

test('full artifact snapshot rejects symlinked content and empty artifacts', async t => {
  const { workspace, dist } = await fixture(t);
  await assert.rejects(snapshotBrowserArtifact(dist), /must not be empty/);
  if (process.platform === 'win32') {
    const outside = path.join(workspace, 'outside');
    await mkdir(outside);
    await writeFile(path.join(outside, 'index.html'), 'not part of dist');
    await symlink(outside, path.join(dist, 'linked'), 'junction');
    await assert.rejects(snapshotBrowserArtifact(dist), /symlinks are forbidden/);
    return;
  }
  const outside = path.join(workspace, 'outside.txt');
  await writeFile(outside, 'not part of dist');
  await symlink(outside, path.join(dist, 'index.html'));
  await assert.rejects(snapshotBrowserArtifact(dist), /symlinks are forbidden/);
});

test('a literal __proto__ artifact filename cannot escape addition, mutation or deletion checks', async t => {
  const { dist } = await fixture(t);
  await writeFile(path.join(dist, 'index.html'), '<!doctype html>');
  const before = await snapshotBrowserArtifact(dist);
  const filename = path.join(dist, '__proto__');
  await writeFile(filename, 'artifact bytes');
  await assert.rejects(assertBrowserArtifactUnchanged(dist, before), /__proto__/);
  const withFile = await snapshotBrowserArtifact(dist);
  assert.ok(Object.hasOwn(withFile, '__proto__'));
  assert.match(withFile.__proto__, /^[a-f0-9]{64}$/);
  assert.equal(JSON.parse(JSON.stringify(withFile)).__proto__, withFile.__proto__);
  await assertBrowserArtifactUnchanged(dist, withFile);
  await writeFile(filename, 'changed artifact bytes');
  await assert.rejects(assertBrowserArtifactUnchanged(dist, withFile), /__proto__/);
  await rm(filename);
  await assert.rejects(assertBrowserArtifactUnchanged(dist, withFile), /__proto__/);
});

test('complete and WebKit artifact suites preserve all required commands without arbitrary execution', () => {
  assert.deepEqual(browserArtifactCommands('complete').map(command => command.args), [
    ['tools/run-npm-quiet.mjs', 'run', 'test:browser'], ['tools/client-registration-smoke.mjs'],
  ]);
  const webkit = browserArtifactCommands('webkit');
  assert.deepEqual(webkit.map(command => command.args), [
    ['--test', 'tools/booking-select-refresh.test.mjs'], ['tools/burger-menu-smoke.mjs'], ['tools/contact-map-smoke.mjs'],
  ]);
  assert.equal(webkit[0].env.BOOKING_SELECT_ENGINES, 'webkit');
  assert.equal(webkit[1].env.BURGER_MENU_ENGINE, 'webkit');
  assert.equal(webkit[1].env.BURGER_MENU_CASE, 'ru-390-contacts-no-preference');
  assert.equal(webkit[1].env.BURGER_MENU_OUTPUT, 'output/webkit-release-burger');
  assert.equal(webkit[2].env.CONTACT_MAP_ENGINE, 'webkit');
  assert.throws(() => browserArtifactCommands('arbitrary-command'), /Unknown/);
});

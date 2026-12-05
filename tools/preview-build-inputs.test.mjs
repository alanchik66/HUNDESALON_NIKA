import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fingerprintPreviewBuildInputs } from './lib/preview-build-inputs.mjs';

test('preview fingerprint follows public and generated build inputs, including deletions', async t => {
  const output = path.resolve(import.meta.dirname, '../output');
  await mkdir(output, { recursive: true });
  const root = await mkdtemp(path.join(output, 'preview-fingerprint-'));
  assert.equal(path.dirname(root), output);
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], {
    cwd: root, encoding: 'utf8', windowsHide: true,
  });
  const write = async (relative, value) => {
    const file = path.join(root, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, value);
  };
  const sample = () => fingerprintPreviewBuildInputs(root);

  git('init', '-q');
  await Promise.all([
    write('.gitignore', '/assets/local-secret.json\n'),
    write('assets/запись.js', 'initial'),
    write('3d-weather-codrops-main/src/scene.mjs', 'weather'),
    write('3d-weather-codrops-main/dist-widget/widget.js', 'vendor'),
    write('docs/notes.md', 'internal'),
  ]);
  git('add', '--all');
  git('-c', 'user.name=Preview Test', '-c', 'user.email=preview-test@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', 'preview fixture');

  const initial = await sample();
  assert.match(initial.fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(initial.gitRevision, git('rev-parse', 'HEAD').trim());
  assert.equal(initial.fileCount, 4);
  await Promise.all([
    write('docs/notes.md', 'changed internal notes'),
    write('assets/local-secret.json', 'ignored by Git'),
    write('dist/index.html', 'generated output'),
  ]);
  assert.deepEqual(await sample(), initial);

  await write('3d-weather-codrops-main/src/scene.mjs', 'new weather implementation');
  const changed = await sample();
  assert.notEqual(changed.fingerprint, initial.fingerprint);
  await rm(path.join(root, 'assets/запись.js'));
  const removed = await sample();
  assert.notEqual(removed.fingerprint, changed.fingerprint);
  assert.equal(removed.fileCount, changed.fileCount, 'cached Git path remains in the sample after deletion');

  await write('ru/new page.html', 'untracked public page');
  const added = await sample();
  assert.notEqual(added.fingerprint, removed.fingerprint);
  assert.equal(added.fileCount, removed.fileCount + 1);
});

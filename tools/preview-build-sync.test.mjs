import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { activatePreviewBuild } from './lib/preview-build-sync.mjs';

test('local preview keeps the previous build if activating a candidate fails', async t => {
  const output = path.resolve(import.meta.dirname, '../output');
  await mkdir(output, { recursive: true });
  const workspace = await mkdtemp(path.join(output, 'preview-activation-'));
  assert.equal(path.dirname(await realpath(workspace)), await realpath(output));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const live = path.join(workspace, 'site');
  const previous = path.join(workspace, 'previous');
  const candidate = path.join(workspace, 'candidate');
  await mkdir(live);
  await writeFile(path.join(live, 'index.html'), 'previous');

  await assert.rejects(activatePreviewBuild(candidate, live, previous), { code: 'ENOENT' });
  assert.equal(await readFile(path.join(live, 'index.html'), 'utf8'), 'previous');
  await mkdir(candidate);
  await writeFile(path.join(candidate, 'index.html'), 'updated');
  await activatePreviewBuild(candidate, live, previous);
  assert.equal(await readFile(path.join(live, 'index.html'), 'utf8'), 'updated');
  assert.equal(await readFile(path.join(previous, 'index.html'), 'utf8'), 'previous');
});

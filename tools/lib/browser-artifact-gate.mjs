import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';

// The published receipt covers selected public resources. This additional local
// snapshot protects every artifact file, including HTML, Functions and images,
// from changes while the browser gates run.
export async function snapshotBrowserArtifact(directory) {
  const files = Object.create(null);
  async function visit(relative = '') {
    const filename = path.join(directory, relative);
    const metadata = await lstat(filename);
    if (metadata.isSymbolicLink()) throw new Error(`Artifact symlinks are forbidden: ${relative || '.'}`);
    if (metadata.isDirectory()) {
      for (const name of (await readdir(filename)).sort()) await visit(path.join(relative, name));
    } else if (metadata.isFile()) {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(filename)) hash.update(chunk);
      files[relative.split(path.sep).join('/')] = hash.digest('hex');
    } else {
      throw new Error(`Unexpected artifact file type: ${relative}`);
    }
  }
  await visit();
  if (!Object.keys(files).length) throw new Error('The browser artifact must not be empty.');
  return files;
}

export async function assertBrowserArtifactUnchanged(directory, before) {
  const after = await snapshotBrowserArtifact(directory);
  const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const changed = paths.filter(filename => before[filename] !== after[filename]);
  if (changed.length) throw new Error(`Browser tests changed the production artifact: ${changed.join(', ')}`);
  return after;
}

// All release commands are fixed here, never supplied by environment or CLI.
// The weather forecast render test inside test:browser is an additional isolated
// source component fixture; it is not evidence that the emitted module executed.
export function browserArtifactCommands(suite) {
  if (suite === 'complete') return [
    { args: ['tools/run-npm-quiet.mjs', 'run', 'test:browser'] },
    { args: ['tools/client-registration-smoke.mjs'] },
  ];
  if (suite === 'webkit') return [
    { args: ['--test', 'tools/booking-select-refresh.test.mjs'], env: { BOOKING_SELECT_ENGINES: 'webkit' } },
    { args: ['tools/burger-menu-smoke.mjs'], env: {
      BURGER_MENU_ENGINE: 'webkit', BURGER_MENU_CASE: 'ru-390-contacts-no-preference',
      BURGER_MENU_OUTPUT: 'output/webkit-release-burger',
    } },
    { args: ['tools/contact-map-smoke.mjs'], env: { CONTACT_MAP_ENGINE: 'webkit' } },
  ];
  throw new Error('Unknown production browser suite.');
}

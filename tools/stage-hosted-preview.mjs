import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { buildVersion, isPreviewAsset } from '../workers/hosted-preview/index.mjs';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, process.argv.includes('--local-sync') ? 'output/local-preview/site' : 'dist');
const output = path.join(root, 'output/hosted-preview');
const target = path.join(output, 'assets');

const version = (await readFile(path.join(source, 'config/deploy-asset-version.txt'), 'utf8')).trim();
if (!buildVersion.test(version)) throw new Error('Build the preview with node tools/build-production.js.');
await mkdir(output, { recursive: true });
const staging = await mkdtemp(path.join(output, '.staging-'));
const candidate = path.join(staging, 'assets');
const previous = path.join(staging, 'previous-assets');
await mkdir(candidate);

let files = 0;
let bytes = 0;
async function stage(directory, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix + '/' + entry.name;
    const sourcePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (relative === '/3d-weather-codrops-main' || isPreviewAsset(relative + '/')) {
        await stage(sourcePath, relative);
      }
    } else if (entry.isFile() && isPreviewAsset(relative)) {
      const { size } = await stat(sourcePath);
      if (size > 25 * 1024 * 1024) throw new Error('Preview asset exceeds the single-file limit: ' + relative);
      const destination = path.join(candidate, relative.slice(1));
      await mkdir(path.dirname(destination), { recursive: true });
      await cp(sourcePath, destination);
      files++;
      bytes += size;
    }
  }
}

let keepRecovery = false;
try {
  await stage(source);
  for (const required of ['config/deploy-asset-version.txt', 'ru/kontakty.html', 'ru/prays-list.html', 'assets/frames/contact-map.html']) {
    if (!(await stat(path.join(candidate, required))).isFile()) throw new Error('Missing preview asset: ' + required);
  }
  if (files > 20000) throw new Error('Preview exceeds the Worker asset count limit.');
  if ((await readFile(path.join(candidate, 'config/deploy-asset-version.txt'), 'utf8')).trim() !== version ||
      (await readFile(path.join(source, 'config/deploy-asset-version.txt'), 'utf8')).trim() !== version) {
    throw new Error('The source build changed during staging. Retry after it completes.');
  }
  let hasPrevious = false;
  try {
    await rename(target, previous);
    hasPrevious = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  try {
    await rename(candidate, target);
  } catch (error) {
    if (hasPrevious) {
      keepRecovery = true;
      await rename(previous, target);
      keepRecovery = false;
    }
    throw error;
  }
  console.log(JSON.stringify({ files, bytes, version, target }));
} finally {
  if (!keepRecovery) await rm(staging, { recursive: true, force: true });
}

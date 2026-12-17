import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { COPY_ENTRIES } from './production-build-inputs.mjs';

const runGit = promisify(execFile);
const metadataBatchSize = 128;
const previewInputs = [
  ...COPY_ENTRIES,
  // Wrangler loads these handlers from source, separately from the static site.
  'functions',
  '.gitignore',
  'package.json',
  'package-lock.json',
  'tools/build-production.js',
  'tools/lib',
  'tools/stage-hosted-preview.mjs',
  'workers/hosted-preview',
  '3d-weather-codrops-main/build-manifest.json',
  '3d-weather-codrops-main/scripts',
  '3d-weather-codrops-main/src',
];

async function fileMetadata(root, relativeFile) {
  try {
    const stat = await lstat(path.join(root, relativeFile), { bigint: true });
    return `${stat.mode}\0${stat.size}\0${stat.mtimeNs}\0${stat.ctimeNs}`;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return 'missing';
    throw error;
  }
}

export async function fingerprintPreviewBuildInputs(root) {
  const projectRoot = path.resolve(root);
  const gitOptions = { cwd: projectRoot, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024 };
  const [listing, revision] = await Promise.all([
    runGit('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ...previewInputs], gitOptions),
    runGit('git', ['rev-parse', '--verify', 'HEAD'], gitOptions),
  ]);
  const gitRevision = revision.stdout.trim();
  const files = [...new Set(listing.stdout.split('\0').filter(Boolean))].sort();
  const hash = createHash('sha256').update('preview-build-inputs-v1\0').update(gitRevision).update('\0');

  // Keep the stat queue bounded on Windows, even when Git lists thousands of assets.
  for (let offset = 0; offset < files.length; offset += metadataBatchSize) {
    const batch = files.slice(offset, offset + metadataBatchSize);
    const metadata = await Promise.all(batch.map(file => fileMetadata(projectRoot, file)));
    batch.forEach((file, index) => {
      hash.update(file).update('\0').update(metadata[index]).update('\0');
    });
  }

  return { fingerprint: hash.digest('hex'), gitRevision, fileCount: files.length };
}

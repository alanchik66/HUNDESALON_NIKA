import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { readLocalPreviewVersion } from './persistent-preview.mjs';
import { fingerprintPreviewBuildInputs } from './preview-build-inputs.mjs';
import { PREVIEW_BUILD_VERSION } from './preview-build-refresh.js';

const exec = promisify(execFile);
const stamp = 'config/deploy-asset-version.txt';
const quietPeriod = 12000;

async function waitForVersion(probe, expected, attempts) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (await probe().catch(() => null) === expected) return;
    if (attempt + 1 < attempts) await delay(2500);
  }
  throw new Error(`The preview did not start serving build ${expected}.`);
}

export async function activatePreviewBuild(candidate, dist, previous) {
  let hasPrevious = false;
  try {
    await rename(dist, previous);
    hasPrevious = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  try {
    await rename(candidate, dist);
  } catch (error) {
    if (hasPrevious) {
      try {
        await rename(previous, dist);
      } catch (restoreError) {
        throw Object.assign(new AggregateError([error, restoreError], `Previous local preview is preserved at ${previous}`), {
          preservePrevious: true,
        });
      }
    }
    throw error;
  }
}

export async function createPreviewBuildSync({ root, output, journal, localOnly = false }) {
  const dist = path.join(output, 'site');
  const sourceOutput = path.join(root, 'output/local-preview');
  const stateFile = path.join(output, 'build-sync.json');
  const saved = await readFile(stateFile, 'utf8').then(JSON.parse).catch(() => ({}));
  let fingerprint = saved.fingerprint;
  let builtVersion = saved.builtVersion;
  let servedVersion = null;
  let phase = 'waiting';
  let lastError = null;
  let observation;
  let observedAt = 0;
  let nextVerification = 0;
  let nextWindCheck = 0;
  let nextRun = 0;
  let failures = 0;
  let active = false;
  let stopping = false;

  const state = () => ({ phase, builtVersion, servedVersion, lastError });
  const report = event => journal({ service: 'build-sync', ...event });
  const run = async (label, args, extraEnv = {}) => {
    try {
      const { stdout } = await exec(process.execPath, args, {
        cwd: root, windowsHide: true, timeout: 15 * 60 * 1000, maxBuffer: 2 * 1024 * 1024,
        env: {
          ...process.env, CI: 'true', ...extraEnv,
        },
      });
      return stdout;
    } catch (error) {
      throw new Error(`${label} failed (${error.code ?? error.signal ?? 'unknown error'}).`, { cause: error });
    }
  };

  // Only a preview with a locally seeded wind cache opts into NOAA updates.
  // Download outside the build, then activate the whole snapshot in one swap.
  const previewInputs = async () => {
    const input = await fingerprintPreviewBuildInputs(root);
    const cache = await stat(path.join(sourceOutput, 'cloud-wind.json.gz')).catch(() => null);
    if (!cache || !(await stat(path.join(root, 'tools/refresh-cloud-wind.mjs')).catch(() => null))) return input;
    const now = Date.now();
    if (now >= nextWindCheck && !stopping) {
      nextWindCheck = now + 3600000;
      void run('Wind refresh', ['tools/refresh-cloud-wind.mjs'])
        .catch(() => report({ event: 'wind-refresh-unavailable' }));
    }
    if (now - cache.mtimeMs > 18 * 3600000 || now < cache.mtimeMs) return input;
    const hash = createHash('sha256').update(input.fingerprint + ':wind:' + cache.mtimeMs + ':' + cache.size);
    return { ...input, cloudWind: true, fingerprint: hash.digest('hex') };
  };

  const build = async input => {
    const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    const version = `${date}-prod-${input.gitRevision.slice(0, 12)}-${input.fingerprint.slice(0, 8)}`;
    await mkdir(sourceOutput, { recursive: true });
    const workspace = await mkdtemp(path.join(sourceOutput, '.build-'));
    const candidate = path.join(workspace, 'dist');
    let removeWorkspace = false;
    try {
      // Only remove this job's own directory, after confirming its canonical location.
      if (path.relative(workspace, await realpath(workspace))) throw new Error('Unexpected preview work directory.');
      removeWorkspace = true;
      phase = 'building';
      report({ event: 'building', version, fileCount: input.fileCount });
      await run('Preview build', ['tools/build-production.js'], {
        HUNDESALON_PREVIEW_BUILD_ID: path.basename(workspace),
        DEPLOY_ASSET_VERSION: version,
      });
      if (input.cloudWind) {
        await run('Preview cloud wind', ['tools/refresh-cloud-wind.mjs', '--stage', path.basename(workspace)]);
      }
      if (stopping || (await previewInputs()).fingerprint !== input.fingerprint) return false;
      if ((await readFile(path.join(candidate, stamp), 'utf8')).trim() !== version ||
          !(await readFile(path.join(candidate, 'ru/index.html'), 'utf8')).includes(version)) {
        throw new Error('Preview candidate version does not match the build.');
      }
      await activatePreviewBuild(candidate, dist, path.join(workspace, 'previous-dist'));
      fingerprint = input.fingerprint;
      builtVersion = version;
      await writeFile(stateFile, JSON.stringify({ fingerprint, builtVersion }) + '\n');
      report({ event: 'built', version });
      return true;
    } catch (error) {
      if (error.preservePrevious) removeWorkspace = false;
      throw error;
    } finally {
      if (removeWorkspace) {
        await rm(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
          .catch(error => report({ event: 'cleanup-error', code: error.code }));
      }
    }
  };

  const check = async () => {
    if (active || stopping || Date.now() < nextRun) return;
    active = true;
    try {
      await mkdir(output, { recursive: true });
      const input = await previewInputs();
      if (observation !== input.fingerprint) {
        observation = input.fingerprint;
        observedAt = Date.now();
      }
      const onDisk = await readFile(path.join(dist, stamp), 'utf8').then(value => value.trim()).catch(() => null);
      if (fingerprint !== input.fingerprint || !PREVIEW_BUILD_VERSION.test(builtVersion) || onDisk !== builtVersion) {
        if (Date.now() - observedAt < quietPeriod) {
          phase = 'waiting';
          return;
        }
        if (!await build(input)) return;
        nextVerification = 0;
      }
      if (localOnly) {
        // The isolated static watcher verifies its own port once the build is ready.
        phase = 'local-ready';
        failures = 0;
        lastError = null;
        return;
      }
      if (stopping || Date.now() < nextVerification) return;
      phase = 'verifying';
      await waitForVersion(readLocalPreviewVersion, builtVersion, 8);
      servedVersion = builtVersion;
      phase = 'synced';
      failures = 0;
      lastError = null;
      nextVerification = Date.now() + 60000;
    } catch (error) {
      phase = 'retrying';
      lastError = error.message;
      nextVerification = 0;
      nextRun = Date.now() + Math.min(15000 * 2 ** failures++, 120000);
      report({ event: 'sync-error', message: lastError });
    } finally {
      active = false;
      nextRun = Math.max(nextRun, Date.now() + 6000);
    }
  };

  return { check, state, isIdle: () => !active, stop: () => { stopping = true; } };
}

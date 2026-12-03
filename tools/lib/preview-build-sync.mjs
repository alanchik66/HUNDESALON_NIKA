import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { fingerprintPreviewBuildInputs } from './preview-build-inputs.mjs';
import { PREVIEW_BUILD_VERSION } from './preview-build-refresh.js';

const exec = promisify(execFile);
const stamp = 'config/deploy-asset-version.txt';
const workerConfig = 'workers/hosted-preview/wrangler.jsonc';
const localOrigin = 'http://127.0.0.1:8796';
const guestOrigin = 'https://preview.hundesalon-nika.com';
const quietPeriod = 12000;

async function localVersion() {
  const response = await fetch(`${localOrigin}/${stamp}`, {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`Local preview returned HTTP ${response.status} for its version.`);
  return (await response.text()).trim();
}

async function guestVersion() {
  const response = await fetch(`${guestOrigin}/__preview_health`, {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  const health = await response.json();
  if (health.project !== 'HUNDESALON_NIKA' || health.role !== 'hosted-preview' || health.publicReadOnly !== true) {
    throw new Error('The guest host did not identify itself as the read-only preview.');
  }
  return response.ok && health.backendReady === true && PREVIEW_BUILD_VERSION.test(health.version) ? health.version : null;
}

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

export async function createPreviewBuildSync({ root, output, journal }) {
  const dist = path.join(output, 'site');
  const stateFile = path.join(output, 'build-sync.json');
  const saved = await readFile(stateFile, 'utf8').then(JSON.parse).catch(() => ({}));
  let fingerprint = saved.fingerprint;
  let builtVersion = saved.builtVersion;
  let publishedVersion = null;
  let phase = 'waiting';
  let lastError = null;
  let observation;
  let observedAt = 0;
  let nextCloudCheck = 0;
  let nextRun = 0;
  let failures = 0;
  let active = false;
  let stopping = false;

  const state = () => ({ phase, builtVersion, publishedVersion, lastError });
  const report = event => journal({ service: 'build-sync', ...event });
  const run = async (label, args, extraEnv = {}) => {
    try {
      const { stdout } = await exec(process.execPath, args, {
        cwd: root, windowsHide: true, timeout: 15 * 60 * 1000, maxBuffer: 2 * 1024 * 1024,
        env: {
          ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false',
          WRANGLER_LOG_SANITIZE: 'true', ...extraEnv,
        },
      });
      return stdout;
    } catch (error) {
      throw new Error(`${label} failed (${error.code ?? error.signal ?? 'unknown error'}).`, { cause: error });
    }
  };

  const build = async input => {
    const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    const version = `${date}-prod-${input.gitRevision.slice(0, 12)}-${input.fingerprint.slice(0, 8)}`;
    const workspace = await mkdtemp(path.join(output, '.build-'));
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
      if (stopping || (await fingerprintPreviewBuildInputs(root)).fingerprint !== input.fingerprint) return false;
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
      const input = await fingerprintPreviewBuildInputs(root);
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
        nextCloudCheck = 0;
      }
      if (stopping || Date.now() < nextCloudCheck) return;
      phase = 'verifying';
      await waitForVersion(localVersion, builtVersion, 8);
      publishedVersion = await guestVersion();
      if (publishedVersion !== builtVersion) {
        phase = 'preparing-publication';
        const staged = JSON.parse((await run('Preview asset staging', ['tools/stage-hosted-preview.mjs', '--local-sync'])).trim());
        if (staged.version !== builtVersion) throw new Error('The local build changed before staging completed.');
        await run('Preview Worker tests', ['--test', 'workers/hosted-preview/index.test.mjs']);
        if (stopping || (await fingerprintPreviewBuildInputs(root)).fingerprint !== fingerprint) return;
        phase = 'publishing';
        report({ event: 'publishing', version: builtVersion });
        await run('Preview Worker publication', ['node_modules/wrangler/bin/wrangler.js', 'deploy', '--config', workerConfig]);
        await waitForVersion(guestVersion, builtVersion, 24);
        publishedVersion = builtVersion;
        report({ event: 'published', version: builtVersion });
      }
      phase = 'synced';
      failures = 0;
      lastError = null;
      nextCloudCheck = Date.now() + 60000;
    } catch (error) {
      phase = 'retrying';
      lastError = error.message;
      nextCloudCheck = 0;
      nextRun = Date.now() + Math.min(15000 * 2 ** failures++, 120000);
      report({ event: 'sync-error', message: lastError });
    } finally {
      active = false;
      nextRun = Math.max(nextRun, Date.now() + 6000);
    }
  };

  return { check, state, stop: () => { stopping = true; } };
}

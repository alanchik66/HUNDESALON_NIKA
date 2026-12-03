import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { RELEASE_REPOSITORY } from './production-release-watch.mjs';
import { extractProductionArtifact } from './production-artifact-archive.mjs';

export const RELEASE_CONNECTOR_PROTOCOL = 'nika-release-github-v1';
const PREFIX = `repos/${RELEASE_REPOSITORY}/actions/`;
const safeId = value => Number.isSafeInteger(value) && value > 0;
const runUrl = id => `https://github.com/${RELEASE_REPOSITORY}/actions/runs/${id}`;

function allowedApiPath(endpoint) {
  if (typeof endpoint !== 'string' || !endpoint.startsWith(PREFIX)) return false;
  const suffix = endpoint.slice(PREFIX.length);
  if (/^runs\?branch=main&event=push&head_sha=[a-f0-9]{40}&per_page=100$/u.test(suffix)) return true;
  const match = suffix.match(/^runs\/([1-9]\d*)(?:\/(jobs\?per_page=100&filter=latest|artifacts\?per_page=100|attempts\/([1-9]\d*)(?:\/jobs\?per_page=100)?))?$/u);
  return Boolean(match && safeId(Number(match[1])) && (!match[3] || safeId(Number(match[3]))));
}

function validateRunIdentity(run, id) {
  if (!run || run.id !== id || !safeId(run.id) || run.html_url !== runUrl(id) ||
      run.path !== '.github/workflows/ci.yml' || !safeId(run.run_attempt)) {
    throw new Error('GitHub connector returned a different workflow run.');
  }
  return run;
}

function validateOperation(operation) {
  if (!operation || operation.repository !== RELEASE_REPOSITORY) throw new Error('Invalid GitHub connector repository.');
  const allowed = operation.operation === 'api'
    ? ['operation', 'repository', 'method', 'path']
    : ['operation', 'repository', 'runId', 'artifactId', 'expectedDigest'];
  if (Object.keys(operation).some(key => !allowed.includes(key)) ||
      (operation.operation === 'api' ? operation.method !== 'GET' || !allowedApiPath(operation.path)
        : operation.operation !== 'download_artifact' || !safeId(operation.runId) || !safeId(operation.artifactId) ||
          !/^sha256:[a-f0-9]{64}$/u.test(operation.expectedDigest || ''))) {
    throw new Error('GitHub connector operation is outside the release read contract.');
  }
}

/** Fixed read operations; the caller uses its existing authorized GitHub connection. */
export function createConnectorGithubTransport({ request, pause = sleep, maxPolls = 540 } = {}) {
  if (typeof request !== 'function' || !Number.isSafeInteger(maxPolls) || maxPolls < 1 || maxPolls > 540) {
    throw new Error('A GitHub connector request function and bounded polling are required.');
  }
  const api = async endpoint => {
    if (!allowedApiPath(endpoint)) throw new Error('GitHub connector endpoint is outside the release read contract.');
    const data = await request({ operation: 'api', repository: RELEASE_REPOSITORY, method: 'GET', path: endpoint });
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid GitHub connector API response.');
    return data;
  };
  const readRun = async id => {
    if (!safeId(id)) throw new Error('Invalid workflow run ID.');
    return validateRunIdentity(await api(`${PREFIX}runs/${id}`), id);
  };
  return {
    name: 'connector',
    api,
    async listRuns(commit) {
      if (!/^[a-f0-9]{40}$/u.test(commit || '')) throw new Error('A full commit SHA is required.');
      // The authorized connector supports the repository-wide endpoint. Require
      // the complete bounded result before selecting the exact CI workflow path.
      const listed = await api(`${PREFIX}runs?branch=main&event=push&head_sha=${commit}&per_page=100`);
      if (!Array.isArray(listed.workflow_runs) || listed.workflow_runs.length > 100 ||
          !Number.isSafeInteger(listed.total_count) || listed.total_count !== listed.workflow_runs.length ||
          listed.workflow_runs.some(run => !run || typeof run.path !== 'string' || !run.path)) {
        throw new Error('Invalid GitHub connector workflow list.');
      }
      return listed.workflow_runs.filter(run => run.path === '.github/workflows/ci.yml').map(run => {
        validateRunIdentity(run, run.id);
        if (run.head_sha !== commit || run.head_branch !== 'main' || run.event !== 'push') {
          throw new Error('GitHub connector workflow list differs from the requested revision.');
        }
        return { databaseId: run.id, headSha: run.head_sha, url: run.html_url };
      });
    },
    async waitForRun(id) {
      for (let attempt = 0; attempt < maxPolls; attempt++) {
        const run = await readRun(id);
        if (run.status === 'completed') {
          if (run.conclusion !== 'success') throw new Error('The production workflow did not succeed.');
          return;
        }
        if (!['queued', 'in_progress', 'requested', 'waiting', 'pending'].includes(run.status)) {
          throw new Error('Unknown GitHub workflow status.');
        }
        if (attempt + 1 < maxPolls) await pause(10_000);
      }
      throw new Error('The production workflow did not complete within the bounded wait.');
    },
    async inspectRun(id) {
      const run = await readRun(id);
      const jobs = await api(`${PREFIX}runs/${id}/jobs?per_page=100&filter=latest`);
      if (!Array.isArray(jobs.jobs) || jobs.total_count !== jobs.jobs.length ||
          jobs.jobs.some(job => job.run_id !== id || job.head_sha !== run.head_sha)) {
        throw new Error('The complete jobs for the expected workflow run are required.');
      }
      return { databaseId: run.id, headSha: run.head_sha, url: run.html_url, attempt: run.run_attempt,
        event: run.event, headBranch: run.head_branch, status: run.status, conclusion: run.conclusion,
        startedAt: run.run_started_at, jobs: jobs.jobs };
    },
    async downloadArtifact({ runId, artifact, directory }) {
      if (!safeId(runId) || !safeId(artifact?.id) || !/^sha256:[a-f0-9]{64}$/u.test(artifact?.digest || '')) {
        throw new Error('The selected artifact identity and digest are required.');
      }
      const downloaded = await request({ operation: 'download_artifact', repository: RELEASE_REPOSITORY,
        runId, artifactId: artifact.id, expectedDigest: artifact.digest });
      return extractProductionArtifact({ archivePath: downloaded?.archivePath, expectedDigest: artifact.digest, directory });
    },
  };
}

/** Live request/response transport. No cached evidence or CLI impersonation is accepted. */
export function createJsonlGithubRequest({ input = process.stdin, output = process.stdout, timeoutMs = 180_000 } = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 600_000) throw new Error('Invalid connector response timeout.');
  const lines = createInterface({ input, crlfDelay: Infinity });
  const iterator = lines[Symbol.asyncIterator]();
  let sequence = 0;
  let pending = false;
  let closed = false;
  const close = () => { closed = true; lines.close(); };
  const request = async operation => {
    if (pending || closed) throw new Error('GitHub connector requests must be sequential and live.');
    validateOperation(operation);
    pending = true;
    const id = ++sequence;
    output.write(`${JSON.stringify({ type: 'github_request', protocol: RELEASE_CONNECTOR_PROTOCOL, id, ...operation })}\n`);
    let timer;
    try {
      const next = await Promise.race([iterator.next(), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('GitHub connector response timed out.')), timeoutMs);
      })]);
      if (next.done || next.value.length > 4 * 1024 * 1024) throw new Error('Missing or excessive GitHub connector response.');
      let response;
      try { response = JSON.parse(next.value); } catch { throw new Error('Invalid GitHub connector JSON response.'); }
      if (response?.protocol !== RELEASE_CONNECTOR_PROTOCOL || response.id !== id || typeof response.ok !== 'boolean') {
        throw new Error('GitHub connector response does not match the live request.');
      }
      if (!response.ok) throw new Error(`GitHub connector request failed: ${String(response.error || 'unknown error').slice(0, 1000)}`);
      return response.data;
    } catch (error) {
      close();
      throw error;
    } finally {
      clearTimeout(timer);
      pending = false;
    }
  };
  request.close = close;
  return request;
}

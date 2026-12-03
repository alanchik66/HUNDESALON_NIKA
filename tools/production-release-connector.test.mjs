import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { createConnectorGithubTransport, createJsonlGithubRequest, RELEASE_CONNECTOR_PROTOCOL } from './lib/production-release-connector.mjs';
import { RELEASE_REPOSITORY } from './lib/production-release-watch.mjs';

const COMMIT = 'a'.repeat(40);
const ID = 123456;
const PREFIX = `repos/${RELEASE_REPOSITORY}/actions/`;
const RUN_URL = `https://github.com/${RELEASE_REPOSITORY}/actions/runs/${ID}`;
const RUN = { id: ID, head_sha: COMMIT, html_url: RUN_URL, run_attempt: 2, head_branch: 'main', event: 'push',
  path: '.github/workflows/ci.yml', status: 'completed', conclusion: 'success', run_started_at: '2026-11-05T12:00:00Z' };
const SECURITY_RUN = { ...RUN, id: ID + 1, html_url: `https://github.com/${RELEASE_REPOSITORY}/actions/runs/${ID + 1}`,
  path: '.github/workflows/security.yml', name: 'CI' };
const LIST_PATH = `${PREFIX}runs?branch=main&event=push&head_sha=${COMMIT}&per_page=100`;
const operation = { operation: 'api', repository: RELEASE_REPOSITORY, method: 'GET', path: `${PREFIX}runs/${ID}` };

function channel(t, answer, options = {}) {
  const input = new PassThrough();
  const output = new PassThrough();
  const requests = [];
  const request = createJsonlGithubRequest({ input, output, timeoutMs: 2000, ...options });
  output.on('data', bytes => {
    const sent = JSON.parse(bytes.toString());
    requests.push(sent);
    answer?.(sent, input);
  });
  t.after(() => { request.close(); input.destroy(); output.destroy(); });
  return { request, requests, input };
}

test('JSONL uses explicit typed live requests and preserves raw REST data', async t => {
  const f = channel(t, (sent, input) => input.write(`${JSON.stringify({
    protocol: sent.protocol, id: sent.id, ok: true, data: RUN,
  })}\n`));
  assert.deepEqual(await f.request(operation), RUN);
  assert.deepEqual(await f.request(operation), RUN);
  assert.deepEqual(f.requests, [1, 2].map(id => ({ type: 'github_request', protocol: RELEASE_CONNECTOR_PROTOCOL, id, ...operation })));
});

test('wrong request IDs, protocol, unsuccessful or malformed responses close the channel', async t => {
  for (const response of [
    { protocol: RELEASE_CONNECTOR_PROTOCOL, id: 2, ok: true, data: RUN },
    { protocol: 'different-protocol', id: 1, ok: true, data: RUN },
    { protocol: RELEASE_CONNECTOR_PROTOCOL, id: 1, ok: 'true', data: RUN },
    { protocol: RELEASE_CONNECTOR_PROTOCOL, id: 1, ok: false, error: 'Permission denied' },
    '{invalid json',
  ]) {
    const f = channel(t, (_, input) => input.write(`${typeof response === 'string' ? response : JSON.stringify(response)}\n`));
    await assert.rejects(f.request(operation), /does not match|Permission denied|Invalid GitHub connector JSON/u);
    await assert.rejects(f.request(operation), /sequential and live/u);
    assert.equal(f.requests.length, 1);
  }
});

test('a missing or timed-out response cannot become release evidence', async t => {
  const ended = channel(t, (_, input) => input.end());
  await assert.rejects(ended.request(operation), /Missing or excessive/u);
  const timed = channel(t, null, { timeoutMs: 10 });
  await assert.rejects(timed.request(operation), /timed out/u);
  await assert.rejects(timed.request(operation), /sequential and live/u);
});

test('the wire rejects mutation, other repositories, arbitrary URLs and protocol field injection', async t => {
  const f = channel(t);
  for (const patch of [
    { method: 'POST' }, { repository: 'other/repository' }, { path: 'https://example.com/data' },
    { path: `${PREFIX}runs/${ID}/logs` }, { path: `${PREFIX}runs/${ID}?token=secret` },
    { operation: 'shell', command: 'gh auth token' }, { id: 5 }, { protocol: 'override' },
  ]) await assert.rejects(f.request({ ...operation, ...patch }), /repository|read contract/u);
  assert.equal(f.requests.length, 0);
});

test('the adapter normalizes only the requested CI revision and complete matching jobs', async () => {
  const calls = [];
  const jobs = [{ run_id: ID, head_sha: COMMIT, name: 'Validate and build', conclusion: 'success' }];
  const transport = createConnectorGithubTransport({ request: async request => {
    calls.push(request);
    if (request.path === LIST_PATH) return { total_count: 2, workflow_runs: [SECURITY_RUN, RUN] };
    if (request.path.endsWith('/jobs?per_page=100&filter=latest')) return { total_count: 1, jobs };
    return RUN;
  } });
  assert.equal(transport.name, 'connector');
  assert.deepEqual(await transport.listRuns(COMMIT), [{ databaseId: ID, headSha: COMMIT, url: RUN_URL }]);
  await transport.waitForRun(ID);
  assert.deepEqual(await transport.inspectRun(ID), { databaseId: ID, headSha: COMMIT, url: RUN_URL, attempt: 2,
    event: 'push', headBranch: 'main', status: 'completed', conclusion: 'success', startedAt: RUN.run_started_at, jobs });
  assert.ok(calls.every(request => request.operation === 'api' && request.repository === RELEASE_REPOSITORY && request.method === 'GET'));
  assert.equal(calls[0].path, LIST_PATH);
});

test('a Security run cannot substitute for CI even when its display name is CI', async () => {
  const transport = createConnectorGithubTransport({ request: async request => {
    assert.equal(request.path, LIST_PATH);
    return { total_count: 1, workflow_runs: [SECURITY_RUN] };
  } });
  assert.deepEqual(await transport.listRuns(COMMIT), []);
  const wrongRun = createConnectorGithubTransport({ request: async () => ({ ...RUN, path: SECURITY_RUN.path }) });
  await assert.rejects(wrongRun.inspectRun(ID), /different workflow run/u);
});

test('an incomplete, excessive or malformed repository-wide run collection fails closed', async () => {
  for (const listed of [
    { total_count: 2, workflow_runs: [RUN] },
    { total_count: 1, workflow_runs: [SECURITY_RUN, RUN] },
    { total_count: 101, workflow_runs: Array(101).fill(RUN) },
    { total_count: '1', workflow_runs: [RUN] },
    { total_count: 1, workflow_runs: [null] },
    { total_count: 1, workflow_runs: [{ ...RUN, path: null }] },
    { total_count: 1, workflow_runs: [{ ...RUN, path: '' }] },
    { total_count: 1, workflow_runs: {} },
  ]) {
    const transport = createConnectorGithubTransport({ request: async () => listed });
    await assert.rejects(transport.listRuns(COMMIT), /Invalid GitHub connector workflow list/u);
  }
});

test('the adapter rejects malformed or foreign CI identities and incomplete or foreign job lists', async () => {
  for (const patch of [{ id: ID + 1 }, { id: null }, { html_url: `${RUN_URL}/extra` },
    { html_url: `https://github.com/other/repository/actions/runs/${ID}` },
    { run_attempt: 0 }, { head_sha: 'b'.repeat(40) }, { head_branch: 'elsewhere' }, { event: 'workflow_dispatch' }]) {
    const transport = createConnectorGithubTransport({ request: async () => ({ total_count: 1, workflow_runs: [{ ...RUN, ...patch }] }) });
    await assert.rejects(transport.listRuns(COMMIT), /different workflow run|differs from the requested revision/u);
  }
  for (const jobs of [
    { total_count: 101, jobs: [] },
    { total_count: 1, jobs: [{ run_id: ID + 1, head_sha: COMMIT }] },
    { total_count: 1, jobs: [{ run_id: ID, head_sha: 'b'.repeat(40) }] },
  ]) {
    const transport = createConnectorGithubTransport({ request: async request => request.path.includes('/jobs?') ? jobs : RUN });
    await assert.rejects(transport.inspectRun(ID), /complete jobs/u);
  }
});

test('polling is bounded and fails on unsuccessful runs without a success fallback', async () => {
  const waits = [];
  let polls = 0;
  const transport = createConnectorGithubTransport({ request: async () => ({ ...RUN, status: ++polls === 2 ? 'completed' : 'queued' }),
    pause: async delay => waits.push(delay), maxPolls: 2 });
  await transport.waitForRun(ID);
  assert.deepEqual(waits, [10_000]);
  for (const patch of [{ conclusion: 'failure' }, { conclusion: 'cancelled' }, { status: 'unexpected' }, { status: 'in_progress' }]) {
    const failure = createConnectorGithubTransport({ request: async () => ({ ...RUN, ...patch }), pause: async () => {}, maxPolls: 2 });
    await assert.rejects(failure.waitForRun(ID), /did not succeed|Unknown GitHub workflow status|bounded wait/u);
  }
});

test('only exact read endpoints and artifact identities reach the authorized connection', async () => {
  let calls = 0;
  const transport = createConnectorGithubTransport({ request: async () => { calls++; return {}; } });
  for (const endpoint of [`${PREFIX}runs/0`, `${PREFIX}runs/9007199254740992`, `${PREFIX}runs/${ID}/attempts/0`,
    `${PREFIX}runs/${ID}/artifacts?per_page=100&page=2`, `repos/other/repo/actions/runs/${ID}`, `${PREFIX}../secrets`,
    `${PREFIX}workflows/ci.yml/runs?branch=main&event=push&head_sha=${COMMIT}&per_page=5`,
    `${LIST_PATH}&page=2`, LIST_PATH.replace('per_page=100', 'per_page=5')]) {
    await assert.rejects(transport.api(endpoint), /outside the release read contract/u);
  }
  for (const artifact of [{ id: 0, digest: `sha256:${'b'.repeat(64)}` }, { id: 5, digest: 'sha256:invalid' }]) {
    await assert.rejects(transport.downloadArtifact({ runId: ID, artifact, directory: '/unused' }), /identity and digest/u);
  }
  assert.equal(calls, 0);
});

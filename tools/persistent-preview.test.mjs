import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { createPreviewMonitor, probePreviewService, readLocalPreviewVersion, readPreviewSupervisorStatus } from './lib/persistent-preview.mjs';
import { readPreviewConfig, resolvePreviewSource } from './lib/preview-source.mjs';

const listen = handler => new Promise(resolve => {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1', () => resolve(server));
});

test('Preview control reads use the expected local paths and reject oversized responses', async t => {
  const requests = [];
  const status = { project: 'HUNDESALON_NIKA', role: 'persistent-preview' };
  let version = '20261205-local\n';
  const server = await listen((request, response) => {
    requests.push([request.method, request.url, request.headers['cache-control']]);
    response.end(request.url === '/status' ? JSON.stringify(status) : version);
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const port = server.address().port;
  assert.deepEqual(await readPreviewSupervisorStatus(port), status);
  assert.equal(await readLocalPreviewVersion(port), version.trim());
  assert.deepEqual(requests, [
    ['GET', '/status', 'no-store'],
    ['GET', '/config/deploy-asset-version.txt', 'no-store'],
  ]);
  version = 'a'.repeat(16_385);
  await assert.rejects(readLocalPreviewVersion(port), /oversized response/);
});

test('Local preview control refuses redirects without requesting their destination', async t => {
  let targetHits = 0;
  const target = await listen((request, response) => {
    targetHits++;
    response.end('{}');
  });
  t.after(() => new Promise(resolve => target.close(resolve)));
  const redirect = await listen((request, response) => {
    response.writeHead(302, { Location: `http://127.0.0.1:${target.address().port}/outside-control` }).end();
  });
  t.after(() => new Promise(resolve => redirect.close(resolve)));
  await assert.rejects(readPreviewSupervisorStatus(redirect.address().port), /HTTP 302/);
  await assert.rejects(readLocalPreviewVersion(redirect.address().port), /HTTP 302/);
  assert.equal(targetHits, 0);
});

test('Preview source accepts the root and a registered worktree without accepting arbitrary directories', async t => {
  const output = path.resolve(import.meta.dirname, '../output');
  await mkdir(output, { recursive: true });
  const workspace = await mkdtemp(path.join(output, 'preview-source-'));
  assert.equal(path.dirname(await realpath(workspace)), await realpath(output));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const root = path.join(workspace, 'repository');
  const worktree = path.join(root, 'worktree');
  const unrelated = path.join(root, 'unrelated');
  await mkdir(root);
  const git = (...args) => execFileSync('git', args, { cwd: root, windowsHide: true, stdio: 'pipe' });
  git('init', '--quiet', '--template=');
  git('-c', 'user.name=Preview Test', '-c', 'user.email=preview-test@example.com', '-c', 'commit.gpgsign=false',
    'commit', '--quiet', '--no-verify', '--allow-empty', '-m', 'Preview source test');
  git('worktree', 'add', '--quiet', '--detach', worktree, 'HEAD');
  await mkdir(unrelated);
  assert.deepEqual(await readPreviewConfig(root), {});
  assert.equal(await resolvePreviewSource(root), await realpath(root));
  assert.equal(await resolvePreviewSource(root, 'worktree'), await realpath(worktree));
  assert.equal(await resolvePreviewSource(root, worktree), await realpath(worktree));
  await assert.rejects(resolvePreviewSource(root, 'unrelated'), /worktree of this repository/);
  await assert.rejects(resolvePreviewSource(root, '..'), /inside the project directory/);
  const config = path.join(root, 'output/local-preview/persistent-config.json');
  await mkdir(path.dirname(config), { recursive: true });
  await writeFile(config, JSON.stringify({ sourceRoot: worktree }));
  assert.equal((await readPreviewConfig(root)).sourceRoot, worktree);
});

function harness() {
  const children = [];
  const ready = { pages: false, remote: false };
  const monitor = createPreviewMonitor({
    services: ['pages', 'remote'].map(name => ({ name, command: 'launcher', args: [name] })),
    launch: () => {
      const child = new EventEmitter();
      child.pid = children.length + 100;
      child.killCount = 0;
      child.kill = () => { child.killCount++; child.emit('close', 1); };
      children.push(child);
      return child;
    },
    probe: async service => ready[service.name],
  });
  return { children, ready, monitor };
}

test('existing healthy services are adopted without launching or owning their processes', async () => {
  const { monitor, ready, children } = harness();
  ready.pages = ready.remote = true;
  await monitor.check();
  await monitor.check();
  monitor.stop();
  assert.equal(children.length, 0);
  assert.ok(monitor.state().every(service => service.healthy && service.pid === null));
});

test('a crashed owned service restarts independently; repeated checks do not duplicate children', async () => {
  const { monitor, children, ready } = harness();
  ready.remote = true;
  await monitor.check();
  await monitor.check();
  assert.equal(children.length, 1);
  children[0].emit('close', 1);
  await monitor.check();
  assert.equal(children.length, 2);
  children[0].emit('close', 1);
  assert.equal(monitor.state()[0].pid, children[1].pid, 'a late event cannot detach a replacement');
});

test('a stalled owned service requires consecutive failures and is restarted as one tree', async () => {
  const { monitor, children, ready } = harness();
  ready.remote = true;
  await monitor.check();
  await monitor.check();
  ready.pages = true;
  await monitor.check();
  ready.pages = false;
  await monitor.check();
  await monitor.check();
  assert.equal(children[0].killCount, 0);
  await monitor.check();
  assert.equal(children[0].killCount, 1);
  await monitor.check();
  assert.equal(children.length, 2);
});

test('stop during a pending probe cannot start another child', async () => {
  let resolve;
  let spawned = 0;
  const monitor = createPreviewMonitor({ services: [{ name: 'pages' }], launch: () => { spawned++; }, probe: () => new Promise(done => { resolve = done; }) });
  const checking = monitor.check();
  monitor.stop();
  resolve(false);
  await checking;
  assert.equal(spawned, 0);
});

test('service probes reject HTML errors but preserve remote identity while Pages recovers', async () => {
  const pages = { name: 'pages', url: 'http://127.0.0.1:8796/ru/' };
  assert.equal(await probePreviewService(pages, { fetchImpl: async () => new Response('<title>HUNDESALON_NIKA</title>', { headers: { 'Content-Type': 'text/html' } }) }), true);
  assert.equal(await probePreviewService(pages, { fetchImpl: async () => new Response('<html>Other site</html>', { headers: { 'Content-Type': 'text/html' } }) }), false);
  assert.equal(await probePreviewService(pages, { fetchImpl: async () => new Response('failed', { status: 503 }) }), false);
  assert.equal(await probePreviewService(pages, { fetchImpl: async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }) }), false);
  const remote = { name: 'remote', url: 'http://127.0.0.1:5514/__preview_health' };
  const identity = { project: 'HUNDESALON_NIKA', role: 'remote-preview', supervised: true, publicReadOnly: true, emailProtected: false, backendReady: false };
  assert.equal(await probePreviewService(remote, { fetchImpl: async () => Response.json(identity, { status: 503 }) }), true);
  assert.equal(await probePreviewService(remote, { fetchImpl: async () => Response.json({ ...identity, publicReadOnly: false }) }), false);
  assert.equal(await probePreviewService(remote, { fetchImpl: async () => Response.json({ ...identity, emailProtected: true }) }), false);
  assert.equal(await probePreviewService(remote, { fetchImpl: async () => Response.json({ project: 'another' }) }), false);
});

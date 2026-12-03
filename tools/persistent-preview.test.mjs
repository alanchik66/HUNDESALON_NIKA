import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createPreviewMonitor, probePreviewService } from './lib/persistent-preview.mjs';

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

import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createPreviewMonitor, probePreviewService } from './lib/persistent-preview.mjs';
import { createPreviewBuildSync } from './lib/preview-build-sync.mjs';
import { readPreviewConfig, resolvePreviewSource } from './lib/preview-source.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'output/local-preview');
const config = await readPreviewConfig(root);
const sourceRoot = await resolvePreviewSource(root, config.sourceRoot);
const launcher = path.join(root, 'tools/lib/local-preview-launch.py');
const log = event => appendFile(path.join(output, 'persistent.lifecycle.jsonl'), JSON.stringify({ time: new Date().toISOString(), ...event }) + '\n');
const journal = event => { void log(event).catch(() => {}); };
const sync = await createPreviewBuildSync({ root: sourceRoot, output, journal });
const localOrigin = 'http://127.0.0.1:8796';
const monitor = createPreviewMonitor({
  services: [
    { name: 'pages', url: `${localOrigin}/ru/` },
    { name: 'remote', url: 'http://127.0.0.1:5514/__preview_health' },
  ].map(service => ({
    ...service, command: config.python,
    args: ['-I', launcher, service.name, process.execPath],
    options: { cwd: root, windowsHide: true, stdio: 'ignore', env: { ...process.env, PREVIEW_SITE_ORIGIN: localOrigin } },
  })),
  probe: probePreviewService,
  journal,
  // Migrations and the first Pages compilation can take more than a minute.
  maxFailures: 30,
});
const snapshot = () => ({ project: 'HUNDESALON_NIKA', role: 'persistent-preview', mode: 'local-only', root, sourceRoot, supervisorPid: process.pid, parentPid: process.ppid, services: monitor.state(), buildSync: sync.state(), updatedAt: new Date().toISOString() });
const control = createServer((request, response) => {
  if (request.method !== 'GET' || request.url !== '/status') { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(snapshot()));
});
try {
  await new Promise((resolve, reject) => { control.once('error', reject); control.listen(5515, '127.0.0.1', resolve); });
} catch (error) {
  if (error.code === 'EADDRINUSE') {
    const response = await fetch('http://127.0.0.1:5515/status', { signal: AbortSignal.timeout(2000) }).catch(() => null);
    const existing = response?.ok ? await response.json().catch(() => null) : null;
    if (existing?.project === 'HUNDESALON_NIKA' && existing.role === 'persistent-preview' && existing.root === root) process.exit(23);
  }
  throw error;
}
await mkdir(output, { recursive: true });
await log({ event: 'supervisor-started', pid: process.pid });
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { stopping = true; monitor.stop(); sync.stop(); control.close(); });
while (!stopping) {
  const next = await readPreviewConfig(root).catch(() => config);
  if (next.sourceRoot !== config.sourceRoot) {
    sync.stop();
    if (sync.isIdle()) {
      monitor.stop();
      control.close();
      process.exitCode = 1; // The owned Startup launcher restarts with the selected source.
      break;
    }
  }
  await monitor.check();
  void sync.check();
  await writeFile(path.join(output, 'persistent-state.json'), JSON.stringify(snapshot(), null, 2));
  await new Promise(resolve => setTimeout(resolve, 3000));
}

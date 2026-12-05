import { spawn } from 'node:child_process';
import { get } from 'node:http';

function readPreviewLoopback(port, pathname, timeout) {
  return new Promise((resolve, reject) => {
    // This control channel connects directly to IPv4 loopback. Node HTTP does not follow redirects.
    const request = get({
      hostname: '127.0.0.1', family: 4, port, path: pathname, agent: false,
      headers: { 'Cache-Control': 'no-store' }, signal: AbortSignal.timeout(timeout),
    }, async response => {
      try {
        if (response.statusCode !== 200) {
          throw new Error(`Local preview returned HTTP ${response.statusCode} for ${pathname}.`);
        }
        const chunks = [];
        let bytes = 0;
        for await (const chunk of response) {
          bytes += chunk.length;
          if (bytes > 16_384) throw new Error(`Local preview returned an oversized response for ${pathname}.`);
          chunks.push(chunk);
        }
        resolve(Buffer.concat(chunks).toString('utf8'));
      } catch (error) {
        response.destroy();
        reject(error);
      }
    });
    request.once('error', reject);
  });
}

export async function readPreviewSupervisorStatus(port = 5515) {
  return JSON.parse(await readPreviewLoopback(port, '/status', 2000));
}

export async function readLocalPreviewVersion(port = 8796) {
  return (await readPreviewLoopback(port, '/config/deploy-asset-version.txt', 6000)).trim();
}

// A service discovered on a port is adopted, never killed. Only child handles
// created by this monitor may be restarted; the Windows job owns their trees.
export function createPreviewMonitor({ services, launch = spawn, probe, journal = () => {}, maxFailures = 3 }) {
  let stopping = false;
  const entries = services.map(service => ({ ...service, child: null, healthy: false, failures: 0 }));
  const state = () => entries.map(({ name, child, healthy }) => ({ name, pid: child?.pid || null, healthy }));
  const start = service => {
    try {
      const child = launch(service.command, service.args, service.options);
      service.child = child;
      service.failures = 0;
      journal({ event: 'started', service: service.name, pid: child.pid || null });
      child.once('error', error => journal({ event: 'spawn-error', service: service.name, code: error.code }));
      child.once('close', code => {
        if (service.child !== child) return;
        service.child = null;
        service.healthy = false;
        journal({ event: 'exited', service: service.name, code });
      });
    } catch (error) {
      journal({ event: 'spawn-error', service: service.name, code: error.code });
    }
  };
  const check = async () => {
    for (const service of entries) {
      service.healthy = await probe(service).catch(() => false);
      if (stopping) return;
      if (service.healthy) { service.failures = 0; continue; }
      if (!service.child) start(service);
      else if (++service.failures >= maxFailures) {
        journal({ event: 'restart', service: service.name, pid: service.child.pid });
        service.child.kill();
        service.failures = 0;
      }
    }
  };
  const stop = () => {
    stopping = true;
    for (const service of entries) service.child?.kill();
  };
  return { check, state, stop };
}

export async function probePreviewService(service, { fetchImpl = fetch } = {}) {
  const response = await fetchImpl(service.url, { redirect: 'error', signal: AbortSignal.timeout(4000) });
  if (service.name === 'pages') {
    if (!response.ok || !/text\/html/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel();
      return false;
    }
    const reader = response.body?.getReader();
    if (!reader) return false;
    let head = '';
    try {
      const decoder = new TextDecoder();
      while (head.length < 16384) {
        const { done, value } = await reader.read();
        if (done) break;
        head += decoder.decode(value.subarray(0, 16384 - head.length), { stream: true });
        if (/HUNDESALON[\s_-]*NIKA/i.test(head)) return true;
      }
      return false;
    } finally {
      await reader.cancel();
      reader.releaseLock();
    }
  }
  const health = await response.json();
  return health?.project === 'HUNDESALON_NIKA' && health.role === 'remote-preview' && health.supervised === true &&
    health.publicReadOnly === true && health.emailProtected === false;
}

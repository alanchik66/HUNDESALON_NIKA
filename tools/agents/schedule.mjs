import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { interval, owner, project } from './project.mjs';
import { snapshot } from './snapshots.mjs';
import { allowSnapshot } from './policy.mjs';

export function schedule(p, lease) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), lease.id, String(lease.since)], {
    cwd: p.root, detached: true, stdio: 'ignore', windowsHide: true,
  });
  child.unref();
}

// A session that ends, expires or is replaced cannot keep its timer running.
// Re-read the lease on every tick, including after laptop sleep.
export function monitor(p, id, since, save = snapshot) {
  let next = since + interval;
  return function tick(now) {
    const current = owner(p, now);
    if (!current || current.id !== id || current.since !== since) return false;
    if (now >= next) {
      next = now + interval;
      let status;
      try {
        status = save(p.root, allowSnapshot);
      } catch {
        status = { error: true };
      }
      const temp = p.lease + '.' + randomUUID();
      writeFileSync(temp, JSON.stringify({ at: new Date(now), ...status }), { flag: 'wx', mode: 0o600 });
      renameSync(temp, p.lease + '.status');
    }
    return true;
  };
}

if (import.meta.main) {
  const tick = monitor(project(), process.argv[2], Number(process.argv[3]));
  const timer = setInterval(() => {
    if (!tick(Date.now())) clearInterval(timer);
  }, 30_000);
}

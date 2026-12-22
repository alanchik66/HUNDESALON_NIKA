import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { project, pulse, releaseExited } from './project.mjs';
import { snapshot } from './snapshots.mjs';
import { allowSnapshot } from './policy.mjs';

function launch(p, ...args) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...args], {
    cwd: p.root, detached: true, stdio: 'ignore', windowsHide: true,
  });
  child.unref();
}

export function schedule(p, lease) {
  launch(p, lease.id, String(lease.timer), lease.host ?? '');
}

// SessionEnd has a short deadline. Git work must not hold up the hook or the lease.
export function finishSession(p) {
  launch(p, '--finish');
}

function saveStatus(p, save, now, reason) {
  let result;
  try {
    result = save(p.root, allowSnapshot);
  } catch {
    result = { error: true };
  }
  const temp = p.lease + '.' + randomUUID();
  writeFileSync(temp, JSON.stringify({ at: new Date(now), reason, ...result }), { flag: 'wx', mode: 0o600 });
  renameSync(temp, p.lease + (reason ? '.end' : '.status'));
}

// Signal 0 probes existence only. Access errors are not evidence of termination.
export function hostExited(host, probe = process.kill) {
  if (!host) return false;
  const pid = Number(host.split(':')[0]);
  if (!Number.isSafeInteger(pid) || pid <= 0 || pid > 0x7fffffff) return false;
  try {
    probe(pid, 0);
    return false;
  } catch (error) {
    return error.code === 'ESRCH';
  }
}

export function checkExit(p, id, timer, host, exited = hostExited, save = snapshot) {
  if (!exited(host)) return false;
  if (releaseExited(p, id, timer, host)) saveStatus(p, save, Date.now(), 'process-exit');
  return true;
}

// A session that ends, expires or is replaced cannot keep its timer running.
// Re-read the lease on every tick, including after laptop sleep.
export function monitor(p, id, timer, save = snapshot) {
  return function tick(now) {
    const current = pulse(p, id, timer, now);
    if (!current) return false;
    if (current.due) saveStatus(p, save, now);
    return true;
  };
}

if (import.meta.main) {
  const p = project();
  if (process.argv[2] === '--finish') {
    saveStatus(p, snapshot, Date.now(), 'SessionEnd');
    process.exit(0);
  }
  const [, , id, generation, host] = process.argv;
  const started = Number(generation);
  const tick = monitor(p, id, started);
  if (!tick(Date.now())) process.exit(0);
  const timer = setInterval(() => {
    if (!tick(Date.now())) clearInterval(timer);
  }, 30_000);
  if (host) {
    const watch = setInterval(() => {
      if (checkExit(p, id, started, host)) {
        clearInterval(timer);
        clearInterval(watch);
      }
    }, 1000);
    watch.unref();
  }
}

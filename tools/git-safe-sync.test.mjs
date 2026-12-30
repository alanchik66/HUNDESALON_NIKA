import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const sync = fileURLToPath(new URL('./git-safe-sync.ps1', import.meta.url));
const windows = process.platform === 'win32';

function run(exe, args, expected = 0, env = process.env) {
  const result = spawnSync(exe, args, { encoding: 'utf8', windowsHide: true, env });
  assert.ifError(result.error);
  assert.equal(result.status, expected, result.stderr || result.stdout);
  return result.stdout.trim();
}
function fixture(t) {
  const base = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(base, 'nika-safe-sync-test-'));
  t.after(() => {
    assert.equal(path.dirname(root), base);
    assert.ok(path.basename(root).startsWith('nika-safe-sync-test-'));
    fs.rmSync(root, { force: true, recursive: true, maxRetries: 3 });
  });
  const dir = (name) => path.join(root, name);
  const remote = dir('origin.git');
  const normalRemote = remote.replaceAll('\\', '/');
  const publisher = dir('publisher');
  const local = dir('checkout');
  const log = dir('state');
  fs.mkdirSync(log);
  const git = (where, ...args) => run('git', ['-C', where, ...args]);
  const write = (where, name, data) => fs.writeFileSync(path.join(where, name), data, 'utf8');
  function commit(where, name, body) {
    write(where, name, body);
    git(where, 'add', '--', name);
    git(where, 'commit', '-m', 'fixture change');
    return git(where, 'rev-parse', 'HEAD');
  }
  function clone() {
    git(root, 'clone', '--branch', 'main', normalRemote, local);
    git(local, 'config', 'user.name', 'Fixture');
    git(local, 'config', 'user.email', 'fixture@example.invalid');
  }
  git(root, 'init', '--bare', '--initial-branch=main', remote);
  git(root, 'init', '--initial-branch=main', publisher);
  git(publisher, 'config', 'user.name', 'Fixture');
  git(publisher, 'config', 'user.email', 'fixture@example.invalid');
  git(publisher, 'remote', 'add', 'origin', normalRemote);
  commit(publisher, '.gitignore', '!ignored.local\n*.local\n');
  git(publisher, 'push', '-u', 'origin', 'main');
  clone();
  const head = () => git(local, 'rev-parse', 'HEAD');
  // Only the synthetic local task gets an isolated environment. The installed
  // runner must still refuse caller-supplied Git configuration.
  const taskEnv = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^GIT(?:_|HUB_)/i.test(name)));
  const invoke = (result, code = 0, args = [], overrides = {}) => {
    const stdout = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', sync,
      '-Repository', local, '-ExpectedOrigin', normalRemote, '-StateDirectory', log, ...args], code,
    { ...taskEnv, ...overrides });
    const parsed = JSON.parse(stdout);
    assert.equal(parsed.result, result);
    if (result === 'failed') {
      assert.equal(parsed.phase, 'validate');
      assert.deepEqual(fs.readdirSync(log), []);
      return parsed;
    }
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(log, 'last-run.json'), 'utf8')), parsed);
    assert.deepEqual(fs.readdirSync(log), ['last-run.json']);
    return parsed;
  };
  return { remote, publisher, local, git, write, commit, head, invoke };
}

test('Windows safe sync refuses injected Git configuration before fetching', { skip: !windows }, (t) => {
  const f = fixture(t);
  const initial = f.head();
  const record = f.invoke('failed', 1, [], { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'user.name', GIT_CONFIG_VALUE_0: 'Fixture' });
  assert.equal(record.upstream, null);
  assert.equal(f.head(), initial);
});

test('Windows safe sync fast-forwards exact main and keeps ignored files', { skip: !windows }, (t) => {
  const f = fixture(t);
  const base = f.head();
  f.write(f.local, 'scratch.local', 'keep me');
  const desired = f.commit(f.publisher, 'index.html', 'updated');
  f.git(f.publisher, 'push', 'origin', 'main');
  f.invoke('eligible', 0, ['-InspectOnly']);
  assert.equal(f.head(), base);
  const applied = f.invoke('fast_forwarded');
  assert.equal(applied.before, base);
  assert.equal(applied.after, desired);
  assert.equal(f.head(), desired);
  assert.equal(fs.readFileSync(path.join(f.local, 'scratch.local'), 'utf8'), 'keep me');
  f.invoke('up_to_date');
});

test('Windows safe sync preserves dirty, divergent, detached and index-overridden work', { skip: !windows }, (t) => {
  const f = fixture(t);
  const base = f.head();
  f.write(f.local, 'index.html', 'original scratch');
  const desired = f.commit(f.publisher, 'index.html', 'updated');
  f.git(f.publisher, 'push', 'origin', 'main');
  f.invoke('skipped_dirty');
  assert.equal(f.head(), base);
  assert.equal(fs.readFileSync(path.join(f.local, 'index.html'), 'utf8'), 'original scratch');
  f.git(f.local, 'add', 'index.html');
  f.invoke('skipped_dirty');
  const work = f.commit(f.local, 'index.html', 'local edit');
  f.invoke('skipped_diverged');
  assert.equal(f.head(), work);
  f.git(f.local, 'switch', '-c', 'feature');
  f.invoke('skipped_other_branch');
  f.git(f.local, 'switch', '--detach');
  f.invoke('skipped_detached');
  f.git(f.local, 'switch', 'main');
  f.git(f.local, 'update-index', '--skip-worktree', 'index.html');
  f.invoke('skipped_index_overrides');
  assert.notEqual(f.head(), desired);
});

test('Windows safe sync keeps ignored collisions and detects repeated remote rewrites', { skip: !windows }, (t) => {
  const f = fixture(t);
  const base = f.head();
  f.write(f.local, 'conflict.local', 'do not overwrite');
  f.write(f.publisher, 'conflict.local', 'tracked upstream');
  f.git(f.publisher, 'add', '-f', 'conflict.local');
  f.git(f.publisher, 'commit', '-m', 'fixture ignored collision');
  f.git(f.publisher, 'push', 'origin', 'main');
  const oldRemote = f.git(f.publisher, 'rev-parse', 'HEAD');
  f.invoke('skipped_merge_refused', 2);
  assert.equal(f.head(), base);
  assert.equal(fs.readFileSync(path.join(f.local, 'conflict.local'), 'utf8'), 'do not overwrite');
  f.git(f.remote, 'update-ref', 'refs/heads/main', base);
  f.invoke('skipped_remote_rewritten');
  f.invoke('skipped_remote_rewritten');
  assert.equal(f.git(f.local, 'rev-parse', 'origin/main'), oldRemote);
});

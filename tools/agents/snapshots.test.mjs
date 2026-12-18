import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { restore, snapshot } from './snapshots.mjs';

const allow = (path, data) => !path.includes('private') && !data?.includes('DENIED');

function project(t) {
  const temp = mkdtempSync(join(tmpdir(), 'nika-snapshot-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, 'project');
  mkdirSync(join(root, 'src'), { recursive: true });
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, env, stdio: 'pipe' })
      .toString()
      .trimEnd();
  const write = (file, data) => writeFileSync(join(root, file), data);
  git('init', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  git('config', 'commit.gpgsign', 'false');
  write('src/пример 1.js', 'initial');
  write('private.txt', 'initial');
  write('index.html', 'initial');
  git('add', '.');
  git('-c', 'user.name=Nika', '-c', 'user.email=nika@localhost', 'commit', '-m', 'base');
  return { temp, root, git, write };
}

test('Хранит рабочие версии, не меняет индекс, HEAD и файлы, не создаёт дубликатов', t => {
  const { root, git, write } = project(t);
  const allowAll = () => true;
  const first = snapshot(root, allowAll);
  assert.equal(first.sha, null);
  const file = 'src/пример 1.js';
  write(file, 'staged');
  write('new.mjs', 'tracked');
  git('add', file, 'new.mjs');
  write(file, 'v1\r\n');
  write('untracked.js', 'local');
  const head = git('rev-parse', 'HEAD');
  const index = readFileSync(join(root, '.git/index'));
  const v1 = snapshot(root, allowAll);
  assert.equal(v1.ref, first.ref);
  assert.equal(v1.count, 2);
  assert.equal(v1.created, true);
  assert.deepEqual(snapshot(root, allowAll), { ...v1, created: false });
  assert.equal(git('ls-tree', '-r', '-z', '--name-only', v1.ref), 'new.mjs\0' + file + '\0');
  write(file, 'v2');
  const v2 = snapshot(root, allowAll);
  assert.equal(git('rev-parse', v2.ref + '~1'), v1.sha);
  assert.equal(git('show', v2.ref + ':' + file), 'v2');
  const restored = restore(root, v2.ref + '~1', file, 'recovered.txt');
  assert.equal(readFileSync(restored.destination, 'utf8'), 'v1\r\n');
  assert.throws(() => restore(root, v2.ref, file, file), { code: 'EEXIST' });
  assert.throws(() => restore(root, v2.ref, file, '.git/description.new'));
  assert.throws(() => restore(root, 'HEAD', file, 'bad.txt'));
  assert.throws(() => restore(root, v2.ref, '../index.html', 'bad.txt'));
  assert.equal(readFileSync(join(root, file), 'utf8'), 'v2');
  assert.deepEqual(readFileSync(join(root, '.git/index')), index);
  assert.equal(git('rev-parse', 'HEAD'), head);
  assert.equal(git('show', ':' + file), 'staged');
  assert.equal(git('branch', '--show-current'), 'main');
});

test('Отсеивает запрещённые пути и данные до записи объектов, не запускает фильтры', t => {
  const { root, git, write } = project(t);
  write('private.txt', 'private content');
  write('index.html', 'DENIED');
  write('src/пример 1.js', 'ok');
  write('.gitattributes', '*.js filter=unexpected\n');
  git('config', 'filter.unexpected.clean', 'exit 1');
  git('config', 'filter.unexpected.required', 'true');
  const current = snapshot(root, (file, bytes) => {
    if (file === 'private.txt') assert.equal(bytes, undefined);
    return allow(file, bytes);
  });
  assert.equal(current.count, 1);
  assert.equal(git('ls-tree', '-r', '-z', '--name-only', current.ref), 'src/пример 1.js\0');
  for (const file of ['index.html', 'private.txt']) {
    const oid = git('hash-object', '--no-filters', file);
    assert.throws(() => git('cat-file', '-e', oid));
  }
  write('index.html', Buffer.alloc(2 * 1024 * 1024 + 1, 65));
  write('src/пример 1.js', Buffer.from([1, 0, 2]));
  assert.equal(snapshot(root, allow).count, 0);
  write('src/пример 1.js', Buffer.from([255, 254, 253]));
  assert.equal(snapshot(root, allow).count, 0);
});

test('Исключает ссылки, в том числе подмену каталога, и проверяет корень', t => {
  const { root } = project(t);
  assert.throws(() => snapshot(join(root, 'src'), allow));
  renameSync(join(root, 'src'), join(root, 'renamed'));
  writeFileSync(join(root, 'renamed/пример 1.js'), 'private');
  symlinkSync(join(root, 'renamed'), join(root, 'src'), 'junction');
  renameSync(join(root, 'index.html'), join(root, 'local.txt'));
  if (process.platform !== 'win32') {
    symlinkSync(join(root, 'renamed/пример 1.js'), join(root, 'index.html'));
  } else {
    linkSync(join(root, 'renamed/пример 1.js'), join(root, 'index.html'));
  }
  assert.equal(snapshot(root, allow).sha, null);
});

test('Разделяет ветки и связанные рабочие копии', t => {
  const { root, temp, git, write } = project(t);
  write('index.html', 'main change');
  const main = snapshot(root, allow);
  git('switch', '-c', 'test/topic');
  const topic = snapshot(root, allow);
  assert.notEqual(topic.ref, main.ref);
  const other = join(temp, 'other');
  git('worktree', 'add', '--detach', other);
  writeFileSync(join(other, 'index.html'), 'detached');
  const linked = snapshot(other, allow);
  assert.notEqual(linked.ref, main.ref);
  assert.notEqual(linked.ref, topic.ref);
  assert.equal(git('show', main.ref + ':index.html'), 'main change');
  assert.equal(git('show', linked.ref + ':index.html'), 'detached');
});

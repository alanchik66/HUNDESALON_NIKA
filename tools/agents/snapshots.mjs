import { isUtf8 } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';

const maxBytes = 2 * 1024 * 1024;
const prefix = 'refs/nika/snapshots/';

// Даже в частичной копии не скачиваем объекты и не наследуем пути к чужому индексу.
function repository(root) {
  const cwd = realpathSync(root);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  Object.assign(env, {
    GIT_AUTHOR_NAME: 'Nika',
    GIT_AUTHOR_EMAIL: 'nika@localhost',
    GIT_COMMITTER_NAME: 'Nika',
    GIT_COMMITTER_EMAIL: 'nika@localhost',
    GIT_ALLOW_PROTOCOL: '',
    GIT_NO_LAZY_FETCH: '1',
    GIT_OPTIONAL_LOCKS: '0',
  });
  const options = ['--no-replace-objects', '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false'];
  const run = (args, input) =>
    execFileSync('git', [...options, ...args], {
      cwd,
      env,
      input,
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
      stdio: 'pipe',
    });
  const git = (...args) => run(args).toString().trimEnd();
  if (git('rev-parse', '--is-inside-work-tree', '--show-prefix') !== 'true') {
    throw new Error('Для снимков требуется корень рабочей копии Git.');
  }
  return { cwd, run, git };
}

function safePath(file) {
  return (
    typeof file === 'string' &&
    !/[\p{Cc}\\:\uFFFD]/u.test(file) &&
    file.split('/').every(part => part && !/^\.{1,2}$|^\.git[. ]*$/i.test(part))
  );
}

// Исключаем ссылки и повторно проверяем идентичность файла после открытия.
function readTracked(cwd, file) {
  let path = cwd;
  let fd;
  try {
    const parts = file.split('/');
    const name = parts.pop();
    for (const part of parts) {
      path = join(path, part);
      if (!lstatSync(path).isDirectory()) return;
    }
    path = join(path, name);
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxBytes) return;
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const current = fstatSync(fd);
    if (stat.dev !== current.dev || stat.ino !== current.ino || !current.isFile() || current.size > maxBytes) return;
    const buffer = Buffer.alloc(current.size + 1);
    if (readSync(fd, buffer) === current.size && fstatSync(fd).mtimeMs === current.mtimeMs) {
      return buffer.subarray(0, current.size);
    }
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) throw error;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// В отдельное дерево попадают лишь проверенные изменения. Индекс и фильтры Git не нужны.
function writeTree(run, entries) {
  const dirs = new Map();
  const records = [];
  for (const { file, mode, oid } of entries) {
    const sep = file.indexOf('/');
    if (sep < 0) {
      records.push(`${mode} blob ${oid}\t${file}\0`);
    } else {
      const dir = file.slice(0, sep);
      if (!dirs.has(dir)) dirs.set(dir, []);
      dirs.get(dir).push({ file: file.slice(sep + 1), mode, oid });
    }
  }
  for (const [dir, children] of dirs) {
    records.push(`040000 tree ${writeTree(run, children)}\t${dir}\0`);
  }
  return run(['mktree', '-z'], records.join('')).toString().trim();
}

export function snapshot(root, allow) {
  const { cwd, run, git } = repository(root);
  const head = git('rev-parse', '--verify', 'HEAD');
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const id = createHash('sha256').update(cwd + '\0' + branch).digest('hex').slice(0, 24);
  const ref = prefix + id;
  const previous = git('for-each-ref', '--format=%(objectname)', ref);
  const baseline = new Map();
  for (const row of git('ls-tree', '-r', '-z', head).split('\0')) {
    const match = /^100(?:644|755) blob (\w+)\t(.+)$/u.exec(row);
    if (match) baseline.set(match[2], match[1]);
  }

  const entries = [];
  for (const row of git('ls-files', '--stage', '-z').split('\0')) {
    const match = /^(100(?:644|755)) \w+ 0\t(.+)$/u.exec(row);
    if (!match) continue;
    const [, mode, file] = match;
    if (!safePath(file) || allow(file) !== true) continue;
    const data = readTracked(cwd, file);
    if (!data || data.includes(0) || !isUtf8(data)) continue;
    const hash = createHash(head.length === 64 ? 'sha256' : 'sha1');
    const oid = hash.update(`blob ${data.length}\0`).update(data).digest('hex');
    if (oid === baseline.get(file) || allow(file, data) !== true) continue;
    const stored = run(['hash-object', '-w', '--no-filters', '--stdin'], data).toString().trim();
    if (stored !== oid) throw new Error('Данные изменились во время проверки снимка.');
    entries.push({ file, mode, oid });
  }

  const count = entries.length;
  const unchanged = { ref, sha: previous || null, created: false, count };
  if (!count) return unchanged;
  const tree = writeTree(run, entries);
  if (previous && git('rev-parse', previous + '^{tree}') === tree) return unchanged;
  if (head !== git('rev-parse', 'HEAD') || branch !== git('rev-parse', '--abbrev-ref', 'HEAD')) {
    throw new Error('Во время создания снимка изменилась ветка или версия проекта.');
  }
  const parents = previous ? ['-p', previous] : [];
  const sha = git('commit-tree', tree, ...parents, '-m', 'Nika · ' + head);
  git('update-ref', '--no-deref', ref, sha, previous || '0'.repeat(head.length));
  return { ref, sha, created: true, count };
}

export function restore(root, ref, file, destination) {
  if (!/^refs\/nika\/snapshots\/[a-f0-9]{24}(?:~\d{1,8})?$/.test(ref) || !safePath(file)) {
    throw new Error('Укажите ссылку на локальный снимок Nika и относительный путь файла.');
  }
  const { run } = repository(root);
  const content = run(['cat-file', 'blob', ref + ':' + file]);
  const requested = resolve(root, destination);
  const output = join(realpathSync(dirname(requested)), basename(requested));
  if (!safePath(basename(output)) || output.split(sep).some(part => /^\.git[. ]*$/i.test(part))) {
    throw new Error('Восстанавливайте файл за пределами служебных каталогов Git.');
  }
  writeFileSync(output, content, { flag: 'wx', mode: 0o600 });
  return { ref, file, destination: output, bytes: content.length };
}

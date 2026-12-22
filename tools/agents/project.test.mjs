import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { COPY_ENTRIES } from '../lib/production-build-inputs.mjs';
import { isPublicPath } from '../lib/static-test-server.mjs';
import { claim, context, interval, log, owner, project, workspace } from './project.mjs';
import { handle } from './events.mjs';
import { checkExit, hostExited, monitor } from './schedule.mjs';
import { setup } from './setup.mjs';
import { restore } from './snapshots.mjs';
import { validState } from './policy.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const bank = name => join('memory-bank', name + '.md');

function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), 'nika-agents-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const cwd = join(temp, 'project');
  mkdirSync(cwd);
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe' });
  git('init', '-b', 'main');
  mkdirSync(join(cwd, 'memory-bank'));
  for (const name of ['STATE', 'GLOSSARY', 'HISTORY']) cpSync(join(root, bank(name)), join(cwd, bank(name)));
  cpSync(join(root, 'tools/agents'), join(cwd, 'tools/agents'), { recursive: true });
  writeFileSync(join(cwd, '.gitignore'), 'AGENTS.md\n.codex/*\n');
  writeFileSync(join(cwd, 'site.js'), 'one');
  git('add', '.');
  git('-c', 'user.name=Nika', '-c', 'user.email=nika@localhost', '-c', 'commit.gpgsign=false', 'commit', '-m', 'base');
  return project(cwd);
}

test('Сводка и словарь проходят лимиты. Журнал состоит из кратких датированных строк', () => {
  for (const name of ['STATE', 'GLOSSARY']) {
    assert.ok(validState(readFileSync(join(root, bank(name)), 'utf8')));
  }
  const lines = readFileSync(join(root, bank('HISTORY')), 'utf8').trim().split(/\r?\n/).slice(2);
  assert.ok(lines.length > 0);
  for (const line of lines) {
    assert.match(line, /^- \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z · [\w.-]+ · [\w./-]+ · .{1,400}$/u);
  }
});

test('Сайт и предпросмотр не раздают инструкции, журнал, настройки и скрипты', () => {
  for (const file of ['AGENTS.md', '.codex/hooks.json', bank('STATE'), bank('GLOSSARY'), bank('HISTORY'),
    'tools/agents/cli.mjs', 'docs/agents.md', '.git/nika/HISTORY.md']) {
    assert.equal(isPublicPath(join(...file.split('/'))), false);
    assert.ok(!COPY_ENTRIES.some(entry => file === entry || file.startsWith(entry + '/')));
  }
  const scripts = JSON.parse(readFileSync(join(root, 'package.json'))).scripts;
  assert.match(scripts.validate, /run test:agents/);
  assert.match(scripts['qa:max'], /npm run validate/);
});

test('После аварийного выхода писателя следующий процесс восстанавливает доступ без потери журнала', t => {
  const p = fixture(t);
  log(p, 'До сбоя');
  // Stop during JSON serialization inside claim(), before the finally blocks run.
  const code = `import { claim, project } from './tools/agents/project.mjs';
    claim(project(), 'interrupted', 'start', Date.now(), { toJSON() { process.exit(42); } });`;
  const options = { cwd: p.root, windowsHide: true, stdio: 'pipe', timeout: 20000 };
  assert.throws(() => execFileSync(process.execPath, ['--input-type=module', '-e', code], options),
    error => error.status === 42);
  const file = join(p.local, 'write.lock');
  assert.ok(existsSync(file));
  assert.equal(owner(p), null);
  execFileSync(process.execPath, ['tools/agents/cli.mjs', 'log', 'После сбоя'], options);
  assert.equal(existsSync(file), false);
  const lines = readFileSync(join(p.local, 'HISTORY.md'), 'utf8').trim().split(/\r?\n/);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /До сбоя$/);
  assert.match(lines[1], /После сбоя$/);
});

test('Занятая база исключает повторный захват и запись до освобождения владельцем', t => {
  const p = fixture(t);
  const db = new DatabaseSync(join(p.local, 'writer.sqlite'));
  try {
    db.exec('BEGIN IMMEDIATE');
    assert.throws(() => log(p, 'Вторая запись'), /database is locked/);
    assert.equal(existsSync(join(p.local, 'HISTORY.md')), false);
  } finally {
    db.close();
  }
  log(p, 'После освобождения');
  assert.match(readFileSync(join(p.local, 'HISTORY.md'), 'utf8'), /После освобождения/);
});

test('Блокировка старого обработчика остаётся нетронутой даже при истечении времени ожидания', t => {
  const p = fixture(t);
  const file = join(p.local, 'write.lock');
  writeFileSync(file, '', { flag: 'wx' });
  assert.throws(() => log(p, 'Конкурирующая запись'), /write\.lock/);
  assert.equal(readFileSync(file, 'utf8'), '');
  assert.equal(existsSync(join(p.local, 'HISTORY.md')), false);
});

test('Десять независимых процессов, у каждого двадцать записей без потерь и повторов', async t => {
  const p = fixture(t);
  const code = `import { log, project } from './tools/agents/project.mjs';
    const p = project();
    for (let i = 0; i < 20; i++) log(p, process.argv[1] + '/' + i, 'agent-' + process.argv[1]);`;
  await Promise.all(Array.from({ length: 10 }, (_, n) =>
    promisify(execFile)(process.execPath, ['--input-type=module', '-e', code, String(n)], { cwd: p.root })));
  const records = readFileSync(join(p.local, 'HISTORY.md'), 'utf8').trim().split('\n');
  assert.equal(records.length, 200);
  const expected = new Set(Array.from({ length: 200 }, (_, i) => Math.floor(i / 20) + '/' + (i % 20)));
  assert.deepEqual(new Set(records.map(line => line.split(' · ').at(-1))), expected);
  assert.equal(context(p).split('\n').filter(line => line.includes(' · agent-')).length, 5);
});

function autoEntries(p) {
  const file = join(p.local, 'HISTORY.md');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(line => line.includes(' · auto-')) : [];
}

test('После log и record автозапись Nika нужна только при новой правке', t => {
  const p = fixture(t);
  const session = 'chat';
  const run = (...args) => execFileSync(process.execPath, ['tools/agents/cli.mjs', ...args], {
    cwd: p.root, encoding: 'utf8', windowsHide: true, env: { ...process.env, CODEX_THREAD_ID: session },
  });
  const stop = () => handle(p, { session_id: session, hook_event_name: 'Stop' }, { start: () => {} });
  log(p, 'Перед началом работы');
  assert.equal(owner(p), null);
  for (const command of ['log', 'record']) {
    claim(p, session, 'edit');
    const before = owner(p);
    run(command, 'Итог работы ' + command);
    run(command, 'Итог работы ' + command);
    const journal = command === 'record' ? join(p.root, bank('HISTORY')) : join(p.local, 'HISTORY.md');
    assert.equal(readFileSync(journal, 'utf8').split('Итог работы ' + command).length, 2);
    delete before.areas;
    delete before.workId;
    const after = owner(p);
    delete after.reported;
    assert.deepEqual(after, { ...before, edited: false });
    claim(p, session, 'check', Date.now(), undefined, ['test']);
    assert.equal(JSON.parse(run('status')).journalPending, false);
    assert.deepEqual(stop(), {});
    assert.equal(autoEntries(p).length, 0);
  }
  claim(p, session, 'edit');
  assert.equal(JSON.parse(run('status')).journalPending, true);
  assert.deepEqual(stop(), {});
  assert.deepEqual(stop(), {});
  assert.equal(autoEntries(p).length, 1);
});

test('Ошибка записи или чужой итог не отменяют автозапись Nika', t => {
  const p = fixture(t);
  claim(p, 'chat', 'edit');
  const before = owner(p);
  log(p, 'Запись другого агента', 'other');
  log(p, 'Запись другого сеанса', 'codex', false, 'other');
  assert.deepEqual(owner(p), before);
  writeFileSync(join(p.root, bank('HISTORY')), 'Незавершённая строка');
  assert.throws(() => log(p, 'Итог', 'codex', true), /последнюю строку/);
  assert.deepEqual(owner(p), before);
  assert.deepEqual(handle(p, { session_id: 'chat', hook_event_name: 'Stop' }), {});
  assert.equal(autoEntries(p).length, 1);
});

test('Автозапись Nika объединяет действия, исключает переписку и сохраняет следующий итог отдельно', t => {
  const p = fixture(t);
  const shared = readFileSync(join(p.root, bank('HISTORY')), 'utf8');
  const send = (type, tool_name, tool_input) => handle(p, {
    session_id: 'chat', hook_event_name: type, tool_name, tool_input,
    last_assistant_message: 'PRIVATE CHAT', stop_hook_active: true,
  }, { start: () => {}, finish: () => {} });
  send('SessionStart');
  send('PreToolUse', 'Read', { file_path: 'site.js' });
  assert.equal(send('PreToolUse', 'Edit', { file_path: 'PRIVATE.mjs' }).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(send('PreToolUse', 'Bash', { command: 'npm run test:agents -- PRIVATE' }).hookSpecificOutput.permissionDecision, 'deny');
  assert.deepEqual(send('Stop'), {});
  assert.equal(autoEntries(p).length, 0);
  assert.deepEqual(send('PreToolUse', 'Edit', { file_path: 'tools/agents/example.mjs', new_string: 'PRIVATE VALUE' }), {});
  send('PreToolUse', 'apply_patch', { command: '*** Begin Patch\n*** Update File: assets/weather.js\n@@\n-a\n+b\n*** End Patch' });
  assert.deepEqual(send('PreToolUse', 'Bash', { command: 'npm run test:agents -- example' }), {});
  send('PreToolUse', 'Bash', { command: 'git diff --check' });
  assert.deepEqual(send('Stop'), {});
  assert.deepEqual(send('Stop'), {});
  const first = autoEntries(p);
  assert.equal(first.length, 1);
  assert.match(first[0], /Nika, погода, тесты, проверки/);
  assert.doesNotMatch(first[0], /PRIVATE|npm|\.mjs|\.js|git diff/);
  send('PreToolUse', 'Bash', { command: 'npm run test:agents' });
  send('Stop');
  send('SessionEnd');
  send('Stop');
  assert.equal(owner(p), null);
  assert.equal(autoEntries(p).length, 2);
  assert.equal(readFileSync(join(p.root, bank('HISTORY')), 'utf8'), shared);
});

test('Автозапись Nika переживает повтор события после записи строки и до смены состояния', t => {
  const p = fixture(t);
  claim(p, 'chat', 'edit');
  const pending = readFileSync(p.lease);
  claim(p, 'chat', 'stop');
  writeFileSync(p.lease, pending);
  claim(p, 'chat', 'end');
  assert.equal(autoEntries(p).length, 1);
});

test('Одновременные завершения Nika в разных процессах оставляют один итог', async t => {
  const p = fixture(t);
  claim(p, 'chat', 'edit');
  const code = `import { claim, project } from './tools/agents/project.mjs';
    claim(project(), 'chat', process.argv[1]);`;
  await Promise.all(['stop', 'stop', 'end', 'stop'].map(action => promisify(execFile)(
    process.execPath, ['--input-type=module', '-e', code, action], { cwd: p.root, windowsHide: true })));
  assert.equal(autoEntries(p).length, 1);
  assert.equal(owner(p), null);
});

test('Автозапись Nika отделяет работу до перезапуска от последующих правок', t => {
  const p = fixture(t);
  const original = '123:134156677110000000';
  const current = '124:134156677120000000';
  claim(p, 'chat', 'edit', Date.now(), original, ['weather']);
  claim(p, 'chat', 'start', Date.now(), current);
  claim(p, 'chat', 'edit', Date.now(), current, ['docs']);
  claim(p, 'chat', 'stop', Date.now(), current);
  const notes = autoEntries(p);
  assert.equal(notes.length, 2);
  assert.match(notes[0], /Сеанс перезапущен.*погода/);
  assert.match(notes[1], /документация/);
  assert.doesNotMatch(notes[1], /погода/);
});

test('Автозапись Nika восстанавливается после недоступности журнала и истечения сеанса', t => {
  const p = fixture(t);
  const file = join(p.local, 'HISTORY.md');
  mkdirSync(file);
  const now = Date.now();
  claim(p, 'chat', 'edit', now);
  const interrupted = readFileSync(p.lease);
  claim(p, 'chat', 'stop', now);
  assert.ok(existsSync(p.lease + '.pending'));
  // Simulate exit just after queuing, before retiring the old work ID.
  writeFileSync(p.lease, interrupted);
  claim(p, 'chat', 'edit', now + 1);
  claim(p, 'next', 'start', now + 1 + 3 * interval);
  assert.ok(existsSync(p.lease + '.pending'));
  rmSync(file, { recursive: true });
  claim(p, 'next', 'touch', now + 2 + 3 * interval);
  assert.ok(!existsSync(p.lease + '.pending'));
  assert.equal(autoEntries(p).length, 2);
  assert.match(autoEntries(p)[1], /Истёк срок/);
});

test('Второй сеанс получает отказ до изоляции. Отдельная копия видит журнал и собственный код', t => {
  const p = fixture(t);
  const timers = [];
  const send = (target, session, event, details) => handle(target,
    { session_id: session, hook_event_name: event, ...details },
    { start: (_, l) => timers.push(l.id), finish: () => {} });
  const start = send(p, 'a', 'SessionStart').hookSpecificOutput.additionalContext;
  assert.match(start, /словарь/i);
  assert.match(start, /Журнал проекта/);
  assert.match(send(p, 'b', 'SessionStart').hookSpecificOutput.additionalContext, /agents:work/);
  const change = { tool_name: 'apply_patch',
    tool_input: { command: '*** Begin Patch\n*** Update File: site.js\n@@\n-one\n+two\n*** End Patch' } };
  assert.equal(send(p, 'b', 'PreToolUse', change).hookSpecificOutput.permissionDecision, 'deny');
  assert.deepEqual(send(p, 'b', 'PreToolUse', { tool_name: 'Bash', tool_input: { command: 'npm run agents:work' } }), {});
  assert.deepEqual(send(p, 'a', 'PreToolUse', change), {});
  assert.deepEqual(send(p, 'a', 'Stop'), {});
  assert.deepEqual(send(p, 'a', 'Stop'), {});
  assert.equal(autoEntries(p).length, 1);
  assert.equal(timers.length, 1);
  writeFileSync(join(p.root, 'site.js'), 'two');
  log(p, 'Правка в первой ветке');
  const copy = workspace(p);
  setup(copy.root);
  const q = project(copy.root);
  assert.notEqual(q.branch, p.branch);
  assert.equal(q.local, p.local);
  assert.equal(readFileSync(join(q.root, 'site.js'), 'utf8'), 'one');
  assert.match(send(q, 'b', 'SessionStart').hookSpecificOutput.additionalContext, /Правка в первой ветке/);
  assert.deepEqual(send(q, 'b', 'PreToolUse', change), {});
  log(p, 'Запись первой копии после разделения');
  assert.equal(owner(q).edited, true);
  assert.equal(timers.length, 2);
  send(p, 'b', 'SessionEnd');
  assert.ok(owner(p));
  send(p, 'a', 'SessionEnd');
  assert.equal(owner(p), null);
  assert.ok(owner(q));
  assert.equal(readFileSync(join(p.root, 'site.js'), 'utf8'), 'two');
});

test('Пропущенный SessionEnd освобождает только текущего владельца и создаёт один итоговый снимок', t => {
  const p = fixture(t);
  const host = '123:134156677110000000';
  const lease = claim(p, 'chat', 'edit', Date.now(), host);
  let saved = 0;
  const save = () => {
    assert.equal(owner(p), null);
    return { count: ++saved };
  };
  const check = gone => checkExit(p, lease.id, lease.timer, host, () => gone, save);
  assert.equal(check(false), false);
  assert.ok(owner(p));
  assert.ok(check(true));
  assert.equal(owner(p), null);
  assert.equal(JSON.parse(readFileSync(p.lease + '.end')).reason, 'process-exit');
  assert.equal(existsSync(p.lease + '.status'), false);
  assert.ok(check(true));
  assert.equal(claim(p, 'chat', 'end', Date.now(), host), null);
  assert.equal(saved, 1);
  assert.equal(autoEntries(p).length, 1);
  assert.match(autoEntries(p)[0], /Процесс завершился/);
  const next = claim(p, 'new-chat');
  assert.ok(check(true));
  assert.equal(owner(p).id, next.id);
});

test('Повторное открытие того же чата защищено от старого таймера и опоздавшего SessionEnd', t => {
  const p = fixture(t);
  const now = Date.now();
  const a = claim(p, 'chat', 'start', now, '123:134156677110000000');
  const b = claim(p, 'chat', 'start', now, '123:134156677120000000');
  assert.notEqual(a.timer, b.timer);
  assert.equal(a.next, b.next);
  assert.equal(claim(p, 'chat', 'end', now, a.host), null);
  assert.equal(claim(p, 'chat', 'end', now), null);
  assert.ok(checkExit(p, a.id, a.timer, a.host, () => true));
  assert.ok(checkExit(p, a.id, b.timer, a.host, () => true));
  assert.ok(checkExit(p, a.id, a.timer, b.host, () => true));
  assert.equal(owner(p).host, b.host);
  assert.equal(existsSync(p.lease + '.end'), false);
  let saved = 0;
  const end = () => handle(p, { hook_event_name: 'SessionEnd', session_id: 'chat' },
    { host: b.host, finish: () => { saved++; } });
  end();
  end();
  assert.equal(saved, 1);
  assert.equal(owner(p), null);
  assert.ok(checkExit(p, b.id, b.timer, b.host, () => true));
  assert.equal(existsSync(p.lease + '.end'), false);
});

test('Проверка процесса не посылает сигналы и не снимает защиту при отказе доступа', () => {
  const host = process.pid + ':134156677110000000';
  assert.equal(hostExited(host), false);
  assert.equal(hostExited(undefined), false);
  assert.equal(hostExited(host, () => { throw Object.assign(Error(), { code: 'EPERM' }); }), false);
  assert.equal(hostExited(host, (pid, signal) => {
    assert.equal(pid, process.pid);
    assert.equal(signal, 0);
    throw Object.assign(Error(), { code: 'ESRCH' });
  }), true);
});

test('Таймер сохраняет через 30 минут. При замене сеанса старый таймер прекращает работу', t => {
  const p = fixture(t);
  const since = 100000;
  const lease = claim(p, 'a', 'touch', since);
  const tick = monitor(p, lease.id, since);
  const status = p.lease + '.status';
  writeFileSync(join(p.root, 'site.js'), 'two');
  assert.equal(interval, 1_800_000);
  assert.ok(tick(since + interval - 1));
  assert.ok(!existsSync(status));
  assert.ok(tick(since + interval));
  const first = JSON.parse(readFileSync(status));
  assert.equal(first.count, 1);
  assert.equal(first.created, true);
  assert.ok(tick(since + 2 * interval));
  assert.equal(JSON.parse(readFileSync(status)).created, false);
  assert.equal(claim(p, 'b', 'touch', since + 2 * interval), null);
  assert.ok(claim(p, 'b', 'touch', since + 3 * interval));
  assert.equal(tick(since + 3 * interval), false);
  const result = restore(p.root, first.ref, 'site.js', 'test-copy.js');
  assert.equal(readFileSync(result.destination, 'utf8'), 'two');
});

test('Отказ в записи секрета и загрузке испорченной сводки', t => {
  const p = fixture(t);
  assert.throws(() => log(p, 'api_key=' + 'x'.repeat(24)));
  assert.ok(!existsSync(join(p.local, 'HISTORY.md')));
  appendFileSync(join(p.root, bank('STATE')), '\n'.repeat(41));
  assert.throws(() => context(p));
});

test('Общий журнал обновляется только по явной команде, в старых строках изменений нет', t => {
  const p = fixture(t);
  const read = () => readFileSync(join(p.root, bank('HISTORY')), 'utf8');
  const before = read();
  log(p, 'Локальная заметка');
  assert.equal(read(), before);
  log(p, 'Проверили отдельную копию', 'codex', true);
  assert.ok(read().startsWith(before));
  assert.match(read().slice(before.length), / · codex · main · Проверили отдельную копию\n$/);
  assert.doesNotMatch(read(), /Локальная заметка/);
});

test('Git не отслеживает приватные настройки или файлы ключей', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0');
  const confidential = /(^|\/)(?:\.env[^/]*|\.dev\.vars[^/]*|\.secrets|\.wrangler|\.codex\/(?:hooks|auth)\.json|config\.local\.js|[^/]+\.(?:token|key|pem|p12|pfx)|credentials\.json)(\/|$)/i;
  const unsafe = files.filter(path => confidential.test(path) && !/(^|\/)\.(?:env|dev\.vars)\.example$/.test(path));
  assert.equal(unsafe.length, 0, 'Уберите приватные настройки из индекса до выпуска.');
});

test('Потерянный таймер перезапускается без переноса срока. Сигнал не продлевает жизнь чата', t => {
  const p = fixture(t);
  const started = 1_000_000;
  const a = claim(p, 'chat', 'touch', started);
  const first = monitor(p, a.id, a.timer);
  assert.ok(first(started + 10));
  assert.equal(claim(p, 'chat', 'touch', started + 30_000).fresh, false);
  const b = claim(p, 'chat', 'touch', started + 180_000);
  assert.ok(b.fresh);
  assert.notEqual(a.timer, b.timer);
  assert.equal(first(started + 180_001), false);
  let calls = 0;
  const next = monitor(p, b.id, b.timer, () => ({ count: ++calls }));
  assert.ok(next(started + interval));
  assert.equal(calls, 1);
  assert.equal(next(b.seen + 3 * interval), false);
});

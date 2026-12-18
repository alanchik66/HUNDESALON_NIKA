import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { COPY_ENTRIES } from '../lib/production-build-inputs.mjs';
import { isPublicPath } from '../lib/static-test-server.mjs';
import { claim, context, interval, log, owner, project, workspace } from './project.mjs';
import { handle } from './events.mjs';
import { monitor } from './schedule.mjs';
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

test('Второй сеанс получает отказ до изоляции. Отдельная копия видит журнал и собственный код', t => {
  const p = fixture(t);
  const timers = [];
  const send = (target, session, event, details) => handle(target,
    { session_id: session, hook_event_name: event, ...details }, (_, l) => timers.push(l.id));
  const start = send(p, 'a', 'SessionStart').hookSpecificOutput.additionalContext;
  assert.match(start, /словарь/i);
  assert.match(start, /Журнал проекта/);
  assert.match(send(p, 'b', 'SessionStart').hookSpecificOutput.additionalContext, /agents:work/);
  const change = { tool_name: 'apply_patch',
    tool_input: { command: '*** Begin Patch\n*** Update File: site.js\n@@\n-one\n+two\n*** End Patch' } };
  assert.equal(send(p, 'b', 'PreToolUse', change).hookSpecificOutput.permissionDecision, 'deny');
  assert.deepEqual(send(p, 'b', 'PreToolUse', { tool_name: 'Bash', tool_input: { command: 'npm run agents:work' } }), {});
  assert.deepEqual(send(p, 'a', 'PreToolUse', change), {});
  assert.ok(send(p, 'a', 'Stop').systemMessage);
  assert.deepEqual(send(p, 'a', 'Stop'), {});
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
  assert.equal(timers.length, 2);
  send(p, 'b', 'SessionEnd');
  assert.ok(owner(p));
  send(p, 'a', 'SessionEnd');
  assert.equal(owner(p), null);
  assert.ok(owner(q));
  assert.equal(readFileSync(join(p.root, 'site.js'), 'utf8'), 'two');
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

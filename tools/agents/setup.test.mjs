import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setup } from './setup.mjs';
import { claim, project } from './project.mjs';

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(tmpdir(), 'nika-setup-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, "Nika's & $(echo test) #Проект");
  const at = (...parts) => path.join(root, ...parts);
  fs.mkdirSync(at('tools', 'agents'), { recursive: true });
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, encoding: 'utf8' });
  git('init', '-q');
  fs.writeFileSync(at('.gitignore'), 'AGENTS.md\n.codex/*\n');
  for (const name of ['events', 'project', 'schedule', 'snapshots', 'policy']) {
    fs.writeFileSync(at('tools', 'agents', name + '.mjs'), 'export {};');
  }
  fs.writeFileSync(at('tools', 'agents', 'hook.mjs'), "import fs from 'node:fs'; console.log(JSON.parse(fs.readFileSync(0,'utf8')).hook_event_name);");
  const rules = at('AGENTS.md');
  const codex = at('.codex');
  const hooks = at('.codex', 'hooks.json');
  return { root, rules, codex, hooks, at, git };
}

test('Установка из CLI и вызов четырёх событий из подпапки с JSON на stdin', t => {
  const { root, rules, hooks, at, git } = fixture(t);
  fs.copyFileSync(new URL('./setup.mjs', import.meta.url), at('tools', 'agents', 'setup.mjs'));
  const output = execFileSync(process.execPath, ['tools/agents/setup.mjs'], { cwd: root });
  assert.deepEqual(JSON.parse(output), { changed: ['AGENTS.md', '.codex/hooks.json'], backup: null });
  assert.match(fs.readFileSync(rules, 'utf8'), /node tools\/agents\/cli.mjs context/);
  const config = JSON.parse(fs.readFileSync(hooks));
  for (const event of ['SessionStart', 'PreToolUse', 'Stop', 'SessionEnd']) {
    const [group] = config.hooks[event];
    assert.equal(group.matcher, undefined);
    const input = JSON.stringify({ hook_event_name: event });
    const hookCommand = group.hooks[0].command;
    assert.match(hookCommand, /runtime[\\/][a-f0-9]{64}[\\/]hook\.mjs/);
    if (event === 'SessionStart') assert.equal(group.hooks[0].additionalContextLimit, 5000);
    const output = execSync(hookCommand, { cwd: at('tools', 'agents'), input, encoding: 'utf8' });
    assert.equal(output.trim(), event);
  }
  assert.equal(git('status', '--porcelain', '--', 'AGENTS.md', '.codex'), '');
});

test('Сохраняются свои правила, другие обработчики и их резервные копии', t => {
  const { root, rules, codex, hooks, at } = fixture(t);
  const existing = { matcher: 'Bash', hooks: [{ type: 'command', command: 'my-check' }] };
  const old = JSON.stringify({ description: 'Owner', hooks: { PreToolUse: [existing], PostToolUse: [existing] } });
  fs.mkdirSync(codex);
  fs.writeFileSync(hooks, old);
  fs.writeFileSync(rules, 'Локальные правила\r\n');
  const { backup } = setup(root);
  assert.equal(path.dirname(backup), fs.realpathSync(at('.git', 'nika', 'backups')));
  assert.equal(fs.readFileSync(path.join(backup, 'hooks.json'), 'utf8'), old);
  assert.equal(fs.readFileSync(path.join(backup, 'AGENTS.md'), 'utf8'), 'Локальные правила\r\n');
  assert.match(fs.readFileSync(rules, 'utf8'), /^Локальные правила\r\n/);
  const config = JSON.parse(fs.readFileSync(hooks));
  assert.equal(config.description, 'Owner');
  assert.deepEqual(config.hooks.PostToolUse, [existing]);
  assert.deepEqual(config.hooks.PreToolUse[0], existing);
  assert.equal(config.hooks.PreToolUse.length, 2);
  assert.deepEqual(setup(root), { changed: [], backup: null });
  assert.deepEqual(JSON.parse(fs.readFileSync(hooks)), config);
});

test('Повреждённые настройки и жёсткие ссылки не меняются', t => {
  const { root, rules, codex, hooks, at } = fixture(t);
  fs.mkdirSync(codex);
  for (const data of ['', '{', 'null', '{"hooks":{"PreToolUse":{}}}', '{"hooks":{"Stop":[{}]}}']) {
    fs.writeFileSync(hooks, data);
    assert.throws(() => setup(root));
    assert.equal(fs.readFileSync(hooks, 'utf8'), data);
    assert.equal(fs.existsSync(rules), false);
  }
  fs.writeFileSync(hooks, '{}');
  fs.linkSync(at('.gitignore'), rules);
  assert.throws(() => setup(root));
  assert.equal(fs.readFileSync(hooks, 'utf8'), '{}');
});

test('Отказ для символических ссылок на настройки и резервные копии', t => {
  const { root, rules, codex, at } = fixture(t);
  fs.symlinkSync(at('tools'), codex, 'junction');
  assert.throws(() => setup(root));
  assert.equal(fs.existsSync(rules), false);
  fs.unlinkSync(codex);
  fs.writeFileSync(rules, 'owner');
  fs.mkdirSync(at('.git', 'nika'));
  fs.symlinkSync(at('tools'), at('.git', 'nika', 'backups'), 'junction');
  assert.throws(() => setup(root));
  assert.equal(fs.readFileSync(rules, 'utf8'), 'owner');
});

test('При отказе второй замены первая откатывается', t => {
  const { root, rules, codex, hooks } = fixture(t);
  fs.writeFileSync(rules, 'owner');
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (path.basename(to) === path.basename(hooks)) throw new Error('test failure');
    return rename(from, to);
  });
  assert.throws(() => setup(root), /test failure/);
  assert.equal(fs.readFileSync(rules, 'utf8'), 'owner');
  assert.equal(fs.existsSync(codex), false);
});

test('Отдельное рабочее дерево сохраняет копии в общем каталоге Git', t => {
  const { root, rules, git, at } = fixture(t);
  for (const name of ['hook', 'events', 'project', 'schedule', 'snapshots', 'policy']) {
    fs.copyFileSync(new URL('./' + name + '.mjs', import.meta.url), at('tools', 'agents', name + '.mjs'));
  }
  fs.mkdirSync(at('memory-bank'));
  for (const file of ['HISTORY.md', 'STATE.md', 'GLOSSARY.md']) fs.writeFileSync(at('memory-bank', file), 'fixture ' + file);
  git('add', '--', '.gitignore', 'tools/agents', 'memory-bank');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'init');
  const other = path.join(path.dirname(root), 'other');
  git('worktree', 'add', '-q', '--detach', other, 'HEAD');
  fs.writeFileSync(path.join(other, 'AGENTS.md'), 'local rules');
  const { backup } = setup(other);
  assert.equal(path.dirname(backup), fs.realpathSync(at('.git', 'nika', 'backups')));
  assert.equal(fs.readFileSync(path.join(backup, 'AGENTS.md'), 'utf8'), 'local rules');
  assert.equal(fs.existsSync(rules), false);
  assert.throws(() => setup(at('tools')));
  setup(root);
  for (const cwd of [root, other]) {
    const p = project(cwd);
    claim(p, 'already-active');
    const config = JSON.parse(fs.readFileSync(path.join(cwd, '.codex', 'hooks.json')));
    const command = config.hooks.SessionStart[0].hooks[0].command;
    fs.writeFileSync(path.join(cwd, 'tools', 'agents', 'events.mjs'), 'throw Error("untrusted checkout")');
    const input = JSON.stringify({ hook_event_name: 'SessionStart', session_id: 'incoming' });
    const output = execSync(command, { cwd: path.join(cwd, 'tools'), input });
    assert.match(JSON.parse(output).hookSpecificOutput.additionalContext, /fixture STATE.md/);
  }
});

test('Новая версия обновляет только локальные команды Nika и сохраняет старую копию', t => {
  const { root, hooks, at } = fixture(t);
  setup(root);
  const old = JSON.parse(fs.readFileSync(hooks));
  const owner = { type: 'command', command: 'my-custom-hook' };
  const handler = old.hooks.SessionStart[0].hooks[0];
  const before = handler.command;
  handler.timeout = 9;
  old.hooks.SessionStart[0].hooks.push(owner);
  fs.writeFileSync(hooks, JSON.stringify(old));
  fs.appendFileSync(at('tools', 'agents', 'policy.mjs'), '\n// v2');
  const { backup, changed } = setup(root);
  assert.deepEqual(changed, ['.codex/hooks.json']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(backup, 'hooks.json'))), old);
  const installed = JSON.parse(fs.readFileSync(hooks));
  const [ours, preserved] = installed.hooks.SessionStart[0].hooks;
  assert.deepEqual(preserved, owner);
  assert.equal(ours.timeout, 9);
  assert.notEqual(ours.command, before);
  for (const groups of Object.values(installed.hooks)) {
    assert.equal(groups.length, 1);
    assert.equal(groups[0].hooks[0].command, ours.command);
  }
  assert.equal(fs.readdirSync(at('.git', 'nika', 'runtime')).length, 2);
  assert.deepEqual(setup(root), { changed: [], backup: null });
});

test('Повторная установка отклоняет подмену содержимого исполняемой копии', t => {
  const { root, hooks, at } = fixture(t);
  setup(root);
  const before = fs.readFileSync(hooks);
  const dir = at('.git', 'nika', 'runtime');
  const [version] = fs.readdirSync(dir);
  fs.writeFileSync(path.join(dir, version, 'policy.mjs'), 'changed');
  assert.throws(() => setup(root), /Изменена установленная копия/);
  assert.deepEqual(fs.readFileSync(hooks), before);
});

test('Перенос проекта не приводит к дублированию команд при установке', t => {
  const { root, hooks } = fixture(t);
  setup(root);
  const config = JSON.parse(fs.readFileSync(hooks));
  const handler = config.hooks.Stop[0].hooks[0];
  handler.command = handler.command.replace(/([\\/])nika([\\/])runtime/, '$1old$1nika$2runtime');
  const moved = JSON.stringify(config);
  fs.writeFileSync(hooks, moved);
  assert.throws(() => setup(root), /Путь Node/);
  assert.equal(fs.readFileSync(hooks, 'utf8'), moved);
});

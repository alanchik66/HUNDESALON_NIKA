import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const start = '<!-- nika:begin -->';
const end = '<!-- nika:end -->';
const instructions = `${start}
## Работа с проектом Nika

Перед правками прочитай docs/agents.md, memory-bank/STATE.md, memory-bank/GLOSSARY.md и последние записи memory-bank/HISTORY.md.
В корне выполни \`node tools/agents/cli.mjs context\`. При параллельной работе используй отдельное рабочее дерево Git.
Не читай и не выводи секреты. Не записывай личные данные в проект. Обновляй состояние точечно, журнал только дополняй.
Перед публикацией проверь изменения и результаты проверок проекта.
${end}`;

// Recognise the initial checkout-relative command only to migrate existing local installations.
const legacyCommand = `node --input-type=module -e "import { execFileSync } from 'node:child_process'; import { pathToFileURL } from 'node:url'; const root = execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trimEnd(); await import(pathToFileURL(root+'/tools/agents/hook.mjs'))"`;
const events = ['SessionStart', 'PreToolUse', 'Stop', 'SessionEnd'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function mergeInstructions(old) {
  if (old.includes(start) || old.includes(end)) {
    if (old.split(start).length !== 2 || old.split(end).length !== 2 || !old.replaceAll('\r\n', '\n').includes(instructions)) {
      throw new Error('Проверьте изменённый блок Nika в AGENTS.md.');
    }
    return old;
  }
  return (old ? old + '\n\n' : '') + instructions + '\n';
}

// Only the installer reads the checkout. The command pins both Node and a private copy of the modules.
const modules = ['hook', 'events', 'project', 'schedule', 'snapshots', 'policy'];

// Node's direct parent is a short-lived shell. Only track a confirmed Codex parent.
const windowsHost = " $($p = (Get-Process -Id $PID).Parent; if ($p.ProcessName -eq 'codex' -and $p.StartTime) { '{0}:{1}' -f $p.Id, $p.StartTime.ToFileTimeUtc() })";

function quote(file) {
  if (process.platform !== 'win32') return "'" + file.replaceAll("'", "'\\''") + "'";
  // PowerShell also treats typographic apostrophes as delimiters.
  return "'" + file.replace(/['\u2018-\u201B]/gu, '$&$&') + "'";
}

function prepareRuntime(agents, local) {
  const sources = modules.map(name => {
    const file = name + '.mjs';
    const source = read(path.join(agents, file));
    if (!source?.trim()) throw new Error('Отсутствует модуль ' + file);
    return [file, source];
  });
  const version = createHash('sha256').update(JSON.stringify(sources)).digest('hex');
  const base = path.join(local, 'runtime');
  const destination = path.join(base, version);
  const entry = id => path.join(base, id, 'hook.mjs');
  const windows = process.platform === 'win32';
  const invoke = id => (windows ? '& ' : '') + quote(process.execPath) + ' ' + quote(entry(id));
  const launch = id => invoke(id) + (windows ? windowsHost : '');
  const command = launch(version);
  function owns(value) {
    if (value === legacyCommand) return true;
    const id = /[\\/]([a-f0-9]{64})[\\/]hook\.mjs/.exec(value)?.[1];
    if (windows && id && value === invoke(id)) return true;
    // Only migrate the previous cmd.exe syntax for this exact Node and runtime path.
    if (windows && id && value === '"' + process.execPath + '" "' + entry(id) + '"') return true;
    if (id && value !== launch(id) && /[\\/]nika[\\/]runtime[\\/]/.test(value)) {
      throw new Error('Путь Node или проекта изменился. Проверьте прежнюю команду Nika в /hooks.');
    }
    return !!id && value === launch(id);
  }
  function install() {
    directory(base, true);
    if (stat(destination)) {
      directory(destination);
      for (const [file, source] of sources) {
        if (read(path.join(destination, file)) !== source) throw new Error('Изменена установленная копия ' + file);
      }
      return;
    }
    const temp = fs.mkdtempSync(path.join(base, '.install-'));
    try {
      for (const [file, source] of sources) {
        fs.writeFileSync(path.join(temp, file), source, { flag: 'wx', mode: 0o600 });
      }
      fs.renameSync(temp, destination);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }
  return { command, owns, install };
}

function mergeConfig(old, runtime) {
  const invalid = () => { throw new Error('Проверьте структуру .codex/hooks.json.'); };
  let config;
  try {
    config = old === null ? {} : JSON.parse(old);
  } catch {
    invalid();
  }
  if (!object(config) || ('hooks' in config && !object(config.hooks))) invalid();
  config.hooks ??= {};
  for (const groups of Object.values(config.hooks)) {
    if (!Array.isArray(groups)) invalid();
    for (const group of groups) {
      if (!object(group) || !Array.isArray(group.hooks)) invalid();
      for (const handler of group.hooks) {
        if (!object(handler) || typeof handler.type !== 'string') invalid();
        if (handler.type === 'command' && (typeof handler.command !== 'string' || !handler.command.trim())) invalid();
      }
    }
  }
  let changed = false;
  for (const event of events) {
    const groups = config.hooks[event] ??= [];
    const ours = groups.flatMap(group => group.hooks.filter(h => runtime.owns(h.command)).map(h => ({ group, h })));
    if (ours.length) {
      if (ours.length !== 1 || ours[0].group.matcher || ours[0].h.async || ours[0].h.commandWindows || ours[0].h.type !== 'command') invalid();
      const handler = ours[0].h;
      if (handler.command !== runtime.command) {
        handler.command = runtime.command;
        changed = true;
      }
      if (event === 'SessionStart' && handler.additionalContextLimit === undefined) {
        handler.additionalContextLimit = 5000;
        changed = true;
      }
      continue;
    }
    const handler = { type: 'command', command: runtime.command, timeout: event === 'SessionEnd' ? 3 : 15 };
    if (event === 'SessionStart') handler.additionalContextLimit = 5000;
    groups.push({ hooks: [handler] });
    changed = true;
  }
  return changed ? JSON.stringify(config, null, 2) + '\n' : old;
}

const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
function directory(dir, create = false) {
  const entry = stat(dir);
  if (!entry && create) fs.mkdirSync(dir, { mode: 0o700 });
  else if (!entry?.isDirectory()) throw new Error('Ожидался каталог без символических ссылок.');
  return dir;
}

function read(file) {
  const entry = stat(file);
  if (!entry) return null;
  if (!entry.isFile() || entry.nlink !== 1) throw new Error('Ожидался обычный файл без ссылок.');
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
  if (text.includes('\0')) throw new Error('Ожидался текстовый файл.');
  return text;
}

export function setup(root) {
  root = fs.realpathSync(directory(path.resolve(root)));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).replace(/\r?\n$/, '');
  const files = ['AGENTS.md', '.codex/hooks.json'];
  const codex = path.join(root, '.codex');
  if (stat(codex)) directory(codex);
  if (stat(path.join(root, '.git'))?.isSymbolicLink() || fs.realpathSync(git('rev-parse', '--show-toplevel')) !== root ||
      git('check-ignore', '--', ...files) !== files.join('\n')) {
    throw new Error('Нужен корень проекта с локальными AGENTS.md и .codex/hooks.json вне индекса Git.');
  }
  const agents = directory(path.join(directory(path.join(root, 'tools')), 'agents'));
  const common = directory(path.resolve(git('rev-parse', '--path-format=absolute', '--git-common-dir')));
  const local = directory(path.join(common, 'nika'), true);
  const lock = path.join(local, 'setup.lock');
  fs.mkdirSync(lock);
  try {
    if (stat(codex)) directory(codex);
    const runtime = prepareRuntime(agents, local);
    const changes = files.map(name => {
      const file = path.join(root, name);
      const old = read(file);
      const next = name === 'AGENTS.md' ? mergeInstructions(old ?? '') : mergeConfig(old, runtime);
      return { file, name, old, next, mode: (stat(file)?.mode ?? 0o600) & 0o777 };
    }).filter(change => change.next !== change.old);
    let backup = null;
    for (const { file, old } of changes) {
      if (old === null) continue;
      backup ??= fs.mkdtempSync(path.join(directory(path.join(local, 'backups'), true), 'setup-'));
      fs.writeFileSync(path.join(backup, path.basename(file)), old, { mode: 0o600, flag: 'wx' });
    }
    runtime.install();
    if (!changes.length) return { changed: [], backup };
    const created = !stat(codex);
    const stage = fs.mkdtempSync(path.join(directory(codex, true), '.nika-'));
    const applied = [];
    function replace({ file, mode }, expected, next) {
      directory(codex);
      if (read(file) !== expected) throw new Error('Файл изменён параллельно. Проверьте резервную копию.');
      if (next === null) return fs.unlinkSync(file);
      const temp = path.join(stage, path.basename(file));
      fs.writeFileSync(temp, next, { mode, flag: 'wx' });
      fs.renameSync(temp, file);
    }
    try {
      for (const change of changes) {
        replace(change, change.old, change.next);
        applied.push(change);
      }
      return { changed: changes.map(change => change.name), backup };
    } catch (error) {
      for (const change of applied.reverse()) replace(change, change.next, change.old);
      throw error;
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
      if (created && !fs.readdirSync(codex).length) fs.rmdirSync(codex);
    }
  } finally {
    fs.rmdirSync(lock);
  }
}

if (import.meta.main) console.log(JSON.stringify(setup(process.cwd()), null, 2));

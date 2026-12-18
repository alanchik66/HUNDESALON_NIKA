// Additional checks on visible tool inputs, not an OS sandbox or a shell interpreter.
import { isUtf8 } from 'node:buffer';
import { lstatSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

const privateFile = 'Доступ к приватному файлу закрыт.';
const redact = 'Возможное раскрытие секрета. Используйте защищённую настройку.';
const locked = 'Прямая запись запрещена. Используйте команду проекта.';
const stateError = 'Нужна точечная правка STATE.md. Пределы — 40 строк и 4000 символов.';
const slash = file => file.replaceAll('\\', '/').toLowerCase();

export function sensitivePath(file) {
  const name = slash(String(file)).replaceAll(':', '/');
  if (/(?:^|\/)\.codex\/auth(?:[./]|$)|(?:^|\/)\.git\/nika\/(?:backups|runtime)(?:\/|$)/.test(name)) return true;
  return name.split('/').some(part => {
    if (/^\.(?:env|dev\.vars)(?:\.[\w-]+)*\.example$/.test(part)) return false;
    return /^\.(?:env|dev\.vars|secrets|wrangler|ssh|aws|gnupg|npmrc|netrc|git-credentials)/.test(part) ||
      /^(?:\.?backups?|\.local-backups|private|credentials|secrets|passwords?|service[-_]?account|id_(?:rsa|ed25519)|config\.local)(?:[._-]|$)/.test(part) ||
      /\.(?:token|key|pem|p12|pfx|jks|keystore|env|bak|backup)(?:\.|$)/.test(part);
  });
}

export function containsSecret(text) {
  if (/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/.test(text)) return true;
  if (/\b(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|sk_live_|xox[baprs]-|glpat-|AIza|ya29\.)[\w-]{16,}|\b(?:AKIA|ASIA)[A-Z\d]{16}\b/.test(text)) return true;
  if (/\bBearer\s+[a-z0-9._~+/-]{16,}|\beyJ[\w-]{10,}\.eyJ[\w-]+\.[\w-]+|:\/\/[^/\s:]+:[^/\s@]+@/i.test(text)) return true;
  // Look for literal values, leaving references to runtime variables and placeholders intact.
  const assignment = /\b(?:[\w-]{1,80}[_-])?(?:api[_-]?key|password|passwd|secret|token|accessToken|clientSecret|privateKey)["']?\s*[:=]\s*(["'`]?)([^\s"'`,;{}()<>]+)/gi;
  for (const match of String(text).matchAll(assignment)) {
    const [, quote, value] = match;
    if (!quote && (/^\w+\.\w+/.test(value) || text[match.index + match[0].length] === '(')) continue;
    if (!/^(?:\$|\*+|\[|(?:process\.)?env\.|import\.meta\.|null$|undefined$|false$|true$|example$|placeholder$|redacted$)/i.test(value) &&
        value.length >= 6) return true;
  }
  return false;
}

export function allowSnapshot(file, bytes) {
  if (typeof file !== 'string' || /[\p{Cc}\\:]/u.test(file) || sensitivePath(file)) return false;
  if (file.split('/').some(part => !part || /^(?:\.|node_modules$|build$|dist(?:-widget)?$|coverage$|output$|temp$|tmp$|test-results$|graphify-out$)/i.test(part))) return false;
  if (!/\.(?:[cm]?[jt]sx?|html?|css|scss|md|json|ya?ml|toml|xml|txt|py|sh|ps1|sql)$/i.test(file)) return false;
  if (bytes === undefined) return true;
  return Buffer.isBuffer(bytes) && bytes.length <= 2 * 1024 * 1024 && !bytes.includes(0) &&
    isUtf8(bytes) && !containsSecret(bytes.toString('utf8'));
}

const lines = text => text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');

export function validState(text) {
  return typeof text === 'string' && !!text.trim() && text.length <= 4000 &&
    !/[\0\r]/.test(text.replaceAll('\r\n', '')) && lines(text).length <= 40 && !containsSecret(text);
}

function kind(file) {
  const path = posix.normalize(slash(file)).replace(/^[\w.~-]+:/, '');
  if (/(?:^|\/)(?:history\.md|\.codex\/hooks\.json)$/.test(path) || path === 'hooks.json') return 'locked';
  if (/(?:^|\/)state\.md$/.test(path)) return 'state';
  return '';
}

// Apply only unambiguous exact hunks. Never write the result from a hook.
function patched(text, hunks) {
  const rows = lines(text);
  let start = 0;
  for (const hunk of hunks) {
    const body = hunk.filter(line => line !== '*** End of File');
    if (!body.length || body.length > 100 || body.some(line => !/^[ +-]/.test(line))) return null;
    const before = body.filter(line => !line.startsWith('+')).map(line => line.slice(1));
    const after = body.filter(line => !line.startsWith('-')).map(line => line.slice(1));
    if (!before.length || body.filter(line => line.startsWith('-')).length >= rows.length) return null;
    let found = -1;
    for (let i = start; i <= rows.length - before.length; i++) {
      if (!before.every((line, j) => rows[i + j] === line)) continue;
      if (found >= 0) return null;
      found = i;
    }
    if (found < 0) return null;
    rows.splice(found, before.length, ...after);
    start = found + after.length;
  }
  return rows.join('\n') + (text.endsWith('\n') ? '\n' : '');
}

function edited(text, edits) {
  for (const { old_string: old, new_string: next, replace_all: all } of edits) {
    if (!old || typeof next !== 'string' || !text.includes(old) || old.trim() === text.trim()) return null;
    if (!all && text.indexOf(old) !== text.lastIndexOf(old)) return null;
    const parts = text.split(old);
    if ((parts.length - 1) * next.length > 4000) return null;
    text = parts.join(next);
  }
  return text;
}

function checkState(root, change) {
  try {
    const dir = join(root, 'memory-bank');
    const path = join(dir, 'STATE.md');
    if (!lstatSync(dir).isDirectory()) return stateError;
    const info = lstatSync(path);
    if (!info.isFile() || info.nlink !== 1 || info.size > 65536) return stateError;
    const original = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
    const next = change(original);
    if (!validState(next)) return stateError;
    const previous = lines(original).filter(Boolean);
    const remaining = lines(next).filter(Boolean);
    let unchanged = 0;
    for (const line of previous) {
      const index = remaining.indexOf(line);
      if (index >= 0) {
        remaining.splice(index, 1);
        unchanged++;
      }
    }
    if (!unchanged || previous.length - unchanged > 5 || remaining.length > 5) return stateError;
    return null;
  } catch {
    return stateError;
  }
}

function patchGuard(root, command) {
  const rows = lines(command.trimEnd());
  if (rows.shift() !== '*** Begin Patch' || rows.pop() !== '*** End Patch') return 'Не удалось проверить патч.';
  let changesState = false;
  for (let i = 0; i < rows.length;) {
    const header = /^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$/.exec(rows[i++]);
    if (!header) return 'Не удалось проверить путь патча.';
    const [, action, file] = header;
    if (sensitivePath(file)) return privateFile;
    const type = kind(file);
    if (type === 'locked') return locked;
    const hunks = [[]];
    while (i < rows.length && (!rows[i].startsWith('*** ') || rows[i] === '*** End of File')) {
      const line = rows[i++];
      if (line.startsWith('@@')) hunks.push([]);
      else hunks.at(-1).push(line);
    }
    if (containsSecret(hunks.flat().filter(line => line.startsWith('+')).join('\n'))) return redact;
    if (type === 'state') {
      if (changesState || action !== 'Update File' || rows[i]?.startsWith('*** Move to:')) return stateError;
      changesState = true;
      const denial = checkState(root, text => patched(text, hunks.filter(h => h.length)));
      if (denial) return denial;
    }
  }
  return null;
}

function shellGuard(command) {
  const words = command.split(/[\s"'|;&<>=(),`]+/).filter(Boolean);
  if (words.some(word => !/^process\.env\b/.test(word) && sensitivePath(word))) return privateFile;
  const dump = /\bprintenv\b|\b(?:Get-ChildItem|gci|ls|dir)\s+(?:-Path\s+)?Env:|(?:^|[;&|(\n])\s*(?:env|set|export)\s*(?:$|[;&|)])|\/proc\/[^/]+\/environ/i;
  const variable = /\b(?:process\.env|os\.environ)(?:\s*["'),;\[]|$|\.\w*(?:TOKEN|SECRET|PASSWORD|API_KEY)\b)|\$\{?(?:env:)?\w*(?:TOKEN|SECRET|PASSWORD|API_KEY)\b/i;
  if (containsSecret(command) || dump.test(command) || variable.test(command)) return redact;
  if (!words.some(kind)) return null;
  // Permit routine read-only inspection. Explicit writes to these files must go via a checked edit.
  if (/>|\$\(|`|--in-place|\bsed\s+-\w*i\b/i.test(command)) return locked;
  if (/^\s*node\s+tools\/agents\/cli\.mjs\s+(?:log|record)\s+[^;&|\n]+$/.test(command)) return null;
  const read = /^(?:cat|head|tail|less|more|type|rg|grep|wc|ls|stat|sed\s+-n|Get-Content|Get-Item|Select-String|git\s+(?:status|diff|show|log|grep|ls-files|add|blame))\b/i;
  return command.split(/[;|&\n]+/).every(part => !part.trim() || read.test(part.trim())) ? null : locked;
}

export function guard(root, toolName, input = {}) {
  const tool = String(toolName).toLowerCase();
  const value = input.command ?? input.cmd ?? (typeof input === 'string' ? input : '');
  const command = Array.isArray(value) ? value.join(' ') : String(value);
  if (tool === 'apply_patch') return patchGuard(root, command);
  if (/^(?:bash|powershell|shell|exec_command|shell_command)$/.test(tool)) return shellGuard(command);
  const file = String(input.file_path ?? input.path ?? input.filename ?? '');
  if (sensitivePath(file) || (Array.isArray(input.paths) && input.paths.some(sensitivePath))) return privateFile;
  if (/^(?:read|get|list|view_image|.*_read_file)$/.test(tool)) return null;
  if (kind(file) === 'locked') return locked;
  const edits = input.edits ?? [input];
  if (!Array.isArray(edits)) return 'Не удалось проверить правку.';
  if (containsSecret(input.content ?? '') || edits.some(e => containsSecret(e?.new_string ?? ''))) return redact;
  if (kind(file) !== 'state') return null;
  return /^(?:multi)?edit$/.test(tool) ? checkState(root, text => edited(text, edits)) : stateError;
}

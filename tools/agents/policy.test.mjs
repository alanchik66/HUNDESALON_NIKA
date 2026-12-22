import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { allowSnapshot, containsSecret, guard, sensitivePath, validState } from './policy.mjs';

const note = '# Задача\n\n- В работе\n- Проверить\n';
const state = 'memory-bank/STATE.md';
const history = 'memory-bank/HISTORY.md';
const hooks = '.codex/hooks.json';
const sample = 'test-' + '7'.repeat(19);
const literal = 'EXAMPLE_API_KEY=' + sample;

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'nika-policy-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  mkdirSync(join(root, 'memory-bank'));
  writeFileSync(join(root, state), note);
  const check = (tool, input) => guard(root, tool, input);
  const patch = body => check('apply_patch', { command: `*** Begin Patch\n${body}\n*** End Patch\n` });
  return { root, check, patch };
}

test('Приватные пути закрыты, примеры настроек и публичные скрипты доступны', () => {
  for (const file of [
    '.env', './.ENV.production', 'x/.dev.vars.local', '.secrets/test.txt', 'C:\\work\\.wrangler\\state',
    'work/.codex/auth.json', 'key.pem', 'access.token', '.local-backups/test.json', 'config.local.js',
    'keys/test.key', '.ssh/id_rsa', '.git/nika/backups/foo', '.git/nika/runtime/abc/hook.mjs', 'passwords.txt', 'credentials.json',
  ]) {
    assert.equal(sensitivePath(file), true, file);
    assert.ok(guard('.', 'Read', { file_path: file }));
    assert.ok(guard('.', 'Write', { file_path: file }));
    assert.equal(allowSnapshot(file), false);
  }
  for (const file of ['.env.example', 'x/.dev.vars.example', 'tools/check-payment-security.mjs', 'assets/key.css']) {
    assert.equal(sensitivePath(file), false, file);
    assert.equal(guard('.', 'Read', { file_path: file }), null);
  }
});

test('Типовые токены и литералы не попадают в сообщения, правки и снимки', t => {
  const { patch, check } = fixture(t);
  for (const value of [
    literal, 'password: "' + sample + '"', 'ghp_' + sample, 'Bearer ' + sample,
    '-----BEGIN ' + 'PRIVATE KEY-----', 'https://test:' + sample + '@localhost/',
  ]) {
    assert.equal(containsSecret(value), true);
    assert.equal(allowSnapshot('src/a.js', Buffer.from(value)), false);
    const reason = patch('*** Add File: a.js\n+' + value);
    assert.ok(reason && !reason.includes(sample));
    assert.ok(check('Edit', { file_path: 'x.js', new_string: value }));
  }
  assert.equal(patch('*** Update File: a.js\n@@\n-' + literal + '\n+safe'), null);
  for (const value of ['token = process.env.KEY', 'const token = crypto.randomUUID()', 'secret: env.KEY', 'npm test']) {
    assert.equal(containsSecret(value), false);
  }
});

test('Снимок допускает только безопасные относительные пути и текст UTF-8', () => {
  for (const file of ['src/a.mjs', 'ru/index.html', 'assets/css/theme.css', 'package.json', state]) {
    assert.equal(allowSnapshot(file), true);
    assert.equal(allowSnapshot(file, Buffer.from('текст')), true);
  }
  for (const file of ['/a.js', '../a.js', 'src/../b.js', 'C:\\a.js', 'build/a.css', 'dist/index.html',
    'a.jpg', 'a.zip', 'node_modules/lib/index.js', 'tools/.cache/a.md', 'a.mp4', 'dev.db']) {
    assert.equal(allowSnapshot(file), false, file);
  }
  assert.equal(allowSnapshot('x.md', Buffer.from([0])), false);
  assert.equal(allowSnapshot('x.md', Buffer.from([255])), false);
});

test('Ограничения состояния учитывают переводы строк и последний перенос', () => {
  assert.ok(validState('x\n'.repeat(40)));
  assert.ok(validState('x\r\n'.repeat(40)));
  assert.ok(validState('x'.repeat(4000)));
  for (const text of [' ', 'x'.repeat(4001), 'x\n'.repeat(41), 'bad\0text', literal]) assert.ok(!validState(text));
});

test('Патчи Codex допускают точечные правки и не меняют фактические данные', t => {
  const { root, patch } = fixture(t);
  const update = '*** Update File: ' + state + '\n@@\n';
  assert.equal(patch(update + '-- В работе\n+- Готово'), null);
  assert.equal(patch(update + '-- В работе\n+- Готово\n@@\n-- Проверить\n+- Проверено\n*** End of File'), null);
  assert.equal(patch('*** Update File: a.js\n*** Move to: b.js\n@@\n-x\n+y'), null);
  assert.ok(patch(update + ' - В работе\n' + '+строка\n'.repeat(41)));
  assert.ok(patch(update + '-- Проверить\n+' + 'x'.repeat(4001)));
  assert.ok(patch(update + '-# Задача\n-\n-- В работе\n-- Проверить\n+Новое'));
  assert.ok(patch(update + '-нет такой строки\n+замена'));
  assert.ok(patch('*** Update File: ' + state + '\n*** Move to: other.md'));
  for (const file of [state, history, hooks, '.env.local']) {
    assert.ok(patch('*** Delete File: ' + file));
    assert.ok(patch('*** Add File: ' + file + '\n+новое'));
    assert.ok(patch('*** Update File: old.md\n*** Move to: ' + file));
  }
  assert.ok(patch('*** Update File: x.js\n@@\n-a\n+b\n*** Update File: ' + history + '\n@@\n-x\n+y'));
  assert.equal(readFileSync(join(root, state), 'utf8'), note);
});

test('Write, Edit и MultiEdit не переписывают журнал, конфигурацию и весь STATE', t => {
  const { root, check } = fixture(t);
  const change = { old_string: '- В работе', new_string: '- Готово' };
  const path = join(root, state);
  assert.equal(check('Edit', { file_path: path, ...change }), null);
  assert.equal(check('MultiEdit', { file_path: path, edits: [change] }), null);
  assert.ok(check('Edit', { file_path: path, old_string: note, new_string: '# Полная замена' }));
  assert.ok(check('MultiEdit', { file_path: path, edits: [{ ...change, new_string: 'x\n'.repeat(41) }] }));
  for (const file of [state, history, hooks]) {
    assert.ok(check('Write', { file_path: file, content: 'тест' }));
    assert.equal(check('Read', { file_path: file }), null);
  }
  assert.ok(check('Edit', { file_path: history, ...change }));
});

test('Оболочки блокируют явные обращения к секретам и запись в защищённые файлы', () => {
  for (const command of [
    'cat .env', 'git show HEAD:.env.local', 'Get-Content .\\.dev.vars', 'cat "$HOME/.codex/auth.json"',
    'env | sort', 'printenv', 'Get-ChildItem Env:', 'echo $env:API_KEY', 'node -p "process.env"',
    'node -e "console.log(process.env.API_TOKEN)"', 'cat /proc/self/environ', 'echo ' + literal,
    'echo x >> ' + history, 'sed -i s/a/b/ ' + state, 'rm ' + state, 'cat ' + state + ' | tee ' + history,
    'Set-Content .\\memory-bank\\STATE.md test', 'cp x ' + hooks, 'git restore ' + state,
  ]) assert.ok(guard('.', 'Bash', { command }), command);
  for (const command of ['npm run qa:max', 'git status --short', 'git diff -- ' + state,
    'node tools/agents/cli.mjs context', 'node tools/agents/cli.mjs log "STATE.md обновлён"',
    'cat ' + state, 'Get-Content ' + history, 'cat .env.example',
    'node -p "process.env.NODE_ENV"', 'git log -3 --oneline', 'npm run test:agents']) {
    assert.equal(guard('.', 'PowerShell', { command }), null, command);
  }
});

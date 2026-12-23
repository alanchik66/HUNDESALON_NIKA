import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, realpath, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPreviewConfig, resolvePreviewSource } from './preview-source.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const instance = path.join(root, 'output', 'local-site-admin');
const { sourceRoot: selection } = await readPreviewConfig(root);
const sourceRoot = await resolvePreviewSource(root, selection);
const sourceInstance = path.relative(root, sourceRoot)
  ? path.join(instance, 'worktrees', createHash('sha256').update(sourceRoot).digest('hex').slice(0, 16))
  : instance;
const runtime = path.join(sourceInstance, 'runtime');
const site = path.join(root, 'output', 'local-preview', 'site');
const cli = path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const db = 'f5c3ffe4-824a-4c24-838b-282349991f70';
const host = '127.0.0.1';
const port = '8796';

// The isolated Pages configuration has no remote bindings or account credentials.
async function prepare() {
  await access(path.join(site, 'index.html'));
  await mkdir(runtime, { recursive: true });
  // Pages finds the nearest package.json when choosing where to load its runtime configuration.
  await writeFile(path.join(runtime, 'package.json'), '{"private":true}\n');
  for (const name of ['functions', 'migrations']) {
    const target = path.join(sourceRoot, name);
    const junction = path.join(runtime, name);
    try {
      await symlink(target, junction, 'junction');
    } catch (error) {
      if (error.code !== 'EEXIST' || await realpath(junction) !== await realpath(target)) throw error;
    }
  }
  const binding = [
    'binding = "CHAT_DB"', 'database_name = "nika-owner-offline"',
    `database_id = "${db}"`, `preview_database_id = "${db}"`,
  ].join('\n');
  await writeFile(path.join(runtime, 'wrangler.toml'), [
    'name = "nika-owner-offline"', `pages_build_output_dir = ${JSON.stringify(path.relative(runtime, site).split(path.sep).join('/'))}`,
    'compatibility_date = "2026-08-08"', 'compatibility_flags = ["nodejs_compat", "global_fetch_strictly_public"]',
    '[[d1_databases]]', binding, '[[env.preview.d1_databases]]', binding,
    '[env.preview.vars]', 'PAYMENTS_ONLINE_ENABLED = "false"', '',
  ].join('\n'));
}

function run(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], {
      cwd: runtime, env, windowsHide: true, stdio: 'ignore',
    });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error('Wrangler failed')));
  });
}

let stage = 'prepare';
try {
  let credentials = '';
  for await (const chunk of process.stdin) credentials += chunk;
  const [key, wms = ''] = credentials.trim().split(/\r?\n/);
  if (!/^[a-zA-Z0-9+/]{43}=$/.test(key)) throw new Error('Invalid local credential');
  await prepare();
  const env = {};
  for (const name of ['PATH', 'SystemRoot', 'WINDIR', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'TEMP', 'TMP', 'SystemDrive', 'ComSpec', 'PATHEXT', 'OS', 'PROCESSOR_ARCHITECTURE']) {
    if (process.env[name]) env[name] = process.env[name];
  }
  env.WRANGLER_SEND_METRICS = 'false';
  env.WRANGLER_LOG = 'error';
  env.WRANGLER_LOG_SANITIZE = 'true';
  env.WRANGLER_LOG_PATH = path.join(instance, 'logs');
  const state = ['--persist-to', path.join(sourceInstance, 'd1')];
  stage = 'migration';
  await run(['d1', 'migrations', 'apply', 'CHAT_DB', '--local', ...state], env);
  stage = 'serve';
  // Only the intended local checkout can use this optional WMS subscription.
  const scope = createHash('sha256').update(sourceRoot).digest('hex');
  const [target, wmsKey] = wms.split(' ');
  if (target === scope && wmsKey && /^[A-Za-z0-9+/_=-]{40,256}$/.test(wmsKey)) {
    env.KNMI_WMS_API_KEY = wmsKey;
  }
  // Wrangler receives secrets through the Pages process environment only.
  await run([
    'pages', 'dev', site, '--d1', 'CHAT_DB=' + db,
    '--ip', host, '--port', port, '--inspector-port', '0', ...state, '--log-level', 'error',
  ], { ...env, CLOUDFLARE_INCLUDE_PROCESS_ENV: 'true', SITE_ADMIN_KEY: key });
} catch {
  await writeFile(path.join(instance, 'last-error.txt'), stage + '\n');
  process.exitCode = 1;
}

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readPreviewConfig, resolvePreviewSource } from './lib/preview-source.mjs';

if (process.platform !== 'win32') throw new Error('This persistent preview installer is for Windows.');
const root = fileURLToPath(new URL('../', import.meta.url));
const appData = process.env.APPDATA;
if (!appData || !path.isAbsolute(appData)) throw new Error('Windows APPDATA path is unavailable.');
const startup = path.join(appData, 'Microsoft/Windows/Start Menu/Programs/Startup');
const filename = path.join(startup, 'HUNDESALON_NIKA-LocalPreview.vbs');
const output = path.join(root, 'output/local-preview');
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--source' || !args[1])) {
  throw new Error('Use node tools/start-local-preview.mjs [--source <project worktree>].');
}
const config = await readPreviewConfig(root);
const sourceRoot = await resolvePreviewSource(root, args[1] ?? config.sourceRoot);
const marker = "' Managed HUNDESALON_NIKA local preview";
const python = [
  process.env.PREVIEW_PYTHON,
  ...['Python313', 'Python312', 'Python311'].map(version => path.join(process.env.LOCALAPPDATA || '', 'Programs/Python', version, 'pythonw.exe')),
].find(candidate => candidate && path.isAbsolute(candidate) && existsSync(candidate));
if (!python) throw new Error('Installed Python for the Windows preview launcher is unavailable.');
for (const filename of ['tools/lib/local-site-admin.mjs', 'output/local-site-admin/owner-key.dpapi']) {
  if (!existsSync(path.join(root, filename))) throw new Error(`Preview prerequisite is missing: ${filename}`);
}
const command = `"${python}" -I "${path.join(root, 'tools/lib/local-preview-launch.py')}" supervisor "${process.execPath}"`;
const vbsString = text => `"${text.replaceAll('"', '""')}"`;
const source = `${marker}\r\nSet previewShell = CreateObject("WScript.Shell")\r\npreviewShell.CurrentDirectory = ${vbsString(root)}\r\nDo\r\n  previewExit = previewShell.Run(${vbsString(command)}, 0, True)\r\n  If previewExit = 23 Then Exit Do\r\n  WScript.Sleep 3000\r\nLoop\r\n`;
if (existsSync(filename) && !(await readFile(filename, 'utf8')).startsWith(marker)) {
  throw new Error(`Existing startup file was preserved: ${filename}`);
}
await mkdir(startup, { recursive: true });
await mkdir(output, { recursive: true });
const configFile = path.join(output, 'persistent-config.json');
const pendingConfig = `${configFile}.${process.pid}.next`;
await writeFile(pendingConfig, JSON.stringify({ ...config, python, sourceRoot }, null, 2));
await rename(pendingConfig, configFile);
await writeFile(filename, source, 'utf8');
const probe = async () => {
  try {
    // Fixed loopback-only health check; this HTTP request never leaves the machine.
    // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request
    const response = await fetch('http://127.0.0.1:5515/status', { redirect: 'error', signal: AbortSignal.timeout(2000) });
    const state = await response.json();
    return response.ok && state.project === 'HUNDESALON_NIKA' && state.role === 'persistent-preview' && state.root === root ? state : null;
  } catch {
    return null;
  }
};
let state = await probe();
let launcherPid = state?.parentPid || null;
if (!state) {
  const wscript = path.join(process.env.SystemRoot || 'C:/Windows', 'System32/wscript.exe');
  if (!existsSync(wscript)) throw new Error('Windows Script Host is unavailable.');
  const launcher = spawn(wscript, ['//B', '//NoLogo', filename], {
    cwd: root,
    windowsHide: true,
    detached: true,
    stdio: 'ignore',
  });
  await new Promise((resolve, reject) => {
    launcher.once('spawn', resolve);
    launcher.once('error', reject);
  });
  launcherPid = launcher.pid;
  launcher.unref();
}
const deadline = Date.now() + 180000;
let ready = false;
while (Date.now() < deadline) {
  state = await probe();
  if (state?.mode === 'local-only' && state.sourceRoot === sourceRoot &&
      state.services.some(service => service.name === 'pages' && service.healthy) &&
      state.buildSync.phase === 'synced') { ready = true; break; }
  await new Promise(resolve => setTimeout(resolve, 1000));
}
if (!ready) {
  throw new Error('Preview is not healthy; inspect output/local-preview/persistent.lifecycle.jsonl.');
}
const result = {
  startupFile: filename,
  launcherPid,
  supervisorPid: state.supervisorPid,
  root,
  sourceRoot,
  url: 'http://127.0.0.1:8796/ru/',
  installedAt: new Date().toISOString(),
};
await writeFile(path.join(output, 'installation.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));

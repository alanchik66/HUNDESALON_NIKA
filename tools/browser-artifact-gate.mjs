import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { browserTestWorkspace, resolveBrowserTestSite } from './lib/browser-test-site.mjs';
import { assertBrowserArtifactUnchanged, browserArtifactCommands, snapshotBrowserArtifact } from './lib/browser-artifact-gate.mjs';
import { prepareProductionRelease, resolveWeatherReleaseAssets, verifyProductionArtifact } from './lib/production-release-verification.mjs';

const argv = process.argv.slice(2);
if (argv.some(argument => !['--prepare', '--webkit'].includes(argument)) || new Set(argv).size !== argv.length ||
  (argv.includes('--prepare') && argv.includes('--webkit'))) {
  throw new Error('Usage: node tools/browser-artifact-gate.mjs [--prepare | --webkit]');
}
const suite = argv.includes('--webkit') ? 'webkit' : 'complete';
const commands = browserArtifactCommands(suite);
const root = browserTestWorkspace;
const environment = { ...process.env, BROWSER_TEST_ROOT: 'dist' };
const { root: directory } = await resolveBrowserTestSite({ env: environment });
const revision = process.env.RELEASE_COMMIT || process.env.GITHUB_SHA ||
  spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', shell: false }).stdout?.trim();
if (!/^[a-f0-9]{40}$/u.test(revision || '')) throw new Error('The artifact browser gate requires a full commit SHA.');
const requiredAssets = resolveWeatherReleaseAssets(root, directory);
const manifestPath = path.join(directory, 'config/release-manifest.json');
const manifest = argv.includes('--prepare')
  ? prepareProductionRelease({ directory, commit: revision, extraAssets: requiredAssets })
  : JSON.parse(await readFile(manifestPath, 'utf8'));
const verify = () => verifyProductionArtifact({
  directory, manifest, commit: revision, stamp: process.env.EXPECTED_STAMP || manifest.stamp, requiredAssets,
});
verify();
if (['VISUAL_SCENARIOS', 'BOOKING_SELECT_PHASES', 'BURGER_MENU_LOCALE', 'BURGER_MENU_WIDTH', 'SOCIAL_ACTIVATION_LOCALES',
  'SOCIAL_ACTIVATION_LAYOUTS'].some(name => process.env[name] !== undefined) ||
  (suite === 'complete' && process.env.BURGER_MENU_CASE !== undefined)) {
  throw new Error('A release browser gate cannot filter its required test cases.');
}
const before = await snapshotBrowserArtifact(directory);
const output = path.join(root, 'output', `browser-artifact-${suite}`);
await mkdir(output, { recursive: true });
const report = {
  status: 'running', suite, commit: revision, stamp: manifest.stamp, root: 'dist',
  staticServerHtmlRewritten: false, physicalDevice: false,
  supplementalSourceFixtures: suite === 'complete' ? ['test:weather-forecast-render'] : [],
  serviceFixtures: ['booking availability and submissions', 'weather API errors', 'Google Maps SDK'],
  scenarioFixtures: ['disabled navigation section state', 'isolated CSS fallback document'],
  files: before, commands: [],
};
const save = () => writeFile(path.join(output, 'results.json'), `${JSON.stringify(report, null, 2)}\n`);
await save();
try {
  for (const command of commands) {
    const commandEnvironment = { ...environment, ...command.env };
    const burgerReceipt = command.env?.BURGER_MENU_OUTPUT;
    if (burgerReceipt && existsSync(path.join(root, burgerReceipt))) {
      const retryDirectory = await mkdtemp(path.join(output, 'retry-'));
      commandEnvironment.BURGER_MENU_OUTPUT = path.join(retryDirectory, 'burger-menu');
    }
    console.log(`Production artifact browser gate: node ${command.args.join(' ')}`);
    const result = spawnSync(process.execPath, command.args, {
      cwd: root, stdio: 'inherit', shell: false, env: commandEnvironment,
    });
    report.commands.push({
      args: command.args, status: result.status, signal: result.signal,
      ...(burgerReceipt && { output: path.relative(root, path.resolve(root, commandEnvironment.BURGER_MENU_OUTPUT)) }),
    });
    await save();
    if (result.error || result.status !== 0) throw new Error(`Production browser command failed: ${command.args.join(' ')}`);
  }
  await assertBrowserArtifactUnchanged(directory, before);
  verify();
  report.status = 'passed';
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `asset_stamp=${manifest.stamp}\nrelease_commit=${revision}\n`);
  }
} catch (error) {
  report.status = 'failed';
  report.error = error.message;
  throw error;
} finally {
  await save();
}
console.log(JSON.stringify({ artifactBrowserVerified: true, suite, commit: revision, stamp: manifest.stamp, files: Object.keys(before).length }));

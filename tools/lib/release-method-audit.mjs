import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sensitivePath, validState } from '../agents/policy.mjs';
import { inspectSiteMap } from './localized-metadata.mjs';

const reviewCommands = new Set(['git diff --check', 'node tools/watch-production-release.mjs FULL_COMMIT_SHA']);
const read = (root, name) => readFileSync(join(root, name), 'utf8');
const git = (root, args) => execFileSync('git', args, {
  cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
});

// A flag in the manifest is not evidence that a command was run. Never execute manifest text.
export function checkCommands(manifest, scripts) {
  const commands = new Set();
  for (const repo of manifest.repositories) {
    for (const command of repo.commands) {
      const match = /^npm run ([a-z0-9:-]+)$/.exec(command);
      if (!reviewCommands.has(command) && !(match && Object.hasOwn(scripts, match[1]) && scripts[match[1]]?.trim())) {
        throw Error('Unsupported or missing command for ' + repo.name);
      }
      commands.add(command);
    }
  }
  return { declaredCommands: commands.size };
}

// Limit detection to high-confidence literals. No headers, values or source lines go in reports.
export function hasCredentialLiteral(text) {
  return /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----(?!\/[gimsuy]*\s*,)/.test(text) ||
    /\b(?:gh[pousr]_|github_pat_|sk_live_|xox[baprs]-|glpat-|ya29\.)[\w-]{16,}|\b(?:AKIA|ASIA)[A-Z\d]{16}\b/.test(text) ||
    /\bBearer\s+[a-z0-9._~+/-]{24,}|:\/\/[^/\s:]+:[^/\s@]+@/i.test(text);
}

function scanSources(root) {
  const paths = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--',
    'assets/js', 'de', 'en', 'ru', 'uk', 'functions', 'workers', 'integrations/google-gateway',
    '3d-weather-codrops-main/src', 'config', ':(top,glob)*.html', 'sw.js', 'sp-push-worker-fb.js']);
  let scanned = 0;
  let findings = 0;
  for (const file of paths.split('\0')) {
    if (!/\.(?:html|m?js|ts|json)$/.test(file) || /\.test\.m?js$/.test(file) || sensitivePath(file)) continue;
    const stat = lstatSync(join(root, file), { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isFile() || stat.nlink !== 1) throw Error('Unexpected non-regular source file');
    scanned++;
    if (hasCredentialLiteral(read(root, file))) findings++;
  }
  if (!scanned || findings) throw Error('Check source files locally. Masked findings: ' + findings);
  return { scanned, findings };
}

function memory(root) {
  const documents = ['STATE', 'GLOSSARY'].map(name => read(root, 'memory-bank/' + name + '.md'));
  const history = read(root, 'memory-bank/HISTORY.md');
  if (!documents.every(validState) || !/^- \d{4}-\d{2}-\d{2}T/m.test(history)) throw Error('Invalid project memory');
  return { validDocuments: documents.length, datedHistory: true };
}

export function evidence(repo, check, observedAt) {
  try {
    if (typeof check !== 'function') throw Error('No local check registered');
    return { name: repo.name, control: repo.control, source: repo.source, observedAt, status: 'passed', facts: check(repo) };
  } catch (error) {
    const reason = error instanceof Error && !('cmd' in error) && !error.code ? error.message.slice(0, 170) : 'Local check unavailable';
    return { name: repo.name, control: repo.control, source: repo.source, observedAt, status: 'failed', reason };
  }
}

// IDs transcribed from the pinned web-audit checklist. Require a review when the source changes.
const checklistIds = '1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 +18a +18b 19 20 21 22 23 24 25 +25a +25b 26 27 28 29 30 31 +31a +31b 32 33 34 35 36 37 38 39 +39a +39b +39c +39d 40 41 42 43 44 45 46 47 +47a 48 49 50 51 52 +52a +52b 53 54 55 56 57 58 59 60 61 62 63 64 65 66 +66a +66b +66c +66d +66e +66f'.split(' ');
export function checklistCoverage(document, source) {
  if (!document.includes('](' + source + ')')) throw Error('Update the checklist source and review its coverage');
  const seen = new Set();
  const byScope = {};
  for (const line of document.split(/\r?\n/)) {
    if (!/^\| [\d+]/.test(line)) continue;
    const [, numbers, label, details] = line.split('|').map(cell => cell.trim());
    if (!['Код', 'Сайт', 'Разбор', 'Условно', 'Внешнее'].includes(label) || !details) {
      throw Error('Missing checklist scope or evidence instructions');
    }
    for (const id of numbers.split(/,\s*/)) {
      if (!checklistIds.includes(id) || seen.has(id)) throw Error('Unexpected or duplicate checklist ID');
      seen.add(id);
      byScope[label] = (byScope[label] || 0) + 1;
    }
  }
  if (seen.size !== checklistIds.length) throw Error('Incomplete checklist coverage');
  return { mappedItems: seen.size, byScope };
}

export function inspectMethods(root, manifest) {
  const observedAt = new Date().toISOString();
  const scripts = JSON.parse(read(root, 'package.json')).scripts;
  const checks = new Map([
    ['masked-scan', () => scanSources(root)],
    ['localized-pages', repo => ({
      ...inspectSiteMap(root),
      ...checklistCoverage(read(root, 'docs/RELEASE_METHODS.md'), repo.source),
    })],
    ['review-diff', () => {
      git(root, ['diff', '--check']);
      git(root, ['diff', '--cached', '--check']);
      return { worktreeWhitespace: true, indexWhitespace: true };
    }],
    ['command-inventory', () => checkCommands(manifest, scripts)],
    ['project-journal', () => memory(root)],
    ['catalog-counterexamples', () => {
      const first = manifest.repositories[0];
      const changed = first.sha.replace(/^./, c => c === '1' ? '0' : '1');
      const cases = [null, changed, first.sha];
      const actual = cases.map(sha => pinStatus(first.sha, sha));
      if (actual.join() !== 'missing,changed,reviewed' || pinStatus(null, changed) !== 'new') throw Error('Catalog did not distinguish drift');
      return { counterexamples: ['missing', 'changed', 'new'], control: 'matched' };
    }],
    ['dated-sources', () => {
      const date = new Date(manifest.reviewedAt);
      if (date > new Date() || date.toISOString().slice(0, 10) !== manifest.reviewedAt) throw Error('Invalid review date');
      for (const repo of manifest.repositories) {
        const url = new URL(repo.source);
        if (!url.href.startsWith(manifest.profile + '/' + repo.name + '/blob/' + repo.sha + '/') || url.search || url.hash) {
          throw Error('Source does not identify a fixed revision');
        }
      }
      return { reviewedAt: manifest.reviewedAt, pinnedSources: manifest.repositories.length };
    }],
  ]);
  if (new Set(manifest.repositories.map(repo => repo.control)).size !== checks.size ||
      [...checks.keys()].some(control => !manifest.repositories.some(repo => repo.control === control))) {
    throw Error('Missing local release control');
  }
  const results = manifest.repositories.map(repo => evidence(repo, checks.get(repo.control), observedAt));
  return { observedAt, scope: 'local-controls', head: git(root, ['rev-parse', 'HEAD']).trim(),
    clean: !git(root, ['status', '--porcelain', '--untracked-files=normal']).trim(),
    passed: results.every(row => row.status === 'passed'), results };
}

export function pinStatus(reviewed, current) {
  if (!current) return 'missing';
  return !reviewed ? 'new' : reviewed === current ? 'reviewed' : 'changed';
}

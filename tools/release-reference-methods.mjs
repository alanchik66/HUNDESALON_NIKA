/** Review upstream methods without installing or executing upstream code. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectMethods, pinStatus } from './lib/release-method-audit.mjs';

const owner = 'haraldalder-vibemogger';
export const profile = 'https://github.com/' + owner;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'config', 'release-reference-methods.json');

export function validateReferenceManifest(manifest) {
  const errors = [];
  if (manifest?.schemaVersion !== 1 || manifest.profile !== profile) errors.push('Invalid reference profile/schema.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(manifest?.reviewedAt || '')) errors.push('A review date is required.');
  if (!Array.isArray(manifest?.repositories) || !manifest.repositories.length) return [...errors, 'No reviewed repositories.'];
  const seen = new Set();
  for (const repo of manifest.repositories) {
    if (!/^[A-Za-z0-9_.-]+$/.test(repo.name || '') || seen.has(repo.name)) errors.push('Invalid or duplicate repository name.');
    seen.add(repo.name);
    if (!/^[a-f0-9]{40}$/.test(repo.sha || '')) errors.push('Missing pinned SHA: ' + repo.name);
    if (!repo.source?.startsWith(profile + '/' + repo.name + '/blob/' + repo.sha + '/')) errors.push('Unpinned source: ' + repo.name);
    if (repo.status !== 'adapted' || !repo.method?.trim()) errors.push('Unreviewed method: ' + repo.name);
    if (!repo.control || !Array.isArray(repo.commands) || !repo.commands.length || !Array.isArray(repo.exclusions) || !repo.exclusions.length) errors.push('Missing integration boundaries: ' + repo.name);
  }
  return errors;
}

export function compareReferenceCatalog(manifest, discovered) {
  const problems = validateReferenceManifest(manifest);
  if (problems.length) throw new Error(problems.join(' '));
  if (!Array.isArray(discovered)) throw new Error('Repository discovery is incomplete.');
  const reviewed = new Map(manifest.repositories.map(repo => [repo.name, repo]));
  const seen = new Set();
  const repositories = discovered.map(repo => {
    if (!/^[A-Za-z0-9_.-]+$/.test(repo.name || '') || !/^[a-f0-9]{40}$/.test(repo.sha || '') || seen.has(repo.name)) {
      throw new Error('Incomplete or duplicate discovered repository.');
    }
    seen.add(repo.name);
    const previous = reviewed.get(repo.name);
    return { ...repo, reviewedSha: previous?.sha || null, status: pinStatus(previous?.sha, repo.sha) };
  });
  for (const previous of reviewed.values()) {
    if (!seen.has(previous.name)) repositories.push({ name: previous.name, sha: null, reviewedSha: previous.sha, status: pinStatus(previous.sha, null) });
  }
  return { upToDate: repositories.every(repo => repo.status === 'reviewed'), repositories };
}

async function githubJson(url, fetchImpl) {
  const response = await fetchImpl(url, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'HUNDESALON-NIKA-release-reference-review' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('GitHub discovery returned HTTP ' + response.status + '; required upstream review is incomplete.');
  return response.json();
}

export async function discoverReferences(manifest, { fetchImpl = fetch } = {}) {
  const errors = validateReferenceManifest(manifest);
  if (errors.length) throw new Error(errors.join(' '));
  const catalog = [];
  let complete = false;
  for (let page = 1; page <= 10; page += 1) {
    const data = await githubJson('https://api.github.com/users/' + owner + '/repos?type=owner&per_page=100&sort=full_name&page=' + page, fetchImpl);
    if (!Array.isArray(data)) throw new Error('Invalid GitHub repository catalog.');
    for (const repo of data) {
      if (repo.owner?.login !== owner || !/^[A-Za-z0-9_.-]+$/.test(repo.name || '') || !repo.default_branch) {
        throw new Error('Unexpected repository ownership or branch.');
      }
      catalog.push(repo);
    }
    if (data.length < 100) { complete = true; break; }
  }
  if (!complete) throw new Error('Repository pagination limit reached; discovery is incomplete.');
  const discovered = [];
  for (let offset = 0; offset < catalog.length; offset += 4) {
    const batch = await Promise.all(catalog.slice(offset, offset + 4).map(async repo => {
      const head = await githubJson('https://api.github.com/repos/' + owner + '/' + repo.name + '/commits/' + encodeURIComponent(repo.default_branch), fetchImpl);
      return { name: repo.name, sha: head.sha, branch: repo.default_branch, archived: Boolean(repo.archived) };
    }));
    discovered.push(...batch);
  }
  return compareReferenceCatalog(manifest, discovered);
}

function record(name, data) {
  const output = path.join(root, 'output', 'release-references', name + '.json');
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(data, null, 2) + '\n');
  return path.relative(root, output);
}

export async function inspectPublicRelease() {
  const { runPublicSeoAudit } = await import('./google-search-console-audit.js');
  const { auditCloudflareSecurity } = await import('./audit-cloudflare-security.mjs');
  const [seo, security] = await Promise.all([runPublicSeoAudit(), auditCloudflareSecurity()]);
  return publicEvidence(seo, security.checks);
}

export function publicEvidence(seo, checks) {
  const origin = 'https://hundesalon-nika.com';
  const paths = ['/', '/sendmail'];
  const headers = checks.filter(row => row.check.startsWith('Live headers '));
  const unknown = checks.filter(row => row.status === 'unknown').map(row => row.check);
  if (seo.indexing !== 'verified') unknown.push('Google indexing');
  const passed = seo.ok === true && headers.length === paths.length &&
    paths.every(pathname => headers.some(row => row.check === 'Live headers ' + pathname && row.status === 'ok'));
  return { scope: 'public-readiness', passed, seo, headers, unknown,
    observations: [
      { source: origin + '/sitemap.xml', at: seo.generatedAt, status: seo.error ? 'unavailable' : seo.ok ? 'passed' : 'failed' },
      ...headers.map(row => ({ source: origin + row.check.slice('Live headers '.length), at: new Date().toISOString(), status: row.status })),
    ] };
}

// Called only after the watcher has verified the canonical site against the CI receipt.
export async function postReleaseChecks(commit, inspect = inspectPublicRelease, save = record) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw Error('A verified commit is required');
  const generatedAt = new Date().toISOString();
  let result;
  try {
    result = await inspect();
  } catch {
    result = { scope: 'public-readiness', passed: false, error: 'unavailable' };
  }
  const report = save('public', { generatedAt, verifiedCommit: commit, ...result });
  if (result.passed !== true) throw Error('Public readiness failed after artifact verification. See ' + report);
  return { report, verifiedCommit: commit, urls: result.seo.urlCount, unknown: result.unknown };
}

async function main() {
  const mode = process.argv[2] || '--check';
  if (!['--check', '--discover', '--public'].includes(mode) || process.argv.length > 3) throw new Error('Usage: node tools/release-reference-methods.mjs [--check|--discover|--public]');
  const bytes = readFileSync(manifestPath);
  const manifest = JSON.parse(bytes);
  const errors = validateReferenceManifest(manifest);
  if (errors.length) throw new Error(errors.join(' '));
  const meta = { generatedAt: new Date().toISOString(), profile, manifestSha256: createHash('sha256').update(bytes).digest('hex') };
  if (mode === '--public') {
    const result = await inspectPublicRelease();
    const report = record('public', { ...meta, ...result });
    console.log(JSON.stringify({ passed: result.passed, scope: result.scope, urls: result.seo.urlCount,
      indexing: result.seo.indexing, unknown: result.unknown, report }));
    if (!result.passed) process.exitCode = 1;
    return;
  }
  if (mode === '--discover') {
    const result = await discoverReferences(manifest);
    const report = record('latest', { ...meta, scope: 'upstream-revisions', ...result });
    console.log(JSON.stringify({ upToDate: result.upToDate, repositories: result.repositories.map(({ name, status }) =>
      ({ name, revision: status === 'reviewed' ? 'matched' : status })), report }));
    if (!result.upToDate) {
      console.error('New, changed or missing repositories require review. Local controls not run.');
      process.exitCode = 1;
      return;
    }
  }
  const audit = inspectMethods(root, manifest);
  const report = record('controls', { ...meta, ...audit });
  console.log(JSON.stringify({ scope: audit.scope, passed: audit.passed, count: audit.results.length,
    failed: audit.results.filter(row => row.status === 'failed').map(row => row.name), report }));
  if (!audit.passed) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

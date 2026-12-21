import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const origin = 'https://hundesalon-nika.com';
const brandIconVersion = '20260910-brand-card';
const sitemapUrl = `${origin}/sitemap.xml`;
const reportPath = path.join(root, 'tools', 'google-search-console-report.json');
const urlListPath = path.join(root, 'tools', 'google-search-console-submit-urls.txt');

const requiredLiveUrls = [
  `${origin}/`,
  `${origin}/de/`,
  `${origin}/robots.txt`,
  sitemapUrl,
  `${origin}/assets/images/ads/work/logo-from-card-crown-512.png?v=${brandIconVersion}`,
  `${origin}/site.webmanifest?v=${brandIconVersion}`,
];

const canonicalRootUrl = `${origin}/de/`;
const indexUrls = [`${origin}/de/`, `${origin}/en/`, `${origin}/ru/`, `${origin}/uk/`];

function sitemapUrls(xml) {
  return [...xml.matchAll(/<loc>(https:\/\/hundesalon-nika\.com\/[^<]*)<\/loc>/g)]
    .map(match => match[1].trim())
    .filter(Boolean);
}

function groupBlocksWholeSite(robotsText, userAgent) {
  const groups = robotsText.split(/\r?\n\s*\r?\n/);
  return groups.some((group) => {
    const lines = group
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => line && !line.startsWith('#'));

    const agents = lines
      .filter(line => /^User-agent:/i.test(line))
      .map(line => line.replace(/^User-agent:\s*/i, '').trim().toLowerCase());

    if (!agents.includes(userAgent.toLowerCase())) return false;

    return lines.some(line => /^Disallow:\s*\/\s*$/i.test(line));
  });
}

function parseJsonLd(html, url, fail) {
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (!scripts.length) {
    fail(`${url}: missing JSON-LD`);
    return [];
  }

  return scripts.flatMap((match) => {
    try {
      const parsed = JSON.parse(match[1]);
      return Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed];
    } catch (error) {
      fail(`${url}: invalid JSON-LD (${error.message})`);
      return [];
    }
  });
}

function hasCanonical(html, url) {
  const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `<link[^>]*rel=["']canonical["'][^>]*href=["']${escaped}\\/?["'][^>]*>`,
    'i'
  ).test(html);
}

async function collectReport(fetchImpl) {
  const failures = [];
  const warnings = [];

  function fail(message) {
    failures.push(message);
  }

  function warn(message) {
    warnings.push(message);
  }

  const deadline = AbortSignal.timeout(120_000);

  function request(url) {
    return fetchImpl(url, {
      redirect: 'manual',
      headers: {
        'User-Agent': 'HUNDESALON-NIKA-GSC-Audit/1.0',
        'Cache-Control': 'no-cache',
      },
      signal: AbortSignal.any([deadline, AbortSignal.timeout(12_000)]),
    });
  }

  async function fetchText(url) {
    const response = await request(url);
    const text = await response.text();
    return { response, text };
  }

  async function checkRedirect(from, to) {
    const response = await request(from);
    await response.body?.cancel();
    const location = response.headers.get('location') || '';
    const resolved = location ? new URL(location, from).toString() : '';

    if (![301, 302, 307, 308].includes(response.status)) {
      fail(`${from}: expected redirect to ${to}, got HTTP ${response.status}`);
      return;
    }

    if (resolved !== to) fail(`${from}: redirects to ${resolved || 'MISSING'}, expected ${to}`);
  }

  const robots = await fetchText(`${origin}/robots.txt`);
  if (!robots.response.ok) fail(`robots.txt: HTTP ${robots.response.status}`);
  if (!robots.text.includes(`Sitemap: ${sitemapUrl}`)) fail('robots.txt: missing sitemap directive');
  if (groupBlocksWholeSite(robots.text, '*')) fail('robots.txt: wildcard group blocks the whole site');
  if (groupBlocksWholeSite(robots.text, 'Googlebot')) fail('robots.txt: Googlebot group blocks the whole site');

  const sitemap = await fetchText(sitemapUrl);
  if (!sitemap.response.ok) fail(`sitemap.xml: HTTP ${sitemap.response.status}`);
  const urls = sitemapUrls(sitemap.text);
  if (urls.length > 1000) throw new Error('Unexpected sitemap size');
  if (urls.length < 5) fail('sitemap.xml: too few URLs found');
  if (!urls.includes(`${origin}/de/`)) fail('sitemap.xml: missing default German page');
  if (!urls.includes(`${origin}/ru/`) || !urls.includes(`${origin}/uk/`) || !urls.includes(`${origin}/en/`)) {
    fail('sitemap.xml: missing multilingual home pages');
  }

  await checkRedirect(`${origin}/`, canonicalRootUrl);
  const inspected = new Set([`${origin}/`, `${origin}/robots.txt`, sitemapUrl, ...indexUrls]);
  const remaining = [...new Set([...requiredLiveUrls, ...urls])].filter(url => !inspected.has(url));
  for (let i = 0; i < remaining.length; i += 4) {
    await Promise.all(remaining.slice(i, i + 4).map(async url => {
      const response = await request(url);
      await response.body?.cancel();
      if (!response.ok) fail(`${url}: HTTP ${response.status}`);
    }));
  }

  for (const url of indexUrls) {
    const { response, text } = await fetchText(url);
    if (!response.ok) {
      fail(`${url}: HTTP ${response.status}`);
      continue;
    }

    if (!text.includes('Leipzig')) fail(`${url}: missing Leipzig signal`);
    if (new RegExp('\\b' + 'Ber' + 'lin' + '\\b', 'i').test(text)) fail(`${url}: contains outdated city signal`);
    if (!text.includes('/assets/images/favicon/favicon.ico')) fail(`${url}: missing root favicon link`);
    if (!text.includes('/site.webmanifest')) fail(`${url}: missing manifest link`);
    if (!text.includes('logo-from-card-crown-512.png')) fail(`${url}: missing search logo signal`);
    if (!text.includes('social-preview-1200x630.png')) warn(`${url}: missing social preview image`);
    if (!hasCanonical(text, url)) warn(`${url}: canonical differs from requested URL`);

    const graph = parseJsonLd(text, url, fail);
    const types = graph.map(node => node?.['@type']).filter(Boolean);
    if (!types.includes('Organization')) fail(`${url}: missing Organization structured data`);
    if (!types.includes('WebSite')) fail(`${url}: missing WebSite structured data`);
    if (!types.includes('LocalBusiness')) fail(`${url}: missing LocalBusiness structured data`);

    const business = graph.find(node => node?.['@type'] === 'LocalBusiness');
    if (business?.address?.addressLocality !== 'Leipzig') fail(`${url}: LocalBusiness addressLocality is not Leipzig`);
    if (!JSON.stringify(business?.logo || '').includes('logo-from-card-crown-512.png')) fail(`${url}: LocalBusiness logo is not the search logo`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    property: 'sc-domain:hundesalon-nika.com',
    sitemap: sitemapUrl,
    urlCount: urls.length,
    checks: {
      requiredLiveUrls,
      rootRedirect: {
        from: `${origin}/`,
        to: canonicalRootUrl,
      },
      indexUrls,
    },
    warnings,
    failures,
  };
  return { urls, report };
}

// No filesystem access. Only the result of this invocation can feed the watcher.
export async function runPublicSeoAudit(fetchImpl = fetch) {
  const scope = 'public-seo';
  const indexing = 'unverified';
  try {
    const { report } = await collectReport(fetchImpl);
    const { generatedAt, urlCount, failures, warnings } = report;
    const sample = items => items.slice(0, 10).map(item => item.slice(0, 240));
    return {
      scope, indexing, ok: failures.length === 0, generatedAt, urlCount,
      failureCount: failures.length, warningCount: warnings.length,
      failures: sample(failures), warnings: sample(warnings),
    };
  } catch (error) {
    return {
      scope, indexing, ok: false, generatedAt: new Date().toISOString(), urlCount: null,
      failureCount: null, warningCount: null, failures: [], warnings: [],
      error: error.name === 'TimeoutError' ? 'timeout' : 'audit-unavailable',
    };
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--public-only') {
    const summary = await runPublicSeoAudit();
    console.log(JSON.stringify(summary));
    process.exitCode = summary.error ? 2 : summary.ok ? 0 : 1;
    return;
  }
  if (args.length && (args.length !== 1 || args[0] !== '--write-url-list')) {
    throw new Error('Usage: node tools/google-search-console-audit.js [--public-only | --write-url-list]');
  }

  const { report, urls } = await collectReport(fetch);
  const { failures, warnings } = report;
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  if (failures.length) {
    console.error('Google Search Console readiness audit failed:');
    for (const message of failures) console.error(`  ${message}`);
    console.error(`Report: ${path.relative(root, reportPath)}`);
    process.exitCode = 1;
    return;
  }

  console.log(`Google Search Console readiness passed for ${urls.length} sitemap URLs.`);
  if (warnings.length) {
    console.log('Warnings:');
    for (const message of warnings) console.log(`  ${message}`);
  }
  if (args.includes('--write-url-list')) {
    fs.writeFileSync(urlListPath, `${urls.join('\n')}\n`, 'utf8');
    console.log(`URL list: ${path.relative(root, urlListPath)}`);
  }
  console.log(`Report: ${path.relative(root, reportPath)}`);
}

if (import.meta.main) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}

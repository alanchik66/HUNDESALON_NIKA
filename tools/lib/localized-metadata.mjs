import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const origin = 'https://hundesalon-nika.com';
const languages = ['de', 'en', 'ru', 'uk'];
const brandImage = origin + '/assets/images/brand/social-preview-1200x630.png';

// Inspect only the static document head, without running scripts or following URLs.
export function pageMetadata(html, url) {
  const { pathname } = new URL(url);
  const lang = pathname.split('/')[1];
  const markup = html.replace(/<!--[\s\S]*?-->|(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1');
  const head = markup.split(/<\/head>/i, 1)[0];
  const attributes = tag => Object.fromEntries(Array.from(tag.matchAll(
    /\s([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+))/gs),
    ([, key, double, single, plain]) => [key.toLowerCase(), (double ?? single ?? plain).trim()]));
  const tags = Array.from(head.matchAll(/<(?:html|link|meta)\b[^>]*>/gi), ([tag]) => attributes(tag));
  const errors = [];
  function requireOne(name, matches, value) {
    if (matches.length !== 1 || matches[0] !== value) errors.push(name);
  }
  requireOne('lang', tags.filter(t => t.lang).map(t => t.lang), lang);
  requireOne('canonical', tags.filter(t => t.rel === 'canonical').map(t => t.href), url);
  for (const locale of [...languages, 'x-default']) {
    const target = locale === 'x-default' ? 'de' : locale;
    requireOne('hreflang ' + locale, tags.filter(t => t.rel === 'alternate' && t.hreflang === locale).map(t => t.href),
      origin + '/' + target + pathname.slice(3));
  }
  if (!/<title>\s*[^<\s]/i.test(head) || !tags.some(t => t.name === 'description' && t.content)) errors.push('title or description');
  if (tags.some(t => t.name === 'robots' && /\b(noindex|none)\b/i.test(t.content))) errors.push('noindex');
  for (const [tag, type] of markup.matchAll(/<(link|script)\b[^>]*>/gi)) {
    const { rel, href, src } = attributes(tag);
    const script = type.toLowerCase() === 'script';
    if (!script && !/^(?:preconnect|dns-prefetch|preload|modulepreload|prefetch)$/i.test(rel)) continue;
    const target = script ? src : href;
    if (target && /(^|\.)open-meteo\.com\.?$/i.test(new URL(target, url).hostname)) {
      errors.push('obsolete weather provider connection');
    }
    if (target && /(^|\.)(google-analytics\.com|googletagmanager\.com|clarity\.ms)\.?$/i.test(new URL(target, url).hostname)) {
      errors.push('analytics connection before choice');
    }
  }
  if (errors.length) throw Error(pathname + ' — ' + errors.join(', '));

  const additions = [];
  const meta = key => tags.find(t => t.property === key || t.name === key)?.content;
  const image = meta('og:image') || brandImage;
  if (!meta('og:image')) additions.push('<meta property="og:image" content="' + brandImage + '">');
  if (!meta('twitter:image')) additions.push('<meta name="twitter:image" content="' + image.replaceAll('"', '&quot;') + '">');
  if (!meta('twitter:card')) additions.push('<meta name="twitter:card" content="summary_large_image">');
  if (!tags.some(t => t.rel === 'manifest')) additions.push('<link rel="manifest" href="/site.webmanifest">');
  if (!additions.length) return html;
  if (!/<\/head>/i.test(html)) throw Error('Missing head end in ' + pathname);
  return html.replace(/<\/head>/i, () => additions.join('\n    ') + '\n  </head>');
}

export function inspectSiteMap(directory, { build = false } = {}) {
  const xml = readFileSync(join(directory, 'sitemap.xml'), 'utf8');
  const pages = new Set();
  const updates = [];
  for (const [, url] of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    const { pathname } = new URL(url);
    if (url !== origin + pathname || !/^\/(de|en|ru|uk)\/(?:[\w-]+(?:\/[\w-]+)*)?$/.test(pathname) || pages.has(url)) {
      throw Error('Unexpected or duplicate local sitemap URL');
    }
    const file = join(directory, pathname.slice(1) + (pathname.endsWith('/') ? 'index' : '') + '.html');
    const html = readFileSync(file, 'utf8');
    const next = pageMetadata(html, url);
    if (next !== html) updates.push({ file, next });
    pages.add(url);
  }
  for (const locale of languages) {
    if (!pages.has(origin + '/' + locale + '/')) throw Error('Missing homepage for ' + locale);
  }
  for (const url of pages) {
    const suffix = new URL(url).pathname.slice(3);
    if (languages.some(lang => !pages.has(origin + '/' + lang + suffix))) throw Error('Incomplete translations for ' + suffix);
  }
  if (build) for (const { file, next } of updates) writeFileSync(file, next);
  return { pages: pages.size, supplemented: updates.length };
}

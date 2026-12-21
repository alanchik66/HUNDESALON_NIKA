import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import htmlhint from 'htmlhint';

const origin = 'https://hundesalon-nika.com';
const languages = ['de', 'en', 'ru', 'uk'];
const brandImage = origin + '/assets/images/brand/social-preview-1200x630.png';

// Read metadata from the head and check connection targets throughout the document.
function inspectMarkup(html) {
  const parser = new htmlhint.HTMLParser();
  const tags = [];
  const connections = [];
  let headEnd = -1;
  let inTitle = false;
  let hasTitle = false;
  parser.addListener('tagstart', ({ tagName, attrs }) => {
    const type = tagName.toLowerCase();
    if (type === 'title' && headEnd < 0) inTitle = true;
    if (!['html', 'link', 'meta', 'script'].includes(type)) return;
    const attributes = Object.fromEntries(attrs.map(({ name, value }) => [name.toLowerCase(), value.trim()]));
    if (headEnd < 0 && type !== 'script') tags.push(attributes);
    if (type === 'link' || type === 'script') connections.push({ ...attributes, type });
  });
  parser.addListener('text', ({ raw }) => {
    if (inTitle && raw.trim()) hasTitle = true;
  });
  parser.addListener('tagend', ({ tagName, pos }) => {
    const type = tagName.toLowerCase();
    if (type === 'title' || type === 'head') inTitle = false;
    if (type === 'head' && headEnd < 0) headEnd = pos;
  });
  parser.parse(html);
  return { tags, connections, headEnd, hasTitle };
}

export function pageMetadata(html, url) {
  const { pathname } = new URL(url);
  const lang = pathname.split('/')[1];
  const { tags, connections, headEnd, hasTitle } = inspectMarkup(html);
  if (headEnd < 0) throw Error('Missing head end in ' + pathname);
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
  if (!hasTitle || !tags.some(t => t.name === 'description' && t.content)) errors.push('title or description');
  if (tags.some(t => t.name === 'robots' && /\b(noindex|none)\b/i.test(t.content))) errors.push('noindex');
  for (const { type, rel, href, src } of connections) {
    const script = type === 'script';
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
  return html.slice(0, headEnd) + additions.join('\n    ') + '\n  ' + html.slice(headEnd);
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

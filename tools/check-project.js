import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasOutdatedBusinessCity } from './lib/project-city-content.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requiredFiles = [
  'index.html',
  'de/index.html',
  'en/index.html',
  'ru/index.html',
  'uk/index.html',
  'robots.txt',
  'sitemap.xml',
  'sitemap-brand.xml',
  'indexnow-key.txt',
  'favicon.ico',
  'site.webmanifest',
  '_headers',
  '_redirects',
  'wrangler.toml',
];

const indexFiles = ['index.html', 'de/index.html', 'en/index.html', 'ru/index.html', 'uk/index.html'];
const ignoredDirs = new Set(['.git', 'node_modules', 'dist', 'output', 'temp', 'tmp', 'test-results', '.wrangler', 'Python']);
const failures = [];

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function assert(condition, message) {
  if (!condition) failures.push(message);
}

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!ignoredDirs.has(entry.name)) files.push(...walk(fullPath));
      continue;
    }

    if (entry.isFile()) files.push(fullPath);
  }

  return files;
}

for (const file of requiredFiles) {
  assert(fs.existsSync(path.join(root, file)), `Missing required project file: ${file}`);
}

if (fs.existsSync(path.join(root, 'data/documents.json'))) {
  const documentsSource = read('data/documents.json');
  assert(
    !/(?:ВАШ_|YOUR_|GOOGLE_DRIVE_FOLDER_ID)/i.test(documentsSource),
    'data/documents.json must not publish placeholder document links'
  );
}

if (fs.existsSync(path.join(root, 'workers/pages-proxy.js'))) {
  const workerConfigPath = path.join(root, 'workers/wrangler.toml');
  const workerSource = read('workers/pages-proxy.js');
  assert(fs.existsSync(workerConfigPath), 'Missing worker config: workers/wrangler.toml');
  assert(
    workerSource.includes('geolocation=(self)') &&
      workerSource.includes('microphone=(self)') &&
      /headers\.set\(\s*['"]Permissions-Policy['"]/.test(workerSource),
    'workers/pages-proxy.js must allow same-origin geolocation and microphone access in the final response'
  );

  if (fs.existsSync(workerConfigPath)) {
    const workerWrangler = read('workers/wrangler.toml');
    assert(
      /main\s*=\s*"pages-proxy\.js"/.test(workerWrangler),
      'workers/wrangler.toml must point main to pages-proxy.js'
    );
    assert(/routes\s*=\s*\[/.test(workerWrangler), 'workers/wrangler.toml must define routes');
  }
}

if (fs.existsSync(path.join(root, 'wrangler.toml'))) {
  const wrangler = read('wrangler.toml');
  assert(
    /pages_build_output_dir\s*=\s*"(dist|\.)"/.test(wrangler),
    'wrangler.toml must define pages_build_output_dir for Pages deploys'
  );
}

if (fs.existsSync(path.join(root, 'assets/js/site-shell.js'))) {
  const siteShell = read('assets/js/site-shell.js');
  const gallery = siteShell.match(/const galleryDesktopNavMarkup = `([\s\S]*?)`;/)?.[1] || '';
  assert(
    gallery.includes('<button type="button" class="btn-neon nav-dropdown-trigger') &&
      gallery.includes('aria-expanded="false" aria-controls="gallery-menu"') &&
      gallery.includes('id="gallery-menu"') &&
      ['galereya', 'do-i-posle'].every(route => gallery.includes(`<a href="\${pathPrefix}${route}.html"`)),
    'site-shell.js: the gallery button must control a submenu with both destinations'
  );
  assert(
    siteShell.includes('nav-gallery-dropdown'),
    'site-shell.js: desktop gallery nav must expose submenu markup'
  );
  const mobileGalleryMarkup = siteShell.match(/const galleryMobileNavMarkup = `([^`]+)`;/)?.[1] || '';
  for (const route of ['galereya', 'do-i-posle']) {
    assert(
      mobileGalleryMarkup.includes(`<a href="\${pathPrefix}${route}\${mobileExtension}"`),
      `site-shell.js: mobile navigation must expose a direct tile for ${route}`
    );
  }
  assert(
    siteShell.includes('${pathPrefix}blog/blog${mobileExtension}'),
    'site-shell.js: blog menu tile must use the localized blog/blog route'
  );
  assert(
    siteShell.includes('do-i-posle.html') && siteShell.includes('galleryAllHint'),
    'site-shell.js: gallery submenu must include before/after page and descriptive hints'
  );
}

if (fs.existsSync(path.join(root, 'assets/js/main.js'))) {
  const mainJs = read('assets/js/main.js');
  assert(mainJs.includes('initGalleryNavDropdown'), 'main.js: desktop gallery submenu toggle must be wired');
}

for (const lang of ['de', 'en', 'ru', 'uk']) {
  const blogPagePath = path.join(root, lang, 'blog', 'blog.html');
  assert(fs.existsSync(blogPagePath), `Missing blog page: ${lang}/blog/blog.html`);
  assert(
    !fs.existsSync(path.join(root, lang, 'blog', 'index.html')),
    `Legacy blog index must be removed: ${lang}/blog/index.html`
  );
  assert(!fs.existsSync(path.join(root, lang, 'blog.html')), `Legacy blog page must be removed: ${lang}/blog.html`);

  const blogPage = read(`${lang}/blog/blog.html`);
  // CF Pages 308-strips .html; public canonicals are extensionless.
  assert(
    blogPage.includes(`https://hundesalon-nika.com/${lang}/blog/blog`),
    `${lang}/blog/blog.html: canonical must point to /${lang}/blog/blog`
  );
  for (const hrefLang of ['de', 'en', 'ru', 'uk']) {
    assert(
      blogPage.includes(`hreflang="${hrefLang}"`) &&
        blogPage.includes(`https://hundesalon-nika.com/${hrefLang}/blog/blog`),
      `${lang}/blog/blog.html: missing hreflang="${hrefLang}" blog URL`
    );
  }
  assert(
    blogPage.includes('../../assets/js/site-shell.js'),
    `${lang}/blog/blog.html: asset paths must use ../../assets like de/blog/blog.html`
  );
}

for (const lang of ['de', 'en', 'ru', 'uk']) {
  const langDir = path.join(root, lang);
  if (!fs.existsSync(langDir)) continue;
  for (const file of walk(langDir)) {
    if (!file.endsWith('.html')) continue;
    const relativePath = path.relative(root, file).replaceAll(path.sep, '/');
    const content = fs.readFileSync(file, 'utf8');
    if (/onload="this\.media\s*=\s*'all'"/.test(content)) {
      failures.push(`${relativePath}: CSP blocks inline stylesheet onload; load the stylesheet normally`);
    }
    if (!relativePath.includes('/blog/') && /href=["']blog\.html["']/.test(content)) {
      failures.push(`${relativePath}: contains legacy root blog.html reference; use blog/blog.html`);
    }
  }
}

if (fs.existsSync(path.join(root, '_redirects'))) {
  const redirects = read('_redirects');
  for (const rule of [
    '/ /de/ 301',
    '/index.html /de/ 301',
    '/de/index.html /de/ 301',
    '/en/index.html /en/ 301',
    '/ru/index.html /ru/ 301',
    '/uk/index.html /uk/ 301',
    '/assets/images/logo.png /assets/images/brand/logo.png 301',
    '/assets/images/gallery1.jpg /assets/images/brand/hero-dog.jpg 301',
    '/assets/images/icon-pak/Gotovie%20iconki%20dlya%20saita/Home.png /assets/images/icons/home.png 301',
    '/de/blog.html /de/blog/blog 301',
    '/en/blog.html /en/blog/blog 301',
    '/ru/blog.html /ru/blog/blog 301',
    '/uk/blog.html /uk/blog/blog 301',
    '/de/blog/ /de/blog/blog 301',
    '/en/blog/ /en/blog/blog 301',
    '/ru/blog/ /ru/blog/blog 301',
    '/uk/blog/ /uk/blog/blog 301',
  ]) {
    assert(redirects.includes(rule), `_redirects missing canonical rule: ${rule}`);
  }
}

if (fs.existsSync(path.join(root, 'sitemap.xml'))) {
  const sitemap = read('sitemap.xml');
  for (const lang of ['de', 'en', 'ru', 'uk']) {
    assert(
      sitemap.includes(`https://hundesalon-nika.com/${lang}/blog/blog</loc>`),
      `sitemap.xml missing blog page URL for ${lang}`
    );
  }
}

for (const file of indexFiles) {
  if (!fs.existsSync(path.join(root, file))) continue;

  // Skip root index.html - it's just a redirect
  if (file === 'index.html') continue;

  const html = read(file);
  assert(html.includes('Leipzig'), `${file}: missing Leipzig geo signal`);
  assert(html.includes('"addressLocality": "Leipzig"'), `${file}: JSON-LD addressLocality must be Leipzig`);
  assert(html.includes('"streetAddress": "Untere Eichstädtstraße 38"'), `${file}: JSON-LD streetAddress is missing`);
  assert(html.includes('"postalCode": "04299"'), `${file}: JSON-LD postalCode is missing`);
  assert(
    html.includes('/favicon.ico') || html.includes('/assets/images/favicon/favicon.ico'),
    `${file}: missing favicon.ico link`
  );
  assert(html.includes('/site.webmanifest'), `${file}: missing web manifest link`);
  assert(html.includes('logo-from-card-crown-512.png'), `${file}: missing opaque search logo structured signal`);

  for (const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(match[1]);
    } catch (error) {
      failures.push(`${file}: invalid JSON-LD (${error.message})`);
    }
  }
}

if (fs.existsSync(path.join(root, 'robots.txt'))) {
  const robots = read('robots.txt');
  assert(robots.includes('Sitemap: https://hundesalon-nika.com/sitemap.xml'), 'robots.txt must point to sitemap.xml');
  assert(robots.includes('sitemap-brand.xml'), 'robots.txt must point to sitemap-brand.xml');
  assert(robots.includes('Content-Signal:'), 'robots.txt should declare Content-Signal preferences');
  assert(robots.includes('GPTBot'), 'robots.txt should include explicit AI bot rules');
}

if (fs.existsSync(path.join(root, 'sitemap.xml'))) {
  const sitemap = read('sitemap.xml');
  for (const url of ['/de/', '/en/', '/ru/', '/uk/']) {
    assert(sitemap.includes(`https://hundesalon-nika.com${url}`), `sitemap.xml missing ${url}`);
  }
  assert(
    !sitemap.includes('<loc>https://hundesalon-nika.com/</loc>'),
    'sitemap.xml should not include the redirecting root URL'
  );
}

if (fs.existsSync(path.join(root, 'indexnow-key.txt'))) {
  const key = read('indexnow-key.txt').trim();
  assert(/^[a-f0-9]{32,128}$/i.test(key), 'indexnow-key.txt must contain a 32-128 character hex key');
  assert(read('_headers').includes('/indexnow-key.txt'), '_headers must include cache policy for indexnow-key.txt');
}

for (const match of read('assets/js/before-after.js').matchAll(
  /['"](?:\.\.\/|\/)?(assets\/images\/[^'"?]+\.(?:jpg|png|webp))['"]/g
)) {
  assert(fs.existsSync(path.join(root, match[1])), `Missing before-after asset: ${match[1]}`);
}

for (const file of [
  'assets/images/favicon/favicon.ico',
  'assets/images/favicon/favicon-48x48.png',
  'assets/images/favicon/favicon-64x64.png',
  'assets/images/favicon/favicon-128x128.png',
  'assets/images/favicon/favicon-384x384.png',
  'assets/images/favicon/favicon-search-512.png',
  'assets/images/favicon/android-chrome-512x512.png',
  'assets/images/favicon/maskable-icon-512x512.png',
  'assets/images/favicon/mstile-150x150.png',
  'assets/images/brand/logo.png',
  'assets/images/brand/search-logo-clear-512.png',
  'assets/images/brand/social-preview-1200x630.png',
  'assets/images/brand/hero-dog.jpg',
  'assets/images/icons/home.png',
]) {
  assert(fs.existsSync(path.join(root, file)), `Missing brand search asset: ${file}`);
}

for (const lang of ['de', 'en', 'ru', 'uk']) {
  const langDir = path.join(root, lang);
  if (!fs.existsSync(langDir)) continue;

  for (const file of walk(langDir)) {
    if (!file.endsWith('.html')) continue;

    const relativePath = path.relative(root, file).replaceAll(path.sep, '/');
    const content = fs.readFileSync(file, 'utf8');
    if (!content.includes('data-newsletter-form')) continue;

    assert(content.includes('newsletter-form__label'), `${relativePath}: missing newsletter-form__label`);
    assert(
      content.includes(`id="newsletter-email-${lang}"`),
      `${relativePath}: missing newsletter-email-${lang} input id`
    );
    assert(
      content.includes(`for="newsletter-email-${lang}"`),
      `${relativePath}: newsletter label for attribute must target newsletter-email-${lang}`
    );
  }
}

const staleImagePatterns = [
  { pattern: /icon-pak\/Gotovie(?:%20| )iconki(?:%20| )dlya(?:%20| )saita/i, label: 'legacy icon-pak path' },
  { pattern: /\/assets\/images\/gallery[1-6]\.jpg/i, label: 'legacy gallery slide path' },
  { pattern: /\/assets\/images\/logo\.png/i, label: 'legacy root logo path' },
  { pattern: /gallery-before-\d+\.jpg/i, label: 'legacy before-after filename' },
];

for (const file of [
  'functions/_lib/draft-service.js',
  'functions/seo-generate.js',
  'functions/_lib/ai-policy.js',
  '.dev.vars.example',
]) {
  if (fs.existsSync(path.join(root, file))) {
    assert(!/deepseek/i.test(read(file)), `${file}: removed AI fallback must not be reintroduced`);
  }
}

const staleImageScanRoots = ['assets', 'de', 'en', 'ru', 'uk'];
const staleImageScanFiles = ['index.html', 'sw.js', 'sitemap-brand.xml'];

function collectStaleImageScanFiles() {
  const files = staleImageScanFiles
    .map(relativePath => path.join(root, relativePath))
    .filter(filePath => fs.existsSync(filePath));

  for (const scanRoot of staleImageScanRoots) {
    const absoluteRoot = path.join(root, scanRoot);
    if (!fs.existsSync(absoluteRoot)) continue;
    files.push(...walk(absoluteRoot));
  }

  return files;
}

for (const file of collectStaleImageScanFiles()) {
  const relativePath = path.relative(root, file).replaceAll(path.sep, '/');
  if (!/\.(?:html|xml|js|css)$/i.test(relativePath)) continue;

  const content = fs.readFileSync(file, 'utf8');
  for (const { pattern, label } of staleImagePatterns) {
    if (pattern.test(content)) {
      failures.push(`${relativePath}: contains ${label}`);
    }
  }
}

function readMetaDescription(html) {
  const patterns = [
    /<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i,
    /<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["'][^>]*>/i,
    /<meta\s+[\s\S]*?name=["']description["'][\s\S]*?content=["']([^"']*)["'][\s\S]*?\/?>/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      return match[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    }
  }

  return '';
}

const minMetaDescription = 160;
const maxMetaDescription = 170;

for (const lang of ['de', 'en', 'ru', 'uk']) {
  const langDir = path.join(root, lang);
  if (!fs.existsSync(langDir)) continue;

  for (const file of walk(langDir)) {
    if (!file.endsWith('.html')) continue;
    const relativePath = path.relative(root, file).replaceAll(path.sep, '/');
    const description = readMetaDescription(fs.readFileSync(file, 'utf8'));
    if (description.length < minMetaDescription) {
      failures.push(`${relativePath}: meta description too short (${description.length}, min ${minMetaDescription})`);
    }
    if (description.length > maxMetaDescription) {
      failures.push(`${relativePath}: meta description too long (${description.length}, max ${maxMetaDescription})`);
    }
  }
}

for (const file of indexFiles) {
  if (file === 'index.html' || !fs.existsSync(path.join(root, file))) continue;
  const html = read(file);
  assert(html.includes('google.com/maps'), `${file}: JSON-LD sameAs should include Google Maps profile`);
}

for (const file of walk(root)) {
  const relativePath = path.relative(root, file).replaceAll(path.sep, '/');
  if (relativePath.includes('node_modules/') || relativePath.includes('.git/')) continue;
  if (!/\.(?:html|xml|txt|js|css|md|json|toml|cjs|mjs)$/i.test(relativePath)) continue;

  const content = fs.readFileSync(file, 'utf8');
  if (hasOutdatedBusinessCity(relativePath, content)) {
    failures.push(`${relativePath}: contains outdated city name`);
  }

  if (/^(?:de|en|ru|uk)\/.+\.html$/i.test(relativePath) && content.includes('class="nav-main"')) {
    failures.push(
      `${relativePath}: contains static nav-main markup; run "npm run shell:strip" and rely on site-shell.js`
    );
  }
}

if (failures.length) {
  console.error('Project checks failed:');
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}

console.log('Project configuration checks passed.');

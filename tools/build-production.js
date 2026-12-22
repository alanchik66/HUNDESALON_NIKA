import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import {
  assertProductionAssetContent,
  assertProductionSourcePath,
  isProductionSourceOnlyPath,
} from './lib/production-assets.mjs';
import { minifyHeaderWeatherStyleTemplate } from './lib/production-style-template.mjs';
import { packWeatherPlaces } from './lib/weather-place-index.mjs';
import { stripLocalDevRefreshBootstrap } from './lib/production-dev-refresh.mjs';
import { stripOwnedSiteLoaderMarkup } from './lib/production-site-loader.mjs';
import { stampWeatherRuntimeVersions } from './lib/weather-asset-versions.mjs';
import { annotateLocalizedPages } from './lib/page-copy-build.mjs';
import { inspectSiteMap } from './lib/localized-metadata.mjs';
import { COPY_ENTRIES } from './lib/production-build-inputs.mjs';
import { PREVIEW_BUILD_REFRESH_PATH, PREVIEW_BUILD_REFRESH_SCRIPT, PREVIEW_BUILD_VERSION } from './lib/preview-build-refresh.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const previewId = process.env.HUNDESALON_PREVIEW_BUILD_ID;
if (previewId && !/^\.build-[a-zA-Z0-9]+$/.test(previewId)) throw new Error('Invalid local preview build directory.');
const previewDirectory = previewId ? path.join(root, 'output/local-preview', previewId) : null;
if (previewDirectory && path.relative(previewDirectory, fs.realpathSync(previewDirectory))) {
  throw new Error('The local preview build directory must stay inside the project.');
}
const dist = previewDirectory ? path.join(previewDirectory, 'dist') : path.join(root, 'dist');
const MAX_PAGES_FILE_BYTES = 24 * 1024 * 1024;

const VERSIONED_ASSET_EXTENSIONS = new Set(['.css', '.js']);
const LOCAL_ASSET_REFERENCE =
  /((?:src|href)=["'](?:\/|(?:\.\.?\/)*)assets\/(?:css|js)\/[^"'?]+\.(?:css|js))(?:\?[^"']*)?(["'])/gi;

const PRODUCTION_MINIFY_ASSETS = [
  'assets/css/site-loader.css',
  'assets/js/paw-loader-scene.js',
  'assets/js/site-loader.js',
  'assets/js/weather-meteor-scene.js',
  'assets/js/weather-loading-scene.js',
  'assets/js/weather-forecast-tile-scenes.js',
  'assets/js/weather-forecast-tile-renderer.js',
  'assets/js/weather-forecast-lightning.js',
  'assets/js/weather-forecast-night.js',
  'assets/js/header-weather-placement.js',
  'assets/js/weather-rain-glass.js',
  'assets/js/booking-draft-photo.js',
  'assets/js/site-select.js',
  'assets/js/weather-solar-time.js',
  'assets/css/motion-visibility.css',
  'assets/js/motion-visibility.js',
  'assets/js/pwa.js',
  'assets/css/style.css',
  'assets/css/page-modules.css',
  'assets/css/price-booking-flow.css',
  'assets/css/service-card-glass.css',
  'assets/js/site-shell.js',
  'assets/js/main.js',
  'assets/js/page-modules.js',
  'assets/js/service-card-glass.js',
  'assets/js/tooltip.js',
  'assets/js/newsletter.js',
  'assets/js/sendpulse-integrations.js',
  'assets/css/ai-chat.css',
  'assets/css/noto-color-emoji.css',
  'assets/js/ai-chat.js',
  'assets/js/testimonials.js',
];

const SKIP_RELATIVE_PATHS = new Set([
  '3d-weather-codrops-main/dist-widget/assets/Moon/Moon_NASA_LRO_23k_Topo.usdz',
  '3d-weather-codrops-main/dist-widget/assets/Moon/mission_2160p30.mp4',
  '3d-weather-codrops-main/dist-widget/assets/Moon/mission_720p30.mp4',
  '3d-weather-codrops-main/dist-widget/assets/Moon/moon_texture_23k.png',
  '3d-weather-codrops-main/dist-widget/assets/Moon/moon_texture_web.png',
]);

function readIgnoredProductionPaths() {
  try {
    const output = execFileSync(
      'git',
      ['ls-files', '--others', '-i', '--exclude-standard', '-z', '--', ...COPY_ENTRIES],
      {
        cwd: root,
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
    return new Set(
      output
        .toString('utf8')
        .split('\0')
        .filter(Boolean)
        .map(relativePath => relativePath.replaceAll('\\', '/'))
    );
  } catch (error) {
    throw new Error(`Unable to resolve Git-ignored production inputs: ${error.message}`);
  }
}

const ignoredProductionPaths = readIgnoredProductionPaths();
const skippedProductionPaths = new Set();

function copyRecursive(source, target) {
  if (!fs.existsSync(source)) return;

  const stat = assertProductionSourcePath(root, source);
  if (stat.isDirectory()) {
    fs.mkdirSync(target, { recursive: true });
    if (source === path.join(root, 'assets', 'data', 'weather-places')) {
      packWeatherPlaces(root, source, target);
      return;
    }
    for (const entry of fs.readdirSync(source)) {
      copyRecursive(path.join(source, entry), path.join(target, entry));
    }
    return;
  }

  const relativeSource = path.relative(root, source).replaceAll('\\', '/');
  if (
    SKIP_RELATIVE_PATHS.has(relativeSource) ||
    ignoredProductionPaths.has(relativeSource) ||
    isProductionSourceOnlyPath(relativeSource)
  ) {
    skippedProductionPaths.add(relativeSource);
    return;
  }

  if (stat.size > MAX_PAGES_FILE_BYTES) {
    console.warn(
      `Skipped oversized file for Pages deploy: ${relativeSource} (${Math.round(stat.size / (1024 * 1024))} MB)`
    );
    return;
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  assertProductionAssetContent(source);
  fs.copyFileSync(source, target);
}

function ensureLeafletVendorBundle() {
  const vendorJs = path.join(root, 'assets/vendor/leaflet/1.9.4/leaflet.js');
  const sourceJs = path.join(root, 'node_modules/leaflet/dist/leaflet.js');
  if (fs.existsSync(vendorJs) || !fs.existsSync(sourceJs)) {
    return;
  }

  const vendorDir = path.join(root, 'assets/vendor/leaflet/1.9.4');
  const sourceDir = path.join(root, 'node_modules/leaflet/dist');
  fs.mkdirSync(path.join(vendorDir, 'images'), { recursive: true });
  for (const fileName of ['leaflet.css', 'leaflet.js']) {
    fs.copyFileSync(path.join(sourceDir, fileName), path.join(vendorDir, fileName));
  }
  for (const imageName of fs.readdirSync(path.join(sourceDir, 'images'))) {
    fs.copyFileSync(path.join(sourceDir, 'images', imageName), path.join(vendorDir, 'images', imageName));
  }
  console.log('Copied Leaflet vendor assets from node_modules.');
}

function emptyDirectory(directory) {
  fs.mkdirSync(directory, { recursive: true });
  for (const entry of fs.readdirSync(directory)) {
    fs.rmSync(path.join(directory, entry), {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 250,
    });
  }
}

function assertNoSecretArtifacts(directory) {
  const forbiddenName = /(?:^|\/)(?:\.dev\.vars(?:\.|$)|.*\.token$|__dev_service_gateway_key\.txt$|\.cloudflare-.*)$/i;
  const forbiddenContent = /(?:SERVICE_GATEWAY_API_KEY|CLOUDFLARE_API_TOKEN)\s*=/;

  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      const relativePath = path.relative(directory, fullPath).replaceAll('\\', '/');
      if (forbiddenName.test(relativePath)) {
        throw new Error(`Refusing production build: secret-like artifact found in dist/${relativePath}`);
      }
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (entry.isFile() && fs.statSync(fullPath).size <= 2 * 1024 * 1024) {
        const content = fs.readFileSync(fullPath, 'utf8');
        if (forbiddenContent.test(content)) {
          throw new Error(`Refusing production build: secret assignment found in dist/${relativePath}`);
        }
      }
    }
  }

  walk(directory);
}

ensureLeafletVendorBundle();

// Rebuild maintained weather modules before clearing the previous production bundle.
// The historical runtime remains a verified vendor/baseline input for rollback.
const weatherCandidate = previewDirectory
  ? path.join(previewDirectory, 'weather') : path.join(root, 'output', 'weather-production');
execFileSync(
  process.execPath,
  [path.join(root, '3d-weather-codrops-main', 'scripts', 'build.mjs'), '--out-dir', weatherCandidate],
  { cwd: root, stdio: 'inherit' }
);
const weatherManifest = JSON.parse(
  fs.readFileSync(path.join(root, '3d-weather-codrops-main', 'build-manifest.json'), 'utf8')
);

if (previewDirectory) fs.mkdirSync(dist);
else emptyDirectory(dist);

for (const entry of COPY_ENTRIES) {
  copyRecursive(path.join(root, entry), path.join(dist, entry));
}

// A production artifact stays independent of the workstation's localhost refresh watcher.
// Strip before content-version computation, leaving source/local preview behavior intact.
const productionShellFile = path.join(dist, 'assets/js/site-shell.js');
fs.writeFileSync(productionShellFile, stripLocalDevRefreshBootstrap(fs.readFileSync(productionShellFile, 'utf8')).code);

for (const entry of weatherManifest.entries) {
  for (const file of [entry.output, `${entry.output}.map`]) {
    fs.copyFileSync(path.join(weatherCandidate, file), path.join(dist, '3d-weather-codrops-main', 'dist-widget', file));
  }
}
for (const { file } of weatherManifest.vendorInputs) {
  fs.copyFileSync(path.join(weatherCandidate, file), path.join(dist, '3d-weather-codrops-main', 'dist-widget', file));
}
console.log(`Built ${weatherManifest.entries.length} weather modules from maintained sources.`);

if (skippedProductionPaths.size > 0) {
  console.log(`Skipped ${skippedProductionPaths.size} local/source-only production asset(s).`);
}

const metadata = inspectSiteMap(dist, { build: true });
console.log(`Sitemap metadata checked for ${metadata.pages} pages, supplemented ${metadata.supplemented}.`);

function minifyProductionAssets(directory) {
  for (const relativePath of PRODUCTION_MINIFY_ASSETS) {
    const target = path.join(directory, relativePath);
    if (!fs.existsSync(target)) continue;
    const loader = path.extname(target).toLowerCase() === '.css' ? 'css' : 'js';
    let source = fs.readFileSync(target, 'utf8');
    if (relativePath === 'assets/js/site-shell.js') {
      source = minifyHeaderWeatherStyleTemplate(source).code;
      source = minifyHeaderWeatherStyleTemplate(source, { target: 'HEADER_WEATHER_SKY_BACKDROP_STYLES' }).code;
    }
    const result = transformSync(source, {
      loader,
      minify: true,
      legalComments: 'none',
      sourcefile: relativePath,
    });
    fs.writeFileSync(target, result.code, 'utf8');
  }
}

function deployAssetVersion() {
  if (process.env.DEPLOY_ASSET_VERSION?.trim()) {
    return process.env.DEPLOY_ASSET_VERSION.trim();
  }
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const files = [];

  function collect(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        collect(fullPath);
      } else if (entry.isFile() && VERSIONED_ASSET_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        files.push(fullPath);
      }
    }
  }

  collect(path.join(dist, 'assets'));
  for (const entry of weatherManifest.entries) {
    files.push(path.join(dist, '3d-weather-codrops-main', 'dist-widget', entry.output));
  }
  for (const vendor of weatherManifest.vendorInputs) {
    files.push(path.join(dist, '3d-weather-codrops-main', 'dist-widget', vendor.file));
  }
  const contentHash = createHash('sha256');
  contentHash.update(JSON.stringify(PRODUCTION_MINIFY_ASSETS));
  for (const file of files.sort()) {
    contentHash.update(path.relative(dist, file).replaceAll('\\', '/'));
    contentHash.update(fs.readFileSync(file));
  }
  const digest = contentHash.digest('hex').slice(0, 8);

  try {
    const hash = execSync('git rev-parse --short HEAD', { cwd: root, encoding: 'utf8' }).trim();
    return `${date}-prod-${hash}-${digest}`;
  } catch {
    return `${date}-prod-${digest}`;
  }
}

function stampDistAssetVersions(directory, version) {
  let htmlFiles = 0;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.name.endsWith('.html')) continue;

      const original = fs.readFileSync(fullPath, 'utf8');
      let next = original.replace(LOCAL_ASSET_REFERENCE, `$1?v=${version}$2`);
      // CSP blocks inline onload handlers, leaving deferred stylesheets stuck at media="print".
      next = next.replace(/\s+media="print"\s+onload="this\.media\s*=\s*'all'"/g, '');
      if (previewDirectory && /^(?:de|en|ru|uk)[\\/]/.test(path.relative(dist, fullPath))) {
        next = next.replace(/<\/head>/i, `<meta name="deploy-asset-version" content="${version}">\n<script defer src="${PREVIEW_BUILD_REFRESH_PATH}"></script>\n</head>`);
      }
      if (next !== original) {
        fs.writeFileSync(fullPath, next, 'utf8');
        htmlFiles += 1;
      }
    }
  }

  walk(directory);
  fs.mkdirSync(path.join(directory, 'config'), { recursive: true });
  fs.writeFileSync(path.join(directory, 'config', 'deploy-asset-version.txt'), `${version}\n`, 'utf8');
  return htmlFiles;
}

function assertLocalAssetVersions(directory, version) {
  const invalid = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.name.endsWith('.html')) continue;

      const html = fs.readFileSync(fullPath, 'utf8');
      const pattern = new RegExp(LOCAL_ASSET_REFERENCE.source, LOCAL_ASSET_REFERENCE.flags);
      for (const match of html.matchAll(pattern)) {
        if (!match[0].includes(`?v=${version}`)) {
          invalid.push(`${path.relative(directory, fullPath).replaceAll('\\', '/')}: ${match[0]}`);
        }
      }
    }
  }

  walk(directory);
  if (invalid.length > 0) {
    throw new Error(`Unversioned local JS/CSS references in production build:\n${invalid.join('\n')}`);
  }
}

function normalizePublicContact(directory) {
  let htmlFiles = 0;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.name.endsWith('.html')) continue;
      const original = fs.readFileSync(fullPath, 'utf8');
      const next = original.replaceAll('support@hundesalon-nika.com', 'info@hundesalon-nika.com');
      if (next !== original) {
        fs.writeFileSync(fullPath, next, 'utf8');
        htmlFiles += 1;
      }
    }
  }

  walk(directory);
  return htmlFiles;
}

function deferNonCriticalScripts(directory, version) {
  let htmlFiles = 0;
  const scriptPattern = /\s*<script\s+src="[^"]*(?:newsletter|testimonials|tooltip)\.js\?[^"\s]+"[^>]*><\/script>/g;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.name.endsWith('.html')) continue;
      const original = fs.readFileSync(fullPath, 'utf8');
      if (!scriptPattern.test(original)) {
        scriptPattern.lastIndex = 0;
        continue;
      }
      scriptPattern.lastIndex = 0;
      const prefix = path.relative(path.dirname(fullPath), path.join(directory, 'assets/js')).replaceAll('\\', '/');
      const loader = `\n<script src="${prefix}/non-critical-loader.js?v=${version}"></script>`;
      const next = original.replace(scriptPattern, '').replace('</body>', `${loader}\n</body>`);
      if (next !== original) {
        fs.writeFileSync(fullPath, next, 'utf8');
        htmlFiles += 1;
      }
    }
  }

  walk(directory);
  return htmlFiles;
}

function injectSendPulseIntegrations(directory, version, enablePush = true) {
  let htmlFiles = 0;
  const integrationScriptPattern = /\s*<script\s+src="[^"]*sendpulse-integrations\.js\?[^"\s]+"[^>]*><\/script>/g;
  const aiChatScriptPattern = /\s*<script\s+src="[^"]*ai-chat\.js\?[^"\s]+"[^>]*><\/script>/g;
  const aiChatStylePattern = /\s*<link\s+[^>]*href="[^"]*ai-chat\.css\?[^"\s]+"[^>]*>/g;
  const liveChatScriptPattern = /\s*<script\s+src="https:\/\/cdn\.pulse\.is\/livechat\/loader\.js"[^>]*><\/script>/g;
  const popupScriptPattern = /\s*<script\s+src="https:\/\/static\.sppopups\.com\/assets\/loader\.js"[^>]*><\/script>/g;
  const pushScriptPattern =
    /\s*<script\s+charset="UTF-8"\s+src="(?:https:)?\/\/web\.webpushs\.com\/js\/push\/ad3860c1c56016022bf413f3d7ab36f6_1\.js"\s+async><\/script>/g;
  const pushHomePages = new Set(['de/index.html', 'en/index.html', 'ru/index.html', 'uk/index.html']);

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.name.endsWith('.html')) continue;

      const relativePath = path.relative(directory, fullPath).replaceAll('\\', '/');
      if (relativePath === 'telegram-menu.html' || relativePath === 'assets/frames/contact-map.html') continue;

      const original = fs.readFileSync(fullPath, 'utf8');
      const cleaned = original
        .replace(integrationScriptPattern, '')
        .replace(aiChatScriptPattern, '')
        .replace(aiChatStylePattern, '')
        .replace(liveChatScriptPattern, '')
        .replace(popupScriptPattern, '')
        .replace(pushScriptPattern, '');

      const scriptPrefix = path
        .relative(path.dirname(fullPath), path.join(directory, 'assets/js'))
        .replaceAll('\\', '/');
      const stylePrefix = path
        .relative(path.dirname(fullPath), path.join(directory, 'assets/css'))
        .replaceAll('\\', '/');
      const stylesheet = [
        `<link rel="stylesheet" href="${stylePrefix}/noto-color-emoji.css?v=${version}">`,
        `<link rel="stylesheet" href="${stylePrefix}/ai-chat.css?v=${version}">`,
      ].join('\n');
      const loaders = [
        `<script src="${scriptPrefix}/sendpulse-integrations.js?v=${version}"></script>`,
        `<script src="${scriptPrefix}/ai-chat.js?v=${version}"></script>`,
      ].join('\n');
      const pushLoader = enablePush && pushHomePages.has(relativePath)
        ? '<script charset="UTF-8" src="//web.webpushs.com/js/push/ad3860c1c56016022bf413f3d7ab36f6_1.js" async></script>'
        : '';
      const next = cleaned
        .replace('</head>', `${stylesheet}${pushLoader ? `\n${pushLoader}` : ''}\n</head>`)
        .replace('</body>', `\n${loaders}\n</body>`);
      if (next !== original) {
        fs.writeFileSync(fullPath, next, 'utf8');
        htmlFiles += 1;
      }
    }
  }

  walk(directory);
  return htmlFiles;
}

function injectSiteLoader(directory, version) {
  let htmlFiles = 0;
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.name.endsWith('.html')) continue;
      const original = fs.readFileSync(fullPath, 'utf8');
      // Isolated frames, admin documents and redirect pages keep their own lifecycle.
      if (!/<script\b[^>]*src=["'][^"']*\/main\.js(?:\?[^"']*)?["']/i.test(original)) continue;
      const prefix = path.relative(path.dirname(fullPath), path.join(directory, 'assets')).replaceAll('\\', '/');
      const stylesheet = `<link rel="stylesheet" href="${prefix}/css/site-loader.css?v=${version}">`;
      const sceneScript = `<script src="${prefix}/js/paw-loader-scene.js?v=${version}"></script>`;
      const script = `<script src="${prefix}/js/site-loader.js?v=${version}"></script>`;
      const cleaned = stripOwnedSiteLoaderMarkup(original);
      const next = cleaned.replace(/<head\b[^>]*>/i, match => `${match}\n${stylesheet}\n${sceneScript}\n${script}`);
      if (next !== original) {
        fs.writeFileSync(fullPath, next, 'utf8');
        htmlFiles += 1;
      }
    }
  }
  walk(directory);
  return htmlFiles;
}

const assetVersion = deployAssetVersion();
if (previewDirectory) {
  if (!PREVIEW_BUILD_VERSION.test(assetVersion)) throw new Error('Invalid preview build version.');
  fs.writeFileSync(path.join(dist, PREVIEW_BUILD_REFRESH_PATH.slice(1)), PREVIEW_BUILD_REFRESH_SCRIPT, 'utf8');
}
const versionedWeather = stampWeatherRuntimeVersions(dist, weatherManifest, assetVersion);
minifyProductionAssets(dist);
const stamped = stampDistAssetVersions(dist, assetVersion);
assertNoSecretArtifacts(dist);
const publicContactFiles = normalizePublicContact(dist);
const deferredScriptFiles = deferNonCriticalScripts(dist, assetVersion);
const sendPulseFiles = injectSendPulseIntegrations(dist, assetVersion, !previewDirectory);
const siteLoaderFiles = injectSiteLoader(dist, assetVersion);
annotateLocalizedPages(dist, assetVersion);
assertLocalAssetVersions(dist, assetVersion);

console.log(previewDirectory ? 'Local preview candidate built.' : 'Production bundle created in dist/.');
console.log(`Asset cache version: ${assetVersion} (${stamped} HTML files stamped).`);
console.log(
  `Weather runtime versioned: ${versionedWeather.files} maintained modules, ${versionedWeather.references} references.`
);
console.log(`Public contact normalized in ${publicContactFiles} HTML files.`);
console.log(`Deferred non-critical scripts in ${deferredScriptFiles} HTML files.`);
console.log(`Injected SendPulse integrations in ${sendPulseFiles} HTML files.`);
console.log(`Injected early site loader in ${siteLoaderFiles} HTML files.`);

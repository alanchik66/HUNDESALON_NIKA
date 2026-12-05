import { PREVIEW_VISITOR_ACTIONS_PATH, PREVIEW_VISITOR_ACTIONS_SCRIPT } from '../../tools/lib/preview-visitor-actions.mjs';
import { PREVIEW_BUILD_REFRESH_PATH, PREVIEW_BUILD_REFRESH_SCRIPT, PREVIEW_BUILD_VERSION } from '../../tools/lib/preview-build-refresh.js';

const SITE = 'https://hundesalon-nika.com';
const VERSION_PATH = '/config/deploy-asset-version.txt';
export const buildVersion = PREVIEW_BUILD_VERSION;
const publicReads = new Map([
  ['/api/weather', ['latitude', 'longitude', 'lang', 'timezone', 'location']],
  ['/reverse-geocode', ['lat', 'lon', 'lang', 'accept-language']],
  ['/api/maps-config', []],
  ['/api/satellite-clouds', []],
  ['/api/site-media', ['id']],
  ['/api/site-comparisons', ['id', 'side', 'locale']],
  ['/payment', []],
  ['/booking-availability', ['date']],
  ['/blog', ['lang', 'slug']],
]);
const mapFrame = /^\/assets\/frames\/contact-map(?:\.html)?$/;
const localePage = /^\/(de|en|ru|uk)(?:\/|$)/;
const hiddenPages = /^\/(?:de|en|ru|uk)\/(?:promotions|shop)(?:\.html)?\/?$/i;
const rootPaths = new Set(['/index.html', '/404', '/404.html', '/reviews', '/reviews.html', '/telegram-menu', '/telegram-menu.html', '/favicon.ico', '/site.webmanifest', '/browserconfig.xml']);
const assetDirectory = /^\/(?:assets|config|data|3d-weather-codrops-main\/dist-widget)\//;

export function isPreviewAsset(path) {
  if (/[\\%\u0000-\u001f]/u.test(path) || path.split('/').some(part => part.startsWith('.'))) return false;
  if (/\.(?:token|pem|key|sqlite|db|pfx|p12|env|map)$/i.test(path)) return false;
  if (/(?:^|\/)(?:admin(?:[.-]|\/|$)|site-admin(?:[.-]|\/|$)|sw\.js$|sp-push-worker-fb\.js$)/i.test(path)) return false;
  return rootPaths.has(path) || localePage.test(path) || assetDirectory.test(path);
}

function withPreviewHeaders(response, { iframe = false, rewritten = false } = {}) {
  const headers = new Headers(response.headers);
  headers.delete('Set-Cookie');
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  headers.set('X-Hundesalon-Origin', 'cloudflare-hosted-preview');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cache-Control', 'private, no-store');
  headers.set('Content-Security-Policy', iframe ? "frame-ancestors 'self'" : "frame-ancestors 'none'");
  headers.set('X-Frame-Options', iframe ? 'SAMEORIGIN' : 'DENY');
  headers.set('Referrer-Policy', iframe ? 'strict-origin-when-cross-origin' : 'no-referrer');
  if (rewritten) for (const name of ['content-length', 'etag', 'last-modified']) headers.delete(name);
  return new Response(response.body, { status: response.status, headers });
}

function allowedHeaders(request, dynamic) {
  const headers = new Headers();
  for (const name of dynamic ? ['range', 'accept-language'] : ['range', 'if-range']) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  return headers;
}

function redirect(path) {
  return new Response(null, { status: 301, headers: { Location: path } });
}

function cleanAssetRedirect(response, origin) {
  const location = response.headers.get('location');
  if (!location || response.status < 300 || response.status >= 400) return response;
  const destination = new URL(location, origin);
  if (destination.origin !== origin || !isPreviewAsset(decodeURIComponent(destination.pathname))) {
    return new Response('Invalid preview redirect', { status: 502 });
  }
  return new Response(null, { status: response.status, headers: { Location: destination.pathname + destination.search } });
}

async function readApi(request, path, search, fetchUpstream) {
  const url = new URL(path, SITE);
  for (const key of publicReads.get(path)) {
    const value = search.get(key);
    if (value !== null) {
      if (value.length > 250) return new Response('Invalid preview request', { status: 400 });
      url.searchParams.set(key, value);
    }
  }
  const upstream = await fetchUpstream(url, {
    method: request.method, headers: allowedHeaders(request, true), redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  });
  if (upstream.status >= 300 && upstream.status < 400 && upstream.status !== 304) {
    await upstream.body?.cancel();
    return new Response('Invalid preview redirect', { status: 502 });
  }
  const headers = new Headers();
  for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'content-disposition', 'retry-after']) {
    const value = upstream.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

async function health(url, assets, method) {
  const check = await assets.fetch(new Request(new URL(VERSION_PATH, url)));
  const version = check.ok ? (await check.text()).trim() : '';
  const ready = buildVersion.test(version);
  const status = ready ? 200 : 503;
  const data = { project: 'HUNDESALON_NIKA', role: 'hosted-preview', backendReady: ready, publicReadOnly: true, version: ready ? version : null };
  return method === 'HEAD' ? new Response(null, { status }) : Response.json(data, { status });
}

export async function handlePreview(request, assets, { fetchUpstream = fetch, rewriter = () => new HTMLRewriter() } = {}) {
  const respond = (response, options) => withPreviewHeaders(response, options);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return respond(new Response('Preview is read-only', { status: 405, headers: { Allow: 'GET, HEAD' } }));
  }
  const url = new URL(request.url);
  let path;
  try { path = decodeURIComponent(url.pathname); } catch {
    return respond(new Response('Invalid URL', { status: 400 }));
  }
  if (/%(?:2f|5c|00)/i.test(url.pathname)) {
    return respond(new Response('Invalid URL', { status: 400 }));
  }
  try {
    if (path === '/__preview_health') return respond(await health(url, assets, request.method));
    if (path === '/robots.txt') {
      return respond(new Response(request.method === 'HEAD' ? null : 'User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
    }
    if (path === PREVIEW_VISITOR_ACTIONS_PATH) {
      return respond(new Response(request.method === 'HEAD' ? null : PREVIEW_VISITOR_ACTIONS_SCRIPT, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } }));
    }
    if (path === PREVIEW_BUILD_REFRESH_PATH) {
      return respond(new Response(request.method === 'HEAD' ? null : PREVIEW_BUILD_REFRESH_SCRIPT, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } }));
    }
    if (path === '/' || path === '/index.html') return respond(redirect('/de/'));
    if (['/ua', '/ua/', '/ua/index.html'].includes(path)) return respond(redirect('/uk/'));
    if (publicReads.has(path)) return respond(await readApi(request, path, url.searchParams, fetchUpstream));
    if (hiddenPages.test(path) || !isPreviewAsset(path)) return respond(new Response(null, { status: 404 }));

    const response = await assets.fetch(new Request(url, {
      method: request.method, headers: allowedHeaders(request, false), redirect: 'manual',
    }));
    const asset = cleanAssetRedirect(response, url.origin);
    const html = asset.ok && /^text\/html(?:;|$)/i.test(asset.headers.get('content-type') || '');
    const rewrite = html && localePage.test(path);
    if (rewrite && request.method === 'GET') {
      const transformed = rewriter()
        // Snapshot of the two disabled sections in the previous guest preview.
        .on('html', {
          element(html) {
            html.setAttribute('data-disabled-sections', 'promotions shop');
            html.setAttribute('data-disabled-paths', 'promotions shop');
          },
        })
        .on('script[src="' + PREVIEW_BUILD_REFRESH_PATH + '"]', {
          element(script) { script.remove(); },
        })
        .on('head', {
          element(head) {
            head.append('<script defer src="' + PREVIEW_VISITOR_ACTIONS_PATH + '"></script>', { html: true });
            head.append('<script defer src="' + PREVIEW_BUILD_REFRESH_PATH + '"></script>', { html: true });
          },
        }).transform(asset);
      return respond(transformed, { rewritten: true });
    }
    return respond(asset, { iframe: html && mapFrame.test(path), rewritten: rewrite });
  } catch {
    return respond(new Response('Cloud preview temporarily unavailable', { status: 502 }));
  }
}

export default { fetch: (request, env) => handlePreview(request, env.ASSETS) };

const CACHE_NAME = 'hundesalon-nika-static-v12';
const CORE_ASSETS = [
  '/site.webmanifest',
  '/assets/images/brand/hero-dog.webp',
  '/assets/images/brand/hero-dog.jpg',
  '/assets/images/brand/logo.png',
];

const RESTRICTED_CACHE = /\b(?:private|no-store|no-cache)\b/i;

function isPublicResponse(response) {
  if (!response || response.status !== 200 || response.redirected || response.headers.has('Content-Range')) return false;
  const control = response.headers.get('Cache-Control') || '';
  if (RESTRICTED_CACHE.test(control) || !control.split(',').some(value => value.trim().toLowerCase() === 'public')) return false;
  const vary = response.headers.get('Vary') || '';
  return !vary.split(',').some(value => ['*', 'cookie', 'authorization'].includes(value.trim().toLowerCase()));
}

async function warmCoreAssets() {
  const cache = await caches.open(CACHE_NAME);
  // addAll would store responses before we can check their privacy and redirect headers.
  await Promise.allSettled(CORE_ASSETS.map(async path => {
    const response = await fetch(path, { credentials: 'omit', redirect: 'error' });
    if (isPublicResponse(response)) await cache.put(path, response);
  }));
}

self.addEventListener('install', event => {
  event.waitUntil(warmCoreAssets().catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key.startsWith('hundesalon-nika-static-') && key !== CACHE_NAME)
            .map(key => caches.delete(key))
        )
      )
      .catch(() => undefined)
      .then(() => self.clients.claim())
  );
});

function isNetworkFirstRequest(request, url) {
  if (request.mode === 'navigate' || request.destination === 'document') {
    return true;
  }

  if (url.pathname.endsWith('.html')) {
    return true;
  }

  if ((url.pathname.endsWith('.css') || url.pathname.endsWith('.js')) && url.search.includes('v=')) {
    return true;
  }

  return false;
}

function cacheResponse(event, request, response) {
  if (!isPublicResponse(response)) return;
  const copy = response.clone();
  // Keep cache writes alive after returning a response; quota failures must not break navigation.
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(cache => cache.put(request, copy))
      .catch(() => undefined)
  );
}

async function cachedResponse(request) {
  // Never fall back to another worker's cache or an earlier, less restrictive version.
  const response = await caches.match(request, { cacheName: CACHE_NAME }).catch(() => undefined);
  return isPublicResponse(response) ? response : undefined;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  const control = request.headers.get('Cache-Control') || '';
  if (['reload', 'no-cache', 'no-store'].includes(request.cache) ||
      request.headers.has('Range') || request.headers.has('Authorization') ||
      RESTRICTED_CACHE.test(control) || /\bmax-age\s*=\s*"?0+\b/i.test(control) ||
      /\bno-cache\b/i.test(request.headers.get('Pragma') || '')) return;

  // Owner sessions, changeable pages and live feature APIs must always consult the server.
  const path = url.pathname;
  if (/^\/(?:admin|api)(?:\/|$)|^\/(?:de|en|ru|uk)(?:\/|$)|^\/(?:reviews|telegram-menu)(?:\.html)?\/?$/.test(path) ||
    ['/', '/index.html', '/sitemap.xml', '/blog', '/data/posts.json', '/config/deploy-asset-version.txt', '/config/booking-status.json', '/booking-availability', '/payment', '/payment-status'].includes(path)) {
    return;
  }

  if (isNetworkFirstRequest(request, url)) {
    event.respondWith(
      fetch(request)
        .then(response => {
          cacheResponse(event, request, response);
          return response;
        })
        .catch(() => cachedResponse(request))
    );
    return;
  }

  const network = fetch(request)
    .then(response => {
      cacheResponse(event, request, response);
      return response;
    })
    .catch(() => cachedResponse(request));

  // A cached response can finish immediately while its background refresh still needs the worker.
  event.waitUntil(network.then(() => undefined));
  event.respondWith(cachedResponse(request).then(cached => cached || network));
});

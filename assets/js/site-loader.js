/* A short, fail-open entrance while the current page prepares its critical content. */
(function initSiteLoader() {
  'use strict';

  if (window.NikaSiteLoader) return;

  const root = document.documentElement;
  // This parser-blocking entry runs before the body, even on visits without the paw scene.
  try {
    if (window.localStorage.getItem('theme') === 'light') root.dataset.theme = 'light';
  } catch { /* The default theme works without storage. */ }
  // This records a handled entrance, never a claim that the browser retained its cache.
  // One origin-wide key also works when source pages carry different legacy ?v values.
  let showEntrance = true;
  try {
    const storageKey = 'nika:site-entrance:v1';
    showEntrance = window.sessionStorage.getItem(storageKey) !== 'shown';
    if (showEntrance) window.sessionStorage.setItem(storageKey, 'shown');
  } catch { /* Storage is optional in private/restricted browser contexts. */ }
  const loadingLabel = {
    ru: 'Загружаем сайт',
    uk: 'Завантажуємо сайт',
    de: 'Website wird geladen',
    en: 'Loading the website',
  }[(root.lang || 'de').slice(0, 2)] || 'Loading the website';
  let overlay = null;
  let bodyObserver = null;
  let finished = false;
  let deadline = null;
  let pendingWeatherCard = null;
  let scene = null;
  let sceneReady = Promise.resolve();
  let sceneDisposed = false;
  let resolveReady;
  const failedResources = new Set();
  const pendingCleanups = new Set();
  let priceResourceFailed = false;
  let failPriceContent = null;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  const settle = (promise, resource) => Promise.resolve(promise).catch(() => { failedResources.add(resource); });
  const onResourceError = event => {
    const source = event.target?.src || event.filename || '';
    // price-page requires PricePageCatalog (data) and PriceBookingCatalog (booking)
    // before its first render. Other catalog enrichment scripts are optional here.
    if (!/\/assets\/js\/(?:price-page|price-page-data|price-booking)\.js(?:[?#]|$)/.test(source)) return;
    priceResourceFailed = true;
    failPriceContent?.();
  };
  // Capture failures even when a deferred page script fails before DOMContentLoaded.
  document.addEventListener('error', onResourceError, true);
  window.addEventListener('error', onResourceError);
  const removeLegacyPreloaders = () => {
    document.querySelectorAll('#preloader').forEach(element => {
      if (element !== overlay) element.remove();
    });
  };
  const removeOverlay = () => {
    if (!sceneDisposed) {
      sceneDisposed = true;
      try { scene?.dispose?.(); } catch {}
    }
    overlay?.remove();
  };

  // Give the entrance a short head start. Slow artwork must never keep
  // readable content hidden or claim that all resources are ready.
  let revealed = false;
  let revealTimer = null;
  let revealDue = false;
  let contentReady = false;
  const reveal = () => {
    if (revealed) return;
    revealed = true;
    window.clearTimeout(revealTimer);
    // Dispose the complete entrance before revealing the page or resuming its renderers.
    try { scene?.stop?.(); } catch {}
    if (overlay) {
      try {
        const focused = document.activeElement;
        if (focused && overlay.contains(focused)) focused.blur?.();
      } catch {}
      overlay.setAttribute('inert', '');
      overlay.setAttribute('aria-hidden', 'true');
      overlay.style.pointerEvents = 'none';
    }
    removeOverlay();
    root.classList.remove('site-loading');
    root.classList.remove('site-loading-hidden');
    document.body?.classList.add('site-loaded');
  };

  const finish = (reason = 'skip') => {
    removeLegacyPreloaders();
    if (finished) return;
    finished = true;
    window.clearTimeout(deadline);
    bodyObserver?.disconnect();
    document.removeEventListener('error', onResourceError, true);
    window.removeEventListener('error', onResourceError);
    for (const cleanup of pendingCleanups) cleanup();
    pendingCleanups.clear();
    reveal();
    root.dataset.siteReady = 'true';
    root.dataset.siteReadyReason = reason;
    resolveReady(Object.freeze({ reason, failedResources: [...failedResources] }));
  };

  window.NikaSiteLoader = Object.freeze({ ready, finish, get active() { return showEntrance && !revealed; } });
  if (showEntrance) {
    root.classList.add('site-loading');
    root.classList.toggle('site-loading-hidden', document.hidden);
  }
  const readWeatherState = host => {
    try { return host?.__weatherWidgetInstance?.getState?.(); }
    catch { return { error: true }; }
  };
  // This is an emergency release, never an assertion that pending resources are ready.
  deadline = window.setTimeout(() => {
    // On a slow first paint the data can arrive before React commits the
    // card. Only an active request or a pending commit gets one grace period.
    const host = pendingWeatherCard;
    const state = readWeatherState(host);
    if (!document.hidden && host?.isConnected && !state?.error && (state?.loading || state?.weather?.current)) {
      deadline = window.setTimeout(() => finish('timeout'), 5000);
      return;
    }
    finish('timeout');
  }, 15000);

  const mount = () => {
    if (!document.body) return;
    bodyObserver?.disconnect();
    if (root.dataset.theme === 'light') document.body.classList.add('light');
    if (!showEntrance || revealed || overlay) return;
    removeLegacyPreloaders();
    overlay = document.createElement('div');
    overlay.id = 'preloader';
    overlay.className = 'site-loader';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-label', loadingLabel);

    const stage = document.createElement('div');
    stage.className = 'site-loader__scene';
    stage.setAttribute('aria-hidden', 'true');
    overlay.append(stage);
    document.body.prepend(overlay);
    revealTimer = window.setTimeout(() => {
      revealDue = true;
      // The header can still be waiting for a footer script, even when the
      // hero is already visible to the parser. Never bypass its first render.
      if (contentReady) reveal();
    }, 1000);
    try {
      if (!window.NikaPawScene?.mount) throw new Error('Entrance scene unavailable.');
      scene = window.NikaPawScene.mount(stage);
      // The small local atlas is part of the first entrance, not an all-site prefetch.
      sceneReady = settle(scene?.ready, 'entrance-atlas').then(loaded => {
        // The scene retains its CSS footprints when atlas decoding fails.
        // false is a settled fallback, never evidence that the atlas is cached.
        if (loaded === false && !revealed) failedResources.add('entrance-atlas');
      });
    } catch { failedResources.add('entrance-scene'); }
  };

  if (document.body) {
    mount();
  } else if ((showEntrance || root.dataset.theme === 'light') && typeof MutationObserver !== 'undefined') {
    bodyObserver = new MutationObserver(mount);
    bodyObserver.observe(root, { childList: true });
  }

  const prepareImage = image => new Promise(resolve => {
    let settled = false;
    const done = (hasFailed = false) => {
      if (settled) return;
      settled = true;
      if (hasFailed) failedResources.add('critical-image');
      pendingCleanups.delete(cancel);
      image.removeEventListener('load', loaded);
      image.removeEventListener('error', failed);
      resolve();
    };
    const cancel = () => done();
    const failed = () => done(true);
    const loaded = () => {
      if (!image.naturalWidth) { failed(); return; }
      try {
        if (typeof image.decode === 'function') image.decode().then(() => done(), failed);
        else done();
      } catch { failed(); }
    };
    pendingCleanups.add(cancel);
    if (image.complete) {
      loaded();
    } else {
      image.addEventListener('load', loaded, { once: true });
      image.addEventListener('error', failed, { once: true });
    }
  });

  const pageContentReady = () => {
    if (!document.querySelector('script[src*="/price-page.js"]') || root.dataset.priceReady === 'true') {
      return Promise.resolve();
    }
    if (priceResourceFailed) {
      failedResources.add('price-page');
      return Promise.resolve();
    }
    return new Promise(resolve => {
      const done = () => {
        window.removeEventListener('site:page-ready', done);
        pendingCleanups.delete(done);
        failPriceContent = null;
        resolve();
      };
      failPriceContent = () => { failedResources.add('price-page'); done(); };
      pendingCleanups.add(done);
      window.addEventListener('site:page-ready', done, { once: true });
    });
  };

  // Warm the same versioned modules used by the panel, including the first
  // rain import's retry key. Do not mount a hidden panel, WebGL or workers.
  const prepareWeatherMenu = async shell => {
    const entry = new URL(shell.src);
    const names = [
      'header-weather-sky-motion', 'header-weather-sun-scene', 'header-weather-moon-scene',
      'header-weather-satellite-clouds', 'header-weather-rain-integration', 'header-weather-rain-layer',
      'weather-forecast-tile-scenes', 'weather-forecast-tile-renderer', 'weather-forecast-lightning',
      'weather-forecast-night', 'weather-procedural-clouds', 'weather-cloud-motion', 'weather-snowfield',
    ];
    const tasks = names.map(name => {
      const url = new URL(name + '.js', entry);
      url.search = entry.search;
      if (name.startsWith('header-weather-rain-')) url.searchParams.set('rain-retry', '0');
      return settle(import(url.href), 'weather-menu');
    });
    // Warm the worker's own entry without installing its message listener
    // on window or allocating a second lunar surface during the entrance.
    if (window.Worker && window.fetch) {
      const worker = new URL('header-weather-moon-worker.js', entry);
      worker.search = entry.search;
      tasks.push(settle(window.fetch(worker.href).then(response => {
        if (!response.ok) throw new Error('Lunar worker unavailable');
        return response.arrayBuffer();
      }), 'weather-menu'));
    }
    await Promise.all(tasks);
  };

  // React starts the initial weather request *after* mounting. The shell's
  // ready event alone does not mean that observations have reached the DOM.
  const weatherCardReady = host => new Promise(resolve => {
    const observer = new MutationObserver(check);
    pendingWeatherCard = host;
    function done() {
      pendingWeatherCard = null;
      observer.disconnect();
      window.removeEventListener('site-shell:weather-ready', check);
      pendingCleanups.delete(done);
      resolve();
    }
    function check() {
      const state = readWeatherState(host);
      if (!host.isConnected || host.dataset.weatherMounted === 'false' || state?.error) {
        failedResources.add('weather-data');
        done();
      } else if (state?.weather?.current && host.shadowRoot?.querySelector('.weather-header-card')) {
        done();
      } else if (host.shadowRoot) {
        observer.observe(host.shadowRoot, { childList: true, subtree: true });
      }
    }
    pendingCleanups.add(done);
    window.addEventListener('site-shell:weather-ready', check);
    check();
  });

  const prepareWeather = () => {
    const tasks = [];
    try { tasks.push(settle(window.SiteShell?.prepareCriticalAssets?.(), 'weather-modules')); }
    catch { failedResources.add('weather-modules'); }
    if (!showEntrance) return;
    const shell = document.querySelector('script[src*="/site-shell.js"]');
    const host = document.querySelector('.header-weather-widget[data-weather-widget]');
    if (shell?.src && host) {
      tasks.push(settle(prepareWeatherMenu(shell), 'weather-menu'));
      tasks.push(settle(weatherCardReady(host), 'weather-data'));
    }
    return Promise.all(tasks);
  };

  const preparePage = () => {
    removeLegacyPreloaders();
    mount();
    if (finished) {
      document.body?.classList.add('site-loaded');
      return;
    }
    // Only images needed for the opening viewport are decoded; galleries stay lazy.
    const imagePriority = image =>
      image.classList.contains('hero-photo-img') || image.getAttribute('fetchpriority')?.toLowerCase() === 'high'
        ? 0 : image.loading === 'lazy' ? 2 : 1;
    const criticalImages = Array.from(document.images).filter(image => {
      const box = image.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 &&
        box.top < window.innerHeight && box.left < window.innerWidth;
    }).sort((first, second) => imagePriority(first) - imagePriority(second)).slice(0, 6);
    const content = Promise.all([pageContentReady(), prepareWeather()]).then(() => {
      contentReady = true;
      if (revealDue) reveal();
    });
    Promise.all([
      content,
      settle(document.fonts?.ready, 'fonts'),
      sceneReady,
      ...criticalImages.map(prepareImage),
    ]).then(() => {
      if (finished) return;
      const complete = () => finish(failedResources.size ? 'resource-error' : 'ready');
      if (document.hidden) {
        complete();
      } else {
        window.requestAnimationFrame(() => window.requestAnimationFrame(complete));
      }
    }).catch(() => finish('resource-error'));
  };

  document.addEventListener('visibilitychange', () => {
    if (!revealed && showEntrance) root.classList.toggle('site-loading-hidden', document.hidden);
  });
  window.addEventListener('pagehide', () => finish('skip'), { once: true });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      finish('skip');
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      // Shared shell/page handlers must finish before measuring the opening viewport.
      // A hidden document has no paint scheduler; keep its entrance bounded by the deadline.
      if (document.hidden) {
        window.setTimeout(preparePage, 0);
      } else {
        window.requestAnimationFrame(preparePage);
      }
    }, { once: true });
  } else {
    preparePage();
  }
})();

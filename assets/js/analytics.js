(function () {
  const FALLBACK_GA_ID = 'G-XXXXXXXXXX';
  const FALLBACK_ADS_ID = 'AW-18333140047';
  const FALLBACK_ADS_SEND_TO = 'AW-18333140047/qNqJCKzYu9QcEM-I9qVE';

  const isPlaceholder = value => !value || value === 'G-XXXXXXXXXX' || String(value).includes('XXXXXXXX');
  const isAdsId = value => /^AW-\d+$/.test(String(value || ''));
  const isClarityProjectId = value => /^[a-z0-9]{6,24}$/i.test(String(value || '').trim());

  let generation = 0;
  let googleScript;
  let googleInitialized = false;
  let clarityScript;
  let tagIds = [];
  const queued = new Set();
  const canMeasure = () => window.__hundesalonCanMeasure?.() === true;
  const googleConsent = state => ({
    analytics_storage: state,
    ad_storage: state,
    ad_user_data: state,
    ad_personalization: 'denied',
  });
  const clarityConsent = state => ({ analytics_Storage: state, ad_Storage: 'denied' });

  const baseUrl = document.currentScript?.src || new URL('/assets/js/analytics.js', window.location.origin).toString();
  const loadEnv = async () => {
    const envUrl = new URL('../../config/env.js', baseUrl).toString();
    try {
      return await import(envUrl);
    } catch {
      return {
        GA_MEASUREMENT_ID: FALLBACK_GA_ID,
        GOOGLE_ADS_ID: FALLBACK_ADS_ID,
        GOOGLE_ADS_CONVERSION_SEND_TO: FALLBACK_ADS_SEND_TO,
      };
    }
  };

  function sendTag() {
    if (!googleScript?.loaded) queued.add(arguments);
    window.dataLayer.push(arguments);
  }

  const disableGoogle = () => {
    for (const id of tagIds) window[`ga-disable-${id}`] = true;
    window.__hundesalonAnalyticsReady = false;
    delete window.__hundesalonAdsSendTo;
    // Drop only our own pending commands, including any queued conversions.
    if (!googleScript.loaded) googleInitialized = false;
    const layer = window.dataLayer;
    for (let i = layer.length - 1; i >= 0; i--) {
      if (queued.has(layer[i])) layer.splice(i, 1);
    }
    queued.clear();
  };

  const injectGtag = ({ gaId, adsId, adsSendTo }) => {
    if (window.__hundesalonAnalyticsReady) return;
    const hasGa = !isPlaceholder(gaId);
    const hasAds = isAdsId(adsId);
    if (!hasGa && !hasAds) return;

    tagIds = [hasGa && gaId, hasAds && adsId].filter(Boolean);
    for (const id of tagIds) window[`ga-disable-${id}`] = false;
    window.__hundesalonAnalyticsReady = true;
    window.__hundesalonAdsSendTo = adsSendTo || FALLBACK_ADS_SEND_TO;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag(...args) {
      if (canMeasure() && window.__hundesalonAnalyticsReady) sendTag(...args);
    };

    if (!googleScript) {
      const script = document.createElement('script');
      googleScript = script;
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tagIds[0])}`;
      script.onload = () => {
        if (googleScript !== script) return;
        script.loaded = true;
        queued.clear();
      };
      script.onerror = () => {
        if (googleScript !== script) return;
        disableGoogle();
        googleScript = null;
        script.remove();
      };
      document.head.appendChild(script);
    }
    if (!googleInitialized) {
      googleInitialized = true;
      window.gtag('consent', 'default', googleConsent('denied'));
      window.gtag('js', new Date());
    }
    window.gtag('consent', 'update', googleConsent('granted'));
    if (hasGa) window.gtag('config', gaId, { anonymize_ip: true, allow_ad_personalization_signals: false });
    if (hasAds) window.gtag('config', adsId, { allow_ad_personalization_signals: false });
  };

  const injectClarity = projectId => {
    const id = String(projectId || '').trim();
    if (!isClarityProjectId(id) || window.__hundesalonClarityReady) {
      return;
    }

    window.__hundesalonClarityReady = true;
    if (!clarityScript) {
      const shim = function clarity() {
        (shim.q = shim.q || []).push(arguments);
      };
      window.clarity = shim;
      const script = document.createElement('script');
      clarityScript = script;
      script.async = true;
      script.src = `https://www.clarity.ms/tag/${encodeURIComponent(id)}`;
      script.onerror = () => {
        if (clarityScript !== script) return;
        window.__hundesalonClarityReady = false;
        if (shim.q) shim.q.length = 0;
        if (window.clarity === shim) delete window.clarity;
        clarityScript = null;
        script.remove();
      };
      document.head.appendChild(script);
    } else {
      window.clarity('start', { projectId: id });
    }
    window.clarity('consentv2', clarityConsent('granted'));
  };

  const clearMeasurementCookies = () => {
    try {
      const host = window.location.hostname;
      const domains = ['', `; Domain=${host}`];
      if (host.endsWith('.hundesalon-nika.com')) domains.push('; Domain=hundesalon-nika.com');
      for (const item of document.cookie.split(';')) {
        const name = item.split('=')[0].trim();
        if (!/^(?:_ga(?:_\w+)?|_gid|_gat(?:_\w+)?|_gcl_\w+|_clck|_clsk)$/.test(name)) continue;
        for (const domain of domains) document.cookie = `${name}=; Max-Age=0; Path=/${domain}`;
      }
    } catch {
      // Cookie access can be blocked even when a page-only decision is available.
    }
  };

  const stopAnalytics = () => {
    if (window.__hundesalonAnalyticsReady) {
      disableGoogle();
      sendTag('consent', 'update', googleConsent('denied'));
    }
    if (window.__hundesalonClarityReady) {
      window.__hundesalonClarityReady = false;
      if (window.clarity.q) window.clarity.q.length = 0;
      window.clarity('consentv2', clarityConsent('denied'));
      window.clarity('stop');
    }
    clearMeasurementCookies();
  };

  window.hundesalonTrackAdsConversion = (options = {}) => {
    if (!canMeasure() || !window.__hundesalonAnalyticsReady || typeof window.gtag !== 'function') {
      return false;
    }
    const sendTo = options.send_to || window.__hundesalonAdsSendTo || FALLBACK_ADS_SEND_TO;
    if (!sendTo) return false;
    window.gtag('event', 'conversion', {
      send_to: sendTo,
      value: typeof options.value === 'number' ? options.value : 1.0,
      currency: options.currency || 'EUR',
    });
    return true;
  };

  const syncConsent = async () => {
    const request = ++generation;
    if (!canMeasure()) {
      stopAnalytics();
      return;
    }
    const env = await loadEnv();
    if (generation !== request || !canMeasure()) return;
    injectGtag({
      gaId: env.GA_MEASUREMENT_ID || FALLBACK_GA_ID,
      adsId: env.GOOGLE_ADS_ID || FALLBACK_ADS_ID,
      adsSendTo: env.GOOGLE_ADS_CONVERSION_SEND_TO || FALLBACK_ADS_SEND_TO,
    });
    injectClarity(env.MS_CLARITY_ID);
  };

  window.addEventListener('hundesalon:cookie-consent', syncConsent);
  if (window.__hundesalonCanMeasure) void syncConsent();
})();

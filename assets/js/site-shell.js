/*
 * Shared site shell for localized pages.
 * Responsibilities:
 * - detect the current language/page path
 * - rebuild the shared header/mobile navigation from one source of truth
 * - mount the 3D weather widget in the header
 * - provide localized UI copy used by main.js
 */
(function siteShellBootstrap() {
  if (['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) {
    const refreshScript = document.createElement('script');
    refreshScript.src = `/assets/js/local-dev-refresh.js?boot=${Date.now()}`;
    document.head.appendChild(refreshScript);
  }

  const SUPPORTED_LANGS = ['ru', 'uk', 'en', 'de'];
  const EURO_ICON_MARKUP =
    '<span class="site-icon site-icon-euro currency-inline" role="img" aria-label="euro"></span>';
  const escapeCurrencyText = value =>
    String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  const renderCurrencyText = value => escapeCurrencyText(value).replaceAll('€', EURO_ICON_MARKUP);
  const setCurrencyText = (element, value) => {
    if (!(element instanceof HTMLElement)) return;
    element.replaceChildren();
    String(value ?? '')
      .split('€')
      .forEach((part, index) => {
        if (index > 0) {
          const icon = document.createElement('span');
          icon.className = 'site-icon site-icon-euro currency-inline';
          icon.setAttribute('role', 'img');
          icon.setAttribute('aria-label', 'euro');
          element.appendChild(icon);
        }
        if (part) element.appendChild(document.createTextNode(part));
      });
  };

  const EURO_ICON_SELECTOR = '.site-icon--euro, .site-icon-euro, .currency-inline';
  let independentEuroMotionObserver = null;

  const randomUnit = () => {
    try {
      if (globalThis.crypto?.getRandomValues) {
        const buffer = new Uint32Array(1);
        globalThis.crypto.getRandomValues(buffer);
        return buffer[0] / 0x100000000;
      }
    } catch {}
    return Math.random();
  };

  const randomBetween = (min, max) => min + (max - min) * randomUnit();

  const randomizeEuroIconMotion = (icon, spinDuration) => {
    if (!(icon instanceof HTMLElement) || icon.dataset.nikaEuroMotion === 'ready') return;

    const sheenDuration = randomBetween(2.2, 4.8);

    icon.style.removeProperty('--euro-spin-duration');
    icon.style.setProperty('--euro-spin-delay', `${(-randomBetween(0, spinDuration)).toFixed(2)}s`);
    icon.style.setProperty('--euro-sheen-duration', `${sheenDuration.toFixed(2)}s`);
    icon.style.setProperty('--euro-sheen-delay', `${(-randomBetween(0, sheenDuration)).toFixed(2)}s`);
    icon.dataset.nikaEuroMotion = 'ready';
  };

  const randomizeIndependentEuroIcons = (...roots) => {
    const icons = new Set();
    roots.forEach(root => {
      if (!root || typeof root.querySelectorAll !== 'function') return;
      if (root.matches?.(EURO_ICON_SELECTOR)) icons.add(root);
      root.querySelectorAll(EURO_ICON_SELECTOR).forEach(icon => icons.add(icon));
    });
    // Read every duration before writing styles: catalog insertion used to force
    // a style recalculation for each individual currency icon.
    const pending = [...icons].filter(icon => icon.dataset.nikaEuroMotion !== 'ready');
    const durations = pending.map(icon => Number.parseFloat(getComputedStyle(icon).animationDuration) || 4.9);
    pending.forEach((icon, index) => randomizeEuroIconMotion(icon, durations[index]));
  };

  const initIndependentEuroMotion = () => {
    randomizeIndependentEuroIcons(document);

    if (independentEuroMotionObserver || typeof MutationObserver === 'undefined') return;

    const observationRoot = document.body || document.documentElement;
    if (!observationRoot) return;

    independentEuroMotionObserver = new MutationObserver(mutations => {
      const roots = mutations.flatMap(mutation => [...mutation.addedNodes])
        .filter(node => node.nodeType === 1 || node.nodeType === 11);
      randomizeIndependentEuroIcons(...roots);
    });
    independentEuroMotionObserver.observe(observationRoot, { childList: true, subtree: true });
  };

  window.NikaCurrency = Object.freeze({
    iconMarkup: EURO_ICON_MARKUP,
    render: renderCurrencyText,
    setText: setCurrencyText,
  });

  const THEME_LABELS = {
    ru: {
      toLight: 'Переключить на светлую тему',
      toDark: 'Переключить на тёмную тему',
    },
    uk: {
      toLight: 'Перемкнути на світлу тему',
      toDark: 'Перемкнути на темну тему',
    },
    de: {
      toLight: 'Zum hellen Design wechseln',
      toDark: 'Zum dunklen Design wechseln',
    },
    en: {
      toLight: 'Switch to light theme',
      toDark: 'Switch to dark theme',
    },
  };

  const HEADER_COPY = {
    ru: {
      home: 'ГЛАВНАЯ',
      about: 'О НАС',
      services: 'НАШИ УСЛУГИ',
      price: 'ПРАЙС-ЛИСТ',
      gallery: 'ГАЛЕРЕЯ',
      galleryAll: 'НАША ГАЛЕРЕЯ',
      galleryAllHint: 'Фото лучших работ салона',
      beforeAfter: 'ДО И ПОСЛЕ',
      beforeAfterHint: 'Интерактивный слайдер сравнения',
      contacts: 'КОНТАКТЫ',
      shop: 'МАГАЗИН',
      booking: 'ОНЛАЙН ЗАКАЗ',
      blog: 'БЛОГ',
      intro: 'ВВЕДЕНИЕ',
      socials: 'НАШИ СОЦИАЛЬНЫЕ СЕТИ',
      socialsMenu: 'НАШИ СОЦСЕТИ',
      promotions: 'АКЦИИ',
      rating: 'РЕЙТИНГ',
      partner: 'ПАРТНЕРСКОЕ ПРЕДЛОЖЕНИЕ',
      documents: 'ДОКУМЕНТЫ',
      selectLanguage: 'Выбрать язык',
    },
    uk: {
      home: 'ГОЛОВНА',
      about: 'ПРО НАС',
      services: 'НАШІ ПОСЛУГИ',
      price: 'ПРАЙС-ЛИСТ',
      gallery: 'ГАЛЕРЕЯ',
      galleryAll: 'НАША ГАЛЕРЕЯ',
      beforeAfter: 'ДО ТА ПІСЛЯ',
      galleryAllHint: 'Фото найкращих робіт салону',
      beforeAfterHint: 'Інтерактивний слайдер порівняння',
      contacts: 'КОНТАКТИ',
      shop: 'МАГАЗИН',
      booking: 'ОНЛАЙН ЗАПИС',
      blog: 'БЛОГ',
      intro: 'ВСТУП',
      socials: 'СОЦІАЛЬНІ МЕРЕЖІ',
      socialsMenu: 'НАШІ СОЦМЕРЕЖІ',
      promotions: 'АКЦІЇ',
      rating: 'РЕЙТИНГ І ВІДГУКИ',
      partner: 'ПАРТНЕРСЬКА ПРОПОЗИЦІЯ',
      documents: 'ДОКУМЕНТИ',
      selectLanguage: 'Обрати мову',
    },
    de: {
      home: 'STARTSEITE',
      about: 'ÜBER UNS',
      services: 'UNSERE LEISTUNGEN',
      price: 'PREISLISTE',
      gallery: 'GALERIE',
      galleryAll: 'UNSERE GALERIE',
      galleryAllHint: 'Fotos unserer besten Arbeiten',
      beforeAfter: 'VORHER & NACHHER',
      beforeAfterHint: 'Interaktiver Vorher-Nachher-Slider',
      contacts: 'KONTAKTE',
      shop: 'SHOP',
      booking: 'ONLINE BUCHEN',
      blog: 'BLOG',
      intro: 'EINFÜHRUNG',
      socials: 'SOZIALE MEDIEN',
      socialsMenu: 'SOCIAL MEDIA',
      promotions: 'AKTIONEN',
      rating: 'BEWERTUNGEN',
      partner: 'PARTNERSCHAFT',
      documents: 'DOKUMENTE',
      selectLanguage: 'Sprache wählen',
    },
    en: {
      home: 'HOME',
      about: 'ABOUT US',
      services: 'OUR SERVICES',
      price: 'PRICE LIST',
      gallery: 'GALLERY',
      galleryAll: 'OUR GALLERY',
      galleryAllHint: 'Photos of our best work',
      beforeAfter: 'BEFORE & AFTER',
      beforeAfterHint: 'Interactive comparison slider',
      contacts: 'CONTACTS',
      shop: 'SHOP',
      booking: 'BOOK ONLINE',
      blog: 'BLOG',
      intro: 'INTRODUCTION',
      socials: 'SOCIAL MEDIA',
      socialsMenu: 'OUR SOCIAL MEDIA',
      promotions: 'PROMOTIONS',
      rating: 'RATING',
      partner: 'PARTNERSHIP OFFER',
      documents: 'DOCUMENTS',
      selectLanguage: 'Select language',
    },
  };

  const MEDIA_LIBRARY_COPY = {
    ru: {
      mediaLibrary: 'Наша медиатека',
      spotify: 'Spotify',
      appleMusic: 'Apple Music',
    },
    uk: {
      mediaLibrary: 'Наша медіатека',
      spotify: 'Spotify',
      appleMusic: 'Apple Music',
    },
    de: {
      mediaLibrary: 'Unsere Mediathek',
      spotify: 'Spotify',
      appleMusic: 'Apple Music',
    },
    en: {
      mediaLibrary: 'Our Media Library',
      spotify: 'Spotify',
      appleMusic: 'Apple Music',
    },
  };

  const MENU_A11Y = {
    ru: {
      openMenu: 'Открыть меню',
      closeMenu: 'Закрыть меню',
    },
    uk: {
      openMenu: 'Відкрити меню',
      closeMenu: 'Закрити меню',
    },
    de: {
      openMenu: 'Menü öffnen',
      closeMenu: 'Menü schließen',
    },
    en: {
      openMenu: 'Open menu',
      closeMenu: 'Close menu',
    },
  };

  const WEATHER_WIDGET_COPY = {
    ru: { ariaLabel: 'Прогноз погоды' },
    uk: { ariaLabel: 'Прогноз погоди' },
    de: { ariaLabel: 'Wettervorhersage' },
    en: { ariaLabel: 'Weather forecast' },
  };

  /** Menu toggle aligned to the gold decorative strip between weather and social bar. */
  const HEADER_WEATHER_MENU_TOGGLE_BOTTOM = '4px';
  /** Arrow: left when closed → CW to down when open (cursor demo: слева → вниз). */
  const HEADER_WEATHER_TOGGLE_ARROW_CLOSED = 'rotate(90deg)';
  const HEADER_WEATHER_TOGGLE_ARROW_OPEN = 'rotate(0deg)';
  /** Fixed seeded decorative positions; one non-repeating field per sky layer. */
  const STARFIELD_FAINT =
    'radial-gradient(circle at 23.1% 84%,rgba(255,255,255,.54) 0 .5px,transparent .9px),radial-gradient(circle at 16.8% 47.6%,rgba(224,234,249,.42) 0 .4px,transparent .8px),radial-gradient(circle at 90.7% 39.4%,rgba(255,255,255,.36) 0 .35px,transparent .75px),radial-gradient(circle at 52.3% 35.5%,rgba(232,241,255,.48) 0 .45px,transparent .85px),radial-gradient(circle at 87.8% 84.9%,rgba(255,255,255,.54) 0 .5px,transparent .9px),radial-gradient(circle at 81.5% 74.1%,rgba(224,234,249,.42) 0 .4px,transparent .8px),radial-gradient(circle at 71.1% 82.6%,rgba(255,255,255,.36) 0 .35px,transparent .75px),radial-gradient(circle at 18.2% 17.6%,rgba(232,241,255,.48) 0 .45px,transparent .85px),radial-gradient(circle at 11.7% 6.3%,rgba(255,255,255,.54) 0 .5px,transparent .9px),radial-gradient(circle at 51.5% 48.9%,rgba(224,234,249,.42) 0 .4px,transparent .8px),radial-gradient(circle at 39.4% 39.8%,rgba(255,255,255,.36) 0 .35px,transparent .75px),radial-gradient(circle at 19.2% 33.3%,rgba(232,241,255,.48) 0 .45px,transparent .85px),radial-gradient(circle at 8% 87.4%,rgba(255,255,255,.54) 0 .5px,transparent .9px),radial-gradient(circle at 61.9% 91.3%,rgba(224,234,249,.42) 0 .4px,transparent .8px),radial-gradient(circle at 71.4% 61.2%,rgba(255,255,255,.36) 0 .35px,transparent .75px),radial-gradient(circle at 59.1% 61.4%,rgba(232,241,255,.48) 0 .45px,transparent .85px),radial-gradient(circle at 79% 40.8%,rgba(255,255,255,.54) 0 .5px,transparent .9px),radial-gradient(circle at 12.2% 74%,rgba(224,234,249,.42) 0 .4px,transparent .8px),radial-gradient(circle at 53.5% 71%,rgba(255,255,255,.36) 0 .35px,transparent .75px),radial-gradient(circle at 44.8% 82.2%,rgba(232,241,255,.48) 0 .45px,transparent .85px)';
  const STARFIELD_BRIGHT =
    'radial-gradient(circle at 66.4% 16.1%,rgba(255,255,255,.84) 0 .9px,transparent 1.25px),radial-gradient(circle at 93.5% 10.2%,rgba(230,240,255,.72) 0 .8px,transparent 1.15px),radial-gradient(circle at 81.4% 96.3%,rgba(255,255,255,.84) 0 .9px,transparent 1.25px),radial-gradient(circle at 49.3% 11%,rgba(230,240,255,.72) 0 .8px,transparent 1.15px),radial-gradient(circle at 29.1% 46.6%,rgba(255,255,255,.84) 0 .9px,transparent 1.25px),radial-gradient(circle at 87.1% 60.6%,rgba(230,240,255,.72) 0 .8px,transparent 1.15px)';
  /**
   * Red-cross slot (owner screenshot): vertical line under the header lightbulb (~68%),
   * horizontal mid-line of the weather band; geometric center on the intersection.
   */
  const HEADER_WEATHER_ORB_PREVIEW_ANCHOR = Object.freeze({
    left: 68,
    offsetX: -3,
    offsetY: -4,
  });
  const HEADER_WEATHER_MOON_PREVIEW_ANCHOR = HEADER_WEATHER_ORB_PREVIEW_ANCHOR;
  const HEADER_WEATHER_SUN_PREVIEW_ANCHOR = Object.freeze({ left: 68, offsetX: 3, offsetY: -8 });
  const HEADER_WEATHER_MOON_PREVIEW_LAYOUT = Object.freeze({
    left: HEADER_WEATHER_MOON_PREVIEW_ANCHOR.left,
    offsetX: HEADER_WEATHER_MOON_PREVIEW_ANCHOR.offsetX,
    offsetY: HEADER_WEATHER_MOON_PREVIEW_ANCHOR.offsetY,
    scale: 0.359,
    objectPosition: '50% 48%',
  });
  const HEADER_WEATHER_MOON_DROPDOWN_LAYOUT = HEADER_WEATHER_MOON_PREVIEW_LAYOUT;
  const HEADER_WEATHER_SUN_PREVIEW_LAYOUT = Object.freeze({
    left: HEADER_WEATHER_SUN_PREVIEW_ANCHOR.left,
    offsetX: HEADER_WEATHER_SUN_PREVIEW_ANCHOR.offsetX,
    offsetY: HEADER_WEATHER_SUN_PREVIEW_ANCHOR.offsetY,
    scale: 1,
    objectPosition: '50% 50%',
  });
  const HEADER_WEATHER_SUN_DROPDOWN_LAYOUT = Object.freeze({
    left: HEADER_WEATHER_ORB_PREVIEW_ANCHOR.left,
    offsetX: HEADER_WEATHER_ORB_PREVIEW_ANCHOR.offsetX,
    offsetY: HEADER_WEATHER_ORB_PREVIEW_ANCHOR.offsetY,
    scale: 1,
    objectPosition: '50% 50%',
  });
  /** Gentle display gain; retain detail and colour from the original solar map. */
  const HEADER_WEATHER_SUN_BRIGHTNESS = 1.06;
  const HEADER_WEATHER_SUN_MEDIA_SCALE = 2.25;
  // Photosphere projection: SunScene sphere radius .7, camera distance4.55/FOV35°.
  // Transparent renderer margins are separate from astronomical angular size.
  const HEADER_WEATHER_SUN_DISC_FRACTION =
    0.7 / (Math.sqrt(4.55 ** 2 - 0.7 ** 2) * Math.tan(17.5 * Math.PI / 180));
  const HEADER_WEATHER_MOON_DISC_FRACTION = 0.51;
  const HEADER_WEATHER_MOON_DIAMETER_RATIO = 0.8;
  const HEADER_WEATHER_MOON_SIZE_FACTOR =
    HEADER_WEATHER_MOON_DIAMETER_RATIO * HEADER_WEATHER_SUN_DISC_FRACTION / HEADER_WEATHER_MOON_DISC_FRACTION;

  const HEADER_WEATHER_SKY_BACKDROP_STYLES = `
/* Rear sky layer shared by the site header and the weather menu. */
.weather-sky-backdrop {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  opacity: var(--weather-sky-opacity, 0);
  background: linear-gradient(180deg, rgb(var(--weather-sky-top)) 0%, rgb(var(--weather-sky-bottom)) 100%);
}

/* Only weather artwork reaches the header edge. The navigation and controls
   must remain unmasked, including the close button outside the menu. */
.header:has(> .weather-sky-backdrop:not([hidden])),
.header:has(.header-weather-widget[data-weather-opaque-sky]) {
  --header-glass-corners: 0 0 16px 16px / 0 0 11px 11px;
  --header-overcast-fallback: none;
  border-radius: var(--header-glass-corners);
  /* A filter here blurs the page even where the sky itself is transparent. */
  background: transparent !important;
  box-shadow: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}

.header:has(> .weather-sky-backdrop:not([hidden]))::before,
.header:has(.header-weather-widget[data-weather-opaque-sky])::before {
  display: none !important;
}

.header > .weather-sky-backdrop:not([hidden]),
:host([data-weather-variant='header']) .weather-header-preview [data-weather-cloud-ceiling] {
  border-radius: var(--header-glass-corners) !important;
}

/* Frost only what is visible through the sky. The solid ceiling already
   covers the centre, so it needs no second layer behind its feather. */
.header > .weather-sky-backdrop:not([hidden]) {
  -webkit-backdrop-filter: blur(4px);
  backdrop-filter: blur(4px);
}

/* One shared opacity floor after the horizontal and vertical fades
   intersect. Corners stay soft without a separate rim or a dark outline. */
.header > .weather-sky-backdrop:not([hidden]),
:host([data-weather-variant='header']) .weather-header-preview [data-weather-cloud-ceiling],
.weather-header-dropdown-frame > .weather-header-dropdown,
.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date]:not(:focus-visible),
.weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card::before {
  --weather-edge-floor: 5%;
  --weather-edge-ramp:
    transparent, rgb(0 0 0 / 2%) 3px, rgb(0 0 0 / 9%) 7px,
    rgb(0 0 0 / 21%) 12px, rgb(0 0 0 / 44%) 18px, rgb(0 0 0 / 68%) 24px,
    rgb(0 0 0 / 86%) 30px, rgb(0 0 0 / 97%) 37px, #000 44px,
    #000 calc(100% - 44px), rgb(0 0 0 / 97%) calc(100% - 37px),
    rgb(0 0 0 / 86%) calc(100% - 30px), rgb(0 0 0 / 68%) calc(100% - 24px),
    rgb(0 0 0 / 44%) calc(100% - 18px), rgb(0 0 0 / 21%) calc(100% - 12px),
    rgb(0 0 0 / 9%) calc(100% - 7px), rgb(0 0 0 / 2%) calc(100% - 3px), transparent;
  --weather-edge-mask:
    linear-gradient(rgb(0 0 0 / var(--weather-edge-floor)) 0 100%),
    linear-gradient(to right, var(--weather-edge-ramp)),
    linear-gradient(to bottom, var(--weather-edge-vertical, var(--weather-edge-ramp)));
  -webkit-mask-image: var(--weather-edge-mask) !important;
  mask-image: var(--weather-edge-mask) !important;
  -webkit-mask-composite: source-over, source-in, source-over;
  mask-composite: add, intersect, add;
}

/* Fade the sky across the social row, independently of icon size and header height. */
.header > .weather-sky-backdrop:not([hidden]),
:host([data-weather-variant='header']) .weather-header-preview [data-weather-cloud-ceiling] {
  --weather-edge-floor: 0%;
  --weather-edge-vertical:
    transparent, rgb(0 0 0 / 3%) 3%, rgb(0 0 0 / 19%) 8%, rgb(0 0 0 / 50%) 14%,
    rgb(0 0 0 / 81%) 20%, rgb(0 0 0 / 97%) 25%, #000 29%, #000 42%,
    rgb(0 0 0 / 96%) 50%, rgb(0 0 0 / 80%) 60%, rgb(0 0 0 / 50%) 71%,
    rgb(0 0 0 / 20%) 82%, rgb(0 0 0 / 4%) 92%, transparent;
}

/* Reach full density before the first line of weather readings. */
.weather-header-dropdown-frame > .weather-header-dropdown {
  --weather-edge-ramp:
    transparent, rgb(0 0 0 / 4%) 2px, rgb(0 0 0 / 17%) 5px,
    rgb(0 0 0 / 43%) 9px, rgb(0 0 0 / 74%) 13px, rgb(0 0 0 / 93%) 17px, #000 22px,
    #000 calc(100% - 22px), rgb(0 0 0 / 93%) calc(100% - 17px),
    rgb(0 0 0 / 74%) calc(100% - 13px), rgb(0 0 0 / 43%) calc(100% - 9px),
    rgb(0 0 0 / 17%) calc(100% - 5px), rgb(0 0 0 / 4%) calc(100% - 2px), transparent;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date]:not(:focus-visible) {
  --weather-edge-ramp:
    transparent, rgb(0 0 0 / 5%) 1px, rgb(0 0 0 / 24%) 3px,
    rgb(0 0 0 / 54%) 5px, rgb(0 0 0 / 80%) 7px, rgb(0 0 0 / 96%) 9px, #000 12px,
    #000 calc(100% - 12px), rgb(0 0 0 / 96%) calc(100% - 9px),
    rgb(0 0 0 / 80%) calc(100% - 7px), rgb(0 0 0 / 54%) calc(100% - 5px),
    rgb(0 0 0 / 24%) calc(100% - 3px), rgb(0 0 0 / 5%) calc(100% - 1px), transparent;
}

.weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card::before {
  --weather-edge-floor: 35%;
  --weather-edge-ramp:
    transparent, rgb(0 0 0 / 15%) 1px, rgb(0 0 0 / 42%) 3px,
    rgb(0 0 0 / 64%) 5px, rgb(0 0 0 / 81%) 7px, rgb(0 0 0 / 95%) 10px,
    rgb(0 0 0 / 99%) 12px, #000 14px,
    #000 calc(100% - 14px), rgb(0 0 0 / 99%) calc(100% - 12px),
    rgb(0 0 0 / 95%) calc(100% - 10px), rgb(0 0 0 / 81%) calc(100% - 7px),
    rgb(0 0 0 / 64%) calc(100% - 5px), rgb(0 0 0 / 42%) calc(100% - 3px),
    rgb(0 0 0 / 15%) calc(100% - 1px), transparent;
}

/* Avoid an extra backdrop root between the open weather glass and the page. */
.header[data-weather-curtain-open] > .top-row {
  will-change: transform;
}

/* Decorative loops compete with the visible sky for the same frame.
   Leave the transitions alone so opening a drawer still feels immediate. */
.header .language-dropdown:not(.open) .lang-dropdown-menu .flag,
.header .language-dropdown:not(.open) .lang-dropdown-menu .flag::before,
.header .language-dropdown:not(.open) .lang-dropdown-menu .flag::after,
.hn-ai-chat:not([data-open='true']) .hn-ai-registration-submit,
.hn-ai-chat:not([data-open='true']) .hn-ai-registration-submit::before,
.hn-ai-chat:not([data-open='true']) .hn-ai-registration-submit::after,
[data-decoration-offscreen],
[data-decoration-offscreen]::before,
[data-decoration-offscreen]::after {
  animation-play-state: paused !important;
}

@media (width <= 900px) {
  .header[data-weather-curtain-open] :is(.header-controls, .social-bar, .header-online-btn, .logo, .menu-btn),
  .header[data-weather-curtain-open] :is(.header-controls, .social-bar, .header-online-btn, .logo, .menu-btn) *,
  .header[data-weather-curtain-open] :is(.header-controls, .social-bar, .header-online-btn, .logo, .menu-btn)::before,
  .header[data-weather-curtain-open] :is(.header-controls, .social-bar, .header-online-btn, .logo, .menu-btn)::after {
    animation-play-state: paused !important;
  }
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .header > .weather-sky-backdrop:not([hidden]),
  :host([data-weather-variant='header']) .weather-header-preview [data-weather-cloud-ceiling],
  .weather-header-dropdown-frame > .weather-header-dropdown,
  .weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date]:not(:focus-visible),
  .weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card::before {
    --weather-edge-mask: none;
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
}

/* Keep the weather foreground responsive when the page behind it is
   changing. Pause only background decoration, not transitions or controls. */
body:has(.header-weather-widget[data-weather-performance])::before,
body.header-weather-expanded:has(.header-weather-widget[data-weather-performance]) .price-page-hero *,
body.header-weather-expanded:has(.header-weather-widget[data-weather-performance]) .price-page-hero *::before,
body.header-weather-expanded:has(.header-weather-widget[data-weather-performance]) .price-page-hero *::after {
  animation-play-state: paused !important;
}

.header:has(.header-weather-widget[data-weather-performance='fast']) > .weather-sky-backdrop,
body.header-weather-expanded:has(.header-weather-widget[data-weather-performance='fast']) .price-page-hero :is(.nav-item, .price-breed-search, .site-select__trigger) {
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}

/* Stop decorative work behind the weather curtain. A paused filter animation
   still holds the filtered layer. Keep the underlying page visible at the edges. */
body.header-weather-expanded:has(.header-weather-widget[data-weather-performance]) :is(
  .price-page-hero, .price-scroll-controls, .header-reveal-control
) :is(.site-select__arrow, .site-icon-arrow, .price-breed-search__icon),
body.header-weather-expanded:has(.header-weather-widget[data-weather-performance]) .price-page-hero :is(
  .filter-btn, .nav-item, .price-page-hero__search-frame, .price-breed-search, .site-select__trigger
)::before,
body.header-weather-expanded:has(.header-weather-widget[data-weather-performance]) .price-page-hero :is(
  .filter-btn, .nav-item, .price-page-hero__search-frame, .price-breed-search, .site-select__trigger
)::after {
  animation: none !important;
  filter: none !important;
  will-change: auto !important;
}

/* Mobile links animate into position. Pausing their rollout makes every
   link invisible at the share button, so only pause desktop link motion. */
.header:has(.header-weather-widget[data-weather-performance='fast']) :is(
  .premium-burger, .header-online-btn, .nav-item, .social-icons--desktop .social-icon
):not(:hover, :focus-within),
.header:has(.header-weather-widget[data-weather-performance='fast']) :is(
  .premium-burger, .header-online-btn, .nav-item, .social-bar .social-icon
):not(:hover, :focus-within) :is(span, i, img),
.header:has(.header-weather-widget[data-weather-performance='fast']) .nav-item:not(:hover, :focus-within)::before,
.header:has(.header-weather-widget[data-weather-performance='fast']) .nav-item:not(:hover, :focus-within)::after {
  animation-play-state: paused !important;
}

body:has(.header-weather-widget[data-weather-performance='fast'])::before {
  animation: none !important;
  will-change: auto;
}

@media (width <= 900px) {
  /* Do not affect the weather shadow tree, loader or the closing transition. */
  body.header-weather-expanded .header[data-weather-curtain-open]::before,
  body.header-weather-expanded .header[data-weather-curtain-open] .premium-burger span,
  body.header-weather-expanded .header[data-weather-curtain-open] :is(.header-controls, .menu-btn, .social-bar, .logo) *,
  body.header-weather-expanded .header[data-weather-curtain-open] :is(.header-controls, .menu-btn, .social-bar, .logo) *::before,
  body.header-weather-expanded .header[data-weather-curtain-open] :is(.header-controls, .menu-btn, .social-bar, .logo) *::after,
  body.header-weather-expanded .price-scroll-controls :is(button, .site-icon-arrow),
  body.header-weather-expanded .price-scroll-controls :is(button, .site-icon-arrow)::after {
    animation: none !important;
    filter: none !important;
    will-change: auto !important;
  }
}

/* Once the opaque ceiling is painted it owns the glass edge. Leave the
   palette in place for transparent clouds and for renderer recovery. */
.header:has(.header-weather-widget[data-weather-opaque-sky]) > .weather-sky-backdrop {
  visibility: hidden !important;
  -webkit-mask-image: none !important;
  mask-image: none !important;
}

/* The shared sky reaches the whole header. The narrower recovery tint is
   needed only before either the palette or a full-width cloud layer is ready. */
:host([data-weather-variant='header']) .weather-header-preview .weather-scene-recovery__overcast-surface {
  display: var(--header-overcast-fallback, block);
}

#mobile-nav > .weather-sky-backdrop {
  position: absolute;
  z-index: -1;
}
`;

  const HEADER_WEATHER_TRANSPARENT_STYLES = `
:host([data-weather-variant='header']),
:host([data-weather-variant='header']) [data-weather-widget-root] {
  display: block !important;
  width: 100% !important;
  height: 100% !important;
  min-height: 100% !important;
  overflow: visible !important;
  background: transparent !important;
  box-shadow: none !important;
  border: none !important;
  outline: none !important;
  border-radius: 0 !important;
  filter: none !important;
}

/* Force overflow:visible on every intermediate shadow DOM container
   so the scene canvas can extend above the widget without clipping. */
:host([data-weather-variant='header']) .weather-app,
:host([data-weather-variant='header']) .weather-app--header,
:host([data-weather-variant='header']) .weather-header-preview,
:host([data-weather-variant='header']) .weather-header-preview .weather-orb-stack--preview-back,
:host([data-weather-variant='header']) .weather-header-trigger,
:host([data-weather-variant='header']) .weather-header-card {
  overflow: visible !important;
  clip-path: none !important;
}

/* Smooth weather value updates without blinking. */
:host([data-weather-variant='header']) .weather-header-card__condition,
:host([data-weather-variant='header']) .weather-header-card__meta,
:host([data-weather-variant='header']) .weather-header-card__chip,
:host([data-weather-variant='header']) .weather-header-card__temperature,
:host([data-weather-variant='header']) .weather-header-card__location,
:host([data-weather-variant='header']) .weather-header-card__toggle {
  transition:
    opacity 220ms ease,
    color 280ms ease,
    filter 280ms ease !important;
}

:host([data-weather-variant='header'][data-weather-refreshing='true']) .weather-header-card__condition,
:host([data-weather-variant='header'][data-weather-refreshing='true']) .weather-header-card__meta,
:host([data-weather-variant='header'][data-weather-refreshing='true']) .weather-header-card__chip,
:host([data-weather-variant='header'][data-weather-refreshing='true']) .weather-header-card__temperature,
:host([data-weather-variant='header'][data-weather-refreshing='true']) .weather-header-card__location,
:host([data-weather-variant='header'][data-weather-refreshing='true']) .weather-header-card__toggle {
  opacity: 0.92 !important;
}

/* Preserve clipping on the sky surface and the moving snowfield. */
:host([data-weather-variant='header']) .weather-header-preview :where(:not(.weather-scene-recovery__overcast-surface, [data-weather-layer="snow-dunes"], [data-weather-layer="snow-dunes"] *)),
:host([data-weather-variant='header']) .weather-header-preview *::before,
:host([data-weather-variant='header']) .weather-header-preview *::after {
  overflow: visible !important;
  clip-path: none !important;
  mask-image: none !important;
  -webkit-mask-image: none !important;
}

${HEADER_WEATHER_SKY_BACKDROP_STYLES}

/* One starfield back layer — never mask the cloud scene. */
:host([data-weather-variant='header']) .weather-header-preview__stars-back:not(.is-night-sky)::before,
:host([data-weather-variant='header']) .weather-header-preview__stars-back:not(.is-night-sky)::after {
  content: none !important;
  display: none !important;
  background: none !important;
  box-shadow: none !important;
}

.weather-header-trigger {
  position: relative !important;
  overflow: visible !important;
}

.weather-header-preview__stars-back {
  position: absolute !important;
  top: var(--header-stars-top, calc(-1 * var(--header-weather-cloud-rise, 0px))) !important;
  left: var(--header-stars-left, 0px) !important;
  right: auto !important;
  width: var(--header-stars-width, 100%) !important;
  height: var(
    --header-stars-height,
    calc(100% + var(--header-weather-cloud-rise, 0px) + var(--header-weather-cloud-extra-h, 24px))
  ) !important;
  bottom: auto !important;
  z-index: 1 !important;
  pointer-events: none !important;
  overflow: visible !important;
  isolation: isolate !important;
}

/* Stars must never render inside the cloud canvas stack (z-index 8) — only in stars-back. */
.weather-header-preview .weather-app__scene .weather-app__stars-scene--header-panel,
.weather-header-preview .weather-app__scene--header .weather-app__stars-scene--header-panel {
  display: none !important;
  visibility: hidden !important;
  opacity: 0 !important;
  pointer-events: none !important;
}

.weather-header-preview__stars-back .weather-app__stars-scene--header-panel {
  position: absolute !important;
  inset: 0 !important;
  z-index: 0 !important;
  pointer-events: none !important;
  overflow: visible !important;
  opacity: var(--preview-stars-opacity, 0) !important;
  visibility: visible !important;
  transform: translateX(var(--header-stars-scene-shift-x, 0px)) !important;
}

.weather-header-preview__stars-back.is-night-sky .weather-app__stars-scene--header-panel {
  display: block !important;
  visibility: visible !important;
}

.weather-header-dropdown .weather-app__stars-scene--header-panel {
  opacity: var(--dropdown-stars-opacity, 0) !important;
}

.weather-header-preview__stars-back .weather-app__stars-scene--header-panel canvas {
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  display: block !important;
  pointer-events: none !important;
  background: transparent !important;
}

/* AGGRESSIVE RESET: kill every background/border/shadow inside the widget,
   EXCEPT for elements that are part of the dropdown menu, location selector,
   chips/pills inside the dropdown (which need their pill background) and a few
   intentional UI parts. The base preview/scene/trigger area must be invisible
   so only the 3D animation is visible. */
:host([data-weather-variant='header']) .weather-app,
:host([data-weather-variant='header']) .weather-app *:not(.weather-header-dropdown__close):not(.weather-header-dropdown):not(.weather-header-dropdown *):not(.weather-location-selector):not(.weather-location-selector *):not(.weather-header-preview):not(.weather-header-preview *),
:host([data-weather-variant='header']) .weather-app *:not(.weather-header-dropdown__close):not(.weather-header-dropdown):not(.weather-header-dropdown *):not(.weather-location-selector):not(.weather-location-selector *):not(.weather-header-preview):not(.weather-header-preview *):not(.weather-header-shooting-star, .weather-header-preview__stars-back, .weather-header-dropdown__stars-back, .weather-header-dropdown__forecast-pill, .weather-header-dropdown__detail-card, .weather-forecast-card__rim-segment, .weather-header-dropdown-frame)::before,
:host([data-weather-variant='header']) .weather-app *:not(.weather-header-dropdown__close):not(.weather-header-dropdown):not(.weather-header-dropdown *):not(.weather-location-selector):not(.weather-location-selector *):not(.weather-header-preview):not(.weather-header-preview *):not(.weather-header-shooting-star, .weather-header-preview__stars-back, .weather-header-dropdown__stars-back, .weather-header-dropdown-frame)::after {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  border-style: none !important;
  border-width: 0 !important;
  border-color: transparent !important;
  outline-style: none !important;
  outline-width: 0 !important;
  outline-color: transparent !important;
  outline: none !important;
  filter: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}

/* Header weather rendering tokens. */
:host([data-weather-variant='header']) {
  --header-weather-menu-toggle-bottom: ${HEADER_WEATHER_MENU_TOGGLE_BOTTOM};
  --header-weather-cloud-rise: 0px;
  --header-weather-scene-shift-y: 0px;
  --header-weather-cloud-extra-h: 24px;
  --header-weather-text-inset: 0px;
  --header-weather-metrics-gap: 3px;
  --header-weather-metrics-condition-gap: 4px;
  --header-weather-metrics-min-width: 9.5rem;
  --header-weather-condition-font-size: 6.5px;
  --header-weather-condition-line-height: 8.32px;
  --weather-readability-scrim: 0;
  --weather-readability-glow: 0;
  --weather-text-alpha: 0.94;
  --weather-eyebrow-alpha: 0.78;
  --weather-scene-dim: 1;
  --weather-loader-size: 126px;
}

/* A physical phase reserve is not the prepared terrain/solar surface. */
:is(.weather-header-preview, .weather-header-dropdown) :is(.weather-orb-overlay--preview, .weather-orb-overlay--dropdown).is-visible:not([hidden]):is(
  .is-moon:is([data-moon-scene='loading'], [data-moon-scene='paused']),
  .is-sun:is([data-sun-scene='loading'], [data-sun-scene='paused'])
) .weather-orb-overlay__canvas {
  visibility: hidden !important;
}

/* Keep the widget's localized status text, but never render its two native spinner layers. */
.weather-header-state__spinner {
  display: none !important;
  animation: none !important;
}

.weather-header-location-progress {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-inline-size: 100%;
  padding: 7px 12px;
  border: 1px solid rgba(222, 193, 128, 0.3);
  border-radius: 999px;
  background: linear-gradient(120deg, #19382c, #0d1d18);
  color: #fff0cd;
  font-family: system-ui, sans-serif;
  font-size: clamp(11px, 2.8vw, 13px);
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.25;
  text-transform: none;
  text-align: start;
  box-sizing: border-box;
}

.weather-header-location-progress::before {
  content: '';
  flex: 0 0 14px;
  inline-size: 14px;
  block-size: 14px;
  border: 1px solid rgba(233, 206, 145, 0.28);
  border-block-start-color: #ffe2a2;
  border-inline-end-color: #8dccad;
  border-radius: 50%;
  box-sizing: border-box;
  animation: header-weather-location-turn 1.35s linear infinite;
}

@keyframes header-weather-location-turn {
  to { transform: rotate(1turn); }
}

@media (prefers-reduced-motion: reduce) {
  .weather-header-location-progress::before { animation: none; }
}

:host([data-weather-variant='header']) .weather-header-preview .weather-header-state__inner:has(.weather-header-state__spinner) p,
:host([data-weather-variant='header']) .weather-header-preview .weather-app__scene-fallback .text-sm {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  margin: -1px !important;
  padding: 0 !important;
  overflow: hidden !important;
  clip: rect(0, 0, 0, 0) !important;
  clip-path: inset(50%) !important;
  white-space: nowrap !important;
}

.weather-header-state__spinner::before,
.weather-header-state__spinner::after,
.weather-app__scene-fallback .text-sm::before,
.weather-app__scene-fallback .text-sm::after {
  content: none !important;
  animation: none !important;
}

.weather-header-preview {
  position: relative !important;
  z-index: 1 !important;
  height: 100% !important;
  min-height: 100% !important;
  border-radius: 0 !important;
  overflow: visible !important;
}

.weather-app--header {
  border-radius: 0 !important;
  overflow: visible !important;
}

.weather-app--header .weather-scene-recovery__stars {
  display: none !important;
}

.weather-app--header,
.weather-header-preview,
.weather-header-card,
.weather-header-card__content,
.weather-header-trigger,
.weather-app__scene,
.weather-app__scene--header,
.weather-app__scene-fallback--header,
.weather-app--header canvas {
  border-radius: 0 !important;
  clip-path: none !important;
}

/* Header scene: rise into the logo row, keep natural aspect (no tall canvas stretch). */
.weather-app--header .weather-app__scene,
.weather-app--header .weather-app__scene--header {
  display: block !important;
  position: absolute !important;
  top: calc(-1 * var(--header-weather-cloud-rise, 0px)) !important;
  left: 50% !important;
  right: auto !important;
  bottom: auto !important;
  width: 114% !important;
  max-width: none !important;
  height: calc(100% + var(--header-weather-cloud-rise, 0px) + var(--header-weather-cloud-extra-h, 24px)) !important;
  min-height: calc(100% + var(--header-weather-cloud-rise, 0px) + var(--header-weather-cloud-extra-h, 24px)) !important;
  max-height: none !important;
  transform: translateX(-50%) !important;
  transform-origin: center top !important;
  overflow: visible !important;
  opacity: 1 !important;
  visibility: visible !important;
  background: transparent !important;
  z-index: 0 !important;
}

/* Blend the overscanned snow surface into the navigation at either end. */
:host([data-weather-variant='header']) .weather-header-preview [data-weather-layer="snow-dunes"] {
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 16%, #000 84%, transparent);
  mask-image: linear-gradient(90deg, transparent, #000 16%, #000 84%, transparent);
}

/* Only isolated cloud banks need a lateral transition at the frame edges. */
:host([data-weather-variant='header']) .weather-header-preview .weather-app__scene--header {
  pointer-events: none !important;
}

:host([data-weather-variant='header']) .weather-header-preview:has([data-weather-cloud-ceiling]) .weather-header-card {
  --weather-text-alpha: 1;
  --weather-eyebrow-alpha: .96;
}

/* Keep readiness at the end of its own :has(). WebKit must recheck the
   mask when the painter changes state without replacing its canvas. */
:host([data-weather-variant='header']) .weather-header-preview .weather-scene-recovery:has(> [data-weather-cloud-procedural-ready]):has([data-weather-cloud-ceiling]) {
  --header-overcast-fallback: none;
  overflow: visible !important;
  -webkit-mask-image: none !important;
  mask-image: none !important;
}

.weather-app--header canvas:not(.weather-satellite-clouds, [data-weather-procedural-cloud], [data-weather-cloud-buffer]) {
  position: absolute !important;
  inset: 0 !important;
  display: block !important;
  width: 100% !important;
  max-width: 100% !important;
  height: 100% !important;
  min-height: 100% !important;
  max-height: none !important;
  transform: none !important;
  transform-origin: center top !important;
  pointer-events: none !important;
  opacity: 1 !important;
  visibility: visible !important;
  background: transparent !important;
  z-index: 0 !important;
}

/* Observed cloud detail crosses the celestial disks, below metrics and precipitation. */
:host([data-weather-variant='header']) .weather-satellite-clouds {
  z-index: 14 !important;
}

.weather-orb-overlay {
  position: absolute !important;
  top: var(--orb-top, 0px) !important;
  left: var(--orb-left, 50%) !important;
  pointer-events: none !important;
  z-index: 12 !important;
  overflow: visible !important;
  isolation: isolate !important;
  opacity: 0 !important;
  visibility: hidden !important;
  transform: translateX(-50%) scale(var(--orb-scale-hidden, 0.94)) !important;
  transform-origin: center center !important;
  transition: opacity 1.35s ease-in-out !important;
  mix-blend-mode: normal !important;
}

.weather-orb-overlay.is-moon {
  /* Paint order: stars (1) → Sun (9) → Moon (10) → clouds (12) → weather info (20+) → rain (200). */
  z-index: 13 !important;
  isolation: isolate !important;
  background: transparent !important;
  background-color: transparent !important;
  box-shadow: none !important;
  filter: brightness(1.18) saturate(1.08) !important;
}

.weather-orb-overlay.is-header-moon {
  filter: none !important;
}

/* Preview orb: anchor point is the geometric center (red-cross slot in the preview band). */
.weather-orb-overlay--preview.is-moon,
.weather-orb-overlay--preview.is-sun {
  transform-origin: center center !important;
}

/* Legacy stack names stay stable; the Moon paints in front of the Sun and below clouds. */
:host([data-weather-variant='header']) .weather-header-preview .weather-orb-stack--preview-back,
.weather-header-preview .weather-orb-stack--preview-back {
  position: absolute !important;
  inset: 0 !important;
  top: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  left: 0 !important;
  width: 100% !important;
  height: 100% !important;
  z-index: 10 !important;
  overflow: visible !important;
  pointer-events: none !important;
  clip-path: none !important;
  -webkit-clip-path: none !important;
  contain: none !important;
}

.weather-orb-overlay--preview.is-moon {
  z-index: 10 !important;
  isolation: isolate !important;
}

:host([data-weather-variant='header']) .weather-header-preview .weather-orb-stack--preview-back .weather-orb-overlay.is-moon,
.weather-header-preview .weather-orb-stack--preview-back .weather-orb-overlay.is-moon {
  contain: none !important;
}

:host([data-weather-variant='header']) .weather-header-preview .weather-orb-stack--preview-back .weather-orb-overlay.is-moon.is-visible,
.weather-header-preview .weather-orb-stack--preview-back .weather-orb-overlay.is-moon.is-visible {
  opacity: calc(var(--orb-crossfade-opacity, 1) * min(var(--orb-moon-transmission, 1), var(--orb-moon-satellite-transmission, 1))) !important;
  visibility: visible !important;
}

.weather-app--header .weather-header-preview .weather-app__scene,
.weather-app--header .weather-header-preview .weather-app__scene--header {
  z-index: 12 !important;
}

.weather-header-preview .weather-orb-stack--preview-front {
  position: absolute !important;
  inset: 0 !important;
  top: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  left: 0 !important;
  width: 100% !important;
  height: 100% !important;
  z-index: 9 !important;
  overflow: visible !important;
  pointer-events: none !important;
}

/* A bright disk can obscure the status shown while the preview has no readings. */
.weather-header-preview:has(> .weather-header-state--recovery) > .weather-orb-stack--preview {
  opacity: 0 !important;
}

/* Keep moon visible in expanded dropdown too. */
.weather-orb-stack--dropdown [data-orb-role='moon'],
.weather-orb-overlay--dropdown.is-moon {
  display: block !important;
  visibility: visible !important;
  pointer-events: none !important;
}

.weather-orb-overlay.is-moon.is-visible {
  transform: translateX(calc(-50% + var(--orb-offset-x, 0px))) translateY(var(--orb-offset-y, 0px))
    scale(var(--orb-scale-visible, 1)) !important;
}

.weather-orb-overlay.is-moon:not(.is-visible) {
  transform: translateX(calc(-50% + var(--orb-offset-x, 0px))) translateY(var(--orb-offset-y, 0px))
    scale(var(--orb-scale-hidden, 0.94)) !important;
}

.weather-orb-overlay.is-sun {
  z-index: 1 !important;
  isolation: auto !important;
  background: transparent !important;
  background-color: transparent !important;
  box-shadow: none !important;
}

:host([data-weather-variant='header']) .weather-orb-overlay.is-sun,
.weather-header-preview .weather-orb-overlay.is-sun,
.weather-header-dropdown__hero .weather-orb-overlay.is-sun {
  z-index: 12 !important;
}

.weather-orb-overlay.is-sun.is-visible {
  transform: translateX(calc(-50% + var(--orb-offset-x, 0px))) translateY(var(--orb-offset-y, 0px))
    scale(var(--orb-scale-visible, 1)) !important;
}

.weather-orb-overlay.is-sun:not(.is-visible) {
  transform: translateX(calc(-50% + var(--orb-offset-x, 0px))) translateY(var(--orb-offset-y, 0px))
    scale(var(--orb-scale-hidden, 0.94)) !important;
}

/* Use a dedicated translucent halo for the painted lunar disk. */
.weather-orb-overlay.is-moon::before,
.weather-orb-overlay.is-moon::after {
  content: none !important;
  display: none !important;
}

.weather-orb-overlay.is-header-moon.is-visible[data-moon-scene='ready']::before {
  content: '' !important;
  display: block !important;
  position: absolute !important;
  inset: 14% !important;
  border-radius: 50% !important;
  background: radial-gradient(circle closest-side, rgb(195 213 226 / 11%) 67%, rgb(195 213 226 / 5%) 81%, transparent 100%) !important;
  z-index: 0 !important;
  opacity: var(--orb-moon-halo-opacity, 1) !important;
  pointer-events: none !important;
  transform: none !important;
}

/* Paint the halo directly so the rotated Moon canvas needs no expanded blur surface. */
.weather-orb-overlay.is-moon.is-visible {
  background-image: radial-gradient(circle closest-side, rgb(232 212 139 / 18%) 45%, rgb(232 212 139 / 8%) 65%, transparent 96%) !important;
}

.weather-orb-overlay.is-visible {
  opacity: var(--orb-crossfade-opacity, 1) !important;
  visibility: visible !important;
  transform: translateX(-50%) scale(var(--orb-scale-visible, 1)) !important;
}

.weather-orb-stack {
  position: absolute !important;
  inset: 0 !important;
  pointer-events: none !important;
  z-index: 12 !important;
  overflow: visible !important;
  max-width: 100% !important;
  max-height: 100% !important;
}

.weather-orb-stack .weather-orb-overlay {
  top: var(--orb-top, 0px) !important;
  left: var(--orb-left, 50%) !important;
}

.weather-orb-overlay--preview {
  width: clamp(82px, 19vw, 118px) !important;
  height: clamp(82px, 19vw, 118px) !important;
}

.weather-orb-overlay--preview.is-moon,
.weather-orb-overlay--dropdown.is-moon {
  --orb-scale-visible: ${HEADER_WEATHER_MOON_PREVIEW_LAYOUT.scale.toFixed(3)};
  --orb-scale-hidden: var(--orb-scale-visible, 1);
  width: calc(clamp(${68 * HEADER_WEATHER_MOON_SIZE_FACTOR}px, ${14 * HEADER_WEATHER_MOON_SIZE_FACTOR}vw, ${92 * HEADER_WEATHER_MOON_SIZE_FACTOR}px) / var(--orb-scale-visible, 1)) !important;
  height: calc(clamp(${68 * HEADER_WEATHER_MOON_SIZE_FACTOR}px, ${14 * HEADER_WEATHER_MOON_SIZE_FACTOR}vw, ${92 * HEADER_WEATHER_MOON_SIZE_FACTOR}px) / var(--orb-scale-visible, 1)) !important;
}

.weather-orb-overlay--preview.is-moon {
  left: ${HEADER_WEATHER_MOON_PREVIEW_ANCHOR.left}% !important;
  top: 50% !important;
  right: auto !important;
  bottom: auto !important;
  margin: 0 !important;
  transition: opacity 1.35s ease-in-out !important;
}

.weather-orb-overlay--preview.is-moon.is-visible,
.weather-orb-overlay--preview.is-moon:not(.is-visible) {
  transform: translateX(calc(-50% + ${HEADER_WEATHER_MOON_PREVIEW_ANCHOR.offsetX}px))
    translateY(calc(-50% + ${HEADER_WEATHER_MOON_PREVIEW_ANCHOR.offsetY}px))
    scale(var(--orb-scale-visible, 1)) !important;
}

.weather-orb-overlay--preview.is-moon:not(.is-visible) {
  transform: translateX(calc(-50% + ${HEADER_WEATHER_MOON_PREVIEW_ANCHOR.offsetX}px))
    translateY(calc(-50% + ${HEADER_WEATHER_MOON_PREVIEW_ANCHOR.offsetY}px))
    scale(var(--orb-scale-hidden, 0.94)) !important;
}

.weather-orb-overlay--preview.is-sun {
  left: ${HEADER_WEATHER_SUN_PREVIEW_ANCHOR.left}% !important;
  top: 50% !important;
  right: auto !important;
  bottom: auto !important;
  margin: 0 !important;
  transition: opacity 1.35s ease-in-out !important;
}

.weather-orb-overlay--preview.is-sun.is-visible,
.weather-orb-overlay--preview.is-sun:not(.is-visible) {
  transform: translateX(calc(-50% + ${HEADER_WEATHER_SUN_PREVIEW_ANCHOR.offsetX}px))
    translateY(calc(-50% + ${HEADER_WEATHER_SUN_PREVIEW_ANCHOR.offsetY}px))
    scale(var(--orb-scale-visible, 1)) !important;
}

.weather-orb-overlay--preview.is-sun:not(.is-visible) {
  transform: translateX(calc(-50% + ${HEADER_WEATHER_SUN_PREVIEW_ANCHOR.offsetX}px))
    translateY(calc(-50% + ${HEADER_WEATHER_SUN_PREVIEW_ANCHOR.offsetY}px))
    scale(var(--orb-scale-hidden, 0.94)) !important;
}

.weather-orb-overlay--dropdown {
  width: clamp(72px, 15vw, 96px) !important;
  height: clamp(72px, 15vw, 96px) !important;
}

.weather-orb-overlay--dropdown.is-moon,
.weather-orb-overlay--dropdown.is-sun {
  left: ${HEADER_WEATHER_ORB_PREVIEW_ANCHOR.left}% !important;
  top: 35% !important;
}

.weather-orb-overlay--dropdown.is-moon.is-visible,
.weather-orb-overlay--dropdown.is-sun.is-visible {
  transform: translate(-50%, -50%) scale(var(--orb-scale-visible, 1)) !important;
}

.weather-orb-overlay--dropdown.is-moon:not(.is-visible),
.weather-orb-overlay--dropdown.is-sun:not(.is-visible) {
  transform: translate(-50%, -50%) scale(var(--orb-scale-hidden, 0.94)) !important;
}

.weather-orb-overlay--preview.is-sun,
.weather-orb-overlay--dropdown.is-sun {
  width: clamp(68px, 14vw, 92px) !important;
  height: clamp(68px, 14vw, 92px) !important;
}

.weather-orb-overlay__video {
  display: block !important;
  width: 100% !important;
  height: 100% !important;
  object-fit: contain !important;
  object-position: center center !important;
  opacity: var(--orb-core-opacity, 1) !important;
  transition: opacity 220ms ease !important;
  image-rendering: auto !important;
}

.weather-orb-overlay__video[hidden] {
  display: none !important;
}

.weather-orb-overlay__canvas {
  display: block !important;
  width: 100% !important;
  height: 100% !important;
  opacity: var(--orb-core-opacity, 1) !important;
  transition: opacity 220ms ease !important;
}

.weather-orb-overlay__image {

  display: block !important;
  width: 100% !important;
  height: 100% !important;
  object-fit: contain !important;
  opacity: var(--orb-core-opacity, 1) !important;
  transition: opacity 220ms ease !important;
}

/* [hidden] must override display:block !important — higher specificity (class+attr) wins */
.weather-orb-overlay__canvas[hidden],
.weather-orb-overlay__image[hidden] {
  display: none !important;
}

.weather-orb-overlay::before,
.weather-orb-overlay::after {
  content: none !important;
  display: none !important;
  pointer-events: none !important;
  opacity: 0 !important;
}

/* Hard-disable decorative cloud veil layers (they produced oval artifacts). */
.weather-orb-overlay.has-cloud-veil::before,
.weather-orb-overlay.has-cloud-veil::after {
  content: none !important;
  display: none !important;
  opacity: 0 !important;
}

/* Re-enable cloud veil only for sun with non-oval layers. */
.weather-orb-overlay.is-sun.has-cloud-veil::before,
.weather-orb-overlay.is-sun.has-cloud-veil::after {
  content: "" !important;
  display: block !important;
  border-radius: 0 !important;
}

  .weather-orb-overlay.is-sun.has-cloud-veil::before {
  inset: 18% -10% 36% -10% !important;
  opacity: calc(var(--orb-cloud-alpha, 0) * 0.42) !important;
  background:
    linear-gradient(
      180deg,
      rgba(244, 247, 255, 0.52) 0%,
      rgba(214, 225, 241, 0.26) 36%,
      rgba(156, 173, 199, 0.12) 64%,
      rgba(0, 0, 0, 0) 100%
    ),
    linear-gradient(
      166deg,
      rgba(240, 244, 252, 0.36) 0%,
      rgba(204, 217, 238, 0.16) 42%,
      rgba(0, 0, 0, 0) 82%
    ) !important;
  transform:
    translate3d(calc(var(--orb-cloud-drift, 1) * -2%), calc(var(--orb-cloud-lift, 0px) * 0.5), 0)
    skewX(-8deg);
  animation: headerWeatherSunVeilA 11.8s ease-in-out infinite !important;
}

.weather-orb-overlay.is-sun.has-cloud-veil::after {
  inset: 42% -14% 10% -6% !important;
  opacity: calc(var(--orb-cloud-alpha, 0) * 0.3) !important;
  background:
    linear-gradient(
      180deg,
      rgba(250, 252, 255, 0.36) 0%,
      rgba(214, 225, 241, 0.18) 34%,
      rgba(0, 0, 0, 0) 100%
    ),
    linear-gradient(
      194deg,
      rgba(232, 239, 250, 0.3) 0%,
      rgba(196, 210, 234, 0.14) 46%,
      rgba(0, 0, 0, 0) 86%
    ) !important;
  transform:
    translate3d(calc(var(--orb-cloud-drift, 1) * 2%), calc(var(--orb-cloud-lift, 0px) * 0.2), 0)
    skewX(7deg);
  animation: headerWeatherSunVeilB 14.6s ease-in-out infinite !important;
}

.weather-orb-overlay.has-cloud-veil::before {
  inset: 30% 4% 20% 3%;
  background:
    linear-gradient(
      180deg,
      rgba(255, 255, 255, 0) 0%,
      rgba(248, 250, 255, var(--orb-cloud-highlight-alpha, 0.2)) 24%,
      rgba(206, 220, 244, var(--orb-cloud-depth-alpha, 0.3)) 54%,
      rgba(121, 139, 180, 0.08) 78%,
      rgba(0, 0, 0, 0) 100%
    ),
    radial-gradient(ellipse at 18% 52%, rgba(241, 246, 255, 0.58) 0%, rgba(203, 216, 242, 0.34) 30%, rgba(118, 136, 176, 0.07) 64%, transparent 74%),
    radial-gradient(ellipse at 52% 48%, rgba(244, 248, 255, 0.62) 0%, rgba(209, 222, 245, 0.32) 32%, rgba(113, 133, 176, 0.08) 66%, transparent 78%),
    radial-gradient(ellipse at 82% 56%, rgba(236, 242, 255, 0.56) 0%, rgba(194, 210, 238, 0.28) 31%, rgba(107, 124, 168, 0.06) 67%, transparent 80%);
  filter: none !important;
  transform:
    translate3d(calc(var(--orb-cloud-drift, 1) * 0%), var(--orb-cloud-lift, 0px), 0)
    scaleX(calc(var(--orb-cloud-stretch-x, 1.16) * 0.82))
    scaleY(calc(var(--orb-cloud-stretch-y, 0.84) * 0.82));
  animation: headerWeatherOrbCloudFloat 10.8s ease-in-out infinite;
}

.weather-orb-overlay.has-cloud-veil::after {
  inset: 37% -6% 18% 8%;
  background:
    linear-gradient(
      180deg,
      rgba(255, 255, 255, 0) 0%,
      rgba(250, 252, 255, 0.12) 34%,
      rgba(201, 214, 239, 0.2) 62%,
      rgba(0, 0, 0, 0) 100%
    ),
    radial-gradient(ellipse at 30% 54%, rgba(244, 247, 255, 0.42) 0%, rgba(204, 216, 240, 0.18) 34%, transparent 72%),
    radial-gradient(ellipse at 74% 46%, rgba(238, 244, 255, 0.36) 0%, rgba(186, 203, 236, 0.16) 30%, transparent 70%);
  filter: none !important;
  opacity: calc(var(--orb-cloud-alpha, 0) * 0.34);
  transform:
    translate3d(calc(var(--orb-cloud-drift, 1) * 2%), calc(var(--orb-cloud-lift, 0px) * 0.4), 0)
    scaleX(calc(var(--orb-cloud-stretch-x, 1.16) * 0.78))
    scaleY(calc(var(--orb-cloud-stretch-y, 0.84) * 0.78));
  animation: headerWeatherOrbCloudFloatAlt 14.2s ease-in-out infinite;
}

.weather-orb-overlay.is-sun.has-cloud-veil::before {
  box-shadow: 0 0 18px rgba(255, 219, 142, 0.12);
}

.weather-orb-overlay.is-moon.has-cloud-veil::before,
.weather-orb-overlay.is-moon.has-cloud-veil::after {
  background-blend-mode: screen;
}

/* Preview (compact header) — cloud veil full size, layers spread chaotically */
.weather-orb-overlay--preview.has-cloud-veil::before {
  inset: 5% -14% 42% -10%;
  filter: none !important;
  transform:
    translate3d(calc(var(--orb-cloud-drift, 1) * -4%), calc(var(--orb-cloud-lift, 0px) - 6px), 0)
    scaleX(calc(var(--orb-cloud-stretch-x, 1.16) * 1.16))
    scaleY(calc(var(--orb-cloud-stretch-y, 0.84) * 0.65));
  animation: headerWeatherOrbCloudFloatPreviewA 11.4s ease-in-out infinite;
}
.weather-orb-overlay--preview.has-cloud-veil::after {
  inset: 52% -8% -18% 16%;
  filter: none !important;
  transform:
    translate3d(calc(var(--orb-cloud-drift, 1) * 6%), calc(var(--orb-cloud-lift, 0px) + 8px), 0)
    scaleX(calc(var(--orb-cloud-stretch-x, 1.16) * 1.00))
    scaleY(calc(var(--orb-cloud-stretch-y, 0.84) * 1.03));
  animation: headerWeatherOrbCloudFloatPreviewB 15.6s ease-in-out infinite;
}

.weather-orb-overlay--preview.is-sun.has-cloud-veil::before,
.weather-orb-overlay--preview.is-sun.has-cloud-veil::after {
  z-index: 3 !important;
  opacity: calc(var(--orb-cloud-alpha, 0) * 0.7) !important;
}

.weather-orb-overlay.is-moon .weather-orb-overlay__canvas,
.weather-orb-overlay.is-moon .weather-orb-overlay__image,
.weather-orb-overlay.is-moon .weather-orb-overlay__video {
  position: relative;
  z-index: 1 !important;
  isolation: isolate !important;
  object-position: ${HEADER_WEATHER_MOON_PREVIEW_LAYOUT.objectPosition} !important;
}

.weather-orb-overlay--preview.is-sun .weather-orb-overlay__canvas,
.weather-orb-overlay--preview.is-sun .weather-orb-overlay__image,
.weather-orb-overlay--preview.is-sun .weather-orb-overlay__video {
  position: relative;
  z-index: 1 !important;
  object-position: ${HEADER_WEATHER_SUN_PREVIEW_LAYOUT.objectPosition} !important;
}

.weather-orb-overlay--dropdown.is-sun .weather-orb-overlay__canvas,
.weather-orb-overlay--dropdown.is-sun .weather-orb-overlay__image,
.weather-orb-overlay--dropdown.is-sun .weather-orb-overlay__video {
  position: relative;
  z-index: 1 !important;
  object-position: ${HEADER_WEATHER_SUN_DROPDOWN_LAYOUT.objectPosition} !important;
}

.weather-orb-overlay--preview.is-moon.has-cloud-veil::before,
.weather-orb-overlay--preview.is-moon.has-cloud-veil::after {
  z-index: 2 !important;
}

@keyframes headerWeatherOrbCloudFloatPreviewA {
  0%,
  100% {
    transform: translate3d(-6%, -4%, 0) scale(1.06);
  }
  38% {
    transform: translate3d(5%, 2%, 0) scale(0.94);
  }
  70% {
    transform: translate3d(-2%, 5%, 0) scale(1.02);
  }
}

@keyframes headerWeatherOrbCloudFloatPreviewB {
  0%,
  100% {
    transform: translate3d(8%, 6%, 0) scale(0.96);
  }
  45% {
    transform: translate3d(-7%, -3%, 0) scale(1.08);
  }
  80% {
    transform: translate3d(3%, -6%, 0) scale(0.98);
  }
}

@keyframes headerWeatherOrbCloudFloat {
  0%,
  100% {
    transform: translate3d(-2%, 0, 0) scale(1);
  }

  50% {
    transform: translate3d(3%, -2%, 0) scale(1.04);
  }
}

@keyframes headerWeatherOrbCloudFloatAlt {
  0%,
  100% {
    transform: translate3d(3%, 0, 0) scale(1.02);
  }

  50% {
    transform: translate3d(-5%, 2%, 0) scale(0.97);
  }
}

@keyframes headerWeatherSunVeilA {
  0%,
  100% {
    transform: translate3d(-3%, -2%, 0) skewX(-8deg);
  }
  50% {
    transform: translate3d(4%, 2%, 0) skewX(-5deg);
  }
}

@keyframes headerWeatherSunVeilB {
  0%,
  100% {
    transform: translate3d(3%, 2%, 0) skewX(7deg);
  }
  50% {
    transform: translate3d(-4%, -1%, 0) skewX(4deg);
  }
}

.weather-orb-overlay.is-sun .weather-orb-overlay__canvas,
.weather-orb-overlay.is-sun .weather-orb-overlay__image {
  filter: none !important;
}

.weather-orb-overlay.is-sun .weather-orb-overlay__video,
.weather-orb-overlay.is-sun .weather-orb-overlay__canvas,
.weather-orb-overlay.is-sun .weather-orb-overlay__image {
  position: relative !important;
  z-index: 1 !important;
}

.weather-orb-overlay.is-sun.has-cloud-veil::before,
.weather-orb-overlay.is-sun.has-cloud-veil::after {
  z-index: 2 !important;
}

/* Moon — VP9 WebM native-alpha render. */
.weather-orb-overlay.is-moon.is-native-alpha .weather-orb-overlay__video {
  display: block !important;
  visibility: visible !important;
  opacity: 1 !important;
  background: transparent !important;
  mix-blend-mode: normal !important;
  image-rendering: auto !important;
}

.weather-orb-overlay.is-moon.is-native-alpha .weather-orb-overlay__video {
  filter:
    brightness(1.1)
    saturate(1.18)
    hue-rotate(12deg)
    contrast(1.05) !important;
}

.weather-orb-overlay.is-moon.is-native-alpha .weather-orb-overlay__canvas,
.weather-orb-overlay.is-moon.is-native-alpha .weather-orb-overlay__image {
  display: none !important;
}

/* Rotating WebGL Sun: full 3D sphere on a transparent canvas. */
.weather-orb-overlay.is-sun.is-header-sun .weather-orb-overlay__video,
.weather-orb-overlay.is-sun.is-header-sun .weather-orb-overlay__image {
  display: none !important;
  visibility: hidden !important;
}

.weather-orb-overlay.is-sun.is-header-sun.is-visible {
  opacity: calc(var(--orb-crossfade-opacity, 1) * var(--orb-sun-transmission, 1)) !important;
}

.weather-orb-overlay.is-moon.is-visible {
  opacity: calc(var(--orb-crossfade-opacity, 1) * min(var(--orb-moon-transmission, 1), var(--orb-moon-satellite-transmission, 1))) !important;
}

.weather-orb-overlay.is-sun.is-header-sun[data-sun-scene='loading'],
.weather-orb-overlay.is-sun.is-header-sun:not([data-sun-scene='ready']):not([data-sun-surface='ready']) {
  opacity: 0 !important;
}

.weather-orb-overlay.is-sun.is-header-sun .weather-orb-overlay__canvas {
  display: block !important;
  visibility: visible !important;
  opacity: 1 !important;
  width: calc(100% * ${HEADER_WEATHER_SUN_MEDIA_SCALE}) !important;
  height: calc(100% * ${HEADER_WEATHER_SUN_MEDIA_SCALE}) !important;
  max-width: none !important;
  max-height: none !important;
  left: ${(1 - HEADER_WEATHER_SUN_MEDIA_SCALE) * 50}% !important;
  top: ${(1 - HEADER_WEATHER_SUN_MEDIA_SCALE) * 50}% !important;
  margin: 0 !important;
  background: transparent !important;
  position: absolute !important;
  z-index: 1;
  filter:
    brightness(${HEADER_WEATHER_SUN_BRIGHTNESS})
    drop-shadow(0 0 2px rgb(var(--orb-sun-glow-rgb, 255 255 255) / .24)) !important;
  mix-blend-mode: normal !important;
}

.weather-orb-overlay.is-sun.is-header-sun.has-cloud-veil::before,
.weather-orb-overlay.is-sun.is-header-sun.has-cloud-veil::after {
  opacity: 0.36 !important;
}

/* During normal loading reveal only the finished, textured 3D surface. */
.weather-orb-overlay.is-header-sun:not([data-sun-scene='ready']) .weather-orb-overlay__canvas {
  visibility: hidden !important;
}

.weather-orb-overlay.is-sun.is-header-sun[data-sun-surface='ready']:is([data-sun-scene='failed'], [data-sun-scene='lost']) {
  filter: drop-shadow(0 0 4px rgb(var(--orb-sun-glow-rgb, 255 255 255) / .3))
    drop-shadow(0 0 9px rgb(var(--orb-sun-glow-rgb, 255 255 255) / .12));
  animation: weatherSunRecoveryGlow 6.4s ease-in-out infinite;
}

.weather-orb-overlay.is-sun.is-header-sun[data-sun-surface='ready']:is([data-sun-scene='failed'], [data-sun-scene='lost']) .weather-orb-overlay__image {
  display: block !important;
  visibility: visible !important;
  opacity: 1 !important;
  width: ${HEADER_WEATHER_SUN_DISC_FRACTION * 100}% !important;
  height: ${HEADER_WEATHER_SUN_DISC_FRACTION * 100}% !important;
  position: absolute !important;
  z-index: 1;
  left: ${(1 - HEADER_WEATHER_SUN_DISC_FRACTION) * 50}% !important;
  top: ${(1 - HEADER_WEATHER_SUN_DISC_FRACTION) * 50}% !important;
  margin: 0 !important;
  border-radius: 50% !important;
  overflow: hidden !important;
  clip-path: circle(50%) !important;
  object-fit: cover !important;
  background: radial-gradient(circle at 35% 32%, #fff8cd, #ffc356 60%, #e87b28);
  filter: var(--orb-sun-recovery-filter, grayscale(1) contrast(0.04) brightness(1.9)) !important;
  transition: filter 3s ease-in-out;
}

@keyframes weatherSunRecoveryGlow {
  0%, 100% { filter: drop-shadow(0 0 4px rgb(var(--orb-sun-glow-rgb, 255 255 255) / .3)) drop-shadow(0 0 9px rgb(var(--orb-sun-glow-rgb, 255 255 255) / .12)); }
  50% { filter: drop-shadow(0 0 5px rgb(var(--orb-sun-glow-rgb, 255 255 255) / .38)) drop-shadow(0 0 11px rgb(var(--orb-sun-glow-rgb, 255 255 255) / .16)); }
}

/* Moon — MP4 fallback: off-screen decode + canvas chroma-key (Safari / no WebM). */
.weather-orb-overlay.is-moon:not(.is-native-alpha) .weather-orb-overlay__video {
  display: none !important;
  visibility: hidden !important;
  opacity: 0 !important;
  pointer-events: none !important;
}

.weather-orb-overlay.is-moon:not(.is-native-alpha) .weather-orb-overlay__canvas {
  opacity: 1 !important;
  visibility: visible !important;
  background: transparent !important;
  filter: none !important;
  mix-blend-mode: normal !important;
  image-rendering: auto !important;
}

.weather-orb-overlay.is-moon:not(.is-native-alpha) .weather-orb-overlay__canvas,
.weather-orb-overlay.is-moon:not(.is-native-alpha) .weather-orb-overlay__image {
  filter:
    brightness(1.08)
    saturate(1.14)
    hue-rotate(12deg)
    contrast(1.04) !important;
}

.weather-orb-overlay.is-moon:not(.is-native-alpha) .weather-orb-overlay__image {
  display: none !important;
  filter: none !important;
}

/* The buffer never enters the browser's scene. Only the tightly cropped PNG is painted. */
.weather-orb-overlay.is-moon.is-header-moon .weather-orb-overlay__canvas {
  display: none !important;
}

.weather-orb-overlay.is-moon.is-header-moon .weather-orb-overlay__image:not([hidden]) {
  position: absolute !important;
  inset: 0 !important;
  display: block !important;
  margin: auto !important;
  width: var(--lunar-image-size) !important;
  height: var(--lunar-image-size) !important;
  border-radius: 50% !important;
  -webkit-clip-path: circle(50%) !important;
  clip-path: circle(50%) !important;
  filter: none !important;
}

:host([data-weather-variant='header']) .weather-header-preview .weather-app__scene--header canvas,
:host([data-weather-variant='header']) .weather-header-dropdown__scene canvas:not(.weather-orb-overlay__canvas) {
  filter: none !important;
}

.weather-header-preview {
  isolation: isolate !important;
  overflow: visible !important;
  contain: none !important;
}

:host([data-weather-variant='header']),
:host([data-weather-variant='header']) [data-weather-widget-root],
:host([data-weather-variant='header']) .weather-header-preview {
  contain: none !important;
}

:host([data-weather-variant='header']) .weather-header-preview__stars-back.is-night-sky::before,
:host([data-weather-variant='header']) .weather-header-preview__stars-back.is-night-sky::after,
.weather-header-preview__stars-back.is-night-sky::before,
.weather-header-preview__stars-back.is-night-sky::after {
  content: '' !important;
  display: block !important;
  position: absolute !important;
  inset: 0 !important;
  pointer-events: none !important;
  z-index: 0 !important;
  opacity: var(--preview-stars-opacity, 0.82);
  mix-blend-mode: normal !important;
  background-color: transparent !important;
  border: none !important;
  box-shadow: none !important;
  filter: none !important;
  mask-image: none !important;
  -webkit-mask-image: none !important;
}

:host([data-weather-variant='header']) .weather-header-preview__stars-back.is-night-sky::before,
.weather-header-preview__stars-back.is-night-sky::before {
  background: ${STARFIELD_FAINT} !important;
  background-repeat: no-repeat !important;
  animation: weatherHeaderStarsTwinkle 6.6s ease-in-out infinite;
}

:host([data-weather-variant='header']) .weather-header-preview__stars-back.is-night-sky::after,
.weather-header-preview__stars-back.is-night-sky::after {
  opacity: calc(var(--preview-bright-stars-opacity, 0) * 0.72);
  filter: none !important;
  background: ${STARFIELD_BRIGHT} !important;
  background-repeat: no-repeat !important;
  animation: weatherHeaderStarsTwinkleAlt 8.1s ease-in-out infinite;
}

/* Menu hero: balanced grid, natural cloud band, compact celestial accent. */
/* Full-menu night stars (hero + forecast + details), same rules as preview strip. */
:host([data-weather-variant='header']) .weather-header-dropdown__stars-back:not(.is-night-sky)::before,
:host([data-weather-variant='header']) .weather-header-dropdown__stars-back:not(.is-night-sky)::after {
  content: none !important;
  display: none !important;
  background: none !important;
  box-shadow: none !important;
}

.weather-header-dropdown__stars-back {
  position: absolute !important;
  inset: 0 !important;
  z-index: 0 !important;
  pointer-events: none !important;
  overflow: visible !important;
  isolation: isolate !important;
}

:host([data-weather-variant='header']) .weather-header-dropdown__stars-back.is-night-sky::before,
:host([data-weather-variant='header']) .weather-header-dropdown__stars-back.is-night-sky::after,
.weather-header-dropdown__stars-back.is-night-sky::before,
.weather-header-dropdown__stars-back.is-night-sky::after {
  content: '' !important;
  display: block !important;
  position: absolute !important;
  inset: 0 !important;
  pointer-events: none !important;
  z-index: 0 !important;
  opacity: var(--dropdown-stars-opacity, 0.82);
  mix-blend-mode: normal !important;
  background-color: transparent !important;
  border: none !important;
  box-shadow: none !important;
  filter: none !important;
  mask-image: none !important;
  -webkit-mask-image: none !important;
}

:host([data-weather-variant='header']) .weather-header-dropdown__stars-back.is-night-sky::before,
.weather-header-dropdown__stars-back.is-night-sky::before {
  background: ${STARFIELD_FAINT} !important;
  background-repeat: no-repeat !important;
  animation: weatherDropdownStarsTwinkle 6.6s ease-in-out infinite;
}

:host([data-weather-variant='header']) .weather-header-dropdown__stars-back.is-night-sky::after,
.weather-header-dropdown__stars-back.is-night-sky::after {
  opacity: calc(var(--dropdown-bright-stars-opacity, 0) * 0.74);
  background: ${STARFIELD_BRIGHT} !important;
  background-repeat: no-repeat !important;
  animation: weatherDropdownStarsTwinkleAlt 8.1s ease-in-out infinite;
}

.weather-header-dropdown__body,
.weather-header-dropdown__forecast-list,
.weather-header-dropdown__detail-card,
.weather-header-dropdown__forecast-pill,
.weather-header-dropdown .weather-location-selector {
  position: relative !important;
  z-index: 1 !important;
}

.weather-header-dropdown__hero,
.weather-header-dropdown__body,
.weather-header-dropdown__forecast-list,
.weather-header-dropdown__detail-card,
.weather-header-dropdown__forecast-pill {
  background-color: transparent !important;
  background-image: none !important;
}

.weather-header-attribution {
  display: flex !important;
  flex-wrap: wrap !important;
  justify-content: flex-end !important;
  gap: 4px 10px !important;
  margin-top: 2px !important;
  color: rgb(255 231 184 / 56%) !important;
  font-size: 8px !important;
  line-height: 1.35 !important;
  letter-spacing: 0.04em !important;
}

.weather-header-attribution a {
  color: inherit !important;
  text-decoration: none !important;
}

.weather-header-attribution a:hover,
.weather-header-attribution a:focus-visible {
  color: rgb(255 239 209 / 88%) !important;
  text-decoration: underline !important;
}

.weather-header-dropdown__hero {
  position: relative !important;
  border-bottom: 0 !important;
  isolation: auto !important;
  overflow: visible !important;
  flex: none;
  display: grid !important;
  grid-template-rows: auto auto !important;
  align-content: start !important;
  row-gap: 0 !important;
  min-height: 0 !important;
}

.weather-header-dropdown__hero::after {
  content: none !important;
}

.weather-header-dropdown > :is(.weather-sky-backdrop, .weather-header-dropdown__scene, .weather-header-dropdown__stars-back) {
  translate: 0 var(--weather-dropdown-scene-scroll, 0px);
}

/* The frame clips the sky. A second fade on the scene would expose the dark panel. */
:host([data-weather-variant='header']) .weather-header-dropdown > .weather-header-dropdown__scene .weather-scene-recovery,
:host([data-weather-variant='header']) .weather-header-dropdown > .weather-header-dropdown__scene .weather-scene-recovery__clouds {
  -webkit-mask-image: none !important;
  mask-image: none !important;
}

.weather-header-dropdown > .weather-sky-backdrop {
  opacity: calc(var(--weather-sky-opacity, 0) * 0.62);
}

.weather-header-dropdown > .weather-header-dropdown__scene {
  position: absolute !important;
  inset: 0 !important;
  z-index: 12 !important;
  isolation: isolate !important;
  pointer-events: none !important;
}

.weather-header-dropdown > .weather-header-dropdown__scene canvas:not([data-weather-layer], [data-weather-procedural-cloud], [data-weather-cloud-buffer]) {
  display: block !important;
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  min-height: 0 !important;
  max-height: none !important;
  opacity: 0.38 !important;
  visibility: visible !important;
  pointer-events: none !important;
}

.weather-header-dropdown__hero .weather-orb-stack {
  z-index: 10 !important;
  pointer-events: none !important;
}

.weather-header-dropdown__scene.is-night-sky::before,
.weather-header-dropdown__scene.is-night-sky::after {
  content: none !important;
  display: none !important;
  background: none !important;
}

@keyframes weatherDropdownStarsTwinkle {
  0%,
  100% {
    opacity: calc(var(--dropdown-stars-opacity, 0.82) * 0.88);
    transform: translateY(0);
  }

  50% {
    opacity: var(--dropdown-stars-opacity, 0.82);
    transform: translateY(-0.5px);
  }
}

@keyframes weatherDropdownStarsTwinkleAlt {
  0%,
  100% {
    opacity: calc(var(--dropdown-bright-stars-opacity, 0) * 0.56);
  }

  50% {
    opacity: calc(var(--dropdown-bright-stars-opacity, 0) * 0.74);
  }
}

@keyframes weatherHeaderStarsTwinkle {
  0%,
  100% {
    opacity: calc(var(--preview-stars-opacity, 0.82) * 0.88);
    transform: translateY(0);
  }

  50% {
    opacity: var(--preview-stars-opacity, 0.82);
    transform: translateY(-0.5px);
  }
}

@keyframes weatherHeaderStarsTwinkleAlt {
  0%,
  100% {
    opacity: calc(var(--preview-bright-stars-opacity, 0) * 0.56);
  }

  50% {
    opacity: calc(var(--preview-bright-stars-opacity, 0) * 0.74);
  }
}

.weather-orb-overlay__canvas,
.weather-orb-overlay__video,
.weather-orb-overlay__image {
  filter: none !important;
}

.weather-header-trigger {
  z-index: 30 !important;
  cursor: default !important;
  pointer-events: auto !important;
}

.weather-header-card {
  position: absolute !important;
  inset: 0 !important;
  z-index: 20 !important;
  background: transparent !important;
  background-color: transparent !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  pointer-events: none !important;
}

.weather-header-card,
.weather-header-card__content,
.weather-header-trigger {
  opacity: 1 !important;
  visibility: visible !important;
}

.weather-header-card__content {
  position: relative !important;
  display: block !important;
  width: 100% !important;
  min-height: 100% !important;
  height: 100% !important;
  z-index: 22 !important;
  overflow: visible !important;
  background: transparent !important;
  pointer-events: none !important;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.56) !important;
  box-sizing: border-box !important;
  padding: 2px 18px 0 var(--header-weather-text-inset, 0px) !important;
}

.weather-header-card__title-block,
.weather-header-card__eyebrow,
.weather-header-card__location-row,
.weather-header-card__location,
.weather-header-card__meta,
.weather-location-selector,
.weather-location-selector__current {
  margin-left: 0 !important;
  padding-left: 0 !important;
  text-align: left !important;
  justify-content: flex-start !important;
  align-items: flex-start !important;
}

.weather-header-card__title-block {
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-start !important;
  width: max-content !important;
  max-width: 100% !important;
}

.weather-header-card__info-panel,
.weather-header-card__left-stack {
  --weather-info-title-temp-gap: 2px;
  --weather-info-temp-feels-gap: 8px;
  --weather-info-feels-line-gap: 2px;
  --weather-feels-stack-max-height: calc(var(--header-weather-temp-value-size, 22px) * 0.9);
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-start !important;
  justify-content: flex-start !important;
  width: max-content !important;
  max-width: calc(100% - 118px) !important;
  margin: 0 !important;
  padding: 0 0 10px 0 !important;
  box-sizing: border-box !important;
  flex-shrink: 0 !important;
  row-gap: var(--weather-info-title-temp-gap, 2px) !important;
  position: relative !important;
  left: 0 !important;
  transform: none !important;
  pointer-events: none !important;
}

.weather-header-card__info-panel > .weather-header-card__title-block,
.weather-header-card__left-stack > .weather-header-card__title-block,
.weather-header-card__info-panel > .weather-header-card__temp-row,
.weather-header-card__left-stack > .weather-header-card__temp-row {
  margin-left: 0 !important;
  padding-left: 0 !important;
  left: 0 !important;
  right: auto !important;
  transform: none !important;
  align-self: flex-start !important;
}

.weather-header-card__temp-row {
  display: grid !important;
  grid-template-columns: max-content max-content !important;
  grid-template-rows: auto !important;
  align-items: center !important;
  justify-content: start !important;
  column-gap: var(--weather-info-temp-feels-gap, 8px) !important;
  row-gap: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  width: max-content !important;
  max-width: none !important;
  position: relative !important;
  pointer-events: none !important;
  border: none !important;
  background: transparent !important;
}

.weather-header-card__info-panel > .weather-header-card__bottom,
.weather-header-card__left-stack > .weather-header-card__bottom {
  display: none !important;
}

.weather-header-card__temp-row > .weather-header-card__chips:empty {
  display: none !important;
}

.weather-header-card__metrics-panel,
.weather-header-card__right-column {
  --weather-metrics-gap: 0px;
  position: absolute !important;
  right: 2px !important;
  top: 4px !important;
  bottom: 4px !important;
  left: auto !important;
  display: flex !important;
  flex-direction: column !important;
  justify-content: space-between !important;
  align-items: flex-end !important;
  width: max-content !important;
  min-width: 62px !important;
  max-width: none !important;
  min-height: calc(100% - 8px) !important;
  text-align: right !important;
  z-index: 124 !important;
  pointer-events: none !important;
  row-gap: var(--weather-metrics-gap, 0px) !important;
  box-sizing: border-box !important;
  padding: 0 !important;
  margin: 0 !important;
  transform: none !important;
}

.weather-header-card__metrics-block {
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-end !important;
  justify-content: space-between !important;
  align-self: stretch !important;
  width: 100% !important;
  max-width: 100% !important;
  height: 100% !important;
  min-height: 100% !important;
  max-height: 100% !important;
  row-gap: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  box-sizing: border-box !important;
}

/* Adaptive readability: no rectangular tiles — only typography opacity + shadow on bright clouds. */
:host([data-weather-variant='header']) .weather-header-card__content::before,
:host([data-weather-variant='header']) .weather-header-card__right-column::before {
  display: none !important;
  content: none !important;
  opacity: 0 !important;
  background: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  box-shadow: none !important;
}

:host([data-weather-variant='header']) .weather-header-card__chip {
  background: transparent !important;
  border: none !important;
  border-radius: 0 !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  box-shadow: none !important;
}

:host([data-weather-variant='header']) .weather-header-card__title-block,
:host([data-weather-variant='header']) .weather-header-card__bottom,
:host([data-weather-variant='header']) .weather-header-card__right-column,
:host([data-weather-variant='header']) .weather-header-card__metrics-block,
:host([data-weather-variant='header']) .weather-header-card__metrics-block > .weather-header-card__condition,
:host([data-weather-variant='header']) .weather-header-card__metrics-block > .weather-header-card__chip,
:host([data-weather-variant='header']) .weather-header-card__condition,
:host([data-weather-variant='header']) .weather-header-card__chip,
:host([data-weather-variant='header']) .weather-header-card__chip span,
:host([data-weather-variant='header']) .weather-header-card__chip strong,
:host([data-weather-variant='header']) .weather-header-card__temperature,
:host([data-weather-variant='header']) .weather-header-card__temperature-value,
:host([data-weather-variant='header']) .weather-header-card__temperature-unit,
:host([data-weather-variant='header']) .weather-header-card__location,
:host([data-weather-variant='header']) .weather-header-card__meta,
:host([data-weather-variant='header']) .weather-header-card__toggle,
:host([data-weather-variant='header']) .weather-location-selector__current,
:host([data-weather-variant='header']) .weather-location-selector__city {
  --weather-text-shadow-core: 0 1px 2px rgb(0 0 0 / calc(0.34 + var(--weather-readability-glow, 0) * 0.52));
  --weather-text-shadow-halo: 0 0 calc(6px + var(--weather-readability-glow, 0) * 16px)
    rgb(6 16 22 / calc(0.16 + var(--weather-readability-glow, 0) * 0.5));
  color: rgb(255 246 228 / var(--weather-text-alpha, 0.94)) !important;
  text-shadow: var(--weather-text-shadow-core), var(--weather-text-shadow-halo) !important;
  transition:
    color 360ms ease,
    text-shadow 360ms ease,
    opacity 360ms ease !important;
}

:host([data-weather-variant='header']) .weather-header-card__eyebrow {
  color: rgb(255 231 184 / var(--weather-eyebrow-alpha, 0.78)) !important;
}

:host([data-weather-text-readability='medium']) .weather-header-card__title-block,
:host([data-weather-text-readability='medium']) .weather-header-card__bottom,
:host([data-weather-text-readability='medium']) .weather-header-card__right-column,
:host([data-weather-text-readability='medium']) .weather-header-card__metrics-block,
:host([data-weather-text-readability='medium']) .weather-header-card__metrics-block > .weather-header-card__condition,
:host([data-weather-text-readability='medium']) .weather-header-card__metrics-block > .weather-header-card__chip,
:host([data-weather-text-readability='medium']) .weather-header-card__chip,
:host([data-weather-text-readability='medium']) .weather-header-card__temperature,
:host([data-weather-text-readability='medium']) .weather-header-card__location,
:host([data-weather-text-readability='medium']) .weather-header-card__meta,
:host([data-weather-text-readability='medium']) .weather-header-card__condition,
:host([data-weather-text-readability='medium']) .weather-header-card__toggle,
:host([data-weather-text-readability='high']) .weather-header-card__title-block,
:host([data-weather-text-readability='high']) .weather-header-card__bottom,
:host([data-weather-text-readability='high']) .weather-header-card__right-column,
:host([data-weather-text-readability='high']) .weather-header-card__metrics-block,
:host([data-weather-text-readability='high']) .weather-header-card__metrics-block > .weather-header-card__condition,
:host([data-weather-text-readability='high']) .weather-header-card__metrics-block > .weather-header-card__chip,
:host([data-weather-text-readability='high']) .weather-header-card__chip,
:host([data-weather-text-readability='high']) .weather-header-card__chip span,
:host([data-weather-text-readability='high']) .weather-header-card__chip strong,
:host([data-weather-text-readability='high']) .weather-header-card__temperature,
:host([data-weather-text-readability='high']) .weather-header-card__temperature-value,
:host([data-weather-text-readability='high']) .weather-header-card__temperature-unit,
:host([data-weather-text-readability='high']) .weather-header-card__location,
:host([data-weather-text-readability='high']) .weather-header-card__meta,
:host([data-weather-text-readability='high']) .weather-header-card__condition,
:host([data-weather-text-readability='high']) .weather-header-card__toggle,
:host([data-weather-text-readability='high']) .weather-header-dropdown__hero-bottom,
:host([data-weather-text-readability='high']) .weather-header-dropdown__hero-top,
:host([data-weather-text-readability='high']) .weather-header-dropdown__hero-temp,
:host([data-weather-text-readability='high']) .weather-header-dropdown__hero-temp span,
:host([data-weather-text-readability='high']) .weather-header-dropdown__hero-temp small,
:host([data-weather-text-readability='high']) .weather-header-dropdown__hero-copy strong,
:host([data-weather-text-readability='high']) .weather-header-dropdown__hero-copy > span,
:host([data-weather-text-readability='high']) .weather-header-dropdown__hero-title strong,
:host([data-weather-text-readability='high']) .weather-header-dropdown__hero-meta,
:host([data-weather-text-readability='high']) .weather-header-dropdown__eyebrow {
  text-shadow:
    0 1px 2px rgb(0 0 0 / calc(0.52 + var(--weather-readability-glow, 0) * 0.28)),
    0 0 calc(10px + var(--weather-readability-glow, 0) * 12px) rgb(6 16 22 / calc(0.28 + var(--weather-readability-glow, 0) * 0.42)) !important;
}

.weather-header-card__location,
.weather-header-card__location-row,
.weather-header-card__eyebrow,
.weather-header-card__meta,
.weather-header-card__side,
.weather-header-card__toggle {
  position: relative !important;
  z-index: 24 !important;
  pointer-events: auto !important;
}

.weather-header-card__toggle {
  pointer-events: auto !important;
  cursor: pointer !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  gap: 4px !important;
  min-height: auto !important;
  width: max-content !important;
  max-width: max-content !important;
  padding: 2px 3px !important;
  color: rgba(255, 238, 207, 0.96) !important;
  font-size: 7px !important;
  line-height: 1 !important;
  white-space: nowrap !important;
  letter-spacing: 0.14em !important;
  text-transform: uppercase !important;
  border-radius: 999px !important;
  border: 1px solid rgba(255, 232, 176, 0.22) !important;
  background: linear-gradient(180deg, rgba(255, 235, 193, 0.12), rgba(5, 12, 10, 0.58)) !important;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.08) !important;
  backdrop-filter: blur(10px) !important;
  -webkit-backdrop-filter: blur(10px) !important;
  overflow: visible !important;
}

.weather-header-card__toggle span {
  pointer-events: none !important;
}

.weather-header-card__toggle span:first-child {
  display: inline-block !important;
  line-height: 1 !important;
}

.weather-header-card__toggle-icon {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  width: 7.906px !important;
  height: 7.906px !important;
  flex: 0 0 7.906px !important;
  align-self: center !important;
  position: relative !important;
  left: auto !important;
  right: auto !important;
  top: auto !important;
  bottom: auto !important;
  margin: 0 !important;
  opacity: 0.9;
  visibility: visible !important;
  font-size: 0 !important;
  line-height: 0 !important;
  background: url('/assets/images/icons/chevron-down.png') center/contain no-repeat !important;
  --arrow-rotate: ${HEADER_WEATHER_TOGGLE_ARROW_CLOSED};
  --arrow-shift-x: 0px;
  transform: var(--arrow-rotate) translateX(var(--arrow-shift-x));
  will-change: transform !important;
  transition: transform 0.44s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s ease !important;
  transform-origin: 50% 50% !important;
  animation: siteArrowDirectionalBounce 2.35s ease-in-out infinite !important;
}

.weather-header-card__toggle-icon.is-open,
:host([data-weather-variant='header'][data-weather-expanded='true']) .weather-header-card__toggle-icon {
  --arrow-rotate: ${HEADER_WEATHER_TOGGLE_ARROW_OPEN};
  animation: siteArrowDirectionalBounce 2.35s ease-in-out infinite !important;
}

.weather-header-trigger:active .weather-header-card__toggle-icon.is-open,
.weather-header-trigger:focus-visible .weather-header-card__toggle-icon.is-open {
  --arrow-rotate: ${HEADER_WEATHER_TOGGLE_ARROW_OPEN};
}

@keyframes siteArrowDirectionalBounce {
  0%,
  100% {
    transform: var(--arrow-rotate, rotate(0deg)) translateY(0) scale(1);
    filter: drop-shadow(0 2px 4px rgb(0 0 0 / 28%)) drop-shadow(0 0 6px rgb(50 255 177 / 28%)) saturate(1.08);
    opacity: 0.92;
  }

  36% {
    transform: var(--arrow-rotate, rotate(0deg)) translateY(4px) scale(1.08);
    filter: drop-shadow(0 3px 5px rgb(0 0 0 / 30%)) drop-shadow(0 0 10px rgb(50 255 177 / 58%)) saturate(1.22);
    opacity: 1;
  }

  58% {
    transform: var(--arrow-rotate, rotate(0deg)) translateY(1px) scale(0.985);
    filter: drop-shadow(0 2px 4px rgb(0 0 0 / 28%)) drop-shadow(0 0 7px rgb(50 255 177 / 38%)) saturate(1.12);
    opacity: 0.96;
  }

  78% {
    transform: var(--arrow-rotate, rotate(0deg)) translateY(2.5px) scale(1.025);
    filter: drop-shadow(0 2px 5px rgb(0 0 0 / 28%)) drop-shadow(0 0 8px rgb(50 255 177 / 44%)) saturate(1.16);
    opacity: 0.98;
  }
}

.weather-header-card__top,
.weather-header-dropdown__hero-top,
.weather-header-dropdown__hero-bottom,
.weather-header-dropdown__hero-title,
.weather-header-dropdown__hero-temp,
.weather-header-dropdown__hero-copy,
.weather-header-dropdown__hero-chips {
  position: relative !important;
  z-index: 123 !important;
}

/* Top row must stay static so toggle/condition anchor to full content, not a 40px strip. */
.weather-header-card__top {
  display: block !important;
  position: static !important;
  width: 100% !important;
  padding-right: 114px !important;
  z-index: 123 !important;
}

.weather-header-card__side {
  position: static !important;
  width: auto !important;
  height: auto !important;
  display: block !important;
  pointer-events: auto !important;
}

.weather-header-card__side > .weather-header-card__condition {
  display: none !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

.weather-header-card__condition {
  display: none !important;
}

.weather-header-card__metrics-panel > .weather-header-card__condition,
.weather-header-card__right-column > .weather-header-card__condition {
  position: relative !important;
  top: auto !important;
  right: 0 !important;
  left: auto !important;
  bottom: auto !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-end !important;
  justify-content: flex-start !important;
  gap: 0 !important;
  visibility: visible !important;
  width: 100% !important;
  max-width: var(--header-weather-metrics-min-width, 9.5rem) !important;
  min-width: 0 !important;
  height: auto !important;
  min-height: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  text-align: right !important;
  white-space: normal !important;
  overflow: visible !important;
  font-size: var(--header-weather-condition-font-size, 6.5px) !important;
  line-height: var(--header-weather-condition-line-height, 8.32px) !important;
  font-weight: 600 !important;
  letter-spacing: 0 !important;
  text-transform: none !important;
  transform: none !important;
  flex: 0 0 auto !important;
  order: 1 !important;
}

.weather-header-card__condition-line {
  display: block !important;
  width: 100% !important;
  max-width: 100% !important;
  font-size: inherit !important;
  line-height: inherit !important;
  font-weight: inherit !important;
  letter-spacing: inherit !important;
  text-align: right !important;
  white-space: nowrap !important;
  margin: 0 !important;
  padding: 0 !important;
}

.weather-header-card__metrics-panel > .weather-header-card__chip,
.weather-header-card__right-column > .weather-header-card__chip {
  position: relative !important;
  top: auto !important;
  right: 0 !important;
  left: auto !important;
  bottom: auto !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-end !important;
  justify-content: flex-start !important;
  text-align: right !important;
  pointer-events: auto !important;
  transform: none !important;
  margin: 0 !important;
  padding: 0 !important;
  width: 100% !important;
  max-width: var(--header-weather-metrics-min-width, 9.5rem) !important;
  min-width: 0 !important;
  flex: 0 0 auto !important;
}

.weather-header-card__right-column > .weather-header-card__chip > span {
  display: block !important;
  width: 100% !important;
  text-align: right !important;
  margin: 0 !important;
  padding: 0 !important;
}

.weather-header-card__right-column > .weather-header-card__chip > span:first-child {
  margin-bottom: 0 !important;
}

.weather-header-card__right-column > .weather-header-card__chip[data-weather-metric='pressure'],
.weather-header-card__right-column > .weather-header-card__chip--pressure-fallback {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) auto !important;
  align-items: end !important;
  column-gap: 4px !important;
  order: 2 !important;
  margin-top: 0 !important;
}

.weather-header-card__right-column > .weather-header-card__chip[data-weather-metric='pressure'] > span,
.weather-header-card__right-column > .weather-header-card__chip--pressure-fallback > span {
  font-size: 5px !important;
  line-height: 5px !important;
  letter-spacing: 0.7px !important;
  font-weight: 400 !important;
  text-transform: uppercase !important;
}

.weather-header-card__right-column > .weather-header-card__chip[data-weather-metric='humidity'],
.weather-header-card__right-column > .weather-header-card__chip--humidity-fallback {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) auto !important;
  align-items: end !important;
  column-gap: 4px !important;
  order: 3 !important;
  margin-top: 0 !important;
}

.weather-header-card__right-column > .weather-header-card__chip[data-weather-metric='humidity'] > span,
.weather-header-card__right-column > .weather-header-card__chip--humidity-fallback > span {
  font-size: 5px !important;
  line-height: 5px !important;
  letter-spacing: 0.7px !important;
  font-weight: 400 !important;
  text-transform: uppercase !important;
}

.weather-header-card__right-column > .weather-header-card__chip[data-weather-metric='pressure'] > span:first-child,
.weather-header-card__right-column > .weather-header-card__chip--pressure-fallback > span:first-child,
.weather-header-card__right-column > .weather-header-card__chip[data-weather-metric='humidity'] > span:first-child,
.weather-header-card__right-column > .weather-header-card__chip--humidity-fallback > span:first-child {
  width: auto !important;
  text-align: left !important;
  justify-self: start !important;
  white-space: normal !important;
}

.weather-header-card__right-column > .weather-header-card__chip[data-weather-metric='pressure'] > span:last-child,
.weather-header-card__right-column > .weather-header-card__chip--pressure-fallback > span:last-child,
.weather-header-card__right-column > .weather-header-card__chip[data-weather-metric='humidity'] > span:last-child,
.weather-header-card__right-column > .weather-header-card__chip--humidity-fallback > span:last-child {
  width: auto !important;
  text-align: right !important;
  justify-self: end !important;
  margin-left: auto !important;
  white-space: nowrap !important;
}

/* City name must never be truncated in compact header preview. */
.weather-header-preview .weather-location-selector,
.weather-header-preview .weather-location-selector__current,
.weather-header-preview .weather-location-selector__current * {
  width: auto !important;
  min-width: max-content !important;
  max-width: none !important;
  overflow: visible !important;
  text-overflow: clip !important;
  white-space: nowrap !important;
  flex-shrink: 0 !important;
  line-height: 1.2 !important;
}

.weather-header-preview .weather-location-selector__current {
  padding-bottom: 1px !important;
}

/* New widget markup: city is rendered as .weather-header-card__location. */
.weather-header-card__location-row,
.weather-header-card__location {
  overflow: visible !important;
  text-overflow: clip !important;
  white-space: nowrap !important;
}

.weather-header-card__location {
  display: inline-block !important;
  line-height: 1.28 !important;
  padding-bottom: 2px !important;
}

.weather-header-card__title-block,
.weather-header-card__top,
.weather-header-card__location-row {
  overflow: visible !important;
  clip-path: none !important;
}

.weather-header-card__location-row {
  margin-bottom: 1px !important;
}

/* Keep top-left typography identical across locales (RU baseline). */
.weather-header-card__eyebrow {
  display: none !important;
}

.weather-header-card__location-row {
  display: flex !important;
  align-items: flex-start !important;
  min-height: 20px !important;
  margin-bottom: 3px !important;
}

.weather-header-card__location {
  font-size: 13px !important;
  line-height: 16.64px !important;
  font-weight: 500 !important;
  letter-spacing: 0 !important;
  margin: 0 !important;
}

.weather-header-card__meta {
  font-size: 10px !important;
  line-height: 12px !important;
  letter-spacing: 0.01em !important;
  opacity: 0.8 !important;
  margin: 0 !important;
  white-space: nowrap !important;
  overflow: visible !important;
  text-overflow: clip !important;
}

.weather-header-card__meta-time,
.weather-header-card__meta-weekday,
.weather-header-card__meta-region,
.weather-header-card__meta-separator {
  display: inline-block !important;
  max-width: none !important;
  white-space: pre !important;
  overflow: visible !important;
  text-overflow: clip !important;
  vertical-align: baseline !important;
}

.weather-header-card__bottom {
  display: none !important;
}

.weather-header-card__temp-row > .weather-header-card__temperature,
.weather-header-card__bottom > .weather-header-card__temperature {
  grid-column: 1 !important;
  grid-row: 1 !important;
  align-self: center !important;
  margin: 0 !important;
  padding: 0 !important;
}

.weather-header-card__temp-row > .weather-header-card__chips,
.weather-header-card__bottom > .weather-header-card__chips {
  grid-column: 2 !important;
  grid-row: 1 !important;
  align-self: center !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-start !important;
  justify-content: center !important;
  gap: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  width: max-content !important;
  min-width: 0 !important;
  max-width: none !important;
  line-height: 0 !important;
  font-size: 0 !important;
  text-align: left !important;
  pointer-events: auto !important;
  border: none !important;
  background: transparent !important;
}

.weather-header-card__chip--feels-like,
.weather-header-card__temp-row > .weather-header-card__chips > .weather-header-card__chip--feels-like,
.weather-header-card__temp-row > .weather-header-card__chips > .weather-header-card__chip[data-weather-metric='feels'],
.weather-header-card__bottom > .weather-header-card__chips > .weather-header-card__chip--feels-like,
.weather-header-card__bottom > .weather-header-card__chips > .weather-header-card__chip[data-weather-metric='feels'],
.weather-header-card__content > .weather-header-card__chip--feels-like {
   position: relative !important;
   display: flex !important;
   flex-direction: column !important;
   flex-wrap: nowrap !important;
   align-items: flex-end !important;
   justify-content: flex-end !important;
   width: max-content !important;
   min-width: max-content !important;
   max-width: none !important;
   margin: 0 !important;
   padding: 0 !important;
   text-align: right !important;
   flex-shrink: 0 !important;
   gap: var(--weather-info-feels-line-gap, 0px) !important;
   text-transform: none !important;
 }

.weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] {
   --weather-info-feels-line-gap: 2px;
   --weather-feels-stack-height: auto;
   height: auto !important;
   min-height: 0 !important;
   max-height: none !important;
   width: max-content !important;
   min-width: max-content !important;
   max-width: none !important;
   justify-content: flex-end !important;
   align-content: flex-end !important;
   align-items: flex-end !important;
   gap: var(--weather-info-feels-line-gap, 2px) !important;
   row-gap: var(--weather-info-feels-line-gap, 2px) !important;
  overflow: visible !important;
  box-sizing: border-box !important;
  border: none !important;
  background: transparent !important;
  transform: none !important;
  user-select: text !important;
  -webkit-user-select: text !important;
  pointer-events: auto !important;
}

.weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] > .weather-header-card__feels-label {
  display: block !important;
  width: max-content !important;
  flex: 0 0 auto !important;
  margin: 0 !important;
  padding: 0 !important;
  font-size: 4.5px !important;
  line-height: 5px !important;
  letter-spacing: 0.12em !important;
  font-weight: 400 !important;
  color: rgb(255 246 228 / 0.58) !important;
  text-transform: uppercase !important;
  user-select: text !important;
  -webkit-user-select: text !important;
  pointer-events: auto !important;
}

.weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] > .weather-header-card__feels-value,
.weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] > .weather-header-card__feels-row {
   display: flex !important;
   flex-direction: row !important;
   flex-wrap: nowrap !important;
   align-items: baseline !important;
   justify-content: flex-end !important;
   width: max-content !important;
   min-width: max-content !important;
   max-width: none !important;
   box-sizing: border-box !important;
   padding: 0 !important;
   margin: 0 !important;
   column-gap: 4px !important;
   align-self: flex-end !important;
   flex-shrink: 0 !important;
   font-size: inherit !important;
   line-height: inherit !important;
   font-weight: 400 !important;
   user-select: text !important;
   -webkit-user-select: text !important;
   pointer-events: auto !important;
}

.weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-prefix {
  font-size: 4.5px !important;
  line-height: 5px !important;
  letter-spacing: 0.12em !important;
  font-weight: 400 !important;
  text-transform: uppercase !important;
  opacity: 0.92 !important;
  user-select: text !important;
  -webkit-user-select: text !important;
  pointer-events: auto !important;
}

.weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-temp,
.weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-temp-number,
.weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-temp-unit {
  display: inline-block !important;
  flex: 0 0 auto !important;
  width: auto !important;
  max-width: none !important;
  white-space: nowrap !important;
}

.weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-temp {
  display: inline-flex !important;
  flex-direction: row !important;
  flex-wrap: nowrap !important;
  align-items: baseline !important;
  gap: 0 !important;
  margin-left: 0 !important;
  text-align: left !important;
  user-select: text !important;
  -webkit-user-select: text !important;
  pointer-events: auto !important;
}

.weather-header-card__feels-label {
   display: block !important;
   font-size: 4px !important;
   line-height: 4px !important;
   letter-spacing: 0.7px !important;
   font-weight: 400 !important;
   margin: 0 !important;
   opacity: 1 !important;
   white-space: nowrap !important;
   text-align: right !important;
   text-transform: none !important;
 }

:host([data-weather-variant='header']) .weather-header-card__feels-label {
  display: inline-block !important;
  transform: none !important;
  transform-origin: left center !important;
}

.weather-header-card__feels-row,
.weather-header-card__feels-value {
   display: inline-flex !important;
   flex-direction: row !important;
   flex-wrap: nowrap !important;
   align-items: baseline !important;
   justify-content: flex-end !important;
   column-gap: 3px !important;
   margin: 0 !important;
   padding: 0 !important;
   width: max-content !important;
   min-width: max-content !important;
   max-width: max-content !important;
   font-size: 9px !important;
   line-height: 9px !important;
   font-weight: 500 !important;
   white-space: nowrap !important;
   text-align: right !important;
   box-sizing: border-box !important;
   word-break: keep-all !important;
   overflow-wrap: normal !important;
 }

.weather-header-card__feels-fallback {
   display: flex !important;
   flex-direction: column !important;
   align-items: flex-end !important;
   justify-content: center !important;
  gap: 2px !important;
  margin: 0 !important;
  padding: 0 !important;
  width: max-content !important;
  min-width: max-content !important;
  max-width: none !important;
}

.weather-header-card__feels-fallback-label,
.weather-header-card__feels-fallback-prefix {
  display: block !important;
  margin: 0 !important;
  padding: 0 !important;
  font-size: 5.5px !important;
  line-height: 6px !important;
  letter-spacing: 0.12em !important;
  font-weight: 400 !important;
  text-transform: uppercase !important;
  color: rgb(255 246 228 / 0.58) !important;
}

.weather-header-card__feels-fallback-row {
  display: inline-flex !important;
  align-items: baseline !important;
  gap: 3px !important;
  margin: 0 !important;
  padding: 0 !important;
  width: max-content !important;
  white-space: nowrap !important;
}

.weather-header-card__feels-fallback-temp {
  display: inline-flex !important;
  align-items: baseline !important;
  gap: 0 !important;
  font-size: 9px !important;
  line-height: 9px !important;
  font-weight: 500 !important;
  color: rgb(255 246 228 / var(--weather-text-alpha, 0.94)) !important;
}

.weather-header-card__feels-fallback-temp-unit {
  font-size: 0.58em !important;
  line-height: 1 !important;
  opacity: 0.9 !important;
}

.weather-header-card__feels-prefix {
  display: inline-block !important;
  font-size: 7px !important;
  line-height: 7px !important;
  letter-spacing: 0.4px !important;
  font-weight: 500 !important;
  text-transform: none !important;
  opacity: 0.96 !important;
  white-space: nowrap !important;
  flex-shrink: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
}

.weather-header-card__feels-temp {
  display: inline-flex !important;
  flex-direction: row !important;
  align-items: baseline !important;
  flex-wrap: nowrap !important;
  gap: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  white-space: nowrap !important;
  flex-shrink: 0 !important;
}

.weather-header-card__temperature-value {
  display: inline-block !important;
  font-size: 1em !important;
  line-height: 1 !important;
  font-weight: 200 !important;
  letter-spacing: 0 !important;
  font-variant-numeric: tabular-nums !important;
  vertical-align: baseline !important;
  margin: 0 !important;
  padding: 0 !important;
}

.weather-header-card__feels-temp-number {
  display: inline-block !important;
  font-size: 1em !important;
  line-height: 1 !important;
  font-weight: 200 !important;
  letter-spacing: 0.04em !important;
  font-variant-numeric: tabular-nums !important;
  vertical-align: baseline !important;
  margin: 0 !important;
  padding: 0 !important;
}

:host([data-weather-variant='header']) .weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-label,
:host([data-weather-variant='header']) .weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-prefix {
  color: rgb(255 246 228 / 0.55) !important;
}

:host([data-weather-variant='header']) .weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-temp,
:host([data-weather-variant='header']) .weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-temp-number,
:host([data-weather-variant='header']) .weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-temp-unit {
  color: rgb(255 246 228 / var(--weather-text-alpha, 0.94)) !important;
}

.weather-header-card__temperature-unit,
.weather-header-card__feels-temp-unit,
.weather-header-dropdown__hero-temp small {
  display: inline-block !important;
  margin: 0 !important;
  padding: 0 !important;
  font-size: 0.46em !important;
  line-height: 1 !important;
  letter-spacing: 0 !important;
  transform: translate(0.03em, -0.92em) !important;
  opacity: 0.9 !important;
  white-space: nowrap !important;
  vertical-align: baseline !important;
}

.weather-header-card__feels-temp-unit {
  font-size: max(0.46em, 4.8px) !important;
}

.weather-header-card__bottom > .weather-header-card__chips > .weather-header-card__chip[data-weather-metric='wind'] {
  display: none !important;
}

.weather-header-card__temperature {
  display: inline-flex !important;
  flex-direction: row !important;
  align-items: baseline !important;
  gap: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  text-align: left !important;
  transform: none !important;
}

.weather-header-card__location-row,
.weather-header-card__meta,
.weather-header-card__title-block,
.weather-header-card__eyebrow {
  transform: none !important;
}

.weather-header-card__temperature,
.weather-header-card__temp-row > .weather-header-card__temperature,
.weather-header-card__bottom > .weather-header-card__temperature {
  --header-weather-temp-value-size: 34px;
  font-size: var(--header-weather-temp-value-size, 22px) !important;
}

.weather-header-card__bottom {
  display: grid !important;
  grid-template-columns: max-content max-content !important;
  align-items: center !important;
  justify-content: start !important;
  column-gap: 10px !important;
  margin: 0 !important;
  padding: 0 !important;
  width: max-content !important;
  max-width: none !important;
}

.weather-header-card__temperature-value {
  font-size: 1em !important;
  font-weight: 300 !important;
  letter-spacing: 0 !important;
  font-variant-numeric: tabular-nums !important;
  line-height: 1 !important;
}

.weather-header-card__temp-row {
  grid-template-columns: max-content max-content !important;
  column-gap: 10px !important;
  align-items: center !important;
}

:host([data-weather-variant='header']) .weather-header-card__right-column,
:host([data-weather-variant='header']) .weather-header-card__metrics-panel,
:host([data-weather-variant='header']) .weather-header-card__condition,
:host([data-weather-variant='header']) .weather-header-card__chip[data-weather-metric='pressure'],
:host([data-weather-variant='header']) .weather-header-card__chip[data-weather-metric='humidity'],
:host([data-weather-variant='header']) .weather-header-card__chip[data-weather-metric='wind']:not(.weather-header-card__chip--feels-like) {
  display: none !important;
}

.weather-header-card__temp-row > .weather-header-card__chips > .weather-header-card__chip:not(.weather-header-card__chip--feels-like) {
  display: none !important;
}

.weather-header-card__bottom > .weather-header-card__chips > .weather-header-card__chip:not(.weather-header-card__chip--feels-like) {
  display: none !important;
}

.weather-header-card__temp-row > .weather-header-card__chips {
  align-self: center !important;
  justify-content: center !important;
}

.weather-header-card__toggle {
  position: absolute !important;
  left: 50% !important;
  right: auto !important;
  top: auto !important;
  bottom: var(--header-weather-menu-toggle-bottom, 4px) !important;
  transform: translateX(-50%) !important;
  z-index: 130 !important;
  pointer-events: auto !important;
}

.weather-header-dropdown__hero-top {
  position: relative !important;
  z-index: 20 !important;
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) !important;
  align-items: start !important;
  gap: 10px 12px !important;
  padding: 16px 18px 8px !important;
  width: 100% !important;
}

.weather-header-dropdown__hero-title {
  display: flex !important;
  flex-direction: column !important;
  gap: 6px !important;
  min-width: 0 !important;
  max-width: 100% !important;
}

.weather-header-dropdown__eyebrow {
  font-size: 9px !important;
  letter-spacing: 0.16em !important;
  margin: 0 !important;
  color: rgb(255 231 184 / 70%) !important;
}

.weather-header-dropdown__hero-title strong {
  display: block !important;
  font-size: clamp(12px, 3.6vw, 15px) !important;
  line-height: 1.18 !important;
  font-weight: 600 !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
}

.weather-header-dropdown__hero-meta {
  white-space: normal !important;
  overflow-wrap: anywhere;
  font-size: 10px !important;
  line-height: 1.25 !important;
  margin: 0 !important;
  color: rgb(255 239 209 / calc(0.72 + 0.28 * var(--weather-sky-daylight, 0))) !important;
}

.weather-header-dropdown__close {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  isolation: isolate;
  width: var(--close-hit-size, 44px) !important;
  height: var(--close-hit-size, 44px) !important;
  min-width: var(--close-hit-size, 44px) !important;
  min-height: var(--close-hit-size, 44px) !important;
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  outline: none !important;
  border-radius: var(--close-glass-radius, 10px) !important;
  cursor: pointer !important;
  color: var(--close-glyph, #f5d992) !important;
  font: 400 23px/1 Arial, sans-serif !important;
  letter-spacing: 0 !important;
  text-shadow: 0 1px 2px rgb(23 16 6 / 55%) !important;
  -webkit-tap-highlight-color: transparent !important;
  background: transparent !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  box-shadow: none !important;
}

.weather-header-dropdown__close::before {
  content: '' !important;
  position: absolute !important;
  z-index: -1;
  inset: 0;
  width: var(--close-glass-size, 30px);
  height: var(--close-glass-size, 30px);
  margin: auto;
  border: 0;
  border-radius: var(--close-glass-radius, 10px);
  background: var(--close-glass-fill, rgb(255 246 220 / 5%));
  -webkit-backdrop-filter: var(--close-glass-blur, blur(2.4px) saturate(1.08));
  backdrop-filter: var(--close-glass-blur, blur(2.4px) saturate(1.08));
  pointer-events: none !important;
}

.weather-header-dropdown__close::after {
  content: none !important;
}

.weather-header-dropdown__hero-bottom {
  --hero-dropdown-condition-size: 12px;
  --hero-dropdown-condition-lh: 1.12;
  --hero-dropdown-condition-lines: 2;
  --hero-dropdown-condition-pad: 0px;
  --hero-dropdown-updated-size: 10px;
  --hero-dropdown-updated-lh: 1.2;
  --hero-dropdown-copy-gap: 4px;
  --hero-dropdown-copy-height: calc(
    var(--hero-dropdown-condition-size) * var(--hero-dropdown-condition-lh) *
      var(--hero-dropdown-condition-lines) + var(--hero-dropdown-condition-pad) +
      var(--hero-dropdown-copy-gap) + var(--hero-dropdown-updated-size) * var(--hero-dropdown-updated-lh)
  );
  position: relative !important;
  inset: auto !important;
  bottom: auto !important;
  left: auto !important;
  right: auto !important;
  z-index: 20 !important;
  display: grid !important;
  grid-template-columns: max-content minmax(0, 1fr) !important;
  grid-template-rows: auto auto auto !important;
  grid-template-areas:
    'temp condition'
    'temp updated'
    'chips chips' !important;
  align-items: start !important;
  justify-content: stretch !important;
  column-gap: 16px !important;
  row-gap: 1px !important;
  padding: 0 18px !important;
  width: 100% !important;
  flex-wrap: nowrap !important;
  margin-top: 0 !important;
}

.weather-header-dropdown__hero-temp {
  grid-area: temp !important;
  grid-row: 1 / 3 !important;
  display: inline-flex !important;
  flex-direction: row !important;
  align-items: baseline !important;
  justify-content: flex-start !important;
  gap: 0 !important;
  box-sizing: border-box !important;
  font-size: var(--hero-dropdown-copy-height) !important;
  height: auto !important;
  max-height: none !important;
  min-height: 0 !important;
  overflow: visible !important;
  line-height: 1 !important;
  flex: 0 0 auto !important;
  align-self: start !important;
  justify-self: start !important;
  margin: 0 !important;
  padding: 0 !important;
}

.weather-header-dropdown__hero-temp span {
  font-size: 1em !important;
  font-weight: 200 !important;
  letter-spacing: 0 !important;
  line-height: 1 !important;
  height: auto !important;
  max-height: none !important;
  font-variant-numeric: tabular-nums !important;
  display: inline-block !important;
  vertical-align: baseline !important;
}

.weather-header-dropdown__hero-temp small {
  font-weight: 500 !important;
  align-self: auto !important;
  vertical-align: baseline !important;
}

/* Children participate in hero-bottom grid via display:contents. */
.weather-header-dropdown__hero-copy {
  display: contents !important;
}

.weather-header-dropdown__hero-copy strong {
  grid-area: condition !important;
  align-self: start !important;
  justify-self: start !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-start !important;
  justify-content: flex-start !important;
  gap: 1px !important;
  margin: 0 !important;
  padding: calc(var(--hero-dropdown-copy-height) * 0.12) 0 var(--hero-dropdown-condition-pad) !important;
  font-size: var(--hero-dropdown-condition-size) !important;
  line-height: var(--hero-dropdown-condition-lh) !important;
  font-weight: 600 !important;
  letter-spacing: 0.02em !important;
  text-align: left !important;
  max-width: 100% !important;
}

.weather-header-dropdown__condition-line {
  display: block !important;
  margin: 0 !important;
  padding: 0 !important;
  font-size: inherit !important;
  line-height: inherit !important;
  font-weight: inherit !important;
  letter-spacing: inherit !important;
  white-space: nowrap !important;
}

.weather-header-dropdown__hero-copy > span {
  grid-area: updated !important;
  align-self: end !important;
  justify-self: start !important;
  margin: 0 0 calc(var(--hero-dropdown-copy-height) * 0.1) !important;
  padding: 0 !important;
  font-size: var(--hero-dropdown-updated-size) !important;
  line-height: var(--hero-dropdown-updated-lh) !important;
  letter-spacing: 0.01em !important;
  color: rgb(255 242 214 / 76%) !important;
  white-space: nowrap !important;
}

/* Align the visible capitals with the numeric glyph rather than font leading. */
@supports (text-box-trim: trim-both) {
  .weather-header-dropdown__hero-temp > small {
    align-self: flex-start !important;
    transform: translateX(0.03em) !important;
  }

  .weather-header-dropdown__hero-temp > span,
  .weather-header-dropdown__hero-temp > small,
  .weather-header-dropdown__condition-line,
  .weather-header-dropdown__hero-copy > span {
    text-box-trim: trim-both;
    text-box-edge: cap alphabetic;
  }

  .weather-header-dropdown__hero-copy strong {
    padding-top: 0 !important;
  }

  .weather-header-dropdown__hero-copy > span {
    margin-bottom: 0 !important;
  }
}

.weather-header-dropdown__hero-chips {
  grid-column: 1 / -1 !important;
  grid-row: 3 !important;
  display: grid !important;
  grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
  align-self: start !important;
  align-items: stretch !important;
  justify-content: stretch !important;
  gap: 6px !important;
  width: 100% !important;
  max-width: 100% !important;
  margin-top: 8px !important;
  padding: 0 !important;
  overflow: visible !important;
}

.weather-header-dropdown__hero-chips::-webkit-scrollbar {
  display: none !important;
}

.weather-header-dropdown__hero-chips > span {
  width: 100% !important;
  box-sizing: border-box !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  min-height: 22px !important;
  height: auto !important;
  font-size: 9px !important;
  line-height: 1.15 !important;
  letter-spacing: 0.04em !important;
  padding: 4px 5px !important;
  border-radius: 999px !important;
  border: 1px solid rgb(255 232 176 / 18%) !important;
  background: rgb(5 12 10 / 48%) !important;
  color: rgb(255 246 228 / 92%) !important;
  white-space: nowrap !important;
  -webkit-backdrop-filter: blur(10px) !important;
  backdrop-filter: blur(10px) !important;
}

@media (max-width: 560px) {
  .weather-header-dropdown__hero-bottom {
    grid-template-columns: max-content minmax(0, 1fr) !important;
    grid-template-rows: auto auto auto !important;
    grid-template-areas:
      'temp condition'
      'temp updated'
      'chips chips' !important;
    row-gap: var(--hero-dropdown-copy-gap, 4px) !important;
  }
}

.weather-header-dropdown__forecast-list > .weather-header-dropdown__forecast-pill:first-child {
  display: none !important;
}

.weather-header-dropdown__forecast-list,
.weather-header-dropdown__details-grid {
  display: grid !important;
}

:host([data-weather-variant='header']) .weather-header-dropdown__forecast-pill,
:host([data-weather-variant='header']) .weather-header-dropdown__detail-card,
:host([data-weather-variant='header']) .weather-location-selector__suggestion {
  transition:
    transform 0.24s ease,
    border-color 0.24s ease,
    background 0.24s ease,
    opacity 0.24s ease !important;
}

:host([data-weather-variant='header']) .weather-forecast-card:has(> .weather-header-dropdown__forecast-pill:hover),
:host([data-weather-variant='header']) .weather-header-dropdown__detail-card:hover,
:host([data-weather-variant='header']) .weather-location-selector__suggestion:hover {
  transform: translateY(-1px) !important;
}

:host([data-weather-variant='header']) .weather-header-dropdown__close:hover {
  transform: none !important;
}

.weather-header-dropdown__close:focus-visible::before {
  background-color: var(--close-glass-focus, rgb(255 239 196 / 22%));
}

.weather-header-dropdown-frame {
  --weather-dropdown-gutter: max(16px, var(--site-side-padding, 14px));
  z-index: 10000 !important;
  position: absolute !important;
  left: 50% !important;
  right: auto !important;
  top: calc(100% + 38px) !important;
  transform: translateX(-50%) !important;
  width: min(
    calc(100vw - var(--weather-dropdown-gutter) * 2),
    clamp(500px, 36vw, 620px)
  ) !important;
}

/* Keep the small amount of diffusion local to the panel. In particular,
   never filter the entire page or the protruding close control. */
.weather-header-dropdown-frame::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: var(--weather-dropdown-radius);
  -webkit-backdrop-filter: blur(.65px);
  backdrop-filter: blur(.65px);
}

.weather-header-dropdown {
  --weather-location-gap: 12px;
  /* Padding keeps the content inset while the absolute sky reaches the edge. */
  border: 0 !important;
  padding: 1px !important;
  box-shadow: none !important;
  isolation: isolate !important;
  background-color: #091310 !important;
  background-image: linear-gradient(160deg, #121b1d, #091310 76%) !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  box-sizing: border-box !important;
  margin: 0 !important;
  max-height: min(78dvh, calc(100dvh - 112px)) !important;
  overflow-x: hidden !important;
  overflow-y: auto !important;
  overscroll-behavior: contain !important;
  touch-action: pan-x pan-y !important;
  -webkit-overflow-scrolling: touch !important;
  scrollbar-width: none !important;
  -ms-overflow-style: none !important;
}

@media (width <= 900px) {
  :host([data-weather-variant='header']) .weather-header-preview {
    translate: 0 var(--weather-curtain-rise, 0px) !important;
    transition:
      translate var(--weather-curtain-duration, 0ms) var(--weather-curtain-easing, ease),
      opacity var(--weather-curtain-duration, 0ms) var(--weather-curtain-easing, ease),
      visibility 0s var(--weather-curtain-hide-delay, 0ms) !important;
  }

  :host([data-weather-curtain-open]) .weather-header-preview {
    opacity: 0 !important;
    visibility: hidden !important;
    pointer-events: none !important;
  }

  /* Document-level pause rules do not reach the hidden shadow tree.
     Keep curtain transitions free to finish in both directions. */
  :host([data-weather-variant='header'][data-weather-curtain-open]) .weather-header-preview .weather-header-card__toggle-icon,
  :host([data-weather-curtain-open]) :is(.weather-header-preview, .weather-header-preview *),
  :host([data-weather-curtain-open]) :is(.weather-header-preview, .weather-header-preview *)::before,
  :host([data-weather-curtain-open]) :is(.weather-header-preview, .weather-header-preview *)::after {
    animation-play-state: paused !important;
  }

  .weather-header-dropdown-frame {
    visibility: visible !important;
    transform: translate3d(-50%, var(--weather-curtain-travel, 0px), 0) !important;
    opacity: 0 !important;
    pointer-events: none !important;
    will-change: transform;
    transition: none !important;
  }

  :host([data-weather-curtain-armed]) .weather-header-dropdown-frame {
    transition:
      transform var(--weather-curtain-duration, 0ms) var(--weather-curtain-easing, ease),
      opacity var(--weather-curtain-duration, 0ms) var(--weather-curtain-easing, ease) !important;
  }

  :host([data-weather-curtain-open]) .weather-header-dropdown-frame {
    transform: translate3d(-50%, 0, 0) !important;
    opacity: 1 !important;
    pointer-events: auto !important;
  }

  .weather-header-dropdown::before {
    content: '';
    display: block;
    position: sticky;
    top: 0;
    height: 188px;
    flex: none;
    margin-bottom: -188px;
    z-index: 150;
    pointer-events: none;
    background:
      radial-gradient(ellipse at 50% 0%, rgb(255 237 187 / 98%), rgb(243 188 101 / 69%) 30%, transparent 72%) top / 100% 3px no-repeat,
      radial-gradient(ellipse at 50% 0%, rgb(255 220 145 / 48%), rgb(225 167 72 / 18%) 41%, transparent 72%),
      linear-gradient(112deg, transparent 24%, rgb(210 167 92 / 8%) 37%, rgb(255 221 159 / 29%) 49%, rgb(224 179 103 / 10%) 56%, transparent 70%);
    mask-image: linear-gradient(#000 14%, transparent 98%);
    transform: translateX(-101%);
  }

  :host([data-weather-curtain-armed]) .weather-header-dropdown::before {
    transition: transform var(--weather-curtain-duration, 0ms) var(--weather-curtain-easing, ease);
  }

  :host([data-weather-curtain-open]) .weather-header-dropdown::before {
    transform: translateX(101%);
  }
}

.weather-header-dropdown::-webkit-scrollbar {
  width: 0 !important;
  height: 0 !important;
}

.weather-header-dropdown.is-scrolling {
  scrollbar-width: thin !important;
}

.weather-header-dropdown.is-scrolling::-webkit-scrollbar {
  width: 6px !important;
  height: 6px !important;
}

.weather-header-dropdown.is-scrolling::-webkit-scrollbar-track {
  background: rgb(255 255 255 / 12%) !important;
  border-radius: 999px !important;
}

.weather-header-dropdown.is-scrolling::-webkit-scrollbar-thumb {
  background: rgb(255 232 176 / 44%) !important;
  border-radius: 999px !important;
}

.weather-header-dropdown__toolbar {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) !important;
  justify-items: stretch !important;
  align-items: stretch !important;
  row-gap: 12px !important;
  padding-inline: 16px !important;
}

.weather-header-dropdown__toolbar:has(.weather-location-selector__suggestions) {
  position: relative;
  z-index: 20;
}

.weather-header-dropdown .weather-location-selector__suggestions {
  background: #0b1513 !important;
  overscroll-behavior: contain;
}

.weather-location-selector--compact {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) !important;
  min-width: 0;
  width: 100% !important;
  justify-content: stretch !important;
  align-items: stretch !important;
  gap: var(--weather-location-gap, 12px) !important;
}

.weather-location-selector__form--compact {
  flex: 0 0 auto !important;
  width: 100% !important;
  max-width: 100% !important;
  justify-self: center !important;
}

.weather-location-selector__search-wrap,
.weather-location-selector__search {
  width: 100% !important;
  max-width: 100% !important;
}

.weather-location-selector__input {
  width: 100% !important;
  letter-spacing: 0 !important;
  font-size: clamp(11px, 1.65vw, 15px) !important;
  line-height: 1.25 !important;
}

@media (any-pointer: coarse), (max-width: 1000px) {
  .weather-location-selector__input {
    font-size: max(16px, 1rem) !important;
  }
}

.weather-location-selector__input::placeholder {
  font-size: clamp(11px, 1.65vw, 15px) !important;
  letter-spacing: 0 !important;
}

.weather-header-dropdown .weather-location-selector__current--compact {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  align-self: center !important;
  justify-self: center !important;
  width: fit-content !important;
  min-width: 44px !important;
  max-width: 100% !important;
  min-height: 44px !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 999px !important;
  background: transparent !important;
  color: rgba(255, 244, 220, 0.96) !important;
  line-height: 1.2 !important;
  transform: none !important;
}

/* The inner pill is shorter than its 44px touch target. */
.weather-header-dropdown .weather-location-selector__pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 34px;
  max-width: 100%;
  padding: 0 8px 0 3px;
  border: 1px solid rgba(255, 224, 165, 0.32) !important;
  border-radius: inherit;
  background: linear-gradient(180deg, rgba(11, 18, 16, 0.94), rgba(8, 14, 12, 0.92)) !important;
  transition: border-color 0.24s ease, box-shadow 0.24s ease;
}

.weather-header-dropdown .weather-location-selector__pill > span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.weather-header-dropdown .weather-location-selector__current--compact:is(:hover, :focus-visible):not(:disabled) .weather-location-selector__pill {
  border-color: rgba(245, 230, 178, 0.52) !important;
  background: linear-gradient(180deg, rgba(14, 23, 20, 0.96) 0%, rgba(10, 17, 14, 0.94) 100%) !important;
  box-shadow: 0 0 0 1px rgba(245, 230, 178, 0.28), inset 0 0 20px rgba(201, 168, 76, 0.1);
}

.weather-header-dropdown .weather-location-selector__current--compact:focus-visible {
  outline: 2px solid rgb(245 230 178 / 75%);
  outline-offset: 1px;
}

.weather-header-dropdown .weather-location-selector__pin {
  width: 26px !important;
  min-width: 26px !important;
  height: 26px !important;
  object-fit: contain;
}

.weather-header-trigger,
.weather-header-trigger:hover,
.weather-header-trigger:focus,
.weather-header-trigger:focus-visible,
.weather-header-trigger:active {
  background: transparent !important;
  outline: none !important;
  box-shadow: none !important;
  border: none !important;
  -webkit-tap-highlight-color: transparent !important;
}

@media (max-width: 899px) {
  :host([data-weather-variant='header']),
  :host([data-weather-variant='header']) [data-weather-widget-root] {
    border-radius: 0 !important;
    clip-path: none !important;
    overflow: visible !important;
  }

  .weather-orb-overlay--preview {
    width: 102px !important;
    height: 102px !important;
  }

  .weather-orb-overlay--dropdown {
    width: clamp(68px, 18vw, 88px) !important;
    height: clamp(68px, 18vw, 88px) !important;
  }

  .weather-header-card__toggle span:first-child {
    display: inline !important;
  }

  .weather-header-dropdown__forecast-list,
  .weather-header-dropdown__details-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
    gap: 7px !important;
  }

  .weather-header-dropdown__forecast-pill {
    min-width: 0 !important;
    padding: 8px 7px !important;
  }

  .weather-header-dropdown__forecast-pill strong {
    font-size: 12px !important;
  }

  /* Mobile stretch lock: keep temp + feels row readable and prevent overlap in all locales. */
  .weather-header-card__content {
    padding: 2px 14px 0 var(--header-weather-text-inset, 0px) !important;
  }

  .weather-header-card__info-panel,
  .weather-header-card__left-stack {
    max-width: calc(100% - 96px) !important;
    width: calc(100% - 96px) !important;
    min-width: 0 !important;
  }

  .weather-header-card__temp-row,
  .weather-header-card__bottom {
    grid-template-columns: max-content max-content !important;
    column-gap: 12px !important;
    width: max-content !important;
    max-width: none !important;
  }

  .weather-header-card__temp-row > .weather-header-card__temperature,
  .weather-header-card__bottom > .weather-header-card__temperature {
    margin-right: 2px !important;
  }

  .weather-header-card__temp-row > .weather-header-card__chips,
  .weather-header-card__bottom > .weather-header-card__chips {
    width: max-content !important;
    min-width: max-content !important;
    max-width: none !important;
    overflow: visible !important;
  }

  .weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] > .weather-header-card__feels-label,
  .weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] .weather-header-card__feels-prefix {
    font-size: 6.5px !important;
    line-height: 7.5px !important;
  }

  .weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] > .weather-header-card__feels-value,
  .weather-header-card__chip--feels-like[data-weather-feels-layout='custom'] > .weather-header-card__feels-row {
    column-gap: 3px !important;
    font-size: 10px !important;
    line-height: 10px !important;
  }

  .weather-header-card__temperature-unit,
  .weather-header-card__feels-temp-unit {
    transform: translate(0.02em, -0.62em) !important;
  }

}

/* Final hard lock (desktop/tablet): menu button at center cross zone. */
:host([data-weather-variant='header']) .weather-header-card__top {
  position: relative !important;
  width: 100% !important;
}

:host([data-weather-variant='header']) .weather-header-card__side {
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  pointer-events: none !important;
}

:host([data-weather-variant='header']) .weather-header-card,
:host([data-weather-variant='header']) .weather-header-card__content {
  overflow: hidden !important;
  contain: paint !important;
}

:host([data-weather-variant='header']) .weather-header-card__toggle {
  position: absolute !important;
  left: 50% !important;
  right: auto !important;
  top: auto !important;
  bottom: var(--header-weather-menu-toggle-bottom, 4px) !important;
  transform: translateX(-50%) !important;
  z-index: 130 !important;
  pointer-events: auto !important;
}

@media (max-width: 420px) {
  .weather-orb-overlay--dropdown.is-moon,
  .weather-orb-overlay--dropdown.is-sun {
    top: 26% !important;
  }
}


.weather-header-card__toggle {
  --weather-menu-matte: 0.5;
  --weather-menu-surface-opacity: 0.25;

  align-items: center !important;
  min-height: 18px !important;
  padding: 3px 8px !important;
  border: 0 !important;
  outline: none !important;
  background: rgb(8 20 15 / var(--weather-menu-surface-opacity)) !important;
  backdrop-filter: blur(calc(16px * var(--weather-menu-matte))) saturate(0.5) !important;
  -webkit-backdrop-filter: blur(calc(16px * var(--weather-menu-matte))) saturate(0.5) !important;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.08) !important;
  isolation: isolate;
}

/* Only a fine stellar glint traces the button edge on every screen. */
:host([data-weather-variant='header']) .weather-header-preview .weather-header-card__toggle::before {
  content: '';
  position: absolute;
  inset: 0;
  padding: 0.175px;
  border-radius: inherit;
  background: linear-gradient(
    110deg,
    transparent 28%,
    rgba(31, 178, 126, 0.08) 38%,
    rgba(74, 201, 153, 0.24) 46%,
    rgba(173, 231, 200, 0.48) 49%,
    rgba(255, 237, 192, 0.82) 50%,
    rgba(173, 231, 200, 0.24) 51%,
    transparent 53%
  );
  background-size: 250% 100%;
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0) !important;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0) !important;
  -webkit-mask-composite: xor !important;
  mask-composite: exclude !important;
  pointer-events: none;
  animation: weatherHeaderMenuRimFlow 12.8s ease-in-out infinite;
}

@media (max-width: 900px) {
  :host([data-weather-variant='header']) .weather-header-card__toggle {
    touch-action: manipulation;
  }

  :host([data-weather-variant='header']) .weather-header-card__toggle::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: 0;
    width: calc(100% + 24px);
    min-width: 44px;
    height: 44px;
    transform: translateX(-50%);
    background: transparent;
    pointer-events: auto;
  }
}

.weather-header-dropdown__body {
  z-index: 20 !important;
  padding: 14px !important;
  gap: 12px !important;
}

.weather-header-dropdown__hero ~ .weather-header-dropdown__body {
  padding-block-start: max(16px, var(--weather-location-gap)) !important;
}

.weather-header-dropdown__hero ~ .weather-header-dropdown__body .weather-header-dropdown__section-title {
  display: none !important;
}

.weather-header-dropdown__forecast-list,
.weather-header-dropdown__details-grid {
  gap: 9px !important;
}

.weather-header-dropdown__forecast-list {
  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
}

@media (max-width: 640px) {
  .weather-header-dropdown__forecast-list {
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  }
}

@media (max-width: 359px) {
  .weather-header-dropdown__hero-chips > span {
    padding-inline: 3px !important;
    font-size: 8px !important;
    letter-spacing: 0 !important;
    white-space: normal !important;
    text-align: center;
  }
}

@media (max-width: 520px) {
  .weather-header-dropdown__details-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  }
}

/* Keep the day card as tall as its content, including translated conditions.
   The two period controls reserve the full hit area even when their glass is inset. */
.weather-header-dropdown__forecast-list .weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date] {
  min-block-size: 0;
  border: 0 !important;
  border-radius: inherit;
  padding: 6px 7px calc(var(--forecast-controls-height) + 2px) !important;
  gap: 2px !important;
  overflow-wrap: anywhere;
}

.weather-forecast-card > .weather-forecast-card__periods {
  margin-inline: 5px;
  inset-block-end: 0;
  gap: 4px;
}

/* Keep the 44px touch row independent of the visible glass. */
.weather-forecast-card__periods > .weather-forecast-card__period {
  flex: 0 1 clamp(48px, 35%, 56px);
  padding: 0;
  gap: .7px;
  grid-template-columns: max-content;
  justify-items: center;
  text-shadow: none;
  border: 0;
  box-shadow: none;
  background: transparent;
}

/* Both glass grids share the same type weight, palette and relief. */
.weather-header-dropdown__details-grid .weather-header-dropdown__detail-card > :is(span, strong),
.weather-forecast-card__periods .weather-forecast-card__period[data-forecast-period-choice] > .weather-forecast-card__period-label,
.weather-forecast-card .weather-forecast-card__period > strong {
  font-weight: 400;
}

.weather-header-dropdown__details-grid .weather-header-dropdown__detail-card > span,
.weather-forecast-card__periods .weather-forecast-card__period[data-forecast-period-choice] > .weather-forecast-card__period-label {
  color: rgb(255 231 184 / 82%);
  text-shadow: 0 1px 2px rgb(3 14 26 / 50%);
  text-transform: uppercase;
}

.weather-header-dropdown__detail-card > span {
  font-size: clamp(8px, 2.2vw, 9.5px);
  letter-spacing: .08em;
  line-height: 1.16;
}

.weather-header-dropdown__detail-card > strong,
.weather-forecast-card .weather-forecast-card__period > strong {
  color: #fff4dc;
  text-shadow: 0 1px 2px rgb(3 14 26 / 34%);
  font-variant-numeric: tabular-nums;
}

.weather-header-dropdown__detail-card > strong {
  font-size: clamp(11px, 2.85vw, 14px);
  line-height: 1.22;
}

.weather-forecast-card__periods .weather-forecast-card__period > .weather-forecast-card__period-label {
  order: -1;
  font-size: clamp(8.4px, 2.31vw, 8.75px);
  letter-spacing: .01em;
  line-height: 1;
}

.weather-forecast-card__periods .weather-forecast-card__period > strong {
  font-size: clamp(11.2px, 3.08vw, 11.9px);
  line-height: 1;
  letter-spacing: -.025em;
}

/* Center the glass at 70% of the available extent after subtracting the 7px vertical gutter.
   Soft reflections and the transmitted sky distinguish the periods without an outline. */
.weather-forecast-card__period > .weather-forecast-card__period-glass {
  inset: calc(15% + 2.45px) 15%;
  border: 0;
  border-radius: 8.4px;
  box-shadow: none;
  background-color: rgb(7 22 35 / 8%);
  background-image:
    radial-gradient(ellipse 70% 54% at 18% 0%, rgb(255 255 255 / 33%), transparent 85%),
    radial-gradient(ellipse 82% 55% at 92% 104%, rgb(var(--forecast-glass-light) / 30%), transparent 87%),
    linear-gradient(140deg, rgb(244 252 255 / 7%), transparent 44%, rgb(7 22 35 / 9%));
  background-size: 116% 110%, 116% 110%, 100% 100%;
  background-position: 100% 50%, 0 50%, center;
  background-repeat: no-repeat;
  -webkit-backdrop-filter: blur(2px) saturate(1.35);
  backdrop-filter: blur(2px) saturate(1.35);
}

.weather-forecast-card__period[aria-pressed='true'] > .weather-forecast-card__period-glass {
  background-color: rgb(var(--forecast-glass-tint) / 16%);
  background-position: 0 50%, 100% 50%, center;
}

.weather-forecast-card__periods .weather-forecast-card__period[aria-pressed='true'] > .weather-forecast-card__period-label {
  color: rgb(var(--forecast-glass-light));
}

@media (prefers-reduced-motion: no-preference) {
  .weather-forecast-card__period > .weather-forecast-card__period-glass {
    transition: background-position .36s ease-out, background-color .22s ease-out;
  }
}

/* WebKit needs the segment class exempted directly in the header reset.
   The same two mirrored RGB trails as the menu. The cutout stays still;
   only the colour fields rotate, entirely outside the masked sky button. */
.weather-forecast-card__rim {
  position: absolute;
  inset: 0;
  z-index: 5;
  border-radius: inherit;
  pointer-events: none;
  overflow: hidden;
  box-shadow: inset 0 0 0 .4px rgb(227 249 234 / 24%);
}

.weather-forecast-card__rim > span {
  display: none;
}

@supports (mask-composite: exclude) or (-webkit-mask-composite: xor) {
  .weather-forecast-card__rim {
    padding: 1px;
    background: linear-gradient(125deg, rgb(255 235 194 / 22%), rgb(118 224 194 / 9%), rgb(186 215 255 / 20%));
    box-shadow: none;
    -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    -webkit-mask-composite: xor;
    mask-composite: exclude;
  }

  /* Fractional padding can round to zero before the mask is rasterised. */
  @media (min-resolution: 2dppx) {
    .weather-forecast-card__rim {
      inset: 0 -100% -100% 0;
      transform-origin: top left;
      transform: scale(.5);
      border-radius: calc(2 * var(--forecast-card-radius));
    }
  }

  .weather-forecast-card__rim > span {
    display: block;
    position: absolute;
    inset: 0 50% 0 0;
    overflow: hidden;
  }

  .weather-forecast-card__rim > span + span {
    inset: 0 0 0 50%;
    transform: scaleX(-1);
  }

  .weather-forecast-card__rim > span::before {
    content: '';
    position: absolute;
    inset: -100% -150% -100% -50%;
    --rim-mask: repeating-conic-gradient(from 102deg, transparent, #000 39deg, transparent 78deg, transparent var(--rim-arc, 360deg));
    background: repeating-conic-gradient(from 102deg, transparent, var(--social-rgb-stops, #ff405f, #ffd343, #38eaa3, #3ed4ff, #a463ff, #ff57d2), transparent 78deg, transparent var(--rim-arc, 360deg));
    -webkit-mask-image: var(--rim-mask);
    mask-image: var(--rim-mask);
    transform: rotate(125deg);
  }

  @media (prefers-reduced-motion: no-preference) {
    .weather-forecast-card__rim > span::before {
      animation: forecastRimTravel var(--social-rgb-cycle, 6.4s) ease-in-out infinite,
        forecastRimHue var(--social-rgb-hue, 12.8s) linear infinite;
    }

    /* Two opposite highlights keep a tip on the edge as the previous pair
       meets at the top. Only the four daily cards offset their travel. */
    .weather-forecast-card:nth-of-type(2) { --forecast-rim-phase: -.25; }
    .weather-forecast-card:nth-of-type(3) { --forecast-rim-phase: -.5; }
    .weather-forecast-card:nth-of-type(4) { --forecast-rim-phase: -.75; }

    .weather-forecast-card > .weather-forecast-card__rim > span::before {
      --rim-arc: 180deg;
      animation-name: forecastRimOrbit, forecastRimHue;
      animation-timing-function: linear, linear;
      animation-delay: calc(var(--social-rgb-cycle, 6.4s) * var(--forecast-rim-phase, 0)), 0s;
    }
  }
}

@keyframes forecastRimOrbit {
  from { transform: rotate(39deg); }
  to { transform: rotate(219deg); }
}

@keyframes forecastRimTravel {
  from { transform: rotate(0deg); }
  84% { transform: rotate(180deg); }
  to { transform: rotate(258deg); }
}

@keyframes forecastRimHue {
  from { filter: hue-rotate(0deg); }
  to { filter: hue-rotate(360deg); }
}

/* The wider two-column detail cards need more vertical reach while rotating. */
@media (min-width: 400px) and (max-width: 520px) {
  .weather-header-dropdown__detail-card .weather-forecast-card__rim > span::before {
    inset-block: -175%;
  }
}

.weather-forecast-card,
.weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card {
  --forecast-card-radius: 15px;
  border-radius: var(--forecast-card-radius);
}

/* The button carries the complete masked scene. Keep its parent clear so
   the edge reveals the menu underneath, including on daytime forecasts. */
.weather-forecast-card {
  background-color: transparent;
  box-shadow: none;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date] {
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}

.weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card::before {
  -webkit-backdrop-filter: blur(3px) saturate(1.16);
  backdrop-filter: blur(3px) saturate(1.16);
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date]::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  border-radius: inherit;
}

/* Selection should not change the sky's drawing area. */
.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date].is-active::before {
  box-shadow: inset 0 0 0 1px rgb(255 227 165 / 70%);
}

/* Feather only the matte pane so labels and the compass stay sharp. */
.weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card {
  /* The former 1px border is part of the padding so the rim reaches the outer edge. */
  border-width: 0 !important;
  border-color: transparent !important;
  overflow: hidden;
  box-shadow: none !important;
  isolation: isolate;
}

/* Continuous edge reflections leave the center clear behind the readings. */
.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date]::before {
  background-image: linear-gradient(148deg, rgb(235 248 255 / 8%), transparent 36%) !important;
  box-shadow: inset 0 0 8px rgb(210 234 255 / 7%);
}

.weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  border-radius: inherit;
  background-image: linear-gradient(148deg, rgb(220 239 255 / 14%), rgb(175 213 244 / 6%) 55%, rgb(194 227 255 / 10%));
}

/* The clock sets a common light direction. Weather and daylight still
   determine the cloud field, precipitation and visible celestial body. */
.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-phase='morning']::before {
  background-image: linear-gradient(125deg, rgb(255 219 166 / 17%), transparent 72%) !important;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-phase='evening']::before {
  background-image: linear-gradient(235deg, rgb(243 174 145 / 16%), transparent 70%) !important;
}

/* Replace the solid overcast and night fills. Keep daylight independent
   of the selected hour, even when the menu itself shows a night sky. */
.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date][data-forecast-weather='overcast'] {
  background: transparent !important;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-period='day']:is([data-forecast-weather='clear'], [data-forecast-weather='partly-cloudy']) {
  background-image: linear-gradient(165deg, rgb(60 126 186 / 65%), rgb(132 185 219 / 46%)) !important;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date][data-forecast-period='night'] {
  background: linear-gradient(155deg, rgb(5 15 29 / 74%), rgb(19 35 55 / 56%)) !important;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill > canvas.weather-header-dropdown__forecast-art[data-forecast-scene='ready'] {
  opacity: .8 !important;
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .weather-forecast-card__periods .weather-forecast-card__period > .weather-forecast-card__period-glass {
    background: #16252e;
    transition: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .weather-header-dropdown-frame::before,
  .weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card::before {
    content: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date][data-forecast-weather],
  .weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card {
    background-color: #16252e !important;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date]::before,
  .weather-header-dropdown__details-grid > .weather-header-dropdown__detail-card::before {
    background-image: none !important;
    box-shadow: none;
  }
}

/* The sky reaches all four edges. Keep contrast local to the type and the two glass buttons. */
.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date]::after {
  content: none;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date] > .weather-forecast-card__glass-backdrop {
  display: none;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill > canvas.weather-header-dropdown__forecast-art {
  inline-size: 100%;
  -webkit-mask-image: none;
  mask-image: none;
}

.weather-forecast-card > .weather-header-dropdown__forecast-pill[data-forecast-date] >
  :is(.weather-forecast-card__weekday, .weather-forecast-card__condition) {
  color: #fff4dc;
  text-shadow: 0 1px 2px #071722, 0 0 5px rgb(3 14 23 / 84%);
}

.weather-header-dropdown .weather-location-selector__input {
  padding-block: 8px !important;
}

/* Drop repeated backdrop reads first. The tint, edge masks, glass gradients
   and all foreground weather layers remain at their original resolution. */
:host([data-weather-performance]) .weather-header-dropdown__hero-chips > span,
:host([data-weather-performance]) .weather-forecast-card__period-glass,
:host([data-weather-performance]) .weather-forecast-card__period::before,
:host([data-weather-performance]) .weather-header-dropdown__detail-card::before,
:host([data-weather-performance]) .weather-header-card__toggle,
:host([data-weather-performance='fast']) .weather-header-dropdown-frame::before,
:host([data-weather-performance='fast']) .weather-header-dropdown__close,
:host([data-weather-performance='fast']) .weather-header-dropdown__close::before,
:host([data-weather-performance='fast']) .weather-header-dropdown .weather-location-selector__search {
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}

:host([data-weather-performance='fast']) .weather-hour-ruler__arrow {
  animation: none !important;
  filter: none !important;
}

:host([data-weather-performance='fast']) .weather-header-preview .weather-header-card__toggle-icon {
  filter: none !important;
}

:host([data-weather-performance='fast']) .weather-header-preview .weather-header-card *,
:host([data-weather-performance='fast']) .weather-header-dropdown :is(span, strong, button, time, h2, h3, label) {
  text-shadow: 0 1px 0 rgb(3 14 26 / 88%) !important;
}

/* Preserve relief on light clouds without a solid second edge on small type. */
:host([data-weather-performance='fast']) .weather-header-dropdown .weather-header-dropdown__detail-card :is(span, strong),
:host([data-weather-performance='fast']) .weather-header-dropdown .weather-forecast-card
  :is(.weather-forecast-card__weekday, .weather-forecast-card__condition, .weather-forecast-card__period-label, strong) {
  text-shadow: 0 .65px 1.2px rgb(3 14 26 / 80%) !important;
}

@keyframes weatherHeaderMenuRimFlow {
  0%, 100% { background-position: 20% 50%; opacity: 0.9; }
  50% { background-position: 80% 50%; opacity: 1; }
}

`;

  const WEATHER_WIDGET_ASSET_VERSION = '20261201-weather-live-v1';
  /** Full mission_2160p30.mp4 timeline (7:38) mapped to each local night window. */
  const HEADER_WEATHER_MOON_VIDEO_DURATION_SEC = 458.233333;
  /** Fallback duration used by the shared orb timeline model. */
  const HEADER_WEATHER_SUN_VIDEO_DURATION_SEC = 10;

  const LOCALIZED_ROUTES = new Set([
    '',
    'index.html',
    'o-nas.html',
    'nashi-uslugi.html',
    'prays-list.html',
    'shop.html',
    'galereya.html',
    'do-i-posle.html',
    'kontakty.html',
    'onlayn-bronirovanie.html',
    'blog/blog.html',
    'blog/kak-podgotovit-sobaku.html',
    'blog/preimushchestva-ekspress-linki.html',
    'blog/plokhaya-strizhka.html',
    'blog/strizhka-koshek.html',
    'blog/zashchita-ot-parazitov.html',
    'documents.html',
    'vvedenie.html',
    'social.html',
    'promotions.html',
    'reyting.html',
    'partnerstvo.html',
    'impressum.html',
    'datenschutz.html',
    'agb.html',
  ]);

  let headerWeatherLoaderPromise = null;
  const HEADER_WEATHER_PUBLIC_API_ORIGIN = 'https://hundesalon-nika.com';
  const HEADER_WEATHER_LOCAL_API_PATHS = new Set(['/api/weather', '/reverse-geocode']);
  const HEADER_WEATHER_GEOCODE_ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';
  const HEADER_WEATHER_CURRENT_ENDPOINT = resolveHeaderWeatherPublicEndpoint('/api/weather');
  const HEADER_WEATHER_ASTRO_ENDPOINT = 'https://api.sunrise-sunset.org/json';
  const HEADER_WEATHER_REVERSE_GEOCODE_PROXY_ENDPOINT = resolveHeaderWeatherPublicEndpoint('/reverse-geocode');
  const HEADER_WEATHER_ASTRO_REFRESH_INTERVAL = 60000;
  const HEADER_WEATHER_SOLAR_PHASE_REFRESH_INTERVAL = 1000;
  const HEADER_WEATHER_WIDGET_REFRESH_INTERVAL = 5 * 60 * 1000;
  const HEADER_WEATHER_GEO_REFRESH_INTERVAL = 5 * 60 * 1000;
  const HEADER_WEATHER_TIME_SYNC_INTERVAL = 30 * 60 * 1000;
  const HEADER_WEATHER_TIME_SYNC_TIMEOUT = 4500;
  const HEADER_WEATHER_MAX_CLOCK_DRIFT_MS = 7 * 24 * 60 * 60 * 1000;
  const HEADER_WEATHER_LOCATION_CACHE_TTL = 5 * 60 * 1000;
  const HEADER_WEATHER_LOCATION_RETRY_TTL = 15 * 1000;
  const HEADER_WEATHER_CURRENT_CACHE_TTL = 4 * 60 * 1000;
  const HEADER_WEATHER_CURRENT_META_MAX_AGE = 30 * 60 * 1000;
  const HEADER_WEATHER_ASTRO_CACHE_TTL = 12 * 60 * 60 * 1000;
  const HEADER_WEATHER_GEO_CACHE_TTL = HEADER_WEATHER_GEO_REFRESH_INTERVAL;
  const HEADER_WEATHER_GEO_STALE_MAX_AGE = 30 * 60 * 1000;
  const HEADER_WEATHER_GEO_TARGET_ACCURACY_METERS = 10;
  let headerWeatherGeoCache = null;
  let headerWeatherGeoPermissionDenied = false;
  const HEADER_WEATHER_READINGS_STORAGE_KEY = 'header_weather_readings_v2';
  const HEADER_WEATHER_READINGS_CACHE_TTL = HEADER_WEATHER_WIDGET_REFRESH_INTERVAL;
  let headerWeatherReverseGeoProxyUnavailable = false;
  const HEADER_WEATHER_GEO_TIMEOUT = 12000;
  const HEADER_WEATHER_GEO_MOUNT_WAIT = 1500;
  const HEADER_WEATHER_STRICT_STYLE_LOCK = true;
  const HEADER_WEATHER_BERLIN_LABEL = 'Ber' + 'lin';
  const HEADER_WEATHER_BERLIN_ALIAS_KEY = ('ber' + 'lin').toLowerCase();
  const HEADER_WEATHER_SEARCH_PLACEHOLDER_BY_LANG = Object.freeze({
    ru: 'Искать место: страна, город, индекс, село, район',
    uk: 'Шукати місце: країна, місто, індекс',
    de: 'Ort suchen: Land, Stadt, PLZ',
    en: 'Search place: country, city, ZIP',
  });
  const HEADER_WEATHER_LOCATION_STATUS_BY_LANG = Object.freeze({
    ru: Object.freeze({
      resolving: 'Определяем местоположение…',
      unavailable: 'Местоположение недоступно',
    }),
    uk: Object.freeze({
      resolving: 'Визначаємо місцезнаходження…',
      unavailable: 'Місцезнаходження недоступне',
    }),
    de: Object.freeze({
      resolving: 'Standort wird ermittelt…',
      unavailable: 'Standort nicht verfügbar',
    }),
    en: Object.freeze({
      resolving: 'Determining your location…',
      unavailable: 'Location unavailable',
    }),
  });
  const headerWeatherLocationCache = new Map();
  const headerWeatherCurrentCache = new Map();
  const headerWeatherAstroCache = new Map();
  let headerWeatherServerClock = null;
  let headerWeatherServerTimeSyncedAt = -Infinity;
  let headerWeatherServerTimeSyncPromise = null;

  function isHeaderWeatherStaticLocalPreview() {
    return (
      typeof window !== 'undefined' &&
      window.location.protocol === 'http:' &&
      /^(127\.0\.0\.1|localhost|\[::1\])$/i.test(window.location.hostname) &&
      window.location.port !== '5514' && // The local gateway already provides the current weather API.
      /^55\d{2}$/.test(window.location.port)
    );
  }

  function resolveHeaderWeatherPublicEndpoint(pathname) {
    return isHeaderWeatherStaticLocalPreview()
      ? new URL(pathname, HEADER_WEATHER_PUBLIC_API_ORIGIN).toString()
      : pathname;
  }

  function installHeaderWeatherLocalApiBridge() {
    if (
      typeof window === 'undefined' ||
      window.__headerWeatherLocalApiBridgeInstalled ||
      !isHeaderWeatherStaticLocalPreview() ||
      typeof window.XMLHttpRequest === 'undefined'
    ) {
      return;
    }

    const nativeOpen = window.XMLHttpRequest.prototype.open;

    window.XMLHttpRequest.prototype.open = function patchedOpen(method, url, ...rest) {
      let targetUrl = url;
      try {
        const resolvedUrl = new URL(String(url), window.location.origin);
        if (resolvedUrl.origin === window.location.origin && HEADER_WEATHER_LOCAL_API_PATHS.has(resolvedUrl.pathname)) {
          targetUrl = new URL(
            `${resolvedUrl.pathname}${resolvedUrl.search}`,
            HEADER_WEATHER_PUBLIC_API_ORIGIN
          ).toString();
        }
      } catch {}

      return nativeOpen.call(this, method, targetUrl, ...rest);
    };

    window.__headerWeatherLocalApiBridgeInstalled = true;
  }

  installHeaderWeatherLocalApiBridge();


  function emitHeaderWeatherEvent(type, expanded = false) {
    window.dispatchEvent(new CustomEvent(type, { detail: { expanded } }));
  }

  function extractSupportedLang(rawLang) {
    const normalized = String(rawLang || '')
      .toLowerCase()
      .trim()
      .slice(0, 2);

    return SUPPORTED_LANGS.includes(normalized) ? normalized : null;
  }

  function normalizeLangCode(rawLang) {
    return extractSupportedLang(rawLang) || 'en';
  }

  function rememberPreferredLanguage(lang) {
    try {
      localStorage.setItem('preferred_lang', lang);
    } catch {
      // Language navigation and shell setup must work without persistence.
    }
  }

  function resolvePreferredLaunchLanguage() {
    let storedPreference = null;
    try {
      storedPreference = extractSupportedLang(localStorage.getItem('preferred_lang'));
    } catch {
      // Fall back to the browser's language preferences.
    }
    if (storedPreference) {
      return storedPreference;
    }

    const languageCandidates =
      Array.isArray(window.navigator?.languages) && window.navigator.languages.length
        ? window.navigator.languages
        : [window.navigator?.language, window.navigator?.userLanguage].filter(Boolean);

    for (const candidate of languageCandidates) {
      const matched = extractSupportedLang(candidate);
      if (matched) {
        return matched;
      }
    }

    return 'de';
  }

  function getLaunchLanguageRedirectUrl(context) {
    if (document.body?.dataset?.noLaunchRedirect === 'true') {
      return null;
    }

    if (context.currentLang) {
      return null;
    }

    const preferredLang = resolvePreferredLaunchLanguage();
    return buildLanguageUrl(context, preferredLang);
  }

  function resolvePageContext() {
    const currentUrl = new URL(window.location.href);
    const pathParts = currentUrl.pathname.split('/').filter(Boolean);
    const langIndex = pathParts.findIndex(part => SUPPORTED_LANGS.includes(part));
    const currentLang = langIndex >= 0 ? normalizeLangCode(pathParts[langIndex]) : null;
    const currentRoute = langIndex >= 0 ? pathParts.slice(langIndex + 1).join('/') : '';
    const htmlLang = normalizeLangCode(document.documentElement.lang);
    const pageLang = currentLang || htmlLang;

    if (document.documentElement.lang !== pageLang) {
      document.documentElement.lang = pageLang;
    }

    return {
      currentUrl,
      pathParts,
      langIndex,
      currentLang,
      currentRoute,
      hasTrailingSlash: currentUrl.pathname.endsWith('/'),
      pageLang,
      copy: HEADER_COPY[currentLang || pageLang] || HEADER_COPY.en,
      mediaLibraryCopy: MEDIA_LIBRARY_COPY[currentLang || pageLang] || MEDIA_LIBRARY_COPY.en,
      menuA11y: MENU_A11Y[pageLang] || MENU_A11Y.en,
      weatherWidgetCopy: WEATHER_WIDGET_COPY[pageLang] || WEATHER_WIDGET_COPY.en,
    };
  }

  function getThemeToggleLabel(pageLang, isLight) {
    const themeLabels = THEME_LABELS[pageLang] || THEME_LABELS.en;
    return isLight ? themeLabels.toDark : themeLabels.toLight;
  }

  function getLocalizedRoute(route) {
    if (route === 'blog' || route === 'blog/index.html') {
      return 'blog/blog.html';
    }

    return LOCALIZED_ROUTES.has(route) || LOCALIZED_ROUTES.has(`${route}.html`) ? route : 'index.html';
  }

  function buildLanguageUrl(context, lang) {
    if (!SUPPORTED_LANGS.includes(lang)) {
      return null;
    }

    if (context.langIndex >= 0) {
      const prefix = context.pathParts.slice(0, context.langIndex);
      const route = getLocalizedRoute(context.currentRoute);
      const nextUrl = new URL(context.currentUrl);
      const parts = [...prefix, lang];
      if (route || context.hasTrailingSlash) parts.push(route);
      nextUrl.pathname = '/' + parts.join('/');
      return nextUrl.toString();
    }

    return new URL(lang + '/', new URL('./', context.currentUrl)).toString();
  }

  function createHeaderMarkup(context) {
    const normalizePageRoute = route => {
      const trimmed = String(route || '').replace(/\/$/, '');
      if (!trimmed) return 'index.html';
      if (trimmed === 'blog') return 'blog/blog.html';
      return trimmed.endsWith('.html') ? trimmed : `${trimmed}.html`;
    };
    const currentRouteNormalized = normalizePageRoute(context.currentRoute);
    const isShopRoute = currentRouteNormalized === 'shop.html';
    const pathPrefix = currentRouteNormalized.startsWith('blog/') ? '../' : '';
    const assetPrefix = `${pathPrefix}../assets`;
    const weatherWidgetPrefix = `${pathPrefix}../3d-weather-codrops-main/dist-widget`;
    const homeHref = pathPrefix || './';
    const copy = context.copy;
    const mediaLibraryCopy = context.mediaLibraryCopy;

    const activeKey = currentRouteNormalized.startsWith('blog/') ? 'blog' : {
      'vvedenie.html': 'intro', 'o-nas.html': 'about', 'nashi-uslugi.html': 'services',
      'prays-list.html': 'price', 'galereya.html': 'gallery', 'do-i-posle.html': 'gallery',
      'kontakty.html': 'contacts', 'shop.html': 'shop', 'promotions.html': 'promotions',
    }[currentRouteNormalized];

    const socialIcons = [
      ['https://wa.me/4915172450988', 'fab fa-whatsapp', 'WhatsApp'],
      ['https://t.me/hundesalon_nika_support_bot', 'fab fa-telegram', 'Telegram'],
      ['viber://chat?number=%2B4915172450988', 'fab fa-viber', 'Viber'],
      ['https://www.instagram.com/hundesalon_nika/', 'fab fa-instagram', 'Instagram'],
      ['https://www.tiktok.com/@hundesalon_nika', 'fab fa-tiktok', 'TikTok'],
      ['https://www.facebook.com/hundesalonnika/', 'fab fa-facebook-f', 'Facebook'],
      ['https://www.youtube.com/@hundesalon_nika', 'fab fa-youtube', 'YouTube'],
      [`${pathPrefix}social.html`, 'fas fa-share-alt', copy.socials],
    ];

    const socialBarMarkup = socialIcons
      .map(([href, iconClass, label]) => {
        const external = href.startsWith('http');
        return `<a href="${href}" class="social-icon"${external ? ' target="_blank" rel="noopener noreferrer"' : ''} aria-label="${label}"><i class="${iconClass}"></i></a>`;
      })
      .join('');

    const desktopSocialBarMarkup = socialBarMarkup;

    const activeClass = key => (activeKey === key ? ' active' : '');
    const activeAria = key => (activeKey === key ? ' aria-current="page"' : '');
    const currentLinkAttributes = ' class="active" aria-current="page"';
    const mobileLinkAttrs = key => activeKey === key ? currentLinkAttributes : '';
    const submenuItemAttrs = route => currentRouteNormalized === route ? currentLinkAttributes : '';
    const mobileExtension = window.location.origin === 'https://hundesalon-nika.com' ? '' : '.html';

    const galleryDesktopNavMarkup = `
      <div class="dropdown nav-gallery-dropdown">
        <a href="${pathPrefix}galereya.html" class="btn-neon${activeClass('gallery')}"${activeAria('gallery')}>${copy.gallery}</a>
        <div class="dropdown-menu">
          <a href="${pathPrefix}galereya.html"${submenuItemAttrs('galereya.html')}>
            <span class="dropdown-menu__item">
              <span class="dropdown-menu__label">${copy.galleryAll}</span>
              <span class="dropdown-menu__hint">${copy.galleryAllHint}</span>
            </span>
          </a>
          <a href="${pathPrefix}do-i-posle.html"${submenuItemAttrs('do-i-posle.html')}>
            <span class="dropdown-menu__item">
              <span class="dropdown-menu__label">${copy.beforeAfter}</span>
              <span class="dropdown-menu__hint">${copy.beforeAfterHint}</span>
            </span>
          </a>
        </div>
      </div>`;

    const galleryMobileNavMarkup = `
  <a href="${pathPrefix}galereya${mobileExtension}"${submenuItemAttrs('galereya.html')}>${copy.gallery}</a>
  <a href="${pathPrefix}do-i-posle${mobileExtension}"${submenuItemAttrs('do-i-posle.html')}>${copy.beforeAfter}</a>`;

    const primaryLinks = `
  <a href="${pathPrefix}nashi-uslugi${mobileExtension}"${mobileLinkAttrs('services')}>${copy.services}</a>
  <a href="${pathPrefix}prays-list${mobileExtension}"${mobileLinkAttrs('price')}>${copy.price}</a>
  <a href="${pathPrefix}shop${mobileExtension}"${mobileLinkAttrs('shop')}>${copy.shop}</a>
  <a href="${pathPrefix}kontakty${mobileExtension}"${mobileLinkAttrs('contacts')}>${copy.contacts}</a>
  ${galleryMobileNavMarkup}`;
    const promotionsLink = (document.documentElement.dataset.disabledSections ?? 'promotions').split(' ').includes('promotions') ? '' : `
  <a href="${pathPrefix}promotions${mobileExtension}" class="mobile-nav-link--promotions"${activeAria('promotions')}><img src="${assetPrefix}/images/icons/clash-royale.png" class="promo-btn-icon" alt="" aria-hidden="true" width="26" height="26"><span>${copy.promotions}</span></a>`;
    const isHomeRoute = currentRouteNormalized === 'index.html';

    const secondaryLinks = `
  <a href="${pathPrefix}o-nas${mobileExtension}"${mobileLinkAttrs('about')}>${copy.about}</a>
  <a href="${pathPrefix}vvedenie${mobileExtension}"${mobileLinkAttrs('intro')}>${copy.intro}</a>
  <a href="${pathPrefix}social${mobileExtension}" class="mobile-nav-link--secondary">${copy.socialsMenu || copy.socials}</a>
  <a href="${pathPrefix}reyting${mobileExtension}" class="mobile-nav-link--secondary">${copy.rating}</a>
  <a href="${pathPrefix}blog/blog${mobileExtension}"${mobileLinkAttrs('blog')}>${copy.blog}</a>
  <a href="${pathPrefix}partnerstvo${mobileExtension}" class="mobile-nav-link--secondary">${copy.partner}</a>
  <a href="${pathPrefix}documents${mobileExtension}" class="mobile-nav-link--secondary">${copy.documents}</a>`;

    return `
<header class="header">
  <div class="top-row">
    <div class="logo-wrapper">
      <div class="logo">
        <a href="${homeHref}">
          <img src="${assetPrefix}/images/brand/logo-ui.webp" alt="HUNDESALON_NIKA" class="logo-img">
        </a>
      </div>
    </div>

    <button class="premium-burger" id="burgerBtn" type="button" aria-label="${context.menuA11y.openMenu}" aria-expanded="false" aria-controls="mobile-nav">
      <span></span><span></span><span></span>
    </button>

    <div class="header-weather-shell">
      <div
        class="header-weather-widget"
        role="group"
        data-weather-widget="true"
        data-widget-src="${weatherWidgetPrefix}/weather-widget.iife.js?v=${WEATHER_WIDGET_ASSET_VERSION}"
        data-weather-locale="${context.pageLang}"
        data-weather-min-height="100%"
        aria-label="${context.weatherWidgetCopy.ariaLabel}">
      </div>
    </div>

    <nav class="nav-main">
      <a href="${pathPrefix}o-nas.html" class="btn-neon${activeClass('about')}"${activeAria('about')}>${copy.about}</a>
      <a href="${pathPrefix}nashi-uslugi.html" class="btn-neon${activeClass('services')}"${activeAria('services')}>${copy.services}</a>
      <a href="${pathPrefix}prays-list.html" class="btn-neon${activeClass('price')}"${activeAria('price')}>${copy.price}</a>
      <a href="${pathPrefix}shop.html" class="btn-neon nav-shop${activeClass('shop')}"${activeAria('shop')}><i class="fas fa-shopping-bag" aria-hidden="true"></i> ${copy.shop}</a>
      ${galleryDesktopNavMarkup}
      <a href="${pathPrefix}kontakty.html" class="btn-neon${activeClass('contacts')}"${activeAria('contacts')}>${copy.contacts}</a>
    </nav>

    <div class="header-controls">
      <div class="language-dropdown">
        <button class="lang-dropdown-btn" type="button" aria-label="${copy.selectLanguage}" title="${copy.selectLanguage}">
          <i class="fas fa-globe"></i>
          <i class="fas fa-chevron-down"></i>
        </button>
        <ul class="lang-dropdown-menu">
          <li data-lang="de"><span class="flag">🇩🇪</span> Deutsch</li>
          <li data-lang="ru"><span class="flag">🇷🇺</span> Русский</li>
          <li data-lang="uk"><span class="flag">🇺🇦</span> Українська</li>
          <li data-lang="en"><span class="flag">🇬🇧</span> English</li>
        </ul>
      </div>
      ${isShopRoute ? '' : `<a href="${pathPrefix}onlayn-bronirovanie.html" class="header-online-btn online-order-pill"><span class="header-online-btn__label">${copy.booking}</span></a>`}
      <button id="theme-toggle" class="theme-btn" type="button"></button>
    </div>
  </div>

  <div class="social-bar">
    <div class="social-bar-inner">
      <div class="social-bar-start">
        <div class="social-home">
          <a href="${homeHref}"${isHomeRoute ? ' class="active"' : ''} aria-label="${copy.home}" title="${copy.home}">
            <img class="home-icon-img" src="${assetPrefix}/images/icons/home.webp" alt="" aria-hidden="true" decoding="async">
            <span>${copy.home}</span>
          </a>
        </div>
        <span class="social-player-divider" aria-hidden="true"></span>
        <div class="social-player-wrap">
          <button class="social-player-toggle" type="button" aria-label="${mediaLibraryCopy.mediaLibrary}" aria-expanded="false" aria-controls="social-service-picker">
            <span class="social-player-icon" aria-hidden="true"></span>
          </button>
          <div class="social-service-picker" id="social-service-picker" hidden aria-hidden="true">
            <button class="social-service-btn" type="button" data-panel="social-spotify-panel" aria-label="Spotify">
              <img src="${assetPrefix}/images/icons/spotify.webp" alt="Spotify" loading="lazy" decoding="async">
            </button>
            <button class="social-service-btn" type="button" data-panel="social-apple-panel" aria-label="Apple Music">
              <img src="${assetPrefix}/images/icons/apple-music.webp" alt="Apple Music" loading="lazy" decoding="async">
            </button>
          </div>
          <div class="social-player-panel" id="social-spotify-panel" hidden aria-hidden="true">
            <iframe
              data-lazy-src="https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M?utm_source=generator"
              title="Spotify player"
              loading="lazy"
              referrerpolicy="no-referrer"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture">
            </iframe>
          </div>
          <div class="social-player-panel" id="social-apple-panel" hidden aria-hidden="true">
            <iframe
              data-lazy-src="https://embed.music.apple.com/us/playlist/top-100-global/pl.d25f5d1181894928af76c85c967f8f31"
              title="Apple Music player"
              loading="lazy"
              referrerpolicy="no-referrer"
              allow="autoplay; encrypted-media; fullscreen"
              style="border-radius:12px;">
            </iframe>
          </div>
        </div>
      </div>
      <div class="social-icons social-icons--desktop">
        ${desktopSocialBarMarkup}
      </div>
      <div class="social-icons-wrap">
        <button class="social-icons-toggle" type="button" aria-label="${copy.socials}" aria-expanded="false" aria-controls="social-icons-list">
          <img src="${assetPrefix}/images/icons/social-links.webp" alt="" aria-hidden="true" class="social-icons-toggle-img" loading="lazy" decoding="async">
        </button>
        <div class="social-icons" id="social-icons-list" hidden aria-hidden="true">
          ${socialBarMarkup}
        </div>
      </div>
    </div>
  </div>
</header>
<div id="mobile-nav-overlay" hidden aria-hidden="true"></div>
<nav id="mobile-nav" aria-hidden="true">
  <div class="mobile-nav__content">
    <div class="mobile-nav-group mobile-nav-group--primary">
      ${primaryLinks}
    </div>
    ${promotionsLink}
    <div class="mobile-nav-group mobile-nav-group--secondary">
      ${secondaryLinks}
    </div>
  </div>
</nav>`;
  }

  function standardizePageHeader(context) {
    const header = document.querySelector('header.header');
    if (!header || !context.currentLang) {
      return;
    }

    const wrapper = document.createElement('div');
    wrapper.innerHTML = createHeaderMarkup(context);

    // Remove all variants of mobile-nav-overlay (kebab and camelCase)
    document.getElementById('mobile-nav-overlay')?.remove();
    document.getElementById('mobileNavOverlay')?.remove();
    // Remove all variants of mobile-nav (kebab and camelCase)
    ['mobile-nav', 'mobileNav'].forEach(id => {
      const el = document.getElementById(id);
      if (el && !header.contains(el)) el.remove();
    });
    document.getElementById('mobile-nav')?.remove();
    document.getElementById('mobileNav')?.remove();

    header.replaceWith(...Array.from(wrapper.children));
    hardenHeaderA11y();
  }

  function hardenHeaderA11y() {
    const header = document.querySelector('header.header');
    if (!header) {
      return;
    }

    // Header is a landmark container, not an interactive control.
    header.removeAttribute('tabindex');
    header.removeAttribute('contenteditable');

    if (!header.hasAttribute('role')) {
      header.setAttribute('role', 'banner');
    }
  }

  function getHeaderWeatherHost() {
    return document.querySelector('.header-weather-widget[data-weather-widget]');
  }

  function getHeaderWeatherWidgetBasePath(host) {
    const widgetSrc = host?.dataset?.widgetSrc || '';
    if (!widgetSrc) {
      return '';
    }

    const cleanSrc = widgetSrc.split('?')[0];
    const lastSlash = cleanSrc.lastIndexOf('/');
    return lastSlash >= 0 ? cleanSrc.slice(0, lastSlash) : '';
  }

  function getHeaderWeatherAssetsBasePath(host) {
    const widgetBase = getHeaderWeatherWidgetBasePath(host);
    if (!widgetBase) {
      return '';
    }
    return widgetBase.replace(/3d-weather-codrops-main\/dist-widget\/?$/, 'assets');
  }

  function stopHeaderWeatherSunScene(overlay) {
    if (!overlay) {
      return;
    }
    overlay.__sunSceneMountToken = null;
    overlay.__sunSurfaceToken = null;
    delete overlay.__sunSceneError;
    delete overlay.__sunLatestAssetConfig;
    if (overlay.__sunSceneResume) {
      window.removeEventListener('online', overlay.__sunSceneResume);
      document.removeEventListener('visibilitychange', overlay.__sunSceneResume);
      overlay.__sunSceneResume = null;
    }
    if (overlay.__sunScene) {
      overlay.__sunScene.dispose();
      overlay.__sunScene = null;
    }
    if (overlay.__sunSceneResizeObserver) {
      overlay.__sunSceneResizeObserver.disconnect();
      overlay.__sunSceneResizeObserver = null;
    }
  }

  let headerWeatherSunSceneModulePromise = null;
  let headerWeatherSunSceneModuleRetry = 0;
  let headerWeatherMoonSceneModulePromise = null;
  let headerWeatherSatelliteCloudModulePromise = null;
  let headerWeatherMoonSceneModuleRetry = 0;

  function resolveHeaderWeatherSunSceneModuleUrl() {
    const shellScript = document.querySelector('script[src*="site-shell.js"]');
    if (shellScript?.src) {
      try {
        const scriptUrl = new URL(shellScript.src, window.location.href);
        // Match the deployed shell version so immutable caches receive updated scene code.
        const version = scriptUrl.searchParams.get('v') || WEATHER_WIDGET_ASSET_VERSION;
        return new URL(`./header-weather-sun-scene.js?v=${encodeURIComponent(version)}`, scriptUrl).href;
      } catch {
        // Fall through to site-root assets path.
      }
    }

    return new URL(`/assets/js/header-weather-sun-scene.js?v=${WEATHER_WIDGET_ASSET_VERSION}`, window.location.href)
      .href;
  }

  function loadHeaderWeatherSunSceneModule() {
    if (!headerWeatherSunSceneModulePromise) {
      const moduleUrl = resolveHeaderWeatherSunSceneModuleUrl();
      const target = new URL(moduleUrl);
      if (headerWeatherSunSceneModuleRetry) target.searchParams.set('weather-retry', headerWeatherSunSceneModuleRetry);
      headerWeatherSunSceneModulePromise = import(/* webpackIgnore: true */ target.href).catch(error => {
        headerWeatherSunSceneModulePromise = null;
        headerWeatherSunSceneModuleRetry += 1;
        throw error;
      });
    }
    return headerWeatherSunSceneModulePromise;
  }

  let headerWeatherSolarClockModulePromise = null;
  let headerWeatherSolarClockModuleRetry = 0;
  let drawWeatherOrbFrame;
  let headerWeatherRainIntegration;
  let headerWeatherRainRetryAt = 0;
  const pendingHeaderWeatherRain = new Map();

  function loadHeaderWeatherSolarClockModule() {
    if (!headerWeatherSolarClockModulePromise) {
      const target = new URL(resolveHeaderWeatherSunSceneModuleUrl());
      target.pathname = target.pathname.replace(/header-weather-sun-scene\.js$/, 'header-weather-sky-motion.js');
      if (headerWeatherSolarClockModuleRetry) target.searchParams.set('weather-retry', headerWeatherSolarClockModuleRetry);
      headerWeatherSolarClockModulePromise = import(/* webpackIgnore: true */ target.href).then(module => module.skyClock)
        .catch(() => import(/* webpackIgnore: true */ target.href.replace('header-weather-sky-motion.js', 'weather-solar-time.js')))
        .then(clock => {
          drawWeatherOrbFrame = clock.drawVideoOrbFrame;
          return clock;
        }).catch(error => {
        headerWeatherSolarClockModulePromise = null;
        headerWeatherSolarClockModuleRetry += 1;
        throw error;
      });
    }
    return headerWeatherSolarClockModulePromise;
  }

  function syncHeaderWeatherRainLayer(region, options) {
    if (!region?.isConnected) return;
    if (headerWeatherRainIntegration) return headerWeatherRainIntegration.syncHeaderWeatherRain(region, options);
    if (headerWeatherRainRetryAt !== Infinity && performance.now() < headerWeatherRainRetryAt) return;
    pendingHeaderWeatherRain.set(region, options);
    if (headerWeatherRainRetryAt === Infinity) return;
    const target = new URL(resolveHeaderWeatherSunSceneModuleUrl());
    target.pathname = target.pathname.replace('header-weather-sun-scene.js', 'header-weather-rain-integration.js');
    target.searchParams.set('rain-retry', String(headerWeatherRainRetryAt));
    headerWeatherRainRetryAt = Infinity;
    import(/* webpackIgnore: true */ target.href).then(module => {
      headerWeatherRainIntegration = module;
      const updates = [...pendingHeaderWeatherRain];
      pendingHeaderWeatherRain.clear();
      for (const [region, options] of updates) syncHeaderWeatherRainLayer(region, options);
    }).catch(() => {
      pendingHeaderWeatherRain.clear();
      headerWeatherRainRetryAt = performance.now() + 15000;
    });
  }

  function syncHeaderWeatherPrecipitation(host) {
    const root = host?.shadowRoot;
    if (!host?.isConnected || host.dataset.weatherMounted !== 'true' || !root) return;
    const panel = root.querySelector('.weather-header-dropdown');
    const panelReady = panel?.hasAttribute('data-weather-panel-scene');
    if (window.innerWidth <= 900 && (host.hasAttribute('data-weather-panel-retained') ||
      host.dataset.weatherExpanded === 'true' && !panelReady)) return;

    const weather = host.__weatherWidgetInstance?.getState?.()?.weather || host.__weatherWidgetData || null;
    if (!weather?.current && !host.__weatherCurrentMeta) return;
    const options = { host: weather?.current ? null : host, weather };
    syncHeaderWeatherRainLayer(root.querySelector('.weather-header-preview'), options);
    if (panelReady && root.querySelector('.weather-header-trigger')?.getAttribute('aria-expanded') === 'true') {
      const forecastOptions = { ...options, forecast: resolveHeaderWeatherSelectedForecast(host, weather, getHeaderWeatherNowMs()) };
      syncHeaderWeatherRainLayer(panel.querySelector('.weather-header-dropdown__scene'), forecastOptions);
    }
  }

  function updateHeaderWeatherSunSceneGeo(overlay, geoState) {
    if (!overlay || !geoState) {
      return;
    }
    if (overlay.__sunLatestAssetConfig) {
      overlay.__sunLatestAssetConfig = { ...overlay.__sunLatestAssetConfig, geoState };
    }
    if (!overlay.__sunScene) return;
    overlay.__sunScene.setGeoState(geoState);
    overlay.__sunScene.resize();
  }

  function normalizeHeaderWeatherLocationKey(value) {
    return String(value || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u200B\u200C\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  function hasValidHeaderWeatherCoordinates(latitudeValue, longitudeValue) {
    if ([latitudeValue, longitudeValue].some(value =>
      (typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === ''
    )) return false;
    const latitude = Number(latitudeValue);
    const longitude = Number(longitudeValue);
    return (
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude >= -90 &&
      latitude <= 90 &&
      longitude >= -180 &&
      longitude <= 180
    );
  }

  function parseHeaderWeatherCoordinates(value) {
    const normalizedValue = String(value || '')
      .replace(/[\u200B\u200C\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .trim();
    const match = normalizedValue.match(/^\s*(-?\d+(?:\.\d+)?)\s*(?:,|[-–—])\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (!match) {
      return null;
    }

    const latitude = Number(match[1]);
    const longitude = Number(match[2]);
    if (!hasValidHeaderWeatherCoordinates(latitude, longitude)) {
      return null;
    }

    return { latitude, longitude };
  }

  function getHeaderWeatherGeoAccuracy(value) {
    if (value === null || value === undefined || value === '') return null;
    const accuracy = Number(value);
    return Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null;
  }

  function setHeaderWeatherGeoStatus(host, status) {
    if (!host?.dataset) return;
    if (!['pending', 'none', 'denied', 'timeout', 'unavailable', 'aborted', 'unsupported', 'insecure', 'unknown'].includes(status)) {
      status = 'unknown';
    }
    host.dataset.weatherGeoPending = status === 'pending' ? 'true' : 'false';
    host.dataset.weatherGeoError = status === 'pending' ? 'none' : status;
    if (status === 'none' || status === 'aborted') {
      host.__weatherWidgetInstance?.setLocationStatus?.({ status });
      return;
    }
    const code = status === 'denied' || status === 'insecure' ? 1 : status === 'timeout' ? 3 : 2;
    host.__weatherWidgetInstance?.setLocationStatus?.({
      status: status === 'pending' || status === 'denied' || status === 'timeout' ? status : 'unavailable',
      ...(status === 'pending' ? {} : { code }),
    });
  }

  function observeHeaderWeatherGeoPermission(host, onGranted) {
    if (!host?.dataset || typeof navigator.permissions?.query !== 'function') return () => {};
    let disposed = false;
    let permission = null;
    let previousState = null;
    let refreshPromise = null;
    let recoveryPending = false;
    const sync = () => {
      if (disposed || !host.isConnected) return;
      const state = permission?.state;
      if (!['granted', 'denied', 'prompt'].includes(state)) return;
      host.dataset.weatherGeoPermission = state;
      if (state === 'granted' && previousState !== 'granted' && headerWeatherGeoPermissionDenied) {
        headerWeatherGeoPermissionDenied = false;
        recoveryPending = true;
      }
      previousState = state;
      if (state !== 'granted' || host.dataset.weatherManualLocation === 'true' || host.__weatherManualSelectionPending) recoveryPending = false;
      if (!recoveryPending || document.hidden || host.dataset.weatherMounted !== 'true') return;
      recoveryPending = false;
      void Promise.resolve().then(() => {
        if (disposed || !host.isConnected || host.dataset.weatherMounted !== 'true' || host.dataset.weatherManualLocation === 'true' || host.__weatherManualSelectionPending) return;
        if (document.hidden) {
          recoveryPending = true;
          return;
        }
        return onGranted?.();
      }).catch(() => {});
    };
    const detach = () => {
      if (typeof permission?.removeEventListener === 'function') permission.removeEventListener('change', sync);
      else if (permission?.onchange === sync) permission.onchange = null;
    };
    const refresh = () => {
      if (disposed || !host.isConnected || document.hidden || refreshPromise) return;
      try {
        refreshPromise = Promise.resolve(navigator.permissions.query({ name: 'geolocation' }))
          .then(status => {
            if (disposed || !host.isConnected) return;
            if (permission !== status) {
              detach();
              permission = status;
              if (typeof permission?.addEventListener === 'function') permission.addEventListener('change', sync);
              else if (permission) permission.onchange = sync;
            }
            sync();
          })
          .catch(() => {})
          .finally(() => { refreshPromise = null; });
      } catch {
        refreshPromise = null;
      }
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    refresh();
    return () => {
      disposed = true;
      detach();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }

  function readHeaderWeatherStoredGeo(allowExpired = false) {
    if (!headerWeatherGeoCache) {
      return null;
    }

    const latitude = Number(headerWeatherGeoCache.latitude);
    const longitude = Number(headerWeatherGeoCache.longitude);
    const accuracy = getHeaderWeatherGeoAccuracy(headerWeatherGeoCache.accuracy);
    const updatedAt = Number(headerWeatherGeoCache.updatedAt);
    const expiresAt = Number(headerWeatherGeoCache.expiresAt);
    if (
      !hasValidHeaderWeatherCoordinates(latitude, longitude) ||
      !Number.isFinite(updatedAt) ||
      !Number.isFinite(expiresAt) ||
      updatedAt > Date.now() + 60000 ||
      Date.now() - updatedAt > HEADER_WEATHER_GEO_STALE_MAX_AGE
    ) {
      headerWeatherGeoCache = null;
      return null;
    }

    if (!allowExpired && expiresAt <= Date.now()) {
      return null;
    }

    return {
      latitude,
      longitude,
      accuracy,
      updatedAt,
      expiresAt,
    };
  }

  function storeHeaderWeatherGeo(coords) {
    const updatedAt = Number.isFinite(coords.updatedAt) ? coords.updatedAt : Date.now();
    headerWeatherGeoCache = {
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: getHeaderWeatherGeoAccuracy(coords.accuracy),
      updatedAt,
      expiresAt: updatedAt + HEADER_WEATHER_GEO_CACHE_TTL,
    };
  }

  function getHeaderWeatherDistanceMeters(first, second) {
    if (!first || !second) {
      return Number.POSITIVE_INFINITY;
    }

    const latitude1 = (Number(first.latitude) * Math.PI) / 180;
    const latitude2 = (Number(second.latitude) * Math.PI) / 180;
    const latitudeDelta = ((Number(second.latitude) - Number(first.latitude)) * Math.PI) / 180;
    const longitudeDelta = ((Number(second.longitude) - Number(first.longitude)) * Math.PI) / 180;
    const haversine =
      Math.sin(latitudeDelta / 2) ** 2 + Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(longitudeDelta / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  }

  function requestHeaderWeatherHighAccuracyPosition(signal, retryTimeout = false) {
    return new Promise((resolve, reject) => {
      let bestCandidate = null;
      let watchId = null;
      let settled = false;
      let timeoutId = 0;
      let watchStarted = false;
      let receivedCallback = false;
      let permission = null;
      let permissionGranted = false;
      let acquisitionTimeoutId = 0;
      const failAcquisition = () => {
        finish(Object.assign(new Error('Browser geolocation timed out.'), { code: 3 }));
      };

      const onPermissionChange = () => {
        if (permission?.state === 'denied') {
          finish(Object.assign(new Error('Browser geolocation permission was denied.'), { code: 1 }));
        } else if (permission?.state === 'granted' && !permissionGranted) {
          permissionGranted = true;
          window.clearTimeout(acquisitionTimeoutId);
          acquisitionTimeoutId = window.setTimeout(failAcquisition, HEADER_WEATHER_GEO_TIMEOUT);
        }
      };

      const stopAcquisitionTimer = () => {
        permission?.removeEventListener?.('change', onPermissionChange);
        permission = null;
        window.clearTimeout(acquisitionTimeoutId);
        acquisitionTimeoutId = 0;
      };

      const recordCallback = () => {
        if (receivedCallback) return;
        receivedCallback = true;
        stopAcquisitionTimer();
      };

      const finish = error => {
        if (settled) {
          return;
        }
        settled = true;
        window.clearTimeout(timeoutId);
        stopAcquisitionTimer();
        signal?.removeEventListener('abort', onAbort);
        if (watchId !== null && typeof navigator.geolocation.clearWatch === 'function') {
          navigator.geolocation.clearWatch(watchId);
        }
        if (bestCandidate && error?.name !== 'AbortError') {
          resolve(bestCandidate);
        } else {
          reject(error || new Error('Browser geolocation did not return a valid position.'));
        }
      };

      const onPosition = position => {
        if (settled) return;
        recordCallback();
        const latitude = position?.coords?.latitude;
        const longitude = position?.coords?.longitude;
        const accuracy = getHeaderWeatherGeoAccuracy(position?.coords?.accuracy);
        const now = Date.now();
        const timestamp = Number(position?.timestamp);
        // Some WebKit ports report microseconds. Apply the same freshness checks in either unit.
        const updatedAt = timestamp > now * 100 ? timestamp / 1000 : timestamp;
        if (
          !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
          !hasValidHeaderWeatherCoordinates(latitude, longitude) ||
          !Number.isFinite(updatedAt) ||
          updatedAt > now + 60000 ||
          now - updatedAt > HEADER_WEATHER_GEO_CACHE_TTL
        ) {
          if (!timeoutId) timeoutId = window.setTimeout(finish, HEADER_WEATHER_GEO_TIMEOUT);
          return;
        }

        const candidate = {
          latitude,
          longitude,
          accuracy,
          updatedAt,
        };
        if (
          !bestCandidate ||
          (Number.isFinite(candidate.accuracy) &&
            (!Number.isFinite(bestCandidate.accuracy) || candidate.accuracy < bestCandidate.accuracy))
        ) {
          bestCandidate = candidate;
        }

        if (Number.isFinite(candidate.accuracy) && candidate.accuracy <= HEADER_WEATHER_GEO_TARGET_ACCURACY_METERS) {
          finish();
        } else if (!timeoutId) {
          if (typeof navigator.geolocation.watchPosition !== 'function') {
            finish();
            return;
          }
          // Give a coarse first fix its own window for accuracy refinement.
          timeoutId = window.setTimeout(() => finish(), HEADER_WEATHER_GEO_TIMEOUT);
          if (!watchStarted) startWatch();
        }
      };

      const onAbort = () => {
        const error = new Error('Geolocation request cancelled.');
        error.name = 'AbortError';
        finish(error);
      };
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });
      const options = {
        enableHighAccuracy: true,
        timeout: HEADER_WEATHER_GEO_TIMEOUT,
        maximumAge: 0,
      };
      const startWatch = () => {
        watchStarted = true;
        try {
          watchId = navigator.geolocation.watchPosition(onPosition, finish, options);
          // Some browser wrappers can invoke a cached callback synchronously.
          if (settled) navigator.geolocation.clearWatch?.(watchId);
        } catch (error) {
          finish(error);
        }
      };

      try {
        // An explicit retry cannot wait indefinitely when permission reporting is silent.
        // Leave time for the prompt, then give a reported grant its own acquisition window.
        if (retryTimeout) {
          acquisitionTimeoutId = window.setTimeout(failAcquisition, HEADER_WEATHER_GEO_TIMEOUT * 2);
        }
        // Ask for the current fix immediately, including inside a trusted tap.
        // Continuous tracking is needed only to refine a coarse first result.
        if (typeof navigator.geolocation.getCurrentPosition === 'function') {
          navigator.geolocation.getCurrentPosition(onPosition, error => {
            if (settled) return;
            recordCallback();
            // An explicit retry can wait for a new high-accuracy fix if the
            // first acquisition times out. Never retry a permission denial.
            if (retryTimeout && error?.code === 3 && !watchStarted &&
              typeof navigator.geolocation.watchPosition === 'function') {
              timeoutId = window.setTimeout(() => finish(error), HEADER_WEATHER_GEO_TIMEOUT);
              startWatch();
            } else {
              finish(error);
            }
          }, options);
        } else {
          startWatch();
        }
        if (!settled && !receivedCallback && typeof navigator.permissions?.query === 'function') {
          // Start the native request first to preserve the trusted tap.
          void Promise.resolve().then(() => navigator.permissions.query({ name: 'geolocation' })).then(status => {
            if (settled || receivedCallback) return;
            permission = status;
            permission?.addEventListener?.('change', onPermissionChange);
            onPermissionChange();
          }).catch(() => {});
        }
      } catch (error) {
        finish(error);
      }
    });
  }

  async function resolveHeaderWeatherBrowserGeoCoords({ force = false, retryDenied = false, signal, onStatus } = {}) {
    const cachedGeo = readHeaderWeatherStoredGeo();
    if (!force && cachedGeo) {
      onStatus?.('none');
      return { ...cachedGeo, source: 'cache' };
    }

    if (retryDenied) headerWeatherGeoPermissionDenied = false;
    if (window.isSecureContext && navigator.geolocation && !headerWeatherGeoPermissionDenied) {
      onStatus?.('pending');
      try {
        const coords = await requestHeaderWeatherHighAccuracyPosition(signal, retryDenied);
        storeHeaderWeatherGeo(coords);
        onStatus?.('none');
        return {
          ...coords,
          source: 'gps',
          expiresAt: coords.updatedAt + HEADER_WEATHER_GEO_CACHE_TTL,
        };
      } catch (error) {
        if (error?.name === 'AbortError') {
          onStatus?.('aborted');
          return null;
        }
        if (error?.code === 1) headerWeatherGeoPermissionDenied = true;
        onStatus?.(error?.code === 1 ? 'denied' : error?.code === 3 ? 'timeout' : error?.code === 2 ? 'unavailable' : 'unknown');
      }
    } else {
      onStatus?.(!window.isSecureContext ? 'insecure' : !navigator.geolocation ? 'unsupported' : 'denied');
    }

    const lastKnownGeo = readHeaderWeatherStoredGeo(true);
    return lastKnownGeo ? { ...lastKnownGeo, source: 'stale-cache' } : null;
  }

  function shouldApplyHeaderWeatherGeo(host, coords) {
    const previous = parseHeaderWeatherCoordinates(host?.dataset?.weatherLocation);
    if (!previous) {
      return { changed: true, distanceMeters: Number.POSITIVE_INFINITY };
    }

    const distanceMeters = getHeaderWeatherDistanceMeters(previous, coords);
    const previousAccuracyValue = getHeaderWeatherGeoAccuracy(host.dataset.weatherGeoAccuracy);
    const nextAccuracyValue = getHeaderWeatherGeoAccuracy(coords.accuracy);
    const uncertainty = Math.max(
      previousAccuracyValue ?? HEADER_WEATHER_GEO_TARGET_ACCURACY_METERS,
      nextAccuracyValue ?? HEADER_WEATHER_GEO_TARGET_ACCURACY_METERS
    );
    const movementThreshold = Math.max(HEADER_WEATHER_GEO_TARGET_ACCURACY_METERS, uncertainty);
    const reachedTarget =
      nextAccuracyValue !== null &&
      nextAccuracyValue <= HEADER_WEATHER_GEO_TARGET_ACCURACY_METERS &&
      (previousAccuracyValue === null || previousAccuracyValue > HEADER_WEATHER_GEO_TARGET_ACCURACY_METERS);
    const materiallyMoreAccurate =
      nextAccuracyValue !== null && previousAccuracyValue !== null && nextAccuracyValue <= previousAccuracyValue * 0.65;

    return {
      changed: distanceMeters >= movementThreshold || reachedTarget || materiallyMoreAccurate,
      distanceMeters,
    };
  }

  async function applyHeaderWeatherAutoGeoLocation(host, { force = false } = {}) {
    if (!host || host.__weatherManualSelectionPending || (!force && host.dataset.weatherGeoResolved === 'true')) {
      return { changed: false, coords: null, distanceMeters: 0 };
    }

    if (host.__weatherGeoResolvePromise) {
      return host.__weatherGeoResolvePromise;
    }

    const generation = host.__weatherLocationGeneration || 0;
    const lifecycle = host.__weatherLifecycleGeneration || 0;
    const controller = new window.AbortController();
    host.__weatherGeoAbortController = controller;
    const operation = (async () => {
      if (!host.dataset.weatherResolvedLocationLabel) {
        host.dataset.weatherAreaState = 'resolving';
        syncHeaderWeatherPublicLocationLabel(host);
      }

      const coords = await resolveHeaderWeatherBrowserGeoCoords({
        force,
        signal: controller.signal,
        onStatus: status => {
          if (
            host.isConnected && host.__weatherGeoAbortController === controller &&
            (host.__weatherLifecycleGeneration || 0) === lifecycle &&
            (host.__weatherLocationGeneration || 0) === generation
          ) setHeaderWeatherGeoStatus(host, status);
        },
      });
      if (
        !host.isConnected ||
        controller.signal.aborted ||
        (host.__weatherLifecycleGeneration || 0) !== lifecycle ||
        (host.__weatherLocationGeneration || 0) !== generation ||
        host.dataset.weatherManualLocation === 'true'
      ) {
        return { changed: false, coords: null, distanceMeters: 0 };
      }
      host.dataset.weatherGeoCheckedAt = String(Date.now());
      if (!coords) {
        const hasPreviousPosition = Boolean(parseHeaderWeatherCoordinates(host.dataset.weatherLocation));
        host.dataset.weatherGeoSource = hasPreviousPosition ? 'stale-cache' : 'unavailable';
        host.dataset.weatherGeoResolved = hasPreviousPosition ? 'true' : 'unavailable';
        if (!hasPreviousPosition) {
          delete host.dataset.weatherResolvedLocationLabel;
          delete host.dataset.weatherRegionLabel;
          host.dataset.weatherAreaState = 'unavailable';
          syncHeaderWeatherPublicLocationLabel(host);
        }
        if (!hasPreviousPosition) {
          delete host.dataset.weatherGeoAccuracy;
          delete host.dataset.weatherGeoTargetMet;
        }
        return { changed: false, coords: null, distanceMeters: 0 };
      }

      const decision = shouldApplyHeaderWeatherGeo(host, coords);
      const accuracy = getHeaderWeatherGeoAccuracy(coords.accuracy);
      if (accuracy !== null) {
        host.dataset.weatherGeoAccuracy = accuracy.toFixed(1);
        host.dataset.weatherGeoTargetMet = accuracy <= HEADER_WEATHER_GEO_TARGET_ACCURACY_METERS ? 'true' : 'false';
      } else {
        delete host.dataset.weatherGeoAccuracy;
        delete host.dataset.weatherGeoTargetMet;
      }
      host.dataset.weatherGeoUpdatedAt = String(coords.updatedAt);

      if (!decision.changed) {
        host.dataset.weatherGeoResolved = 'true';
        host.dataset.weatherGeoSource = coords.source || 'unknown';
        return { changed: false, coords, distanceMeters: decision.distanceMeters };
      }

      host.dataset.weatherLocation = `${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`;
      host.dataset.weatherGeoResolved = 'true';
      host.dataset.weatherGeoSource = coords.source || 'unknown';
      host.dataset.weatherAreaState = 'resolving';

      return { changed: true, coords, distanceMeters: decision.distanceMeters };
    })();

    host.__weatherGeoResolvePromise = operation;
    try {
      return await operation;
    } finally {
      if (host.__weatherGeoResolvePromise === operation) host.__weatherGeoResolvePromise = null;
      if (host.__weatherGeoAbortController === controller) host.__weatherGeoAbortController = null;
    }
  }

  function isHeaderWeatherManualCoordinateLocation(host) {
    return (
      host?.dataset?.weatherManualLocation === 'true' &&
      host.dataset.weatherGeoSource === 'manual' &&
      Boolean(parseHeaderWeatherCoordinates(host.dataset.weatherLocation))
    );
  }

  function isHeaderWeatherTextManualLocation(host) {
    return host?.dataset?.weatherManualLocation === 'true' && !isHeaderWeatherManualCoordinateLocation(host);
  }

  function getHeaderWeatherLocationLabel(host) {
    const locationLabel = host?.shadowRoot?.querySelector('.weather-header-card__location')?.textContent?.trim();
    if (isHeaderWeatherTextManualLocation(host)) {
      return locationLabel || '';
    }
    // A rendered default city is not evidence of the device's position.
    return host?.dataset?.weatherLocation || '';
  }

  function isHeaderWeatherCoordinateSelectionApplied(host) {
    const state = host?.__weatherWidgetInstance?.getState?.();
    if (!state?.weather) return true;
    const selected = parseHeaderWeatherCoordinates(host?.dataset?.weatherLocation);
    const applied = typeof state.location === 'string'
      ? parseHeaderWeatherCoordinates(state.location)
      : state.location;
    return Boolean(
      selected && Number.isFinite(applied?.latitude) && Number.isFinite(applied?.longitude) &&
      Math.abs(selected.latitude - applied.latitude) <= 0.000001 &&
      Math.abs(selected.longitude - applied.longitude) <= 0.000001 &&
      !isHeaderWeatherTextManualLocation(host)
    );
  }

  function formatHeaderWeatherCityDistrictDisplayLabel(value) {
    const formatSingleLine = input => {
      const normalized = String(input || '')
        .replace(/[\u200B\u200C\u200D\uFEFF]/g, '')
        .replace(/\u00A0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const cityDistrictMatch = normalized.match(/^([^,]+?)\s-\s(.+)$/);
      if (cityDistrictMatch) {
        const city = cityDistrictMatch[1].trim();
        const district = cityDistrictMatch[2].trim();
        return `${city} - ${district}`;
      }

      return normalized;
    };

    const raw = String(value || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) {
      return raw;
    }

    if (/\s-\s/.test(raw)) {
      return formatSingleLine(raw);
    }

    const commaParts = raw
      .split(',')
      .map(part => part.trim())
      .filter(Boolean);

    if (commaParts.length === 2 && commaParts[0].toLowerCase() !== commaParts[1].toLowerCase()) {
      return formatSingleLine(`${commaParts[1]} - ${commaParts[0]}`);
    }

    if (!raw.includes(',') && !raw.includes('.') && /stötteritz/i.test(raw)) {
      return formatSingleLine(`Leipzig - ${raw}`);
    }

    return formatSingleLine(raw);
  }

  function getHeaderWeatherLanguageFallbacks() {
    const pageLanguage = String(document.documentElement.lang || 'en')
      .trim()
      .toLowerCase()
      .split(/[-_]/)[0];

    return Array.from(new Set([pageLanguage || 'en', 'de', 'en']));
  }

  function getHeaderWeatherLocationStatusCopy(host, state = 'resolving') {
    const language = normalizeLangCode(
      host?.dataset?.weatherLocale || host?.__weatherLocale || document.documentElement.lang || 'en'
    );
    const copy = HEADER_WEATHER_LOCATION_STATUS_BY_LANG[language] || HEADER_WEATHER_LOCATION_STATUS_BY_LANG.en;
    return copy[state] || copy.resolving;
  }

  function buildHeaderWeatherDistrictLabel(address) {
    if (!address || typeof address !== 'object') {
      return null;
    }

    const formatCityDistrictLabel = (cityValue, districtValue) => {
      const city = String(cityValue || '').trim();
      const district = String(districtValue || '').trim();
      if (city && district && city.toLowerCase() !== district.toLowerCase()) {
        return `${city} - ${district}`;
      }
      return city || district || null;
    };

    const district =
      address.suburb ||
      address.neighbourhood ||
      address.neighborhood ||
      address.quarter ||
      address.hamlet ||
      address.city_district ||
      address.district ||
      address.borough ||
      '';

    const city = address.town || address.village || (!district && address.locality) || address.city || address.county || '';

    return formatCityDistrictLabel(city, district);
  }

  function normalizeHeaderWeatherGermanStateLabel(value, address = null) {
    const isoCode = String(address?.['ISO3166-2-lvl4'] || '')
      .trim()
      .toUpperCase();
    const isoStateMap = {
      'DE-BW': 'Baden-Wurttemberg',
      'DE-BY': 'Bayern',
      'DE-BE': HEADER_WEATHER_BERLIN_LABEL,
      'DE-BB': 'Brandenburg',
      'DE-HB': 'Bremen',
      'DE-HH': 'Hamburg',
      'DE-HE': 'Hessen',
      'DE-MV': 'Mecklenburg-Vorpommern',
      'DE-NI': 'Niedersachsen',
      'DE-NW': 'Nordrhein-Westfalen',
      'DE-RP': 'Rheinland-Pfalz',
      'DE-SL': 'Saarland',
      'DE-SN': 'Sachsen',
      'DE-ST': 'Sachsen-Anhalt',
      'DE-SH': 'Schleswig-Holstein',
      'DE-TH': 'Thuringen',
    };

    if (isoCode && isoStateMap[isoCode]) {
      return isoStateMap[isoCode];
    }

    const rawValue = String(value || '').trim();
    if (!rawValue) {
      return null;
    }

    const countryCode = String(address?.country_code || '')
      .trim()
      .toLowerCase();
    if (countryCode && countryCode !== 'de') {
      return rawValue;
    }

    const normalizedKey = rawValue.toLowerCase();
    const germanStateAliasMap = {
      'baden-wurttemberg': 'Baden-Wurttemberg',
      'baden wurttemberg': 'Baden-Wurttemberg',
      'baden-wuerttemberg': 'Baden-Wurttemberg',
      'baden wuerttemberg': 'Baden-Wurttemberg',
      bavaria: 'Bayern',
      bayern: 'Bayern',
      [HEADER_WEATHER_BERLIN_ALIAS_KEY]: HEADER_WEATHER_BERLIN_LABEL,
      brandenburg: 'Brandenburg',
      bremen: 'Bremen',
      hamburg: 'Hamburg',
      hesse: 'Hessen',
      hessen: 'Hessen',
      'mecklenburg-vorpommern': 'Mecklenburg-Vorpommern',
      'mecklenburg vorpommern': 'Mecklenburg-Vorpommern',
      'lower saxony': 'Niedersachsen',
      niedersachsen: 'Niedersachsen',
      'north rhine-westphalia': 'Nordrhein-Westfalen',
      'north rhine westphalia': 'Nordrhein-Westfalen',
      'nordrhein-westfalen': 'Nordrhein-Westfalen',
      'nordrhein westfalen': 'Nordrhein-Westfalen',
      'rhineland-palatinate': 'Rheinland-Pfalz',
      'rhineland palatinate': 'Rheinland-Pfalz',
      'rheinland-pfalz': 'Rheinland-Pfalz',
      'rheinland pfalz': 'Rheinland-Pfalz',
      saarland: 'Saarland',
      saxony: 'Sachsen',
      sachsen: 'Sachsen',
      'saxony-anhalt': 'Sachsen-Anhalt',
      'saxony anhalt': 'Sachsen-Anhalt',
      'sachsen-anhalt': 'Sachsen-Anhalt',
      'sachsen anhalt': 'Sachsen-Anhalt',
      'schleswig-holstein': 'Schleswig-Holstein',
      'schleswig holstein': 'Schleswig-Holstein',
      thuringia: 'Thuringen',
      thuringen: 'Thuringen',
      'free state of saxony': 'Sachsen',
      'free state of bavaria': 'Bayern',
      'free state of thuringia': 'Thuringen',
      'freistaat sachsen': 'Sachsen',
      'freistaat bayern': 'Bayern',
      'freistaat thuringen': 'Thuringen',
      саксония: 'Sachsen',
      'нижняя саксония': 'Niedersachsen',
      тюрінгія: 'Thuringen',
      'ніжня саксонія': 'Niedersachsen',
      саксонія: 'Sachsen',
    };

    return germanStateAliasMap[normalizedKey] || rawValue;
  }

  async function fetchHeaderWeatherReverseGeoMeta(latitude, longitude) {
    if (headerWeatherReverseGeoProxyUnavailable || !hasValidHeaderWeatherCoordinates(latitude, longitude)) {
      return null;
    }

    const languageFallbacks = getHeaderWeatherLanguageFallbacks();

    for (const language of languageFallbacks) {
      const parseGeoPayload = payload => {
        const address = payload?.address || null;
        const districtLabel = buildHeaderWeatherDistrictLabel(address);
        const displayPrecision = String(payload?.display_precision || payload?.precision || '')
          .trim()
          .toLowerCase();
        const publicAreaLabel = ['district', 'city', 'region', 'locality'].includes(displayPrecision)
          ? String(payload?.label || '').trim()
          : '';
        const locationLabel = districtLabel || publicAreaLabel || null;
        const regionLabel = normalizeHeaderWeatherGermanStateLabel(
          address?.state || address?.region || address?.state_district || address?.county || null,
          address
        );

        if (locationLabel || districtLabel || regionLabel) {
          return {
            locationLabel,
            districtLabel,
            regionLabel,
            countryCode: String(address?.country_code || '').trim().toUpperCase(),
            provider: String(payload?.provider || '').trim() || null,
            attributionUrl: String(payload?.attribution_url || '').trim() || null,
          };
        }

        return null;
      };

      const proxyUrl = new URL(HEADER_WEATHER_REVERSE_GEOCODE_PROXY_ENDPOINT, window.location.origin);
      proxyUrl.searchParams.set('lat', String(latitude));
      proxyUrl.searchParams.set('lon', String(longitude));
      proxyUrl.searchParams.set('lang', language);

      try {
        const proxyResponse = await fetch(proxyUrl.toString(), {
          mode: 'cors',
          credentials: 'same-origin',
          headers: {
            Accept: 'application/json',
          },
        });

        if (proxyResponse.status === 404 || proxyResponse.status === 405) {
          headerWeatherReverseGeoProxyUnavailable = true;
          return null;
        }

        if (proxyResponse.ok) {
          const proxyPayload = await proxyResponse.json();
          const parsedProxyMeta = parseGeoPayload(proxyPayload?.payload || proxyPayload);
          if (parsedProxyMeta) {
            return parsedProxyMeta;
          }
        }
      } catch {
        // Proxy is unavailable in this runtime (e.g. static server without Functions).
        return null;
      }
    }

    return null;
  }

  function getHeaderWeatherDateInTimeZone(timeZone, referenceDate = new Date(getHeaderWeatherNowMs())) {
    try {
      const formatter = new window.Intl.DateTimeFormat('en-CA', {
        timeZone: timeZone || 'UTC',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      const parts = formatter.formatToParts(referenceDate).reduce((accumulator, part) => {
        if (part.type !== 'literal') {
          accumulator[part.type] = part.value;
        }
        return accumulator;
      }, {});
      if (parts.year && parts.month && parts.day) {
        return `${parts.year}-${parts.month}-${parts.day}`;
      }
    } catch {
      // Fall through to the ISO fallback below.
    }

    return referenceDate.toISOString().slice(0, 10);
  }

  function getHeaderWeatherNowMs() {
    if (!headerWeatherServerClock) return Date.now();
    const { timeMs, tickMs, correctionMs } = headerWeatherServerClock;
    const elapsed = Math.max(0, performance.now() - tickMs);
    const limit = elapsed * .05;
    return timeMs + elapsed + Math.max(-limit, Math.min(limit, correctionMs));
  }

  function normalizeHeaderWeatherTimeZone(value) {
    const timeZone = String(value || '').trim();
    if (!timeZone) {
      return null;
    }

    try {
      // Intl with explicit timeZone validates IANA IDs and applies DST rules automatically.
      new window.Intl.DateTimeFormat('en-GB', {
        timeZone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(getHeaderWeatherNowMs()));
      return timeZone;
    } catch {
      return null;
    }
  }

  function resolveHeaderWeatherTimeZone(host, locationMeta = null) {
    const weather = host?.__weatherWidgetInstance?.getState?.()?.weather || host?.__weatherWidgetData;
    return (
      normalizeHeaderWeatherTimeZone(weather?.location?.tz_id) ||
      normalizeHeaderWeatherTimeZone(weather?.location?.timezone) ||
      normalizeHeaderWeatherTimeZone(locationMeta?.timezone) ||
      normalizeHeaderWeatherTimeZone(host?.__weatherCurrentMeta?.timezone) ||
      normalizeHeaderWeatherTimeZone(host?.__weatherTimeZone) ||
      'UTC'
    );
  }

  function getHeaderWeatherTimeSources() {
    return [
      {
        id: 'origin-date-header',
        url: `${window.location.origin}/site.webmanifest`,
        method: 'GET',
        mode: 'same-origin',
        type: 'date-header',
      },
      {
        id: 'worldtimeapi-utc',
        url: 'https://worldtimeapi.org/api/timezone/Etc/UTC',
        method: 'GET',
        mode: 'cors',
        type: 'json-field',
        field: 'utc_datetime',
        timeZone: 'UTC',
      },
      {
        id: 'timeapiio-utc',
        url: 'https://timeapi.io/api/Time/current/zone?timeZone=UTC',
        method: 'GET',
        mode: 'cors',
        type: 'json-field',
        field: 'dateTime',
        timeZone: 'UTC',
      },
    ];
  }

  function withHeaderWeatherTimeout(promise, timeoutMs = HEADER_WEATHER_TIME_SYNC_TIMEOUT) {
    return new Promise((resolve, reject) => {
      const timerId = window.setTimeout(() => {
        reject(new Error('Header weather time sync timeout.'));
      }, timeoutMs);

      promise.then(
        value => {
          window.clearTimeout(timerId);
          resolve(value);
        },
        error => {
          window.clearTimeout(timerId);
          reject(error);
        }
      );
    });
  }

  function parseHeaderWeatherServerTimestamp(rawValue, timeZone) {
    if (typeof rawValue === 'number') {
      return Number.isFinite(rawValue) ? (rawValue > 1e12 ? rawValue : rawValue * 1000) : NaN;
    }
    if (typeof rawValue !== 'string' || !rawValue.trim()) return NaN;
    let value = rawValue.trim();
    // Use the portable ECMAScript millisecond/offset form, including in WebKit.
    value = value.replace(/\.(\d+)(?=(?:Z|[+-]\d{2}:?\d{2})?$)/i,
      (_, fraction) => `.${fraction.slice(0, 3).padEnd(3, '0')}`);
    value = value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
    if (timeZone === 'UTC' && !/(?:Z|[+-]\d{2}:?\d{2}|GMT)$/i.test(value)) {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value)) return NaN;
      value += 'Z';
    }
    return Date.parse(value);
  }

  async function fetchHeaderWeatherSourceTimeMs(source) {
    const separator = source.url.includes('?') ? '&' : '?';
    const requestUrl = `${source.url}${separator}_ts=${Date.now()}`;
    const requestStartedAt = performance.now();
    const response = await fetch(requestUrl, {
      method: source.method || 'GET',
      mode: source.mode || 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Accept: 'application/json, text/plain, */*',
      },
    });
    if (!response.ok) {
      throw new Error(`Header weather time source failed with status ${response.status}.`);
    }

    let serverTimeMs = null;
    if (source.type === 'date-header') {
      const dateHeader = response.headers.get('date');
      if (dateHeader) {
        const age = Number(response.headers.get('age') || 0);
        if (!Number.isSafeInteger(age) || age < 0) throw new Error('Header weather time source returned invalid Age.');
        serverTimeMs = Date.parse(dateHeader) + age * 1000;
      }
    } else if (source.type === 'json-field') {
      const payload = await response.json();
      const rawValue = payload?.[source.field];
      serverTimeMs = parseHeaderWeatherServerTimestamp(rawValue, source.timeZone);
    }

    if (!Number.isFinite(serverTimeMs)) {
      throw new Error(`Header weather time source ${source.id} returned invalid time.`);
    }

    const tickMs = performance.now();
    return { timeMs: serverTimeMs + Math.max(0, tickMs - requestStartedAt) / 2, tickMs };
  }

  async function syncHeaderWeatherClockWithServers(force = false) {
    if (headerWeatherServerTimeSyncPromise && !force) return headerWeatherServerTimeSyncPromise;
    const nowMs = performance.now();
    if (!force && nowMs - headerWeatherServerTimeSyncedAt < HEADER_WEATHER_TIME_SYNC_INTERVAL) {
      return;
    }

    const pending = (async () => {
      for (const source of getHeaderWeatherTimeSources()) {
        try {
          const sample = await withHeaderWeatherTimeout(fetchHeaderWeatherSourceTimeMs(source));
          if (headerWeatherServerTimeSyncPromise !== pending) return;
          const tickMs = performance.now();
          const targetMs = sample.timeMs + Math.max(0, tickMs - sample.tickMs);
          const currentMs = getHeaderWeatherNowMs();
          if (Math.abs(targetMs - (force ? Date.now() : currentMs)) <= HEADER_WEATHER_MAX_CLOCK_DRIFT_MS) {
            const snap = force || !headerWeatherServerClock;
            headerWeatherServerClock = { timeMs: snap ? targetMs : currentMs, tickMs,
              correctionMs: snap ? 0 : targetMs - currentMs };
            headerWeatherServerTimeSyncedAt = tickMs;
            return;
          }
        } catch {
          // Keep the last monotonic clock and try the next source silently.
        }
      }
    })();
    headerWeatherServerTimeSyncPromise = pending;
    try { await pending; }
    finally { if (headerWeatherServerTimeSyncPromise === pending) headerWeatherServerTimeSyncPromise = null; }
  }

  function formatHeaderWeatherLiveTime(timeZone, nowMs = getHeaderWeatherNowMs()) {
    try {
      return new window.Intl.DateTimeFormat('en-GB', {
        timeZone: timeZone || 'UTC',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(nowMs));
    } catch {
      return new window.Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(nowMs));
    }
  }

  function resolveHeaderWeatherDateLocale() {
    const lang = String(document.documentElement.lang || 'en')
      .trim()
      .toLowerCase()
      .split(/[-_]/)[0];

    if (lang === 'ru') {
      return 'ru-RU';
    }
    if (lang === 'uk') {
      return 'uk-UA';
    }
    if (lang === 'de') {
      return 'de-DE';
    }
    return 'en-GB';
  }

  function formatHeaderWeatherLiveWeekday(timeZone, weekdayStyle = 'long', nowMs = getHeaderWeatherNowMs()) {
    const locale = resolveHeaderWeatherDateLocale();
    try {
      const safeWeekdayStyle = ['narrow', 'short', 'long'].includes(weekdayStyle) ? weekdayStyle : 'short';
      const weekday = new window.Intl.DateTimeFormat(locale, {
        timeZone: timeZone || 'UTC',
        weekday: safeWeekdayStyle,
      }).format(new Date(nowMs));

      const cleanedWeekday = String(weekday || '')
        .replace(/[.,]+$/u, '')
        .trim();

      if (!cleanedWeekday) {
        return '';
      }

      return cleanedWeekday.charAt(0).toUpperCase() + cleanedWeekday.slice(1);
    } catch {
      return '';
    }
  }

  function buildHeaderWeatherMetaText(timeZone, regionLabel = '', nowMs = getHeaderWeatherNowMs()) {
    const liveTime = formatHeaderWeatherLiveTime(timeZone, nowMs);
    const liveWeekday = formatHeaderWeatherLiveWeekday(timeZone, 'long', nowMs);
    const region = String(regionLabel || '').trim();

    const chunks = [liveTime, liveWeekday, region].filter(Boolean);
    return chunks.join(' · ');
  }

  function getHeaderWeatherKnownWeekdayTokens(timeZone) {
    const locale = resolveHeaderWeatherDateLocale();
    const set = new Set();

    try {
      for (let dayOffset = -6; dayOffset <= 6; dayOffset += 1) {
        const date = new Date(getHeaderWeatherNowMs() + dayOffset * 86400000);
        ['short', 'long'].forEach(weekdayLength => {
          const weekday = new window.Intl.DateTimeFormat(locale, {
            timeZone: timeZone || 'UTC',
            weekday: weekdayLength,
          }).format(date);

          const normalized = String(weekday || '')
            .replace(/[.,]+$/u, '')
            .trim()
            .toLowerCase();

          if (normalized) {
            set.add(normalized);
          }
        });
      }
    } catch {
      // Keep an empty set when Intl/timeZone is unavailable.
    }

    return set;
  }

  function stripHeaderWeatherWeekdayTokens(text, timeZone) {
    const source = String(text || '').trim();
    if (!source) {
      return source;
    }

    const knownWeekdays = getHeaderWeatherKnownWeekdayTokens(timeZone);
    if (!knownWeekdays.size) {
      return source;
    }

    let result = source;
    const escapeRegExp = value => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Remove standalone weekday tokens regardless of separator style (· • , ; / - | space).
    knownWeekdays.forEach(token => {
      if (!token) {
        return;
      }

      const escaped = escapeRegExp(token);
      const tokenPattern = new RegExp(`(^|[\\s·•|,;:/-])${escaped}(?=\\.?($|[\\s·•|,;:/-]))`, 'giu');
      result = result.replace(tokenPattern, '$1');
    });

    // Normalize repeated separators/spaces after weekday removal.
    result = result
      .replace(/[\s]*[·•|][\s]*/g, ' · ')
      .replace(/[\s]*,[\s]*/g, ', ')
      .replace(/(?:\s*·\s*){2,}/g, ' · ')
      .replace(/\s{2,}/g, ' ')
      .replace(/^\s*[·•|,;:/-]+\s*/u, '')
      .replace(/\s*[·•|,;:/-]+\s*$/u, '')
      .trim();

    return result;
  }

  function rewriteHeaderWeatherTimeText(text, liveTime, timeZone) {
    if (!text || !liveTime) {
      return text;
    }

    const sanitizedText = stripHeaderWeatherWeekdayTokens(text, timeZone);

    if (/^\s*\d{1,2}:\d{2}/.test(sanitizedText)) {
      return sanitizedText.replace(/^\s*\d{1,2}:\d{2}/, liveTime);
    }

    return sanitizedText.replace(/\d{1,2}:\d{2}/, liveTime);
  }

  function syncHeaderWeatherLiveClock(host, nowMs = getHeaderWeatherNowMs()) {
    const root = host?.shadowRoot;
    if (!root) {
      return;
    }

    const timeZone = resolveHeaderWeatherTimeZone(host);
    const liveTime = formatHeaderWeatherLiveTime(timeZone, nowMs);
    const liveWeekday = formatHeaderWeatherLiveWeekday(timeZone, 'long', nowMs);
    const forcedRegionLabel = String(host?.dataset?.weatherRegionLabel || '').trim();
    const timeNodes = root.querySelectorAll(
      '.weather-header-card__meta, .weather-header-dropdown__hero-meta'
    );
    let refitPreview = false;

    timeNodes.forEach(node => {
      if (!node) {
        return;
      }

      if (node.matches?.('.weather-header-dropdown__hero-meta')) {
        if (isHeaderWeatherDropdownForecastSelected(host)) return;
        Array.from(node.childNodes).forEach(part => {
          if (part.nodeType !== 3 || !/\d{1,2}:\d{2}/.test(part.nodeValue || '')) return;
          const nextPart = rewriteHeaderWeatherTimeText(part.nodeValue, liveWeekday ? `${liveTime} · ${liveWeekday}` : liveTime, timeZone);
          if (nextPart !== part.nodeValue) part.nodeValue = nextPart;
        });
        return;
      }

      // The open mobile curtain covers the preview. Its clock and text
      // fitting run once when the panel releases the view again.
      if (host.hasAttribute?.('data-weather-curtain-open')) return;

      if (
        forcedRegionLabel &&
        (node.classList.contains('weather-header-card__meta') ||
          node.classList.contains('weather-header-dropdown__hero-meta'))
      ) {
        const nextForcedText = buildHeaderWeatherMetaText(timeZone, forcedRegionLabel, nowMs);
        if (nextForcedText !== node.textContent) {
          node.textContent = nextForcedText;
          refitPreview = true;
        }
        return;
      }

      const nextText = rewriteHeaderWeatherTimeText(
        node.textContent || '',
        liveWeekday ? `${liveTime} · ${liveWeekday}` : liveTime,
        timeZone
      );
      if (nextText && nextText !== node.textContent) {
        node.textContent = nextText;
        refitPreview = true;
      }
    });

    if (refitPreview) syncHeaderWeatherMetaWidthToEyebrow(host);
  }

  function shiftHeaderWeatherDate(dateString, dayOffset) {
    const date = new Date(`${dateString}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + dayOffset);
    return date.toISOString().slice(0, 10);
  }

  function clampHeaderWeatherValue(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function resolveHeaderWeatherOrbFixedLayout(kind, variant) {
    if (variant === 'preview') {
      return kind === 'moon' ? { ...HEADER_WEATHER_MOON_PREVIEW_LAYOUT } : { ...HEADER_WEATHER_SUN_PREVIEW_LAYOUT };
    }

    if (variant === 'dropdown') {
      return kind === 'moon' ? { ...HEADER_WEATHER_MOON_DROPDOWN_LAYOUT } : { ...HEADER_WEATHER_SUN_DROPDOWN_LAYOUT };
    }

    return null;
  }

  function getHeaderWeatherConditionPlainText(conditionEl) {
    if (!(conditionEl instanceof HTMLElement)) {
      return '';
    }

    const lineNodes = Array.from(
      conditionEl.querySelectorAll('.weather-header-card__condition-line, .weather-header-dropdown__condition-line')
    );
    if (lineNodes.length) {
      return lineNodes
        .map(line => (line.textContent || '').trim())
        .filter(Boolean)
        .join(' ');
    }

    return (conditionEl.innerText || conditionEl.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function getHeaderWeatherConditionText(host) {
    const conditionEl = host?.shadowRoot?.querySelector('.weather-header-card__condition');
    return getHeaderWeatherConditionPlainText(conditionEl).toLowerCase();
  }

  function buildHeaderWeatherConditionLineTexts(raw, langCode = (document.documentElement.lang || 'ru').toLowerCase()) {
    const normalized = String(raw || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!normalized) {
      return [];
    }

    const upper = normalized.toLocaleUpperCase(langCode);
    const words = upper.split(' ').filter(Boolean);
    if (words.length >= 2) {
      const splitAt = words.length === 2 ? 1 : Math.ceil(words.length / 2);
      const firstLine = words.slice(0, splitAt).join(' ');
      const secondLine = words.slice(splitAt).join(' ');
      return [firstLine, secondLine].filter(Boolean);
    }

    return [upper];
  }

  function applyHeaderWeatherConditionTypography(condition, rawText) {
    if (!(condition instanceof HTMLElement)) {
      return;
    }

    const langCode = (document.documentElement.lang || 'ru').toLowerCase();
    const raw =
      typeof rawText === 'string' && rawText.trim()
        ? rawText.replace(/\s+/g, ' ').trim()
        : getHeaderWeatherConditionPlainText(condition);
    const lines = buildHeaderWeatherConditionLineTexts(raw, langCode);
    if (!lines.length) {
      return;
    }

    const renderLine = (text, className) => {
      const line = document.createElement('span');
      line.className = className;
      line.textContent = text;
      return line;
    };

    const existingLines = Array.from(condition.children);
    const sameLines = condition.childNodes.length === lines.length && existingLines.length === lines.length &&
      existingLines.every((line, index) => line.classList.contains('weather-header-card__condition-line') &&
        line.textContent === lines[index]);
    if (!sameLines) condition.replaceChildren(...lines.map(text => renderLine(text, 'weather-header-card__condition-line')));

    const conditionFontSizePx = 12;
    const conditionLineHeightPx = Math.max(conditionFontSizePx + 1, Math.round(conditionFontSizePx * 1.2 * 100) / 100);

    condition.style.setProperty('display', 'flex', 'important');
    condition.style.setProperty('flex-direction', 'column', 'important');
    condition.style.setProperty('align-items', 'flex-end', 'important');
    condition.style.setProperty('justify-content', 'flex-start', 'important');
    condition.style.setProperty('gap', '0', 'important');
    condition.style.setProperty('font-size', `${conditionFontSizePx}px`, 'important');
    condition.style.setProperty('line-height', `${conditionLineHeightPx}px`, 'important');
    condition.style.setProperty('font-weight', '600', 'important');
    condition.style.setProperty('letter-spacing', '0', 'important');
    condition.style.setProperty('text-transform', 'none', 'important');
    condition.style.setProperty('white-space', 'normal', 'important');
    condition.style.setProperty('text-align', 'right', 'important');
    condition.style.setProperty('max-width', 'var(--header-weather-metrics-min-width, 9.5rem)', 'important');
    condition.style.setProperty('min-width', '0', 'important');
    condition.style.setProperty('min-height', '0', 'important');
    condition.style.setProperty('height', 'auto', 'important');
    condition.style.setProperty('flex', '0 0 auto', 'important');
    condition.style.setProperty('overflow', 'visible', 'important');
  }

  function applyHeaderWeatherDropdownConditionTypography(conditionNode, rawText) {
    if (!(conditionNode instanceof HTMLElement)) {
      return;
    }

    const langCode = (document.documentElement.lang || 'ru').toLowerCase();
    const raw =
      typeof rawText === 'string' && rawText.trim()
        ? rawText.replace(/\s+/g, ' ').trim()
        : getHeaderWeatherConditionPlainText(conditionNode);
    const lines = buildHeaderWeatherConditionLineTexts(raw, langCode);
    if (!lines.length) {
      return;
    }

    const renderLine = text => {
      const line = document.createElement('span');
      line.className = 'weather-header-dropdown__condition-line';
      line.textContent = text;
      return line;
    };

    const existingLines = Array.from(conditionNode.children);
    const sameLines = conditionNode.childNodes.length === lines.length && existingLines.length === lines.length &&
      existingLines.every((line, index) => line.classList.contains('weather-header-dropdown__condition-line') &&
        line.textContent === lines[index]);
    // The readings observer watches this subtree. Replacing identical lines
    // scheduled another readings pass every frame, including during scrolling.
    if (!sameLines) conditionNode.replaceChildren(...lines.map(renderLine));
    conditionNode.style.setProperty('display', 'flex', 'important');
    conditionNode.style.setProperty('flex-direction', 'column', 'important');
    conditionNode.style.setProperty('align-items', 'flex-start', 'important');
    conditionNode.style.setProperty('justify-content', 'flex-start', 'important');
    conditionNode.style.setProperty('gap', '2px', 'important');
    conditionNode.style.setProperty('margin', '0', 'important');
    conditionNode.style.removeProperty('padding');
    conditionNode.style.setProperty('text-align', 'left', 'important');
    conditionNode.style.setProperty('max-width', '100%', 'important');
    conditionNode.style.setProperty('white-space', 'normal', 'important');
  }

  function getHeaderWeatherConditionCode(host, weather) {
    if (weather === undefined) weather = host?.__weatherWidgetInstance?.getState?.()?.weather || host?.__weatherWidgetData;
    const conditionCode = getHeaderWeatherFiniteNumber(
      weather?.weatherMeta?.weatherCode ?? weather?.current?.condition?.code ??
        (weather?.current?.condition ? null : host?.__weatherCurrentMeta?.weatherCode ?? host?.dataset?.weatherCode)
    );
    return Number.isFinite(conditionCode) ? conditionCode : null;
  }

  function resolveHeaderWeatherConditionLabel(host) {
    const weather = host?.__weatherWidgetInstance?.getState?.()?.weather || host?.__weatherWidgetData;
    const conditionCode = getHeaderWeatherConditionCode(host, weather);
    if (conditionCode === null) {
      return '';
    }

    const lang = getHeaderWeatherPressureLang(host);
    const labels = {
      ru: {
        clear: 'Ясно',
        mainlyClear: 'Преимущественно ясно',
        partly: 'Переменная облачность',
        cloudy: 'Облачно',
        overcast: 'Пасмурно',
        fog: 'Туман',
        drizzle: 'Морось',
        rain: 'Дождь',
        showers: 'Ливни',
        snow: 'Снег',
        thunder: 'Гроза',
        hail: 'Гроза с градом',
      },
      uk: {
        clear: 'Ясно',
        mainlyClear: 'Переважно ясно',
        partly: 'Мінлива хмарність',
        cloudy: 'Хмарно',
        overcast: 'Похмуро',
        fog: 'Туман',
        drizzle: 'Мряка',
        rain: 'Дощ',
        showers: 'Зливи',
        snow: 'Сніг',
        thunder: 'Гроза',
        hail: 'Гроза з градом',
      },
      de: {
        clear: 'Klar',
        mainlyClear: 'Meist klar',
        partly: 'Teilweise bewölkt',
        cloudy: 'Bewölkt',
        overcast: 'Bedeckt',
        fog: 'Nebel',
        drizzle: 'Nieselregen',
        rain: 'Regen',
        showers: 'Regenschauer',
        snow: 'Schnee',
        thunder: 'Gewitter',
        hail: 'Gewitter mit Hagel',
      },
      en: {
        clear: 'Clear',
        mainlyClear: 'Mainly clear',
        partly: 'Partly cloudy',
        cloudy: 'Cloudy',
        overcast: 'Overcast',
        fog: 'Fog',
        drizzle: 'Drizzle',
        rain: 'Rain',
        showers: 'Rain showers',
        snow: 'Snow',
        thunder: 'Thunderstorm',
        hail: 'Thunderstorm with hail',
      },
    };

    const dict = labels[lang] || labels.ru;
    const profile = weather?.current?.condition?.skyProfile;
    if (profile === 'high' || profile === 'thin-high') {
      return { de: 'Hohe Wolken', en: 'High clouds', ru: 'Высокие облака', uk: 'Високі хмари' }[lang] || 'High clouds';
    }
    const wmoCode = conditionCode <= 99 ? conditionCode : null;
    const conditionText = String(weather?.current?.condition?.text || '').trim().toLowerCase();

    if (wmoCode !== null) {
      if (wmoCode === 0) return dict.clear;
      if (wmoCode === 1) return dict.mainlyClear;
      if (wmoCode === 2) return dict.partly;
      if (wmoCode === 3) return dict.overcast;
      if (wmoCode === 45 || wmoCode === 48) return dict.fog;
      if ([51, 53, 55, 56, 57].includes(wmoCode)) return dict.drizzle;
      if ([61, 63, 65, 66, 67].includes(wmoCode)) return dict.rain;
      if ([80, 81, 82].includes(wmoCode)) return dict.showers;
      if ([71, 73, 75, 77, 85, 86].includes(wmoCode)) return dict.snow;
      if ([96, 99].includes(wmoCode)) return dict.hail;
      if ([95, 97].includes(wmoCode)) return dict.thunder;
      return dict.cloudy;
    }

    // WMO codes have already been handled above. These are WeatherAPI codes.
    if (conditionCode === 1273 || conditionCode === 1276) {
      return /hail|hagel|град/i.test(getHeaderWeatherConditionText(host)) ? dict.hail : dict.thunder;
    }
    if (conditionCode === 1210) return dict.snow;
    if (conditionCode === 1240) return dict.showers;
    if ([1153, 1183].includes(conditionCode)) return dict.rain;
    if (conditionCode === 1030) return dict.fog;
    if (conditionCode === 1009) return dict.overcast;
    if (conditionCode === 1006) return dict.cloudy;
    if (conditionCode === 1003) return dict.partly;
    if (conditionCode === 1000 && /^(mainly clear|mostly clear|fair)$/.test(conditionText)) return dict.mainlyClear;
    return dict.clear;
  }

  function getHeaderWeatherReadingCopy(host) {
    const lang = getHeaderWeatherPressureLang(host);
    const copyByLang = {
      ru: { feels: 'Ощущается', wind: 'Ветер', humidity: 'Влажность', updated: 'Обновлено' },
      uk: { feels: 'Відчувається', wind: 'Вітер', humidity: 'Вологість', updated: 'Оновлено' },
      de: { feels: 'Gefühlt', wind: 'Wind', humidity: 'Luftfeuchte', updated: 'Aktualisiert' },
      en: { feels: 'Apparent temp', wind: 'Wind', humidity: 'Humidity', updated: 'Updated' },
    };

    return copyByLang[lang] || copyByLang.ru;
  }

  function parseHeaderWeatherNumericToken(text) {
    const normalized = String(text || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const match = normalized.match(/(-?\d{1,3}(?:[.,]\d+)?)/);
    if (!match) {
      return null;
    }

    const value = Number(match[1].replace(',', '.'));
    return Number.isFinite(value) ? value : null;
  }

  function getHeaderWeatherFiniteNumber(value) {
    if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
      return null;
    }
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function getHeaderWeatherTimestampMs(value) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) {
      return number < 10000000000 ? number * 1000 : number;
    }

    const parsed = Date.parse(String(value || ''));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function isHeaderWeatherCurrentMetaFresh(meta) {
    if (!meta) {
      return false;
    }

    const now = getHeaderWeatherNowMs();
    const time = getHeaderWeatherTimestampMs(meta.observedAt ?? meta.validAt ?? meta.time);
    return time !== null && time <= now + 60 * 1000 && now - time <= HEADER_WEATHER_CURRENT_META_MAX_AGE;
  }

  function convertHeaderWeatherHpaToMmHg(value) {
    const hpa = getHeaderWeatherFiniteNumber(value);
    return hpa !== null && hpa > 0 ? Math.round(hpa * 0.750061683) : null;
  }

  function normalizeHeaderWeatherHumidityValue(value) {
    if (value == null || typeof value === 'boolean') return null;
    if (typeof value === 'string') {
      const match = value.match(/(\d{1,3})\s*%/);
      if (!match) {
        return null;
      }
      const humidity = Number(match[1]);
      if (!Number.isFinite(humidity) || humidity < 0 || humidity > 100) {
        return null;
      }
      return `${Math.round(humidity)}%`;
    }

    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue < 0 || numericValue > 100) {
      return null;
    }

    return `${Math.round(numericValue)}%`;
  }

  function getHeaderWeatherReadingsLocationKey(host) {
    const label = getHeaderWeatherLocationLabel(host);
    const coords = parseHeaderWeatherCoordinates(label);
    if (coords) {
      return `${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`;
    }
    return label.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  }

  function resetHeaderWeatherReadingsState(host) {
    if (!host) {
      return;
    }

    delete host.__weatherHumidityValue;
    delete host.__weatherPressureMmHg;
    delete host.__weatherPressureValue;
    delete host.__weatherReadingsSnapshot;
    delete host.__weatherReadingsCache;
    host.__weatherReadingsCacheLoaded = false;
  }

  function readHeaderWeatherReadingsCache(host) {
    if (!host) {
      return null;
    }

    const locationKey = getHeaderWeatherReadingsLocationKey(host);
    if (!locationKey) return null;
    const matchesLocation = cache => cache?.location === locationKey &&
      cache.updatedAt <= Date.now() && cache.expiresAt > Date.now() &&
      cache.expiresAt <= cache.updatedAt + HEADER_WEATHER_READINGS_CACHE_TTL;

    if (host.__weatherReadingsCacheLoaded) {
      return matchesLocation(host.__weatherReadingsCache) ? host.__weatherReadingsCache : null;
    }

    host.__weatherReadingsCacheLoaded = true;

    try {
      const raw = localStorage.getItem(HEADER_WEATHER_READINGS_STORAGE_KEY);
      if (!raw) {
        return null;
      }

      const payload = JSON.parse(raw);
      const expiresAt = Number(payload?.expiresAt);
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        localStorage.removeItem(HEADER_WEATHER_READINGS_STORAGE_KEY);
        return null;
      }

      host.__weatherReadingsCache = {
        location: typeof payload?.location === 'string' ? payload.location : '',
        humidity: normalizeHeaderWeatherHumidityValue(payload?.humidity),
        pressureMmHg:
          Number.isFinite(Number(payload?.pressureMmHg)) && Number(payload.pressureMmHg) > 0
            ? Math.round(Number(payload.pressureMmHg))
            : null,
        updatedAt: Number(payload.updatedAt), expiresAt,
      };

      return matchesLocation(host.__weatherReadingsCache) ? host.__weatherReadingsCache : null;
    } catch {
      return null;
    }
  }

  function writeHeaderWeatherReadingsCache(host, nextValues) {
    if (
      !host ||
      !nextValues ||
      typeof nextValues !== 'object' ||
      host.dataset?.weatherManualLocation === 'true'
    ) {
      return;
    }

    // Persist the committed observation once. A layout pass is never a new sample.
    const state = host.__weatherWidgetInstance?.getState?.();
    const location = getHeaderWeatherReadingsLocationKey(host);
    const updatedAt = Number(state?.lastUpdatedAt);
    if (!location || !state?.weather?.current || state.weather.stale || !isHeaderWeatherCoordinateSelectionApplied(host) ||
        !Number.isFinite(updatedAt) || updatedAt <= 0 || updatedAt > Date.now() ||
        updatedAt + HEADER_WEATHER_READINGS_CACHE_TTL <= Date.now()) return;
    if (host.__weatherReadingsCache?.location === location && host.__weatherReadingsCache.updatedAt === updatedAt) return;
    const payload = {
      location, updatedAt, expiresAt: updatedAt + HEADER_WEATHER_READINGS_CACHE_TTL,
      humidity: normalizeHeaderWeatherHumidityValue(nextValues.humidity),
      pressureMmHg: nextValues.pressureMmHg ?? null,
    };

    host.__weatherReadingsCacheLoaded = true;
    host.__weatherReadingsCache = payload;

    try {
      localStorage.setItem(HEADER_WEATHER_READINGS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage failures (private mode / quota).
    }
  }

  function hydrateHeaderWeatherReadingsFromCache(host) {
    if (!host) return null;
    const weather = host.__weatherWidgetInstance?.getState?.()?.weather || host.__weatherWidgetData;
    const current = weather?.current;
    let metrics = null;
    if (current) {
      // Neither a previous location nor a DOM value can fill an absent field.
      const meta = weather.weatherMeta;
      const humidity = getHeaderWeatherFiniteNumber(meta?.humidity) ?? getHeaderWeatherFiniteNumber(current.humidity);
      const pressure = getHeaderWeatherFiniteNumber(meta?.pressureMmHg);
      metrics = !weather.stale && isHeaderWeatherCoordinateSelectionApplied(host) ? {
        humidity: normalizeHeaderWeatherHumidityValue(humidity),
        pressureMmHg: pressure > 0 ? Math.round(pressure) :
          convertHeaderWeatherHpaToMmHg(meta?.surfacePressure) || convertHeaderWeatherHpaToMmHg(meta?.pressureMsl) ||
          convertHeaderWeatherHpaToMmHg(current.pressure_mb),
      } : {};
    } else if (host.dataset?.weatherManualLocation !== 'true') {
      metrics = readHeaderWeatherReadingsCache(host);
    }
    host.__weatherHumidityValue = metrics?.humidity ?? null;
    host.__weatherPressureMmHg = metrics?.pressureMmHg ?? null;
    host.__weatherPressureValue = metrics?.pressureMmHg ? formatHeaderWeatherPressureValue(host, metrics.pressureMmHg) : null;
    return metrics;
  }

  function getHeaderWeatherObservationTime(host, meta) {
    const instance = host?.__weatherWidgetInstance;
    return instance?.observationTime?.(meta
      ? { weatherMeta: meta, location: { tz_id: resolveHeaderWeatherTimeZone(host) } }
      : instance.getState?.()?.weather || host.__weatherWidgetData, getHeaderWeatherPressureLang(host)) || '';
  }

  function extractHeaderWeatherReadingsFromHost(host) {
    const root = host?.shadowRoot;
    if (!root) {
      return null;
    }

    const current = host.__weatherWidgetInstance?.getState?.()?.weather?.current || host.__weatherWidgetData?.current;
    const visibility = getHeaderWeatherFiniteNumber(current?.vis_km);
    const gusts = getHeaderWeatherFiniteNumber(current?.gust_kph);
    const tempNode = root.querySelector('.weather-header-card__temperature-value');
    const temp = parseHeaderWeatherNumericToken(tempNode?.textContent);
    const condition = getHeaderWeatherConditionPlainText(root.querySelector('.weather-header-card__condition'));
    const meta = getHeaderWeatherObservationTime(host);
    const chipNodes = Array.from(root.querySelectorAll('.weather-header-card__chip'));
    const findChip = pattern => chipNodes.find(chip => pattern.test((chip.textContent || '').replace(/\s+/g, ' ')));

    const feelsChip = findChip(/gef|ощущ|feels|відчува|apparent/i);
    const windChip = findChip(/wind|ветер|вітер/i);
    const humidityChip = findChip(/humid|влаж|feucht|волог|umid|humedad/i);
    const pressureChip = findChip(/pressure|давлен|тиск|druck|presion/i);

    const feelsValue = parseHeaderWeatherNumericToken(
      feelsChip?.querySelector('strong')?.textContent || feelsChip?.textContent
    );
    const windText = (windChip?.textContent || '').replace(/\s+/g, ' ').trim();
    const windMatch = windText.match(/(-?\d{1,3}(?:[.,]\d+)?)\s*(km\/h|км\/ч|mph)?/i);
    const humidityMatch = (humidityChip?.textContent || '').match(/(\d{1,3})\s*%/);
    const pressureValueText =
      pressureChip?.querySelector(':scope > span:last-child')?.textContent || pressureChip?.textContent || '';
    const pressureToken = parseHeaderWeatherNumericToken(pressureValueText);

    if (temp === null && !condition && feelsValue === null && !windMatch && !humidityMatch) {
      return null;
    }

    return {
      temp: temp === null ? null : Math.round(temp),
      condition,
      meta,
      feels: feelsValue === null ? null : formatHeaderWeatherCelsiusText(feelsValue),
      wind: windMatch ? `${Math.round(Number(windMatch[1].replace(',', '.')))} ${windMatch[2] || 'km/h'}` : null,
      humidity: humidityMatch ? `${humidityMatch[1]}%` : null,
      visibility: formatHeaderWeatherVisibility(host, visibility === null ? null : visibility * 1000),
      gusts: gusts !== null && gusts >= 0 ? `${Math.round(gusts)} km/h` : null,
      pressure:
        pressureToken === null || !Number.isFinite(pressureToken) || Math.abs(pressureToken) <= 0
          ? null
          : formatHeaderWeatherPressureValue(host, Math.abs(pressureToken)),
      source: 'widget-preview',
    };
  }

  function buildHeaderWeatherReadingsFromMeta(host, meta = host?.__weatherCurrentMeta) {
    if (!meta) {
      return null;
    }

    const temp = getHeaderWeatherFiniteNumber(meta.temperature);
    const feels = getHeaderWeatherFiniteNumber(meta.apparentTemperature);
    const wind = getHeaderWeatherFiniteNumber(meta.windSpeedKph);
    const visibility = getHeaderWeatherFiniteNumber(meta.visibilityMeters);
    const gusts = getHeaderWeatherFiniteNumber(meta.gustKph);
    const humidityRaw = getHeaderWeatherFiniteNumber(meta.humidity);
    const humidity = humidityRaw !== null && humidityRaw >= 0 && humidityRaw <= 100 ? humidityRaw : null;
    const pressureMmHg =
      getHeaderWeatherFiniteNumber(meta.pressureMmHg) > 0
        ? Math.round(Number(meta.pressureMmHg))
        : convertHeaderWeatherHpaToMmHg(meta.surfacePressure) || convertHeaderWeatherHpaToMmHg(meta.pressureMsl);

    const condition = resolveHeaderWeatherConditionLabel(host);
    if (
      !Number.isFinite(temp) &&
      !condition &&
      !Number.isFinite(feels) &&
      !Number.isFinite(wind) &&
      !Number.isFinite(humidity)
    ) {
      return null;
    }

    return {
      temp: Number.isFinite(temp) ? Math.round(temp) : null,
      condition: condition || '',
      meta: getHeaderWeatherObservationTime(host, meta),
      feels: Number.isFinite(feels) ? formatHeaderWeatherCelsiusText(feels) : null,
      wind: Number.isFinite(wind) ? `${Math.round(wind)} km/h` : null,
      humidity: Number.isFinite(humidity) ? `${Math.round(humidity)}%` : null,
      visibility: formatHeaderWeatherVisibility(host, visibility),
      gusts: gusts !== null && gusts >= 0 ? `${Math.round(gusts)} km/h` : null,
      pressure: pressureMmHg === null ? null : formatHeaderWeatherPressureValue(host, pressureMmHg),
      source: meta.source || 'weather-provider-meta',
    };
  }

  function formatHeaderWeatherVisibility(host, metres) {
    if (!Number.isFinite(metres) || metres < 0) return null;
    if (metres >= 1000) return Math.round(metres / 1000) + ' km';
    const lang = getHeaderWeatherPressureLang(host);
    return Math.round(metres) + (lang === 'ru' || lang === 'uk' ? ' м' : ' m');
  }

  function resolveHeaderWeatherReadings(host) {
    const metrics = hydrateHeaderWeatherReadingsFromCache(host);

    const manualLocation = isHeaderWeatherTextManualLocation(host);
    const widgetReadings = extractHeaderWeatherReadingsFromHost(host);
    const weather = host?.__weatherWidgetInstance?.getState?.()?.weather || host?.__weatherWidgetData;
    const observation = weather?.weatherMeta ?? (weather?.current?.condition ? null : host?.__weatherCurrentMeta);
    const apiReadings = manualLocation ? null : buildHeaderWeatherReadingsFromMeta(host, observation);
    const apiReadingsAreFresh = apiReadings && isHeaderWeatherCurrentMetaFresh(observation);
    const resolvedReadings = apiReadingsAreFresh
      ? {
          ...widgetReadings,
          ...apiReadings,
          temp: apiReadings.temp ?? widgetReadings?.temp ?? null,
          condition: apiReadings.condition || widgetReadings?.condition || '',
          feels: apiReadings.feels ?? widgetReadings?.feels ?? null,
          wind: apiReadings.wind ?? widgetReadings?.wind ?? null,
          humidity: apiReadings.humidity ?? widgetReadings?.humidity ?? null,
          pressure: apiReadings.pressure ?? widgetReadings?.pressure ?? null,
          visibility: apiReadings.visibility ?? widgetReadings?.visibility ?? null,
          gusts: apiReadings.gusts ?? widgetReadings?.gusts ?? null,
        }
      : widgetReadings
        ? {
            ...widgetReadings,
            temp: widgetReadings.temp ?? apiReadings?.temp ?? null,
            condition: widgetReadings.condition || apiReadings?.condition || '',
            feels: widgetReadings.feels || apiReadings?.feels || null,
            wind: widgetReadings.wind || apiReadings?.wind || null,
            pressure: widgetReadings.pressure || apiReadings?.pressure || null,
            humidity: widgetReadings.humidity || apiReadings?.humidity || null,
            visibility: widgetReadings.visibility ?? apiReadings?.visibility ?? null,
            gusts: widgetReadings.gusts ?? apiReadings?.gusts ?? null,
          }
        : apiReadings;

    if (!resolvedReadings) {
      return null;
    }

    if (weather?.current && metrics) {
      resolvedReadings.humidity = metrics.humidity ?? null;
      resolvedReadings.pressure = metrics.pressureMmHg ? formatHeaderWeatherPressureValue(host, metrics.pressureMmHg) : null;
    }

    return resolvedReadings;
  }

  function updateHeaderWeatherTextParts(node, parts) {
    const textNodes = Array.from(node?.childNodes || []);
    if (!textNodes.length || textNodes.some(part => part.nodeType !== 3)) return false;
    const values = textNodes.length === parts.length ? parts : textNodes.length === 1 ? [parts.join('')] : null;
    if (!values) return false;
    let changed = false;
    textNodes.forEach((part, index) => {
      if (part.nodeValue !== values[index]) {
        part.nodeValue = values[index];
        changed = true;
      }
    });
    return changed;
  }

  function isHeaderWeatherDropdownForecastSelected(host) {
    const root = host?.shadowRoot;
    const active = root?.querySelector('.weather-header-dropdown__forecast-pill.is-active');
    return Boolean(
      active?.dataset?.forecastDate && !active.disabled ||
      root?.querySelector('.weather-hour-ruler__hour[aria-pressed="true"]')
    );
  }

  function applyHeaderWeatherDropdownReadings(host, readings) {
    const root = host?.shadowRoot;
    if (!root || !readings || isHeaderWeatherDropdownForecastSelected(host)) {
      return false;
    }

    const copy = getHeaderWeatherReadingCopy(host);
    let changed = false;

    const heroTempValue = root.querySelector('.weather-header-dropdown__hero-temp span');
    if (
      heroTempValue &&
      readings.temp !== null &&
      Number(readings.temp) !== parseHeaderWeatherNumericToken(heroTempValue.textContent)
    ) {
      heroTempValue.textContent = String(readings.temp);
      changed = true;
    }

    const conditionNode = root.querySelector('.weather-header-dropdown__hero-copy strong');
    const nextConditionText = (readings.condition || '').replace(/\s+/g, ' ').trim();
    if (conditionNode instanceof HTMLElement && nextConditionText) {
      const currentConditionText = getHeaderWeatherConditionPlainText(conditionNode);
      if (currentConditionText !== nextConditionText) {
        applyHeaderWeatherDropdownConditionTypography(conditionNode, nextConditionText);
        changed = true;
      }
    }

    const updatedNode = root.querySelector('.weather-header-dropdown__hero-copy > span');
    if (updatedNode) {
      if (updatedNode.hidden !== !readings.meta) {
        updatedNode.hidden = !readings.meta;
        changed = true;
      }
      if (readings.meta) {
        const widget = host.__weatherWidgetInstance;
        const weather = widget?.getState?.()?.weather || host.__weatherWidgetData;
        const label = widget?.observationLabel?.(weather, getHeaderWeatherPressureLang(host), copy.updated,
          getHeaderWeatherNowMs()) || copy.updated;
        changed = updateHeaderWeatherTextParts(updatedNode, [label, ':', ' ', readings.meta]) || changed;
      }
    }

    const dropdownChips = Array.from(root.querySelectorAll('.weather-header-dropdown__hero-chips > span'));
    const applyChip = (pattern, value, label) => {
      const chip = dropdownChips.find(node => pattern.test(node.textContent || ''));
      if (!chip || chip.querySelector('[data-weather-wind-compass]')) {
        return;
      }

      if (!value) {
        if (label === copy.humidity && /\d/.test(chip.textContent || '')) {
          changed = updateHeaderWeatherTextParts(chip, [label, ': ', '—', '']) || changed;
        }
        return;
      }
      const valueParts = String(value).match(/^(-?\d+(?:[.,]\d+)?)(.*)$/u);
      if (!valueParts) return;
      changed = updateHeaderWeatherTextParts(chip, [label, ': ', valueParts[1], valueParts[2]]) || changed;
    };

    applyChip(/gef|ощущ|feels|відчува|apparent/i, readings.feels, copy.feels);
    applyChip(/wind|ветер|вітер/i, readings.wind, copy.wind);
    applyChip(/humid|влаж|feucht|волог|umid|humedad/i, readings.humidity, copy.humidity);

    const detailValues = [
      [/gef|ощущ|feels|відчува|apparent/i, readings.feels],
      [/wind|ветер|вітер/i, readings.wind],
      [/humid|влаж|feucht|волог|umid|humedad/i, readings.humidity],
      [/visibility|видим|sicht/i, readings.visibility],
      [/pressure|давлен|тиск|druck|presion/i, readings.pressure],
      [/gust|порыв|порив|bö|boe/i, readings.gusts],
    ];
    root.querySelectorAll('.weather-header-dropdown__detail-card').forEach(card => {
      const label = card.querySelector('span')?.textContent || '';
      const valueNode = card.querySelector('strong');
      const value = detailValues.find(([pattern]) => pattern.test(label))?.[1] ||
        (/humid|влаж|feucht|волог|pressure|давлен|тиск|druck/i.test(label) && /\d/.test(valueNode?.textContent || '') ? '—' : null);
      if (value && valueNode && !valueNode.querySelector('[data-weather-wind-compass]') && valueNode.textContent?.trim() !== value) {
        valueNode.textContent = value;
        changed = true;
      }
    });

    return changed;
  }

  function applyHeaderWeatherPreviewReadings(host, readings) {
    const root = host?.shadowRoot;
    if (!root || !readings) {
      return false;
    }

    let changed = false;
    const temperature = getHeaderWeatherFiniteNumber(readings.temp);
    if (temperature !== null) {
      const nextTemperature = String(Math.round(temperature));
      root.querySelectorAll('.weather-header-card__temperature-value').forEach(node => {
        if (!(node instanceof HTMLElement)) {
          return;
        }

        if ((node.textContent || '').trim() !== nextTemperature) {
          node.textContent = nextTemperature;
          changed = true;
        }
      });
    }

    const conditionNode = root.querySelector('.weather-header-card__condition');
    const nextConditionText = (readings.condition || '').replace(/\s+/g, ' ').trim();
    if (conditionNode instanceof HTMLElement && nextConditionText) {
      const currentConditionText = getHeaderWeatherConditionPlainText(conditionNode);
      if (currentConditionText.toLocaleUpperCase() !== nextConditionText.toLocaleUpperCase()) {
        applyHeaderWeatherConditionTypography(conditionNode, nextConditionText);
        changed = true;
      }
    }

    return changed;
  }

  function syncHeaderWeatherUnifiedReadings(host) {
    if (!host?.shadowRoot || !isHeaderWeatherCoordinateSelectionApplied(host)) {
      return;
    }

    const readings = resolveHeaderWeatherReadings(host);
    if (!readings) {
      return;
    }

    host.__weatherReadingsSnapshot = readings;
    applyHeaderWeatherDropdownReadings(host, readings);
    applyHeaderWeatherPreviewReadings(host, readings);
    syncHeaderWeatherAttribution(host);
    const dropdownConditionNode = host.shadowRoot?.querySelector('.weather-header-dropdown__hero-copy strong');
    if (dropdownConditionNode instanceof HTMLElement && readings.condition && !isHeaderWeatherDropdownForecastSelected(host)) {
      applyHeaderWeatherDropdownConditionTypography(dropdownConditionNode, readings.condition);
    }
    normalizeHeaderWeatherCelsiusUnits(host);
    applyHeaderWeatherTextReadability(host, host.__weatherOrbAtmosphere || null);

    if (Number.isFinite(readings.temp)) {
      host.dataset.weatherTemp = String(readings.temp);
    }
    if (readings.condition) {
      host.dataset.weatherCondition = readings.condition;
    }
    const pressureMmHg = readings.pressure ? parseHeaderWeatherNumericToken(readings.pressure) : null;
    host.__weatherHumidityValue = readings.humidity ?? null;
    host.__weatherPressureMmHg = pressureMmHg > 0 ? pressureMmHg : null;
    host.__weatherPressureValue = host.__weatherPressureMmHg ? readings.pressure : null;
    writeHeaderWeatherReadingsCache(host, {
      humidity: host.__weatherHumidityValue, pressureMmHg: host.__weatherPressureMmHg,
    });
    refreshHeaderWeatherPreviewValues(host);
  }

  function scheduleHeaderWeatherReadingsSync(host) {
    // The callback reads the latest DOM. Mutations before it runs are
    // already included, so they don't need a second style/layout pass.
    if (!host || host.__weatherReadingsSyncFrameScheduled) return;
    host.__weatherReadingsSyncFrameScheduled = true;
    window.requestAnimationFrame(() => {
      host.__weatherReadingsSyncFrameScheduled = false;
      if (host.isConnected !== false) syncHeaderWeatherUnifiedReadings(host);
    });
  }

  function bindHeaderWeatherReadingsObserver(host) {
    if (!host?.shadowRoot || host.__weatherReadingsObserver) {
      return;
    }

    const observer = new MutationObserver(mutations => {
      const shouldSync = mutations.some(mutation => {
        if (mutation.type === 'characterData') {
          return true;
        }

        if (mutation.type !== 'childList') {
          return false;
        }

        const target = mutation.target;
        return (
          target instanceof Element &&
          (target.matches?.(
            '.weather-header-card__temperature, .weather-header-card__condition, .weather-header-card__meta, .weather-header-card__chips, .weather-header-dropdown__hero-temp, .weather-header-dropdown__hero-copy, .weather-header-dropdown__hero-chips'
          ) ||
            target.closest?.(
              '.weather-header-card__temperature, .weather-header-card__condition, .weather-header-card__meta, .weather-header-card__chips, .weather-header-dropdown__hero-temp, .weather-header-dropdown__hero-copy, .weather-header-dropdown__hero-chips'
            ))
        );
      });

      if (shouldSync) {
        scheduleHeaderWeatherReadingsSync(host);
      }
    });

    observer.observe(host.shadowRoot, {
      subtree: true,
      childList: true,
      characterData: true,
    });

    host.__weatherReadingsObserver = observer;
  }

  function getHeaderWeatherPressureLang(host) {
    return normalizeLangCode(
      host?.__weatherLocale || host?.dataset?.weatherLocale || document.documentElement.lang || 'ru'
    );
  }

  function applyHeaderWeatherPressureCopy(host) {
    if (!host?.shadowRoot || getHeaderWeatherPressureLang(host) !== 'uk') return;
    host.shadowRoot.querySelectorAll('.weather-header-dropdown__detail-card > span:first-child').forEach(label => {
      if (label.textContent?.trim().toLowerCase() === 'тиск') {
        label.textContent = 'Атмосферний тиск';
        label.style.setProperty('overflow-wrap', 'anywhere');
        label.style.setProperty('hyphens', 'auto');
      }
    });
  }

  function getHeaderWeatherPressureUnitText(host) {
    const lang = getHeaderWeatherPressureLang(host);
    const unitByLang = {
      ru: 'мм рт. ст.',
      uk: 'мм рт. ст.',
      de: 'mmHg',
      en: 'mmHg',
    };

    return unitByLang[lang] || unitByLang.ru;
  }

  /** Main preview temperature value (e.g. "20") — aligned to reference preview composition. */
  const HEADER_WEATHER_TEMP_VALUE_SIZE_PX = 34;

  /** °C suffix scale — compact superscript look that matches the reference crop. */
  const HEADER_WEATHER_CELSIUS_UNIT_FONT_EM = 0.46;
  /** Fine-tuned upward nudge: keep °C near the upper-right corner, but not above it. */
  const HEADER_WEATHER_CELSIUS_UNIT_BASELINE_OFFSET_EM = -0.92;
  /** Subtle right shift so °C sits to the upper-right of the digit, not directly above it. */
  const HEADER_WEATHER_CELSIUS_UNIT_RIGHT_SHIFT_EM = 0.03;
  /** Prevent feels-like unit from becoming unreadably tiny in ultra-compact fallback layouts. */
  const HEADER_WEATHER_CELSIUS_FEELS_UNIT_MIN_PX = 4.8;

  /** Canonical Celsius suffix on site: number immediately followed by U+00B0 + Latin C — e.g. "19°C". */
  const HEADER_WEATHER_CELSIUS_SUFFIX = '\u00b0C';

  function stampHeaderWeatherCelsiusUnitTypography(unitNode) {
    if (!(unitNode instanceof HTMLElement)) {
      return;
    }

    unitNode.style.setProperty('display', 'inline-block', 'important');
    unitNode.style.setProperty('font-size', `${HEADER_WEATHER_CELSIUS_UNIT_FONT_EM}em`, 'important');
    unitNode.style.setProperty('line-height', '1', 'important');
    unitNode.style.setProperty('letter-spacing', '0', 'important');
    unitNode.style.setProperty('transform', 'none', 'important');
    unitNode.style.setProperty('margin', '0', 'important');
    unitNode.style.setProperty('padding', '0', 'important');
    unitNode.style.setProperty('opacity', '0.9', 'important');
    unitNode.style.setProperty('white-space', 'nowrap', 'important');
    unitNode.style.setProperty('vertical-align', 'baseline', 'important');

    if (unitNode.classList.contains('weather-header-card__feels-temp-unit')) {
      const parentFontSize = parseFloat(getComputedStyle(unitNode.parentElement || unitNode).fontSize || '0');
      const targetSizePx = parentFontSize * HEADER_WEATHER_CELSIUS_UNIT_FONT_EM;
      if (
        Number.isFinite(targetSizePx) &&
        targetSizePx > 0 &&
        targetSizePx < HEADER_WEATHER_CELSIUS_FEELS_UNIT_MIN_PX
      ) {
        unitNode.style.setProperty('font-size', `${HEADER_WEATHER_CELSIUS_FEELS_UNIT_MIN_PX}px`, 'important');
      }
    }
  }

  function syncHeaderWeatherCelsiusUnitTopToDigit(unitNode, numberNode) {
    if (!(unitNode instanceof HTMLElement) || !(numberNode instanceof HTMLElement)) {
      return;
    }

    stampHeaderWeatherCelsiusUnitTypography(unitNode);
    numberNode.style.setProperty('display', 'inline-block', 'important');
    numberNode.style.setProperty('line-height', '1', 'important');
    numberNode.style.setProperty('vertical-align', 'baseline', 'important');
    unitNode.style.setProperty('vertical-align', 'baseline', 'important');

    const offsetEm = HEADER_WEATHER_CELSIUS_UNIT_BASELINE_OFFSET_EM;
    const rightShiftEm = HEADER_WEATHER_CELSIUS_UNIT_RIGHT_SHIFT_EM;
    unitNode.style.setProperty(
      'transform',
      offsetEm || rightShiftEm ? `translate(${rightShiftEm}em, ${offsetEm}em)` : 'none',
      'important'
    );

    const digitRect = numberNode.getBoundingClientRect();
    const unitRect = unitNode.getBoundingClientRect();
    if (!digitRect.height || !unitRect.height) {
      return;
    }

    const maxUnitTopPx = Math.round(digitRect.top + 1.2);
    if (unitRect.top < maxUnitTopPx - 0.5) {
      const downPx = Math.round((maxUnitTopPx - unitRect.top) * 10) / 10;
      unitNode.style.setProperty(
        'transform',
        offsetEm || rightShiftEm
          ? `translate(${rightShiftEm}em, ${offsetEm}em) translateY(${downPx}px)`
          : `translateY(${downPx}px)`,
        'important'
      );
    }
  }

  function isHeaderWeatherCelsiusUnitText(text) {
    return /(?:°|\u00b0)\s*C/i.test(String(text || '').trim());
  }

  /** Feels-like secondary temp (18/19) — 1px smaller than scaled main reference. */
  const HEADER_WEATHER_FEELS_TEMP_SHRINK_PX = 1;
  const HEADER_WEATHER_FEELS_TEMP_LETTER_SPACING_EM = 0.04;
  const HEADER_WEATHER_FEELS_MUTED_COLOR = 'rgb(255 246 228 / 0.55)';
  const HEADER_WEATHER_FEELS_LABEL_FONT_SIZE_PX = 6.2;
  const HEADER_WEATHER_FEELS_LABEL_LETTER_SPACING_PX = 1;

  /**
   * Reference preset for the compact block:
   * 1) the block right edge follows the "Your geolocation" eyebrow text, never the city name
   * 2) "ОЩУЩАЕТСЯ" and "КАК" keep the same left anchor inside the block
   * 3) "28°C" stays pinned right in the same row
   * Keep this object as a single customization point for future tuning.
   */
  const HEADER_WEATHER_FEELS_REFERENCE_PRESET = Object.freeze({
    id: 'reference-v1',
    rowLayout: 'inline-tight',
    compactAnchorOffsetPx: 3,
    desktopAnchorOffsetPx: 1,
    rowGapPx: 2,
    // RU is the visual reference for all locales.
    baselineNudgePx: 0.8,
    minInlineGapPx: 4,
  });

  function fitHeaderWeatherInlineTextWidth(node, maxWidthPx, minFontSizePx = 3.8) {
    if (!(node instanceof HTMLElement) || !Number.isFinite(maxWidthPx) || maxWidthPx <= 0) {
      return;
    }

    const computed = window.getComputedStyle(node);
    let fontSize = Number.parseFloat(computed.fontSize) || 0;
    let lineHeight = Number.parseFloat(computed.lineHeight) || 0;
    let letterSpacing = Number.parseFloat(computed.letterSpacing) || 0;
    let guard = 0;

    while (guard < 20 && node.getBoundingClientRect().width > maxWidthPx + 0.5 && fontSize > minFontSizePx) {
      fontSize = Number(Math.max(minFontSizePx, fontSize - 0.2).toFixed(2));
      lineHeight = Number(Math.max(minFontSizePx + 0.2, lineHeight - 0.2).toFixed(2));
      letterSpacing = Number(Math.max(0, letterSpacing - 0.02).toFixed(3));
      node.style.setProperty('font-size', `${fontSize}px`, 'important');
      node.style.setProperty('line-height', `${lineHeight}px`, 'important');
      node.style.setProperty('letter-spacing', `${letterSpacing}px`, 'important');
      guard += 1;
    }
  }

  function applyHeaderWeatherFeelsReferencePresetLayout({ feelsLikeChip, valueEl, labelBox, lang }) {
    if (!(feelsLikeChip instanceof HTMLElement) || !(valueEl instanceof HTMLElement) || !labelBox?.width) {
      return;
    }

    const langCode = normalizeLangCode(lang || document.documentElement.lang || 'ru');
    const baselineWidthPx = 52.5 + HEADER_WEATHER_FEELS_REFERENCE_PRESET.baselineNudgePx;
    const prefixNode = valueEl.querySelector('.weather-header-card__feels-prefix');
    const tempNode = valueEl.querySelector('.weather-header-card__feels-temp');
    const prefixWidthPx =
      (prefixNode instanceof HTMLElement && (prefixNode.getBoundingClientRect().width || prefixNode.scrollWidth)) || 0;
    const tempWidthPx =
      (tempNode instanceof HTMLElement && (tempNode.getBoundingClientRect().width || tempNode.scrollWidth)) || 0;
    const contentMinWidthPx =
      prefixWidthPx + tempWidthPx + Math.max(2, HEADER_WEATHER_FEELS_REFERENCE_PRESET.minInlineGapPx);
    const blockWidthPx = Math.max(
      1,
      Math.round(Math.max(baselineWidthPx, contentMinWidthPx) * 10) / 10
    );

    feelsLikeChip.dataset.weatherFeelsPreset = HEADER_WEATHER_FEELS_REFERENCE_PRESET.id;
    feelsLikeChip.dataset.weatherFeelsRowLayout = HEADER_WEATHER_FEELS_REFERENCE_PRESET.rowLayout;
    feelsLikeChip.dataset.weatherFeelsLang = langCode;
    feelsLikeChip.style.setProperty('width', `${blockWidthPx}px`, 'important');
    feelsLikeChip.style.setProperty('min-width', `${blockWidthPx}px`, 'important');
    feelsLikeChip.style.setProperty('max-width', `${blockWidthPx}px`, 'important');

    valueEl.style.setProperty('width', `${blockWidthPx}px`, 'important');
    valueEl.style.setProperty('min-width', `${blockWidthPx}px`, 'important');
    valueEl.style.setProperty('max-width', `${blockWidthPx}px`, 'important');
    valueEl.style.setProperty('justify-content', 'space-between', 'important');
    valueEl.style.setProperty('column-gap', '0', 'important');
  }

  function pinHeaderWeatherFeelsRightEdge(feelsLikeChip, targetRightPx) {
    if (!(feelsLikeChip instanceof HTMLElement) || !Number.isFinite(targetRightPx)) {
      return;
    }

    // Measure from the unshifted layout every time so repeated animation-frame,
    // resize and orientation passes cannot accumulate a horizontal offset.
    feelsLikeChip.style.setProperty('left', '0px', 'important');
    const chipBox = feelsLikeChip.getBoundingClientRect();
    if (!chipBox.width || !Number.isFinite(chipBox.right)) {
      return;
    }

    const offsetPx = Math.round((targetRightPx - chipBox.right) * 10) / 10;
    feelsLikeChip.style.setProperty('left', `${offsetPx}px`, 'important');
  }

  function runHeaderWeatherPostLayoutPass(callback, frameCount = 2) {
    if (typeof callback !== 'function') {
      return;
    }

    callback();

    const extraPasses = Number.isFinite(frameCount) ? Math.max(0, Math.floor(frameCount)) : 0;
    if (!extraPasses || typeof requestAnimationFrame !== 'function') {
      return;
    }

    let remainingPasses = extraPasses;
    const tick = () => {
      callback();
      remainingPasses -= 1;
      if (remainingPasses > 0) {
        requestAnimationFrame(tick);
      }
    };

    requestAnimationFrame(tick);
  }

  function syncHeaderWeatherFeelsBaseline(feelsLikeChip, mainTempNode, valueNode) {
    if (!(feelsLikeChip instanceof HTMLElement)) {
      return;
    }

    if (!(mainTempNode instanceof HTMLElement) || !(valueNode instanceof HTMLElement)) {
      feelsLikeChip.style.setProperty('transform', 'none', 'important');
      return;
    }

    feelsLikeChip.style.setProperty('transform', 'none', 'important');

    const mainTempBox = mainTempNode.getBoundingClientRect();
    const feelsBox = feelsLikeChip.getBoundingClientRect();
    const valueBox = valueNode.getBoundingClientRect();
    if (!mainTempBox.height || !feelsBox.height || !valueBox.height) {
      feelsLikeChip.style.setProperty('transform', 'none', 'important');
      return;
    }

    const mainCenterY = mainTempBox.top + mainTempBox.height / 2;
    const feelsCenterY = feelsBox.top + feelsBox.height / 2;
    const shiftPx = Math.round((mainCenterY - feelsCenterY) * 10) / 10;
    const clampedShiftPx = Math.max(-14, Math.min(4, shiftPx));

    if (Math.abs(clampedShiftPx) > 0.2) {
      feelsLikeChip.style.setProperty('transform', `translateY(${clampedShiftPx}px)`, 'important');
    } else {
      feelsLikeChip.style.setProperty('transform', 'none', 'important');
    }
  }

  function resetHeaderWeatherPlacementRetry(host) {
    if (!host) {
      return;
    }

    if (host.__weatherPlacementRetryTimer) {
      clearTimeout(host.__weatherPlacementRetryTimer);
      host.__weatherPlacementRetryTimer = null;
    }
    host.__weatherPlacementRetryCount = 0;
  }

  function scheduleHeaderWeatherPlacementRetry(host) {
    if (!host || !host.isConnected) {
      return;
    }

    if (host.__weatherPlacementRetryTimer) {
      return;
    }

    const currentRetryCount = Number(host.__weatherPlacementRetryCount) || 0;
    if (currentRetryCount >= 4) {
      return;
    }

    const nextRetryCount = currentRetryCount + 1;
    host.__weatherPlacementRetryCount = nextRetryCount;
    const delayMs = 60 + nextRetryCount * 70;

    host.__weatherPlacementRetryTimer = setTimeout(() => {
      host.__weatherPlacementRetryTimer = null;
      ensureHeaderWeatherMenuPlacementLock(host);
    }, delayMs);
  }

  function formatHeaderWeatherCelsiusText(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return `--${HEADER_WEATHER_CELSIUS_SUFFIX}`;
    }

    return `${Math.round(numeric)}${HEADER_WEATHER_CELSIUS_SUFFIX}`;
  }

  function normalizeHeaderWeatherCelsiusString(text) {
    return String(text || '')
      .replace(/\u00a0/g, ' ')
      .replace(/(-?\d{1,3})\s*°\s*([CcСс])/gu, '$1\u00b0C')
      .replace(/(-?\d{1,3})\s*([CcСс])\s*°/gu, '$1\u00b0C')
      .replace(/°\s*([CcСс])/gu, '\u00b0C')
      .replace(/([CcСс])\s*°/gu, '\u00b0C')
      .replace(/\u00b0\s*C/gi, '\u00b0C')
      .replace(/\s+\u00b0C/g, '\u00b0C');
  }

  function lockHeaderWeatherMainTemperatureTypography(host) {
    const root = host?.shadowRoot;
    if (!root) {
      return false;
    }

    const triggerNode = root.querySelector('.weather-header-trigger');
    const triggerHeight =
      triggerNode instanceof HTMLElement ? Math.round(triggerNode.getBoundingClientRect().height || 0) : 0;
    const compactPreview = host.dataset.weatherVariant === 'header' || (triggerHeight > 0 && triggerHeight <= 92);
    const previewTempSizePx = compactPreview ? 22 : HEADER_WEATHER_TEMP_VALUE_SIZE_PX;

    let changed = false;
    root.querySelectorAll('.weather-header-card__temperature').forEach(node => {
      if (!(node instanceof HTMLElement)) {
        return;
      }

      const size = `${previewTempSizePx}px`;
      if (node.style.getPropertyValue('font-size') !== size) {
        node.style.setProperty('font-size', size, 'important');
        changed = true;
      }
    });

    root.querySelectorAll('.weather-header-card__temperature-value').forEach(node => {
      if (!(node instanceof HTMLElement)) {
        return;
      }

      node.style.setProperty('font-size', '1em', 'important');
      node.style.setProperty('font-weight', '300', 'important');
      node.style.setProperty('line-height', '1', 'important');
      node.style.setProperty('letter-spacing', '-0.055em', 'important');
      node.style.setProperty('display', 'inline-block', 'important');
      node.style.setProperty('vertical-align', 'baseline', 'important');
    });

    root.querySelectorAll('.weather-header-card__temperature').forEach(tempNode => {
      if (!(tempNode instanceof HTMLElement)) {
        return;
      }
      const numberNode = tempNode.querySelector('.weather-header-card__temperature-value');
      const unitNode = tempNode.querySelector('.weather-header-card__temperature-unit');
      if (numberNode instanceof HTMLElement && unitNode instanceof HTMLElement) {
        syncHeaderWeatherCelsiusUnitTopToDigit(unitNode, numberNode);
      }
    });

    root.querySelectorAll('.weather-header-card__feels-temp').forEach(tempNode => {
      if (!(tempNode instanceof HTMLElement)) {
        return;
      }
      const numberNode = tempNode.querySelector('.weather-header-card__feels-temp-number');
      const unitNode = tempNode.querySelector('.weather-header-card__feels-temp-unit');
      if (numberNode instanceof HTMLElement && unitNode instanceof HTMLElement) {
        syncHeaderWeatherCelsiusUnitTopToDigit(unitNode, numberNode);
      }
    });

    root.querySelectorAll('.weather-header-dropdown__hero-temp').forEach(tempNode => {
      if (!(tempNode instanceof HTMLElement)) {
        return;
      }
      const numberNode = tempNode.querySelector('span');
      const unitNode = tempNode.querySelector('small');
      if (numberNode instanceof HTMLElement && unitNode instanceof HTMLElement) {
        syncHeaderWeatherCelsiusUnitTopToDigit(unitNode, numberNode);
      }
    });

    const previewChips =
      root.querySelector('.weather-header-card__temp-row .weather-header-card__chips') ||
      root.querySelector('.weather-header-card__bottom > .weather-header-card__chips') ||
      root.querySelector('.weather-header-card__chips');
    if (previewChips instanceof HTMLElement) {
      const chipNodes = Array.from(previewChips.querySelectorAll('.weather-header-card__chip'));
      const feelsChip = chipNodes.find(chip => /gef|ощущ|feels|відчува|apparent/i.test(chip.textContent || '')) || null;
      const windChip = chipNodes.find(chip => /wind|ветер|вітер/i.test(chip.textContent || '')) || null;
      if (windChip instanceof HTMLElement) {
        windChip.remove();
        changed = true;
      }

      if (feelsChip instanceof HTMLElement) {
        const lang = (document.documentElement.lang || 'ru').toLowerCase();
        const textByLang = {
          ru: { label: 'ОЩУЩАЕТСЯ', prefix: 'КАК' },
          uk: { label: 'ВІДЧУВАЄТЬСЯ', prefix: 'ЯК' },
          de: { label: 'GEFÜHLT', prefix: 'WIE' },
          en: { label: 'APPARENT', prefix: 'LIKE' },
        };
        const labelText = (textByLang[lang] || textByLang.en).label;
        const prefixText = (textByLang[lang] || textByLang.en).prefix;
        const rawFeels = (feelsChip.textContent || '').replace(/\s+/g, ' ').trim();
        const match = rawFeels.match(/(-?\d{1,2})(?:\s*\u00b0\s*[CcСс])?/);
        const apparentTemperature = Number(host?.__weatherCurrentMeta?.apparentTemperature);
        const feelsNumber = Number.isFinite(apparentTemperature)
          ? String(Math.round(apparentTemperature))
          : match?.[1] || '--';

        feelsChip.classList.add('weather-header-card__chip--feels-like');
        feelsChip.dataset.weatherMetric = 'feels';
        feelsChip.dataset.weatherFeelsLayout = 'custom';

        const label = document.createElement('span');
        label.className = 'weather-header-card__feels-label';
        label.textContent = labelText;

        const row = document.createElement('span');
        row.className = 'weather-header-card__feels-value weather-header-card__feels-row';
        const prefix = document.createElement('span');
        prefix.className = 'weather-header-card__feels-prefix';
        prefix.textContent = prefixText;
        const tempWrap = document.createElement('span');
        tempWrap.className = 'weather-header-card__feels-temp';
        const number = document.createElement('span');
        number.className = 'weather-header-card__feels-temp-number';
        number.textContent = feelsNumber;
        const unit = document.createElement('span');
        unit.className = 'weather-header-card__feels-temp-unit';
        unit.textContent = HEADER_WEATHER_CELSIUS_SUFFIX;
        tempWrap.append(number, unit);
        row.append(prefix, tempWrap);

        if (feelsChip.dataset.weatherCollapsedFormatted !== 'true') {
          feelsChip.replaceChildren(label, row);
          feelsChip.dataset.weatherCollapsedFormatted = 'true';
          changed = true;
        } else {
          const existingLabel = feelsChip.querySelector('.weather-header-card__feels-label');
          const existingPrefix = feelsChip.querySelector('.weather-header-card__feels-prefix');
          const existingNumber = feelsChip.querySelector('.weather-header-card__feels-temp-number');
          if (existingLabel instanceof HTMLElement && existingLabel.textContent !== labelText) {
            existingLabel.textContent = labelText;
            changed = true;
          }
          if (existingPrefix instanceof HTMLElement && existingPrefix.textContent !== prefixText) {
            existingPrefix.textContent = prefixText;
            changed = true;
          }
          if (existingNumber instanceof HTMLElement && existingNumber.textContent !== feelsNumber) {
            existingNumber.textContent = feelsNumber;
            changed = true;
          }
        }

        chipNodes.forEach(chip => {
          if (chip === feelsChip) {
            chip.style.setProperty('display', 'flex', 'important');
            return;
          }
          chip.style.setProperty('display', 'none', 'important');
        });

        previewChips.style.setProperty('display', 'flex', 'important');
        previewChips.style.setProperty('align-items', 'center', 'important');
        previewChips.style.setProperty('justify-content', 'flex-start', 'important');
      }
    }

    root.querySelectorAll('.weather-orb-overlay--preview.is-moon, .weather-orb-overlay--dropdown.is-moon').forEach(moon => {
      if (!(moon instanceof HTMLElement)) {
        return;
      }
      moon.style.removeProperty('opacity');
      moon.style.removeProperty('filter');
    });

    return changed;
  }

  function normalizeHeaderWeatherCelsiusUnits(host) {
    const root = host?.shadowRoot;
    if (!root) {
      return false;
    }

    let changed = false;
    const unitDisplay = HEADER_WEATHER_CELSIUS_SUFFIX;

    root.querySelectorAll('.weather-header-card__temperature-unit').forEach(node => {
      if (!(node instanceof HTMLElement)) {
        return;
      }

      const next = unitDisplay;
      if (node.textContent !== next) {
        node.textContent = next;
        changed = true;
      }
    });

    root.querySelectorAll('.weather-header-dropdown__hero-temp small').forEach(node => {
      if (!(node instanceof HTMLElement)) {
        return;
      }

      const next = unitDisplay;
      if (node.textContent !== next) {
        node.textContent = next;
        changed = true;
      }
    });

    root.querySelectorAll('.weather-header-card__feels-temp-unit').forEach(node => {
      if (!(node instanceof HTMLElement)) {
        return;
      }

      const next = unitDisplay;
      if (node.textContent !== next) {
        node.textContent = next;
        changed = true;
      }
    });

    root
      .querySelectorAll(
        '.weather-header-card__chip:not([data-weather-feels-layout="custom"]), .weather-header-dropdown__hero-chips > span'
      )
      .forEach(chip => {
        if (!(chip instanceof HTMLElement)) {
          return;
        }

        const raw = (chip.textContent || '').replace(/\s+/g, ' ').trim();
        const celsiusMatch = raw.match(/^(.*?)(-?\d{1,2})\s*°?\s*([CcСс])\s*$/u);
        if (!celsiusMatch) {
          return;
        }

        const prefix = celsiusMatch[1].trim();
        const number = celsiusMatch[2];
        const next = normalizeHeaderWeatherCelsiusString(
          prefix ? `${prefix} ${number}${unitDisplay}` : `${number}${unitDisplay}`
        );
        if (raw !== next.replace(/\s+/g, ' ').trim()) {
          chip.textContent = next;
          changed = true;
        }
      });

    root
      .querySelectorAll('.weather-header-dropdown__detail-card strong')
      .forEach(node => {
        if (!(node instanceof HTMLElement)) {
          return;
        }

        const raw = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (!raw) {
          return;
        }

        const next = raw
          .replace(/(-?\d{1,2})\s*°(?!\s*[CcСс])/gu, '$1°C')
          .replace(/°C\s*\/\s*(-?\d{1,2})\s*°(?!\s*[CcСс])/gu, '°C / $1°C');

        if (next !== raw) {
          node.textContent = next;
          changed = true;
        }
      });

    // Keep °C anchored consistently to the top-right of the numeric glyph in every known temperature block.
    root.querySelectorAll('.weather-header-card__temperature').forEach(tempNode => {
      if (!(tempNode instanceof HTMLElement)) {
        return;
      }

      const numberNode = tempNode.querySelector('.weather-header-card__temperature-value');
      const unitNode = tempNode.querySelector('.weather-header-card__temperature-unit');
      if (numberNode instanceof HTMLElement && unitNode instanceof HTMLElement) {
        syncHeaderWeatherCelsiusUnitTopToDigit(unitNode, numberNode);
      }
    });

    root.querySelectorAll('.weather-header-card__feels-temp').forEach(tempNode => {
      if (!(tempNode instanceof HTMLElement)) {
        return;
      }

      const numberNode = tempNode.querySelector('.weather-header-card__feels-temp-number');
      const unitNode = tempNode.querySelector('.weather-header-card__feels-temp-unit');
      if (numberNode instanceof HTMLElement && unitNode instanceof HTMLElement) {
        syncHeaderWeatherCelsiusUnitTopToDigit(unitNode, numberNode);
      }
    });

    root.querySelectorAll('.weather-header-dropdown__hero-temp').forEach(tempNode => {
      if (!(tempNode instanceof HTMLElement)) {
        return;
      }

      const numberNode = tempNode.querySelector('span');
      const unitNode = tempNode.querySelector('small');
      if (numberNode instanceof HTMLElement && unitNode instanceof HTMLElement) {
        syncHeaderWeatherCelsiusUnitTopToDigit(unitNode, numberNode);
      }
    });

    changed = lockHeaderWeatherMainTemperatureTypography(host) || changed;

    return changed;
  }

  function formatHeaderWeatherPressureValue(host, pressureMmHg) {
    const unitText = getHeaderWeatherPressureUnitText(host);
    const normalizedPressure = Number(pressureMmHg);
    if (!Number.isFinite(normalizedPressure) || normalizedPressure <= 0) {
      return `-- ${unitText}`;
    }

    return `${Math.round(normalizedPressure)} ${unitText}`;
  }

  function getHeaderWeatherCloudCover(host, weather) {
    if (weather === undefined) weather = host?.__weatherWidgetInstance?.getState?.()?.weather || host?.__weatherWidgetData;
    const cloudCover = getHeaderWeatherFiniteNumber(
      weather?.weatherMeta?.cloudCover ?? weather?.current?.cloud ??
        (weather?.current?.condition ? null : host?.__weatherCurrentMeta?.cloudCover ?? host?.dataset?.weatherCloud)
    );
    return cloudCover === null ? null : clampHeaderWeatherValue(cloudCover, 0, 100);
  }

  function resolveHeaderWeatherTextReadability(host, orbAtmosphere, weather) {
    const cloudCover = getHeaderWeatherCloudCover(host, weather);
    const cloudNorm = cloudCover === null ? 0.42 : cloudCover / 100;
    const orbAlpha = Number(orbAtmosphere?.alpha) || 0;
    const mode = String(orbAtmosphere?.mode || '');
    const conditionText = String(weather?.current?.condition?.text || getHeaderWeatherConditionText(host));
    const isBrightScene =
      mode === 'precipitation' ||
      mode === 'overcast' ||
      mode === 'fog' ||
      mode === 'cloudy' ||
      /(rain|shower|лив|дожд|snow|снег|туман|fog|overcast|пасмур|bedeckt|cloud|облач|хмар)/i.test(conditionText);

    let score = cloudNorm * 0.48 + orbAlpha * 0.52;
    if (isBrightScene) {
      score += 0.14;
    }
    if (mode === 'precipitation') {
      score += 0.14;
    }
    if (cloudNorm >= 0.58) {
      score += 0.1;
    }

    return clampHeaderWeatherValue(score, 0, 1);
  }

  function applyHeaderWeatherTextReadability(host, orbAtmosphere, weather) {
    if (!host) {
      return;
    }

    const score = resolveHeaderWeatherTextReadability(host, orbAtmosphere, weather);
    const tier = score < 0.34 ? 'low' : score < 0.62 ? 'medium' : 'high';
    const textAlpha = clampHeaderWeatherValue(0.96 - score * 0.34, 0.58, 0.96);
    const eyebrowAlpha = clampHeaderWeatherValue(0.86 - score * 0.22, 0.58, 0.86);

    host.dataset.weatherTextReadability = tier;
    host.style.setProperty('--weather-readability-scrim', '0');
    host.style.setProperty('--weather-readability-glow', score.toFixed(3));
    host.style.setProperty('--weather-text-alpha', textAlpha.toFixed(3));
    host.style.setProperty('--weather-eyebrow-alpha', eyebrowAlpha.toFixed(3));
    host.style.setProperty('--weather-scene-dim', '1');
  }

  function resolveHeaderWeatherOrbAtmosphere(host, forecastDay = null,
    weather = host?.__weatherWidgetInstance?.getState?.()?.weather || host?.__weatherWidgetData) {
    const conditionCode = forecastDay ? getHeaderWeatherFiniteNumber(forecastDay.weatherCode ?? forecastDay.condition?.code)
      : getHeaderWeatherConditionCode(host, weather);
    // A raw WMO 1 already distinguishes mainly clear from a stale condition label.
    const conditionText = conditionCode === 1 ? '' : (forecastDay ? String(forecastDay.condition?.text || '')
      : String(weather?.current?.condition?.text || getHeaderWeatherConditionText(host))).trim().toLowerCase();
    const cloudCover = forecastDay
      ? getHeaderWeatherFiniteNumber(forecastDay.cloud ?? forecastDay.cloud_cover ?? forecastDay.avgcloud)
      : getHeaderWeatherCloudCover(host, weather);
    // Artistic attenuation only. Keep the actual sky coverage for weather data.
    const profile = !forecastDay && weather?.current?.condition?.skyProfile;
    const high = profile === 'high' || profile === 'thin-high';
    const tau = weather?.weatherMeta?.skyOpticalThickness;
    const shading = high && Number.isFinite(tau) && tau > 0 ? .12 + .72 * tau / (tau + 2)
      : profile === 'thin-high' ? .24 : high ? .41 : 1;
    const normalizedCloudCover = cloudCover === null ? null : clampHeaderWeatherValue(cloudCover / 100, 0, 1) * shading;
    const visibilityKm = getHeaderWeatherFiniteNumber(forecastDay ? forecastDay.avgvis_km : weather?.current?.vis_km);
    const isMainlyClear = conditionCode === 1 || /^(mainly clear|mostly clear|fair)$/.test(conditionText);
    // The compatibility code 1000 can also carry Open-Meteo's mainly-clear label.
    const isClearCode = conditionCode === 0 || (conditionCode === 1000 && !isMainlyClear);
    const isPartlyCloudyCode = conditionCode === 1003 || conditionCode === 2;
    const isCloudyCode = conditionCode === 1006;
    const isOvercastCode = conditionCode === 1009 || conditionCode === 3;
    const isFogCode = [45, 48, 1030, 1135, 1147].includes(conditionCode);
    const isPrecipitationCode =
      [1153, 1183, 1210, 1240, 1273].includes(conditionCode) ||
      (conditionCode >= 51 && conditionCode <= 67) ||
      (conditionCode >= 71 && conditionCode <= 77) ||
      (conditionCode >= 80 && conditionCode <= 82) ||
      (conditionCode >= 85 && conditionCode <= 86) ||
      (conditionCode >= 95 && conditionCode <= 99);

    if (!conditionText && normalizedCloudCover === null && conditionCode === null) {
      return { alpha: 0, sunTransmission: 1 };
    }

    const isClearText = /^(clear|clear sky|sunny|ясно|солнечно|klar|sonnig|bezchmurnie|безхмарно)$/.test(
      conditionText
    );
    const isPartlyCloudyText =
      /(partly|few clouds|scattered|переменн|мінлива|teilweise|leicht bewölkt|locker bewölkt|interval)/.test(
        conditionText
      );
    const isPrecipitationText =
      /(rain|drizzle|shower|storm|snow|sleet|thunder|дожд|дощ|лив|гроз|снег|сніг|морось|мряк|regen|schauer|gewitter|schnee|niesel|hagel)/.test(
        conditionText
      );
    const isOvercastText = /(overcast|пасмур|похмур|bedeckt)/.test(conditionText);
    const isCloudyText = /(cloud|облач|хмар|bewölkt)/.test(conditionText);
    const isFogText = /(fog|mist|туман|nebel)/.test(conditionText);

    if (isClearCode || (isClearText && !isFogCode && !isPrecipitationCode)) {
      return { clearSky: true, alpha: 0, starCloudCover: 0, sunTransmission: 1 };
    }

    const inferredCloudCover = isPrecipitationCode || isFogCode || isOvercastCode ? 0.95
      : isCloudyCode ? 0.8 : isPartlyCloudyCode ? 0.4 : isMainlyClear ? 0.2
        : isPrecipitationText || isFogText || isOvercastText ? 0.95
          : isPartlyCloudyText ? 0.4 : isCloudyText ? 0.8 : isClearText ? 0 : 0.5;
    // Direct light follows the squared open-sky fraction, with a faint diffuse floor.
    // A measured zero stays clear even if a cached condition label disagrees.
    // A daily cloud mean can be lower than the cover of its representative condition.
    const lightCloudCover = forecastDay && normalizedCloudCover !== 0
      ? Math.max(normalizedCloudCover ?? 0, inferredCloudCover)
      : normalizedCloudCover ?? inferredCloudCover;
    const sunTransmission = 0.015 + 0.985 * (1 - lightCloudCover) ** 2;
    // The local column can include low cloud too. Never carry it into a forecast
    // or apply an older cloudy sample after a clear overhead mask.
    const meta = weather?.weatherMeta;
    const { pixel, mask } = meta?.satelliteClouds || {};
    const pixelTime = Date.parse(pixel?.time);
    const columnOpticalThickness = !forecastDay && pixel?.cloudy &&
      Number.isFinite(pixel.opticalThickness) && pixel.opticalThickness > 0 &&
      Math.abs(pixelTime - meta.observedAt) <= 20 * 60_000 &&
      !(mask?.cloudy === false && Date.parse(mask.time) >= pixelTime) ? pixel.opticalThickness : null;

    let mode = 'cloudy';
    let alpha = normalizedCloudCover !== null ? 0.08 + normalizedCloudCover * 0.2 : 0.14;
    let blur = 16;
    let stretchX = 1.12;
    let stretchY = 0.82;
    let drift = 1;
    let lift = 0;
    let coreOpacity = 0.98;
    let depthAlpha = 0.24;
    let highlightAlpha = 0.16;

    /* Primary source of truth: cloud_cover from live weather API. */
    if (normalizedCloudCover !== null) {
      if (normalizedCloudCover <= 0.12) {
        mode = 'clear';
        alpha = 0.02 + normalizedCloudCover * 0.12;
        blur = 12;
        stretchX = 1.02;
        stretchY = 0.9;
        drift = 0.88;
        coreOpacity = 1;
        depthAlpha = 0.12;
        highlightAlpha = 0.1;
      } else if (normalizedCloudCover <= 0.38) {
        mode = 'partly';
        alpha = 0.05 + normalizedCloudCover * 0.18;
        blur = 14;
        stretchX = 1.06;
        stretchY = 0.88;
        drift = 0.92;
        coreOpacity = 0.99;
        depthAlpha = 0.18;
        highlightAlpha = 0.14;
      } else if (normalizedCloudCover <= 0.75) {
        mode = 'cloudy';
        alpha = 0.08 + normalizedCloudCover * 0.14;
        blur = 16;
        stretchX = 1.04;
        stretchY = 0.92;
        drift = 1;
        coreOpacity = 0.97;
        depthAlpha = 0.24;
        highlightAlpha = 0.16;
      } else {
        mode = 'overcast';
        alpha = 0.12 + normalizedCloudCover * 0.14;
        blur = 18;
        stretchX = 1.06;
        stretchY = 0.88;
        drift = 1.08;
        lift = 1;
        coreOpacity = 0.95;
        depthAlpha = 0.3;
        highlightAlpha = 0.2;
      }
    }

    /* Weather code has stronger semantic priority than cloud_cover buckets.
       Example: code=3 (overcast) must not look like light clouds even at 60-70% cover. */
    if (normalizedCloudCover !== null) {
      if (isPrecipitationCode || isPrecipitationText) {
        mode = 'precipitation';
        alpha = 0.24 + normalizedCloudCover * 0.2;
        blur = 24;
        stretchX = 1.22;
        stretchY = 0.8;
        drift = 1.08;
        lift = 1;
        coreOpacity = 0.92;
        depthAlpha = 0.32;
        highlightAlpha = 0.18;
      } else if (isFogCode || isFogText) {
        mode = 'fog';
        alpha = 0.22 + normalizedCloudCover * 0.16;
        blur = 26;
        stretchX = 1.32;
        stretchY = 0.78;
        drift = 0.88;
        lift = 2;
        coreOpacity = 0.97;
        depthAlpha = 0.22;
        highlightAlpha = 0.12;
      } else if (!high && (isOvercastCode || isOvercastText)) {
        mode = 'overcast';
        alpha = 0.22 + normalizedCloudCover * 0.14;
        blur = 20;
        stretchX = 1.06;
        stretchY = 0.9;
        drift = 1.14;
        lift = 1;
        coreOpacity = 0.95;
        depthAlpha = 0.34;
        highlightAlpha = 0.22;
      } else if (isCloudyCode || (isCloudyText && !isPartlyCloudyCode && !isPartlyCloudyText)) {
        mode = 'cloudy';
        alpha = 0.18 + normalizedCloudCover * 0.2;
        blur = 18;
        stretchX = 1.16;
        stretchY = 0.84;
        drift = 1.02;
        coreOpacity = 0.97;
        depthAlpha = 0.26;
        highlightAlpha = 0.18;
      } else if (isPartlyCloudyCode || isPartlyCloudyText) {
        mode = 'partly';
        alpha = 0.08 + normalizedCloudCover * 0.18;
        blur = 14;
        stretchX = 1.06;
        stretchY = 0.88;
        drift = 0.92;
        coreOpacity = 0.99;
        depthAlpha = 0.18;
        highlightAlpha = 0.14;
      }
    }

    if ((isPartlyCloudyCode || isPartlyCloudyText) && normalizedCloudCover === null) {
      mode = 'partly';
      alpha = normalizedCloudCover !== null ? 0.08 + normalizedCloudCover * 0.18 : 0.18;
      blur = 14;
      stretchX = 1.06;
      stretchY = 0.88;
      drift = 0.92;
      coreOpacity = 0.99;
      depthAlpha = 0.18;
      highlightAlpha = 0.14;
    }

    if ((isCloudyCode || (isCloudyText && !isPartlyCloudyCode && !isPartlyCloudyText)) && normalizedCloudCover === null) {
      mode = 'cloudy';
      alpha = normalizedCloudCover !== null ? 0.16 + normalizedCloudCover * 0.22 : 0.3;
      blur = 18;
      stretchX = 1.16;
      stretchY = 0.84;
      drift = 1.02;
      coreOpacity = 0.97;
      depthAlpha = 0.26;
      highlightAlpha = 0.18;
    }

    if ((isOvercastCode || isOvercastText) && normalizedCloudCover === null) {
      mode = 'overcast';
      alpha = normalizedCloudCover !== null ? 0.28 + normalizedCloudCover * 0.22 : 0.46;
      blur = 22;
      stretchX = 1.28;
      stretchY = 0.76;
      drift = 1.14;
      lift = 1;
      coreOpacity = 0.95;
      depthAlpha = 0.34;
      highlightAlpha = 0.22;
    }

    if ((isFogCode || isFogText) && normalizedCloudCover === null) {
      mode = 'fog';
      alpha = normalizedCloudCover !== null ? 0.24 + normalizedCloudCover * 0.14 : 0.34;
      blur = 26;
      stretchX = 1.32;
      stretchY = 0.78;
      drift = 0.88;
      lift = 2;
      coreOpacity = 0.97;
      depthAlpha = 0.22;
      highlightAlpha = 0.12;
    }

    if ((isPrecipitationCode || isPrecipitationText) && normalizedCloudCover === null) {
      mode = 'precipitation';
      alpha = normalizedCloudCover !== null ? 0.24 + normalizedCloudCover * 0.18 : 0.38;
      blur = 24;
      stretchX = 1.22;
      stretchY = 0.8;
      drift = 1.08;
      lift = 1;
      coreOpacity = 0.92;
      depthAlpha = 0.32;
      highlightAlpha = 0.18;
    }

    return {
      mode,
      visibilityKm: visibilityKm > 0 ? visibilityKm : null,
      starCloudCover: lightCloudCover,
      ...(columnOpticalThickness !== null ? { columnOpticalThickness } : {}),
      sunTransmission,
      alpha: clampHeaderWeatherValue(alpha, 0, 0.5),
      blur,
      stretchX,
      stretchY,
      drift,
      lift,
      coreOpacity,
      depthAlpha,
      highlightAlpha,
    };
  }

  function resolveHeaderWeatherSelectedForecast(host,
    forecastData = host?.__weatherWidgetInstance?.getState?.()?.weather || host?.__weatherWidgetData, nowMs) {
    const root = host?.shadowRoot;
    const active = root?.querySelector('.weather-header-dropdown__forecast-pill.is-active');
    const forecastDate = active?.disabled ? null : active?.dataset?.forecastDate;
    const forecastHour = root?.querySelector('.weather-header-dropdown[data-forecast-hour-time]')?.dataset.forecastHourTime;
    if (!forecastDate && !forecastHour) return null;
    const widget = host.__weatherWidgetInstance;
    const followClock = !forecastHour && Boolean(active?.dataset?.forecastPhase);
    const slots = widget?.getForecastSlots?.(forecastData, nowMs, { includeToday: Boolean(forecastHour), followClock }) || [];
    if (forecastHour) {
      const hourlySlot = widget?.getForecastSlotForHour?.(slots, Number(forecastHour));
      if (hourlySlot) return hourlySlot;
    }
    if (!forecastDate) return null;
    const slot = slots.find(day => day.date === forecastDate && day.available);
    return widget?.getForecastSlotForPeriod?.(slot, followClock ? undefined : active.dataset.forecastPeriod) ?? slot;
  }

  function resolveHeaderWeatherDropdownAtmosphere(host, currentAtmosphere, selectedForecast) {
    const forecastDay = selectedForecast?.day ? {
      ...selectedForecast.day,
      cloud: host.__weatherWidgetInstance?.getForecastCloudCover?.(selectedForecast) ?? null,
    } : null;
    return forecastDay ? resolveHeaderWeatherOrbAtmosphere(host, forecastDay) : currentAtmosphere;
  }

  function resolveHeaderWeatherDropdownSceneContext(host, presentation, geoState,
    data = host?.__weatherWidgetInstance?.getState?.()?.weather || host?.__weatherWidgetData) {
    const current = { presentation, geoState, forecast: false };
    const selected = resolveHeaderWeatherSelectedForecast(host, data, geoState.timeMs);
    if (!selected) return current;
    const instance = host.__weatherWidgetInstance;
    const projected = instance?.getForecastWeather?.(data, selected);
    if (!projected || projected === data) return current;
    const context = instance.getForecastSceneContext?.(projected, selected.date, presentation, geoState, resolveHeaderWeatherTimeZone(host));
    return context?.forecast ? { ...context, selected } : current;
  }

  async function resolveHeaderWeatherLocationMeta(locationLabel) {
    const normalizedKey = normalizeHeaderWeatherLocationKey(locationLabel);
    if (!normalizedKey) {
      return null;
    }

    const cachedEntry = headerWeatherLocationCache.get(normalizedKey);
    if (cachedEntry?.value && cachedEntry.expiresAt > Date.now()) {
      return cachedEntry.value;
    }

    if (cachedEntry?.promise) {
      return cachedEntry.promise;
    }

    const coordinateMatch = parseHeaderWeatherCoordinates(locationLabel);
    if (coordinateMatch) {
      const promise = (async () => {
        const reverseMeta = await fetchHeaderWeatherReverseGeoMeta(
          coordinateMatch.latitude,
          coordinateMatch.longitude
        ).catch(() => null);

        const coordinateValue = {
          latitude: coordinateMatch.latitude,
          longitude: coordinateMatch.longitude,
          label:
            reverseMeta?.districtLabel ||
            reverseMeta?.locationLabel ||
            getHeaderWeatherLocationStatusCopy(null, 'resolving'),
          areaResolved: Boolean(reverseMeta?.districtLabel || reverseMeta?.locationLabel),
          regionLabel: reverseMeta?.regionLabel || null,
          countryCode: reverseMeta?.countryCode || null,
          timezone: null,
          geocodeProvider: reverseMeta?.provider || null,
          geocodeAttributionUrl: reverseMeta?.attributionUrl || null,
        };

        headerWeatherLocationCache.set(normalizedKey, {
          value: coordinateValue,
          expiresAt:
            Date.now() +
            (coordinateValue.areaResolved ? HEADER_WEATHER_LOCATION_CACHE_TTL : HEADER_WEATHER_LOCATION_RETRY_TTL),
        });

        return coordinateValue;
      })().catch(error => {
        headerWeatherLocationCache.delete(normalizedKey);
        throw error;
      });

      headerWeatherLocationCache.set(normalizedKey, { promise });
      return promise;
    }

    const promise = (async () => {
      const pageLanguage = String(document.documentElement.lang || 'en')
        .trim()
        .toLowerCase()
        .split(/[-_]/)[0];
      const attemptedLanguages = Array.from(new Set([pageLanguage || 'en', 'en', '']));
      let result = null;

      for (const language of attemptedLanguages) {
        const url = new URL(HEADER_WEATHER_GEOCODE_ENDPOINT);
        url.searchParams.set('name', locationLabel.trim());
        url.searchParams.set('count', '1');
        url.searchParams.set('format', 'json');
        if (language) {
          url.searchParams.set('language', language);
        }

        const response = await fetch(url.toString(), {
          mode: 'cors',
          credentials: 'omit',
          headers: { Accept: 'application/json' },
        });

        if (!response.ok) {
          throw new Error(`Weather geocoding failed with status ${response.status}.`);
        }

        const payload = await response.json();
        const candidate = payload?.results?.[0];
        result = hasValidHeaderWeatherCoordinates(candidate?.latitude, candidate?.longitude) ? candidate : null;
        if (result) {
          break;
        }
      }

      if (!result) {
        headerWeatherLocationCache.delete(normalizedKey);
        return null;
      }

      const cityCandidate = [result.city, result.admin3, result.admin2, result.admin1].find(Boolean) || '';
      const districtCandidate = result.name || '';
      const cityDistrictLabel =
        cityCandidate && districtCandidate && cityCandidate.toLowerCase() !== districtCandidate.toLowerCase()
          ? `${cityCandidate} - ${districtCandidate}`
          : cityCandidate || districtCandidate || '';

      const resolvedValue = {
        latitude: Number(result.latitude),
        longitude: Number(result.longitude),
        label:
          cityDistrictLabel || [result.name, result.admin1 || result.admin2, result.country].filter(Boolean).join(', '),
        areaResolved: Boolean(cityDistrictLabel || result.name),
        regionLabel: normalizeHeaderWeatherGermanStateLabel(result.admin1 || result.admin2 || null, {
          country_code: result.country_code,
        }),
        timezone: normalizeHeaderWeatherTimeZone(result.timezone),
      };

      headerWeatherLocationCache.set(normalizedKey, {
        value: resolvedValue,
        expiresAt: Date.now() + HEADER_WEATHER_LOCATION_CACHE_TTL,
      });

      return resolvedValue;
    })().catch(error => {
      headerWeatherLocationCache.delete(normalizedKey);
      throw error;
    });

    headerWeatherLocationCache.set(normalizedKey, { promise });
    return promise;
  }

  async function fetchHeaderWeatherAstroDay(locationMeta, dateString, solarClock) {
    const url = new URL(HEADER_WEATHER_ASTRO_ENDPOINT);
    url.searchParams.set('lat', String(locationMeta.latitude));
    url.searchParams.set('lng', String(locationMeta.longitude));
    url.searchParams.set('date', dateString);
    url.searchParams.set('formatted', '0');
    if (locationMeta.timezone) {
      url.searchParams.set('tzid', locationMeta.timezone);
    }

    const controller = new window.AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url.toString(), {
        mode: 'cors', credentials: 'omit', signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`Astronomical lookup failed with status ${response.status}.`);
      const day = solarClock.normalizeSolarDay(await response.json(), dateString, locationMeta.timezone || 'UTC');
      if (!day) throw new Error('Astronomical lookup returned invalid events.');
      return day;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function resolveHeaderWeatherAstro(host) {
    const solarClock = host.__weatherSolarClock || await loadHeaderWeatherSolarClockModule();
    host.__weatherSolarClock = solarClock;
    const locationLabel = getHeaderWeatherLocationLabel(host);
    const deviceLocation = ['gps', 'cache', 'stale-cache'].includes(host.dataset?.weatherGeoSource);
    const locationMeta = await resolveHeaderWeatherLocationMeta(locationLabel);
    if (!locationMeta) {
      return null;
    }

    const timeZone = resolveHeaderWeatherTimeZone(host, locationMeta);
    const dateString = getHeaderWeatherDateInTimeZone(timeZone);
    const precision = deviceLocation ? 6 : 4;
    const cacheKey = `${locationMeta.latitude.toFixed(precision)},${locationMeta.longitude.toFixed(precision)}:${dateString}:${timeZone}`;
    const cachedEntry = headerWeatherAstroCache.get(cacheKey);

    if (cachedEntry?.value && cachedEntry.expiresAt > Date.now()) {
      return cachedEntry.value;
    }

    if (cachedEntry?.promise) {
      return cachedEntry.promise;
    }

    const dates = [-1, 0, 1].map(offset => shiftHeaderWeatherDate(dateString, offset));
    if (deviceLocation) {
      // The browser already has the algorithms for the local solar events.
      // Keep the device's coordinates out of the external astronomy lookup.
      const [yesterday, today, tomorrow] = dates.map(date =>
        solarClock.calculateSolarDay(date, timeZone, locationMeta.latitude, locationMeta.longitude));
      const value = { locationMeta, yesterday, today, tomorrow };
      headerWeatherAstroCache.set(cacheKey, { value, expiresAt: Date.now() + HEADER_WEATHER_ASTRO_CACHE_TTL });
      return value;
    }
    const astroLocation = { ...locationMeta, timezone: timeZone };
    const promise = Promise.allSettled(dates.map(date => fetchHeaderWeatherAstroDay(astroLocation, date, solarClock)))
      .then(results => {
        const days = results.map((result, index) => result.status === 'fulfilled' ? result.value
          : solarClock.calculateSolarDay(dates[index], timeZone, locationMeta.latitude, locationMeta.longitude));
        const [yesterday, today, tomorrow] = days;
        const value = { locationMeta, yesterday, today, tomorrow };

        headerWeatherAstroCache.set(cacheKey, {
          value,
          expiresAt: Date.now() + (days.every(day => day?.source === 'api') ? HEADER_WEATHER_ASTRO_CACHE_TTL : 5 * 60 * 1000),
        });

        return value;
      })
      .catch(error => {
        headerWeatherAstroCache.delete(cacheKey);
        throw error;
      });

    headerWeatherAstroCache.set(cacheKey, { promise });
    return promise;
  }

  function resolveHeaderWeatherOrbPresentation(host, astroData, nowMs = getHeaderWeatherNowMs(),
    coordinates = astroData?.locationMeta || parseHeaderWeatherCoordinates(host?.dataset?.weatherLocation)) {
    const phase = host.__weatherSolarClock?.solarPhase(nowMs, astroData?.today, coordinates?.latitude, coordinates?.longitude)
      || { phase: 'unavailable', sunOpacity: 0, moonOpacity: 0, starOpacity: 0, dayProgress: 0 };
    if (phase.phase === 'unavailable' && host.__weatherSolarPresentation) return host.__weatherSolarPresentation;
    host.dataset.weatherSolarPhase = phase.phase;
    host.dataset.weatherSolarSource = phase.source || 'unavailable';
    const presentation = host.__weatherSolarClock?.solarPresentation(phase, astroData, nowMs,
      resolveHeaderWeatherOrbFixedLayout, HEADER_WEATHER_MOON_VIDEO_DURATION_SEC, HEADER_WEATHER_SUN_VIDEO_DURATION_SEC)
      || { phase: 'unavailable', starOpacity: 0, dominantKind: 'sun',
        moon: { active: false, opacity: 0 }, sun: { active: false, opacity: 0 } };
    if (phase.phase !== 'unavailable') host.__weatherSolarPresentation = presentation;
    return presentation;
  }

  function resolveHeaderWeatherStarOpacity(presentation) {
    return clampHeaderWeatherValue(presentation?.starOpacity ?? (presentation?.dominantKind === 'moon' ? 1 : 0), 0, 1);
  }



  async function fetchHeaderWeatherCurrent(host, locationMeta) {
    const url = new URL(HEADER_WEATHER_CURRENT_ENDPOINT, window.location.origin);
    url.searchParams.set('forecast_contract', 'four-day-v3');
    url.searchParams.set('latitude', String(locationMeta.latitude));
    url.searchParams.set('longitude', String(locationMeta.longitude));
    url.searchParams.set('timezone', normalizeHeaderWeatherTimeZone(locationMeta.timezone) || 'auto');
    url.searchParams.set('lang', getHeaderWeatherPressureLang(host));

    const response = await fetch(url.toString(), {
      mode: 'cors',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`Current weather lookup failed with status ${response.status}.`);
    }

    const payload = await response.json();
    const currentMeta = payload?.weatherMeta;
    if (!currentMeta || typeof currentMeta !== 'object') {
      throw new Error('Current weather lookup returned incomplete data.');
    }

    return {
      ...currentMeta,
      fetchedAt: getHeaderWeatherTimestampMs(currentMeta.fetchedAt) || getHeaderWeatherNowMs(),
      latitude: getHeaderWeatherFiniteNumber(currentMeta.latitude) ?? locationMeta.latitude,
      longitude: getHeaderWeatherFiniteNumber(currentMeta.longitude) ?? locationMeta.longitude,
      timezone: currentMeta.timezone || resolveHeaderWeatherTimeZone(host, locationMeta),
    };
  }

  async function resolveHeaderWeatherCurrent(host) {
    const weather = host?.__weatherWidgetInstance?.getState?.()?.weather;
    if (!weather?.stale && isHeaderWeatherCoordinateSelectionApplied(host) &&
        isHeaderWeatherCurrentMetaFresh(weather?.weatherMeta)) return weather.weatherMeta;
    const locationLabel = getHeaderWeatherLocationLabel(host);
    const locationMeta = await resolveHeaderWeatherLocationMeta(locationLabel);
    if (!locationMeta) {
      return null;
    }

    const cacheKey = `${normalizeHeaderWeatherLocationKey(locationLabel)}:${locationMeta.latitude.toFixed(4)}:${locationMeta.longitude.toFixed(4)}`;
    const cachedEntry = headerWeatherCurrentCache.get(cacheKey);
    if (cachedEntry?.value && cachedEntry.expiresAt > Date.now()) {
      return cachedEntry.value;
    }

    if (cachedEntry?.promise) {
      return cachedEntry.promise;
    }

    const promise = (async () => {
      try {
        const resolvedValue = await fetchHeaderWeatherCurrent(host, locationMeta);
        headerWeatherCurrentCache.set(cacheKey, {
          value: resolvedValue,
          expiresAt: Date.now() + HEADER_WEATHER_CURRENT_CACHE_TTL,
        });
        return resolvedValue;
      } catch (error) {
        headerWeatherCurrentCache.delete(cacheKey);
        throw error;
      }
    })();

    headerWeatherCurrentCache.set(cacheKey, { promise });
    return promise;
  }

  async function syncHeaderWeatherPreciseLocationMeta(host) {
    const root = host?.shadowRoot;
    if (!root) {
      return;
    }

    if (isHeaderWeatherTextManualLocation(host) || !isHeaderWeatherCoordinateSelectionApplied(host)) {
      return;
    }

    const widgetInstance = host.__weatherWidgetInstance;
    const locationQuery = getHeaderWeatherLocationLabel(host);
    const generation = host.__weatherLocationGeneration;
    const appliedLocation = widgetInstance?.getState?.()?.location;
    const selection = isHeaderWeatherManualCoordinateLocation(host) ? appliedLocation : null;
    const locationMeta = selection?.name ? {
      label: selection.name,
      regionLabel: getHeaderWeatherSelectedRegion(selection),
      countryCode: selection.countryCode,
    } : await resolveHeaderWeatherLocationMeta(locationQuery).catch(() => null);
    if (
      !locationMeta ||
      host.__weatherWidgetInstance !== widgetInstance ||
      host.__weatherLocationGeneration !== generation ||
      widgetInstance?.getState?.()?.location !== appliedLocation ||
      isHeaderWeatherTextManualLocation(host) ||
      !isHeaderWeatherCoordinateSelectionApplied(host) ||
      getHeaderWeatherLocationLabel(host) !== locationQuery
    ) {
      return;
    }

    const presentName = value => widgetInstance?.formatPlaceName?.(value, getHeaderWeatherPressureLang(host), locationMeta.countryCode) ?? value;
    if (locationMeta.areaResolved !== false && locationMeta.label) {
      const accessibleLocationLabel = String(presentName(locationMeta.label))
        .replace(/[\u200B\u00A0]/g, ' ')
        .trim();
      host.dataset.weatherResolvedLocationLabel = accessibleLocationLabel;
      host.dataset.weatherAreaState = 'resolved';
      restoreHeaderWeatherAreaLocationLabel(host);
    } else if (!host.dataset.weatherResolvedLocationLabel) {
      host.dataset.weatherAreaState = 'resolving';
      syncHeaderWeatherPublicLocationLabel(host);
    }

    const regionLabel = String(presentName(locationMeta.regionLabel) || '').trim();
    if (regionLabel) host.dataset.weatherRegionLabel = regionLabel;
    else delete host.dataset.weatherRegionLabel;
    const metaText = buildHeaderWeatherMetaText(resolveHeaderWeatherTimeZone(host, locationMeta), regionLabel);
    root.querySelectorAll('.weather-header-card__meta, .weather-header-dropdown__hero-meta')
      .forEach(node => {
        if (!node.matches?.('.weather-header-dropdown__hero-meta') || !isHeaderWeatherDropdownForecastSelected(host)) {
          if (node.textContent !== metaText) node.textContent = metaText;
        }
      });

    syncHeaderWeatherAttribution(host);
  }

  function restoreHeaderWeatherAreaLocationLabel(host) {
    const root = host?.shadowRoot;
    const accessibleLocationLabel = String(host?.dataset?.weatherResolvedLocationLabel || '').trim();
    if (!root || !accessibleLocationLabel) {
      return;
    }

    const displayLocationLabel = formatHeaderWeatherCityDistrictDisplayLabel(accessibleLocationLabel);
    let locationLabelChanged = false;
    root.querySelectorAll('.weather-header-card__location, .weather-location-selector__city, .weather-header-dropdown__hero-title > strong').forEach(node => {
      if (displayLocationLabel && displayLocationLabel !== node.textContent?.trim()) {
        node.textContent = displayLocationLabel;
        locationLabelChanged = true;
      }
      node.setAttribute('title', accessibleLocationLabel);
      node.setAttribute('aria-label', accessibleLocationLabel);
      delete node.dataset.weatherLocationState;
    });

    if (locationLabelChanged) {
      host.__weatherPlacementLockedOnce = false;
      scheduleHeaderWeatherMenuPlacement(host);
    }
  }

  function syncHeaderWeatherPublicLocationLabel(host) {
    const root = host?.shadowRoot;
    if (!root) {
      return;
    }

    if (isHeaderWeatherTextManualLocation(host)) {
      const manualLocationLabel = getHeaderWeatherLocationLabel(host);
      if (manualLocationLabel && manualLocationLabel !== host.__weatherManualLocationLabel) {
        host.__weatherManualLocationLabel = manualLocationLabel;
        host.__weatherCurrentMeta = null;
        resetHeaderWeatherReadingsState(host);
        scheduleHeaderWeatherReadingsSync(host);
      }
      return;
    }

    if (!isHeaderWeatherCoordinateSelectionApplied(host)) return;

    const hasDeviceCoordinates = Boolean(parseHeaderWeatherCoordinates(host.dataset.weatherLocation));
    if (hasDeviceCoordinates && host.dataset.weatherResolvedLocationLabel) {
      restoreHeaderWeatherAreaLocationLabel(host);
      return;
    }

    const state = host.dataset.weatherAreaState === 'unavailable' ? 'unavailable' : 'resolving';
    const statusText = getHeaderWeatherLocationStatusCopy(host, state);
    let locationLabelChanged = false;
    root.querySelectorAll('.weather-header-card__location, .weather-location-selector__city, .weather-header-dropdown__hero-title > strong').forEach(node => {
      const hidePending = state === 'resolving' && (
        host.dataset.weatherGeoPending === 'true' || !node.matches?.('.weather-header-dropdown__hero-title > strong')
      );
      const nextText = hidePending ? '' : statusText;
      if ((node.textContent?.trim() || '') !== nextText) {
        node.textContent = nextText;
        locationLabelChanged = true;
      }
      if (hidePending) {
        delete node.dataset.weatherLocationState;
        node.removeAttribute('title');
        node.removeAttribute('aria-label');
        node.removeAttribute('aria-live');
        return;
      }
      node.dataset.weatherLocationState = state;
      node.setAttribute('title', statusText);
      node.setAttribute('aria-label', statusText);
      node.setAttribute('aria-live', 'polite');
    });

    if (locationLabelChanged) {
      host.__weatherPlacementLockedOnce = false;
      scheduleHeaderWeatherMenuPlacement(host);
    }
  }

  function scheduleHeaderWeatherAreaLocationLabelRestore(host) {
    if (!host || host.__weatherLocationRestoreScheduled) {
      return;
    }

    host.__weatherLocationRestoreScheduled = true;
    window.queueMicrotask(() => {
      host.__weatherLocationRestoreScheduled = false;
      syncHeaderWeatherPublicLocationLabel(host);
    });
  }

  function syncHeaderWeatherAttribution(host) {
    const root = host?.shadowRoot;
    const body = root?.querySelector('.weather-header-dropdown__body');
    if (!body) {
      return;
    }

    let container = body.querySelector('.weather-header-attribution');
    if (!container) {
      container = document.createElement('div');
      container.className = 'weather-header-attribution';
      body.appendChild(container);
    }

    const active = host.__weatherWidgetInstance?.getState?.()?.weather;
    const currentMeta = active?.weatherMeta || host.__weatherCurrentMeta || {};
    const sources = [];
    const addSource = (label, url) => {
      const normalizedLabel = String(label || '').trim();
      const normalizedUrl = String(url || '').trim();
      if (!normalizedLabel || !normalizedUrl || sources.some(source => source.url === normalizedUrl)) {
        return;
      }
      sources.push({ label: normalizedLabel, url: normalizedUrl });
    };

    addSource(currentMeta.providerLabel ? `Weather: ${currentMeta.providerLabel}` : '', currentMeta.attributionUrl);
    const station = currentMeta.fieldSources?.cloudCover;
    if (station?.stationName && currentMeta.cloudObservation?.source === 'dwd-synop') {
      const km = Number.isFinite(station.stationDistanceMeters)
        ? new Intl.NumberFormat(getHeaderWeatherPressureLang(host), { maximumFractionDigits: 1, style: 'unit', unit: 'kilometer' }).format(station.stationDistanceMeters / 1000)
        : '';
      addSource(['DWD SYNOP', station.stationName, km].filter(Boolean).join(' · '),
        'https://opendata.dwd.de/weather/weather_reports/synoptic/germany/geojson/');
    }
    if (currentMeta.satelliteClouds?.type) addSource('EUMETSAT FCI', 'https://view.eumetsat.int/productviewer/productDetails/mtg_fd:rgb_cloudtype');
    const sourceTime = timestamp => {
      const ms = Date.parse(timestamp);
      if (!Number.isFinite(ms)) return '';
      return new Intl.DateTimeFormat(getHeaderWeatherPressureLang(host), {
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: currentMeta.timezone || host.__weatherTimeZone || 'UTC',
      }).format(ms);
    };
    const msg = currentMeta.satelliteClouds?.mask || currentMeta.satelliteClouds?.top;
    if (msg) addSource('EUMETSAT MSG · ' + sourceTime(msg.time),
      currentMeta.satelliteClouds?.mask ? 'https://view.eumetsat.int/productviewer/productDetails/msg_fes:clm'
        : 'https://view.eumetsat.int/productviewer/productDetails/msg_fes:cth');
    const pixel = currentMeta.satelliteClouds?.pixel;
    if (pixel?.source === 'knmi-mtg-cpp') {
      const thickness = Number.isFinite(pixel.opticalThickness) && pixel.cloudy
        ? ' · τ ' + new Intl.NumberFormat(getHeaderWeatherPressureLang(host), { maximumFractionDigits: 2 }).format(pixel.opticalThickness) : '';
      addSource('KNMI MTG-CPP · ' + sourceTime(pixel.time) + thickness, 'https://dataplatform.knmi.nl/dataset/mtg-cpp-products-1-0');
      addSource('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/');
    }
    const radar = currentMeta.radarObservation;
    if (radar?.source === 'dwd-radar') addSource('DWD Radar · ' + sourceTime(radar.time), 'https://www.dwd.de/DE/leistungen/radarprodukte/radarkomposit_rv.pdf?__blob=publicationFile&v=2');
    addSource(
      currentMeta.forecastProviderLabel ? `Forecast: ${currentMeta.forecastProviderLabel}` : '',
      currentMeta.forecastAttributionUrl
    );
    const cloudWind = currentMeta.cloudWind;
    if (cloudWind?.providerLabel) {
      const windLabel = { de: 'Höhenwind', en: 'Wind aloft', ru: 'Ветер на высоте', uk: 'Вітер на висоті' };
      addSource(`${windLabel[getHeaderWeatherPressureLang(host)] || windLabel.en}: ${cloudWind.providerLabel}`, cloudWind.attributionUrl);
    }
    const satellite = root.querySelector('.weather-header-dropdown__hero [data-weather-cloud-observed-at]');
    const observed = Date.parse(satellite?.dataset.weatherCloudObservedAt);
    if (Number.isFinite(observed)) {
      const time = new Intl.DateTimeFormat(getHeaderWeatherPressureLang(host), {
        hour: '2-digit', minute: '2-digit', timeZone: host.__weatherTimeZone || undefined,
      }).format(observed);
      addSource(`Meteosat · EUMETSAT · ${time}`, 'https://view.eumetsat.int/productviewer/productDetails/msg_fes:clm');
    }
    addSource('Address: OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright');

    const existing = container.children;
    if (existing?.length === sources.length && sources.every(({ label, url }, index) => {
      const link = existing[index];
      return link.tagName === 'A' && link.textContent === label && link.getAttribute('href') === url &&
        link.target === '_blank' && link.rel === 'noopener noreferrer';
    })) return;
    const links = sources.map(source => {
      const link = document.createElement('a');
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = source.label;
      return link;
    });
    container.replaceChildren(...links);
  }

  function ensureHeaderWeatherToggleArrowBase(host) {
    const toggleIcon = host?.shadowRoot?.querySelector('.weather-header-card__toggle-icon');
    if (!toggleIcon || toggleIcon.dataset.arrowBaseReady === 'inline-v2') {
      return toggleIcon;
    }

    stopHeaderWeatherToggleArrowAnimation(host);
    toggleIcon.dataset.arrowBaseReady = 'inline-v2';
    toggleIcon.textContent = '';
    toggleIcon.setAttribute('aria-hidden', 'true');
    toggleIcon.style.setProperty('background-image', "url('/assets/images/icons/chevron-down.png')", 'important');
    toggleIcon.style.setProperty('background-position', 'center', 'important');
    toggleIcon.style.setProperty('background-repeat', 'no-repeat', 'important');
    toggleIcon.style.setProperty('background-size', 'contain', 'important');
    toggleIcon.style.setProperty('width', '7.906px', 'important');
    toggleIcon.style.setProperty('height', '7.906px', 'important');
    toggleIcon.style.setProperty('flex', '0 0 7.906px', 'important');
    toggleIcon.style.setProperty('align-self', 'center', 'important');
    toggleIcon.style.setProperty('position', 'relative', 'important');
    toggleIcon.style.setProperty('left', 'auto', 'important');
    toggleIcon.style.setProperty('right', 'auto', 'important');
    toggleIcon.style.setProperty('top', 'auto', 'important');
    toggleIcon.style.setProperty('bottom', 'auto', 'important');
    toggleIcon.style.setProperty('margin', '0', 'important');
    toggleIcon.style.setProperty('opacity', '0.9');
    toggleIcon.style.setProperty('visibility', 'visible', 'important');
    toggleIcon.style.setProperty('transform-origin', '50% 50%', 'important');
    toggleIcon.style.setProperty('font-size', '0', 'important');
    toggleIcon.style.setProperty('line-height', '0', 'important');
    toggleIcon.style.setProperty('--arrow-shift-x', '0px', 'important');
    toggleIcon.style.setProperty('will-change', 'transform', 'important');
    toggleIcon.style.setProperty(
      'transition',
      'transform 0.44s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s ease',
      'important'
    );

    return toggleIcon;
  }

  function stopHeaderWeatherToggleArrowAnimation(host) {
    const animation = host?.__weatherToggleArrowAnimation;
    if (host) host.__weatherToggleArrowAnimation = null;
    animation?.cancel();
  }

  function playHeaderWeatherToggleArrowAnimation(host, toggleIcon, expanded) {
    stopHeaderWeatherToggleArrowAnimation(host);
    if (document.hidden || !host.isConnected || host.dataset.weatherMounted !== 'true' ||
      typeof toggleIcon.animate !== 'function') return;

    const styles = getComputedStyle(host);
    const durationText = styles.getPropertyValue('--site-arrow-activation-duration').trim().toLowerCase();
    const amount = Number.parseFloat(durationText);
    const duration = Number.isFinite(amount) && amount > 0
      ? amount * (durationText.endsWith('s') && !durationText.endsWith('ms') ? 1000 : 1) : 1800;
    const configuredTurns = Number.parseFloat(styles.getPropertyValue('--site-arrow-activation-turn-count'));
    const turns = Number.isFinite(configuredTurns) && configuredTurns > 0 ? configuredTurns : 3;
    const easing = styles.getPropertyValue('--site-arrow-activation-easing').trim() || 'cubic-bezier(0.65, 0.05, 0.15, 1)';
    try {
      const animation = toggleIcon.animate(
        [{ rotate: '0deg' }, { rotate: `${(expanded ? 1 : -1) * turns * 360}deg` }],
        { duration, easing }
      );
      host.__weatherToggleArrowAnimation = animation;
      const release = () => {
        if (host.__weatherToggleArrowAnimation === animation) host.__weatherToggleArrowAnimation = null;
      };
      animation.finished.then(release, release);
    } catch {
      // The CSS bounce and expanded-state orientation remain when WAAPI is unavailable.
    }
  }

  function syncHeaderWeatherToggleArrow(host) {
    const root = host?.shadowRoot;
    if (!root) {
      return;
    }

    const trigger = root.querySelector('.weather-header-trigger');
    const toggleIcon = ensureHeaderWeatherToggleArrowBase(host);
    if (!toggleIcon) {
      return;
    }

    const expanded = trigger?.getAttribute('aria-expanded') === 'true' || host.dataset.weatherExpanded === 'true';
    const previousExpanded = toggleIcon.dataset.arrowExpanded;
    toggleIcon.dataset.arrowExpanded = String(expanded);

    toggleIcon.classList.toggle('is-open', expanded);
    toggleIcon.style.setProperty(
      '--arrow-rotate',
      expanded ? HEADER_WEATHER_TOGGLE_ARROW_OPEN : HEADER_WEATHER_TOGGLE_ARROW_CLOSED,
      'important'
    );
    toggleIcon.style.removeProperty('transform');
    if (document.hidden || !host.isConnected || host.dataset.weatherMounted !== 'true') {
      stopHeaderWeatherToggleArrowAnimation(host);
    } else if (previousExpanded !== undefined && previousExpanded !== String(expanded)) {
      playHeaderWeatherToggleArrowAnimation(host, toggleIcon, expanded);
    }
  }

  function enforceHeaderWeatherToggleArrow(host) {
    syncHeaderWeatherToggleArrow(host);
  }

  function applyHeaderWeatherEqualMetricSpacing(rightColumn, _preferredGapPx = null) {
    if (!(rightColumn instanceof HTMLElement)) {
      return;
    }

    const lockedGapPx = 6;

    const conditionNode =
      rightColumn.querySelector(':scope > .weather-header-card__condition') ||
      rightColumn.querySelector(':scope > .weather-header-card__metrics-block > .weather-header-card__condition');
    const metricsBlockNode = rightColumn.querySelector(':scope > .weather-header-card__metrics-block');
    if (metricsBlockNode instanceof HTMLElement) {
      const metricsChildren = Array.from(metricsBlockNode.children).filter(
        node => node instanceof HTMLElement && node.style.getPropertyValue('display') !== 'none'
      );

      if (metricsChildren.length > 1) {
        const columnHeightPx = rightColumn.getBoundingClientRect().height;
        const resolvedHeightPx = Number.isFinite(columnHeightPx) && columnHeightPx > 0 ? columnHeightPx : null;

        rightColumn.style.setProperty('justify-content', 'flex-start', 'important');
        rightColumn.style.setProperty('row-gap', '0', 'important');
        rightColumn.style.setProperty('padding-top', '0', 'important');
        rightColumn.style.setProperty('padding-bottom', '0', 'important');
        metricsBlockNode.style.setProperty('justify-content', 'space-between', 'important');
        metricsBlockNode.style.setProperty('row-gap', '0', 'important');
        metricsBlockNode.style.setProperty('padding-top', '0', 'important');
        metricsBlockNode.style.setProperty('padding-bottom', '0', 'important');
        metricsBlockNode.style.setProperty('align-self', 'stretch', 'important');
        metricsBlockNode.style.setProperty('width', '100%', 'important');
        metricsBlockNode.style.setProperty('max-width', '100%', 'important');
        metricsBlockNode.style.setProperty('flex', '1 1 auto', 'important');
        if (resolvedHeightPx !== null) {
          metricsBlockNode.style.setProperty('height', `${resolvedHeightPx}px`, 'important');
          metricsBlockNode.style.setProperty('min-height', `${resolvedHeightPx}px`, 'important');
          metricsBlockNode.style.setProperty('max-height', `${resolvedHeightPx}px`, 'important');
        } else {
          metricsBlockNode.style.setProperty('height', '100%', 'important');
          metricsBlockNode.style.setProperty('min-height', '100%', 'important');
          metricsBlockNode.style.setProperty('max-height', '100%', 'important');
        }

        return;
      }
    }

    if (conditionNode instanceof HTMLElement && metricsBlockNode instanceof HTMLElement) {
      const gapPx = lockedGapPx;

      rightColumn.style.setProperty('justify-content', 'flex-start', 'important');
      rightColumn.style.setProperty('row-gap', `${gapPx}px`, 'important');
      rightColumn.style.setProperty('padding-top', `${gapPx}px`, 'important');
      rightColumn.style.setProperty('padding-bottom', `${gapPx}px`, 'important');
      metricsBlockNode.style.setProperty('justify-content', 'space-between', 'important');
      metricsBlockNode.style.setProperty('row-gap', '0', 'important');
      metricsBlockNode.style.setProperty('padding-top', '0', 'important');
      metricsBlockNode.style.setProperty('padding-bottom', '0', 'important');

      return;
    }

    const metricNodes = Array.from(
      rightColumn.querySelectorAll(
        ':scope > .weather-header-card__condition, :scope > .weather-header-card__metrics-block, :scope > .weather-header-card__chip'
      )
    ).filter(node => {
      if (!(node instanceof HTMLElement)) {
        return false;
      }
      const hiddenByDisplay = node.style.getPropertyValue('display') === 'none';
      const hiddenByVisibility = node.style.getPropertyValue('visibility') === 'hidden';
      const ariaHidden = node.getAttribute('aria-hidden') === 'true';
      return !hiddenByDisplay && !hiddenByVisibility && !ariaHidden;
    });

    if (metricNodes.length <= 1) {
      rightColumn.style.setProperty('justify-content', 'flex-start', 'important');
      rightColumn.style.setProperty('row-gap', '0', 'important');
      return;
    }

    rightColumn.style.setProperty('justify-content', 'flex-start', 'important');
    rightColumn.style.setProperty('row-gap', `${lockedGapPx}px`, 'important');
  }

  function syncHeaderWeatherRightColumnAlign(host, layoutRefs) {
    const { rightColumn, condition, pressureChip, humidityChip, infoPanel, titleBlock, tempRow } = layoutRefs || {};
    if (!(rightColumn instanceof HTMLElement)) {
      return;
    }

    // Read insets directly from infoPanel's already-applied top/bottom values.
    // This guarantees they match the left column regardless of execution order.
    const _infoPanelTop = infoPanel instanceof HTMLElement ? Number.parseFloat(infoPanel.style.top) : Number.NaN;
    const _infoPanelBottom = infoPanel instanceof HTMLElement ? Number.parseFloat(infoPanel.style.bottom) : Number.NaN;
    const _hostTopInset = Number.isFinite(Number(host?.__weatherCardTopInsetPx))
      ? Math.max(0, Number(host.__weatherCardTopInsetPx))
      : Number.isFinite(Number(host?.__weatherCardVerticalInsetPx))
        ? Math.max(0, Number(host.__weatherCardVerticalInsetPx))
        : 0;
    const _hostBottomInset = Number.isFinite(Number(host?.__weatherCardBottomInsetPx))
      ? Math.max(0, Number(host.__weatherCardBottomInsetPx))
      : Number.isFinite(Number(host?.__weatherCardVerticalInsetPx))
        ? Math.max(0, Number(host.__weatherCardVerticalInsetPx))
        : 0;
    const _resolvedTopInset = Number.isFinite(_infoPanelTop) && _infoPanelTop >= 0 ? _infoPanelTop : _hostTopInset;
    const _resolvedBottomInset =
      Number.isFinite(_infoPanelBottom) && _infoPanelBottom >= 0 ? _infoPanelBottom : _hostBottomInset;
    const rightTopInsetPx = _resolvedTopInset;
    const rightBottomInsetPx = _resolvedBottomInset;

    let metricsGroup = rightColumn.querySelector(':scope > .weather-header-card__metrics-block');
    if (!(metricsGroup instanceof HTMLElement)) {
      metricsGroup = document.createElement('div');
      metricsGroup.className = 'weather-header-card__metrics-block';
      rightColumn.appendChild(metricsGroup);
    }

    Array.from(metricsGroup.children).forEach(child => {
      if (
        child instanceof HTMLElement &&
        !/pressure|humid|влаж|feucht|волог|umid|humedad|давлен|тиск|druck|presion/i.test(child.textContent || '')
      ) {
        rightColumn.appendChild(child);
      }
    });

    const mountNode = (node, order) => {
      if (!(node instanceof HTMLElement)) {
        return;
      }

      if (node.parentElement !== rightColumn) {
        rightColumn.appendChild(node);
      }

      node.dataset.weatherMetricOrder = String(order);
    };

    mountNode(pressureChip, 2);
    mountNode(humidityChip, 3);

    if (metricsGroup instanceof HTMLElement) {
      if (condition instanceof HTMLElement) {
        if (condition.parentElement !== metricsGroup) {
          metricsGroup.insertBefore(condition, metricsGroup.firstChild);
        } else if (metricsGroup.firstElementChild !== condition) {
          metricsGroup.insertBefore(condition, metricsGroup.firstChild);
        }
        condition.dataset.weatherMetricOrder = '1';
      }

      [pressureChip, humidityChip].forEach(chip => {
        if (!(chip instanceof HTMLElement)) {
          return;
        }
        if (chip.parentElement !== metricsGroup) {
          metricsGroup.appendChild(chip);
        }
      });
    }

    [pressureChip, humidityChip].forEach(chip => {
      if (!(chip instanceof HTMLElement)) {
        return;
      }

      chip.style.setProperty('display', 'flex', 'important');
      chip.style.setProperty('visibility', 'visible', 'important');
      chip.style.setProperty('opacity', '1', 'important');
    });

    if (pressureChip instanceof HTMLElement) {
      pressureChip.dataset.weatherMetric = 'pressure';
    }

    if (humidityChip instanceof HTMLElement) {
      humidityChip.dataset.weatherMetric = 'humidity';
    }

    host.__weatherMetricsStructureReady = true;

    if (condition instanceof HTMLElement) {
      condition.style.setProperty('position', 'relative', 'important');
      condition.style.setProperty('order', '0', 'important');
      condition.style.setProperty('top', 'auto', 'important');
      condition.style.setProperty('right', '0', 'important');
      condition.style.setProperty('bottom', 'auto', 'important');
      condition.style.setProperty('left', 'auto', 'important');
      condition.style.setProperty('transform', 'none', 'important');
      condition.style.setProperty('margin', '0', 'important');
      condition.style.setProperty('width', '100%', 'important');
      condition.style.setProperty('max-width', '100%', 'important');
      condition.style.setProperty('min-width', '0', 'important');
      condition.style.setProperty('align-self', 'stretch', 'important');
      condition.style.setProperty('align-items', 'flex-end', 'important');
      condition.style.setProperty('text-align', 'right', 'important');

      condition.querySelectorAll('.weather-header-card__condition-line').forEach(line => {
        if (!(line instanceof HTMLElement)) {
          return;
        }
        line.style.setProperty('display', 'block', 'important');
        line.style.setProperty('width', '100%', 'important');
        line.style.setProperty('max-width', '100%', 'important');
        line.style.setProperty('text-align', 'right', 'important');
        line.style.setProperty('white-space', 'nowrap', 'important');
      });
    }

    [pressureChip, humidityChip].forEach(chip => {
      if (!(chip instanceof HTMLElement)) {
        return;
      }

      const isReferencePressure =
        chip.dataset.weatherPressureLayout === 'reference' ||
        chip.classList.contains('weather-header-card__chip--pressure-fallback') ||
        chip.dataset.weatherMetric === 'pressure';

      chip.style.setProperty('position', 'relative', 'important');
      chip.style.setProperty('top', 'auto', 'important');
      chip.style.setProperty('right', '0', 'important');
      chip.style.setProperty('bottom', 'auto', 'important');
      chip.style.setProperty('left', 'auto', 'important');
      chip.style.setProperty('transform', 'none', 'important');
      chip.style.setProperty('margin', '0', 'important');
      chip.style.setProperty('padding-left', '0', 'important');
      chip.style.setProperty('padding-right', '0', 'important');
      chip.style.setProperty('width', 'max-content', 'important');
      chip.style.setProperty('max-width', '100%', 'important');
      chip.style.setProperty('min-width', '0', 'important');
      chip.style.setProperty('align-self', 'flex-end', 'important');
      chip.style.setProperty('justify-content', 'flex-end', 'important');
      chip.style.setProperty('align-items', 'flex-end', 'important');
      chip.style.setProperty('gap', isReferencePressure ? '3px' : chip.style.gap, 'important');
      chip.style.setProperty('order', isReferencePressure ? '1' : '2', 'important');
    });

    const rightEdgeInsetPx = 2;

    rightColumn.style.setProperty('display', 'flex', 'important');
    rightColumn.style.setProperty('flex-direction', 'column', 'important');
    rightColumn.style.setProperty('position', 'absolute', 'important');
    rightColumn.style.setProperty('top', `${rightTopInsetPx}px`, 'important');
    rightColumn.style.setProperty('right', `${rightEdgeInsetPx}px`, 'important');
    rightColumn.style.setProperty('bottom', `${rightBottomInsetPx}px`, 'important');
    rightColumn.style.setProperty('left', 'auto', 'important');
    // height must be explicit (not auto) so space-between can spread children.
    rightColumn.style.setProperty('height', `calc(100% - ${rightTopInsetPx + rightBottomInsetPx}px)`, 'important');
    rightColumn.style.setProperty('min-height', `calc(100% - ${rightTopInsetPx + rightBottomInsetPx}px)`, 'important');
    rightColumn.style.setProperty('max-height', `calc(100% - ${rightTopInsetPx + rightBottomInsetPx}px)`, 'important');
    rightColumn.style.setProperty('justify-content', 'flex-start', 'important');
    rightColumn.style.setProperty('row-gap', '0', 'important');
    rightColumn.style.setProperty('align-items', 'flex-end', 'important');
    if (metricsGroup instanceof HTMLElement) {
      metricsGroup.style.setProperty('display', 'flex', 'important');
      metricsGroup.style.setProperty('flex-direction', 'column', 'important');
      metricsGroup.style.setProperty('align-items', 'flex-end', 'important');
      metricsGroup.style.setProperty('justify-content', 'space-between', 'important');
      metricsGroup.style.setProperty('row-gap', '0', 'important');
      metricsGroup.style.setProperty('margin', '0', 'important');
      metricsGroup.style.setProperty('padding-top', '0', 'important');
      metricsGroup.style.setProperty('padding-bottom', '0', 'important');
      metricsGroup.style.setProperty('width', '100%', 'important');
      metricsGroup.style.setProperty('max-width', '100%', 'important');
      metricsGroup.style.setProperty('align-self', 'stretch', 'important');
      metricsGroup.style.setProperty('height', '100%', 'important');
      metricsGroup.style.setProperty('min-height', '100%', 'important');
      metricsGroup.style.setProperty('max-height', '100%', 'important');
      metricsGroup.style.setProperty('flex', '1 1 auto', 'important');
      metricsGroup.style.setProperty('order', '2', 'important');
      metricsGroup.dataset.weatherMetricOrder = '2';
    }

    rightColumn.style.setProperty('padding', '0', 'important');
    rightColumn.style.setProperty('box-sizing', 'border-box', 'important');

    // Measure intrinsic content, without adding the previous reserved gap again.
    rightColumn.style.setProperty('width', 'max-content', 'important');
    rightColumn.style.setProperty('min-width', '0', 'important');
    rightColumn.style.setProperty('max-width', 'none', 'important');
    const measuredRightColumnWidth = Math.ceil(rightColumn.getBoundingClientRect().width || 0);
    const reservedRightColumnWidth = Math.max(111, measuredRightColumnWidth) + 12 + Math.max(0, rightEdgeInsetPx);
    host.__weatherRightColumnAnchorWidth = reservedRightColumnWidth;

    rightColumn.style.setProperty('width', `${reservedRightColumnWidth}px`, 'important');
    rightColumn.style.setProperty('min-width', `${reservedRightColumnWidth}px`, 'important');
    rightColumn.style.setProperty('max-width', `${reservedRightColumnWidth}px`, 'important');

    if (infoPanel instanceof HTMLElement) {
      infoPanel.style.setProperty('width', `calc(100% - ${reservedRightColumnWidth}px)`, 'important');
      infoPanel.style.setProperty('max-width', `calc(100% - ${reservedRightColumnWidth}px)`, 'important');
      infoPanel.style.setProperty('min-width', '0', 'important');
      infoPanel.style.setProperty('box-sizing', 'border-box', 'important');
      infoPanel.style.setProperty('overflow', 'hidden', 'important');
    }

    let preferredGapPx = null;
    if (infoPanel instanceof HTMLElement && titleBlock instanceof HTMLElement && tempRow instanceof HTMLElement) {
      // Insets are already resolved from infoPanel at the top of this function; just reaffirm.
      rightColumn.style.setProperty('top', `${rightTopInsetPx}px`, 'important');
      rightColumn.style.setProperty('bottom', `${rightBottomInsetPx}px`, 'important');
      // Use the infoPanel's actual rendered height as the explicit column height.
      // calc(100% - N) may not work when the containing block uses height:auto.
      const infoPanelH = infoPanel.getBoundingClientRect().height;
      const cardNode = rightColumn.closest('.weather-header-card');
      const cardH = cardNode instanceof HTMLElement ? cardNode.getBoundingClientRect().height : 0;
      const availableColumnH = cardH > 0 ? Math.max(0, cardH - rightTopInsetPx - rightBottomInsetPx) : null;
      const resolvedH =
        availableColumnH !== null && availableColumnH > 0 ? availableColumnH : infoPanelH > 0 ? infoPanelH : null;
      if (resolvedH !== null) {
        rightColumn.style.setProperty('height', `${resolvedH}px`, 'important');
        rightColumn.style.setProperty('min-height', `${resolvedH}px`, 'important');
        rightColumn.style.setProperty('max-height', `${resolvedH}px`, 'important');
      } else {
        rightColumn.style.setProperty('height', `calc(100% - ${rightTopInsetPx + rightBottomInsetPx}px)`, 'important');
        rightColumn.style.setProperty(
          'min-height',
          `calc(100% - ${rightTopInsetPx + rightBottomInsetPx}px)`,
          'important'
        );
        rightColumn.style.setProperty(
          'max-height',
          `calc(100% - ${rightTopInsetPx + rightBottomInsetPx}px)`,
          'important'
        );
      }

      const leftGap = tempRow.getBoundingClientRect().top - titleBlock.getBoundingClientRect().bottom;
      if (Number.isFinite(leftGap) && leftGap >= 0) {
        preferredGapPx = Math.round(leftGap * 100) / 100;
      }
    }

    applyHeaderWeatherEqualMetricSpacing(rightColumn, preferredGapPx);
    window.requestAnimationFrame(() => applyHeaderWeatherEqualMetricSpacing(rightColumn, preferredGapPx));
  }

  function scheduleHeaderWeatherMenuPlacement(host) {
    if (!host) {
      return;
    }

    if (scheduleHeaderWeatherMenuPlacement.__frameId) {
      window.cancelAnimationFrame(scheduleHeaderWeatherMenuPlacement.__frameId);
    }

    scheduleHeaderWeatherMenuPlacement.__frameId = window.requestAnimationFrame(() => {
      scheduleHeaderWeatherMenuPlacement.__frameId = 0;
      enforceHeaderWeatherMenuPlacement(host);
    });
  }

  function syncHeaderWeatherDropdownPlacement(host) {
    const dropdown = host?.shadowRoot?.querySelector('.weather-header-dropdown');
    const frame = dropdown?.parentElement;
    const header = host?.closest('header.header');
    const parent = frame?.offsetParent;
    if (!dropdown || !header || !parent) return;

    const topGap = 16;
    const bottomGap = 10;
    const viewportTop = window.visualViewport?.offsetTop || 0;
    const viewportBottom = viewportTop + (window.visualViewport?.height || window.innerHeight);
    const mobile = window.innerWidth <= 900;
    let top = viewportTop + topGap;
    if (mobile) {
      const distance = `${header.offsetHeight}px`;
      if (header.style.getPropertyValue('--weather-curtain-distance') !== distance) {
        header.style.setProperty('--weather-curtain-distance', distance);
      }
      if (!header.hasAttribute('data-weather-curtain-ready')) header.setAttribute('data-weather-curtain-ready', '');
    } else {
      const visibleBottoms = [header, ...header.querySelectorAll('.top-row, .nav-main, .social-bar')]
        .flatMap(node => {
          const rect = node.getBoundingClientRect();
          const style = window.getComputedStyle(node);
          const visible = rect.height > 0 && rect.width > 0 && style.display !== 'none' &&
            style.visibility !== 'hidden' && Number.parseFloat(style.opacity || '1') > 0.02;
          return visible ? [rect.bottom] : [];
        });
      if (!visibleBottoms.length) return;
      top = Math.max(viewportTop, ...visibleBottoms) + topGap;
    }

    const parentRect = parent.getBoundingClientRect();
    const scale = parent.offsetHeight > 0 ? parentRect.height / parent.offsetHeight : 1;
    if (!Number.isFinite(scale) || scale <= 0) return;
    const localTop = (top - parentRect.top) / scale - (parent.clientTop || 0) + (parent.scrollTop || 0);
    const availableHeight = Math.max(0, (viewportBottom - top - bottomGap) / scale);
    const frameTop = `${localTop.toFixed(2)}px`;
    const panelHeight = mobile ? `${availableHeight.toFixed(2)}px` : `min(78dvh, ${availableHeight.toFixed(2)}px)`;
    if (frame.style.getPropertyValue('top') !== frameTop) frame.style.setProperty('top', frameTop, 'important');
    if (dropdown.style.getPropertyValue('max-height') !== panelHeight) dropdown.style.setProperty('max-height', panelHeight, 'important');
  }

  function bindHeaderWeatherLayoutObserver(host) {
    if (!host?.shadowRoot || host.__weatherLayoutObserver) {
      return;
    }

    const observer = new MutationObserver(records => {
      if (host.__weatherPlacementApplying) {
        return;
      }
      const panelSelector = '.weather-header-dropdown';
      if (records.every(record => record.target.closest?.(panelSelector) ||
        [...record.addedNodes, ...record.removedNodes].every(node => node.matches?.(panelSelector)))) return;
      scheduleHeaderWeatherMenuPlacement(host);
    });

    observer.observe(host.shadowRoot, {
      childList: true,
      subtree: true,
    });

    host.__weatherLayoutObserver = observer;

    if (typeof ResizeObserver === 'function') {
      let previousWidth = -1;
      let previousHeight = -1;
      const sizeObserver = new ResizeObserver(entries => {
        const { width, height } = entries[0].contentRect;
        if (width === previousWidth && height === previousHeight) {
          return;
        }
        previousWidth = width;
        previousHeight = height;
        // The header grid can settle after window.resize; remeasure the final preview size.
        resetHeaderWeatherPreviewLayoutState(host);
        host.__weatherPlacementLockedOnce = false;
        scheduleHeaderWeatherMenuPlacement(host);
      });
      sizeObserver.observe(host);
      host.__weatherSizeObserver = sizeObserver;
    }
  }

  function resetHeaderWeatherPreviewLayoutState(host) {
    if (!host) {
      return;
    }

    host.__weatherPreviewLayoutReady = false;
    host.__weatherMetricsStructureReady = false;
    host.__weatherRightColumnAnchorWidth = 0;
    host.__weatherTextInsetLocked = undefined;
  }

  function scheduleHeaderBrandColumnAlign(hostOverride) {
    if (typeof window === 'undefined') {
      syncHeaderBrandColumnAlign(hostOverride);
      return;
    }

    if (scheduleHeaderBrandColumnAlign.__frameId) {
      window.cancelAnimationFrame(scheduleHeaderBrandColumnAlign.__frameId);
    }

    scheduleHeaderBrandColumnAlign.__frameId = window.requestAnimationFrame(() => {
      scheduleHeaderBrandColumnAlign.__frameId = 0;
      syncHeaderBrandColumnAlign(hostOverride);
    });
  }

  function ensureHeaderWeatherInfoPanel(root, topRow, titleBlock, bottom) {
    const panelHost =
      topRow instanceof HTMLElement
        ? topRow
        : titleBlock?.parentElement instanceof HTMLElement
          ? titleBlock.parentElement
          : root.querySelector('.weather-header-card__content') instanceof HTMLElement
            ? root.querySelector('.weather-header-card__content')
            : root.querySelector('.weather-header-card') instanceof HTMLElement
              ? root.querySelector('.weather-header-card')
              : null;

    if (!(panelHost instanceof HTMLElement)) {
      return null;
    }

    const duplicatePanels = Array.from(
      root.querySelectorAll('.weather-header-card__info-panel, .weather-header-card__left-stack')
    );
    let infoPanel = duplicatePanels[0] instanceof HTMLElement ? duplicatePanels[0] : null;

    duplicatePanels.slice(1).forEach(panel => {
      if (!(panel instanceof HTMLElement)) {
        return;
      }
      while (panel.firstChild) {
        if (infoPanel instanceof HTMLElement) {
          infoPanel.appendChild(panel.firstChild);
        } else {
          panel.firstChild.remove();
        }
      }
      panel.remove();
    });

    if (!(infoPanel instanceof HTMLElement)) {
      infoPanel = document.createElement('div');
      infoPanel.className = 'weather-header-card__info-panel weather-header-card__left-stack';
    } else if (!infoPanel.classList.contains('weather-header-card__info-panel')) {
      infoPanel.classList.add('weather-header-card__info-panel');
    }

    if (infoPanel.parentElement !== panelHost) {
      panelHost.insertBefore(infoPanel, panelHost.firstChild);
    }

    const titleBlocks = Array.from(root.querySelectorAll('.weather-header-card__title-block'));
    titleBlocks.forEach((block, index) => {
      if (!(block instanceof HTMLElement)) {
        return;
      }
      if (index === 0) {
        if (block.parentElement !== infoPanel) {
          infoPanel.appendChild(block);
        }
        return;
      }
      block.remove();
    });

    if (titleBlock instanceof HTMLElement && titleBlock.parentElement !== infoPanel) {
      infoPanel.appendChild(titleBlock);
    }

    let tempRow = infoPanel.querySelector('.weather-header-card__temp-row');
    if (!(tempRow instanceof HTMLElement)) {
      tempRow = document.createElement('div');
      tempRow.className = 'weather-header-card__temp-row';
    }

    if (bottom instanceof HTMLElement) {
      const temperature = bottom.querySelector('.weather-header-card__temperature');
      const chips = bottom.querySelector('.weather-header-card__chips');
      if (temperature instanceof HTMLElement && temperature.parentElement !== tempRow) {
        tempRow.appendChild(temperature);
      }
      if (chips instanceof HTMLElement && chips.parentElement !== tempRow) {
        tempRow.appendChild(chips);
      }
      bottom.style.setProperty('display', 'none', 'important');
    }

    const panelTemperature = infoPanel.querySelector('.weather-header-card__temperature');
    const panelChips = infoPanel.querySelector('.weather-header-card__chips');
    if (panelTemperature instanceof HTMLElement && panelTemperature.parentElement !== tempRow) {
      tempRow.appendChild(panelTemperature);
    }
    if (panelChips instanceof HTMLElement && panelChips.parentElement !== tempRow) {
      tempRow.appendChild(panelChips);
    }

    if (tempRow.parentElement !== infoPanel) {
      infoPanel.appendChild(tempRow);
    }

    if (titleBlock instanceof HTMLElement && titleBlock.nextElementSibling !== tempRow) {
      infoPanel.appendChild(tempRow);
    }

    return infoPanel;
  }

  function ensureHeaderWeatherMenuToggleAnchor(root, card) {
    const toggle = root.querySelector('.weather-header-card__toggle');
    const anchor = card instanceof HTMLElement ? card : root.querySelector('.weather-header-card');
    if (!(toggle instanceof HTMLElement) || !(anchor instanceof HTMLElement)) {
      return null;
    }

    if (toggle.parentElement !== anchor) {
      anchor.appendChild(toggle);
    }

    toggle.style.setProperty('position', 'absolute', 'important');
    toggle.style.setProperty('left', '50%', 'important');
    toggle.style.setProperty('right', 'auto', 'important');
    toggle.style.setProperty('top', 'auto', 'important');
    toggle.style.setProperty('bottom', 'var(--header-weather-menu-toggle-bottom, 4px)', 'important');
    toggle.style.setProperty('transform', 'translateX(-50%)', 'important');
    toggle.style.setProperty('z-index', '130', 'important');
    toggle.style.setProperty('margin', '0', 'important');
    toggle.style.setProperty('pointer-events', 'auto', 'important');

    return toggle;
  }

  function syncHeaderWeatherMetaWidthToEyebrow(host, refs = {}) {
    const root =
      host instanceof ShadowRoot || host instanceof DocumentFragment ? host : host?.shadowRoot || refs.root || null;
    if (!(root instanceof ShadowRoot || root instanceof DocumentFragment)) {
      return;
    }

    const meta = refs.meta instanceof HTMLElement ? refs.meta : root.querySelector('.weather-header-card__meta');
    const eyebrow =
      refs.eyebrow instanceof HTMLElement ? refs.eyebrow : root.querySelector('.weather-header-card__eyebrow');
    if (!(meta instanceof HTMLElement) || !(eyebrow instanceof HTMLElement)) {
      return;
    }

    const measureTextRect = node => {
      if (!(node instanceof HTMLElement) || !node.firstChild) {
        return null;
      }

      const range = document.createRange();
      range.selectNodeContents(node);
      const textBox = range.getBoundingClientRect();
      range.detach?.();
      return textBox.width > 0 ? textBox : null;
    };

    const eyebrowTextBox = measureTextRect(eyebrow) || eyebrow.getBoundingClientRect();
    const targetWidthPx = Math.round((eyebrowTextBox.width || 0) * 10) / 10;
    if (!Number.isFinite(targetWidthPx) || targetWidthPx <= 0) {
      return;
    }

    const renderMetaSegments = () => {
      const rawText = String(meta.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!rawText) {
        return {};
      }

      const chunks = rawText
        .split(/\s*·\s*/u)
        .map(chunk => chunk.trim())
        .filter(Boolean);
      if (chunks.length < 2) {
        return {};
      }

      const [timeText, weekdayText, ...regionChunks] = chunks;
      const regionText = regionChunks.join(' · ');
      if (!timeText || !regionText) {
        return {};
      }

      const currentTime = meta.querySelector(':scope > .weather-header-card__meta-time')?.textContent || '';
      const currentWeekday = meta.querySelector(':scope > .weather-header-card__meta-weekday')?.textContent || '';
      const currentRegion = meta.querySelector(':scope > .weather-header-card__meta-region')?.textContent || '';
      if (currentTime === timeText && currentWeekday === weekdayText && currentRegion === regionText) {
        return {
          timeNode: meta.querySelector(':scope > .weather-header-card__meta-time'),
          weekdayNode: meta.querySelector(':scope > .weather-header-card__meta-weekday'),
          regionNode: meta.querySelector(':scope > .weather-header-card__meta-region'),
          separatorNodes: Array.from(meta.querySelectorAll(':scope > .weather-header-card__meta-separator')),
        };
      }

      const createPart = (className, text) => {
        const part = document.createElement('span');
        part.className = className;
        part.textContent = text;
        part.title = text;
        return part;
      };
      const timeNode = createPart('weather-header-card__meta-time', timeText);
      const weekdayNode = createPart('weather-header-card__meta-weekday', weekdayText);
      const regionNode = createPart('weather-header-card__meta-region', regionText);
      const separatorOne = createPart('weather-header-card__meta-separator', ' · ');
      const separatorTwo = createPart('weather-header-card__meta-separator', ' · ');

      meta.replaceChildren(timeNode, separatorOne, weekdayNode, separatorTwo, regionNode);

      return {
        timeNode,
        weekdayNode,
        regionNode,
        separatorNodes: [separatorOne, separatorTwo],
      };
    };

    const computed = window.getComputedStyle(meta);
    if (!meta.dataset.weatherMetaBaseFontSize) {
      meta.dataset.weatherMetaBaseFontSize = String(Number.parseFloat(computed.fontSize) || 10.2);
    }
    if (!meta.dataset.weatherMetaBaseLineHeight) {
      meta.dataset.weatherMetaBaseLineHeight = String(Number.parseFloat(computed.lineHeight) || 12);
    }

    let fontSizePx = Number.parseFloat(meta.dataset.weatherMetaBaseFontSize) || 10.2;
    let lineHeightPx = Number.parseFloat(meta.dataset.weatherMetaBaseLineHeight) || Math.max(10, fontSizePx * 1.18);
    let letterSpacingPx = 0.1;
    const minFontSizePx = 6.8;
    const minLetterSpacingPx = -0.12;
    const maxLetterSpacingPx = 1.15;
    const { timeNode, weekdayNode, regionNode, separatorNodes = [] } = renderMetaSegments();
    const regionCharacterCount = Array.from((regionNode?.textContent || '').trim()).length;
    const allowedRegionOverflowPx =
      regionCharacterCount > 12 ? Math.min(18, Math.max(6, (regionCharacterCount - 12) * 0.85)) : 0;

    const applyMetaTypography = () => {
      const fontSize = Number(fontSizePx.toFixed(2));
      const timeFontSize = Number((fontSizePx + 2).toFixed(2));
      const regionLiftPx = regionCharacterCount > 14 ? 0.25 : regionCharacterCount > 9 ? 0.8 : 1.15;
      const regionFontSize = Number((fontSizePx + regionLiftPx).toFixed(2));
      const lineHeight = Number(Math.max(lineHeightPx, timeFontSize * 1.08).toFixed(2));
      const letterSpacing = Number(letterSpacingPx.toFixed(3));

      meta.style.setProperty('display', 'block', 'important');
      meta.style.setProperty('width', `${targetWidthPx}px`, 'important');
      meta.style.setProperty('min-width', `${targetWidthPx}px`, 'important');
      meta.style.setProperty('max-width', `${targetWidthPx + allowedRegionOverflowPx}px`, 'important');
      meta.style.setProperty('font-size', `${fontSize}px`, 'important');
      meta.style.setProperty('line-height', `${lineHeight}px`, 'important');
      meta.style.setProperty('letter-spacing', `${letterSpacing}px`, 'important');
      meta.style.setProperty('white-space', 'nowrap', 'important');
      meta.style.setProperty('overflow', 'visible', 'important');
      meta.style.setProperty('text-overflow', 'clip', 'important');
      meta.style.setProperty('transform', 'none', 'important');
      meta.style.setProperty('transform-origin', 'left center', 'important');

      [timeNode, weekdayNode, regionNode, ...separatorNodes].forEach(node => {
        if (!(node instanceof HTMLElement)) {
          return;
        }
        node.style.setProperty('display', 'inline-block', 'important');
        node.style.setProperty('line-height', `${lineHeight}px`, 'important');
        node.style.setProperty('letter-spacing', `${letterSpacing}px`, 'important');
        node.style.setProperty('white-space', 'pre', 'important');
        node.style.setProperty('vertical-align', 'baseline', 'important');
      });

      if (timeNode instanceof HTMLElement) {
        timeNode.style.setProperty('font-size', `${timeFontSize}px`, 'important');
      }
      if (weekdayNode instanceof HTMLElement) {
        weekdayNode.style.setProperty('font-size', `${fontSize}px`, 'important');
      }
      if (regionNode instanceof HTMLElement) {
        regionNode.style.setProperty('font-size', `${regionFontSize}px`, 'important');
      }
      separatorNodes.forEach(node => {
        if (node instanceof HTMLElement) {
          node.style.setProperty('font-size', `${fontSize}px`, 'important');
        }
      });
    };

    applyMetaTypography();

    let fitGuard = 0;
    let metaTextBox = measureTextRect(meta);
    while (
      fitGuard < 20 &&
      metaTextBox?.width > targetWidthPx + allowedRegionOverflowPx + 0.35 &&
      fontSizePx > minFontSizePx
    ) {
      fontSizePx = Number(Math.max(minFontSizePx, fontSizePx - 0.2).toFixed(2));
      lineHeightPx = Number(Math.max(9.1, fontSizePx * 1.18).toFixed(2));
      letterSpacingPx = Number(Math.max(minLetterSpacingPx, letterSpacingPx - 0.025).toFixed(3));
      applyMetaTypography();
      metaTextBox = measureTextRect(meta);
      fitGuard += 1;
    }

    metaTextBox = measureTextRect(meta);
    const characterCount = Array.from((meta.textContent || '').trim()).length;
    if (
      metaTextBox?.width > 0 &&
      characterCount > 1 &&
      allowedRegionOverflowPx <= 0 &&
      metaTextBox.width < targetWidthPx - 0.35
    ) {
      const stretchPx = (targetWidthPx - metaTextBox.width) / (characterCount - 1);
      letterSpacingPx = Number(
        Math.min(maxLetterSpacingPx, Math.max(letterSpacingPx, letterSpacingPx + stretchPx)).toFixed(3)
      );
      applyMetaTypography();
    }
  }

  function syncHeaderWeatherLeftTextColumn(host, layoutRefs) {
    const {
      eyebrow,
      titleBlock,
      locationRow,
      locationLabel,
      meta,
      tempRow,
      locationCurrent,
      infoPanel,
      feelsLikeChip,
    } = layoutRefs || {};

    const resetNode = node => {
      if (!(node instanceof HTMLElement)) {
        return;
      }

      node.style.setProperty('margin-left', '0', 'important');
      node.style.setProperty('margin-right', '0', 'important');
      node.style.setProperty('padding-left', '0', 'important');
      node.style.setProperty('transform', 'none', 'important');
    };

    resetNode(infoPanel);
    resetNode(titleBlock);
    resetNode(eyebrow);
    resetNode(locationRow);
    resetNode(locationLabel);
    resetNode(locationCurrent);
    resetNode(meta);
    resetNode(tempRow);
    if (feelsLikeChip instanceof HTMLElement && feelsLikeChip.dataset.weatherFeelsLayout !== 'custom') {
      resetNode(feelsLikeChip);
    }

    if (meta instanceof HTMLElement) {
      meta.style.setProperty('display', 'block', 'important');
      meta.style.setProperty('text-align', 'left', 'important');
    }

    if (tempRow instanceof HTMLElement) {
      tempRow.style.setProperty('position', 'relative', 'important');
      tempRow.style.setProperty('left', '0', 'important');
      tempRow.style.setProperty('right', 'auto', 'important');
      tempRow.style.setProperty('bottom', 'auto', 'important');
      tempRow.style.setProperty('justify-content', 'flex-start', 'important');
      const temperatureNode = tempRow.querySelector('.weather-header-card__temperature');
      resetNode(temperatureNode);
      if (temperatureNode instanceof HTMLElement) {
        temperatureNode.style.setProperty('display', 'inline-flex', 'important');
        temperatureNode.style.setProperty('flex-direction', 'row', 'important');
        temperatureNode.style.setProperty('align-items', 'baseline', 'important');
        temperatureNode.style.setProperty('justify-content', 'flex-start', 'important');
        temperatureNode.style.setProperty('align-self', 'flex-start', 'important');
        temperatureNode.style.setProperty('text-align', 'left', 'important');
        temperatureNode.style.setProperty('width', 'max-content', 'important');
      }
      const tempValueNode = tempRow.querySelector('.weather-header-card__temperature-value');
      resetNode(tempValueNode);
      if (tempValueNode instanceof HTMLElement) {
        tempValueNode.style.setProperty('display', 'inline-block', 'important');
        tempValueNode.style.setProperty('text-align', 'left', 'important');
      }
    }

    if (feelsLikeChip instanceof HTMLElement && feelsLikeChip.dataset.weatherFeelsLayout !== 'custom') {
      feelsLikeChip.style.setProperty('margin-left', '0', 'important');
      feelsLikeChip.style.setProperty('padding-left', '0', 'important');
      feelsLikeChip.style.removeProperty('width');
      feelsLikeChip.style.removeProperty('min-width');
      feelsLikeChip.style.removeProperty('max-width');
    }

    syncHeaderWeatherMetaWidthToEyebrow(host, { eyebrow, meta });
  }

  function ensureHeaderWeatherPreviewMetricsVisible(host) {
    const root = host?.shadowRoot;
    if (!root) {
      return false;
    }

    const metricsRoot =
      root.querySelector('.weather-header-card__right-column') ||
      root.querySelector('.weather-header-card__metrics-block');
    const hasPressure =
      metricsRoot?.querySelector('[data-weather-metric="pressure"], .weather-header-card__chip--pressure-fallback') ||
      null;
    const hasHumidity =
      metricsRoot?.querySelector('[data-weather-metric="humidity"], .weather-header-card__chip--humidity-fallback') ||
      null;
    const hasCondition = metricsRoot?.querySelector('.weather-header-card__condition');

    if (hasPressure && hasHumidity && hasCondition) {
      return true;
    }

    if (host?.__weatherPlacementApplying) {
      if (host.__weatherEnsureMetricsRetryTimer) {
        window.clearTimeout(host.__weatherEnsureMetricsRetryTimer);
      }

      host.__weatherEnsureMetricsRetryTimer = window.setTimeout(() => {
        host.__weatherEnsureMetricsRetryTimer = null;
        host.__weatherPreviewLayoutReady = false;
        host.__weatherMetricsStructureReady = false;
        enforceHeaderWeatherMenuPlacement(host);
      }, 60);

      return false;
    }

    host.__weatherPreviewLayoutReady = false;
    host.__weatherMetricsStructureReady = false;
    enforceHeaderWeatherMenuPlacement(host);
    return Boolean(
      metricsRoot?.querySelector('[data-weather-metric="pressure"], .weather-header-card__chip--pressure-fallback')
    );
  }

  function sanitizeHeaderWeatherBottomRow(tempRow, chips) {
    if (!(tempRow instanceof HTMLElement)) {
      return null;
    }

    Array.from(tempRow.querySelectorAll('.weather-header-card__chip')).forEach(chip => {
      const chipText = (chip.textContent || '').toLowerCase();
      const isFeelsLike = /gef|ощущ|feels|відчува|apparent/.test(chipText);
      const isWind = /wind|ветер|вітер/.test(chipText);
      const isMetric = /pressure|давлен|тиск|druck|presion|humid|влаж|feucht|волог|umid|humedad/.test(chipText);

      if (isWind || isMetric) {
        if (chips instanceof HTMLElement) {
          chips.appendChild(chip);
        } else {
          chip.remove();
        }
        chip.style.setProperty('display', 'none', 'important');
        return;
      }

      if (!isFeelsLike) {
        chip.remove();
      }
    });

    const feelsCandidates = Array.from(
      tempRow.querySelectorAll('.weather-header-card__chip--feels-like, .weather-header-card__chip')
    ).filter(chip => /gef|ощущ|feels|відчува|apparent/i.test(chip.textContent || ''));

    const primary = feelsCandidates[0] || null;
    feelsCandidates.slice(1).forEach(chip => chip.remove());

    if (primary instanceof HTMLElement) {
      primary.classList.add('weather-header-card__chip--feels-like');
      primary.style.removeProperty('display');
      primary.style.setProperty('display', 'flex', 'important');
      primary.style.setProperty('visibility', 'visible', 'important');
      primary.style.setProperty('opacity', '1', 'important');
    }

    return primary;
  }

  function buildHeaderWeatherCelsiusUnitMarkup(numberText) {
    const numberNode = document.createElement('span');
    const unitNode = document.createElement('span');
    numberNode.className = 'weather-header-card__feels-temp-number';
    unitNode.className = 'weather-header-card__feels-temp-unit';
    numberNode.textContent = numberText;
    unitNode.textContent = HEADER_WEATHER_CELSIUS_SUFFIX;
    return { numberNode, unitNode };
  }

  function alignHeaderWeatherFeelsLikeRow(feelsLikeChip, labelEl, layoutRefs) {
    const { tempRow, eyebrow } = layoutRefs || {};
    if (!(feelsLikeChip instanceof HTMLElement) || !(labelEl instanceof HTMLElement)) {
      return;
    }

    const valueEl =
      feelsLikeChip.querySelector('.weather-header-card__feels-value, .weather-header-card__feels-row') || null;
    const prefixEl = valueEl?.querySelector('.weather-header-card__feels-prefix') || null;
    const tempEl = valueEl?.querySelector('.weather-header-card__feels-temp') || null;
    if (!(valueEl instanceof HTMLElement) || !(prefixEl instanceof HTMLElement) || !(tempEl instanceof HTMLElement)) {
      return;
    }

    const feelsLang = normalizeLangCode(document.documentElement.lang || 'ru');
    const labelFontPx = HEADER_WEATHER_FEELS_LABEL_FONT_SIZE_PX;
    const valueColumnGapPx = 'clamp(3px, 1vw, 7px)';
    const isGermanFeels = feelsLang === 'de';
    const feelsRowGapPx = 'clamp(1px, 0.7vw, 4px)';
    const labelLineHeightPx = labelFontPx;
    const prefixFontPx = isGermanFeels ? 5.7 : feelsLang === 'en' ? 5.2 : labelFontPx;
    const prefixLineHeightPx = prefixFontPx;

    labelEl.style.setProperty('display', 'block', 'important');
    labelEl.style.setProperty('font-size', `${labelFontPx}px`, 'important');
    labelEl.style.setProperty('line-height', `${labelLineHeightPx}px`, 'important');
    labelEl.style.setProperty('letter-spacing', `${HEADER_WEATHER_FEELS_LABEL_LETTER_SPACING_PX}px`, 'important');
    labelEl.style.setProperty('font-weight', '400', 'important');
    labelEl.style.setProperty('margin', '0', 'important');
    labelEl.style.setProperty('opacity', '0.92', 'important');
    labelEl.style.setProperty('white-space', 'nowrap', 'important');
    labelEl.style.setProperty('text-align', 'right', 'important');
    labelEl.style.setProperty('align-self', 'flex-end', 'important');
    labelEl.style.setProperty('justify-self', 'end', 'important');
    labelEl.style.setProperty('width', 'max-content', 'important');
    labelEl.style.setProperty('min-width', 'max-content', 'important');

    valueEl.style.setProperty('display', 'flex', 'important');
    valueEl.style.setProperty('flex-direction', 'row', 'important');
    valueEl.style.setProperty('flex-wrap', 'nowrap', 'important');
    valueEl.style.setProperty('align-items', 'flex-end', 'important');
    valueEl.style.setProperty('justify-content', 'flex-start', 'important');
    valueEl.style.setProperty('column-gap', valueColumnGapPx, 'important');
    valueEl.style.setProperty('padding-left', '0', 'important');
    valueEl.style.setProperty('width', 'max-content', 'important');
    valueEl.style.setProperty('min-width', 'max-content', 'important');
    valueEl.style.setProperty('max-width', 'none', 'important');
    valueEl.style.setProperty('margin', '0', 'important');
    valueEl.style.setProperty('white-space', 'nowrap', 'important');
    valueEl.style.setProperty('word-break', 'keep-all', 'important');
    valueEl.style.setProperty('overflow-wrap', 'normal', 'important');
    valueEl.style.setProperty('overflow', 'visible', 'important');

    const tempValueAnchor =
      tempRow?.querySelector('.weather-header-card__temperature-value') ||
      feelsLikeChip
        .closest('.weather-header-card__temp-row')
        ?.querySelector('.weather-header-card__temperature-value') ||
      null;
    const chipsNode =
      feelsLikeChip.parentElement instanceof HTMLElement &&
      feelsLikeChip.parentElement.classList.contains('weather-header-card__chips')
        ? feelsLikeChip.parentElement
        : tempRow?.querySelector('.weather-header-card__chips') || null;

    if (tempRow instanceof HTMLElement) {
      tempRow.style.setProperty('align-items', 'end', 'important');
    }

    if (chipsNode instanceof HTMLElement) {
      chipsNode.style.setProperty('display', 'flex', 'important');
      chipsNode.style.setProperty('align-self', 'end', 'important');
      chipsNode.style.setProperty('align-items', 'flex-end', 'important');
      chipsNode.style.setProperty('justify-content', 'flex-end', 'important');
      chipsNode.style.setProperty('line-height', '1', 'important');
      chipsNode.style.setProperty('font-size', 'inherit', 'important');
      chipsNode.style.setProperty('margin-top', '0', 'important');
      chipsNode.style.setProperty('user-select', 'text', 'important');
      chipsNode.style.setProperty('-webkit-user-select', 'text', 'important');
      chipsNode.style.setProperty('pointer-events', 'auto', 'important');
      chipsNode.style.removeProperty('width');
      chipsNode.style.removeProperty('min-width');
    }

    feelsLikeChip.style.setProperty('display', 'inline-flex', 'important');
    feelsLikeChip.style.setProperty('flex-direction', 'column', 'important');
    feelsLikeChip.style.setProperty('align-self', 'flex-end', 'important');
    feelsLikeChip.style.setProperty('transform', 'none', 'important');

    feelsLikeChip.style.setProperty('gap', feelsRowGapPx, 'important');
    feelsLikeChip.style.setProperty('row-gap', feelsRowGapPx, 'important');
    feelsLikeChip.style.setProperty('margin-top', '0', 'important');
    feelsLikeChip.style.setProperty('height', 'auto', 'important');
    feelsLikeChip.style.setProperty('min-height', '0', 'important');
    feelsLikeChip.style.setProperty('max-height', 'none', 'important');
    feelsLikeChip.style.setProperty('justify-content', 'flex-start', 'important');
    feelsLikeChip.style.setProperty('align-content', 'flex-start', 'important');
    feelsLikeChip.style.setProperty('box-sizing', 'border-box', 'important');
    feelsLikeChip.style.setProperty('padding', '0', 'important');
    feelsLikeChip.style.setProperty('background', 'none', 'important');
    feelsLikeChip.style.setProperty('border', 'none', 'important');
    feelsLikeChip.style.setProperty('border-radius', '0', 'important');
    feelsLikeChip.style.setProperty('user-select', 'text', 'important');
    feelsLikeChip.style.setProperty('-webkit-user-select', 'text', 'important');
    feelsLikeChip.style.setProperty('pointer-events', 'auto', 'important');
    valueEl.style.setProperty('margin-top', '0', 'important');
    valueEl.style.setProperty('align-self', 'flex-start', 'important');
    valueEl.style.setProperty('user-select', 'text', 'important');
    valueEl.style.setProperty('-webkit-user-select', 'text', 'important');
    valueEl.style.setProperty('pointer-events', 'auto', 'important');
    labelEl.style.setProperty('flex-shrink', '0', 'important');
    labelEl.style.setProperty('box-sizing', 'border-box', 'important');

    prefixEl.style.setProperty('display', 'inline-block', 'important');
    prefixEl.style.setProperty('text-transform', 'uppercase', 'important');
    prefixEl.style.setProperty('font-weight', '400', 'important');
    prefixEl.style.setProperty('font-size', `${prefixFontPx}px`, 'important');
    prefixEl.style.setProperty('line-height', `${prefixLineHeightPx}px`, 'important');
    prefixEl.style.setProperty('letter-spacing', '0.7px', 'important');
    prefixEl.style.setProperty('opacity', '0.92', 'important');
    prefixEl.style.setProperty('margin', '0', 'important');
    prefixEl.style.setProperty('padding', '0', 'important');
    prefixEl.style.setProperty('flex', '0 0 auto', 'important');

    const tempComputed = tempValueAnchor ? window.getComputedStyle(tempValueAnchor) : null;
    const tempFontSizePx = Math.max(
      8.8,
      Math.min(
        11.5,
        (tempComputed
          ? Number.parseFloat(tempComputed.fontSize) || HEADER_WEATHER_TEMP_VALUE_SIZE_PX
          : HEADER_WEATHER_TEMP_VALUE_SIZE_PX) *
          0.47 -
          HEADER_WEATHER_FEELS_TEMP_SHRINK_PX
      )
    );

    const tempNumberNode = tempEl.querySelector('.weather-header-card__feels-temp-number');
    const tempUnitNode = tempEl.querySelector('.weather-header-card__feels-temp-unit');
    const mutedColor = HEADER_WEATHER_FEELS_MUTED_COLOR;
    const mainTempColor =
      tempValueAnchor instanceof HTMLElement
        ? window.getComputedStyle(tempValueAnchor).color
        : tempComputed?.color || window.getComputedStyle(tempEl).color;

    tempEl.style.setProperty('display', 'inline-flex', 'important');
    tempEl.style.setProperty('flex-direction', 'row', 'important');
    tempEl.style.setProperty('flex-wrap', 'nowrap', 'important');
    tempEl.style.setProperty('margin-left', '0', 'important');
    tempEl.style.setProperty('text-align', 'right', 'important');
    tempEl.style.setProperty('font-weight', '200', 'important');
    tempEl.style.setProperty('font-size', `${tempFontSizePx.toFixed(2)}px`, 'important');
    tempEl.style.setProperty('line-height', `${tempFontSizePx.toFixed(2)}px`, 'important');
    tempEl.style.setProperty('letter-spacing', `${HEADER_WEATHER_FEELS_TEMP_LETTER_SPACING_EM}em`, 'important');
    tempEl.style.setProperty('font-variant-numeric', 'tabular-nums', 'important');
    tempEl.style.setProperty('white-space', 'nowrap', 'important');
    tempEl.style.setProperty('flex', '0 0 auto', 'important');
    tempEl.style.setProperty('color', mainTempColor, 'important');
    tempEl.style.setProperty('user-select', 'text', 'important');
    tempEl.style.setProperty('-webkit-user-select', 'text', 'important');
    tempEl.style.setProperty('pointer-events', 'auto', 'important');
    if (tempComputed) {
      tempEl.style.setProperty('font-family', tempComputed.fontFamily, 'important');
    }

    labelEl.style.setProperty('color', mutedColor, 'important');
    prefixEl.style.setProperty('color', mutedColor, 'important');

    if (tempNumberNode instanceof HTMLElement) {
      tempNumberNode.style.setProperty('display', 'inline-block', 'important');
      tempNumberNode.style.setProperty('font-size', '1em', 'important');
      tempNumberNode.style.setProperty('line-height', '1', 'important');
      tempNumberNode.style.setProperty('font-weight', '200', 'important');
      tempNumberNode.style.setProperty('vertical-align', 'baseline', 'important');
      tempNumberNode.style.setProperty(
        'letter-spacing',
        `${HEADER_WEATHER_FEELS_TEMP_LETTER_SPACING_EM}em`,
        'important'
      );
      tempNumberNode.style.setProperty('font-variant-numeric', 'tabular-nums', 'important');
      tempNumberNode.style.setProperty('color', mainTempColor, 'important');
      tempNumberNode.style.setProperty('user-select', 'text', 'important');
      tempNumberNode.style.setProperty('-webkit-user-select', 'text', 'important');
      tempNumberNode.style.setProperty('pointer-events', 'auto', 'important');
    }

    if (tempUnitNode instanceof HTMLElement) {
      tempUnitNode.style.setProperty('color', mainTempColor, 'important');
      tempUnitNode.style.setProperty('opacity', '0.9', 'important');
      tempUnitNode.style.setProperty('user-select', 'text', 'important');
      tempUnitNode.style.setProperty('-webkit-user-select', 'text', 'important');
      tempUnitNode.style.setProperty('pointer-events', 'auto', 'important');
    }

    feelsLikeChip.style.removeProperty('width');
    feelsLikeChip.style.setProperty('min-width', 'max-content', 'important');
    feelsLikeChip.style.setProperty('max-width', 'none', 'important');
    feelsLikeChip.style.setProperty('align-items', 'flex-start', 'important');
    if (chipsNode instanceof HTMLElement) {
      chipsNode.style.removeProperty('width');
      chipsNode.style.setProperty('min-width', 'max-content', 'important');
    }

    const syncFeelsVerticalCenter = () => {
      const mainTempNode =
        tempRow?.querySelector('.weather-header-card__temperature') ||
        feelsLikeChip.closest('.weather-header-card__temp-row')?.querySelector('.weather-header-card__temperature') ||
        null;

      syncHeaderWeatherFeelsBaseline(feelsLikeChip, mainTempNode, valueEl);

      if (chipsNode instanceof HTMLElement) {
        chipsNode.style.setProperty('margin-top', '0', 'important');
      }
    };

    const syncFeelsHorizontalAnchor = () => {
      const titleBlockNode = feelsLikeChip
        .closest('.weather-header-card')
        ?.querySelector('.weather-header-card__title-block');
      if (!(titleBlockNode instanceof HTMLElement)) {
        feelsLikeChip.style.setProperty('margin-left', '0', 'important');
        labelEl.style.setProperty('transform', 'none', 'important');
        labelEl.style.setProperty('text-align', 'right', 'important');
        return;
      }

      const activeLang = normalizeLangCode(document.documentElement.lang || 'ru');
      const referenceNode = eyebrow || titleBlockNode.querySelector('.weather-header-card__eyebrow');
      if (!(referenceNode instanceof HTMLElement)) {
        return;
      }
      // The eyebrow can occupy a wider flex box than its text. Anchor to the
      // localized text itself ("Ваша геолокация"), independently of the city.
      const referenceRange = document.createRange();
      referenceRange.selectNodeContents(referenceNode);
      const labelBox = referenceRange.getBoundingClientRect();
      if (!labelBox.width) {
        return;
      }
      const targetRightPx = labelBox.right;

      applyHeaderWeatherFeelsReferencePresetLayout({
        feelsLikeChip,
        valueEl,
        labelBox,
        lang: activeLang,
      });

      const tempWidth = tempEl.getBoundingClientRect().width || 0;
      const blockWidth = valueEl.getBoundingClientRect().width || 0;
      const prefixMaxWidth = Math.max(10, blockWidth - tempWidth - 2);
      fitHeaderWeatherInlineTextWidth(labelEl, blockWidth, 3.8);
      fitHeaderWeatherInlineTextWidth(prefixEl, prefixMaxWidth, 3.6);

      if (activeLang === 'de') {
        labelEl.style.setProperty('letter-spacing', '2.8px', 'important');
        labelEl.style.setProperty('align-self', 'flex-end', 'important');
        labelEl.style.setProperty('justify-self', 'end', 'important');
        labelEl.style.setProperty('width', 'max-content', 'important');
        labelEl.style.setProperty('min-width', 'max-content', 'important');
        valueEl.style.setProperty('display', 'flex', 'important');
        valueEl.style.setProperty('flex-direction', 'row', 'important');
        valueEl.style.setProperty('align-items', 'end', 'important');
        valueEl.style.setProperty('justify-content', 'flex-start', 'important');
        valueEl.style.setProperty('column-gap', 'clamp(3px, 1vw, 7px)', 'important');
        valueEl.style.setProperty('width', '100%', 'important');
        valueEl.style.setProperty('min-width', '0', 'important');
        valueEl.style.setProperty('max-width', 'none', 'important');
        valueEl.style.setProperty('box-sizing', 'border-box', 'important');
        valueEl.style.setProperty('padding-left', '0', 'important');
      } else {
        valueEl.style.setProperty('padding-left', '0', 'important');
        prefixEl.style.setProperty('transform', 'none', 'important');
      }

      prefixEl.style.setProperty('margin-left', '0', 'important');
      feelsLikeChip.style.setProperty('margin-left', '0', 'important');
      feelsLikeChip.style.setProperty('align-self', 'flex-end', 'important');
      feelsLikeChip.style.setProperty('justify-self', 'end', 'important');
      labelEl.style.setProperty('transform', 'none', 'important');
      labelEl.style.setProperty('text-align', 'right', 'important');
      const chipBox = feelsLikeChip.getBoundingClientRect();
      const labelMetricsBox = labelEl.getBoundingClientRect();
      const inlineGap = Number.parseFloat(window.getComputedStyle(valueEl).columnGap) || 0;
      const availableInset = Math.max(
        0,
        valueEl.getBoundingClientRect().width -
          prefixEl.getBoundingClientRect().width -
          tempEl.getBoundingClientRect().width -
          inlineGap
      );
      // Short translations (e.g. "FEELS") leave a large label inset. Do not
      // let that padding push the non-shrinking temperature outside the row.
      const labelLeftPx = Math.min(availableInset, Math.max(0, labelMetricsBox.left - chipBox.left));
      valueEl.style.setProperty('padding-left', `${labelLeftPx}px`, 'important');
      prefixEl.style.setProperty('margin-left', '0', 'important');
      prefixEl.style.setProperty('transform', 'none', 'important');
      tempEl.style.setProperty('margin-left', 'auto', 'important');
      tempEl.style.setProperty('margin-right', '0', 'important');
      if (chipsNode instanceof HTMLElement) {
        chipsNode.style.setProperty('align-items', 'flex-end', 'important');
      }
      pinHeaderWeatherFeelsRightEdge(feelsLikeChip, targetRightPx);
    };

    const syncFeelsLayoutMetrics = () => {
      syncFeelsHorizontalAnchor();
      syncFeelsVerticalCenter();
      if (tempUnitNode instanceof HTMLElement && tempNumberNode instanceof HTMLElement) {
        syncHeaderWeatherCelsiusUnitTopToDigit(tempUnitNode, tempNumberNode);
      }
      const mainUnitNode =
        tempRow?.querySelector('.weather-header-card__temperature-unit') ||
        feelsLikeChip
          .closest('.weather-header-card__temp-row')
          ?.querySelector('.weather-header-card__temperature-unit') ||
        null;
      if (mainUnitNode instanceof HTMLElement && tempValueAnchor instanceof HTMLElement) {
        syncHeaderWeatherCelsiusUnitTopToDigit(mainUnitNode, tempValueAnchor);
      }
      syncFeelsVerticalCenter();
    };

    runHeaderWeatherPostLayoutPass(syncFeelsLayoutMetrics, 4);
  }

  function applyHeaderWeatherFeelsLikePreview(host, layoutRefs) {
    const { tempRow, chips, root, infoPanel } = layoutRefs || {};
    const workingTempRow =
      tempRow instanceof HTMLElement
        ? tempRow
        : root instanceof ShadowRoot || root instanceof DocumentFragment
          ? root.querySelector('.weather-header-card__bottom')
          : null;

    if (!(workingTempRow instanceof HTMLElement)) {
      return null;
    }

    const feelsLikeChip =
      sanitizeHeaderWeatherBottomRow(workingTempRow, chips) ||
      workingTempRow.querySelector('.weather-header-card__chip--feels-like') ||
      (root instanceof ShadowRoot || root instanceof DocumentFragment
        ? root.querySelector('.weather-header-card__chip--feels-like')
        : null) ||
      null;

    if (!(feelsLikeChip instanceof HTMLElement)) {
      return null;
    }

    const tempRowChips = workingTempRow.querySelector('.weather-header-card__chips');
    if (infoPanel instanceof HTMLElement) {
      const strandedFeels = infoPanel.querySelector(
        ':scope > .weather-header-card__chip--feels-like, .weather-header-card__left-stack > .weather-header-card__chip--feels-like'
      );
      if (strandedFeels instanceof HTMLElement && tempRowChips instanceof HTMLElement) {
        tempRowChips.appendChild(strandedFeels);
      }
    }

    if (tempRowChips instanceof HTMLElement && feelsLikeChip.parentElement !== tempRowChips) {
      tempRowChips.appendChild(feelsLikeChip);
    }

    feelsLikeChip.classList.add('weather-header-card__chip--feels-like');
    feelsLikeChip.dataset.weatherMetric = 'feels';
    feelsLikeChip.dataset.weatherFeelsLayout = 'custom';
    feelsLikeChip.dataset.weatherTypographyReady = 'true';
    feelsLikeChip.style.removeProperty('left');
    feelsLikeChip.style.removeProperty('top');
    feelsLikeChip.style.removeProperty('right');
    feelsLikeChip.style.removeProperty('bottom');
    feelsLikeChip.style.setProperty('position', 'relative', 'important');

    const feelsLikeRawText = (feelsLikeChip.textContent || '').replace(/\s+/g, ' ').trim();
    const feelsLikeMatch = feelsLikeRawText.match(/(-?\d{1,2})(?:\s*\u00b0\s*[CcСс])?/);
    const apparentTemperature = Number(host?.__weatherCurrentMeta?.apparentTemperature);
    const fallbackFeelsLike = Number.isFinite(apparentTemperature) ? Math.round(apparentTemperature) : null;
    const feelsLikeLang = (document.documentElement.lang || 'ru').toLowerCase();
    const feelsLikeTextByLang = {
      ru: { label: 'ОЩУЩАЕТСЯ', prefix: 'КАК' },
      uk: { label: 'ВІДЧУВАЄТЬСЯ', prefix: 'ЯК' },
      de: { label: 'GEFÜHLT', prefix: 'WIE' },
      en: { label: 'APPARENT', prefix: 'LIKE' },
    };
    const feelsLikeText = feelsLikeTextByLang[feelsLikeLang] || feelsLikeTextByLang.en;
    const feelsLikeNumericMatch =
      fallbackFeelsLike !== null ? String(fallbackFeelsLike) : feelsLikeMatch ? feelsLikeMatch[1] : null;
    const feelsLikeNumber = feelsLikeNumericMatch || '--';

    const labelEl = document.createElement('span');
    labelEl.className = 'weather-header-card__feels-label';
    labelEl.textContent = feelsLikeText.label;
    labelEl.style.setProperty('text-transform', 'uppercase', 'important');

    const valueEl = document.createElement('span');
    valueEl.className = 'weather-header-card__feels-value weather-header-card__feels-row';

    const prefixEl = document.createElement('span');
    prefixEl.className = 'weather-header-card__feels-prefix';
    prefixEl.textContent = feelsLikeText.prefix;

    const tempEl = document.createElement('span');
    tempEl.className = 'weather-header-card__feels-temp';
    const { numberNode, unitNode } = buildHeaderWeatherCelsiusUnitMarkup(feelsLikeNumber);
    tempEl.append(numberNode, unitNode);

    valueEl.append(prefixEl, tempEl);
    feelsLikeChip.replaceChildren(labelEl, valueEl);

    alignHeaderWeatherFeelsLikeRow(feelsLikeChip, labelEl, {
      root,
      tempRow: workingTempRow,
      eyebrow: root?.querySelector('.weather-header-card__eyebrow') || null,
      locationLabel: root?.querySelector('.weather-header-card__location') || null,
      locationCurrent: root?.querySelector('.weather-location-selector__current') || null,
    });
    normalizeHeaderWeatherCelsiusUnits(host);

    const bottomChipsAfter = tempRow.querySelector('.weather-header-card__chips');
    if (bottomChipsAfter instanceof HTMLElement) {
      const hasVisibleChip = Array.from(bottomChipsAfter.querySelectorAll('.weather-header-card__chip')).some(chip => {
        const style = window.getComputedStyle(chip);
        return style.display !== 'none' && style.visibility !== 'hidden';
      });
      if (!hasVisibleChip) {
        bottomChipsAfter.style.setProperty('display', 'none', 'important');
      }
    }

    return feelsLikeChip;
  }

  function ensureHeaderWeatherCollapsedFeelsFallback(host, root) {
    if (!(root instanceof ShadowRoot || root instanceof DocumentFragment)) {
      return null;
    }

    const chips =
      root.querySelector('.weather-header-card__temp-row .weather-header-card__chips') ||
      root.querySelector('.weather-header-card__bottom > .weather-header-card__chips') ||
      root.querySelector('.weather-header-card__chips');
    if (!(chips instanceof HTMLElement)) {
      return null;
    }

    if (chips.querySelector('.weather-header-card__chip--feels-like[data-weather-feels-layout="custom"]')) {
      return chips.querySelector('.weather-header-card__chip--feels-like[data-weather-feels-layout="custom"]');
    }

    const chipNodes = Array.from(chips.querySelectorAll('.weather-header-card__chip'));
    const feelsChip = chipNodes.find(chip => /gef|ощущ|feels|відчува|apparent/i.test(chip.textContent || '')) || null;
    if (!(feelsChip instanceof HTMLElement)) {
      return null;
    }

    const lang = (document.documentElement.lang || 'ru').toLowerCase();
    const feelsLikeTextByLang = {
      ru: { label: 'ОЩУЩАЕТСЯ', prefix: 'КАК' },
      uk: { label: 'ВІДЧУВАЄТЬСЯ', prefix: 'ЯК' },
      de: { label: 'GEFÜHLT', prefix: 'WIE' },
      en: { label: 'APPARENT', prefix: 'LIKE' },
    };
    const feelsLikeText = feelsLikeTextByLang[lang] || feelsLikeTextByLang.en;
    const feelsLikeRawText = (feelsChip.textContent || '').replace(/\s+/g, ' ').trim();
    const feelsLikeMatch = feelsLikeRawText.match(/(-?\d{1,2})(?:\s*\u00b0\s*[CcСс])?/);
    const apparentTemperature = Number(host?.__weatherCurrentMeta?.apparentTemperature);
    const feelsLikeNumber = Number.isFinite(apparentTemperature)
      ? String(Math.round(apparentTemperature))
      : feelsLikeMatch?.[1] || '--';

    chipNodes.forEach(chip => chip.style.setProperty('display', 'none', 'important'));
    feelsChip.classList.add('weather-header-card__chip--feels-like');
    feelsChip.dataset.weatherMetric = 'feels';
    feelsChip.dataset.weatherFeelsLayout = 'custom';

    const label = document.createElement('span');
    label.className = 'weather-header-card__feels-label';
    label.textContent = feelsLikeText.label;

    const row = document.createElement('span');
    row.className = 'weather-header-card__feels-value weather-header-card__feels-row';

    const prefix = document.createElement('span');
    prefix.className = 'weather-header-card__feels-prefix';
    prefix.textContent = feelsLikeText.prefix;

    const tempWrap = document.createElement('span');
    tempWrap.className = 'weather-header-card__feels-temp';
    const number = document.createElement('span');
    number.className = 'weather-header-card__feels-temp-number';
    number.textContent = feelsLikeNumber;
    const unit = document.createElement('span');
    unit.className = 'weather-header-card__feels-temp-unit';
    unit.textContent = HEADER_WEATHER_CELSIUS_SUFFIX;
    tempWrap.append(number, unit);
    row.append(prefix, tempWrap);
    feelsChip.replaceChildren(label, row);
    feelsChip.style.setProperty('display', 'flex', 'important');

    chips.style.setProperty('display', 'flex', 'important');
    chips.style.setProperty('align-self', 'center', 'important');
    chips.style.setProperty('justify-content', 'center', 'important');
    return feelsChip;
  }

  function refreshHeaderWeatherPreviewValues(host) {
    // The full-screen curtain owns the readings. Its release refreshes the
    // preview, including any clock or observation changes while it was hidden.
    if (host?.hasAttribute?.('data-weather-curtain-open')) return;
    const root = host?.shadowRoot;
    if (!root) {
      return;
    }

    const triggerNode = root.querySelector('.weather-header-trigger');
    const isHeaderVariant = host.dataset.weatherVariant === 'header';
    const triggerHeight =
      !isHeaderVariant && triggerNode instanceof HTMLElement ? Math.round(triggerNode.getBoundingClientRect().height || 0) : 0;
    const compactPreview = isHeaderVariant || (triggerHeight > 0 && triggerHeight <= 92);
    const showMetrics = compactPreview;
    const previewTempSizePx = compactPreview ? 22 : 34;

    hydrateHeaderWeatherReadingsFromCache(host);

    const previewTemperature = root.querySelector('.weather-header-card__temperature');
    if (previewTemperature instanceof HTMLElement) {
      previewTemperature.style.setProperty('--header-weather-temp-value-size', `${previewTempSizePx}px`, 'important');
      previewTemperature.style.setProperty('font-size', `${previewTempSizePx}px`, 'important');
    }

    if (!root.querySelector('.weather-header-card__chip--feels-like[data-weather-feels-layout="custom"]')) {
      applyHeaderWeatherFeelsLikePreview(host, {
        tempRow:
          root.querySelector('.weather-header-card__temp-row') ||
          root.querySelector('.weather-header-card__bottom') ||
          null,
        chips: root.querySelector('.weather-header-card__chips') || null,
        root,
        infoPanel: root.querySelector('.weather-header-card__info-panel, .weather-header-card__left-stack') || null,
      });
    }

    ensureHeaderWeatherCollapsedFeelsFallback(host, root);

    ensureHeaderWeatherPreviewMetricsVisible(host);

    ensureHeaderWeatherCollapsedFeelsFallback(host, root);

    const condition = root.querySelector('.weather-header-card__condition');
    const metricsRoot =
      root.querySelector('.weather-header-card__metrics-block') ||
      root.querySelector('.weather-header-card__right-column');
    const pressureChip =
      metricsRoot?.querySelector('.weather-header-card__chip--pressure-fallback, [data-weather-metric="pressure"]') ||
      null;
    const humidityChip =
      metricsRoot?.querySelector('.weather-header-card__chip--humidity-fallback, [data-weather-metric="humidity"]') ||
      null;

    if (condition instanceof HTMLElement) {
      applyHeaderWeatherConditionTypography(condition);
      condition.style.setProperty('display', showMetrics ? 'block' : 'none', 'important');
      condition.style.setProperty('visibility', showMetrics ? 'visible' : 'hidden', 'important');
      condition.setAttribute('aria-hidden', showMetrics ? 'false' : 'true');
    }

    const dropdownCondition = root.querySelector('.weather-header-dropdown__hero-copy strong');
    if (dropdownCondition instanceof HTMLElement && !isHeaderWeatherDropdownForecastSelected(host)) {
      const dropdownConditionText =
        host?.__weatherReadingsSnapshot?.condition ||
        getHeaderWeatherConditionPlainText(condition) ||
        dropdownCondition.textContent ||
        '';
      if (dropdownConditionText) {
        applyHeaderWeatherDropdownConditionTypography(dropdownCondition, dropdownConditionText);
      }
    }

    if (humidityChip instanceof HTMLElement) {
      updateHeaderWeatherHumidityValue(humidityChip, host?.__weatherHumidityValue || '--');
    }

    if (pressureChip instanceof HTMLElement) {
      const valueEl = pressureChip.lastElementChild;
      if (valueEl instanceof HTMLElement) {
        const nextPressure = formatHeaderWeatherPressureValue(host, host?.__weatherPressureMmHg);
        if (nextPressure) {
          if (pressureChip.dataset.weatherPressureLayout === 'reference') {
            const pressureMatch = nextPressure.match(/^(--|-?\d+(?:[.,]\d+)?)(.*)$/);
            if (pressureMatch) {
              const nextNumber = pressureMatch[1].replace(',', '.');
              if ((valueEl.textContent || '') !== nextNumber) {
                valueEl.textContent = nextNumber;
              }
            }
            return;
          }

          const pressureMatch = nextPressure.match(/^(-?\d+(?:[.,]\d+)?)(.*)$/);
          const numberNode = valueEl.children[0];
          const unitNode = valueEl.children[1];

          if (pressureMatch && numberNode instanceof HTMLElement && unitNode instanceof HTMLElement) {
            const nextNumber = pressureMatch[1].replace(',', '.');
            const nextUnit = pressureMatch[2].trim();
            if ((numberNode.textContent || '') !== nextNumber) {
              numberNode.textContent = nextNumber;
            }
            if ((unitNode.textContent || '') !== nextUnit) {
              unitNode.textContent = nextUnit;
            }
          } else if (nextPressure !== valueEl.textContent) {
            valueEl.textContent = nextPressure;
            delete pressureChip.dataset.weatherTypographyReady;
          }
        }
      }
    }
  }

  function updateHeaderWeatherHumidityValue(chip, nextValue) {
    const valueNode = chip?.lastElementChild;
    if (!(valueNode instanceof HTMLElement) || !nextValue || valueNode.textContent === nextValue) {
      return;
    }
    const match = String(nextValue).match(/^(\d{1,3}|--)(\s*%)?$/);
    if (match && valueNode.childElementCount === 2) {
      // Keep the independently styled number and smaller percent symbol.
      valueNode.children[0].textContent = match[1];
      valueNode.children[1].textContent = match[2]?.trim() || '';
    } else {
      valueNode.textContent = nextValue;
    }
  }

  let headerWeatherPlacementPromise = null;
  let headerWeatherPlacementRetry = 0;
  let placeHeaderWeatherMenu = null;

  function loadHeaderWeatherPlacement() {
    if (!headerWeatherPlacementPromise) {
      const url = new URL(resolveHeaderWeatherSunSceneModuleUrl());
      url.pathname = url.pathname.replace('header-weather-sun-scene.js', 'header-weather-placement.js');
      if (headerWeatherPlacementRetry) url.searchParams.set('weather-retry', headerWeatherPlacementRetry);
      headerWeatherPlacementPromise = import(/* webpackIgnore: true */ url.href)
        .then(({ createHeaderWeatherPlacement }) => {
          placeHeaderWeatherMenu = createHeaderWeatherPlacement({
            syncHeaderWeatherDropdownPlacement,
            HEADER_WEATHER_STRICT_STYLE_LOCK,
            resetHeaderWeatherPlacementRetry,
            refreshHeaderWeatherPreviewValues,
            applyHeaderWeatherTextReadability,
            scheduleHeaderBrandColumnAlign,
            ensureHeaderWeatherInfoPanel,
            ensureHeaderWeatherMenuToggleAnchor,
            applyHeaderWeatherConditionTypography,
            formatHeaderWeatherCityDistrictDisplayLabel,
            syncHeaderWeatherMetaWidthToEyebrow,
            getHeaderWeatherPressureUnitText,
            hydrateHeaderWeatherReadingsFromCache,
            isHeaderWeatherCelsiusUnitText,
            syncHeaderWeatherCelsiusUnitTopToDigit,
            updateHeaderWeatherHumidityValue,
            getHeaderWeatherPressureLang,
            formatHeaderWeatherPressureValue,
            sanitizeHeaderWeatherBottomRow,
            syncHeaderWeatherRightColumnAlign,
            applyHeaderWeatherFeelsLikePreview,
            alignHeaderWeatherFeelsLikeRow,
            syncHeaderWeatherLeftTextColumn,
            runHeaderWeatherPostLayoutPass,
            ensureHeaderWeatherCollapsedFeelsFallback,
            syncHeaderWeatherFeelsBaseline,
            scheduleHeaderWeatherPlacementRetry,
            HEADER_WEATHER_FEELS_LABEL_FONT_SIZE_PX,
            HEADER_WEATHER_FEELS_LABEL_LETTER_SPACING_PX,
            normalizeHeaderWeatherCelsiusUnits,
          });
        })
        .catch(error => {
          headerWeatherPlacementPromise = null;
          headerWeatherPlacementRetry += 1;
          throw error;
        });
    }
    return headerWeatherPlacementPromise;
  }

  function enforceHeaderWeatherMenuPlacement(host) {
    // Resize events can precede widget creation. Mount waits for the layout module.
    placeHeaderWeatherMenu?.(host);
  }

  function ensureHeaderWeatherMenuPlacementLock(host) {
    if (!host || host.__weatherMenuPlacementLockActive) {
      return;
    }

    host.__weatherMenuPlacementLockActive = true;

    const finalize = () => {
      if (!host.isConnected) {
        host.__weatherMenuPlacementLockActive = false;
        return;
      }

      enforceHeaderWeatherMenuPlacement(host);
      if (!HEADER_WEATHER_STRICT_STYLE_LOCK) {
        scheduleHeaderBrandColumnAlign(host);
      }
      syncHeaderWeatherUnifiedReadings(host);
      syncHeaderWeatherToggleArrow(host);
      host.__weatherMenuPlacementLockActive = false;
    };

    enforceHeaderWeatherMenuPlacement(host);
    if (!HEADER_WEATHER_STRICT_STYLE_LOCK) {
      scheduleHeaderBrandColumnAlign(host);
    }
    syncHeaderWeatherUnifiedReadings(host);
    syncHeaderWeatherToggleArrow(host);
    window.requestAnimationFrame(finalize);
  }

  function createHeaderWeatherOrbOverlay(variant, role) {
    const overlay = document.createElement('div');
    overlay.className = `weather-orb-overlay weather-orb-overlay--${variant}`;
    overlay.dataset.orbRole = role;
    overlay.hidden = true;

    const video = document.createElement('video');
    video.className = 'weather-orb-overlay__video';
    video.autoplay = true;
    video.loop = role !== 'moon';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.hidden = true;

    const canvas = document.createElement('canvas');
    canvas.className = 'weather-orb-overlay__canvas';
    canvas.hidden = true;

    const image = document.createElement('img');
    image.className = 'weather-orb-overlay__image';
    image.alt = '';
    image.decoding = 'async';
    image.loading = 'eager';
    image.hidden = true;

    overlay.appendChild(video);
    overlay.appendChild(canvas);
    overlay.appendChild(image);
    return overlay;
  }

  let headerWeatherMeteorModulesPromise = null;
  function loadHeaderWeatherMeteorModules() {
    if (!headerWeatherMeteorModulesPromise) {
      const script = document.querySelector('script[src*="site-shell.js"]');
      const entry = new URL(script?.src || '/assets/js/site-shell.js', window.location.href);
      const version = entry.searchParams.get('v') || WEATHER_WIDGET_ASSET_VERSION;
      const moduleUrl = name => {
        const url = new URL(name, entry);
        url.searchParams.set('v', version);
        return url.href;
      };
      headerWeatherMeteorModulesPromise = Promise.all([
        import(moduleUrl('weather-meteor-scene.js')),
        import(moduleUrl('weather-loading-scene.js')),
      ]).then(([engine, loading]) => ({ ...engine, ...loading })).catch(error => {
        headerWeatherMeteorModulesPromise = null;
        throw error;
      });
    }
    return headerWeatherMeteorModulesPromise;
  }

  function startHeaderWeatherMeteorScenes(host) {
    if (!host?.isConnected || !host.shadowRoot || host.__weatherMeteorModulesPending) return;
    if (host.__weatherLoadingScenes) {
      host.__weatherLoadingScenes.sync();
      return;
    }
    const generation = host.__weatherLifecycleGeneration || 0;
    const pending = loadHeaderWeatherMeteorModules().then(modules => {
      if (!host.isConnected || (host.__weatherLifecycleGeneration || 0) !== generation ||
        !['loading', 'true'].includes(host.dataset.weatherMounted)) return;
      host.__weatherMeteorModules = modules;
      host.__weatherLoadingScenes = modules.installWeatherLoadingScenes(host, { createMeteorScene: modules.createMeteorScene });
      syncHeaderWeatherShootingStars(host);
    }).catch(() => {
      // Loading the decoration must never block weather data, controls or recovery.
    }).finally(() => {
      if (host.__weatherMeteorModulesPending === pending) host.__weatherMeteorModulesPending = null;
    });
    host.__weatherMeteorModulesPending = pending;
  }

  function syncHeaderWeatherShootingStars(host) {
    if (!host?.shadowRoot) return;
    if (host.dataset.weatherMounted !== 'true') {
      host.__weatherShootingStars?.dispose();
      host.__weatherShootingStars = null;
      return;
    }
    const createMeteorScene = host.__weatherMeteorModules?.createMeteorScene;
    if (!createMeteorScene) return;
    if (!host.__weatherShootingStars) {
      host.__weatherShootingStars = createMeteorScene({
        mode: 'ambient',
        random: randomBetween,
        getTargets: () => {
          if (!host.isConnected || host.dataset.weatherMounted !== 'true' || document.hidden ||
            document.documentElement?.classList.contains('site-loading')) return [];
          return [
            host.shadowRoot.querySelector('.weather-header-preview__stars-back'),
            host.dataset.weatherExpanded === 'true'
              ? host.shadowRoot.querySelector('.weather-header-dropdown__stars-back') : null,
          ].filter(layer => layer?.isConnected && layer.classList.contains('is-night-sky') && layer.style.display !== 'none')
            .map(layer => {
              const dropdown = layer.closest('.weather-header-dropdown');
              const stage = layer.closest('.weather-header-preview') || dropdown?.querySelector('.weather-header-dropdown__hero');
              const container = dropdown || document.querySelector('.header');
              if (!stage?.isConnected || !container) return null;
              let rect;
              return {
                stage,
                get rect() { return rect ||= stage.getBoundingClientRect(); },
                get bounds() {
                  const scene = rect ||= stage.getBoundingClientRect();
                  const bounds = container.getBoundingClientRect();
                  const viewport = window.visualViewport;
                  return {
                    left: Math.max(scene.left, bounds.left, viewport?.offsetLeft || 0),
                    top: Math.max(scene.top, bounds.top, viewport?.offsetTop || 0),
                    right: Math.min(scene.right, bounds.right, (viewport?.offsetLeft || 0) + (viewport?.width || window.innerWidth)),
                    bottom: Math.min(scene.bottom, bounds.bottom, (viewport?.offsetTop || 0) + (viewport?.height || window.innerHeight)),
                  };
                },
              };
            }).filter(Boolean);
        },
      });
    }
    host.__weatherShootingStars.sync();
  }

  function ensureHeaderWeatherStarsBackLayer(container) {
    if (!container) {
      return null;
    }

    const preview = container.matches?.('.weather-header-preview')
      ? container
      : container.closest?.('.weather-header-preview') || container.querySelector?.('.weather-header-preview');
    if (!preview) {
      return null;
    }

    let starsBack = preview.querySelector(':scope > .weather-header-preview__stars-back');
    if (!starsBack) {
      starsBack = document.createElement('div');
      starsBack.className = 'weather-header-preview__stars-back';
      starsBack.setAttribute('aria-hidden', 'true');
      preview.insertBefore(starsBack, preview.firstChild);
    } else if (preview.firstChild !== starsBack) {
      preview.insertBefore(starsBack, preview.firstChild);
    }

    const starsScenes = Array.from(preview.querySelectorAll('.weather-app__stars-scene--header-panel'));
    starsScenes.forEach(starsScene => {
      if (starsScene.parentElement !== starsBack) {
        starsBack.appendChild(starsScene);
      }
      starsScene.style.setProperty('position', 'absolute', 'important');
      starsScene.style.setProperty('inset', '0', 'important');
      starsScene.style.setProperty('pointer-events', 'none', 'important');
      starsScene.style.setProperty('z-index', '0', 'important');
    });

    return starsBack;
  }

  function syncHeaderWeatherPreviewLayerOrder(preview) {
    if (!(preview instanceof HTMLElement)) {
      return;
    }

    const starsBack = ensureHeaderWeatherStarsBackLayer(preview);
    const backStack = preview.querySelector('.weather-orb-stack--preview-back');
    const frontStack = preview.querySelector('.weather-orb-stack--preview-front');
    const scene = preview.querySelector('.weather-app__scene, .weather-app__scene--header');

    if (starsBack instanceof HTMLElement && preview.firstChild !== starsBack) {
      preview.insertBefore(starsBack, preview.firstChild);
    }

    if (backStack instanceof HTMLElement) {
      if (starsBack instanceof HTMLElement && starsBack.nextElementSibling !== backStack) {
        starsBack.insertAdjacentElement('afterend', backStack);
      } else if (!starsBack && scene instanceof HTMLElement && backStack.parentElement === preview) {
        scene.before(backStack);
      }
    }

    if (frontStack instanceof HTMLElement && backStack instanceof HTMLElement) {
      if (backStack.nextElementSibling !== frontStack) {
        backStack.insertAdjacentElement('afterend', frontStack);
      }
    }

    if (scene instanceof HTMLElement) {
      const anchor = frontStack || backStack || starsBack;
      if (anchor instanceof HTMLElement && anchor.nextElementSibling !== scene) {
        anchor.insertAdjacentElement('afterend', scene);
      }
    }
  }

  function ensureHeaderWeatherDropdownStarsBackLayer(dropdown) {
    if (!dropdown) {
      return null;
    }

    let starsBack = dropdown.querySelector(':scope > .weather-header-dropdown__stars-back');
    if (!starsBack) {
      starsBack = document.createElement('div');
      starsBack.className = 'weather-header-dropdown__stars-back';
      starsBack.setAttribute('aria-hidden', 'true');
      dropdown.insertBefore(starsBack, dropdown.firstChild);
    }

    return starsBack;
  }

  function applyHeaderWeatherSkyBackdrop(container, palette) {
    // The unmasked glass and the scrolling panel share the selected forecast's light.
    const glass = container.parentElement?.classList.contains('weather-header-dropdown-frame')
      ? container.parentElement : container;
    let backdrop = container.querySelector(':scope > .weather-sky-backdrop');
    if (!palette) {
      if (backdrop && !backdrop.hidden) {
        backdrop.hidden = true;
        glass.style.removeProperty('--weather-sky-daylight');
      }
      return;
    }
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'weather-sky-backdrop';
      backdrop.setAttribute('aria-hidden', 'true');
      container.appendChild(backdrop);
    }
    backdrop.hidden = false;
    if (backdrop.dataset.skyPhase !== palette.phase) backdrop.dataset.skyPhase = palette.phase;
    const daylight = String(palette.daylight);
    if (glass.style.getPropertyValue('--weather-sky-daylight') !== daylight) {
      glass.style.setProperty('--weather-sky-daylight', daylight);
    }
    const values = {
      '--weather-sky-top': palette.top,
      '--weather-sky-bottom': palette.bottom,
      '--weather-sky-opacity': String(palette.opacity),
    };
    for (const [name, value] of Object.entries(values)) {
      if (backdrop.style.getPropertyValue(name) !== value) backdrop.style.setProperty(name, value);
    }
  }

  function ensureHeaderWeatherOrbStack(container, variant) {
    const legacyOverlay = container.querySelector(`:scope > .weather-orb-overlay--${variant}`);
    if (
      legacyOverlay &&
      !container.querySelector(`.weather-orb-stack--${variant}`) &&
      !container.querySelector(`.weather-orb-stack--${variant}-back`)
    ) {
      legacyOverlay.remove();
    }

    if (variant === 'preview') {
      ensureHeaderWeatherStarsBackLayer(container);

      let backStack = container.querySelector('.weather-orb-stack--preview-back');
      let frontStack = container.querySelector('.weather-orb-stack--preview-front');
      const legacyStack = container.querySelector(
        '.weather-orb-stack--preview:not(.weather-orb-stack--preview-back):not(.weather-orb-stack--preview-front)'
      );

      let legacyMoon = null;
      let legacySun = null;
      if (legacyStack) {
        legacyMoon = legacyStack.querySelector('[data-orb-role="moon"]');
        legacySun = legacyStack.querySelector('[data-orb-role="sun"]');
        legacyStack.remove();
      }

      if (!backStack) {
        backStack = document.createElement('div');
        backStack.className = 'weather-orb-stack weather-orb-stack--preview weather-orb-stack--preview-back';
        backStack.append(legacyMoon || createHeaderWeatherOrbOverlay('preview', 'moon'));
        const scene = container.querySelector('.weather-app__scene');
        if (scene) {
          scene.before(backStack);
        } else {
          container.prepend(backStack);
        }
      } else if (legacyMoon && !backStack.querySelector('[data-orb-role="moon"]')) {
        backStack.append(legacyMoon);
      }

      if (!frontStack) {
        frontStack = document.createElement('div');
        frontStack.className = 'weather-orb-stack weather-orb-stack--preview weather-orb-stack--preview-front';
        frontStack.append(legacySun || createHeaderWeatherOrbOverlay('preview', 'sun'));
        const scene = container.querySelector('.weather-app__scene');
        if (scene) {
          scene.before(frontStack);
        } else {
          container.appendChild(frontStack);
        }
      } else if (legacySun && !frontStack.querySelector('[data-orb-role="sun"]')) {
        frontStack.append(legacySun);
      }

      const sceneAnchor = container.querySelector('.weather-app__scene');
      if (sceneAnchor && backStack && backStack.nextElementSibling !== frontStack) {
        frontStack?.before(backStack);
      }
      if (sceneAnchor && frontStack && frontStack.nextElementSibling !== sceneAnchor) {
        sceneAnchor.before(frontStack);
      }

      syncHeaderWeatherPreviewLayerOrder(container);

      return {
        moon: backStack.querySelector('[data-orb-role="moon"]'),
        sun: frontStack.querySelector('[data-orb-role="sun"]'),
      };
    }

    let stack = container.querySelector('.weather-orb-stack--dropdown');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'weather-orb-stack weather-orb-stack--dropdown';
      stack.append(createHeaderWeatherOrbOverlay('dropdown', 'moon'));
      stack.append(createHeaderWeatherOrbOverlay('dropdown', 'sun'));
      container.appendChild(stack);
    }

    if (!stack.querySelector('[data-orb-role="moon"]')) {
      stack.prepend(createHeaderWeatherOrbOverlay('dropdown', 'moon'));
    }

    if (!stack.querySelector('[data-orb-role="sun"]')) {
      stack.append(createHeaderWeatherOrbOverlay('dropdown', 'sun'));
    }

    return {
      moon: stack.querySelector('[data-orb-role="moon"]'),
      sun: stack.querySelector('[data-orb-role="sun"]'),
    };
  }

  function stopHeaderWeatherMoonTimelineSync(overlay) {
    if (!overlay) {
      return;
    }
    if (typeof overlay.__moonTimelineRaf === 'number') {
      cancelAnimationFrame(overlay.__moonTimelineRaf);
      overlay.__moonTimelineRaf = null;
    }
    overlay.__moonTimelineGetter = null;
  }

  function syncHeaderWeatherOrbVideoTimeline(overlay, timeline) {
    const video = overlay?.querySelector('video');
    if (!video || !timeline) {
      return;
    }

    const isSun = overlay.dataset.orbKind === 'sun';
    const fallbackDuration = isSun ? HEADER_WEATHER_SUN_VIDEO_DURATION_SEC : HEADER_WEATHER_MOON_VIDEO_DURATION_SEC;
    const duration =
      Number.isFinite(video.duration) && video.duration > 1
        ? video.duration
        : Number(timeline.videoDurationSec) || fallbackDuration;
    const progress = clampHeaderWeatherValue(Number(isSun ? timeline.dayProgress : timeline.nightProgress), 0, 1);
    const targetTime = progress * duration;

    if (Math.abs(video.currentTime - targetTime) > 0.28) {
      try {
        video.currentTime = targetTime;
      } catch {
        // Seek while metadata loads.
      }
    }

    if (overlay.classList.contains('is-visible') && video.paused) {
      video.play().catch(() => {});
    }
  }

  function startHeaderWeatherOrbTimelineSync(overlay, timelineGetter) {
    stopHeaderWeatherMoonTimelineSync(overlay);
    if (!overlay || typeof timelineGetter !== 'function') {
      return;
    }

    overlay.__moonTimelineGetter = timelineGetter;

    const tick = () => {
      const kind = overlay.dataset.orbKind;
      if (!overlay.isConnected || (kind !== 'moon' && kind !== 'sun')) {
        stopHeaderWeatherMoonTimelineSync(overlay);
        return;
      }

      const timeline = timelineGetter();
      if (timeline && overlay.classList.contains('is-visible')) {
        syncHeaderWeatherOrbVideoTimeline(overlay, timeline);
      }

      overlay.__moonTimelineRaf = requestAnimationFrame(tick);
    };

    tick();
  }

  function applyHeaderWeatherOrbCrossfade(overlay, part) {
    if (!overlay || !part) {
      return;
    }

    const opacity = clampHeaderWeatherValue(Number(part.opacity) || 0, 0, 1);
    overlay.style.setProperty('--orb-crossfade-opacity', opacity.toFixed(3));
    overlay.classList.toggle('is-visible', opacity > 0.02);
    overlay.hidden = opacity < 0.01;
  }

  function stopHeaderWeatherOrbRender(overlay) {
    if (!overlay) {
      return;
    }

    stopHeaderWeatherMoonTimelineSync(overlay);
    stopHeaderWeatherSunScene(overlay);
    overlay.__moonSceneMountToken = null;
    overlay.__moonScene?.dispose();
    overlay.__moonScene = null;
    delete overlay.__moonLatestAssetConfig;
    delete overlay.__moonSceneError;

    const video = overlay.querySelector('video');
    if (overlay.__orbFrameScheduler === 'video' && typeof overlay.__orbFrameHandle === 'number') {
      video?.cancelVideoFrameCallback?.(overlay.__orbFrameHandle);
    } else if (overlay.__orbFrameScheduler === 'raf' && typeof overlay.__orbFrameHandle === 'number') {
      cancelAnimationFrame(overlay.__orbFrameHandle);
    }

    overlay.__orbFrameHandle = null;
    overlay.__orbFrameScheduler = null;
  }

  function clearHeaderWeatherOrbCanvas(overlay) {
    const canvas = overlay?.querySelector('canvas');
    const context = overlay?.__orbCanvasContext;
    if (!canvas || !context) {
      if (overlay?.__orbFrameCanvas && overlay?.__orbFrameContext) {
        overlay.__orbFrameContext.clearRect(0, 0, overlay.__orbFrameCanvas.width, overlay.__orbFrameCanvas.height);
      }
      return;
    }

    context.clearRect(0, 0, canvas.width, canvas.height);
    if (overlay.__orbFrameCanvas && overlay.__orbFrameContext) {
      overlay.__orbFrameContext.clearRect(0, 0, overlay.__orbFrameCanvas.width, overlay.__orbFrameCanvas.height);
    }
  }


  function startHeaderWeatherOrbRender(overlay) {
    const video = overlay?.querySelector('video');
    const canvas = overlay?.querySelector('canvas');
    const image = overlay?.querySelector('img');
    if (!overlay || !video || !canvas) {
      return;
    }

    stopHeaderWeatherOrbRender(overlay);

    const renderFrame = () => {
      if (overlay.hidden || !video.dataset.currentSrc) {
        return;
      }

      const didRender = drawWeatherOrbFrame?.(overlay) ?? false;
      if (didRender) {
        canvas.hidden = false;
        if (image) {
          image.hidden = true;
        }
      }

      if (typeof video.requestVideoFrameCallback === 'function') {
        overlay.__orbFrameScheduler = 'video';
        overlay.__orbFrameHandle = video.requestVideoFrameCallback(() => {
          overlay.__orbFrameHandle = null;
          renderFrame();
        });
        return;
      }

      overlay.__orbFrameScheduler = 'raf';
      overlay.__orbFrameHandle = requestAnimationFrame(() => {
        overlay.__orbFrameHandle = null;
        renderFrame();
      });
    };

    renderFrame();
  }

  async function mountHeaderWeatherSunScene(overlay, assetConfig) {
    const canvas = overlay?.querySelector('canvas');
    const video = overlay?.querySelector('video');
    const image = overlay?.querySelector('img');
    if (!canvas || !assetConfig?.assetsModuleBase) {
      return;
    }

    stopHeaderWeatherOrbRender(overlay);
    overlay.__sunLatestAssetConfig = assetConfig;

    const mountToken = `${Date.now()}:${Math.random()}`;
    overlay.__sunSceneMountToken = mountToken;
    overlay.__sunSurfaceToken = mountToken;
    overlay.dataset.sunScene = 'loading';
    overlay.dataset.sunSurface = 'loading';
    overlay.__sunSceneResume ||= () => {
      if (!overlay.isConnected || document.hidden || !['failed', 'lost'].includes(overlay.dataset.sunScene)) return;
      const latestConfig = overlay.__sunLatestAssetConfig;
      if (!latestConfig) return;
      overlay.__sunSceneRetryAfter = 0;
      setHeaderWeatherOrbSource(overlay, 'sun', latestConfig);
    };
    window.addEventListener('online', overlay.__sunSceneResume);
    document.addEventListener('visibilitychange', overlay.__sunSceneResume);
    if (image) {
      image.hidden = true;
      image.src = assetConfig.sunTextureUrl;
      const surfaceReady = () => {
        if (overlay.__sunSurfaceToken !== mountToken) return;
        overlay.dataset.sunSurface = 'ready';
        image.hidden = !['failed', 'lost'].includes(overlay.dataset.sunScene);
      };
      if (typeof image.decode === 'function') image.decode().then(surfaceReady).catch(() => {});
      else {
        image.onload = surfaceReady;
        if (image.complete && image.naturalWidth) surfaceReady();
      }
    }

    try {
      const module = await loadHeaderWeatherSunSceneModule();
      if (overlay.__sunSceneMountToken !== mountToken) {
        return;
      }

      const scene = await module.mountHeaderWeatherSunScene(canvas, {
        sunTextureUrl: assetConfig.sunTextureUrl,
        geoState: overlay.__sunLatestAssetConfig?.geoState || assetConfig.geoState,
        getTimeMs: getHeaderWeatherNowMs,
        onAppearanceChange: appearance => {
          if (overlay.__sunSceneMountToken !== mountToken) return;
          overlay.style.setProperty('--orb-sun-recovery-filter', appearance.recoveryFilter);
          overlay.style.setProperty('--orb-sun-glow-rgb', appearance.glowRgb);
          overlay.dataset.sunElevation = Number.isFinite(appearance.elevationDeg)
            ? appearance.elevationDeg.toFixed(3) : 'unknown';
        },
        getOpticalCenter: () => {
          const skyCenter = overlay.__getWeatherSkyOpticalCenter?.();
          if (skyCenter) return skyCenter;
          const bounds = canvas.getBoundingClientRect();
          const region = overlay.closest('.weather-header-preview, .weather-header-dropdown__hero')?.getBoundingClientRect();
          if (!region || !bounds.width || !bounds.height) return null;
          return {
            x: (region.left + region.width / 2 - bounds.left) / bounds.width,
            y: 1 - (region.top + region.height / 2 - bounds.top) / bounds.height,
          };
        },
        onStateChange: state => {
          if (overlay.__sunSceneMountToken !== mountToken) return;
          overlay.dataset.sunScene = state;
          if (state === 'failed' || state === 'lost') overlay.__sunSceneRetryAfter = Date.now() + 30000;
          if (image) image.hidden = state === 'ready' || overlay.dataset.sunSurface !== 'ready';
        },
      });

      if (overlay.__sunSceneMountToken !== mountToken) {
        scene.dispose();
        return;
      }

      overlay.__sunScene = scene;
      scene.setGeoState(overlay.__sunLatestAssetConfig?.geoState || assetConfig.geoState);
      if (scene.recovery) return;
      if (!overlay.__sunSceneResizeObserver && typeof ResizeObserver === 'function') {
        overlay.__sunSceneResizeObserver = new ResizeObserver(() => {
          overlay.__sunScene?.resize();
        });
        overlay.__sunSceneResizeObserver.observe(overlay);
      }

      if (video) {
        video.pause();
        video.hidden = true;
        if (video.dataset.currentSrc) {
          video.removeAttribute('src');
          video.load();
          delete video.dataset.currentSrc;
        }
      }
      canvas.hidden = false;
      scene.resize();
    } catch (error) {
      console.error('Header weather Sun scene failed:', error);
      if (overlay.__sunSceneMountToken === mountToken) {
        overlay.__sunSceneError = error;
        overlay.__sunSceneMountToken = null;
        overlay.__sunSceneRetryAfter = Date.now() + 30000;
        overlay.dataset.sunScene = 'failed';
        if (image) image.hidden = overlay.dataset.sunSurface !== 'ready';
      }
    }
  }

  async function mountHeaderWeatherMoonScene(overlay, assetConfig) {
    stopHeaderWeatherOrbRender(overlay);
    const token = {};
    overlay.__moonSceneMountToken = token;
    overlay.__moonLatestAssetConfig = assetConfig;
    const current = () => overlay.isConnected !== false && overlay.__moonSceneMountToken === token;
    const canvas = overlay.querySelector('canvas'), video = overlay.querySelector('video'), image = overlay.querySelector('img');
    if (!canvas || !video || !image) { overlay.__moonSceneMountToken = null; return; }
    video.onloadeddata = video.oncanplay = video.onloadedmetadata = video.onerror = null;
    video.pause(); video.hidden = true;
    if (video.dataset.currentSrc) { video.removeAttribute('src'); video.load(); delete video.dataset.currentSrc; }
    canvas.hidden = true; image.hidden = true;
    overlay.dataset.moonScene = 'loading';
    try {
      const url = new URL(resolveHeaderWeatherSunSceneModuleUrl());
      url.pathname = url.pathname.replace('header-weather-sun-scene.js', 'header-weather-moon-scene.js');
      if (headerWeatherMoonSceneModuleRetry) url.searchParams.set('moon-retry', headerWeatherMoonSceneModuleRetry);
      const module = await (headerWeatherMoonSceneModulePromise ||= import(/* webpackIgnore: true */ url.href));
      if (!current()) return;
      const scene = await module.createHeaderWeatherMoonScene(canvas, {
        image,
        geoState: overlay.__moonLatestAssetConfig.geoState, getTimeMs: getHeaderWeatherNowMs, isCurrent: current, skyProjection: 'dome', deferTerrain: true,
        discFraction: HEADER_WEATHER_MOON_DISC_FRACTION, terrainSize: 768, fallbackTerrainSize: 512,
        getGeoState: () => overlay.__moonLatestAssetConfig?.geoState,
        onReady: () => { if (current()) overlay.dataset.moonScene = 'ready'; },
      });
      if (!current()) { scene?.dispose(); return; }
      overlay.__moonScene = scene;
      scene.setGeoState(overlay.__moonLatestAssetConfig.geoState);
      await scene.whenReady;
      if (!current()) return;
      if (image.hidden && canvas.dataset.moonDetail === 'paused') overlay.dataset.moonScene = 'paused';
    } catch (error) {
      if (!current()) return;
      if (canvas.dataset.moonDetail !== 'fallback') {
        overlay.__moonScene?.dispose(); overlay.__moonScene = null; overlay.__moonSceneMountToken = null;
      }
      overlay.__moonSceneError = error;
      headerWeatherMoonSceneModulePromise = null; headerWeatherMoonSceneModuleRetry += 1;
      overlay.__moonSceneRetryAfter = performance.now() + 15000;
      overlay.dataset.moonScene = 'failed';
    }
  }

  function setHeaderWeatherOrbSource(overlay, kind, assetConfig) {
    const video = overlay.querySelector('video');
    const canvas = overlay.querySelector('canvas');
    const image = overlay.querySelector('img');
    const videoSources = Array.isArray(assetConfig?.sources)
      ? assetConfig.sources.filter(Boolean)
      : assetConfig?.src
        ? [assetConfig.src]
        : assetConfig?.sunTextureUrl
          ? [assetConfig.sunTextureUrl]
          : [];
    const isHeaderSun = kind === 'sun' && assetConfig?.type === 'header-sun';
    const isHeaderMoon = kind === 'moon' && assetConfig?.type === 'header-moon';
    if (!video) {
      stopHeaderWeatherOrbRender(overlay);
      return;
    }

    overlay.classList.toggle('is-sun', kind === 'sun');
    overlay.classList.toggle('is-moon', kind === 'moon');
    overlay.classList.toggle('is-header-sun', isHeaderSun);
    overlay.classList.toggle('is-header-moon', isHeaderMoon);
    overlay.classList.remove('is-native-alpha');
    overlay.dataset.orbKind = kind || '';

    if (!kind || !assetConfig || (!isHeaderSun && !isHeaderMoon && !videoSources.length && !assetConfig.src)) {
      stopHeaderWeatherOrbRender(overlay);
      stopHeaderWeatherMoonTimelineSync(overlay);
      overlay.hidden = true;
      overlay.classList.remove('is-visible');
      overlay.classList.remove('has-cloud-veil');
      video.onloadeddata = null;
      video.oncanplay = null;
      video.onerror = null;
      if (video.dataset.currentSrc) {
        video.pause();
        video.removeAttribute('src');
        video.load();
        delete video.dataset.currentSrc;
      }
      if (canvas) {
        clearHeaderWeatherOrbCanvas(overlay);
        canvas.hidden = true;
      }
      if (image?.dataset.currentSrc) {
        image.removeAttribute('src');
        delete image.dataset.currentSrc;
      }
      if (image) {
        image.hidden = true;
      }
      delete overlay.dataset.currentSourceList;
      delete overlay.dataset.currentSourceIndex;
      overlay.style.removeProperty('--orb-cloud-alpha');
      overlay.style.removeProperty('--orb-core-opacity');
      overlay.style.removeProperty('--orb-cloud-blur');
      overlay.style.removeProperty('--orb-cloud-stretch-x');
      overlay.style.removeProperty('--orb-cloud-stretch-y');
      overlay.style.removeProperty('--orb-cloud-drift');
      overlay.style.removeProperty('--orb-cloud-lift');
      overlay.style.removeProperty('--orb-cloud-depth-alpha');
      overlay.style.removeProperty('--orb-cloud-highlight-alpha');
      return;
    }

    overlay.hidden = false;
    overlay.classList.add('is-visible');
    delete overlay.dataset.fallbackSrc;

    if (isHeaderMoon) {
      overlay.__moonLatestAssetConfig = assetConfig;
      if (overlay.__moonScene && overlay.dataset.moonScene === 'failed' && performance.now() >= (overlay.__moonSceneRetryAfter || 0)) {
        void mountHeaderWeatherMoonScene(overlay, assetConfig);
      } else if (overlay.__moonScene) {
        overlay.__moonScene.setGeoState(assetConfig.geoState);
      } else if (!overlay.__moonSceneMountToken && performance.now() >= (overlay.__moonSceneRetryAfter || 0)) {
        void mountHeaderWeatherMoonScene(overlay, assetConfig);
      }
      return;
    }

    if (isHeaderSun) {
      overlay.__sunLatestAssetConfig = assetConfig;
      if (overlay.__sunScene && (overlay.dataset.sunScene === 'failed' || overlay.dataset.sunScene === 'lost')) {
        if (Date.now() < (overlay.__sunSceneRetryAfter || 0)) return;
        stopHeaderWeatherSunScene(overlay);
      }
      if (overlay.__sunScene) {
        updateHeaderWeatherSunSceneGeo(overlay, assetConfig.geoState);
        if (overlay.__sunScene.recovery) return;
        if (video) {
          video.hidden = true;
        }
        if (canvas) {
          canvas.hidden = false;
        }
        if (image) image.hidden = overlay.dataset.sunScene === 'ready' || overlay.dataset.sunSurface !== 'ready';
        return;
      }
      if (overlay.__sunSceneMountToken) {
        if (video) {
          video.hidden = true;
        }
        if (canvas) {
          canvas.hidden = false;
        }
        if (image) image.hidden = overlay.dataset.sunScene === 'ready' || overlay.dataset.sunSurface !== 'ready';
        return;
      }
      if (Date.now() < (overlay.__sunSceneRetryAfter || 0)) return;
      mountHeaderWeatherSunScene(overlay, assetConfig);
      return;
    }

    stopHeaderWeatherSunScene(overlay);

    if (assetConfig.type === 'video-keyed') {
      if (kind === 'moon' || kind === 'sun') {
        video.loop = false;
      }

      const sourceListKey = videoSources.join('|');
      if (overlay.dataset.currentSourceList !== sourceListKey) {
        overlay.dataset.currentSourceList = sourceListKey;
        overlay.dataset.currentSourceIndex = '0';
      }

      const tryVideoSource = sourceIndex => {
        const nextSource = videoSources[sourceIndex];
        const usesNativeAlpha = /\.webm(?:\?|#|$)/i.test(nextSource || '');
        overlay.classList.toggle('is-native-alpha', (kind === 'moon' || kind === 'sun') && usesNativeAlpha);
        const directVideoMode =
          assetConfig.renderMode === 'video-direct' || assetConfig.renderMode === 'video-alpha' || usesNativeAlpha;
        if (!nextSource) {
          stopHeaderWeatherOrbRender(overlay);
          video.pause();
          video.hidden = true;
          if (canvas) {
            canvas.hidden = true;
            clearHeaderWeatherOrbCanvas(overlay);
          }
          if (image) {
            image.hidden = true;
          }
          return;
        }

        overlay.dataset.currentSourceIndex = String(sourceIndex);

        let didAttemptPlayback = false;
        const startPlayback = () => {
          if (didAttemptPlayback) {
            return;
          }
          didAttemptPlayback = true;

          video
            .play()
            .then(() => {
              if (directVideoMode) {
                stopHeaderWeatherOrbRender(overlay);
                video.hidden = false;
                if (canvas) {
                  canvas.hidden = true;
                  clearHeaderWeatherOrbCanvas(overlay);
                }
                if (image) {
                  image.hidden = true;
                }
                if ((kind === 'moon' || kind === 'sun') && assetConfig.timelineBase) {
                  overlay.__moonTimelineBase = assetConfig.timelineBase;
                  const readTimeline = () => {
                    const base = overlay.__moonTimelineBase;
                    if (!base) {
                      return null;
                    }
                    const videoDurationSec =
                      Number(base.videoDurationSec) ||
                      (kind === 'sun' ? HEADER_WEATHER_SUN_VIDEO_DURATION_SEC : HEADER_WEATHER_MOON_VIDEO_DURATION_SEC);
                    if (kind === 'moon') {
                      if (!Number.isFinite(base.nightStart) || !Number.isFinite(base.nightEnd)) {
                        return {
                          nightProgress: Number(base.nightProgress) || 0,
                          videoDurationSec,
                        };
                      }
                      const nowMs = getHeaderWeatherNowMs();
                      return {
                        nightProgress: clampHeaderWeatherValue(
                          (nowMs - base.nightStart) / Math.max(base.nightEnd - base.nightStart, 1),
                          0,
                          1
                        ),
                        videoDurationSec,
                      };
                    }
                    if (!Number.isFinite(base.dayStart) || !Number.isFinite(base.dayEnd)) {
                      return {
                        dayProgress: Number(base.dayProgress) || 0,
                        videoDurationSec,
                      };
                    }
                    const nowMs = getHeaderWeatherNowMs();
                    return {
                      dayProgress: clampHeaderWeatherValue(
                        (nowMs - base.dayStart) / Math.max(base.dayEnd - base.dayStart, 1),
                        0,
                        1
                      ),
                      videoDurationSec,
                    };
                  };
                  syncHeaderWeatherOrbVideoTimeline(overlay, readTimeline());
                  startHeaderWeatherOrbTimelineSync(overlay, readTimeline);
                } else {
                  stopHeaderWeatherMoonTimelineSync(overlay);
                }
              } else {
                video.hidden = true;
                if (canvas) {
                  canvas.hidden = false;
                }
                if (image) {
                  image.hidden = true;
                }
                startHeaderWeatherOrbRender(overlay);
                stopHeaderWeatherMoonTimelineSync(overlay);
              }
            })
            .catch(() => {
              tryVideoSource(sourceIndex + 1);
            });
        };

        video.onloadeddata = startPlayback;
        video.oncanplay = startPlayback;
        video.onloadedmetadata = () => {
          if ((kind === 'moon' || kind === 'sun') && overlay.__moonTimelineGetter) {
            syncHeaderWeatherOrbVideoTimeline(overlay, overlay.__moonTimelineGetter());
          }
        };
        video.onerror = () => {
          tryVideoSource(sourceIndex + 1);
        };

        if (video.dataset.currentSrc !== nextSource) {
          stopHeaderWeatherOrbRender(overlay);
          video.pause();
          video.dataset.currentSrc = nextSource;
          video.src = nextSource;
          video.load();
          return;
        }

        startPlayback();
      };

      tryVideoSource(Number(overlay.dataset.currentSourceIndex || 0));
      return;
    }

    stopHeaderWeatherOrbRender(overlay);
    video.onloadeddata = null;
    video.oncanplay = null;
    video.onerror = null;
    video.pause();
    video.hidden = true;
    if (video.dataset.currentSrc) {
      video.removeAttribute('src');
      video.load();
      delete video.dataset.currentSrc;
    }

    if (canvas) {
      clearHeaderWeatherOrbCanvas(overlay);
      canvas.hidden = true;
    }

    if (image) {
      if (image.dataset.currentSrc !== assetConfig.src) {
        image.dataset.currentSrc = assetConfig.src;
        image.src = assetConfig.src;
      }
      image.hidden = false;
    }
  }

  function syncHeaderWeatherCloudBandLayout(host) {
    if (!host) {
      return;
    }

    const pageHeader = document.querySelector('.header');
    const weatherShell = pageHeader?.querySelector('.header-weather-shell');
    if (!pageHeader || !weatherShell) {
      host.style.removeProperty('--header-weather-cloud-rise');
      return;
    }

    const headerTop = pageHeader.getBoundingClientRect().top;
    const shellTop = weatherShell.getBoundingClientRect().top;
    const risePx = Math.max(0, Math.ceil(shellTop - headerTop + 2));
    host.style.setProperty('--header-weather-cloud-rise', `${risePx}px`);
  }

  function scheduleHeaderWeatherOrbSync(host) {
    if (!host?.shadowRoot) {
      return;
    }

    if (host.__weatherOrbSyncFrameScheduled) {
      host.__weatherOrbSyncPending = true;
      return;
    }

    host.__weatherOrbSyncFrameScheduled = true;
    window.requestAnimationFrame(() => {
      host.__weatherOrbSyncFrameScheduled = false;
      void syncHeaderWeatherOrbOverlay(host).finally(() => {
        if (host.isConnected && host.dataset.weatherMounted === 'true') {
          syncHeaderWeatherAttribution(host);
        }
      });
    });
  }

  // This path only applies cached data; it remains independent of network refreshes.
  function syncHeaderWeatherCachedOrbPhase(host, clockTick = false) {
    syncHeaderWeatherPrecipitation(host);
    if (!host?.isConnected || host.dataset.weatherMounted !== 'true' || !host.shadowRoot
      || !host.__weatherSolarClock || !isHeaderWeatherCoordinateSelectionApplied(host)) return false;
    const deviceCoordinates = parseHeaderWeatherCoordinates(host.dataset.weatherLocation);
    if (!deviceCoordinates) return false;
    const snapshot = host.__weatherAstroSnapshot;
    const astroData = snapshot?.location === host.dataset.weatherLocation ? snapshot.data : null;
    renderHeaderWeatherOrbOverlay(host, astroData, deviceCoordinates, clockTick);
    return true;
  }

  function syncHeaderWeatherSatelliteClouds(host, overlay, geoState, moonPart, active, daylight = true) {
    const latitude = geoState?.latitude, longitude = geoState?.longitude;
    const position = moonPart?.sky;
    // Fixed Meteosat coverage, shared with the satellite API and renderer.
    const inCoverage = latitude >= 47 && latitude <= 55.8 && longitude >= 5 && longitude <= 16;
    const current = active && !document.hidden && !Number.isFinite(geoState?.appearanceTimeMs) &&
      position?.elevationDeg >= 12 && inCoverage;
    if (!headerWeatherSatelliteCloudModulePromise && !current) return;
    const token = {};
    overlay.__weatherSatelliteCloudToken = token;
    if (!headerWeatherSatelliteCloudModulePromise) {
      const url = new URL(resolveHeaderWeatherSunSceneModuleUrl());
      url.pathname = url.pathname.replace('header-weather-sun-scene.js', 'header-weather-satellite-clouds.js');
      headerWeatherSatelliteCloudModulePromise = import(/* webpackIgnore: true */ url.href).catch(() => null);
    }
    void headerWeatherSatelliteCloudModulePromise.then(async module => {
      if (!module || overlay.__weatherSatelliteCloudToken !== token || !overlay.isConnected) return;
      const stamp = await module.syncHeaderWeatherSatelliteClouds(overlay, geoState, position, current, { daylight });
      if (overlay.__weatherSatelliteCloudToken !== token || overlay.__weatherSatelliteStamp === stamp) return;
      overlay.__weatherSatelliteStamp = stamp;
      syncHeaderWeatherAttribution(host);
    }).catch(() => {});
  }

  function renderHeaderWeatherOrbOverlay(host, astroData, deviceCoordinates, clockTick = false) {
    if (window.innerWidth <= 900 && (host.hasAttribute('data-weather-panel-retained') ||
      host.dataset.weatherExpanded === 'true' &&
      !host.shadowRoot.querySelector('.weather-header-dropdown[data-weather-panel-scene]'))) return;
    const geoState = {
      latitude: getHeaderWeatherFiniteNumber(astroData?.locationMeta?.latitude) ?? deviceCoordinates.latitude,
      longitude: getHeaderWeatherFiniteNumber(astroData?.locationMeta?.longitude) ?? deviceCoordinates.longitude,
      timeMs: getHeaderWeatherNowMs(),
      appearanceTimeMs: null,
    };
    // Both live views use the same instant and committed weather observation.
    const weather = host.__weatherWidgetInstance?.getState?.()?.weather || host.__weatherWidgetData || null;
    const presentation = resolveHeaderWeatherOrbPresentation(host, astroData, geoState.timeMs, geoState);
    const orbAtmosphere = resolveHeaderWeatherOrbAtmosphere(host, null, weather);
    host.__weatherOrbAtmosphere = orbAtmosphere;
    applyHeaderWeatherTextReadability(host, orbAtmosphere, weather);
    const widgetBasePath = getHeaderWeatherWidgetBasePath(host);
    const assetsModuleBase = getHeaderWeatherAssetsBasePath(host);
    const moonAssetConfig = { type: 'header-moon', geoState };
    const sunAssetConfig =
      widgetBasePath && assetsModuleBase
        ? {
            type: 'header-sun',
            assetsModuleBase,
            sunTextureUrl: `${widgetBasePath}/assets/sun_2k-sc1guPlV.jpg?v=${WEATHER_WIDGET_ASSET_VERSION}`,
            geoState,
          }
        : null;

    const solarClock = host.__weatherSolarClock;
    const projectSky = (context, atmosphere) => solarClock?.withSkyPresentation?.(
      context.presentation, context.geoState, solarClock, atmosphere);
    const backdropFor = (context, sky, atmosphere) => {
      if (sky) return sky.backdrop;
      const { timeMs, appearanceTimeMs, latitude, longitude } = context.geoState;
      return solarClock?.solarSkyBackdrop?.(
        solarClock.solarPosition?.(appearanceTimeMs ?? timeMs, latitude, longitude), atmosphere);
    };
    const currentContext = { presentation, geoState };
    const currentSky = projectSky(currentContext, orbAtmosphere);
    const applyOrbStack = (stack, variantActive, atmosphere = orbAtmosphere, sceneContext = currentContext,
      sky = currentSky) => {
      if (!stack) {
        return;
      }

      const moonPart = sky?.moon || sceneContext.presentation?.moon;
      const lunarDaylight = moonPart?.daylight ?? Number(sceneContext.presentation?.phase === 'day' ||
        Number.isFinite(sceneContext.geoState.appearanceTimeMs));
      const sunPart = sky?.sun || { active: false, opacity: 0 };
      const sceneSunAssetConfig = sunAssetConfig ? { ...sunAssetConfig, geoState: sceneContext.geoState } : null;
      if (stack.moon) {
        applyHeaderWeatherOrbCrossfade(stack.moon, moonPart);
        if (variantActive && moonPart?.active) {
          setHeaderWeatherOrbSource(stack.moon, 'moon', {
            ...moonAssetConfig, geoState: { ...sceneContext.geoState, daylight: lunarDaylight },
          });
          solarClock?.applyHeaderWeatherOrbAtmosphere(stack.moon, atmosphere, { ...moonPart, daylight: lunarDaylight });
        } else {
          setHeaderWeatherOrbSource(stack.moon, null, null);
          solarClock?.applyHeaderWeatherOrbAtmosphere(stack.moon, 0);
        }
      }

      if (stack.sun) {
        applyHeaderWeatherOrbCrossfade(stack.sun, sunPart);
        if (variantActive && sunPart?.active) {
          setHeaderWeatherOrbSource(stack.sun, 'sun', sceneSunAssetConfig);
          solarClock?.applyHeaderWeatherOrbAtmosphere(stack.sun, atmosphere);
          if (sceneSunAssetConfig?.type === 'header-sun') {
            updateHeaderWeatherSunSceneGeo(stack.sun, sceneContext.geoState);
          }
        } else {
          stopHeaderWeatherSunScene(stack.sun);
          setHeaderWeatherOrbSource(stack.sun, null, null);
          solarClock?.applyHeaderWeatherOrbAtmosphere(stack.sun, 0);
        }
      }
      const displayedSun = host.__weatherSolarClock?.applySkyPositions?.(
        stack, moonPart, sunPart, resolveHeaderWeatherOrbFixedLayout, getHeaderWeatherPressureLang(host));
      if (stack.moon) syncHeaderWeatherSatelliteClouds(host, stack.moon, sceneContext.geoState, moonPart,
        variantActive && moonPart?.active && !atmosphere.clearSky, moonPart?.daylight === undefined || lunarDaylight > 0);
      if (stack.sun) host.__weatherSolarClock?.applySkyFog?.(stack.sun, sunPart, atmosphere, displayedSun);
    };

    const header = host.closest('.header');
    const mobileNav = document.getElementById('mobile-nav');
    const currentBackdrop = backdropFor(currentContext, currentSky, orbAtmosphere);
    host.__weatherCurrentBackdrop = currentBackdrop;
    if (header) applyHeaderWeatherSkyBackdrop(header, currentBackdrop);
    if (mobileNav) applyHeaderWeatherSkyBackdrop(mobileNav, currentBackdrop);
    const previewContainer = host.shadowRoot.querySelector('.weather-header-preview');
    if (previewContainer && !(clockTick && host.hasAttribute('data-weather-curtain-open'))) {
      const starWeight = resolveHeaderWeatherStarOpacity(presentation);
      const stars = solarClock?.resolveHeaderWeatherStarLayers(starWeight, orbAtmosphere, currentSky);
      const starsBack = ensureHeaderWeatherStarsBackLayer(previewContainer);
      if (starsBack) {
        const syncExistingStarsToHeader = () => {
          const siteHeader = document.querySelector('.header');
          if (!siteHeader?.isConnected || !previewContainer.isConnected || !starsBack.isConnected) return;
          const headerRect = siteHeader.getBoundingClientRect();
          // The preview moves with the curtain. Its host stays at the layout origin.
          const hostRect = host.getBoundingClientRect();
          const headerCenter = headerRect.left + headerRect.width / 2;
          const hostCenter = hostRect.left + hostRect.width / 2;
          const sceneShift = clampHeaderWeatherValue((hostCenter - headerCenter) * 0.75, -360, 360);
          starsBack.style.setProperty('--header-stars-left', `${(headerRect.left - hostRect.left).toFixed(2)}px`);
          starsBack.style.setProperty('--header-stars-top', `${(headerRect.top - hostRect.top).toFixed(2)}px`);
          starsBack.style.setProperty('--header-stars-width', `${headerRect.width.toFixed(2)}px`);
          starsBack.style.setProperty('--header-stars-height', `${headerRect.height.toFixed(2)}px`);
          starsBack.style.setProperty('--header-stars-scene-shift-x', `${sceneShift.toFixed(2)}px`);
        };
        syncExistingStarsToHeader();
        if (!starsBack.__headerBoundsSyncBound) {
          starsBack.__headerBoundsSyncBound = true;
          window.addEventListener('resize', syncExistingStarsToHeader, { passive: true });
          if (typeof ResizeObserver === 'function') {
            starsBack.__headerBoundsObserver = new ResizeObserver(syncExistingStarsToHeader);
            const siteHeader = document.querySelector('.header');
            if (siteHeader) starsBack.__headerBoundsObserver.observe(siteHeader);
          }
        }
        solarClock?.applyHeaderWeatherStars(starsBack, 'preview', stars);
      }
      previewContainer.classList.remove('is-night-sky', 'is-day-sky');
      previewContainer.style.removeProperty('--preview-stars-opacity');
      previewContainer.style.removeProperty('--preview-day-stars-opacity');
      const previewStack = ensureHeaderWeatherOrbStack(previewContainer, 'preview');
      syncHeaderWeatherPreviewLayerOrder(previewContainer);
      applyOrbStack(previewStack, true);
    }

    const dropdownMenu = host.shadowRoot.querySelector('.weather-header-dropdown');
    const dropdownHero = dropdownMenu?.querySelector('.weather-header-dropdown__hero');
    const dropdownMenuScene = dropdownMenu?.querySelector('.weather-header-dropdown__scene');
    const dropdownContext = resolveHeaderWeatherDropdownSceneContext(host, presentation, geoState, weather);
    const dropdownAtmosphere = resolveHeaderWeatherDropdownAtmosphere(host, orbAtmosphere, dropdownContext.selected);
    const dropdownSky = dropdownContext.forecast ? projectSky(dropdownContext, dropdownAtmosphere) : currentSky;
    if (dropdownMenu) {
      applyHeaderWeatherSkyBackdrop(dropdownMenu, backdropFor(dropdownContext, dropdownSky, dropdownAtmosphere));
    }
    // Keep the last scene visible during exit. New renderers start only at rest.
    const renderDropdownScene = dropdownMenu?.hasAttribute('data-weather-panel-scene') &&
      host.shadowRoot.querySelector('.weather-header-trigger')?.getAttribute('aria-expanded') === 'true';
    if (renderDropdownScene) {
      const starWeight = dropdownContext.forecast
        ? (dropdownContext.presentation.dominantKind === 'moon' ? 1 : 0)
        : resolveHeaderWeatherStarOpacity(presentation);
      const stars = solarClock?.resolveHeaderWeatherStarLayers(starWeight, dropdownAtmosphere, dropdownSky, dropdownContext.forecast);
      dropdownMenu.style.setProperty('--dropdown-stars-opacity', (stars?.faint ?? 0).toFixed(3));
      const dropdownStarsBack = ensureHeaderWeatherDropdownStarsBackLayer(dropdownMenu);
      if (dropdownStarsBack) {
        solarClock?.applyHeaderWeatherStars(dropdownStarsBack, 'dropdown', stars);
      }
      if (dropdownMenuScene) {
        dropdownMenuScene.classList.remove('is-night-sky', 'is-day-sky');
        dropdownMenuScene.style.removeProperty('--dropdown-stars-opacity');
        dropdownMenuScene.style.removeProperty('--dropdown-day-stars-opacity');
      }
    }
    if (dropdownHero && renderDropdownScene) {
      const dropdownStack = ensureHeaderWeatherOrbStack(dropdownHero, 'dropdown');
      applyOrbStack(dropdownStack, true, dropdownAtmosphere, dropdownContext, dropdownSky);
    }

    // A one-second sky tick must not repeatedly lay out the same text.
    // Location, data, panel, viewport and forecast events still refresh immediately.
    const minute = Math.floor(geoState.timeMs / 60000);
    const previous = host.__weatherReadingClock;
    if (!clockTick || previous?.minute !== minute || previous.weather !== weather ||
        previous.panel !== dropdownMenu || previous.phase !== presentation.phase) {
      host.__weatherReadingClock = { minute, weather, panel: dropdownMenu, phase: presentation.phase };
      enforceHeaderWeatherToggleArrow(host);
      scheduleHeaderWeatherMenuPlacement(host);
      syncHeaderWeatherUnifiedReadings(host);
      scheduleHeaderWeatherReadingsSync(host);
      syncHeaderWeatherLiveClock(host, geoState.timeMs);
      syncHeaderWeatherCloudBandLayout(host);
    }
    syncHeaderWeatherShootingStars(host);
    host.__weatherWidgetInstance?.syncClock?.(geoState.timeMs);
  }

  async function syncHeaderWeatherOrbOverlay(host) {
    syncHeaderWeatherPrecipitation(host);
    if (!host?.shadowRoot || !isHeaderWeatherCoordinateSelectionApplied(host)) {
      return;
    }

    const deviceCoordinates = parseHeaderWeatherCoordinates(host.dataset.weatherLocation);
    if (!deviceCoordinates) {
      host.shadowRoot.querySelectorAll('.weather-orb-overlay').forEach(overlay => {
        setHeaderWeatherOrbSource(overlay, null, null);
      });
      return;
    }

    if (host.__weatherOrbSyncInFlight) {
      host.__weatherOrbSyncPending = true;
      return;
    }

    host.__weatherOrbSyncInFlight = true;

    const syncToken = `${Date.now()}:${Math.random()}`;
    host.__weatherOrbSyncToken = syncToken;
    const lifecycle = host.__weatherLifecycleGeneration || 0;
    const generation = host.__weatherLocationGeneration || 0;
    const location = host.dataset.weatherLocation;
    const isCurrent = () =>
      host.isConnected &&
      host.dataset.weatherMounted === 'true' &&
      host.__weatherOrbSyncToken === syncToken &&
      (host.__weatherLifecycleGeneration || 0) === lifecycle &&
      (host.__weatherLocationGeneration || 0) === generation &&
      host.dataset.weatherLocation === location &&
      isHeaderWeatherCoordinateSelectionApplied(host);

    try {
      await syncHeaderWeatherClockWithServers();
      if (!isCurrent()) return;

      const snapshot = host.__weatherAstroSnapshot;
      let astroData = snapshot?.location === location ? snapshot.data : null;
      try {
        astroData = await resolveHeaderWeatherAstro(host);
      } catch {
        // Keep the last valid sky.
      }

      if (!isCurrent()) return;
      if (astroData) host.__weatherAstroSnapshot = { location, data: astroData };
      host.__weatherTimeZone = resolveHeaderWeatherTimeZone(host, astroData?.locationMeta || null);

      try {
        const currentMeta = await resolveHeaderWeatherCurrent(host);
        if (!isCurrent()) return;
        if (currentMeta) host.__weatherCurrentMeta = currentMeta;
      } catch {
        // Keep the last valid sky.
      }

      if (!isCurrent()) {
        return;
      }

      renderHeaderWeatherOrbOverlay(host, astroData, deviceCoordinates);
    } finally {
      host.__weatherOrbSyncInFlight = false;
      if (host.__weatherOrbSyncPending && host.isConnected && host.dataset.weatherMounted === 'true') {
        host.__weatherOrbSyncPending = false;
        scheduleHeaderWeatherOrbSync(host);
      }
    }
  }

  function syncHeaderWeatherExpandedState(host) {
    if (!host) {
      document.body?.classList.remove('header-weather-expanded');
      emitHeaderWeatherEvent('site-shell:weather-toggle', false);
      return;
    }
    const root = host.shadowRoot;
    const trigger = root?.querySelector('.weather-header-trigger');
    const dropdown = root?.querySelector('.weather-header-dropdown');
    const expanded = trigger?.getAttribute('aria-expanded') === 'true';
    const nextExpandedState = expanded ? 'true' : 'false';
    const bodyNeedsSync = document.body?.classList.contains('header-weather-expanded') !== expanded;
    const mobile = window.innerWidth <= 900;
    // The widget may update its dataset before the shell sees the trigger change.
    if (host.dataset.weatherExpanded !== nextExpandedState || bodyNeedsSync) {
      host.dataset.weatherExpanded = nextExpandedState;
      document.body?.classList.toggle('header-weather-expanded', expanded);
      emitHeaderWeatherEvent('site-shell:weather-toggle', expanded);
    }

    root?.querySelector('.weather-header-preview')?.toggleAttribute('inert', expanded && mobile);
    syncHeaderWeatherDropdownPlacement(host);
    const setCurtain = open => {
      // The desktop header stays visible behind its popover. Only the mobile
      // curtain hides the preview and suspends the cloud, rain and sun clocks.
      host.toggleAttribute('data-weather-curtain-open', open && mobile);
      host.closest('header.header')?.toggleAttribute('data-weather-curtain-open', open);
    };
    if (expanded && mobile && dropdown) {
      if (!host.__weatherCurtainFrame && !host.hasAttribute('data-weather-curtain-open')) {
        applyHeaderWeatherSkyBackdrop(dropdown, host.__weatherCurrentBackdrop);
        host.__weatherCurtainFrame = window.requestAnimationFrame(() => {
          host.__weatherCurtainFrame = 0;
          if (!dropdown.isConnected || root.querySelector('.weather-header-trigger')?.getAttribute('aria-expanded') !== 'true') return;
          // Place the hidden panel at its starting offset without animating that placement.
          void window.getComputedStyle(dropdown.parentElement).transform;
          host.setAttribute('data-weather-curtain-armed', '');
          setCurtain(true);
        });
      }
    } else {
      if (host.__weatherCurtainFrame) window.cancelAnimationFrame(host.__weatherCurtainFrame);
      host.__weatherCurtainFrame = 0;
      const revealPreview = host.hasAttribute('data-weather-curtain-open') && (!expanded || !mobile);
      setCurtain(expanded && Boolean(dropdown));
      if (revealPreview) scheduleHeaderWeatherReadingsSync(host);
      if (revealPreview && !host.hasAttribute('data-weather-panel-retained')) syncHeaderWeatherCachedOrbPhase(host);
      if (!expanded && bodyNeedsSync && mobile &&
        (document.activeElement === document.body || document.activeElement === host)) {
        trigger?.focus({ preventScroll: true });
      }
    }

    syncHeaderWeatherShootingStars(host);
    syncHeaderWeatherToggleArrow(host);
  }

  function applyHeaderWeatherLocationSearchCopy(host) {
    const root = host?.shadowRoot;
    if (!root) {
      return;
    }

    const lang = normalizeLangCode(
      host?.__weatherLocale || host?.dataset?.weatherLocale || document.documentElement.lang
    );
    const placeholder = HEADER_WEATHER_SEARCH_PLACEHOLDER_BY_LANG[lang] || HEADER_WEATHER_SEARCH_PLACEHOLDER_BY_LANG.en;

    root.querySelectorAll('.weather-location-selector__input').forEach(input => {
      if (!(input instanceof HTMLElement) || input.tagName !== 'INPUT') {
        return;
      }
      if (input.placeholder !== placeholder) {
        input.placeholder = placeholder;
      }
    });
  }

  function bindHeaderWeatherOutsideDismiss(host) {
    if (!host || host.__weatherOutsideDismissHandler) {
      return;
    }

    const handler = event => {
      if (!host.isConnected || host.dataset.weatherExpanded !== 'true') {
        return;
      }

      const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
      const clickedInsideHost = path.includes(host) || host.contains(event.target);
      if (clickedInsideHost) {
        return;
      }

      const collapse = host.__weatherWidgetInstance?.collapse;
      if (typeof collapse === 'function') {
        collapse.call(host.__weatherWidgetInstance);
      } else {
        const trigger = host.shadowRoot?.querySelector('.weather-header-trigger[aria-expanded="true"]');
        trigger?.dispatchEvent(new window.MouseEvent('click', { bubbles: true, composed: true }));
      }

      window.setTimeout(() => syncHeaderWeatherExpandedState(host), 0);
    };

    host.__weatherOutsideDismissHandler = handler;
    document.addEventListener('pointerdown', handler, true);
  }

  function bindHeaderWeatherDropdownScrollState(host) {
    if (!host?.shadowRoot || host.__weatherDropdownScrollHandler) {
      return;
    }

    const onScroll = event => {
      const dropdown = event.target?.closest?.('.weather-header-dropdown');
      if (!(dropdown instanceof HTMLElement)) {
        return;
      }

      if (event.target === dropdown) {
        const top = Math.max(0, Math.min(dropdown.scrollTop, dropdown.scrollHeight - dropdown.clientHeight));
        dropdown.style.setProperty('--weather-dropdown-scene-scroll', `${top}px`);
      }
      dropdown.classList.add('is-scrolling');
      if (host.__weatherDropdownScrollTimer) {
        window.clearTimeout(host.__weatherDropdownScrollTimer);
      }
      host.__weatherDropdownScrollTimer = window.setTimeout(() => {
        dropdown.classList.remove('is-scrolling');
      }, 900);
    };

    host.__weatherDropdownScrollHandler = onScroll;
    host.shadowRoot.addEventListener('scroll', onScroll, true);
  }

  function getHeaderWeatherScrollableDropdownContainer(startNode) {
    if (!(startNode instanceof Element)) {
      return null;
    }

    const candidates = [
      startNode.closest('.weather-header-dropdown__body'),
      startNode.closest('.weather-header-dropdown'),
    ].filter(node => node instanceof HTMLElement);

    return candidates.find(node => node.scrollHeight - node.clientHeight > 1) || candidates[0] || null;
  }

  function bindHeaderWeatherScrollContainment(host) {
    if (!host?.shadowRoot || host.__weatherScrollContainmentBound) {
      return;
    }

    let rulerGesture = null;
    const onWheel = event => {
      if (host.dataset.weatherExpanded !== 'true') {
        return;
      }

      const target = event.target instanceof Element ? event.target : null;
      const dropdown = target?.closest('.weather-header-dropdown');
      if (!dropdown) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (target.closest('.weather-hour-ruler__viewport')) return;

      const scrollContainer = getHeaderWeatherScrollableDropdownContainer(target || dropdown);
      if (!scrollContainer) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      scrollContainer.scrollTop += event.deltaY;
      event.preventDefault();
      event.stopPropagation();
    };

    const onTouchStart = event => {
      rulerGesture = null;
      if (host.dataset.weatherExpanded !== 'true') {
        host.__weatherTouchScrollLastY = null;
        return;
      }

      const touch = event.touches?.[0];
      host.__weatherTouchScrollLastY = touch ? touch.clientY : null;
      if (touch && event.target instanceof Element && event.target.closest('.weather-hour-ruler__viewport')) {
        rulerGesture = { x: touch.clientX, y: touch.clientY, horizontal: null };
      }
    };

    const onTouchMove = event => {
      if (host.dataset.weatherExpanded !== 'true') {
        host.__weatherTouchScrollLastY = null;
        return;
      }

      const target = event.target instanceof Element ? event.target : null;
      const dropdown = target?.closest('.weather-header-dropdown');
      if (!dropdown) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      const touch = event.touches?.[0];
      if (touch && rulerGesture) {
        if (rulerGesture.horizontal === null) {
          const x = Math.abs(touch.clientX - rulerGesture.x);
          const y = Math.abs(touch.clientY - rulerGesture.y);
          if (Math.max(x, y) < 4) return;
          rulerGesture.horizontal = x > y;
        }
        if (rulerGesture.horizontal) {
          event.stopPropagation();
          return;
        }
      }
      const lastY = host.__weatherTouchScrollLastY;
      const scrollContainer = getHeaderWeatherScrollableDropdownContainer(target || dropdown);
      if (!touch || !scrollContainer || !Number.isFinite(lastY)) {
        return;
      }

      const deltaY = lastY - touch.clientY;
      host.__weatherTouchScrollLastY = touch.clientY;
      scrollContainer.scrollTop += deltaY;
      event.preventDefault();
      event.stopPropagation();
    };

    const resetTouch = () => {
      rulerGesture = null;
      host.__weatherTouchScrollLastY = null;
    };

    host.__weatherScrollContainmentBound = true;
    host.__weatherTouchScrollLastY = null;
    host.shadowRoot.addEventListener('wheel', onWheel, { capture: true, passive: false });
    host.shadowRoot.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    host.shadowRoot.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    host.shadowRoot.addEventListener('touchend', resetTouch, true);
    host.shadowRoot.addEventListener('touchcancel', resetTouch, true);
  }

  function clearHeaderWeatherOrbResources(root) {
    headerWeatherRainIntegration?.disposeHeaderWeatherRain(root);
    for (const region of pendingHeaderWeatherRain.keys()) {
      if (!region.isConnected || region === root || root.contains?.(region)) pendingHeaderWeatherRain.delete(region);
    }
    for (const orb of [root, ...(root.querySelectorAll?.('.weather-orb-overlay') || [])]) {
      if (orb.matches?.('.weather-orb-overlay')) setHeaderWeatherOrbSource(orb, null, null);
    }
  }

  // Opt-in, local-only sampling. Count completed layer updates separately
  // from animation callbacks. No polling of rendering contexts or network I/O.
  // Learn the fastest sustained browser cadence. A single early callback
  // (or a long hitch) must not change the visual budget.
  function createWeatherFrameBudget() {
    let target = 1000 / 60, expanded;
    let last = null, burst = 0, count = 0, late = 0, duration = 0, slow = 0, steady = 0;
    let level = 0, cooldown = 0, severe = 0, headerLevel = 0;
    const modes = ['', 'balanced', 'fast'];
    return (time, open) => {
      if (last === null || open !== expanded) {
        // Keep the learned refresh interval across panels. Re-sample it
        // after visibility changes or when the window moves to a new screen.
        // Keep the header's measured budget when the menu closes. Pressure
        // specific to the larger menu must not downgrade a healthy header.
        if (open) headerLevel = level;
        else level = headerLevel;
        expanded = open;
        last = time;
        burst = count = late = duration = slow = steady = cooldown = severe = 0;
        return modes[level];
      }
      // Visibility events reset the sampler separately. A very slow visible
      // device still needs relief, but one hitch must not dominate a window.
      const dt = Math.min(300, time - last);
      if (dt <= 0) return modes[level];
      last = time;
      // Several seconds can elapse before a full sampling window on a
      // heavily loaded screen. Ignore one stall, react to two in succession.
      severe = dt > Math.max(80, target * 5) ? severe + 1 : 0;
      if (severe >= 2 && level !== 2) {
        level = 2;
        burst = count = late = duration = slow = steady = 0;
        return modes[level];
      }
      if (dt > target * 1.22) late++;
      burst += dt;
      duration += dt;
      count++;
      if (count % 6 === 0) {
        target = Math.min(target, burst / 6);
        burst = 0;
      }
      if (duration < 900 || count < 3) return modes[level];

      const load = late >= 3 ? duration / (count * target) : 1;
      // Move down quickly when drawing is far behind. Require several
      // healthy windows to restore effects, one tier at a time.
      slow = load > 1.25 ? slow + 1 : 0;
      steady = load < 1.09 ? steady + duration : 0;
      cooldown = Math.max(0, cooldown - duration);
      if (load > 2.4 || (slow >= 2 && load > 1.65)) {
        level = 2;
      } else if (slow >= 2 && !level) {
        level = 1;
      } else if (steady >= 6500 && level && !cooldown) {
        level--;
        steady = 0;
        cooldown = 15000;
      }
      burst = count = late = duration = 0;
      return modes[level];
    };
  }

  function bindWeatherPerformance(host) {
    if (host.__stopWeatherPerformance) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = null, visible = true, sample;
    const apply = mode => {
      if ((host.dataset.weatherPerformance || '') === mode) return;
      if (mode) host.dataset.weatherPerformance = mode;
      else delete host.dataset.weatherPerformance;
    };
    const tick = time => {
      frame = null;
      if (!host.isConnected) { host.__stopWeatherPerformance(); return; }
      apply(sample(time, host.dataset.weatherExpanded === 'true'));
      frame = window.requestAnimationFrame(tick);
    };
    const sync = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      if (visible && !document.hidden && !reduced.matches) {
        sample = createWeatherFrameBudget();
        frame = window.requestAnimationFrame(tick);
      } else apply('');
    };
    const observer = window.IntersectionObserver && new window.IntersectionObserver(entries => {
      const shown = entries[entries.length - 1]?.isIntersecting;
      if (shown !== visible) { visible = shown; sync(); }
    });
    observer?.observe(host);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('resize', sync);
    reduced.addEventListener?.('change', sync);
    host.__stopWeatherPerformance = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      reduced.removeEventListener?.('change', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('resize', sync);
      apply('');
      delete host.__stopWeatherPerformance;
    };
    sync();
  }

  function bindWeatherFrameMeter(host) {
    if (!['localhost', '127.0.0.1', '[::1]', 'preview.hundesalon-nika.com'].includes(window.location.hostname) ||
        new URLSearchParams(window.location.search).get('weather-fps') !== '1' || host.__stopWeatherMeter) return;
    const label = document.createElement('span');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:50%;bottom:max(4px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483647;pointer-events:none;white-space:nowrap;background:#061510ed;color:#ffe8b7;border-radius:12px;padding:4px 11px;font:600 12px/1.35 system-ui;font-variant-numeric:tabular-nums';
    label.textContent = 'rAF …   ·   ☁︎ …   ·   ☂︎ …';
    document.body.append(label);
    let frame, start, callbacks, expanded, counts;
    const mark = canvas => counts?.set(canvas, (counts.get(canvas) || 0) + 1);
    const tick = time => {
      if (!host.isConnected) { host.__stopWeatherMeter(); return; }
      const open = host.dataset.weatherExpanded === 'true';
      if (start == null || expanded !== open) {
        start = time;
        callbacks = 0;
        counts = new WeakMap();
        expanded = open;
      } else {
        callbacks++;
        const elapsed = time - start;
        if (elapsed >= 2000) {
          const region = host.shadowRoot.querySelector(open ? '.weather-header-dropdown' : '.weather-header-preview');
          const rate = value => {
            const perSecond = value * 1000 / elapsed;
            if (perSecond < .1) return '<0.1';
            return perSecond < 10 ? perSecond.toFixed(1) : Math.round(perSecond);
          };
          const layer = selector => {
            const canvas = region?.querySelector(selector);
            // Native motion continues between uploads. Never report texture
            // uploads as the display rate of the browser compositor.
            if (canvas?.dataset?.weatherCloudPlayback === 'native') return 'WAAPI';
            const updates = canvas && counts.get(canvas);
            return updates ? rate(updates) : '—';
          };
          label.textContent = 'rAF ' + rate(callbacks) + '  ·  ☁︎ ' + layer('canvas[data-weather-procedural-cloud]') +
            '  ·  ☂︎ ' + layer('canvas[data-weather-layer="rain"]');
          start = time;
          callbacks = 0;
          counts = new WeakMap();
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    const sync = () => {
      window.cancelAnimationFrame(frame);
      start = counts = null;
      if (!document.hidden) frame = window.requestAnimationFrame(tick);
    };
    host.__stopWeatherMeter = () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', sync);
      if (window.__nikaWeatherFrame === mark) delete window.__nikaWeatherFrame;
      label.remove();
      delete host.__stopWeatherMeter;
    };
    window.__nikaWeatherFrame = mark;
    document.addEventListener('visibilitychange', sync);
    sync();
  }

  function bindHeaderWeatherState(host) {
    if (!host || host.__weatherStateObserver || !host.shadowRoot) {
      return;
    }

    const observer = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        for (const node of mutation.removedNodes || []) {
          if (!node.isConnected) clearHeaderWeatherOrbResources(node);
        }
      }
      const shouldSync = mutations.some(
        mutation => mutation.attributeName === 'aria-expanded' ||
          Array.from(mutation.addedNodes || []).some(node => node.matches?.('.weather-header-dropdown-frame'))
      );
      const sceneReady = mutations.some(mutation => mutation.attributeName === 'data-weather-panel-scene' &&
        mutation.target.hasAttribute('data-weather-panel-scene'));
      const shouldRestoreLocation = mutations.some(
        mutation => mutation.type === 'childList' || mutation.type === 'characterData'
      );
      const shouldSyncForecast = mutations.some(mutation =>
        mutation.type === 'attributes' && (
          mutation.attributeName === 'class' && mutation.target?.matches?.('.weather-header-dropdown__forecast-pill') ||
          mutation.attributeName === 'data-forecast-hour-time' && mutation.target?.matches?.('.weather-header-dropdown') ||
          ['data-forecast-period', 'data-forecast-phase', 'data-forecast-sample'].includes(mutation.attributeName) && mutation.target?.matches?.('.weather-header-dropdown__forecast-pill.is-active')
        )
      );

      if (shouldSync || shouldRestoreLocation) applyHeaderWeatherPressureCopy(host);
      if (shouldSync) {
        syncHeaderWeatherExpandedState(host);
        syncHeaderWeatherToggleArrow(host);
        syncHeaderWeatherAttribution(host);
        applyHeaderWeatherLocationSearchCopy(host);
        bindHeaderWeatherDropdownScrollState(host);
      }
      if (sceneReady) {
        const frame = host.shadowRoot.querySelector('.weather-header-dropdown[data-weather-panel-scene]')?.parentElement;
        if (window.innerWidth <= 900 && frame && host.dataset.weatherExpanded === 'true' &&
          (document.activeElement === document.body || document.activeElement === host) &&
          !frame.contains(host.shadowRoot.activeElement)) {
          frame.querySelector('.weather-header-dropdown__close')?.focus({ preventScroll: true });
        }
        scheduleHeaderWeatherSceneClipRelease(host);
        scheduleHeaderWeatherOrbSync(host);
        scheduleHeaderWeatherReadingsSync(host);
      }
      // The panel remains mounted through its closing transition. Restore
      // the current sky as soon as the presence guard releases it.
      const released = mutations.some(mutation => mutation.attributeName === 'data-weather-panel-retained') &&
        !host.hasAttribute('data-weather-panel-retained') && host.dataset.weatherExpanded !== 'true';
      if (shouldSyncForecast || sceneReady || released) syncHeaderWeatherCachedOrbPhase(host);
      if (shouldRestoreLocation) {
        scheduleHeaderWeatherAreaLocationLabelRestore(host);
      }
    });

    observer.observe(host.shadowRoot, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
      attributeFilter: ['aria-expanded', 'class', 'data-weather-panel-scene', 'data-forecast-period', 'data-forecast-phase', 'data-forecast-sample', 'data-forecast-hour-time'],
    });

    observer.observe(host, { attributes: true, attributeFilter: ['data-weather-panel-retained'] });
    host.__weatherStateObserver = observer;

    if (!host.__weatherMenuStrictTapBound) {
      const blockNonToggleInteraction = event => {
        const trigger = event.target?.closest?.('.weather-header-trigger');
        if (!trigger) {
          return;
        }
        const toggleButton = event.target?.closest?.('.weather-header-card__toggle');
        if (toggleButton) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
      };
      host.shadowRoot.addEventListener('pointerdown', blockNonToggleInteraction, true);
      host.shadowRoot.addEventListener('click', blockNonToggleInteraction, true);
      host.shadowRoot.addEventListener('touchstart', blockNonToggleInteraction, { capture: true, passive: false });
      host.__weatherMenuStrictTapBound = true;
    }

    if (!host.__weatherManualLocationBound) {
      host.shadowRoot.addEventListener('click', event => {
        if (!event.target?.closest?.('button.weather-location-selector__current')) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        void restoreHeaderWeatherDeviceLocation(host);
      }, true);
      host.__weatherManualLocationBound = true;
    }

    applyHeaderWeatherLocationSearchCopy(host);
    bindHeaderWeatherOutsideDismiss(host);
    bindHeaderWeatherDropdownScrollState(host);
    bindHeaderWeatherScrollContainment(host);
    syncHeaderWeatherAttribution(host);
    syncHeaderWeatherPublicLocationLabel(host);

    // Apply local timezone rendering immediately to avoid stale time flash on first paint.
    syncHeaderWeatherLiveClock(host);

    const syncVisibleFrame = (clockTick = false) => {
      if (!document.hidden && host.isConnected && host.dataset.weatherMounted === 'true' &&
        !syncHeaderWeatherCachedOrbPhase(host, clockTick)) syncHeaderWeatherLiveClock(host);
    };
    syncHeaderWeatherClockWithServers(true).catch(() => null).finally(syncVisibleFrame);

    host.__weatherTimeSyncId = window.setInterval(() => {
      if (!document.hidden) {
        syncHeaderWeatherClockWithServers().catch(() => null);
      }
    }, HEADER_WEATHER_TIME_SYNC_INTERVAL);

    host.__weatherDataRefreshId = window.setInterval(() => {
      void refreshHeaderWeatherLifecycle(host, true);
    }, HEADER_WEATHER_WIDGET_REFRESH_INTERVAL);

    host.__weatherAstroRefreshId = window.setInterval(() => {
      if (!document.hidden) {
        scheduleHeaderWeatherOrbSync(host);
      }
    }, HEADER_WEATHER_ASTRO_REFRESH_INTERVAL);
    host.__weatherSolarPhaseRefreshId = window.setInterval(() => {
      syncVisibleFrame(true);
    }, HEADER_WEATHER_SOLAR_PHASE_REFRESH_INTERVAL);
    host.__weatherAstroVisibilityHandler = () => {
      host.__weatherShootingStars?.sync(true);
      if (document.hidden) stopHeaderWeatherToggleArrowAnimation(host);
      if (!document.hidden) {
        syncVisibleFrame();
        syncHeaderWeatherClockWithServers(true).catch(() => null).finally(syncVisibleFrame);
        scheduleHeaderWeatherOrbSync(host);
        void refreshHeaderWeatherLifecycle(host);
      }
    };
    host.__weatherViewportSyncHandler = () => {
      host.__weatherShootingStars?.sync(true);
      releaseHeaderWeatherSceneClip(host);
      host.__weatherPlacementLockedOnce = false;
      scheduleHeaderWeatherMenuPlacement(host);
      scheduleHeaderBrandColumnAlign(host);
      syncHeaderWeatherCloudBandLayout(host);
      scheduleHeaderWeatherOrbSync(host);
    };
    document.addEventListener('visibilitychange', host.__weatherAstroVisibilityHandler);
    window.addEventListener('pageshow', host.__weatherAstroVisibilityHandler);
    window.addEventListener('online', host.__weatherAstroVisibilityHandler);
    window.addEventListener('resize', host.__weatherViewportSyncHandler, { passive: true });
    window.addEventListener('orientationchange', host.__weatherViewportSyncHandler, { passive: true });
    bindHeaderWeatherReadingsObserver(host);
    host.__weatherGeoPermissionCleanup = observeHeaderWeatherGeoPermission(host, () => restoreHeaderWeatherDeviceLocation(host));

    syncHeaderWeatherExpandedState(host);
    syncHeaderWeatherToggleArrow(host);
    scheduleHeaderWeatherOrbSync(host);
    scheduleHeaderWeatherReadingsSync(host);
  }


  function invalidateHeaderWeatherLocationRequest(host) {
    host.__weatherLocationGeneration = (host.__weatherLocationGeneration || 0) + 1;
    if (host.__weatherGeoAbortController) setHeaderWeatherGeoStatus(host, 'aborted');
    host.__weatherGeoAbortController?.abort();
    host.__weatherGeoAbortController = null;
    host.__weatherGeoResolvePromise = null;
  }

  function getHeaderWeatherSelectedRegion(selection) {
    return [...new Set([selection.region, selection.country].filter(Boolean))].join(', ');
  }

  async function selectHeaderWeatherManualLocation(host, selection) {
    if (!host?.isConnected || host.dataset.weatherMounted !== 'true') return false;
    const point = typeof selection === 'string' ? parseHeaderWeatherCoordinates(selection) : selection;
    if (!hasValidHeaderWeatherCoordinates(point?.latitude, point?.longitude)) return false;

    const latitude = Number(Number(point.latitude).toFixed(6));
    const longitude = Number(Number(point.longitude).toFixed(6));
    const coords = {
      latitude, longitude, manual: true,
      name: point.name,
      region: point.region,
      country: point.country,
      countryCode: point.countryCode,
      timezone: point.timezone,
    };
    invalidateHeaderWeatherLocationRequest(host);
    const generation = host.__weatherLocationGeneration;
    host.__weatherManualSelectionPending = generation;
    return refreshHeaderWeatherWidgetData(host, { coords, commitLocation: () => {
      host.dataset.weatherManualLocation = 'true';
      host.dataset.weatherLocation = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
      host.dataset.weatherGeoSource = 'manual';
      host.dataset.weatherGeoUpdatedAt = String(Date.now());
      host.dataset.weatherGeoResolved = 'true';
      host.dataset.weatherAreaState = coords.name ? 'resolved' : 'resolving';
      delete host.dataset.weatherGeoAccuracy;
      delete host.dataset.weatherGeoTargetMet;
      delete host.dataset.weatherFallbackLocation;
      delete host.dataset.weatherResolvedLocationLabel;
      delete host.dataset.weatherRegionLabel;
      host.__weatherManualLocationLabel = '';
      host.__weatherCurrentMeta = null;
      host.__weatherTimeZone = null;
      host.__weatherAstroSnapshot = null;
      host.__weatherSolarPresentation = null;
      resetHeaderWeatherReadingsState(host);
    } }).finally(() => {
      if (host.__weatherManualSelectionPending === generation) delete host.__weatherManualSelectionPending;
    });
  }

  async function restoreHeaderWeatherDeviceLocation(host) {
    if (!host?.isConnected || host.dataset.weatherMounted !== 'true') {
      return;
    }

    const widgetInstance = host.__weatherWidgetInstance;
    invalidateHeaderWeatherLocationRequest(host);
    const generation = host.__weatherLocationGeneration;
    const controller = new window.AbortController();
    host.__weatherGeoAbortController = controller;
    const coords = await resolveHeaderWeatherBrowserGeoCoords({
      force: true,
      retryDenied: true,
      signal: controller.signal,
      onStatus: status => {
        if (
          host.isConnected && host.__weatherGeoAbortController === controller &&
          host.__weatherWidgetInstance === widgetInstance && host.__weatherLocationGeneration === generation
        ) setHeaderWeatherGeoStatus(host, status);
      },
    }).catch(() => null);
    if (host.__weatherGeoAbortController === controller) host.__weatherGeoAbortController = null;
    if (
      !host.isConnected ||
      host.dataset.weatherMounted !== 'true' ||
      host.__weatherWidgetInstance !== widgetInstance ||
      host.__weatherLocationGeneration !== generation ||
      controller.signal.aborted
    ) {
      return;
    }

    if (!coords || coords.source === 'stale-cache') {
      host.dataset.weatherGeoCheckedAt = String(Date.now());
      if (!parseHeaderWeatherCoordinates(host.dataset.weatherLocation) && host.dataset.weatherManualLocation !== 'true') {
        host.dataset.weatherGeoSource = 'unavailable';
        host.dataset.weatherGeoResolved = 'unavailable';
        host.dataset.weatherAreaState = 'unavailable';
        delete host.dataset.weatherResolvedLocationLabel;
        delete host.dataset.weatherRegionLabel;
        syncHeaderWeatherPublicLocationLabel(host);
      }
      return;
    }

    const latitude = Number(coords.latitude.toFixed(6));
    const longitude = Number(coords.longitude.toFixed(6));
    const accuracy = getHeaderWeatherGeoAccuracy(coords.accuracy);
    return refreshHeaderWeatherWidgetData(host, {
      coords: { latitude, longitude, deviceSelection: true },
      commitLocation: () => {
        host.__weatherCurrentMeta = null;
        host.__weatherTimeZone = null;
        host.__weatherAstroSnapshot = null;
        host.__weatherSolarPresentation = null;
        host.__weatherManualLocationLabel = '';
        resetHeaderWeatherReadingsState(host);
        delete host.dataset.weatherManualLocation;
        delete host.dataset.weatherResolvedLocationLabel;
        delete host.dataset.weatherRegionLabel;
        host.dataset.weatherLocation = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
        host.dataset.weatherGeoSource = coords.source || 'gps';
        host.dataset.weatherGeoCheckedAt = String(Date.now());
        host.dataset.weatherGeoUpdatedAt = String(coords.updatedAt);
        host.dataset.weatherGeoResolved = 'true';
        host.dataset.weatherAreaState = 'resolving';
        if (accuracy !== null) {
          host.dataset.weatherGeoAccuracy = accuracy.toFixed(1);
          host.dataset.weatherGeoTargetMet = accuracy <= HEADER_WEATHER_GEO_TARGET_ACCURACY_METERS ? 'true' : 'false';
        } else {
          delete host.dataset.weatherGeoAccuracy;
          delete host.dataset.weatherGeoTargetMet;
        }
      },
    });
  }

  async function updateHeaderWeatherWidgetLocation(host) {
    if (!host?.isConnected || host.dataset.weatherMounted !== 'true') return false;
    const weatherLocation = String(host?.dataset?.weatherLocation || '').trim();
    if (!host || !parseHeaderWeatherCoordinates(weatherLocation)) {
      return;
    }

    resetHeaderWeatherReadingsState(host);
    host.__weatherCurrentMeta = null;
    host.__weatherTimeZone = null;
    host.__weatherAstroSnapshot = null;
    host.__weatherSolarPresentation = null;
    delete host.dataset.weatherResolvedLocationLabel;
    delete host.dataset.weatherRegionLabel;

    if (typeof host.__weatherWidgetInstance?.setLocation === 'function') {
      return refreshHeaderWeatherWidgetData(host, { coords: parseHeaderWeatherCoordinates(weatherLocation) });
    }

    const pageLang = normalizeLangCode(host.__weatherLocale || host.dataset.weatherLocale || 'en');
    const geoDataset = {
      weatherLocation,
      weatherGeoSource: host.dataset.weatherGeoSource || 'gps',
      weatherGeoAccuracy: host.dataset.weatherGeoAccuracy || '',
      weatherGeoTargetMet: host.dataset.weatherGeoTargetMet || '',
      weatherGeoCheckedAt: host.dataset.weatherGeoCheckedAt || String(Date.now()),
      weatherGeoUpdatedAt: host.dataset.weatherGeoUpdatedAt || String(Date.now()),
      weatherResolvedLocationLabel: host.dataset.weatherResolvedLocationLabel || '',
      weatherRegionLabel: host.dataset.weatherRegionLabel || '',
      weatherAreaState: host.dataset.weatherAreaState || 'resolving',
      weatherManualLocation: host.dataset.weatherManualLocation || '',
    };

    unmountHeaderWeatherWidget();
    resetHeaderWeatherReadingsState(host);
    Object.entries(geoDataset).forEach(([key, value]) => {
      if (value) {
        host.dataset[key] = value;
      }
    });
    host.dataset.weatherGeoResolved = 'true';
    await mountHeaderWeatherWidget(pageLang);
  }

  async function refreshHeaderWeatherGeoLocation(host) {
    if (
      !host ||
      host.dataset.weatherMounted !== 'true' ||
      host.dataset.weatherManualLocation === 'true' ||
      document.hidden
    ) {
      return;
    }

    const result = await applyHeaderWeatherAutoGeoLocation(host, { force: true }).catch(() => null);
    if (!result?.coords) {
      return;
    }

    if (result.changed) {
      headerWeatherCurrentCache.clear();
      host.__weatherCurrentMeta = null;
      await updateHeaderWeatherWidgetLocation(host);
      return;
    }

    await syncHeaderWeatherPreciseLocationMeta(host).catch(() => null);
  }

  async function refreshHeaderWeatherLifecycle(host, force) {
    if (!host) return false;
    const data = host.dataset;
    const lifecycle = host.__weatherLifecycleGeneration || 0;
    const generation = host.__weatherLocationGeneration || 0;
    const location = data.weatherLocation;
    const isCurrent = () => host.isConnected && data.weatherMounted === 'true' &&
      !document.hidden && navigator.onLine !== false &&
      (host.__weatherLifecycleGeneration || 0) === lifecycle &&
      (host.__weatherLocationGeneration || 0) === generation && data.weatherLocation === location;
    if (!isCurrent()) return false;
    // React finishes the initial request after mountWeatherWidget returns.
    // Adopt its successful timestamp only for this same coordinate selection.
    const state = host.__weatherWidgetInstance?.getState?.();
    const currentCoords = parseHeaderWeatherCoordinates(data.weatherLocation);
    const loadedCoords = typeof state?.location === 'string'
      ? parseHeaderWeatherCoordinates(state.location)
      : state?.location;
    const updatedAt = Number(state?.lastUpdatedAt);
    if (
      state?.weather && !state.weather.stale &&
      currentCoords && Number.isFinite(loadedCoords?.latitude) && Number.isFinite(loadedCoords?.longitude) &&
      Math.abs(currentCoords.latitude - loadedCoords.latitude) <= 0.000001 &&
      Math.abs(currentCoords.longitude - loadedCoords.longitude) <= 0.000001 &&
      (data.weatherManualLocation !== 'true' || data.weatherGeoSource === 'manual') &&
      updatedAt > Number(data.weatherDataUpdatedAt || 0) && updatedAt <= Date.now()
    ) {
      data.weatherDataUpdatedAt = String(updatedAt);
    }

    // iOS may deliver pageshow, visibilitychange and online together. The
    // weather deadline must not wait on a new GPS fix or reverse geocoding.
    const overdue = Date.now() - Number(data.weatherDataUpdatedAt || 0) >= HEADER_WEATHER_WIDGET_REFRESH_INTERVAL;
    const refresh = (force || overdue && !host.__weatherLifecyclePromise?.refresh) && refreshHeaderWeatherWidgetData(host);
    let operation = host.__weatherLifecyclePromise;
    if (operation) {
      if (refresh) operation.refresh = refresh;
      return refresh || operation;
    }
    operation = (async () => {
      if (Date.now() - Number(data.weatherGeoCheckedAt || 0) >= HEADER_WEATHER_GEO_REFRESH_INTERVAL) {
        await refreshHeaderWeatherGeoLocation(host);
      }
      if (!isCurrent()) return false;
      return operation?.refresh || refresh || false;
    })();
    operation.refresh = refresh;
    host.__weatherLifecyclePromise = operation;
    try {
      return await operation;
    } finally {
      if (host.__weatherLifecyclePromise === operation) host.__weatherLifecyclePromise = null;
    }
  }

  async function refreshHeaderWeatherWidgetData(host, { coords = null, commitLocation } = {}) {
    if (!host?.isConnected || host.dataset.weatherMounted !== 'true') return false;
    if (!coords && host.__weatherRefreshInFlight) return host.__weatherRefreshInFlight;
    const widgetApi = host.__weatherWidgetInstance;
    const method = coords ? widgetApi?.setLocation : widgetApi?.refresh;
    if (typeof method !== 'function') return false;
    const generation = host.__weatherLocationGeneration || 0;
    const lifecycle = host.__weatherLifecycleGeneration || 0;
    let location = host.dataset.weatherLocation;
    const isCurrent = () =>
      host.isConnected &&
      host.dataset.weatherMounted === 'true' &&
      host.__weatherWidgetInstance === widgetApi &&
      (host.__weatherLocationGeneration || 0) === generation &&
      (host.__weatherLifecycleGeneration || 0) === lifecycle &&
      host.dataset.weatherLocation === location;
    host.dataset.weatherRefreshing = 'true';
    const operation = (async () => {
      try {
        const result = await method.call(widgetApi, ...(coords ? [coords] : []));
        if (!result || !isCurrent()) return false;
        if (commitLocation) {
          commitLocation();
          location = host.dataset.weatherLocation;
        }
        // Only a successful full current + forecast request advances freshness.
        host.dataset.weatherDataUpdatedAt = String(Date.now());
        headerWeatherCurrentCache.clear();
        await syncHeaderWeatherOrbOverlay(host);
        if (!isCurrent()) return false;
        await syncHeaderWeatherPreciseLocationMeta(host);
        if (!isCurrent()) return false;
        syncHeaderWeatherUnifiedReadings(host);
        scheduleHeaderWeatherReadingsSync(host);
        syncHeaderWeatherAttribution(host);
        syncHeaderWeatherLiveClock(host);
        syncHeaderWeatherExpandedState(host);
        return true;
      } catch {
        return false;
      }
    })();
    host.__weatherRefreshInFlight = operation;
    try {
      return await operation;
    } finally {
      if (host.__weatherRefreshInFlight === operation) {
        host.__weatherRefreshInFlight = null;
        if (
          host.isConnected &&
          host.dataset.weatherMounted === 'true' &&
          host.__weatherWidgetInstance === widgetApi &&
          (host.__weatherLifecycleGeneration || 0) === lifecycle
        ) {
          host.dataset.weatherRefreshing = 'false';
          releaseHeaderWeatherSceneClip(host);
        }
      }
    }
  }

  function loadHeaderWeatherWidgetLoader(scriptSrc) {
    return Promise.all([loadHeaderWeatherWidgetScript(scriptSrc), loadHeaderWeatherPlacement()])
      .then(([widget]) => widget);
  }

  function loadHeaderWeatherWidgetScript(scriptSrc) {
    if (window.Weather3DWidget) {
      return Promise.resolve(window.Weather3DWidget);
    }

    if (headerWeatherLoaderPromise) {
      return headerWeatherLoaderPromise;
    }

    headerWeatherLoaderPromise = new Promise((resolve, reject) => {
      const existingScript = document.querySelector('script[data-weather-widget-loader="true"]');
      if (existingScript) {
        existingScript.addEventListener('load', () => resolve(window.Weather3DWidget), { once: true });
        existingScript.addEventListener('error', () => reject(new Error('Failed to load weather widget loader.')), {
          once: true,
        });
        return;
      }

      const script = document.createElement('script');
      script.src = scriptSrc;
      script.async = true;
      script.dataset.weatherWidgetLoader = 'true';
      script.onload = () => {
        if (window.Weather3DWidget) {
          resolve(window.Weather3DWidget);
        } else {
          reject(new Error('Weather widget loader is missing global API.'));
        }
      };
      script.onerror = () => reject(new Error('Failed to load weather widget loader.'));
      document.head.appendChild(script);
    }).catch(error => {
      headerWeatherLoaderPromise = null;
      if (!window.Weather3DWidget) document.querySelector('script[data-weather-widget-loader="true"]')?.remove();
      throw error;
    });

    return headerWeatherLoaderPromise;
  }

  let headerWeatherCriticalAssetsPromise = null;
  function prepareCriticalAssets() {
    const host = getHeaderWeatherHost();
    if (!host) return Promise.resolve();
    if (!headerWeatherCriticalAssetsPromise) {
      // Reuse the widget's own module loader. Importing the common scene prepares
      // its JS dependencies, but creates no Canvas, texture renderers or weather fetches.
      headerWeatherCriticalAssetsPromise = Promise.all([
        loadHeaderWeatherWidgetLoader(host.dataset.widgetSrc)
          .then(loader => loader.load())
          .then(module => module.preloadScene()),
        loadHeaderWeatherMeteorModules(),
      ])
        .catch(error => { headerWeatherCriticalAssetsPromise = null; throw error; });
    }
    return headerWeatherCriticalAssetsPromise;
  }

  function enhanceHeaderWeatherCloudRenderer(host) {
    const root = host?.shadowRoot;
    if (!root) {
      return;
    }

    const targetDpr = Math.min(window.devicePixelRatio || 1, 2);
    root.querySelectorAll('.weather-app--header canvas, .weather-header-dropdown__scene canvas').forEach(canvas => {
      const gl = canvas.__r3f?.root?.getState?.()?.gl;
      if (gl?.setPixelRatio && typeof gl.getPixelRatio === 'function') {
        const currentDpr = gl.getPixelRatio();
        if (currentDpr < targetDpr) {
          gl.setPixelRatio(targetDpr);
        }
      }
    });
  }

  function releaseHeaderWeatherSceneClip(host) {
    const root = host?.shadowRoot;
    if (!root) {
      return;
    }

    root
      .querySelectorAll(
        '.weather-app--header, .weather-app--header .weather-header-preview, .weather-app--header .weather-app__scene, .weather-app--header .weather-app__scene--header, .weather-app--header .weather-app__scene div, .weather-app--header .weather-app__scene--header div, .weather-header-dropdown__hero, .weather-header-dropdown__scene'
      )
      .forEach(node => {
        // The moving powder strip is twice as wide as its clipped snowfield.
        if (node.closest?.('.weather-scene-recovery, .weather-orb-overlay.is-moon, [data-weather-cloud-viewport], [data-weather-layer="snow-dunes"]')) return;
        node.style.setProperty('overflow', 'visible', 'important');
        node.style.setProperty('clip-path', 'none', 'important');
        node.style.setProperty('contain', 'none', 'important');
        node.style.setProperty('max-width', 'none', 'important');
      });

    root.querySelectorAll('.weather-app--header canvas, .weather-header-dropdown__scene canvas').forEach(canvas => {
      if (canvas.closest('.weather-orb-overlay.is-moon, [data-weather-cloud-viewport], [data-weather-layer="snow-dunes"]')) return;
      canvas.style.setProperty('clip-path', 'none', 'important');
      canvas.style.setProperty('max-width', 'none', 'important');
      canvas.style.setProperty('max-height', 'none', 'important');
      canvas.style.removeProperty('transform');
    });
  }

  function scheduleHeaderWeatherSceneClipRelease(host) {
    if (!host) {
      return;
    }

    [0, 100, 400, 1000, 2200].forEach(delay => {
      window.setTimeout(() => {
        if (host.isConnected && host.dataset.weatherMounted === 'true') {
          releaseHeaderWeatherSceneClip(host);
          syncHeaderWeatherCloudBandLayout(host);
          enhanceHeaderWeatherCloudRenderer(host);
        }
      }, delay);
    });
  }

  function applyHeaderWeatherTransparency(host) {
    if (!host?.shadowRoot) {
      return;
    }

    if (!document.getElementById('header-weather-sky-styles')) {
      const style = document.createElement('style');
      style.id = 'header-weather-sky-styles';
      style.textContent = HEADER_WEATHER_SKY_BACKDROP_STYLES;
      document.head.appendChild(style);
      // Observe static decoration once, well before it scrolls into view.
      // Never read layout from the weather animation frame.
      if (window.IntersectionObserver) {
        const observer = new IntersectionObserver(entries => {
          for (const { target, isIntersecting } of entries) {
            target.toggleAttribute('data-decoration-offscreen', !isIntersecting);
          }
        }, { rootMargin: '96px' });
        document.querySelectorAll('.price .currency-inline, .newsletter-form button, .footer-socials .social-link, .footer-socials .social-link i')
          .forEach(element => observer.observe(element));
      }
    }

    const existing = host.shadowRoot.querySelector('style[data-header-weather-transparent="true"]');
    if (existing) {
      if (existing.textContent !== HEADER_WEATHER_TRANSPARENT_STYLES) {
        existing.textContent = HEADER_WEATHER_TRANSPARENT_STYLES;
      }
    } else {
      const styleTag = document.createElement('style');
      styleTag.dataset.headerWeatherTransparent = 'true';
      styleTag.textContent = HEADER_WEATHER_TRANSPARENT_STYLES;
      host.shadowRoot.appendChild(styleTag);
    }

    releaseHeaderWeatherSceneClip(host);
    syncHeaderWeatherCloudBandLayout(host);
    enhanceHeaderWeatherCloudRenderer(host);
    scheduleHeaderWeatherSceneClipRelease(host);
  }

  function unmountHeaderWeatherWidget() {
    const host = getHeaderWeatherHost();
    if (!host) {
      return;
    }

    const header = host.closest?.('.header');
    if (host.__weatherCurtainFrame) window.cancelAnimationFrame(host.__weatherCurtainFrame);
    host.__weatherCurtainFrame = 0;
    host.removeAttribute('data-weather-curtain-open');
    host.removeAttribute('data-weather-curtain-armed');
    header?.removeAttribute('data-weather-curtain-open');
    delete host.__weatherCurrentBackdrop;
    delete host.__weatherReadingClock;
    host.__stopWeatherPerformance?.();
    host.__stopWeatherMeter?.();
    const mobileNav = document.getElementById?.('mobile-nav');
    for (const region of [header, mobileNav]) if (region) clearHeaderWeatherOrbResources(region);
    if (header) applyHeaderWeatherSkyBackdrop(header, null);
    if (mobileNav) applyHeaderWeatherSkyBackdrop(mobileNav, null);
    host.__weatherLifecycleGeneration = (host.__weatherLifecycleGeneration || 0) + 1;
    host.__weatherGeoPermissionCleanup?.();
    host.__weatherGeoPermissionCleanup = null;
    invalidateHeaderWeatherLocationRequest(host);
    delete host.__weatherManualSelectionPending;
    host.__weatherLifecyclePromise = null;
    host.__weatherRefreshInFlight = null;
    delete host.dataset.weatherRefreshing;
    host.__weatherShootingStars?.dispose();
    host.__weatherShootingStars = null;
    host.__weatherLoadingScenes?.dispose();
    host.__weatherLoadingScenes = null;
    host.__weatherMeteorModulesPending = null;
    host.__weatherMeteorModules = null;
    stopHeaderWeatherToggleArrowAnimation(host);
    const orbs = [...(host.shadowRoot?.querySelectorAll?.('.weather-orb-overlay') || [])];
    host.__weatherWidgetInstance?.unmount?.();
    if (host.shadowRoot) clearHeaderWeatherOrbResources(host.shadowRoot);
    for (const orb of orbs) clearHeaderWeatherOrbResources(orb);
    host.__weatherWidgetInstance = null;
    host.__weatherCurrentMeta = null;
    host.__weatherAstroSnapshot = null;
    host.__weatherStateObserver?.disconnect?.();
    host.__weatherStateObserver = null;
    if (host.__weatherAstroRefreshId) {
      window.clearInterval(host.__weatherAstroRefreshId);
      host.__weatherAstroRefreshId = null;
    }
    if (host.__weatherSolarPhaseRefreshId) {
      window.clearInterval(host.__weatherSolarPhaseRefreshId);
      host.__weatherSolarPhaseRefreshId = null;
    }
    if (host.__weatherTimeSyncId) {
      window.clearInterval(host.__weatherTimeSyncId);
      host.__weatherTimeSyncId = null;
    }
    if (host.__weatherGeoRefreshId) {
      window.clearInterval(host.__weatherGeoRefreshId);
      host.__weatherGeoRefreshId = null;
    }
    if (host.__weatherDataRefreshId) {
      window.clearInterval(host.__weatherDataRefreshId);
      host.__weatherDataRefreshId = null;
    }
    if (host.__weatherAstroVisibilityHandler) {
      document.removeEventListener('visibilitychange', host.__weatherAstroVisibilityHandler);
      window.removeEventListener('pageshow', host.__weatherAstroVisibilityHandler);
      window.removeEventListener('online', host.__weatherAstroVisibilityHandler);
      host.__weatherAstroVisibilityHandler = null;
    }
    if (host.__weatherViewportSyncHandler) {
      window.removeEventListener('resize', host.__weatherViewportSyncHandler);
      window.removeEventListener('orientationchange', host.__weatherViewportSyncHandler);
      host.__weatherViewportSyncHandler = null;
    }
    if (host.__weatherOutsideDismissHandler) {
      document.removeEventListener('pointerdown', host.__weatherOutsideDismissHandler, true);
      host.__weatherOutsideDismissHandler = null;
    }
    if (host.__weatherDropdownScrollHandler && host.shadowRoot) {
      host.shadowRoot.removeEventListener('scroll', host.__weatherDropdownScrollHandler, true);
      host.__weatherDropdownScrollHandler = null;
    }
    if (host.__weatherDropdownScrollTimer) {
      window.clearTimeout(host.__weatherDropdownScrollTimer);
      host.__weatherDropdownScrollTimer = null;
    }
    host.__weatherTimeZone = null;
    host.__weatherReadingsObserver?.disconnect?.();
    host.__weatherReadingsObserver = null;
    host.__weatherLayoutObserver?.disconnect?.();
    host.__weatherLayoutObserver = null;
    host.__weatherSizeObserver?.disconnect?.();
    host.__weatherSizeObserver = null;
    resetHeaderWeatherPreviewLayoutState(host);
    host.dataset.weatherMounted = 'false';
    host.dataset.weatherMountScheduled = 'false';
    host.dataset.weatherGeoResolved = 'false';
    delete host.dataset.weatherLocation;
    delete host.dataset.weatherGeoSource;
    delete host.dataset.weatherGeoAccuracy;
    delete host.dataset.weatherGeoTargetMet;
    delete host.dataset.weatherGeoCheckedAt;
    delete host.dataset.weatherGeoUpdatedAt;
    delete host.dataset.weatherDataUpdatedAt;
    delete host.dataset.weatherResolvedLocationLabel;
    delete host.dataset.weatherRegionLabel;
    delete host.dataset.weatherAreaState;
    delete host.dataset.weatherExpanded;
    delete host.dataset.weatherManualLocation;
    delete host.dataset.weatherFallbackLocation;
    host.classList.remove('is-mounted');
    document.body?.classList.remove('header-weather-expanded');
    emitHeaderWeatherEvent('site-shell:weather-ready', false);
    emitHeaderWeatherEvent('site-shell:weather-toggle', false);
  }

  function prepareHeaderWeatherLoadingState(host) {
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    host.dataset.weatherVariant = 'header';
    if (!root.querySelector('style[data-header-weather-transparent="true"]')) {
      const style = document.createElement('style');
      style.dataset.headerWeatherTransparent = 'true';
      style.textContent = HEADER_WEATHER_TRANSPARENT_STYLES;
      root.appendChild(style);
    }
    let container = root.querySelector('[data-weather-widget-root]');
    if (!container) {
      container = document.createElement('div');
      container.dataset.weatherWidgetRoot = 'true';
      container.style.width = '100%';
      container.style.height = '100%';
      root.appendChild(container);
    }
    if (!container.querySelector('.weather-header-preview')) {
      // React replaces this loading marker in the same mount container.
      container.innerHTML = '<div class="weather-header-preview" aria-busy="true"></div>';
    }
    startHeaderWeatherMeteorScenes(host);
  }

  async function mountHeaderWeatherWidget(pageLang) {
    const host = getHeaderWeatherHost();
    if (!host) {
      return;
    }

    if (host.dataset.weatherMounted === 'true' || host.dataset.weatherMounted === 'loading') {
      return;
    }

    host.dataset.weatherMounted = 'loading';
    const lifecycle = host.__weatherLifecycleGeneration || 0;
    const isCurrentMount = () =>
      host.isConnected &&
      host.dataset.weatherMounted === 'loading' &&
      (host.__weatherLifecycleGeneration || 0) === lifecycle;

    // On mobile: always start collapsed (ignore persisted expanded state)
    if (window.innerWidth <= 899) {
      delete host.dataset.weatherExpanded;
      document.body?.classList.remove('header-weather-expanded');
    }

    try {
      prepareHeaderWeatherLoadingState(host);
      const geoResolution = applyHeaderWeatherAutoGeoLocation(host).catch(() => null);
      const widgetResolution = loadHeaderWeatherWidgetLoader(host.dataset.widgetSrc);
      const geoPendingMarker = {};
      let geoWaitTimeoutId = 0;
      const [geoResult, weatherWidget] = await Promise.all([
        Promise.race([
          geoResolution,
          new Promise(resolve => {
            geoWaitTimeoutId = window.setTimeout(() => resolve(geoPendingMarker), HEADER_WEATHER_GEO_MOUNT_WAIT);
          }),
        ]),
        widgetResolution,
      ]).finally(() => window.clearTimeout(geoWaitTimeoutId));
      if (!isCurrentMount()) return;
      const geoPending = geoResult === geoPendingMarker;

      const requestedLocation = host.dataset.weatherLocation || '';

      const widgetApi = await weatherWidget.mountWeatherWidget(host, {
        variant: 'header',
        locale: host.dataset.weatherLocale || pageLang,
        initialLocation: requestedLocation,
        fallbackLocation: '',
        useGeolocation: false,
        managedRefresh: true,
        onLocationSelect: selection => selectHeaderWeatherManualLocation(host, selection),
        now: getHeaderWeatherNowMs,
        getSolarPhase: () => host.__weatherSolarPresentation,
        minHeight: host.dataset.weatherMinHeight || '100%',
      });
      if (!isCurrentMount()) {
        widgetApi?.unmount?.();
        return;
      }

      host.__weatherWidgetInstance = widgetApi;
      if (host.dataset.weatherGeoPending === 'true') setHeaderWeatherGeoStatus(host, 'pending');
      else if (host.dataset.weatherGeoError) setHeaderWeatherGeoStatus(host, host.dataset.weatherGeoError);
      const initialState = widgetApi?.getState?.();
      if (initialState?.weather && Number(initialState.lastUpdatedAt) > 0) {
        host.dataset.weatherDataUpdatedAt = String(initialState.lastUpdatedAt);
      }
      host.__weatherLocale = normalizeLangCode(host.dataset.weatherLocale || pageLang);
      host.dataset.weatherMounted = 'true';
      host.dataset.weatherMountScheduled = 'false';
      host.dataset.weatherRetryCount = '0';
      host.classList.add('is-mounted');
      host.closest('.header-weather-shell')?.classList.remove('weather-shell-error');
      host.closest('.header-weather-shell')?.classList.add('weather-shell-ready');
      applyHeaderWeatherTransparency(host);
      bindHeaderWeatherState(host);
      bindWeatherPerformance(host);
      bindWeatherFrameMeter(host);
      syncHeaderWeatherPublicLocationLabel(host);
      bindHeaderWeatherLayoutObserver(host);
      ensureHeaderWeatherMenuPlacementLock(host);
      scheduleHeaderBrandColumnAlign(host);
      syncHeaderWeatherOrbOverlay(host);
      void syncHeaderWeatherPreciseLocationMeta(host);
      window.setTimeout(() => {
        scheduleHeaderBrandColumnAlign(host);
        scheduleHeaderWeatherReadingsSync(host);
      }, 320);
      window.setTimeout(() => scheduleHeaderWeatherReadingsSync(host), 1200);

      // Verify that the widget actually rendered interactive content; if not, retry once.
      window.setTimeout(() => {
        if (!host.isConnected || host.dataset.weatherMounted !== 'true') {
          return;
        }

        const trigger = host.shadowRoot?.querySelector('.weather-header-trigger, .weather-header-card__toggle');
        const content = host.shadowRoot?.querySelector('.weather-header-card, .weather-header-preview');
        if (trigger || content) {
          return;
        }

        const retryCount = Number(host.dataset.weatherRetryCount || '0');
        if (retryCount >= 3) {
          return;
        }

        host.dataset.weatherRetryCount = String(retryCount + 1);
        host.dataset.weatherMounted = 'false';
        host.classList.remove('is-mounted');
        host.__weatherWidgetInstance?.unmount?.();
        host.__weatherWidgetInstance = null;
        mountHeaderWeatherWidget(pageLang);
      }, 900);

      // On mobile: collapse the widget (non-interactive decoration)
      if (window.innerWidth <= 899) {
        try {
          widgetApi?.collapse?.();
        } catch {}
        host.dataset.weatherExpanded = 'false';
        document.body?.classList.remove('header-weather-expanded');
      }

      // Mobile: expand widget content to full width
      if (window.innerWidth <= 899 && host.shadowRoot) {
        const expandStyle = document.createElement('style');
        expandStyle.id = 'weather-mobile-expand';
        expandStyle.textContent = `
          @media (width <= 899px) {
            .widget-container,
            .widget-body,
            [class*="container"],
            [class*="body"] {
              width: 100% !important;
              max-width: 100% !important;
            }
            .widget-content,
            [class*="content"] {
              width: 100% !important;
            }
          }
        `;
        host.shadowRoot.appendChild(expandStyle);
      }

      emitHeaderWeatherEvent('site-shell:weather-ready', host.dataset.weatherExpanded === 'true');

      if (geoPending) {
        void geoResolution
          .then(result => {
            if (
              !result?.coords ||
              !host.isConnected ||
              host.dataset.weatherMounted !== 'true' ||
              host.__weatherWidgetInstance !== widgetApi ||
              host.dataset.weatherManualLocation === 'true' ||
              !parseHeaderWeatherCoordinates(host.dataset.weatherLocation)
            ) {
              return null;
            }
            if (host.dataset.weatherLocation === requestedLocation) return null;
            headerWeatherCurrentCache.clear();
            host.__weatherCurrentMeta = null;
            delete host.dataset.weatherResolvedLocationLabel;
            delete host.dataset.weatherRegionLabel;
            host.dataset.weatherAreaState = 'resolving';
            return updateHeaderWeatherWidgetLocation(host);
          })
          .catch(() => null);
      }
    } catch {
      if (!isCurrentMount()) return;
      // console.error('Header weather widget failed to mount:', error);
      host.dataset.weatherMounted = 'false';
      host.dataset.weatherMountScheduled = 'false';
      host.closest('.header-weather-shell')?.classList.remove('weather-shell-ready');
      document.body?.classList.remove('header-weather-expanded');
      emitHeaderWeatherEvent('site-shell:weather-ready', false);

      const retryCount = Number(host.dataset.weatherRetryCount || '0');
      if (retryCount < 3) {
        host.dataset.weatherRetryCount = String(retryCount + 1);
        const retryDelayMs = 1200 * (retryCount + 1);
        window.setTimeout(() => {
          if (
            !host.isConnected ||
            host.dataset.weatherMounted === 'loading' ||
            host.dataset.weatherMounted === 'true'
          ) {
            return;
          }
          mountHeaderWeatherWidget(pageLang);
        }, retryDelayMs);
      } else {
        host.closest('.header-weather-shell')?.classList.add('weather-shell-error');
      }
    }
  }

  function syncHeaderWeatherWidget(pageLang) {
    const host = getHeaderWeatherHost();
    if (!host) {
      unmountHeaderWeatherWidget();
      return;
    }

    const targetLocale = normalizeLangCode(pageLang);
    host.dataset.weatherLocale = targetLocale;

    if (host.dataset.weatherMounted === 'true' && host.__weatherLocale !== targetLocale) {
      unmountHeaderWeatherWidget();
      host.dataset.weatherMounted = 'false';
    }

    if (host.dataset.weatherMountScheduled === 'true' || host.dataset.weatherMounted === 'true') {
      return;
    }

    host.dataset.weatherMountScheduled = 'true';

    // Start the native location request and module loading while the starfall is visible.
    void mountHeaderWeatherWidget(pageLang);

  }

  function resolveHeaderHomeBrandAnchor() {
    const homeIcon = document.querySelector('.social-home .home-icon-img');
    if (homeIcon instanceof HTMLElement) {
      const iconStyle = window.getComputedStyle(homeIcon);
      if (iconStyle.display !== 'none' && iconStyle.visibility !== 'hidden' && iconStyle.opacity !== '0') {
        return homeIcon;
      }
    }

    const homeLink = document.querySelector('.social-home a');
    if (homeLink instanceof HTMLElement) {
      return homeLink;
    }

    const homeSlot = document.querySelector('.social-home');
    return homeSlot instanceof HTMLElement ? homeSlot : null;
  }

  function syncHeaderBrandColumnAlign(hostOverride) {
    const header = document.querySelector('.header');
    const logoImage = document.querySelector('.header .logo-img');
    const weatherShell = document.querySelector('.header-weather-shell');
    const topRow = header?.querySelector('.top-row');
    if (!header || !logoImage) {
      return;
    }

    const homeAnchor = resolveHeaderHomeBrandAnchor();
    const homeLeft = homeAnchor ? homeAnchor.getBoundingClientRect().left : null;
    const logoLeft = logoImage.getBoundingClientRect().left;

    if (homeLeft !== null) {
      const logoOffset = Math.round(homeLeft - logoLeft);
      document.documentElement.style.setProperty('--header-logo-align-offset', `${logoOffset}px`);
    }

    const alignedLogoLeft = logoImage.getBoundingClientRect().left;
    const headerLeft = header.getBoundingClientRect().left;
    const brandInset = Math.max(0, Math.round(alignedLogoLeft - headerLeft));
    document.documentElement.style.setProperty('--header-brand-column-inset', `${brandInset}px`);

    let weatherInset = 0;
    if (weatherShell) {
      weatherInset = Math.max(0, Math.round(alignedLogoLeft - weatherShell.getBoundingClientRect().left));
    }

    const host = hostOverride || getHeaderWeatherHost();
    if (host) {
      const isHeaderWeatherHost =
        host?.dataset?.weatherVariant === 'header' || host?.getAttribute?.('data-weather-variant') === 'header';
      const eyebrow = host.shadowRoot?.querySelector('.weather-header-card__eyebrow');
      let resolvedInset = isHeaderWeatherHost ? 0 : weatherInset;

      if (!isHeaderWeatherHost && eyebrow instanceof HTMLElement) {
        const eyebrowLeft = eyebrow.getBoundingClientRect().left;
        const delta = Math.round(alignedLogoLeft - eyebrowLeft);
        const currentInset = Number.parseFloat(
          window.getComputedStyle(host).getPropertyValue('--header-weather-text-inset') || `${weatherInset}`
        );
        const baseInset = Number.isFinite(currentInset) ? currentInset : weatherInset;
        resolvedInset = Math.max(0, baseInset + delta);
      }

      const previousInset = host.__weatherTextInsetLocked;
      if (!Number.isFinite(previousInset) || Math.abs(resolvedInset - previousInset) >= 2) {
        host.__weatherTextInsetLocked = resolvedInset;
        host.style.setProperty('--header-weather-text-inset', `${resolvedInset}px`);
      }

      if (weatherShell instanceof HTMLElement && topRow instanceof HTMLElement) {
        weatherShell.__weatherVerticalShiftY = 0;
        topRow.__weatherExtraPaddingBottom = 0;
        weatherShell.style.removeProperty('transform');
        weatherShell.style.removeProperty('transform-origin');
        weatherShell.style.removeProperty('align-self');
        weatherShell.style.setProperty('overflow', 'visible', 'important');
        topRow.style.removeProperty('padding-bottom');
      }
    }
  }

  function fitHomeLabelToLogo() {
    const homeSlot = document.querySelector('.social-home');
    const homeLink = homeSlot?.querySelector('a');
    if (!homeSlot || !homeLink) {
      return;
    }

    homeLink.style.setProperty('--home-fit-scale', '1');

    window.requestAnimationFrame(() => {
      const logoImage = document.querySelector('.logo-img');
      const logoWidth = logoImage?.getBoundingClientRect().width || 0;
      if (logoWidth > 0) {
        const logoSlotWidth = `${Math.round(logoWidth)}px`;
        homeSlot.style.setProperty('--home-slot-width', logoSlotWidth);
      }

      scheduleHeaderBrandColumnAlign();

      const homeLabel = homeLink.querySelector('span');
      if (!homeLabel) {
        return;
      }

      const homeIcon = homeLink.querySelector('.home-icon-img');
      const iconVisible = homeIcon ? window.getComputedStyle(homeIcon).display !== 'none' : false;
      const iconWidth = iconVisible ? homeIcon.getBoundingClientRect().width || 22 : 0;
      const iconGap = iconVisible ? 5 : 0;
      const slotWidth = homeSlot.getBoundingClientRect().width;
      const availableWidth = Math.max(slotWidth - iconWidth - iconGap - 2, 0);
      const naturalWidth = homeLabel.getBoundingClientRect().width;
      if (!availableWidth || !naturalWidth) {
        return;
      }

      const fitScale = Math.max(0.38, Math.min(1.08, availableWidth / naturalWidth));
      homeLink.style.setProperty('--home-fit-scale', fitScale.toFixed(3));
    });
  }

  function initLanguageDropdown(context) {
    const langDropdown = document.querySelector('.header-controls .language-dropdown');
    const langBtn = document.querySelector('.header-controls .lang-dropdown-btn');

    if (!langDropdown || !langBtn || langDropdown.dataset.bound === 'true') {
      return;
    }

    langDropdown.dataset.bound = 'true';

    const closeLangDropdown = () => {
      langDropdown.classList.remove('open');
      langBtn.setAttribute('aria-expanded', 'false');
    };

    const openLangDropdown = () => {
      langDropdown.classList.add('open');
      langBtn.setAttribute('aria-expanded', 'true');
    };

    langBtn.setAttribute('aria-haspopup', 'menu');
    langBtn.setAttribute('aria-expanded', 'false');

    langBtn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      langDropdown.classList.contains('open') ? closeLangDropdown() : openLangDropdown();
    });

    langBtn.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        langDropdown.classList.contains('open') ? closeLangDropdown() : openLangDropdown();
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        openLangDropdown();
        langDropdown.querySelector('.lang-dropdown-menu li')?.focus();
      }
    });

    document.addEventListener('click', event => {
      if (!langDropdown.contains(event.target)) {
        closeLangDropdown();
      }
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        closeLangDropdown();
      }
    });

    const wait = ms => new Promise(resolve => window.setTimeout(resolve, ms));

    const playWeatherLocaleSwitchAnimation = async durationMs => {
      const host = getHeaderWeatherHost();
      if (!host) {
        await wait(durationMs);
        return;
      }

      if (typeof host.animate === 'function') {
        try {
          const animation = host.animate(
            [
              { opacity: 1, filter: 'blur(0px) saturate(1)', transform: 'translateY(0px)' },
              { opacity: 0.78, filter: 'blur(0.8px) saturate(0.96)', transform: 'translateY(0.5px)' },
              { opacity: 1, filter: 'blur(0px) saturate(1)', transform: 'translateY(0px)' },
            ],
            {
              duration: durationMs,
              easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
              fill: 'both',
            }
          );
          await animation.finished;
          return;
        } catch {
          /* Ignore animation API failures and continue with a timed fallback. */
        }
      }

      host.classList.add('is-locale-switching');
      await wait(durationMs);
      host.classList.remove('is-locale-switching');
    };

    const remountWeatherPreviewForLanguage = async targetLang => {
      const resolvedLang = normalizeLangCode(targetLang);
      document.documentElement.lang = resolvedLang;

      const host = getHeaderWeatherHost();
      if (!host) {
        return;
      }

      host.dataset.weatherLocale = resolvedLang;

      if (host.dataset.weatherMounted === 'true') {
        unmountHeaderWeatherWidget();
      }

      await mountHeaderWeatherWidget(resolvedLang);
    };

    langDropdown.querySelectorAll('.lang-dropdown-menu li').forEach(item => {
      item.setAttribute('tabindex', '0');
      item.setAttribute('role', 'menuitem');

      const navigateToLanguage = async () => {
        closeLangDropdown();
        const lang = item.getAttribute('data-lang');
        const nextUrl = lang ? buildLanguageUrl(context, lang) : null;
        if (!nextUrl) {
          return;
        }

        rememberPreferredLanguage(lang);

        const preNavigationAnimationMs = 260;

        try {
          await Promise.allSettled([
            playWeatherLocaleSwitchAnimation(preNavigationAnimationMs),
            Promise.race([remountWeatherPreviewForLanguage(lang), wait(320)]),
          ]);
        } catch {}

        window.location.href = nextUrl;
      };

      item.addEventListener('click', () => {
        navigateToLanguage();
      });
      item.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          navigateToLanguage();
        }
      });
    });
  }

  function getVisibleHeaderBottom() {
    const header = document.querySelector('header.header');
    if (!header) return 0;

    const headerStyle = window.getComputedStyle(header);
    const headerRect = header.getBoundingClientRect();
    const headerVisible =
      headerRect.height > 0 &&
      headerRect.bottom > 0 &&
      headerStyle.display !== 'none' &&
      headerStyle.visibility !== 'hidden' &&
      parseFloat(headerStyle.opacity || '1') > 0.02;

    if (!headerVisible) return 0;

    const topRow = header.querySelector('.top-row');
    let visibleBottom = Math.max(0, headerRect.top);

    if (topRow) {
      const topRowRect = topRow.getBoundingClientRect();
      const topRowStyle = window.getComputedStyle(topRow);
      const topRowVisible =
        topRowRect.height > 0 &&
        topRowRect.bottom > 0 &&
        topRowStyle.display !== 'none' &&
        topRowStyle.visibility !== 'hidden' &&
        parseFloat(topRowStyle.opacity || '1') > 0.02;

      if (topRowVisible) {
        visibleBottom = Math.max(visibleBottom, topRowRect.bottom);
      }
    }

    const socialVisible = header.querySelector('.social-bar.show-social');

    if (socialVisible) {
      const rect = socialVisible.getBoundingClientRect();
      const style = window.getComputedStyle(socialVisible);
      const isVisible =
        rect.height > 0 &&
        rect.bottom > 0 &&
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        parseFloat(style.opacity || '1') > 0.02;

      if (isVisible) {
        visibleBottom = Math.max(visibleBottom, rect.bottom);
      }
    }

    if (visibleBottom <= Math.max(0, headerRect.top)) {
      visibleBottom = Math.max(0, headerRect.bottom);
    }

    return Math.min(window.innerHeight, Math.round(visibleBottom));
  }

  const getHeaderLayoutMode = (viewportWidth, availableWidth, requiredWidth, centeredWeatherWidth, previousMode) => {
    if (viewportWidth <= 900) return 'mobile';
    const returnClearance = previousMode === 'inline' ? 0 : 8;
    if (availableWidth >= requiredWidth + returnClearance) return 'inline';
    return centeredWeatherWidth >= 280 ? 'stacked' : 'weather-row';
  };

  const getHeaderNavigationWidth = navigation => {
    // Hidden sections (including the shop) contribute neither width nor a gap.
    const widths = Array.from(navigation.children)
      .filter(item => item.matches('a, .dropdown, .filter-btn'))
      .map(item => item.getBoundingClientRect().width)
      .filter(width => width > 0);
    const gap = parseFloat(getComputedStyle(navigation).columnGap) || 0;
    return Math.ceil(widths.reduce((sum, width) => sum + width, 0) + Math.max(0, widths.length - 1) * gap);
  };

  function initHeaderAdaptiveLayout({ pageHeader, pageTopRow, pageWeatherShell, pageNavMain, pageHeaderControls, onLayout }) {
    const clearDesktopHeaderWeatherClearance = () => {
      [pageNavMain, pageHeaderControls].forEach(element => {
        element?.style.removeProperty('margin-inline-start');
      });

      pageHeader?.classList.remove('header--weather-crowded');
    };

    const getHeaderWeatherVisualRect = () => {
      if (!pageWeatherShell) {
        return null;
      }

      const shellRect = pageWeatherShell.getBoundingClientRect();
      let left = shellRect.left;
      let right = shellRect.right;
      let top = shellRect.top;
      let bottom = shellRect.bottom;

      const widgetHost = Array.from(pageWeatherShell.querySelectorAll('*')).find(element =>
        element.shadowRoot?.querySelector?.('.weather-header-preview')
      );
      const shadowRoot = widgetHost?.shadowRoot;
      const previewOverlay = shadowRoot?.querySelector('.weather-orb-overlay--preview');
      const previewOrbMedia = previewOverlay
        ? previewOverlay.querySelectorAll(
            '.weather-orb-overlay__canvas, .weather-orb-overlay__image, .weather-orb-overlay__video'
          )
        : [];

      const measuredNodes = [previewOverlay, ...previewOrbMedia].filter(Boolean);
      measuredNodes.forEach(node => {
        const rect = node.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) {
          return;
        }

        left = Math.min(left, rect.left);
        right = Math.max(right, rect.right);
        top = Math.min(top, rect.top);
        bottom = Math.max(bottom, rect.bottom);
      });

      return { left, right, top, bottom };
    };

    const syncDesktopHeaderWeatherClearance = () => {
      if (pageHeader?.dataset.headerLayout) {
        clearDesktopHeaderWeatherClearance();
        return;
      }
      if (window.innerWidth <= 899 || !pageHeader || !pageWeatherShell) {
        clearDesktopHeaderWeatherClearance();
        return;
      }

      const weatherRect = getHeaderWeatherVisualRect();
      if (!weatherRect) {
        clearDesktopHeaderWeatherClearance();
        return;
      }

      const minimumGap = 18;
      let largestInjectedGap = 0;

      [pageNavMain, pageHeaderControls].forEach(element => {
        if (!element) {
          return;
        }

        const rect = element.getBoundingClientRect();
        const overlapsWeatherBand = rect.bottom > weatherRect.top + 4 && rect.top < weatherRect.bottom - 4;
        if (!overlapsWeatherBand) {
          element.style.removeProperty('margin-inline-start');
          return;
        }

        const currentGap = rect.left - weatherRect.right;
        const injectedGap = Math.max(0, Math.ceil(minimumGap - currentGap));
        if (injectedGap > 0) {
          element.style.setProperty('margin-inline-start', `${injectedGap}px`);
          largestInjectedGap = Math.max(largestInjectedGap, injectedGap);
        } else {
          element.style.removeProperty('margin-inline-start');
        }
      });

      pageHeader.classList.toggle('header--weather-crowded', largestInjectedGap > 28);
    };

    const syncSocialShareAxis = () => {
      const strip = pageHeader?.querySelector('.social-bar-inner');
      const theme = pageHeaderControls?.querySelector('.theme-btn');
      if (!strip || !theme) return;
      const button = theme.getBoundingClientRect();
      const bounds = strip.getBoundingClientRect();
      if (!button.width || !bounds.width) return;
      const inset = (bounds.right - button.left - button.width / 2).toFixed(2) + 'px';
      if (strip.style.getPropertyValue('--social-theme-inset') !== inset) {
        strip.style.setProperty('--social-theme-inset', inset);
      }
    };

    const syncHomeButtonMaxWidth = () => {
      const headerRoot = document.querySelector('header.header');
      if (!headerRoot) {
        return;
      }

      const logoWrapper = headerRoot.querySelector('.logo-wrapper');
      const homeButton = headerRoot.querySelector('.social-home');
      if (!logoWrapper || !homeButton) {
        headerRoot.style.removeProperty('--home-max-width');
        return;
      }

      const logoRect = logoWrapper.getBoundingClientRect();
      if (logoRect.width < 1) {
        headerRoot.style.removeProperty('--home-max-width');
        return;
      }

      const maxWidth = Math.max(32, Math.round(logoRect.width));
      headerRoot.style.setProperty('--home-max-width', `${maxWidth}px`);

      homeButton.style.setProperty('width', `${maxWidth}px`);
      homeButton.style.setProperty('max-width', `${maxWidth}px`);
      homeButton.style.setProperty('min-width', '0px');

      const homeLink = homeButton.querySelector('a');
      if (homeLink instanceof HTMLElement) {
        homeLink.style.setProperty('width', '100%');
        homeLink.style.setProperty('max-width', '100%');
        homeLink.style.setProperty('min-width', '0px');
      }
    };

    const syncSocialDividerWithBurger = () => {
      const headerRoot = document.querySelector('header.header');
      if (!headerRoot || window.innerWidth <= 900) {
        headerRoot?.style.removeProperty('--social-divider-shift-x');
        headerRoot?.style.removeProperty('--social-player-offset');
        return;
      }

      const burger = headerRoot.querySelector('.premium-burger');
      const divider = headerRoot.querySelector('.social-player-divider');
      if (!burger || !divider) {
        headerRoot.style.removeProperty('--social-divider-shift-x');
        return;
      }

      const burgerRect = burger.getBoundingClientRect();
      const dividerRect = divider.getBoundingClientRect();
      if (burgerRect.width < 1 || dividerRect.width < 1) {
        headerRoot.style.removeProperty('--social-divider-shift-x');
        return;
      }

      const burgerCenterX = burgerRect.left + burgerRect.width / 2;
      const dividerCenterX = dividerRect.left + dividerRect.width / 2;
      const currentShift =
        Number.parseFloat(window.getComputedStyle(headerRoot).getPropertyValue('--social-divider-shift-x')) || 0;
      const baseDividerCenterX = dividerCenterX - currentShift;
      const shift = burgerCenterX - baseDividerCenterX;
      const clampedShift = Math.max(-220, Math.min(220, shift));
      headerRoot.style.setProperty('--social-divider-shift-x', `${clampedShift.toFixed(2)}px`);

      const label = headerRoot.querySelector('.social-home a > span');
      const player = headerRoot.querySelector('.social-player-wrap');
      const icon = player?.querySelector('.social-player-icon');
      if (!label || !player || !icon) return;
      const text = label.getBoundingClientRect();
      const box = player.getBoundingClientRect();
      if (!text.width || !box.width) return;
      // The visible artwork in multimedia.png occupies 196 of 276 units
      // when contained in a square. Mirror the text edge about the divider.
      const current = parseFloat(headerRoot.style.getPropertyValue('--social-player-offset')) || 0;
      const middle = box.left + box.width / 2 - current;
      const offset = 2 * (baseDividerCenterX + clampedShift) - text.right + icon.clientWidth * 98 / 276 - middle;
      const value = offset.toFixed(2) + 'px';
      if (headerRoot.style.getPropertyValue('--social-player-offset') !== value) {
        headerRoot.style.setProperty('--social-player-offset', value);
      }
    };

    const syncHeaderGrid = () => {
      if (!pageHeader || !pageTopRow || !pageWeatherShell || !pageNavMain || !pageHeaderControls) return;
      clearDesktopHeaderWeatherClearance();
      if (window.innerWidth <= 900) {
        pageHeader.dataset.headerLayout = 'mobile';
        ['--header-row-height', '--header-nav-inset-left', '--header-nav-inset-right'].forEach(property => {
          pageHeader.style.removeProperty(property);
        });
        return;
      }
      const logo = pageTopRow.querySelector('.logo-wrapper');
      const burger = pageTopRow.querySelector('.premium-burger');
      if (!logo || !burger) return;
      const topStyle = getComputedStyle(pageTopRow);
      const gap = parseFloat(topStyle.columnGap) || 0;
      const weatherMargins = (parseFloat(topStyle.getPropertyValue('--weather-leading')) || 0)
        + (parseFloat(topStyle.getPropertyValue('--weather-trailing')) || 0);
      const availableWidth = pageTopRow.clientWidth - parseFloat(topStyle.paddingLeft) - parseFloat(topStyle.paddingRight);
      const navigationWidth = getHeaderNavigationWidth(pageNavMain);
      // Reserve at least the content width of a 320px phone for the readings and toggle.
      const minInlineWeatherWidth = 296;
      const requiredWidth = logo.offsetWidth + burger.offsetWidth + navigationWidth + pageHeaderControls.offsetWidth
        + 4 * gap + weatherMargins + minInlineWeatherWidth;
      const reserve = Math.ceil(Math.max(logo.offsetWidth + burger.offsetWidth + 2 * gap, pageHeaderControls.offsetWidth + gap));
      const mode = getHeaderLayoutMode(window.innerWidth, availableWidth, requiredWidth, availableWidth - 2 * reserve, pageHeader.dataset.headerLayout);
      // Measure the controls in the new grid, including the first frame after zooming.
      if (pageHeader.dataset.headerLayout !== mode) pageHeader.dataset.headerLayout = mode;
      const rowBox = pageTopRow.getBoundingClientRect();
      const language = pageHeaderControls.querySelector('.lang-dropdown-btn');
      const openingLeft = burger.getBoundingClientRect().right - rowBox.left;
      const openingRight = (language || pageHeaderControls).getBoundingClientRect().left - rowBox.left;
      const openingCenter = mode === 'stacked' ? (openingLeft + openingRight) / 2 : availableWidth / 2;
      // Keep every navigation label visible when a narrow desktop cannot fit the exact center.
      const halfNavigation = Math.min(navigationWidth, availableWidth) / 2;
      const navigationCenter = Math.max(halfNavigation, Math.min(availableWidth - halfNavigation, openingCenter));
      const controlsMargin = parseFloat(getComputedStyle(pageHeaderControls).marginTop) || 0;
      const rowHeight = Math.ceil(Math.max(78, pageHeaderControls.offsetHeight + controlsMargin));
      const setSize = (property, value) => {
        if (pageHeader.style.getPropertyValue(property) !== value) pageHeader.style.setProperty(property, value);
      };
      setSize('--header-nav-inset-left', `${Math.max(0, 2 * navigationCenter - availableWidth).toFixed(2)}px`);
      setSize('--header-nav-inset-right', `${Math.max(0, availableWidth - 2 * navigationCenter).toFixed(2)}px`);
      setSize('--header-row-height', `${rowHeight}px`);
    };

    const applyHeaderAdaptiveLayout = () => {
      syncHeaderGrid();
      syncDesktopHeaderWeatherClearance();
      if (window.innerWidth > 900) syncSocialShareAxis();
      syncHomeButtonMaxWidth();
      syncSocialDividerWithBurger();
      syncHeaderWeatherDropdownPlacement(getHeaderWeatherHost());
      onLayout();
    };

    let headerLayoutFrame = 0;
    const syncHeaderAdaptiveLayout = () => {
      if (headerLayoutFrame) return;
      headerLayoutFrame = requestAnimationFrame(() => {
        headerLayoutFrame = 0;
        applyHeaderAdaptiveLayout();
      });
    };

    window.addEventListener('site-shell:weather-ready', syncHeaderAdaptiveLayout);
    window.addEventListener('site-shell:weather-toggle', syncHeaderAdaptiveLayout);
    window.addEventListener('site-shell:social-ready', syncHeaderAdaptiveLayout);
    window.addEventListener('site-shell:header-controls-ready', syncHeaderAdaptiveLayout);
    window.addEventListener('load', syncHeaderAdaptiveLayout);
    window.addEventListener('resize', syncHeaderAdaptiveLayout, { passive: true });
    window.visualViewport?.addEventListener('resize', syncHeaderAdaptiveLayout, { passive: true });
    window.visualViewport?.addEventListener('scroll', syncHeaderAdaptiveLayout, { passive: true });
    document.fonts?.ready?.then(syncHeaderAdaptiveLayout);
    document.fonts?.addEventListener?.('loadingdone', syncHeaderAdaptiveLayout);
    syncHeaderAdaptiveLayout();

    if (window.ResizeObserver && pageHeader) {
      const adaptiveHeaderObserver = new ResizeObserver(() => {
        syncHeaderAdaptiveLayout();
      });

      adaptiveHeaderObserver.observe(pageHeader);
      if (pageTopRow) {
        adaptiveHeaderObserver.observe(pageTopRow);
      }
      if (pageWeatherShell) {
        adaptiveHeaderObserver.observe(pageWeatherShell);
      }
      if (pageNavMain) adaptiveHeaderObserver.observe(pageNavMain);
      if (pageHeaderControls) adaptiveHeaderObserver.observe(pageHeaderControls);
      pageNavMain?.querySelectorAll(':scope > a, :scope > .dropdown, :scope > .filter-btn').forEach(item => {
        adaptiveHeaderObserver.observe(item);
      });
      pageTopRow?.querySelectorAll(':scope > .logo-wrapper, :scope > .premium-burger').forEach(item => {
        adaptiveHeaderObserver.observe(item);
      });
    }
  }

  function init() {
    const context = resolvePageContext();

    const launchRedirectUrl = getLaunchLanguageRedirectUrl(context);
    if (launchRedirectUrl && launchRedirectUrl !== window.location.href) {
      window.location.replace(launchRedirectUrl);
      return {
        ...context,
        redirected: true,
      };
    }

    if (context.currentLang) {
      rememberPreferredLanguage(context.currentLang);
    }

    initIndependentEuroMotion();
    standardizePageHeader(context);
    hardenHeaderA11y();
    syncHeaderWeatherWidget(context.pageLang);
    fitHomeLabelToLogo();

    window.addEventListener('load', fitHomeLabelToLogo);
    window.addEventListener('resize', fitHomeLabelToLogo);
    document.fonts?.ready?.then(fitHomeLabelToLogo);

    return {
      ...context,
      getVisibleHeaderBottom,
      initHeaderAdaptiveLayout,
      getThemeToggleLabel: isLight => getThemeToggleLabel(context.pageLang, isLight),
      buildLanguageUrl: lang => buildLanguageUrl(context, lang),
      initLanguageDropdown: () => initLanguageDropdown(context),
    };
  }

  window.SiteShell = {
    init,
    prepareCriticalAssets,
  };
})();

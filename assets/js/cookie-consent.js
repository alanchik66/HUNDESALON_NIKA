(function () {
  const CONSENT_KEY = 'hundesalon_cookie_consent';
  const VERSION = 2;
  // Site preference for both choices. Revisiting a page never extends the period.
  const LIFETIME = 180 * 24 * 60 * 60 * 1000;
  const COPY = {
    de: {
      title: 'Privatsphäre & Cookies',
      text: 'Notwendige Cookies ermöglichen den Betrieb der Website. Mit Ihrer Zustimmung dürfen wir Google Analytics, Microsoft Clarity und die Erfolgsmessung von Google Ads nutzen.',
      policy: 'Datenschutz',
      settings: 'Cookie-Einstellungen',
      signal: 'Ihr Browser sendet ein Datenschutzsignal (GPC oder DNT). Analyse und Werbemessung bleiben ausgeschaltet, solange das Signal aktiv ist.',
      close: 'Schließen',
      duration: 'Ihre Wahl gilt 180 Tage. Sie können sie jederzeit unten auf der Seite ändern.',
      current: 'Aktuelle Auswahl',
      accept: 'Alle akzeptieren',
      decline: 'Nur notwendige',
    },
    ru: {
      title: 'Конфиденциальность и файлы cookie',
      text: 'Для работы сайта нужны обязательные файлы cookie. С вашего согласия мы сможем использовать Google Analytics, Microsoft Clarity и измерять эффективность рекламы в Google Ads.',
      policy: 'Конфиденциальность',
      settings: 'Настройки cookie',
      signal: 'Браузер передаёт сигнал конфиденциальности (GPC или DNT). Пока он активен, аналитика и измерение эффективности рекламы отключены.',
      close: 'Закрыть',
      duration: 'Ваш выбор действует 180 дней. Его можно изменить внизу страницы в любой момент.',
      current: 'Ваш выбор',
      accept: 'Принять все',
      decline: 'Только необходимые',
    },
    en: {
      title: 'Privacy & cookies',
      text: 'Essential cookies keep the site running. With your permission, we may use Google Analytics, Microsoft Clarity and Google Ads conversion measurement.',
      policy: 'Privacy policy',
      settings: 'Cookie settings',
      signal: 'Your browser is sending a privacy signal (GPC or DNT). Analytics and ad measurement stay off while this signal is active.',
      close: 'Close',
      duration: 'Your choice lasts 180 days. You can change it anytime at the bottom of the page.',
      current: 'Current choice',
      accept: 'Accept all',
      decline: 'Essential only',
    },
    uk: {
      title: 'Конфіденційність і файли cookie',
      text: 'Для роботи сайту потрібні обов’язкові файли cookie. За вашою згодою ми зможемо використовувати Google Analytics, Microsoft Clarity та вимірювати ефективність реклами в Google Ads.',
      policy: 'Конфіденційність',
      settings: 'Налаштування cookie',
      signal: 'Браузер надсилає сигнал конфіденційності (GPC або DNT). Поки він активний, аналітика й вимірювання ефективності реклами вимкнені.',
      close: 'Закрити',
      duration: 'Ваш вибір діє 180 днів. Його можна будь-коли змінити внизу сторінки.',
      current: 'Ваш вибір',
      accept: 'Прийняти всі',
      decline: 'Лише необхідні',
    },
  };
  const locale = (document.documentElement.lang || 'de').toLowerCase().slice(0, 2);
  const lang = Object.hasOwn(COPY, locale) ? locale : 'de';
  const copy = COPY[lang];
  let current;
  let pageOnly = false;
  let expiration;
  let settings;
  let dialog;
  let openedFromSettings = false;

  const valid = value => {
    if (value?.version !== VERSION || value.essential !== true ||
        typeof value.analytics !== 'boolean' || typeof value.decidedAt !== 'string') return false;
    const time = Date.parse(value.decidedAt);
    const age = Date.now() - time;
    return age >= 0 && age < LIFETIME && new Date(time).toISOString() === value.decidedAt;
  };

  const readConsent = () => {
    try {
      const value = JSON.parse(localStorage.getItem(CONSENT_KEY));
      return valid(value) ? value : null;
    } catch {
      return null;
    }
  };

  // Browser signals override a stored choice for this page without rewriting that choice.
  const signalRefusal = Object.freeze({ essential: true, analytics: false, source: 'privacy-signal' });
  const privacyRequested = () => window.navigator?.globalPrivacyControl === true ||
    [window.navigator?.doNotTrack, window.navigator?.msDoNotTrack, window.doNotTrack]
      .some(value => value === '1' || value === 1 || value === 'yes');
  window.__hundesalonCanMeasure = () => !privacyRequested() && valid(current) && current.analytics;
  const publish = value => {
    current = value && Object.freeze(value);
    window.__hundesalonCookieConsent = current;
    window.dispatchEvent(new CustomEvent('hundesalon:cookie-consent', { detail: current }));
  };

  const closeBanner = () => {
    if (!dialog) return;
    const restore = openedFromSettings && dialog.contains(document.activeElement);
    openedFromSettings = false;
    dialog.remove();
    dialog = null;
    settings?.setAttribute('aria-expanded', 'false');
    if (restore) settings?.focus({ preventScroll: true });
  };

  const saveConsent = analytics => {
    const value = { essential: true, analytics, decidedAt: new Date().toISOString(), version: VERSION };
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify(value));
      pageOnly = false;
    } catch {
      // A full store may still allow us to remove a previously granted choice.
      try { localStorage.removeItem(CONSENT_KEY); } catch { /* Storage is disabled. */ }
      pageOnly = true;
    }
    publish(value);
    closeBanner();
    scheduleCheck();
  };

  const openBanner = (manual = false) => {
    if (!dialog) {
      const restricted = current === signalRefusal;
      dialog = document.createElement('section');
      dialog.className = 'cookie-consent';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-label', copy.title);
      dialog.setAttribute('aria-describedby', 'cookie-description');
      dialog.innerHTML = `
        <div class="cookie-consent__body" id="cookie-description">
          <strong>${copy.title}</strong>
          <p>${restricted ? copy.signal : copy.text} <a href="/${lang}/datenschutz">${copy.policy}</a></p>
          ${restricted ? '' : `<p>${copy.duration}</p>`}
          ${current ? `<p>${copy.current} · ${current.analytics ? copy.accept : copy.decline}</p>` : ''}
        </div>
        <div class="cookie-consent__actions">
          ${restricted ? `<button type="button" class="cookie-consent__btn" data-cookie-choice="close">${copy.close}</button>` : `
            <button type="button" class="cookie-consent__btn" data-cookie-choice="necessary">${copy.decline}</button>
            <button type="button" class="cookie-consent__btn" data-cookie-choice="accept">${copy.accept}</button>
          `}
        </div>
      `;
      dialog.addEventListener('keydown', event => {
        if (event.key === 'Escape' && current) closeBanner();
      });
      dialog.addEventListener('click', event => {
        const choice = event.target.dataset?.cookieChoice;
        if (choice === 'close') return closeBanner();
        if (privacyRequested()) return synchronize();
        if (choice === 'necessary' || choice === 'accept') saveConsent(choice === 'accept');
      });
      document.body.appendChild(dialog);
      settings?.setAttribute('aria-expanded', 'true');
    }
    if (manual) {
      openedFromSettings = true;
      dialog.querySelector('button').focus({ preventScroll: true });
    }
  };

  const attachSettings = () => {
    if (settings?.isConnected) return;
    const legal = document.querySelector('.footer-legal');
    const shop = document.querySelector('.shop-footer');
    if (!legal && !shop) return;
    settings = document.createElement('button');
    settings.type = 'button';
    settings.className = 'cookie-consent-settings';
    settings.textContent = copy.settings;
    settings.setAttribute('aria-haspopup', 'dialog');
    settings.setAttribute('aria-expanded', String(Boolean(dialog)));
    settings.addEventListener('click', () => {
      synchronize();
      openBanner(true);
    });
    if (legal) legal.after(settings);
    else shop.appendChild(settings);
  };

  function synchronize() {
    const next = privacyRequested() ? signalRefusal : pageOnly ? (valid(current) ? current : null) : readConsent();
    if (current === undefined || next?.decidedAt !== current?.decidedAt || next?.analytics !== current?.analytics) {
      closeBanner();
      publish(next);
      if (!current) openBanner();
    }
    scheduleCheck();
  }

  function scheduleCheck() {
    window.clearTimeout(expiration);
    if (!current || current === signalRefusal) return;
    // Timers are limited to signed 32-bit delays, even on a long-lived tab.
    const remaining = Date.parse(current.decidedAt) + LIFETIME - Date.now();
    expiration = window.setTimeout(synchronize, Math.min(remaining, 2147483647));
  }

  const init = () => {
    attachSettings();
    // The shared footer may arrive after DOMContentLoaded or be replaced later.
    new MutationObserver(attachSettings).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('storage', event => {
      if (event.key !== null && event.key !== CONSENT_KEY) return;
      pageOnly = false;
      synchronize();
    });
    window.addEventListener('pageshow', synchronize);
    window.addEventListener('focus', synchronize);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) synchronize();
    });
    synchronize();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();

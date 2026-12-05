const messages = {
  ru: ['Салон готовится к открытию', 'Онлайн-запись пока закрыта. Вы можете посмотреть услуги и цены.', 'На главную'],
  uk: ['Салон готується до відкриття', 'Онлайн-запис поки закрито. Ви можете переглянути послуги та ціни.', 'На головну'],
  de: ['Der Salon bereitet die Eröffnung vor', 'Die Online-Buchung ist noch geschlossen. Sie können sich über Leistungen und Preise informieren.', 'Zur Startseite'],
  en: ['The salon is preparing to open', 'Online booking is currently closed. You can still browse services and prices.', 'Back to home'],
};

const publicOrigin = 'https://hundesalon-nika.com';
const bookingUrl = lang => publicOrigin + '/' + lang + '/onlayn-bronirovanie';
const assetVersionPattern = /^\d{8}-prod-(?:[a-f0-9]{7,40}-)?[a-f0-9]{8}$/;
const openingRim = radius => `<svg class="opening-rim" aria-hidden="true" focusable="false"><rect width="100%" height="100%" rx="${radius}" pathLength="100" fill="none" stroke-linecap="round" stroke-dasharray="29 21"/></svg>`;

export async function readOpeningAssetVersion(assets, url) {
  if (!assets?.fetch) return '';
  try {
    const response = await assets.fetch(new URL('/config/deploy-asset-version.txt', url));
    if (!response.ok) return '';
    const version = (await response.text()).trim();
    return assetVersionPattern.test(version) ? version : '';
  } catch {
    return '';
  }
}

export function openingNotice(locale, matte, method, url, assetVersion = '') {
  const lang = Object.hasOwn(messages, locale) ? locale : 'de';
  const [title, description, home] = messages[lang];
  const assetQuery = assetVersionPattern.test(assetVersion) ? `?v=${assetVersion}` : '';
  const alternateLinks = ['de', 'en', 'ru', 'uk', 'x-default'].map(language =>
    `<link rel="alternate" hreflang="${language}" href="${bookingUrl(language === 'x-default' ? 'de' : language)}">`
  ).join('\n');
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel="canonical" href="${bookingUrl(lang)}">
${alternateLinks}
<title>${title} · HUNDESALON NIKA</title><link rel="stylesheet" href="/assets/css/style.css${assetQuery}"><link rel="stylesheet" href="/assets/css/opening-material.css${assetQuery}">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;500;600&amp;display=swap">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500&amp;display=swap">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Forum&amp;display=swap">
<link rel="modulepreload" href="/assets/js/nav-plasma.js${assetQuery}">
<script type="module" src="/assets/js/opening-notice.js${assetQuery}"></script></head>
<body class="opening-page"><main><dialog open style="--opening-matte:${matte}" aria-labelledby="opening-title" aria-describedby="opening-description">
<div class="opening-photo-frame"><img class="opening-photo" src="/assets/images/brand/hero-dog.webp" width="960" height="640" alt=""></div>
<section class="opening-card" data-opening-contour data-opening-material>${openingRim(20)}<div class="opening-content"><h1 id="opening-title">${title}</h1><p id="opening-description">${description}</p>
<div class="opening-button-contour" data-opening-contour>${openingRim(21)}<div class="nav-main"><a autofocus data-nav-pill href="/${lang}/">${home}</a></div></div></div></section></dialog></main></body></html>`;
  return new Response(method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      ...(url?.origin === publicOrigin && !url.search ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }),
    },
  });
}

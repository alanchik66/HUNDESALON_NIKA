import { preopeningCopy, preopeningTelegramCopy } from '../../assets/js/preopening-copy.js';

const pauseNote = {
  de: 'Sie können Ihre Auswahl prüfen. Es wird kein Termin reserviert und keine Zahlung ausgelöst.',
  en: 'You can review your selection. No appointment will be reserved and no payment will be taken.',
  ru: 'Можно проверить свой выбор. Время не бронируется, оплата не списывается.',
  uk: 'Ви можете перевірити свій вибір. Час не бронюється, оплата не списується.',
};

export function applyPreopeningCopy(rewriter, path, isTelegramMenu, stage = 'entry') {
  if (isTelegramMenu) {
    rewriter.on('html', { element: element => element.setAttribute('data-preopening', '') });
    for (const [key, text] of Object.entries(preopeningTelegramCopy('de'))) {
      rewriter.on(`[data-i18n="${key}"]`, { element: element => element.setInnerContent(text) });
    }
    return;
  }

  const segments = path.replace(/\.html\/?$/, '').split('/').filter(Boolean);
  if (segments.length > 2) return;
  const [locale, slug = 'index'] = segments;
  if (!Object.hasOwn(preopeningCopy, locale)) return;
  const copy = preopeningCopy[locale];
  const paused = stage !== 'entry' && stage !== 'hidden';
  const status = paused ? copy.booking : copy.status;
  if (paused && (slug === 'onlayn-bronirovanie' || slug === 'prays-list')) {
    const note = status + ' ' + pauseNote[locale];
    if (slug === 'onlayn-bronirovanie') {
      rewriter.on('.booking-lead', { element: element => element.setInnerContent(note) });
      // The first highlight promises a prompt appointment confirmation.
      let first = true;
      rewriter.on('.booking-highlights li', {
        element(element) {
          if (first) element.remove();
          first = false;
        },
      });
    }
    rewriter.on('#booking-form', {
      element(element) {
        element.setAttribute('data-disable-draft', 'true');
        if (stage === 'submit') element.prepend(`<p class="booking-payment-hint" data-booking-pause>${note}</p>`, { html: true });
      },
    });
    return;
  }
  const sections = { index: 'home', kontakty: 'contact', social: 'social' };
  if (!Object.hasOwn(sections, slug)) return;
  const page = sections[slug];

  const description = `HUNDESALON NIKA · Leipzig. ${status} ${copy[page]}`;
  rewriter.on('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]', {
    element: element => element.setAttribute('content', description),
  });

  if (page === 'home') {
    rewriter.on('[data-appointment-intro]', { element: element => element.setInnerContent(`${status} ${copy.home}`) });
    let json = '';
    rewriter.on('script[type="application/ld+json"]', {
      text(chunk) {
        json += chunk.text;
        if (!chunk.lastInTextNode) {
          chunk.remove();
          return;
        }
        let output = json;
        try {
          const data = JSON.parse(json);
          if (Array.isArray(data['@graph'])) {
            data['@graph'] = data['@graph'].filter(node => node?.['@type'] !== 'FAQPage');
            for (const node of data['@graph']) {
              if (node?.['@type'] === 'LocalBusiness') node.description = description;
            }
            output = JSON.stringify(data).replaceAll('<', '\\u003c');
          }
        } catch { /* Leave structured data that the site does not own intact. */ }
        chunk.replace(output, { html: true });
        json = '';
      },
    });
  } else if (page === 'contact') {
    rewriter.on('[data-visiting-hours]', { element: element => element.remove() });
    // The inserted message comes from the fixed, localised copy above.
    rewriter.on('.contacts-info h1', {
      element: element => element.after(`<p class="contacts-opening-note">${status} ${copy.contact}</p>`, { html: true }),
    });
  }
}

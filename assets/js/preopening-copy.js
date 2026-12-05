export const preopeningCopy = {
  de: {
    status: 'Wir bereiten die Eröffnung unseres Salons vor.',
    booking: 'Die Online-Buchung ist derzeit geschlossen.',
    home: 'Entdecken Sie unsere Pflegeangebote und Preise.',
    contact: 'Sie können uns über das Kontaktformular schreiben.',
    social: 'Hier finden Sie unsere offiziellen Social-Media-Profile.',
    write: 'Nachricht schreiben',
  },
  en: {
    status: 'We’re preparing to open our salon.',
    booking: 'Online booking is currently closed.',
    home: 'Explore our grooming services and prices.',
    contact: 'You can write to us using the contact form.',
    social: 'Find our official social media profiles here.',
    write: 'Write to us',
  },
  ru: {
    status: 'Салон готовится к открытию.',
    booking: 'Онлайн-запись пока закрыта.',
    home: 'Здесь можно посмотреть услуги груминга и цены.',
    contact: 'Вы можете написать нам через форму обратной связи.',
    social: 'Здесь собраны официальные страницы салона в соцсетях.',
    write: 'Написать',
  },
  uk: {
    status: 'Салон готується до відкриття.',
    booking: 'Онлайн-запис поки закрито.',
    home: 'Тут можна переглянути послуги грумінгу та ціни.',
    contact: 'Ви можете написати нам через контактну форму.',
    social: 'Тут зібрані офіційні сторінки салону в соцмережах.',
    write: 'Написати',
  },
};

export function preopeningTelegramCopy(locale) {
  const copy = Object.hasOwn(preopeningCopy, locale) ? preopeningCopy[locale] : preopeningCopy.de;
  return { bookingTitle: copy.status, bookingDescription: copy.booking,
    contactTitle: copy.write, contactDescription: copy.contact };
}

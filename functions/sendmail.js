/**
 * Cloudflare Pages Function: POST /sendmail
 * ==========================================
 * Обрабатывает контактные формы и заявки на бронирование.
 *
 * Настройка (один раз в Cloudflare Dashboard):
 *   1. Зарегистрируйтесь в SendPulse и подтвердите домен в разделе Senders.
 *   2. Создайте API key или Client credentials в SendPulse → API.
 *   3. В Cloudflare Pages → Settings → Environment variables добавьте
 *      SENDPULSE_API_KEY либо SENDPULSE_CLIENT_ID и SENDPULSE_CLIENT_SECRET.
 */

import {
  assertAllowedOrigin,
  enforceRateLimit,
  isRequestBodyTooLarge,
  jsonResponse,
  readFormDataBody,
  readJsonBody,
} from './_lib/http-security.js';
import { bookingClosedResponse } from './_lib/booking-status.js';
import { bookingOpenFor } from './_lib/site-settings.js';

/**
 * Structured logging for production functions.
 * Uses console.error for critical errors but with structured JSON format.
 */
function logStructured(level, event, data = {}) {
  const logEntry = JSON.stringify({
    level,
    timestamp: new Date().toISOString(),
    event,
    ...data,
  });
  if (level === 'error') {
    console.error(logEntry);
  } else {
    console.log(logEntry);
  }
}
import {
  appendGoogleSheetRow,
  getEnvList,
  getEnvValue,
  sendSendPulseAutomationEvent,
  sendSendPulseEmail,
  sendTelegramMessage,
  upsertSendPulseContact,
  siteNotificationsEnabled,
} from './_lib/platform-integrations.js';
import { buildBrandedEmail } from './_lib/email-template.js';
import { buildBookingConfirmationUrl } from './_lib/booking-confirmation.js';
import { verifyOneDriveFileReference } from './_lib/onedrive.js';
import { createDeliveryTracker, pruneDeliveryMetadata } from './_lib/delivery-tracking.js';
import { storeClientRegistration, syncClientRegistration } from './_lib/client-registrations.js';
import { paymentSiteOrigin } from './_lib/payment-config.js';
import { getPaymentOrder, listPaymentJobs } from './_lib/payment-orders.js';
import { runPaymentJob } from './_lib/payment-jobs.js';

const DEFAULT_RECIPIENT = 'info@hundesalon-nika.com';
const DEFAULT_BOOKING_RECIPIENT = 'info@hundesalon-nika.com';
const DEFAULT_SUPPORT = 'info@hundesalon-nika.com';
const MAX_REQUEST_BODY_BYTES = 64 * 1024;
const DEFAULT_FROM = 'HUNDESALON_NIKA <info@hundesalon-nika.com>';
const DEFAULT_CLIENT_FROM = 'HUNDESALON_NIKA <info@hundesalon-nika.com>';
const DEFAULT_ADMIN_EMAILS = [];
const CLIENT_REGISTRATION_FORM_TYPE = 'client_registration';
const CLIENT_REGISTRATION_SHEET = 'clients';
const REGISTRATION_PET_SPECIES = new Set(['dog', 'cat', 'small_animal', 'rabbit', 'guinea_pig', 'other']);
const BOOKING_CLIENT_TYPES = new Set(['new', 'returning']);
const BOOKING_COAT_CONDITIONS = new Set(['good', 'slight_mats', 'many_mats', 'severe_matting']);
const BOOKING_BEHAVIOURS = new Set(['calm', 'restless', 'very_restless', 'aggressive']);

const normalizeOneDriveFileUrl = value => {
  const raw = sanitizeLimit(value, 1000);
  if (!raw) return '';
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      !(
        host === '1drv.ms' ||
        host === 'onedrive.live.com' ||
        host.endsWith('.sharepoint.com') ||
        host === 'my.microsoftpersonalcontent.com' ||
        host.endsWith('.microsoftpersonalcontent.com')
      )
    ) {
      return '';
    }
    url.hash = '';
    return url.toString();
  } catch {
    return '';
  }
};
const BOOKING_SCHEDULE = Object.freeze({
  workdayStartMinutes: 9 * 60,
  workdayEndMinutes: 21 * 60,
  saturdayStartMinutes: 10 * 60,
  saturdayEndMinutes: 16 * 60,
  slotStepMinutes: 30,
  maxLookaheadDays: 90,
});

const BOOKING_COAT_EXTRA_MINUTES = Object.freeze({
  good: 0,
  slight_mats: 20,
  many_mats: 40,
  severe_matting: 60,
});

const BOOKING_BEHAVIOUR_EXTRA_MINUTES = Object.freeze({
  calm: 0,
  restless: 20,
  very_restless: 40,
  aggressive: 60,
});

const REVIEW_CHANNELS = new Set([
  'website',
  'google',
  'facebook',
  'instagram',
  'telegram',
  'whatsapp',
  'viber',
  'bing',
]);

const clampBookingMinutes = (value, fallback, min, max) => {
  const parsed = Number.parseInt(String(value || ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
};

const parseBookingDate = value => {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);

  if (
    !Number.isFinite(timestamp) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return timestamp;
};

// Keep this date-only policy in parity with the classic PriceBookingCatalog API.
export const getBookingWorkingHours = isoDate => {
  const timestamp = parseBookingDate(isoDate);
  if (timestamp === null) return null;
  const weekday = new Date(timestamp).getUTCDay();
  if (weekday === 0) return null;
  return weekday === 6
    ? { startMinutes: BOOKING_SCHEDULE.saturdayStartMinutes, endMinutes: BOOKING_SCHEDULE.saturdayEndMinutes }
    : { startMinutes: BOOKING_SCHEDULE.workdayStartMinutes, endMinutes: BOOKING_SCHEDULE.workdayEndMinutes };
};

const getBerlinDateKey = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = type => parts.find(part => part.type === type)?.value || '';
  return `${value('year')}-${value('month')}-${value('day')}`;
};

export const isValidBookingWindow = (date, time, safeBlockMinutes) => {
  const dateTimestamp = parseBookingDate(date);
  const workingHours = getBookingWorkingHours(date);
  const timeMatch = String(time || '').match(/^(\d{2}):(\d{2})$/);
  if (dateTimestamp === null || !workingHours || !timeMatch || !Number.isFinite(safeBlockMinutes) || safeBlockMinutes <= 0) return false;

  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const timeMinutes = hour * 60 + minute;
  if (
    hour > 23 ||
    minute > 59 ||
    timeMinutes < workingHours.startMinutes ||
    timeMinutes + safeBlockMinutes > workingHours.endMinutes ||
    timeMinutes % BOOKING_SCHEDULE.slotStepMinutes !== 0
  ) {
    return false;
  }

  const todayTimestamp = parseBookingDate(getBerlinDateKey());
  if (todayTimestamp === null) return false;

  const maxTimestamp = todayTimestamp + BOOKING_SCHEDULE.maxLookaheadDays * 24 * 60 * 60 * 1000;
  return dateTimestamp >= todayTimestamp && dateTimestamp <= maxTimestamp;
};

const addLocalMinutes = (date, time, minutes) => {
  const timeMatch = String(time || '').match(/^(\d{2}):(\d{2})$/);
  const dateTimestamp = parseBookingDate(date);
  if (dateTimestamp === null || !timeMatch) return '';

  const base = new Date(dateTimestamp);
  base.setUTCMinutes(Number(timeMatch[1]) * 60 + Number(timeMatch[2]) + minutes);
  return `${base.toISOString().slice(0, 10)}T${base.toISOString().slice(11, 16)}:00`;
};

const clampReviewRating = value => {
  const parsed = Number.parseInt(String(value || ''), 10);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(5, Math.max(1, parsed));
};

/** Строки для ответа на разных языках */
const COPY = {
  ru: {
    success: 'Сообщение отправлено! Мы свяжемся с вами в ближайшее время.',
    registrationSuccess: 'Данные сохранены в закрытом учёте салона. Теперь можно выбрать дату и время.',
    error: 'Ошибка при отправке. Пожалуйста, позвоните нам по телефону.',
  },
  uk: {
    success: "Повідомлення надіслано! Ми зв'яжемося з вами найближчим часом.",
    registrationSuccess: 'Дані збережено у закритому обліку салону. Тепер можна обрати дату й час.',
    error: 'Помилка надсилання. Будь ласка, зателефонуйте нам.',
  },
  en: {
    success: 'Message sent! We will get back to you soon.',
    registrationSuccess:
      'The details were saved in the salon’s protected register. You can now choose a date and time.',
    error: 'Failed to send. Please contact us by phone.',
  },
  de: {
    success: 'Ihre Nachricht wurde gesendet! Wir melden uns in Kürze.',
    registrationSuccess:
      'Die Daten wurden im geschützten Salonregister gespeichert. Jetzt können Sie Datum und Uhrzeit auswählen.',
    error: 'Senden fehlgeschlagen. Bitte kontaktieren Sie uns telefonisch.',
  },
};

const EMAIL_COPY = {
  de: {
    bookingSubject: 'Ihre Buchungsanfrage bei HUNDESALON_NIKA',
    bookingThanks: 'Vielen Dank für Ihre Buchungsanfrage.',
    bookingDepositReceived:
      'Anzahlung erhalten: {amount}. Ihre Buchungsanfrage wartet auf die Bestätigung durch den Salon.',
    field: {
      form: 'Formular',
      direction: 'Thema',
      language: 'Sprache',
      name: 'Name',
      email: 'E-Mail',
      replyInstruction: 'Für eine Antwort verwenden Sie bitte die Antwortfunktion dieser E-Mail.',
      phone: 'Telefon',
      service: 'Leistung',
      date: 'Datum',
      time: 'Uhrzeit',
      file: 'Datei',
      payment: 'Zahlung',
      message: 'Nachricht',
      promotion: 'Aktion',
      petName: 'Name des Tieres',
      petSpecies: 'Tierart',
      petBreed: 'Rasse',
      petAge: 'Alter/Geburtsdatum',
      petSex: 'Geschlecht',
      petTag: 'Marken-/Anhängernummer',
      reviewRating: 'Bewertung',
      reviewChannel: 'Bewertungskanal',
    },
  },
  en: {
    bookingSubject: 'Your booking request at HUNDESALON_NIKA',
    bookingThanks: 'Thank you for your booking request.',
    bookingDepositReceived: 'Deposit received: {amount}. Your booking is awaiting confirmation from the salon.',
    field: {
      form: 'Form',
      direction: 'Topic',
      language: 'Language',
      name: 'Name',
      email: 'Email',
      replyInstruction: 'To reply, please use the Reply function of this email.',
      phone: 'Phone',
      service: 'Service',
      date: 'Date',
      time: 'Time',
      file: 'File',
      payment: 'Payment',
      message: 'Message',
      promotion: 'Offer',
      petName: 'Pet name',
      petSpecies: 'Pet type',
      petBreed: 'Breed',
      petAge: 'Age/date of birth',
      petSex: 'Sex',
      petTag: 'Tag/token number',
      reviewRating: 'Review rating',
      reviewChannel: 'Review channel',
    },
  },
  ru: {
    bookingSubject: 'Ваша заявка на запись в HUNDESALON_NIKA',
    bookingThanks: 'Спасибо за вашу заявку на запись.',
    bookingDepositReceived: 'Предоплата получена: {amount}. Запись ожидает подтверждения салоном.',
    field: {
      form: 'Форма',
      direction: 'Тема',
      language: 'Язык',
      name: 'Имя',
      email: 'Электронная почта',
      replyInstruction: 'Для ответа клиенту используйте кнопку «Ответить» в этом письме.',
      phone: 'Телефон',
      service: 'Услуга',
      date: 'Дата',
      time: 'Время',
      file: 'Файл',
      payment: 'Оплата',
      message: 'Сообщение',
      promotion: 'Акция',
      petName: 'Имя питомца',
      petSpecies: 'Вид животного',
      petBreed: 'Порода',
      petAge: 'Возраст/дата рождения',
      petSex: 'Пол',
      petTag: 'Номер жетона/адресника',
      reviewRating: 'Оценка',
      reviewChannel: 'Канал отзыва',
    },
  },
  uk: {
    bookingSubject: 'Ваша заявка на запис у HUNDESALON_NIKA',
    bookingThanks: 'Дякуємо за вашу заявку на запис.',
    bookingDepositReceived: 'Передоплату отримано: {amount}. Запис очікує підтвердження салоном.',
    field: {
      form: 'Форма',
      direction: 'Тема',
      language: 'Мова',
      name: 'Ім’я',
      email: 'Електронна пошта',
      replyInstruction: 'Для відповіді клієнту використовуйте кнопку «Відповісти» в цьому листі.',
      phone: 'Телефон',
      service: 'Послуга',
      date: 'Дата',
      time: 'Час',
      file: 'Файл',
      payment: 'Оплата',
      message: 'Повідомлення',
      promotion: 'Акція',
      petName: 'Ім’я тварини',
      petSpecies: 'Вид тварини',
      petBreed: 'Порода',
      petAge: 'Вік/дата народження',
      petSex: 'Стать',
      petTag: 'Номер жетона/адресника',
      reviewRating: 'Оцінка',
      reviewChannel: 'Канал відгуку',
    },
  },
};

const ADMIN_EMAIL_COPY = {
  de: {
    intro: 'Admin-Kopie der Website-Anfrage.',
    reply: 'Antworten an Kunden bitte nur über den Support-Kanal.',
  },
  en: {
    intro: 'Admin copy of the website request.',
    reply: 'Please reply to clients only through the support channel.',
  },
  ru: {
    intro: 'Административная копия обращения с сайта.',
    reply: 'Отвечайте клиентам только через канал поддержки.',
  },
  uk: {
    intro: 'Адміністративна копія звернення із сайту.',
    reply: 'Відповідайте клієнтам лише через канал підтримки.',
  },
};

const BOOKING_META_COPY = {
  de: {
    clientType: 'Kundenstatus',
    coatCondition: 'Fellzustand',
    behaviour: 'Verhalten',
    estimatedDuration: 'Voraussichtliche Dauer',
    buffer: 'Interne Reserve',
    safeBlock: 'Sicher blockiert bis',
    confirmation: 'Bestätigungsmodus',
    requested: 'Anfrage zur Bestätigung',
    newClient: 'Erstbesuch / neuer Kunde',
    returningClient: 'Stammkunde',
  },
  en: {
    clientType: 'Client status',
    coatCondition: 'Coat condition',
    behaviour: 'Behaviour',
    estimatedDuration: 'Estimated duration',
    buffer: 'Internal reserve',
    safeBlock: 'Safely blocked until',
    confirmation: 'Confirmation mode',
    requested: 'Request for confirmation',
    newClient: 'First visit / new client',
    returningClient: 'Returning client',
  },
  ru: {
    clientType: 'Статус клиента',
    coatCondition: 'Состояние шерсти',
    behaviour: 'Поведение',
    estimatedDuration: 'Ориентировочная длительность',
    buffer: 'Внутренний резерв',
    safeBlock: 'Безопасно занято до',
    confirmation: 'Режим подтверждения',
    requested: 'Запрос на подтверждение',
    newClient: 'Первое посещение / новый клиент',
    returningClient: 'Постоянный клиент',
  },
  uk: {
    clientType: 'Статус клієнта',
    coatCondition: 'Стан шерсті',
    behaviour: 'Поведінка',
    estimatedDuration: 'Орієнтовна тривалість',
    buffer: 'Внутрішній резерв',
    safeBlock: 'Безпечно зайнято до',
    confirmation: 'Режим підтвердження',
    requested: 'Запит на підтвердження',
    newClient: 'Перший візит / новий клієнт',
    returningClient: 'Постійний клієнт',
  },
};

const BOOKING_VALUE_COPY = {
  de: {
    coat: {
      good: 'Guter Zustand',
      slight_mats: 'Einige kleine Verfilzungen',
      many_mats: 'Viele Verfilzungen',
      severe_matting: 'Stark verfilztes Fell',
    },
    behaviour: {
      calm: 'Ruhig',
      restless: 'Unruhig',
      very_restless: 'Sehr unruhig',
      aggressive: 'Kann aggressiv reagieren',
    },
  },
  en: {
    coat: {
      good: 'Good condition',
      slight_mats: 'A few small mats',
      many_mats: 'Many mats',
      severe_matting: 'Severe matting',
    },
    behaviour: {
      calm: 'Calm',
      restless: 'Restless',
      very_restless: 'Very restless',
      aggressive: 'May show aggression',
    },
  },
  ru: {
    coat: {
      good: 'Хорошее состояние',
      slight_mats: 'Есть небольшие колтуны',
      many_mats: 'Много колтунов',
      severe_matting: 'Сильное сваливание шерсти',
    },
    behaviour: {
      calm: 'Спокойный',
      restless: 'Беспокойный',
      very_restless: 'Очень беспокойный',
      aggressive: 'Может проявлять агрессию',
    },
  },
  uk: {
    coat: {
      good: 'Добрий стан',
      slight_mats: 'Є невеликі ковтуни',
      many_mats: 'Багато ковтунів',
      severe_matting: 'Сильне звалювання шерсті',
    },
    behaviour: {
      calm: 'Спокійний',
      restless: 'Неспокійний',
      very_restless: 'Дуже неспокійний',
      aggressive: 'Може проявляти агресію',
    },
  },
};

/**
 * Sanitizes a string: trims whitespace, strips HTML tags.
 * @param {string} val
 * @returns {string}
 */
function sanitize(val) {
  return String(val ?? '')
    .normalize('NFKC')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeLimit(val, maxLength) {
  return sanitize(val).slice(0, maxLength);
}

function hasExplicitConsent(value) {
  return ['1', 'true', 'on', 'yes'].includes(
    String(value ?? '')
      .trim()
      .toLowerCase()
  );
}

/**
 * Basic email format validation.
 * @param {string} email
 * @returns {boolean}
 */
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function isInboundMailbox(email) {
  return isValidEmail(email) && email.toLowerCase() !== 'info@hundesalon-nika.com';
}

function getSalonRecipient(env, formType) {
  const bookingRecipient = getEnvValue(env, 'BOOKING_RECIPIENT_EMAIL');
  const contactRecipient = getEnvValue(env, 'CONTACT_RECIPIENT_EMAIL');
  const fallbackRecipient = getEnvValue(env, 'SALON_EMAIL', DEFAULT_RECIPIENT);

  if (formType === 'booking') {
    if (isInboundMailbox(bookingRecipient)) return bookingRecipient;
    return DEFAULT_BOOKING_RECIPIENT;
  }
  if (isInboundMailbox(contactRecipient)) return contactRecipient;
  return isInboundMailbox(fallbackRecipient) ? fallbackRecipient : DEFAULT_RECIPIENT;
}

function uniqueEmailList(items) {
  const seen = new Set();
  return items
    .map(item => sanitize(item).toLowerCase())
    .filter(item => {
      if (!isValidEmail(item) || seen.has(item)) return false;
      seen.add(item);
      return true;
    });
}

function getAdminEmails(env) {
  return uniqueEmailList(getEnvList(env, 'ADMIN_NOTIFICATION_EMAILS', DEFAULT_ADMIN_EMAILS.join(',')));
}

function getSupportReplyTo(env, fallback = DEFAULT_SUPPORT) {
  const replyTo = getEnvValue(env, 'SUPPORT_REPLY_TO_EMAIL') || getEnvValue(env, 'SALON_EMAIL') || fallback;
  return isValidEmail(replyTo) ? replyTo : fallback;
}

function getClientEmailFrom(env, fallback = DEFAULT_CLIENT_FROM) {
  return getEnvValue(env, 'CLIENT_EMAIL_FROM') || fallback;
}

function buildTelegramNotification(data) {
  const lines = [
    data.level === 'error' ? '⚠️ Ошибка обработки заявки' : '🐕 Новая заявка с сайта HUNDESALON NIKA',
    `Форма: ${data.formType}`,
    `Язык: ${data.lang}`,
    `Имя: ${data.name}`,
    `E-mail: ${data.email}`,
    data.phone ? `Телефон: ${data.phone}` : null,
    data.service ? `Услуга: ${data.service}` : null,
    data.date ? `Дата: ${data.date}` : null,
    data.time ? `Время: ${data.time}` : null,
    data.paymentStatus ? `Оплата: ${data.paymentStatus}` : null,
    data.promotion ? `Акция: ${data.promotion}` : null,
    data.petName ? `Питомец: ${data.petName}` : null,
    data.petBreed ? `Порода: ${data.petBreed}` : null,
    data.petTagNumber ? `Номер жетона: ${data.petTagNumber}` : null,
    data.pagePath ? `Страница: ${data.pagePath}` : null,
    '',
    `Сообщение: ${data.message || '—'}`,
  ];
  return lines.filter(line => line !== null).join('\n');
}

async function sendTelegramEmailFailureAlert(env, { formType, requestId, status, lang }) {
  const copy = {
    de: 'SendPulse-E-Mailzustellung fehlgeschlagen',
    en: 'SendPulse email delivery failed',
    ru: 'Не удалось отправить письмо через SendPulse',
    uk: 'Не вдалося надіслати лист через SendPulse',
  };
  try {
    const result = await sendTelegramMessage(env, {
      text: `${copy[lang] || copy.de}\nForm: ${formType}\nRequest ID: ${requestId}\nHTTP status: ${Number(status || 0)}`,
      category: formType === 'booking' ? 'orders' : 'messages',
    });
    console.info(
      '[sendmail] Telegram email-failure alert',
      JSON.stringify({
        request_id: requestId,
        form_type: formType,
        ok: result?.ok === true,
        status: Number(result?.status || 0),
      })
    );
    return result;
  } catch {
    console.info(
      '[sendmail] Telegram email-failure alert',
      JSON.stringify({ request_id: requestId, form_type: formType, ok: false, status: 0 })
    );
    return { ok: false };
  }
}

/**
 * Main handler — called for every HTTP method.
 * @param {import('@cloudflare/workers-types').EventContext} ctx
 */
export async function onRequest(ctx) {
  return handleSubmission(ctx);
}

/** Internal-only validation entrypoint; no trusted state is accepted from HTTP headers. */
export async function preparePaymentBooking(ctx, { existingOrder = null } = {}) {
  return handleSubmission(ctx, { preparePayment: true, existingOrder });
}

/** A verified paid D1 order can be fulfilled even if the browser never returns. */
export async function fulfillPaidBookingOrder(ctx, candidate) {
  const order = await getPaymentOrder(ctx.env, candidate.id);
  if (!order || order.paymentStatus !== 'paid' || !order.sessionId) return { ok: false };
  const origin = paymentSiteOrigin(ctx.env);
  const request = new Request(origin + '/sendmail', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...order.booking,
      form_type: 'booking',
      payment_choice: 'online',
      stripe_session_id: order.sessionId,
    }),
  });
  const response = await handleSubmission(
    {
      request,
      env: ctx.env,
      ...(typeof ctx.waitUntil === 'function' ? { waitUntil: promise => ctx.waitUntil(promise) } : {}),
    },
    { trustedPaymentOrder: order }
  );
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success !== true) return { ok: false };
  const jobs = await listPaymentJobs(ctx.env, order.id);
  const required = ['booking_register', 'email_main', 'email_client'];
  if (!order.booking.client_registration_id) required.push('client_register');
  return { ok: required.every(kind => jobs.some(job => job.kind === kind && job.state === 'completed')) };
}

export async function handleSubmission(ctx, options = {}) {
  const { request, env } = ctx;
  const trustedPaymentOrder = options.trustedPaymentOrder;

  /* ── Allow only POST ──────────────────────────────────────── */
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { Allow: 'POST' },
    });
  }

  /* ── Origin check (CSRF mitigation) ──────────────────────── */
  const originCheck = assertAllowedOrigin(request);
  if (!originCheck.ok) {
    return jsonResponse({ success: false, message: 'Forbidden' }, 403);
  }
  const { origin } = originCheck;

  const rateLimited = trustedPaymentOrder
    ? null
    : await enforceRateLimit(request, {
        route: 'sendmail',
        limit: 12,
        windowSec: 60,
      });
  if (rateLimited) {
    return jsonResponse({ success: false, message: 'Too many requests. Please try again later.' }, 429, origin);
  }
  /* ── Parse form data ───────────────────────────────────────── */
  let fields;
  try {
    const ct = request.headers.get('Content-Type') ?? '';
    if (ct.includes('application/json')) {
      fields = await readJsonBody(request, MAX_REQUEST_BODY_BYTES);
    } else {
      const fd = await readFormDataBody(request, MAX_REQUEST_BODY_BYTES);
      fields = Object.fromEntries(fd.entries());
    }
  } catch (error) {
    if (isRequestBodyTooLarge(error)) {
      return jsonResponse({ success: false, message: 'Payload too large' }, 413, origin);
    }
    return jsonResponse({ success: false, message: 'Invalid request body' }, 400, origin);
  }
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
    return jsonResponse({ success: false, message: 'Invalid request body' }, 400, origin);
  }
  const requestedFormType = sanitizeLimit(fields.form_type, 40).toLowerCase();
  const formType = ['booking', 'contact', 'feedback', CLIENT_REGISTRATION_FORM_TYPE].includes(requestedFormType)
    ? requestedFormType
    : 'contact';
  if (
    !trustedPaymentOrder &&
    !options.preparePayment &&
    (formType === 'booking' || formType === CLIENT_REGISTRATION_FORM_TYPE) &&
    !(options.bookingOpen ?? (await bookingOpenFor(env)))
  ) {
    return bookingClosedResponse(origin);
  }

  /* ── Turnstile verification (bot protection) ───────────────── */
  const turnstileToken = fields['cf-turnstile-response'] || fields.turnstileToken;
  if (options.preparePayment && !options.existingOrder && getEnvValue(env, 'TURNSTILE_SECRET_KEY') && !turnstileToken) {
    return jsonResponse({ success: false, message: 'Verification is required. Please try again.' }, 400, origin);
  }
  if (turnstileToken && !trustedPaymentOrder && !options.existingOrder) {
    const turnstileSecret = getEnvValue(env, 'TURNSTILE_SECRET_KEY');
    if (turnstileSecret) {
      try {
        const verifyResponse = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: turnstileSecret,
            response: turnstileToken,
            remoteip: request.headers.get('CF-Connecting-IP'),
          }),
        });
        const verifyResult = await verifyResponse.json();
        if (!verifyResult.success) {
          logStructured('warn', 'turnstile_verification_failed', {
            error: verifyResult['error-codes'] || ['unknown'],
            formType: fields.form_type || 'unknown',
          });
          return jsonResponse({ success: false, message: 'Verification failed. Please try again.' }, 400, origin);
        }
      } catch (error) {
        logStructured('error', 'turnstile_verification_error', {
          error: error.message,
          formType: fields.form_type || 'unknown',
        });
        return jsonResponse(
          { success: false, message: 'Verification service unavailable. Please try again.' },
          503,
          origin
        );
      }
    }
  }

  /* ── Extract and sanitize fields ───────────────────────────── */
  const name = sanitizeLimit(fields.name, 160);
  const email = sanitizeLimit(fields.email, 254);
  const phone = sanitizeLimit(fields.phone, 80);
  const message = sanitizeLimit(fields.message, 2000);
  const requestedLang = sanitizeLimit(fields.lang, 2).toLowerCase();
  const lang = ['de', 'en', 'ru', 'uk'].includes(requestedLang) ? requestedLang : 'de';
  const service = sanitizeLimit(fields.service, 240);
  const servicePrice = sanitizeLimit(fields.service_price, 80);
  const serviceCategory = sanitizeLimit(fields.service_category, 180);
  const date = sanitizeLimit(fields.date, 32);
  const time = sanitizeLimit(fields.time, 16);
  const rawClientType = sanitizeLimit(fields.booking_client_type, 24).toLowerCase();
  const clientType = BOOKING_CLIENT_TYPES.has(rawClientType) ? rawClientType : 'new';
  const rawCoatCondition = sanitizeLimit(fields.coat_condition, 32).toLowerCase();
  const coatCondition = BOOKING_COAT_CONDITIONS.has(rawCoatCondition) ? rawCoatCondition : 'good';
  const rawBehaviour = sanitizeLimit(fields.behavior, 32).toLowerCase();
  const behaviour = BOOKING_BEHAVIOURS.has(rawBehaviour) ? rawBehaviour : 'calm';
  const estimatedDurationMinutes = clampBookingMinutes(fields.service_duration_minutes, 180, 15, 360);
  const bookingBufferMinutes = clampBookingMinutes(fields.booking_buffer_minutes, 30, 10, 90);
  const requestedSafeBlockMinutes = clampBookingMinutes(
    fields.booking_safe_block_minutes,
    estimatedDurationMinutes + bookingBufferMinutes,
    25,
    450
  );
  const minimumRiskDuration =
    (clientType === 'returning' ? 0 : 15) +
    (BOOKING_COAT_EXTRA_MINUTES[coatCondition] || 0) +
    (BOOKING_BEHAVIOUR_EXTRA_MINUTES[behaviour] || 0);
  const safeEstimatedDurationMinutes = Math.max(estimatedDurationMinutes, 15 + minimumRiskDuration);
  const safeBlockMinutes = Math.max(requestedSafeBlockMinutes, safeEstimatedDurationMinutes + bookingBufferMinutes);
  const rawUploadedFileUrl = sanitizeLimit(fields.uploaded_file_url || fields.file_url, 1000);
  const uploadedFileUrl = normalizeOneDriveFileUrl(rawUploadedFileUrl);
  const uploadedFileId = sanitizeLimit(fields.uploaded_file_id, 220);
  const uploadedFileProof = sanitizeLimit(fields.uploaded_file_proof, 128);
  const uploadSessionId = sanitizeLimit(fields.upload_session_id, 80);
  const fileReferenceValid = trustedPaymentOrder
    ? true
    : rawUploadedFileUrl
      ? await verifyOneDriveFileReference(
          env,
          { fileId: uploadedFileId, fileUrl: uploadedFileUrl, sessionId: uploadSessionId },
          uploadedFileProof
        )
      : !uploadedFileId && !uploadedFileProof;
  if (
    (rawUploadedFileUrl || uploadedFileId || uploadedFileProof) &&
    (!uploadedFileUrl || formType !== 'booking' || !fileReferenceValid)
  ) {
    return jsonResponse({ success: false, message: 'Invalid OneDrive file reference.' }, 400, origin);
  }
  const source = sanitizeLimit(fields.source || fields.page || request.headers.get('Referer') || 'website', 500);
  const rawInquiryType = sanitizeLimit(fields.inquiry_type, 40);
  const inquiryType = rawInquiryType === 'pflege' ? 'grooming' : rawInquiryType;
  const paymentChoice = sanitizeLimit(fields.payment_choice || fields.payment_method || '', 40);
  const stripeSessionId = sanitizeLimit(fields.stripe_session_id, 200);
  const promotionKey = '';
  const petName = sanitizeLimit(fields.pet_name, 120);
  const petSpecies = sanitizeLimit(fields.pet_species, 40).toLowerCase();
  const petBreed = sanitizeLimit(fields.pet_breed, 160);
  const petAge = sanitizeLimit(fields.pet_age, 80);
  const petSex = sanitizeLimit(fields.pet_sex, 40);
  const petTagNumber = sanitizeLimit(fields.pet_tag_number, 60);
  const reviewRating = clampReviewRating(fields.review_rating);
  const rawReviewChannel = sanitizeLimit(fields.review_channel, 40).toLowerCase();
  const reviewChannel = REVIEW_CHANNELS.has(rawReviewChannel) ? rawReviewChannel : '';
  const clientRegistrationId = sanitizeLimit(fields.client_registration_id, 120);
  const clientRecordRequired =
    formType === CLIENT_REGISTRATION_FORM_TYPE || (formType === 'booking' && !clientRegistrationId);
  const paymentNow =
    !options.preparePayment &&
    (sanitizeLimit(fields.payment_now || fields.pay_now, 10) === 'on' || paymentChoice === 'online');
  const privacyConsent = hasExplicitConsent(fields.privacy_consent);
  const agbConsent = hasExplicitConsent(fields.agb_consent);
  const canonicalService = service;

  const stripePaymentVerified = Boolean(trustedPaymentOrder);
  if (!options.preparePayment && !trustedPaymentOrder && (paymentNow || stripeSessionId)) {
    return jsonResponse(
      {
        success: false,
        message: 'Online bookings are completed by the signed payment confirmation. Please check your order status.',
      },
      400,
      origin
    );
  }

  const paymentStatus = paymentNow
    ? stripePaymentVerified
      ? `paid_online:${stripeSessionId}`
      : 'online_deposit_pending'
    : paymentChoice === 'salon_card'
      ? 'pay_at_salon_card'
      : paymentChoice === 'salon_cash'
        ? 'pay_at_salon_cash'
        : 'pay_at_salon';

  const copy = COPY[lang] ?? COPY.de;
  const emailCopy = EMAIL_COPY[lang] ?? EMAIL_COPY.de;
  const requestUrl = new URL(request.url);
  const recipient = getSalonRecipient(env, formType);
  const senderFrom = getEnvValue(env, 'SENDPULSE_FROM', DEFAULT_FROM);
  const supportReplyTo = getSupportReplyTo(env, recipient);
  const clientEmailFrom = getClientEmailFrom(env, senderFrom);
  const adminRecipients = getAdminEmails(env);

  /* ── Validate required fields ──────────────────────────────── */
  if (!name || !email) {
    return jsonResponse({ success: false, message: copy.error }, 400, origin);
  }
  if (!isValidEmail(email)) {
    return jsonResponse({ success: false, message: copy.error }, 400, origin);
  }

  if (formType === 'booking') {
    if (!service || !date || !time) {
      return jsonResponse({ success: false, message: copy.error }, 400, origin);
    }
    if (!trustedPaymentOrder && !isValidBookingWindow(date, time, safeBlockMinutes)) {
      return jsonResponse({ success: false, message: copy.error }, 400, origin);
    }
    if (!phone) {
      return jsonResponse({ success: false, message: copy.error }, 400, origin);
    }
    if (!petName || !petBreed || !REGISTRATION_PET_SPECIES.has(petSpecies)) {
      return jsonResponse({ success: false, message: copy.error }, 400, origin);
    }
    if (!privacyConsent) {
      return jsonResponse({ success: false, message: copy.error }, 400, origin);
    }
    if (!agbConsent) {
      return jsonResponse({ success: false, message: copy.error }, 400, origin);
    }
  } else if (formType === CLIENT_REGISTRATION_FORM_TYPE) {
    if (!canonicalService || !petName || !petBreed || !REGISTRATION_PET_SPECIES.has(petSpecies)) {
      return jsonResponse({ success: false, message: copy.error }, 400, origin);
    }
    if (!privacyConsent || !agbConsent) {
      return jsonResponse({ success: false, message: copy.error }, 400, origin);
    }
  } else if (!message) {
    return jsonResponse({ success: false, message: copy.error }, 400, origin);
  }

  if (options.preparePayment) {
    const localEnd = addLocalMinutes(date, time, safeBlockMinutes);
    const endMinutes = Number(localEnd.slice(11, 13)) * 60 + Number(localEnd.slice(14, 16));
    const workingHours = getBookingWorkingHours(date);
    if (!localEnd || localEnd.slice(0, 10) !== date || !workingHours || endMinutes > workingHours.endMinutes) {
      return jsonResponse(
        { success: false, message: 'The selected appointment does not fit the opening hours.' },
        400,
        origin
      );
    }
    if (formType !== 'booking') return jsonResponse({ success: false, message: 'Invalid booking' }, 400, origin);
    return {
      ok: true,
      booking: {
        form_type: 'booking',
        lang,
        name,
        email,
        phone,
        message,
        service,
        service_price: servicePrice,
        service_category: serviceCategory,
        date,
        time,
        booking_client_type: clientType,
        coat_condition: coatCondition,
        behavior: behaviour,
        service_duration_minutes: String(safeEstimatedDurationMinutes),
        booking_buffer_minutes: String(bookingBufferMinutes),
        booking_safe_block_minutes: String(safeBlockMinutes),
        client_registration_id: clientRegistrationId,
        pet_name: petName,
        pet_species: petSpecies,
        pet_breed: petBreed,
        pet_age: petAge,
        pet_sex: petSex,
        pet_tag_number: petTagNumber,
        privacy_consent: 'on',
        agb_consent: 'on',
        payment_choice: 'online',
        uploaded_file_url: uploadedFileUrl,
        uploaded_file_id: uploadedFileId,
        uploaded_file_proof: uploadedFileProof,
        upload_session_id: uploadSessionId,
        source,
      },
    };
  }

  const bookingMetaCopy = BOOKING_META_COPY[lang] || BOOKING_META_COPY.en;
  const bookingValueCopy = BOOKING_VALUE_COPY[lang] || BOOKING_VALUE_COPY.en;
  const bookingStatus = formType === 'booking' ? bookingMetaCopy.requested : '';
  const safeBlockEndDateTime = formType === 'booking' ? addLocalMinutes(date, time, safeBlockMinutes) : '';
  const clientTypeLabel = clientType === 'returning' ? bookingMetaCopy.returningClient : bookingMetaCopy.newClient;

  const registrationSummary =
    formType === CLIENT_REGISTRATION_FORM_TYPE
      ? [
          `Service: ${canonicalService}`,
          servicePrice ? `Estimated price: ${servicePrice}` : null,
          serviceCategory ? `Category: ${serviceCategory}` : null,
          `Pet name: ${petName}`,
          `Pet type: ${petSpecies}`,
          `Breed: ${petBreed}`,
          petAge ? `Age/date of birth: ${petAge}` : null,
          petSex ? `Sex: ${petSex}` : null,
          petTagNumber ? `Tag/token number: ${petTagNumber}` : 'Tag/token number: not provided',
          message ? `Additional notes: ${message}` : null,
        ]
          .filter(Boolean)
          .join('\n')
      : '';
  const reviewSummary =
    formType === 'feedback' && reviewRating
      ? [
          `${emailCopy.field.reviewRating}: ${reviewRating}/5`,
          reviewChannel ? `${emailCopy.field.reviewChannel}: ${reviewChannel}` : null,
          message ? `${emailCopy.field.message}: ${message}` : null,
        ]
          .filter(Boolean)
          .join('\n')
      : '';
  const resolvedMessage =
    registrationSummary ||
    reviewSummary ||
    message ||
    (formType === 'booking' ? `Booking request: ${service} on ${date} at ${time}` : '');
  const submittedAt = new Date().toISOString();
  const automationEventType =
    formType === 'booking' ? 'booking' : formType === CLIENT_REGISTRATION_FORM_TYPE ? 'client_registration' : 'contact';
  const automationEventData = {
    email,
    phone,
    name,
    language: lang,
    service_type: canonicalService,
    service_price: servicePrice,
    service_category: serviceCategory,
    promotion_key: promotionKey,
    promotion: '',
    lead_source: source,
    form_type: formType,
    inquiry_type: inquiryType,
    appointment_date: date,
    appointment_time: time,
    booking_status: bookingStatus,
    booking_client_type: formType === 'booking' ? clientType : '',
    coat_condition: formType === 'booking' ? coatCondition : '',
    behavior: formType === 'booking' ? behaviour : '',
    service_duration_minutes: formType === 'booking' ? String(safeEstimatedDurationMinutes) : '',
    booking_buffer_minutes: formType === 'booking' ? String(bookingBufferMinutes) : '',
    booking_safe_block_minutes: formType === 'booking' ? String(safeBlockMinutes) : '',
    payment_status: formType === 'booking' ? paymentStatus : '',
    client_registration_id: clientRegistrationId,
    privacy_consent: ['booking', CLIENT_REGISTRATION_FORM_TYPE].includes(formType) && privacyConsent ? 'yes' : '',
    agb_consent: ['booking', CLIENT_REGISTRATION_FORM_TYPE].includes(formType) && agbConsent ? 'yes' : '',
    file_url: uploadedFileUrl,
    pet_name: petName,
    pet_species: petSpecies,
    pet_breed: petBreed,
    pet_age: petAge,
    pet_sex: petSex,
    pet_tag_number: petTagNumber,
    review_rating: formType === 'feedback' ? String(reviewRating || '') : '',
    review_channel: formType === 'feedback' ? reviewChannel : '',
    review_comment: formType === 'feedback' ? message : '',
    message: resolvedMessage,
    source_url: source,
    page_path: requestUrl.pathname,
    site_origin: origin,
    submitted_at: submittedAt,
    request_id: trustedPaymentOrder?.id || crypto.randomUUID(),
  };
  const deliveryTrack = createDeliveryTracker(env, { requestId: automationEventData.request_id, formType });
  const track = trustedPaymentOrder
    ? (kind, operation) => runPaymentJob(env, trustedPaymentOrder.id, kind, () => deliveryTrack(kind, operation))
    : deliveryTrack;
  if (typeof ctx.waitUntil === 'function') ctx.waitUntil(pruneDeliveryMetadata(env));
  const bookingConfirmationMarkup =
    formType === 'booking'
      ? {
          inline_keyboard: [
            [
              {
                text: '✅ Подтвердить запись в Google Calendar',
                callback_data: `booking_confirm:${automationEventData.request_id}`,
              },
            ],
          ],
        }
      : null;
  const bookingConfirmationUrl =
    formType === 'booking' ? await buildBookingConfirmationUrl(env, origin, automationEventData.request_id) : '';

  if (resolvedMessage.length > 2000) {
    return jsonResponse({ success: false, message: copy.error }, 400, origin);
  }

  /* ── Build email ───────────────────────────────────────────── */
  const subjects = {
    de: {
      booking: 'Neue Buchungsanfrage — HUNDESALON_NIKA',
      client_registration: 'Neue Kunden- und Tierregistrierung — HUNDESALON_NIKA',
      feedback: 'Bewertung von der Website — HUNDESALON_NIKA',
      contact: 'Neue Kontaktanfrage — HUNDESALON_NIKA',
    },
    en: {
      booking: 'New booking request — HUNDESALON_NIKA',
      client_registration: 'New client and pet registration — HUNDESALON_NIKA',
      feedback: 'Website feedback — HUNDESALON_NIKA',
      contact: 'New contact request — HUNDESALON_NIKA',
    },
    ru: {
      booking: 'Новая заявка на запись — HUNDESALON_NIKA',
      client_registration: 'Новая регистрация клиента и питомца — HUNDESALON_NIKA',
      feedback: 'Отзыв с сайта — HUNDESALON_NIKA',
      contact: 'Новое обращение с сайта — HUNDESALON_NIKA',
    },
    uk: {
      booking: 'Нова заявка на запис — HUNDESALON_NIKA',
      client_registration: 'Нова реєстрація клієнта і тварини — HUNDESALON_NIKA',
      feedback: 'Відгук із сайту — HUNDESALON_NIKA',
      contact: 'Нове звернення із сайту — HUNDESALON_NIKA',
    },
  };
  const inquiryLabelsByLang = {
    de: {
      booking: 'Termin vereinbaren',
      grooming: 'Frage zur Fellpflege',
      feedback: 'Feedback',
      public_review: 'Öffentliche Bewertung',
      partnership: 'Partnerschaft',
      general: 'Allgemeine Frage',
    },
    en: {
      booking: 'Book an appointment',
      grooming: 'Grooming question',
      feedback: 'Feedback',
      public_review: 'Public review',
      partnership: 'Partnership',
      general: 'General question',
    },
    ru: {
      booking: 'Запись на услугу',
      grooming: 'Вопрос о груминге',
      feedback: 'Отзыв и обратная связь',
      public_review: 'Публичный отзыв',
      partnership: 'Партнёрство',
      general: 'Общий вопрос',
    },
    uk: {
      booking: 'Запис на послугу',
      grooming: 'Питання про грумінг',
      feedback: 'Відгук',
      public_review: 'Публічний відгук',
      partnership: 'Партнерство',
      general: 'Загальне питання',
    },
  };
  const inquiryLabel = inquiryLabelsByLang[lang]?.[inquiryType] || '';
  const subject = `${subjects[lang]?.[formType] ?? subjects.de[formType] ?? subjects.de.contact}${inquiryLabel ? ` — ${inquiryLabel}` : ''}`;

  const bodyLines = [
    `${emailCopy.field.form}: ${formType}`,
    inquiryLabel ? `${emailCopy.field.direction}: ${inquiryLabel}` : null,
    `${emailCopy.field.language}: ${lang}`,
    `${emailCopy.field.name}: ${name}`,
    emailCopy.field.replyInstruction,
    phone ? `${emailCopy.field.phone}: ${phone}` : null,
    canonicalService ? `${emailCopy.field.service}: ${canonicalService}` : null,
    date ? `${emailCopy.field.date}: ${date}` : null,
    time ? `${emailCopy.field.time}: ${time}` : null,
    formType === 'booking' ? `${bookingMetaCopy.clientType}: ${clientTypeLabel}` : null,
    formType === 'booking' ? `${bookingMetaCopy.coatCondition}: ${bookingValueCopy.coat[coatCondition]}` : null,
    formType === 'booking' ? `${bookingMetaCopy.behaviour}: ${bookingValueCopy.behaviour[behaviour]}` : null,
    formType === 'booking' ? `${bookingMetaCopy.estimatedDuration}: ${safeEstimatedDurationMinutes} min` : null,
    formType === 'booking' ? `${bookingMetaCopy.buffer}: ${bookingBufferMinutes} min` : null,
    formType === 'booking' ? `${bookingMetaCopy.safeBlock}: ${safeBlockEndDateTime}` : null,
    formType === 'booking' ? `${bookingMetaCopy.confirmation}: ${bookingStatus}` : null,
    formType === 'booking' ? `Request ID: ${automationEventData.request_id}` : null,
    formType === 'booking' && bookingConfirmationUrl
      ? `Подтвердить запись в Google Calendar: ${bookingConfirmationUrl}`
      : formType === 'booking'
        ? 'Подтверждение: нажмите кнопку в служебном Telegram-уведомлении.'
        : null,
    uploadedFileUrl ? `${emailCopy.field.file}: ${uploadedFileUrl}` : null,
    formType === 'booking' ? `${emailCopy.field.payment}: ${paymentStatus}` : null,
    petName ? `${emailCopy.field.petName}: ${petName}` : null,
    petSpecies ? `${emailCopy.field.petSpecies}: ${petSpecies}` : null,
    petBreed ? `${emailCopy.field.petBreed}: ${petBreed}` : null,
    petAge ? `${emailCopy.field.petAge}: ${petAge}` : null,
    petSex ? `${emailCopy.field.petSex}: ${petSex}` : null,
    petTagNumber ? `${emailCopy.field.petTag}: ${petTagNumber}` : null,
    '',
    `${emailCopy.field.message}:`,
    resolvedMessage,
  ].filter(l => l !== null);

  const textBody = bodyLines.join('\n');

  const persistBookingRequest = async () => {
    if (formType !== 'booking') return { ok: true, skipped: true };
    const startDateTime = `${date}T${time}:00`;
    const endDateTime = safeBlockEndDateTime;
    try {
      return await track('booking_register', () =>
        appendGoogleSheetRow(env, {
          spreadsheetId: getEnvValue(env, 'SHEET_ID'),
          sheetName: 'bookings',
          values: [
            new Date().toISOString(),
            lang,
            formType,
            name,
            email,
            phone,
            service,
            date,
            time,
            uploadedFileUrl,
            paymentStatus,
            resolvedMessage,
            clientRegistrationId,
            petName,
            petSpecies,
            petBreed,
            petAge,
            petSex,
            petTagNumber,
            servicePrice,
            serviceCategory,
            bookingStatus,
            clientType,
            coatCondition,
            behaviour,
            safeEstimatedDurationMinutes,
            bookingBufferMinutes,
            safeBlockMinutes,
            automationEventData.request_id,
            'pending',
            '',
            '',
            startDateTime,
            endDateTime,
          ],
        })
      );
    } catch (error) {
      logStructured('error', 'booking_sheet_write_failed', {
        error: error instanceof Error ? error.name : 'Error',
      });
      return { ok: false, error: 'booking sheet write failed' };
    }
  };

  const runBookingFollowups = async () => {
    if (formType !== 'booking') return [];
    const depositReceived = trustedPaymentOrder
      ? emailCopy.bookingDepositReceived.replace(
          '{amount}',
          new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
            trustedPaymentOrder.amount / 100
          ) +
            ' ' +
            trustedPaymentOrder.currency.toUpperCase()
        )
      : '';
    const bookingSummary = [
      `${emailCopy.field.name}: ${name}`,
      `${emailCopy.field.email}: ${email}`,
      phone ? `${emailCopy.field.phone}: ${phone}` : null,
      `${emailCopy.field.service}: ${service}`,
      `${emailCopy.field.date}: ${date}`,
      `${emailCopy.field.time}: ${time}`,
      `${bookingMetaCopy.clientType}: ${clientTypeLabel}`,
      `${bookingMetaCopy.coatCondition}: ${bookingValueCopy.coat[coatCondition]}`,
      `${bookingMetaCopy.behaviour}: ${bookingValueCopy.behaviour[behaviour]}`,
      `${bookingMetaCopy.estimatedDuration}: ${safeEstimatedDurationMinutes} min`,
      trustedPaymentOrder ? null : `${bookingMetaCopy.confirmation}: ${bookingStatus}`,
      depositReceived || `${emailCopy.field.payment}: ${paymentStatus}`,
      uploadedFileUrl ? `${emailCopy.field.file}: ${uploadedFileUrl}` : null,
      `${emailCopy.field.petName}: ${petName}`,
      `${emailCopy.field.petSpecies}: ${petSpecies}`,
      `${emailCopy.field.petBreed}: ${petBreed}`,
      petAge ? `${emailCopy.field.petAge}: ${petAge}` : null,
      petSex ? `${emailCopy.field.petSex}: ${petSex}` : null,
      petTagNumber ? `${emailCopy.field.petTag}: ${petTagNumber}` : null,
      '',
      `${emailCopy.field.message}:`,
      resolvedMessage,
    ]
      .filter(Boolean)
      .join('\n');
    const results = await Promise.allSettled([
      track('email_client', () =>
        sendSendPulseEmail(env, {
          to: email,
          subject: emailCopy.bookingSubject,
          text: `${emailCopy.bookingThanks}\n\n${bookingSummary}`,
          html: buildBrandedEmail({
            title: emailCopy.bookingSubject,
            bodyText: `${emailCopy.bookingThanks}\n\n${bookingSummary}`,
            lang,
          }),
          replyTo: supportReplyTo,
          from: clientEmailFrom,
        })
      ),
      track('contact_sync', () => upsertSendPulseContact(env, { email, name, phone, lang, service, source, formType })),
    ]);

    return results.map(result =>
      result.status === 'fulfilled' ? result.value : { ok: false, error: result.reason?.message || 'failed' }
    );
  };

  let registrationStoredInD1 = false;
  let registrationMirror = null;
  const runClientRegistrationIntegration = async () => {
    const shouldStoreClientRecord =
      formType === CLIENT_REGISTRATION_FORM_TYPE || (formType === 'booking' && !clientRegistrationId);
    if (!shouldStoreClientRecord) {
      return [];
    }

    try {
      const values = [
        submittedAt,
        automationEventData.request_id,
        lang,
        formType,
        canonicalService,
        servicePrice,
        serviceCategory,
        promotionKey,
        '',
        '',
        name,
        email,
        phone,
        petName,
        petSpecies,
        petBreed,
        petAge,
        petSex,
        petTagNumber,
        message,
        privacyConsent ? 'yes' : 'no',
        agbConsent ? 'yes' : 'no',
        source,
        origin,
        requestUrl.pathname,
      ];
      if (formType === CLIENT_REGISTRATION_FORM_TYPE) {
        const record = { requestId: automationEventData.request_id, values };
        const stored = await storeClientRegistration(env, record);
        if (stored.ok) {
          registrationStoredInD1 = true;
          registrationMirror = () => track('client_register', () => syncClientRegistration(env, record));
          return [stored];
        }
      }
      const result = await track('client_register', () =>
        appendGoogleSheetRow(env, {
          spreadsheetId: getEnvValue(env, 'SHEET_ID'),
          sheetName: CLIENT_REGISTRATION_SHEET,
          values,
        })
      );
      return [result];
    } catch (error) {
      logStructured('error', 'client_registration_sheet_write_failed', {
        error: error instanceof Error ? error.name : 'Error',
      });
      return [{ ok: false, error: 'client registration sheet write failed' }];
    }
  };

  const sendAdminNotification = async () => {
    if (!siteNotificationsEnabled(env)) {
      return { ok: false, skipped: true, reason: 'Site notifications are disabled.' };
    }
    if (adminRecipients.length === 0) {
      return { ok: false, skipped: true, reason: 'Admin notification recipients are not configured.' };
    }

    const adminCopy = ADMIN_EMAIL_COPY[lang] || ADMIN_EMAIL_COPY.de;
    const adminText = [adminCopy.intro, adminCopy.reply, '', textBody].join('\n');

    return sendSendPulseEmail(env, {
      to: adminRecipients,
      subject: `[Admin] ${subject}`,
      text: adminText,
      html: buildBrandedEmail({ title: subject, bodyText: adminText, lang }),
      replyTo: supportReplyTo,
      from: senderFrom,
    });
  };

  /* ── Send via SendPulse API ───────────────────────────────── */
  const hasSendPulseCredentials =
    Boolean(getEnvValue(env, 'SENDPULSE_API_KEY')) ||
    Boolean(getEnvValue(env, 'SENDPULSE_CLIENT_ID') && getEnvValue(env, 'SENDPULSE_CLIENT_SECRET'));
  const bookingPersistence = await persistBookingRequest();
  if (formType === 'booking' && bookingPersistence?.ok !== true) {
    logStructured('error', 'booking_not_stored_in_register');
    return jsonResponse({ success: false, message: copy.error }, 503, origin);
  }
  const registrationResults = await runClientRegistrationIntegration();
  const registrationDelivered = registrationResults.some(result => result?.ok === true);
  if (clientRecordRequired && !registrationDelivered) {
    logStructured('error', 'client_registration_not_stored_in_register');
    return jsonResponse({ success: false, message: copy.error }, 503, origin);
  }

  const deliverNotifications = async () => {
    if (registrationMirror) await registrationMirror();
    if (!hasSendPulseCredentials) {
      logStructured('warn', 'sendpulse_credentials_not_configured');
      await track('email_main', async () => ({ ok: false, skipped: true }));
      const telegramDelivered = await track('telegram', () =>
        sendTelegramMessage(env, {
          text: buildTelegramNotification({
            formType,
            lang,
            name,
            email,
            phone,
            service: canonicalService,
            date,
            time,
            paymentStatus,
            promotion: '',
            petName,
            petBreed,
            petTagNumber,
            message: resolvedMessage,
            pagePath: requestUrl.pathname,
          }),
          category: formType === 'booking' ? 'orders' : 'messages',
          replyMarkup: bookingConfirmationMarkup,
        })
      );
      const bookingResults = await runBookingFollowups();
      const integrationDelivered =
        registrationDelivered || formType === 'booking' || bookingResults.some(result => result?.ok === true);
      const requiredDeliveryCompleted = clientRecordRequired
        ? registrationDelivered
        : telegramDelivered.ok || integrationDelivered;
      if (requiredDeliveryCompleted) {
        console.warn('[sendmail] Delivered via fallback because SendPulse is not configured');
        return jsonResponse(
          {
            success: true,
            message: formType === CLIENT_REGISTRATION_FORM_TYPE ? copy.registrationSuccess : copy.success,
            ...(formType === CLIENT_REGISTRATION_FORM_TYPE ? { registration_id: automationEventData.request_id } : {}),
          },
          200,
          origin
        );
      }
      return jsonResponse({ success: false, message: copy.error }, 503, origin);
    }

    let sendPulseRes;
    try {
      sendPulseRes = await track('email_main', () =>
        sendSendPulseEmail(env, {
          from: senderFrom,
          to: recipient,
          replyTo: email,
          subject,
          text: textBody,
          html: buildBrandedEmail({ title: subject, bodyText: textBody, lang }),
        })
      );
    } catch (err) {
      logStructured('error', 'sendmail_network_error', {
        error: String(err?.name || 'Error').slice(0, 80),
      });
      await track('failure_alert', () =>
        sendTelegramEmailFailureAlert(env, {
          formType,
          requestId: automationEventData.request_id,
          status: 0,
          lang,
        })
      );
      return jsonResponse({ success: false, message: copy.error }, 502, origin);
    }

    if (sendPulseRes.ok) {
      const notificationResults = await Promise.allSettled([
        track('automation', () =>
          sendSendPulseAutomationEvent(env, {
            eventType: automationEventType,
            data: automationEventData,
          })
        ),
        track('telegram', () =>
          sendTelegramMessage(env, {
            text: buildTelegramNotification({
              formType,
              lang,
              name,
              email,
              phone,
              service: canonicalService,
              date,
              time,
              paymentStatus,
              promotion: '',
              petName,
              petBreed,
              petTagNumber,
              message: resolvedMessage,
              pagePath: requestUrl.pathname,
            }),
            category: formType === 'booking' ? 'orders' : 'messages',
            replyMarkup: bookingConfirmationMarkup,
          })
        ),
        runBookingFollowups(),
        track('email_admin', sendAdminNotification),
      ]);
      const telegramNotificationResult = notificationResults[1];
      const telegramNotification =
        telegramNotificationResult?.status === 'fulfilled' ? telegramNotificationResult.value : null;
      console.info(
        '[sendmail] Telegram notification delivery',
        JSON.stringify({
          request_id: automationEventData.request_id,
          form_type: formType,
          ok: telegramNotification?.ok === true,
          status: Number(telegramNotification?.status || 0),
        })
      );
      const adminNotificationResult = notificationResults[3];
      const adminNotification = adminNotificationResult?.status === 'fulfilled' ? adminNotificationResult.value : null;
      console.info(
        '[sendmail] admin notification delivery',
        JSON.stringify({
          request_id: automationEventData.request_id,
          form_type: formType,
          ok: adminNotification?.ok === true,
          status: Number(adminNotification?.status || 0),
        })
      );
      const bookingFollowups = notificationResults[2];
      const clientEmail = bookingFollowups?.status === 'fulfilled' ? bookingFollowups.value?.[0] : null;
      if (
        siteNotificationsEnabled(env) &&
        ((adminRecipients.length > 0 && adminNotification?.ok !== true) ||
          (formType === 'booking' && clientEmail?.ok !== true))
      ) {
        const failedEmail = formType === 'booking' && clientEmail?.ok !== true ? clientEmail : adminNotification;
        await track('failure_alert', () =>
          sendTelegramEmailFailureAlert(env, {
            formType,
            requestId: automationEventData.request_id,
            status: Number(failedEmail?.status || 0),
            lang,
          })
        );
      }
      return jsonResponse(
        {
          success: true,
          message: formType === CLIENT_REGISTRATION_FORM_TYPE ? copy.registrationSuccess : copy.success,
          ...(formType === CLIENT_REGISTRATION_FORM_TYPE ? { registration_id: automationEventData.request_id } : {}),
        },
        200,
        origin
      );
    }

    logStructured('error', 'sendmail_provider_error', {
      status: Number(sendPulseRes.status || 0),
    });
    await track('failure_alert', () =>
      sendTelegramEmailFailureAlert(env, {
        formType,
        requestId: automationEventData.request_id,
        status: sendPulseRes.status,
        lang,
      })
    );
    return jsonResponse({ success: false, message: copy.error }, 502, origin);
  };

  if (registrationStoredInD1) {
    const notifications = deliverNotifications().catch(() => {
      logStructured('error', 'client_registration_notification_failed', {
        request_id: automationEventData.request_id,
      });
    });
    if (typeof ctx.waitUntil === 'function') ctx.waitUntil(notifications);
    else await notifications;
    return jsonResponse(
      { success: true, message: copy.registrationSuccess, registration_id: automationEventData.request_id },
      200,
      origin
    );
  }
  return deliverNotifications();
}

import test from 'node:test';
import assert from 'node:assert/strict';

import { handleSubmission, onRequest } from './sendmail.js';
import { bookingIsOpen } from './_lib/booking-status.js';
import { signOneDriveFileReference } from './_lib/onedrive.js';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

globalThis.caches = {
  default: { match: async () => null, put: async () => {} },
};

const origin = 'https://hundesalon-nika.com';

function futureOpenDate() {
  const date = new Date(Date.now() + 86400000);
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
const submitOpenBooking = context => handleSubmission(context, { bookingOpen: true });

function registrationDatabase(t) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0010_client_registrations.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../migrations/0009_delivery_tracking.sql', import.meta.url), 'utf8'));
  t.after(() => sqlite.close());
  return {
    sqlite,
    binding: {
      prepare(sql) {
        return {
          bind(...params) {
            return {
              async run() {
                return { success: true, meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } };
              },
            };
          },
        };
      },
    },
  };
}

test('durably accepts registration before Google responds and preserves a failed mirror', async t => {
  const { sqlite, binding } = registrationDatabase(t);
  let release;
  const blocked = new Promise(resolve => {
    release = resolve;
  });
  const work = [];
  t.mock.method(globalThis, 'fetch', async () => {
    await blocked;
    return Response.json({ success: false }, { status: 503 });
  });
  const response = await submitOpenBooking({
    request: registrationRequest({ privacy: 'yes', agb: 'yes' }),
    env: { CHAT_DB: binding, GOOGLE_APPS_SCRIPT_WEBHOOK_URL: 'https://gateway.example/test' },
    waitUntil(promise) {
      work.push(promise);
    },
  });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.success, true);
  const row = sqlite.prepare('SELECT * FROM client_registrations WHERE request_id = ?').get(result.registration_id);
  assert.equal(JSON.parse(row.values_json)[11], 'customer@example.com');
  assert.equal(row.sheet_synced_at, null);
  release();
  await Promise.all(work);
  assert.equal(sqlite.prepare('SELECT sync_attempts FROM client_registrations').get().sync_attempts, 1);
  assert.equal(sqlite.prepare('SELECT sheet_synced_at FROM client_registrations').get().sheet_synced_at, null);
});

test('a saved registration remains successful when both Google and email fail', async t => {
  const { sqlite, binding } = registrationDatabase(t);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: false, result: false }, { status: 400 }));
  const response = await submitOpenBooking({
    request: registrationRequest({ privacy: 'yes', agb: 'yes' }),
    env: {
      CHAT_DB: binding,
      GOOGLE_APPS_SCRIPT_WEBHOOK_URL: 'https://gateway.example/test',
      SENDPULSE_API_KEY: 'test-key',
    },
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).success, true);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM client_registrations').get().n, 1);
});

test('registration fails closed if neither database nor Google can save it', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: false }, { status: 503 }));
  const response = await submitOpenBooking({
    request: registrationRequest({ privacy: 'yes', agb: 'yes' }),
    env: {
      CHAT_DB: {
        prepare() {
          throw new Error('unavailable');
        },
      },
      GOOGLE_APPS_SCRIPT_WEBHOOK_URL: 'https://gateway.example/test',
    },
  });
  assert.equal(response.status, 503);
  assert.notEqual((await response.json()).success, true);
});

test('marks a successfully mirrored registration in the durable store', async t => {
  const { sqlite, binding } = registrationDatabase(t);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true }));
  const response = await submitOpenBooking({
    request: registrationRequest({ privacy: 'yes', agb: 'yes' }),
    env: { CHAT_DB: binding, GOOGLE_APPS_SCRIPT_WEBHOOK_URL: 'https://gateway.example/test' },
  });
  assert.equal(response.status, 200);
  assert.ok(sqlite.prepare('SELECT sheet_synced_at FROM client_registrations').get().sheet_synced_at);
});

function registrationRequest(consents = {}, fields = {}) {
  return new Request(`${origin}/sendmail`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      form_type: 'client_registration',
      lang: 'de',
      name: 'Test Customer',
      email: 'customer@example.com',
      phone: '+49 341 000000',
      service: 'Komplettpflege',
      pet_name: 'Nika',
      pet_species: 'dog',
      pet_breed: 'Pudel',
      privacy_consent: consents.privacy,
      agb_consent: consents.agb,
      ...fields,
    }),
  });
}

function reviewRequest(fields = {}) {
  return new Request(`${origin}/sendmail`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      form_type: 'feedback',
      lang: 'ru',
      name: 'Test Reviewer',
      email: 'reviewer@example.com',
      message: 'Очень спокойный и аккуратный сервис.',
      inquiry_type: 'public_review',
      review_rating: 5,
      review_channel: 'website',
      source: '/ru/reyting',
      ...fields,
    }),
  });
}

test('rejects false-like consent values without running integrations', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error('Integrations must not run for rejected consent.');
  };

  try {
    const response = await submitOpenBooking({
      request: registrationRequest({ privacy: 'false', agb: 'no' }),
      env: {},
    });
    assert.equal(response.status, 400);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('closed bookings reject direct booking and client registration before contacting providers', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected provider request'));
  const submit = bookingIsOpen ? context => handleSubmission(context, { bookingOpen: false }) : onRequest;
  for (const formType of ['BOOKING', 'client_registration']) {
    const response = await submit({
      request: registrationRequest({}, { form_type: formType, turnstileToken: 'test-response' }),
      env: { TURNSTILE_SECRET_KEY: 'test-key' },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'booking_closed');
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('rejects a forged booking attachment before running integrations', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error('Integrations must not run for forged file references.');
  };

  try {
    const response = await submitOpenBooking({
      request: registrationRequest(
        { privacy: 'yes', agb: 'yes' },
        {
          form_type: 'booking',
          date: futureOpenDate(),
          time: '10:00',
          uploaded_file_url: 'https://evil.example/pet.jpg',
          uploaded_file_id: 'forged-item',
          uploaded_file_proof: 'forged-proof',
          upload_session_id: 'booking-session-1234567890',
        }
      ),
      env: {},
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'Request failed');
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('accepts an exact signed OneDrive booking attachment reference', async () => {
  const originalFetch = globalThis.fetch;
  const proofEnv = {
    MS_CLIENT_ID: 'client-id',
    MS_REFRESH_TOKEN: 'reference-signing-secret',
    GOOGLE_APPS_SCRIPT_WEBHOOK_URL: 'https://gateway.example/test',
  };
  const reference = {
    fileId: 'onedrive-item-123456',
    fileUrl: 'https://1drv.ms/u/signed-booking-photo',
    sessionId: 'booking-session-1234567890',
  };
  const proof = await signOneDriveFileReference(proofEnv, reference);
  globalThis.fetch = async (_url, options) => {
    const payload = JSON.parse(options.body);
    assert.equal(payload.action, 'sheets');
    assert.equal(payload.sheetName, 'bookings');
    assert.equal(payload.values[9], reference.fileUrl);
    return Response.json({ success: true });
  };

  try {
    const response = await submitOpenBooking({
      request: registrationRequest(
        { privacy: 'yes', agb: 'yes' },
        {
          form_type: 'booking',
          date: futureOpenDate(),
          time: '10:00',
          client_registration_id: 'existing',
          uploaded_file_url: reference.fileUrl,
          uploaded_file_id: reference.fileId,
          uploaded_file_proof: proof,
          upload_session_id: reference.sessionId,
        }
      ),
      env: proofEnv,
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).success, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects a tampered allowed-domain OneDrive reference with an otherwise valid proof', async () => {
  const originalFetch = globalThis.fetch;
  const proofEnv = { MS_CLIENT_ID: 'client-id', MS_REFRESH_TOKEN: 'reference-signing-secret' };
  const reference = {
    fileId: 'onedrive-item-123456',
    fileUrl: 'https://1drv.ms/u/signed-booking-photo',
    sessionId: 'booking-session-1234567890',
  };
  const proof = await signOneDriveFileReference(proofEnv, reference);
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error('Integrations must not run for tampered OneDrive references.');
  };

  try {
    const response = await submitOpenBooking({
      request: registrationRequest(
        { privacy: 'yes', agb: 'yes' },
        {
          form_type: 'booking',
          date: futureOpenDate(),
          time: '10:00',
          uploaded_file_url: 'https://1drv.ms/u/tampered-booking-photo',
          uploaded_file_id: reference.fileId,
          uploaded_file_proof: proof,
          upload_session_id: reference.sessionId,
        }
      ),
      env: proofEnv,
    });
    assert.equal(response.status, 400);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

for (const body of ['null', '[]', '"text"', '42', 'true', '{']) {
  test(`rejects invalid JSON body ${body} with CORS and no integrations`, async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      throw new Error('Integrations must not run for invalid request bodies.');
    };

    try {
      const response = await onRequest({
        request: new Request(`${origin}/sendmail`, {
          method: 'POST',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body,
        }),
        env: {},
      });
      assert.equal(response.status, 400);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
      assert.equal((await response.json()).error, 'Request failed');
      assert.equal(calls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
}

for (const encoding of ['urlencoded', 'multipart']) {
  test(`accepts a valid ${encoding} registration form`, async () => {
    const fields = await registrationRequest({ privacy: 'yes', agb: 'yes' }).json();
    const body = encoding === 'multipart' ? new FormData() : new URLSearchParams();
    for (const [name, value] of Object.entries(fields)) body.append(name, value);
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async (_url, options) => {
      calls += 1;
      const payload = JSON.parse(options.body);
      assert.equal(payload.action, 'sheets');
      assert.equal(payload.sheetName, 'clients');
      return Response.json({ success: true });
    };

    try {
      const response = await submitOpenBooking({
        request: new Request(`${origin}/sendmail`, { method: 'POST', headers: { Origin: origin }, body }),
        env: {
          GOOGLE_APPS_SCRIPT_WEBHOOK_URL: 'https://gateway.example/test',
          GOOGLE_GATEWAY_SECRET: 'unit-test-secret',
        },
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
      assert.equal((await response.json()).success, true);
      assert.equal(calls, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
}

for (const scenario of [
  {
    name: 'booking row success cannot replace required client persistence',
    succeeds: ['bookings'],
    status: 503,
    expectedCalls: ['bookings', 'clients'],
  },
  {
    name: 'client persistence cannot replace a failed booking row',
    succeeds: ['clients'],
    status: 503,
    expectedCalls: ['bookings'],
  },
  {
    name: 'booking and required client rows are both persisted before success',
    succeeds: ['bookings', 'clients'],
    status: 200,
    expectedCalls: ['bookings', 'clients'],
  },
  {
    name: 'existing registration accepts a persisted pending booking row',
    succeeds: ['bookings'],
    status: 200,
    id: 'existing',
    expectedCalls: ['bookings'],
  },
]) {
  test(`booking fallback: ${scenario.name}`, async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, options) => {
      assert.equal(String(url), 'https://gateway.example/test');
      const payload = JSON.parse(options.body);
      const operation = payload.action === 'sheets' ? payload.sheetName : payload.action;
      calls.push(operation);
      if (operation === 'bookings') {
        assert.match(payload.values[28], /^[0-9a-f-]{36}$/i);
        assert.equal(payload.values[29], 'pending');
        assert.equal(payload.values[30], '');
        assert.equal(payload.values[31], '');
        assert.match(payload.values[32], /^\d{4}-\d{2}-\d{2}T10:00:00$/);
        assert.match(payload.values[33], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/);
      }
      return Response.json({ success: scenario.succeeds.includes(operation) });
    };

    try {
      const response = await submitOpenBooking({
        request: registrationRequest(
          { privacy: 'yes', agb: 'yes' },
          {
            form_type: 'booking',
            date: futureOpenDate(),
            time: '10:00',
            client_registration_id: scenario.id || '',
          }
        ),
        env: {
          GOOGLE_APPS_SCRIPT_WEBHOOK_URL: 'https://gateway.example/test',
          GOOGLE_GATEWAY_SECRET: 'unit-test-secret',
        },
      });
      assert.equal(response.status, scenario.status);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
      const body = await response.json();
      if (scenario.status === 200) assert.equal(body.success, true);
      else assert.equal(body.error, 'Internal server error');
      assert.deepEqual(calls, scenario.expectedCalls);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
}

test('accepts explicit consent and persists the registration', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const payload = JSON.parse(options.body);
    assert.equal(payload.action, 'sheets');
    assert.equal(payload.sheetName, 'clients');
    return Response.json({ success: true, updatedRange: 'clients' });
  };

  try {
    const response = await submitOpenBooking({
      request: registrationRequest({ privacy: 'on', agb: 'yes' }),
      env: {
        GOOGLE_APPS_SCRIPT_WEBHOOK_URL: 'https://script.google.com/macros/s/test/exec',
        GOOGLE_GATEWAY_SECRET: 'unit-test-secret',
      },
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.match(body.registration_id, /^[0-9a-f-]{36}$/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('logs failed admin email delivery without exposing recipient data and records Telegram status', async () => {
  const originalFetch = globalThis.fetch;
  const originalInfo = console.info;
  const logLines = [];
  let adminEmailAttempts = 0;
  let telegramAttempts = 0;
  globalThis.fetch = async (url, options = {}) => {
    if (String(url) === 'https://gateway.example/test') {
      return Response.json({ success: true });
    }
    if (String(url).includes('/sendMessage')) {
      telegramAttempts += 1;
      return Response.json({ ok: true, result: { message_id: 10 } });
    }
    if (String(url).includes('/smtp/emails')) {
      const payload = JSON.parse(options.body);
      const recipients = payload.email?.to?.map(item => item.email) || [];
      if (recipients.includes('anna@example.com')) {
        adminEmailAttempts += 1;
        return Response.json({ result: false }, { status: 400 });
      }
      return Response.json({ result: true });
    }
    throw new Error(`Unexpected integration request: ${url}`);
  };
  console.info = (...args) => logLines.push(args.join(' '));

  try {
    const response = await submitOpenBooking({
      request: registrationRequest({ privacy: 'yes', agb: 'yes' }),
      env: {
        GOOGLE_APPS_SCRIPT_WEBHOOK_URL: 'https://gateway.example/test',
        GOOGLE_GATEWAY_SECRET: 'unit-test-secret',
        SENDPULSE_API_KEY: 'unit-test-key',
        SITE_NOTIFICATIONS_ENABLED: 'true',
        ADMIN_NOTIFICATION_EMAILS: 'anna@example.com',
        TELEGRAM_BOT_TOKEN: 'unit-test-token',
        TELEGRAM_CHAT_ID: '-100123',
      },
    });
    assert.equal(response.status, 200);
    assert.equal(adminEmailAttempts, 1);
    assert.equal(telegramAttempts, 2);
    const adminLog = logLines.find(line => line.includes('[sendmail] admin notification delivery'));
    assert.ok(adminLog);
    assert.match(adminLog, /"ok":false/);
    assert.match(adminLog, /"status":400/);
    assert.doesNotMatch(adminLog, /anna@example\.com/);
    const telegramLog = logLines.find(line => line.includes('[sendmail] Telegram notification delivery'));
    assert.ok(telegramLog);
    assert.match(telegramLog, /"ok":true/);
  } finally {
    globalThis.fetch = originalFetch;
    console.info = originalInfo;
  }
});

test('German care inquiries keep the same integration code for current and cached forms', async t => {
  const payloads = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    if (options?.body) payloads.push(JSON.parse(options.body));
    return Response.json({ success: true, result: true });
  });

  for (const inquiryType of ['pflege', 'grooming']) {
    payloads.length = 0;
    const response = await onRequest({
      request: reviewRequest({
        form_type: 'contact',
        lang: 'de',
        inquiry_type: inquiryType,
        message: 'Wie lange dauert die Fellpflege?',
        source: '/de/kontakty',
        privacy_consent: 'yes',
        review_rating: undefined,
        review_channel: undefined,
      }),
      env: { SENDPULSE_API_KEY: 'unit-test-key', SENDPULSE_CONTACT_EVENT_NAME: 'contact-test' },
    });
    assert.equal(response.status, 200);
    assert.ok(payloads.some(payload => payload.inquiry_type === 'grooming'));
  }
});

test('accepts review feedback with rating metadata', async () => {
  const originalFetch = globalThis.fetch;
  const payloads = [];
  globalThis.fetch = async (_url, options) => {
    if (options?.body) {
      payloads.push(JSON.parse(options.body));
    }
    return Response.json({ success: true, result: true });
  };

  try {
    const response = await onRequest({
      request: reviewRequest(),
      env: {
        SENDPULSE_API_KEY: 'unit-test-key',
        SENDPULSE_CONTACT_EVENT_NAME: 'contact-review-test',
      },
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.ok(payloads.some(payload => JSON.stringify(payload).includes('5/5')));
    assert.ok(payloads.some(payload => payload.inquiry_type === 'public_review'));
    assert.ok(payloads.some(payload => payload.review_rating === '5'));
    assert.ok(payloads.some(payload => payload.review_channel === 'website'));
    const emailPayload = payloads.find(payload => payload.email?.from);
    assert.equal(emailPayload.email.from.email, 'info@hundesalon-nika.com');
    assert.equal(emailPayload.email.reply_to.email, 'reviewer@example.com');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

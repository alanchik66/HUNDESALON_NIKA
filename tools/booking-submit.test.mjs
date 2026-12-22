import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../assets/js/page-modules.js', import.meta.url), 'utf8');
const handlerStart = source.lastIndexOf("    form.addEventListener('submit', async event => {");
const handlerEnd = source.indexOf('\n\n    bindNativeBookingFields();', handlerStart);
assert.ok(handlerStart >= 0 && handlerEnd > handlerStart, 'Booking submit handler must be present');
const pendingDeclaration = source.lastIndexOf('    let bookingSubmissionPending = false;', handlerStart);
const handlerSource = source.slice(pendingDeclaration >= 0 ? pendingDeclaration : handlerStart, handlerEnd);
const gateSource = source.slice(source.indexOf('  const bookingStages ='), source.indexOf('  const showBookingOpeningNotice =')) +
  source.slice(source.indexOf('  const readBookingAvailability ='), source.indexOf('  const guardBookingEntries ='));
const sendmailStart = source.indexOf('  const submitSendmailForm =');
const sendmailEnd = source.indexOf('\n  const initSendmailForms', sendmailStart);
assert.ok(sendmailStart >= 0 && sendmailEnd > sendmailStart, 'Shared sendmail helper must be present');
const sendmailSource = source.slice(sendmailStart, sendmailEnd);

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const createHarness = ({
  upload = async () => true, send = async () => false, checkout = async () => {}, paymentChoice = 'salon_cash',
  status = () => ({ open: true }), dataset = {},
} = {}) => {
  const button = { disabled: false, textContent: 'Confirm booking', dataset: { originalText: 'Book now' } };
  const fields = { name: { value: 'Test' }, email: { value: 'qa@example.test' }, phone: { value: '+490000000' } };
  const calls = { upload: 0, send: 0, checkout: 0, summary: 0, finishDraft: 0, notices: 0, checks: 0 };
  const validation = { message: '', hidden: true, step: null, focusTarget: null };
  const bookingFileInput = {};
  const state = {
    selectedService: 'Grooming',
    selectedDate: '2030-01-02',
    selectedTime: '10:00',
    summaryConfirmed: true,
  };
  let handler;
  const form = {
    addEventListener(type, listener) {
      assert.equal(type, 'submit');
      handler = listener;
    },
    querySelector(selector) {
      return selector === '[type="submit"]' ? button : fields[selector.match(/name="([^"]+)"/)?.[1]];
    },
  };
  const noop = () => {};
  const clearValidationMessage = () => {
    validation.message = '';
    validation.hidden = true;
  };
  const context = vm.createContext({
    form,
    state,
    bookingDraft: null,
    draftAvailability: null,
    draftPhotoRestorePending: false,
    previewBooking: false,
    previewWalkthrough: dataset.previewLocalBooking === 'true',
    document: { documentElement: { dataset } },
    showBookingOpeningNotice: () => { calls.notices += 1; },
    fetch: async (url, options) => {
      assert.equal(url, '/config/booking-status.json');
      assert.equal(options.cache, 'no-store');
      calls.checks += 1;
      return { ok: true, json: status };
    },
    clearValidationMessage,
    syncHiddenFields: noop,
    isFutureDate: () => true,
    validateBookingFile: () => true,
    privacyInput: { checked: true },
    agbInput: { checked: true },
    ensureBookingFileUploaded: () => {
      calls.upload += 1;
      return upload();
    },
    getPaymentChoice: () => paymentChoice,
    bookingPayments: { submit: async () => { calls.checkout += 1; await checkout(); } },
    submitSendmailForm: async () => {
      calls.send += 1;
      const originalText = button.textContent;
      button.disabled = true;
      button.textContent = 'Sending...';
      try {
        return await send();
      } finally {
        button.disabled = false;
        button.textContent = originalText;
      }
    },
    setStep: step => {
      validation.step = step;
      clearValidationMessage();
    },
    showValidationMessage: (message, focusTarget) => {
      validation.message = message;
      validation.hidden = false;
      validation.focusTarget = focusTarget;
    },
    bookingFileInput,
    bookingCopy: { summaryConfirm: 'Confirm booking', fileUploadFailed: 'Photo upload failed. Please try again.' },
    bookingSummary: { focus: noop },
    renderBookingSummary: () => {
      calls.summary += 1;
    },
    modal: { classList: { add: noop } },
    window: { crypto, requestAnimationFrame: callback => callback() },
    resetSummaryConfirmation: () => {
      button.textContent = button.dataset.originalText;
    },
    renderFilePreview: noop,
    finishBookingDraft: () => { calls.finishDraft += 1; },
    resetBookingUpload: noop,
  });
  const enter = vm.runInContext(gateSource + handlerSource + '\nrequestBookingAccess;', context, { filename: 'page-modules.js:booking-submit' });
  return { button, calls, state, validation, bookingFileInput, enter, submit: () => handler({ preventDefault: noop }) };
};

test('Checkout redirects accept only the exact HTTPS Stripe origin without credentials', () => {
  const start = source.indexOf('    const safeCheckoutUrl =');
  const end = source.indexOf('    const requestCheckout =', start);
  assert.ok(start >= 0 && end > start, 'Checkout URL validation must be present');
  const normalize = vm.runInNewContext(source.slice(start, end) + '\nsafeCheckoutUrl;', { URL });
  assert.equal(normalize('https://checkout.stripe.com/c/pay/cs_test_example'), 'https://checkout.stripe.com/c/pay/cs_test_example');
  for (const candidate of [
    'http://checkout.stripe.com/c/pay/cs_test_example',
    'https://checkout.stripe.com.evil.example/c/pay/cs_test_example',
    'https://checkout.stripe.com:8443/c/pay/cs_test_example',
    'https://user:password@checkout.stripe.com/c/pay/cs_test_example',
    'javascript:alert(1)',
    '//checkout.stripe.com/c/pay/cs_test_example',
  ]) assert.equal(normalize(candidate), '', candidate);
});

test('booking rechecks the chosen pause stage for each step, including nested draft resumes', async () => {
  let stage = 'submit';
  const harness = createHarness({ status: () => ({ open: false, stage }) });
  let entered = 0;
  const proceed = () => { entered += 1; };
  for (const target of ['entry', 'pet', 'schedule', 'contacts']) {
    harness.enter(target, proceed);
    await setImmediate();
  }
  assert.equal(entered, 4);
  stage = 'schedule';
  harness.enter('pet', () => harness.enter('contacts', proceed));
  await setImmediate();
  assert.equal(entered, 4, 'a contact draft cannot bypass the calendar pause');
  assert.equal(harness.calls.notices, 1);
  assert.equal(harness.calls.checks, 5, 'nested checks reuse only the current action');
  stage = 'pet';
  harness.enter('pet', proceed);
  harness.enter('pet', proceed);
  await setImmediate();
  assert.equal(entered, 4);
  assert.equal(harness.calls.notices, 2, 'a repeated click must not open another notice');
});

test('the final pause preserves the summary and blocks photos, booking and payment before any upload', async () => {
  for (const paymentChoice of ['salon_cash', 'online']) {
    const harness = createHarness({ status: () => ({ open: false, stage: 'submit' }), paymentChoice });
    if (paymentChoice === 'salon_cash') {
      harness.state.summaryConfirmed = false;
      await harness.submit();
      assert.equal(harness.calls.summary, 1);
      assert.equal(harness.calls.notices, 0);
    }
    await Promise.all([harness.submit(), harness.submit()]);
    assert.equal(harness.state.summaryConfirmed, true);
    assert.equal(harness.state.selectedService, 'Grooming');
    assert.equal(harness.button.disabled, false);
    assert.equal(harness.calls.notices, 1);
    assert.equal(harness.calls.upload + harness.calls.send + harness.calls.checkout, 0);
  }
});

test('closed, malformed and unavailable status, hidden booking and an open guest preview all fail closed', async () => {
  for (const options of [
    { status: () => ({ open: false }) },
    { status: () => ({ open: true, stage: 'submit' }) },
    { status: () => ({ open: false, stage: 'open' }) },
    { status: () => ({ open: false, stage: 'unknown' }) },
    { status: () => { throw new Error('offline'); } },
    { dataset: { bookingStage: 'hidden' } },
    { dataset: { previewLocalBooking: 'true' } },
  ]) {
    const harness = createHarness(options);
    await harness.submit();
    assert.equal(harness.calls.notices, 1);
    assert.equal(harness.calls.upload + harness.calls.send + harness.calls.checkout, 0);
  }
});

test('booking ignores repeat submission while the photo upload is pending', async () => {
  const upload = deferred();
  const harness = createHarness({ upload: () => upload.promise });
  const first = harness.submit();
  const repeated = harness.submit();

  await setImmediate();
  assert.equal(harness.button.disabled, true);
  assert.equal(harness.calls.upload, 1);
  assert.equal(harness.calls.send, 0);
  upload.resolve(true);
  await Promise.all([first, repeated]);
  assert.equal(harness.calls.send, 1);
  assert.equal(harness.button.disabled, false);
});

test('editing the booking while a photo uploads requires a fresh confirmation before sending or paying', async () => {
  for (const paymentChoice of ['salon_cash', 'online']) {
    const upload = deferred();
    const harness = createHarness({ paymentChoice, upload: () => upload.promise });
    const pending = harness.submit();
    await setImmediate();
    assert.equal(harness.calls.upload, 1);
    harness.state.summaryConfirmed = false;
    upload.resolve(true);
    await pending;
    assert.equal(harness.calls.send + harness.calls.checkout, 0);
    assert.equal(harness.button.disabled, false);
    assert.equal(harness.state.summaryConfirmed, false);
  }
});

test('an upload result belongs only to its original photo and booking session', async () => {
  const start = source.indexOf('    const ensureBookingFileUploaded =');
  const end = source.indexOf('    const renderBookingSummary =', start);
  for (const change of ['photo', 'session', 'unchanged']) {
    const upload = deferred();
    const bookingFileInput = { files: [{ name: 'pet.jpg' }] };
    const state = { uploadSessionId: 'original' };
    const pending = vm.runInNewContext(source.slice(start, end) + '\nensureBookingFileUploaded();', {
      state, bookingFileInput, bookingFilePreview: null, uploadPetPhotoFile: () => upload.promise,
      normalizeUploadedFileUrl: url => url, syncHiddenFields: () => {},
    });
    if (change === 'photo') bookingFileInput.files = [{ name: 'pet.jpg' }];
    if (change === 'session') state.uploadSessionId = 'new';
    upload.resolve({ success: true, fileUrl: '/photo', fileId: 'id', fileProof: 'proof' });
    const current = change === 'unchanged';
    assert.equal(await pending, current);
    assert.equal(state.uploadedFileUrl, current ? '/photo' : undefined);
    assert.equal(state.uploadedFileId, current ? 'id' : undefined);
    assert.equal(state.uploadedFileProof, current ? 'proof' : undefined);
  }
});

test('online booking ignores repeated submission while Checkout is being created', async () => {
  const checkout = deferred();
  const harness = createHarness({ paymentChoice: 'online', checkout: () => checkout.promise });
  const first = harness.submit();
  await setImmediate();
  await harness.submit();
  assert.equal(harness.calls.checkout, 1);
  assert.equal(harness.calls.send, 0);
  assert.equal(harness.button.disabled, true);
  checkout.resolve();
  await first;
  assert.equal(harness.button.disabled, false);
  assert.equal(harness.state.selectedService, 'Grooming');
});

test('an interrupted Checkout creation releases the form for a deliberate retry', async () => {
  let attempts = 0;
  const harness = createHarness({ paymentChoice: 'online', checkout: async () => { if (++attempts === 1) throw new Error('Interrupted'); } });
  await assert.rejects(harness.submit(), /Interrupted/);
  assert.equal(harness.button.disabled, false);
  assert.equal(harness.calls.send, 0);
  await harness.submit();
  assert.equal(harness.calls.checkout, 2);
  assert.equal(harness.state.selectedDate, '2030-01-02');
});

test('booking without a photo ignores repeat submission while sendmail is pending', async () => {
  const send = deferred();
  const harness = createHarness({ send: () => send.promise });
  const first = harness.submit();
  await setImmediate();
  assert.equal(harness.calls.send, 1);
  assert.equal(harness.button.disabled, true);

  const repeated = harness.submit();
  await setImmediate();
  assert.equal(harness.calls.upload, 1);
  assert.equal(harness.calls.send, 1);
  send.resolve(false);
  await Promise.all([first, repeated]);
  assert.equal(harness.button.disabled, false);
  assert.equal(harness.button.textContent, 'Confirm booking');
});

test('an unsuccessful photo upload releases the booking lock for retry', async () => {
  let attempt = 0;
  const harness = createHarness({ upload: async () => ++attempt > 1 });
  await harness.submit();
  assert.equal(harness.button.disabled, false);
  assert.equal(harness.calls.send, 0);
  await harness.submit();
  assert.equal(harness.calls.upload, 2);
  assert.equal(harness.calls.send, 1);
});

test('a failed photo upload leaves its error visible after returning to the file step', async () => {
  const retry = deferred();
  let attempt = 0;
  const harness = createHarness({ upload: async () => (++attempt === 1 ? false : retry.promise) });

  await harness.submit();
  assert.equal(harness.validation.step, 3);
  assert.equal(harness.validation.hidden, false);
  assert.equal(harness.validation.message, 'Photo upload failed. Please try again.');
  assert.equal(harness.validation.focusTarget, harness.bookingFileInput);
  assert.equal(harness.button.disabled, false);
  assert.equal(harness.calls.send, 0);

  const pendingRetry = harness.submit();
  assert.equal(harness.validation.hidden, true);
  assert.equal(harness.validation.message, '');
  assert.equal(harness.button.disabled, true);
  retry.resolve(true);
  await pendingRetry;
  assert.equal(harness.calls.upload, 2);
  assert.equal(harness.calls.send, 1);
});

test('an unexpected upload error releases the booking lock for retry', async () => {
  let attempt = 0;
  const harness = createHarness({
    upload: async () => {
      if (++attempt === 1) throw new Error('Upload interrupted');
      return true;
    },
  });
  await assert.rejects(harness.submit(), /Upload interrupted/);
  assert.equal(harness.button.disabled, false);
  await harness.submit();
  assert.equal(harness.calls.upload, 2);
  assert.equal(harness.calls.send, 1);
});

test('a failed send releases the booking lock and preserves the confirm label for retry', async () => {
  const harness = createHarness();
  await harness.submit();
  assert.equal(harness.button.disabled, false);
  assert.equal(harness.button.textContent, 'Confirm booking');
  await harness.submit();
  assert.equal(harness.calls.send, 2);
});

test('a successful send releases the lock without overwriting the reset button label', async () => {
  const harness = createHarness({ send: async () => true });
  await harness.submit();
  assert.equal(harness.button.disabled, false);
  assert.equal(harness.button.textContent, 'Book now');
  assert.equal(harness.state.summaryConfirmed, false);
  assert.equal(harness.state.selectedService, '');
  assert.equal(harness.calls.finishDraft, 1);
});

test('the summary confirmation step does not acquire the submission lock', async () => {
  const harness = createHarness();
  harness.state.summaryConfirmed = false;
  harness.button.textContent = 'Book now';
  await harness.submit();
  assert.equal(harness.calls.summary, 1);
  assert.equal(harness.calls.upload, 0);
  assert.equal(harness.button.disabled, false);
  assert.equal(harness.button.textContent, 'Confirm booking');
  await harness.submit();
  assert.equal(harness.calls.send, 1);
});

const jsonResponse = (status, result) => ({ ok: status >= 200 && status < 300, status, json: async () => result });

const createSendmailHarness = ({ localStatic = false, request }) => {
  const requests = [];
  const timers = [];
  const statuses = [];
  const button = { disabled: false, textContent: 'Send' };
  const fallbackUrl = localStatic ? 'http://127.0.0.1:8788/sendmail' : '';
  const form = {
    dataset: {},
    querySelectorAll: () => [],
    appendChild: element => statuses.push(element),
    reset() {},
    dispatchEvent() {},
  };
  const context = vm.createContext({
    document: {
      createElement() {
        const classes = new Set();
        return {
          classList: { add: name => classes.add(name), contains: name => classes.has(name) },
          setAttribute() {},
          focus() {},
          textContent: '',
        };
      },
    },
    window: {
      AbortController,
      setTimeout(callback, milliseconds) {
        const timer = { callback, milliseconds, cleared: false };
        timers.push(timer);
        return timer;
      },
      clearTimeout(timer) {
        if (timer) timer.cleared = true;
      },
      requestAnimationFrame: callback => callback(),
    },
    pageLang: 'en',
    formCopy: {
      sending: { en: 'Sending' },
      success: { en: 'Success' },
      error: { en: 'Send failed' },
      localFunctionsRequired: { en: url => `Open local Functions: ${url}` },
    },
    LOCAL_SENDMAIL_PROBE_TIMEOUT_MS: 4500,
    getSendmailEndpoints: () => (fallbackUrl ? ['/sendmail', fallbackUrl] : ['/sendmail']),
    getLocalCloudflareSendmailUrl: () => fallbackUrl,
    getLocalCloudflarePageUrl: () => (fallbackUrl ? 'http://127.0.0.1:8788/en/kontakty.html' : ''),
    FormData: class {
      constructor() {
        this.values = new Map([
          ['name', 'Test'],
          ['pet_photo', { name: 'pet.jpg', size: 4, type: 'image/jpeg' }],
        ]);
      }
      delete(name) {
        this.values.delete(name);
      }
      entries() {
        return this.values.entries();
      }
      has(name) {
        return this.values.has(name);
      }
    },
    CustomEvent: class {},
    fetch: (url, options) => {
      requests.push({ url, options });
      return request(url, options);
    },
  });
  const submit = vm.runInContext(`${sendmailSource}\nsubmitSendmailForm;`, context, {
    filename: 'page-modules.js:submitSendmailForm',
  });
  return { requests, timers, statuses, button, submit: () => submit(form, button) };
};

test('production send waits for its delayed HTTP result without the local probe deadline', async () => {
  const response = deferred();
  const harness = createSendmailHarness({ request: () => response.promise });
  const sending = harness.submit();
  assert.equal(harness.button.disabled, true);
  assert.equal(harness.requests.length, 1);
  assert.equal(harness.requests[0].options.signal, undefined);
  assert.equal(harness.timers.length, 0);

  response.resolve(jsonResponse(200, { success: true }));
  assert.equal(await sending, true);
  assert.equal(harness.statuses.at(-1).textContent, 'Success');
  assert.equal(harness.button.disabled, false);
});

test('shared form submission ignores duplicate events and unlocks after completion', async () => {
  const response = deferred();
  const harness = createSendmailHarness({ request: () => response.promise });
  const first = harness.submit();
  assert.equal(await harness.submit(), false);
  assert.equal(harness.requests.length, 1);
  response.resolve(jsonResponse(200, { success: true }));
  assert.equal(await first, true);
  assert.equal(await harness.submit(), true);
  assert.equal(harness.requests.length, 2);
});

test('sendmail receives booking fields but never receives the uploaded photo bytes', async () => {
  const harness = createSendmailHarness({ request: async () => jsonResponse(200, { success: true }) });
  assert.equal(await harness.submit(), true);
  const body = harness.requests[0].options.body;
  assert.equal(body.has('name'), true);
  assert.equal(body.has('pet_photo'), false);
});

for (const status of [404, 405]) {
  test(`a local static ${status} response can use the Pages fallback without a short deadline`, async () => {
    const harness = createSendmailHarness({
      localStatic: true,
      request: async url => jsonResponse(url === '/sendmail' ? status : 200, { success: url !== '/sendmail' }),
    });
    assert.equal(await harness.submit(), true);
    assert.equal(harness.requests.length, 2);
    assert.ok(harness.requests[0].options.signal instanceof AbortSignal);
    assert.equal(harness.requests[1].options.signal, undefined);
    assert.equal(harness.timers.length, 1);
    assert.equal(harness.timers[0].milliseconds, 4500);
    assert.equal(harness.timers[0].cleared, true);
  });
}

test('a local network error does not silently resend a request with unknown delivery status', async () => {
  const harness = createSendmailHarness({
    localStatic: true,
    request: async () => {
      throw new Error('Network interrupted');
    },
  });
  assert.equal(await harness.submit(), false);
  assert.equal(harness.requests.length, 1);
  assert.equal(harness.button.disabled, false);
});

test('a local probe timeout does not silently resend to the Pages fallback', async () => {
  const harness = createSendmailHarness({
    localStatic: true,
    request: (url, { signal }) =>
      new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('AbortError')))),
  });
  const sending = harness.submit();
  assert.equal(harness.timers.length, 1);
  harness.timers[0].callback();
  assert.equal(await sending, false);
  assert.equal(harness.requests.length, 1);
  assert.equal(harness.button.disabled, false);
});

for (const status of [400, 429, 500]) {
  test(`a local ${status} response is handled without a second POST`, async () => {
    const harness = createSendmailHarness({
      localStatic: true,
      request: async () => jsonResponse(status, { success: false, message: 'Request was not accepted' }),
    });
    assert.equal(await harness.submit(), false);
    assert.equal(harness.requests.length, 1);
    assert.equal(harness.statuses.at(-1).textContent, 'Request was not accepted');
    assert.equal(harness.button.disabled, false);
  });
}

const createTurnstileHarness = ({ apiLoaded = true, sitekey = 'fixture-sitekey' } = {}) => {
  const state = {
    choice: 'salon_cash',
    widget: null,
    scripts: [],
    renders: 0,
    resets: 0,
    responses: [],
    options: null,
    message: '',
  };
  const listeners = new Map();
  const api = {
    render(widget, options) {
      state.renders += 1;
      state.options = options;
      state.responses.push({ value: '', disabled: false });
      return 0;
    },
    reset() {
      state.resets += 1;
      state.responses.forEach(input => {
        input.value = '';
      });
    },
  };
  const form = {
    dataset: { bookingTurnstileSitekey: sitekey },
    querySelectorAll() {
      return state.responses;
    },
    querySelector(selector) {
      if (selector.includes('payment_choice')) return { value: state.choice };
      if (selector === '.turnstile-widget') return state.widget;
      if (selector === '.booking-payment-fieldset')
        return {
          after(widget) {
            state.widget = widget;
          },
        };
      return null;
    },
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
  };
  const window = { turnstile: apiLoaded ? api : null, setTimeout, clearTimeout };
  const document = {
    querySelector() {
      return null;
    },
    createElement(tag) {
      const events = new Map();
      return {
        tag,
        dataset: {},
        style: {},
        setAttribute() {},
        addEventListener(type, callback) {
          events.set(type, callback);
        },
        removeEventListener(type) {
          events.delete(type);
        },
        remove() {
          this.removed = true;
        },
        fire(type) {
          events.get(type)?.();
        },
      };
    },
    head: {
      append(script) {
        state.scripts.push(script);
      },
    },
  };
  const start = source.indexOf('  const initBookingTurnstile =');
  const end = source.indexOf('  const initBookingPayments =', start);
  assert.ok(start >= 0 && end > start, 'Shared Turnstile renderer must be present');
  const init = vm.runInNewContext(source.slice(start, end) + '\ninitBookingTurnstile;', {
    window,
    document,
    Promise,
    Error,
  });
  const helper = init(form, {
    copy: {
      paymentVerificationRequired: 'Complete security check',
      paymentVerificationUnavailable: 'Security check unavailable',
    },
    showValidationMessage(message) {
      state.message = message;
    },
  });
  return {
    state,
    helper,
    api,
    window,
    choose(value) {
      state.choice = value;
      listeners.get('change')?.({ target: { name: 'payment_choice' } });
    },
  };
};

test('price booking loads no Turnstile for cash and reuses the visible online widget after choice changes', async () => {
  const harness = createTurnstileHarness();
  assert.equal(await harness.helper.verify(), true);
  assert.equal(harness.state.widget, null);
  assert.equal(harness.state.scripts.length, 0);
  harness.choose('online');
  await setImmediate();
  assert.equal(harness.state.renders, 1);
  assert.equal(await harness.helper.verify(), false);
  assert.equal(harness.state.message, 'Complete security check');
  harness.state.options.callback('fixture-token');
  assert.equal(await harness.helper.verify(), true);
  harness.choose('salon_cash');
  assert.equal(harness.state.widget.hidden, true);
  harness.choose('online');
  await setImmediate();
  assert.equal(harness.state.widget.hidden, false);
  assert.equal(harness.state.renders, 1);
  harness.state.options['expired-callback']();
  assert.equal(await harness.helper.verify(), false);
  harness.state.options.callback('fresh-fixture-token');
  harness.state.options['error-callback']();
  assert.equal(await harness.helper.verify(), false);
});

test('concurrent online verification loads one script and blocks until the user receives a Turnstile token', async () => {
  const harness = createTurnstileHarness({ apiLoaded: false });
  harness.choose('online');
  const first = harness.helper.verify();
  const repeated = harness.helper.verify();
  assert.equal(harness.state.scripts.length, 1);
  harness.window.turnstile = harness.api;
  harness.state.scripts[0].fire('load');
  assert.deepEqual(await Promise.all([first, repeated]), [false, false]);
  assert.equal(harness.state.renders, 1);
  harness.state.options.callback('fixture-user-token');
  assert.equal(await harness.helper.verify(), true);
});

test('failed Turnstile script loading blocks payment and permits an explicit reload attempt', async () => {
  const harness = createTurnstileHarness({ apiLoaded: false });
  harness.choose('online');
  const pending = harness.helper.verify();
  harness.state.scripts[0].fire('error');
  assert.equal(await pending, false);
  assert.equal(harness.state.message, 'Security check unavailable');
  assert.equal(harness.state.scripts[0].removed, true);
  const retry = harness.helper.verify();
  assert.equal(harness.state.scripts.length, 2);
  harness.window.turnstile = harness.api;
  harness.state.scripts[1].fire('load');
  assert.equal(await retry, false);
  assert.equal(harness.state.renders, 1);
});

test('existing dedicated booking renderer remains responsible for forms without a shared sitekey', async () => {
  const harness = createTurnstileHarness({ sitekey: '' });
  assert.equal(await harness.helper.verify(), true);
  assert.equal(harness.state.widget, null);
  assert.equal(harness.state.renders, 0);
});

test('a consumed payment token is reset after failure and a fresh token can retry without reloading', async () => {
  const harness = createTurnstileHarness();
  harness.choose('online');
  await setImmediate();
  harness.state.options.callback('used-fixture-token');
  harness.state.responses[0].value = 'used-fixture-token';
  assert.equal(await harness.helper.verify(), true);
  harness.helper.reset();
  assert.equal(harness.state.widget.dataset.turnstileToken, undefined);
  assert.equal(harness.state.responses[0].value, '');
  assert.equal(await harness.helper.verify(), false);
  harness.state.options.callback('fresh-fixture-token');
  harness.state.responses[0].value = 'fresh-fixture-token';
  assert.equal(await harness.helper.verify(), true);
  assert.equal(harness.state.renders, 1);
  assert.equal(harness.state.resets, 1);
});

test('switching an online payment to cash excludes its native CAPTCHA field and clears its dataset token', async () => {
  const harness = createTurnstileHarness();
  harness.choose('online');
  await setImmediate();
  harness.state.options.callback('used-fixture-token');
  harness.state.responses[0].value = 'used-fixture-token';
  harness.choose('salon_cash');
  assert.equal(harness.state.widget.dataset.turnstileToken, undefined);
  assert.equal(harness.state.responses[0].value, '');
  assert.equal(harness.state.responses[0].disabled, true);
  assert.equal(harness.state.responses.filter(input => !input.disabled).length, 0);
  harness.state.options.callback('late-fixture-token');
  assert.equal(harness.state.widget.dataset.turnstileToken, undefined);
  assert.equal(harness.state.responses[0].disabled, true);
  const resetsBeforeReturn = harness.state.resets;
  harness.choose('online');
  await setImmediate();
  assert.equal(harness.state.resets, resetsBeforeReturn + 1, 'A solved hidden widget must be reset before returning to online payment');
  assert.equal(harness.state.responses[0].disabled, false);
  assert.equal(await harness.helper.verify(), false);
});

import { enforceRateLimit, jsonResponse } from './_lib/http-security.js';
import { getAuthorizedPaymentOrder } from './_lib/payment-orders.js';
import { paymentConfiguration } from './_lib/payment-config.js';
import { bookingOpenFor } from './_lib/site-settings.js';

function respond(payload, status = 200) {
  const response = jsonResponse(payload, status);
  response.headers.set('Cache-Control', 'no-store, max-age=0');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

/** Order capability permits status only; customer details and Stripe secrets are never returned. */
export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET' } });
  const limited = await enforceRateLimit(request, { route: 'payment-status', limit: 90, windowSec: 60 });
  if (limited) return limited;
  const params = new URL(request.url).searchParams;
  try {
    const order = await getAuthorizedPaymentOrder(env, params.get('order'), params.get('token'));
    if (!order) return respond({ success: false, message: 'Payment status is unavailable' }, 403);
    const expired =
      order.paymentStatus === 'pending' &&
      (Date.parse(order.expiresAt) <= Date.now() ||
        (!order.sessionId && Date.parse(order.expiresAt) - Date.now() < 30 * 60 * 1000));
    const paymentStatus = expired ? 'expired' : order.paymentStatus;
    const config = paymentConfiguration(env);
    const canResume =
      paymentStatus === 'pending' && config.enabled && config.mode === order.mode && (await bookingOpenFor(env));
    const bookingStatus =
      order.bookingStatus === 'confirmed'
        ? 'confirmed'
        : order.paymentStatus === 'paid' && order.fulfillmentStatus === 'completed'
          ? 'requested'
          : 'pending';
    return respond({
      success: true,
      paymentStatus,
      bookingStatus,
      amountCents: order.amount,
      currency: order.currency,
      ...(paymentStatus === 'pending' && !canResume ? { checkoutPaused: true } : {}),
      ...(canResume && order.url ? { checkoutUrl: order.url } : {}),
      ...(canResume && !order.url ? { retryable: true } : {}),
    });
  } catch {
    console.error(JSON.stringify({ event: 'payment_status_unavailable' }));
    return respond({ success: false, message: 'Payment status is temporarily unavailable' }, 503);
  }
}

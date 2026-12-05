import bookingStatus from '../../config/booking-status.json' with { type: 'json' };
import { applyApiResponseHeaders } from './http-security.js';

export const bookingIsOpen = bookingStatus.open === true;

export function bookingClosedResponse(origin) {
  return applyApiResponseHeaders(
    Response.json(
      { success: false, code: 'booking_closed', message: 'Online booking is currently unavailable.' },
      { status: 503 }
    ),
    origin
  );
}

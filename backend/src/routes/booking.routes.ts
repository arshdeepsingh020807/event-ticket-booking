import { Router, type RequestHandler } from 'express';
import { bookingHandlers } from '../controllers/booking-controller.js';
import { requireAuth } from '../middleware/auth.js';
import type { BookingService } from '../services/booking-service.js';

/** Seat holds, booking confirmation and tickets; every route requires a signed-in user. */
export function bookingRoutes(bookings: BookingService, holdLimit: RequestHandler) {
  const h = bookingHandlers(bookings);
  const router = Router();
  router.post('/holds', requireAuth, holdLimit, h.hold);
  router.get('/holds/:id', requireAuth, h.getHold);
  router.delete('/holds/:id', requireAuth, h.releaseHold);
  router.post('/bookings', requireAuth, h.confirm);
  router.get('/bookings', requireAuth, h.list);
  router.get('/bookings/:reference', requireAuth, h.get);
  router.post('/bookings/:reference/cancel', requireAuth, h.cancel);
  router.get('/bookings/:reference/ticket.pdf', requireAuth, h.ticket);
  router.get('/bookings/:reference/qr.svg', requireAuth, h.qr);
  return router;
}

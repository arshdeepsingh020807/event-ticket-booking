import type { Request, Response } from 'express';
import { bookingListQuery, confirmBody, holdBody } from '@houseful/shared';
import type { BookingService } from '../services/booking-service.js';
import { qrSvg, ticketPdf } from '../services/ticket-service.js';
import { holdParam, param, referenceParam } from '../validators/params.js';
import { actor, pageMeta } from './http.js';

export function bookingHandlers(bookings: BookingService) {
  const loadOwned = (req: Request) =>
    bookings.get(actor(req), param(referenceParam, req.params.reference, 'Booking'));
  return {
    hold: async (req: Request, res: Response) => {
      res
        .status(201)
        .json({ data: await bookings.hold(actor(req), holdBody.parse(req.body), req.requestId) });
    },
    getHold: async (req: Request, res: Response) => {
      res.json({ data: await bookings.getHold(actor(req), param(holdParam, req.params.id, 'Hold')) });
    },
    releaseHold: async (req: Request, res: Response) => {
      await bookings.releaseHold(actor(req), param(holdParam, req.params.id, 'Hold'));
      res.status(204).end();
    },
    confirm: async (req: Request, res: Response) => {
      const { booking, replayed } = await bookings.confirm(
        actor(req),
        req.get('idempotency-key'),
        confirmBody.parse(req.body),
        req.requestId,
      );
      if (replayed) res.set('Idempotent-Replayed', 'true');
      res.status(201).json({ data: booking });
    },
    list: async (req: Request, res: Response) => {
      const q = bookingListQuery.parse(req.query);
      const { items, total } = await bookings.list(actor(req), q);
      res.json({ data: items, meta: pageMeta(q.page, q.pageSize, total) });
    },
    get: async (req: Request, res: Response) => {
      res.set('Cache-Control', 'private, no-store').json({ data: await loadOwned(req) });
    },
    cancel: async (req: Request, res: Response) => {
      res.json({
        data: await bookings.cancel(
          actor(req),
          param(referenceParam, req.params.reference, 'Booking'),
          req.requestId,
        ),
      });
    },
    ticket: async (req: Request, res: Response) => {
      const booking = await loadOwned(req);
      res
        .set({
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="houseful-${booking.reference}.pdf"`,
          'Cache-Control': 'private, no-store',
        })
        .send(await ticketPdf(booking));
    },
    qr: async (req: Request, res: Response) => {
      const booking = await loadOwned(req);
      res
        .set({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=3600' })
        .send(await qrSvg(booking));
    },
  };
}

import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  adminBookingQuery,
  adminListQuery,
  bookingListQuery,
  confirmBody,
  eventBody,
  eventListQuery,
  eventUpdateBody,
  holdBody,
  loginBody,
  monitoringQuery,
  profileBody,
  registerBody,
  venueBody,
} from '@houseful/shared';
import type { Env } from '../config/env.js';
import { clearSession, issueSession } from '../middleware/auth.js';
import type { InstanceIdentity } from '../monitoring/instance.js';
import type { MonitoringService } from '../monitoring/monitoring-service.js';
import type { AdminService } from '../services/admin-service.js';
import type { AuthService } from '../services/auth-service.js';
import type { BookingService } from '../services/booking-service.js';
import type { CatalogService } from '../services/catalog-service.js';
import { qrSvg, ticketPdf } from '../services/ticket-service.js';
import { AppError } from '../utils/errors.js';

const idParam = z.coerce.number().int().positive();
const slugParam = z.string().regex(/^[a-z0-9-]{1,160}$/);
const referenceParam = z.string().regex(/^HF[0-9A-Z]{8}$/);
const holdParam = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

const param = <T>(schema: z.ZodType<T>, value: unknown, what: string): T => {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError('NOT_FOUND', `${what} not found`);
  return parsed.data;
};

const pageMeta = (page: number, pageSize: number, total: number) => ({
  page,
  pageSize,
  total,
  totalPages: Math.max(1, Math.ceil(total / pageSize)),
});

/** Only call after requireAuth. */
const actor = (req: Request) => {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in to continue');
  return req.user;
};

export function authHandlers(env: Env, auth: AuthService) {
  return {
    register: async (req: Request, res: Response) => {
      const user = await auth.register(registerBody.parse(req.body));
      issueSession(res, env, user);
      res.status(201).json({ data: user });
    },
    login: async (req: Request, res: Response) => {
      const user = await auth.login(loginBody.parse(req.body));
      issueSession(res, env, user);
      res.json({ data: user });
    },
    logout: (_req: Request, res: Response) => {
      clearSession(res, env);
      res.status(204).end();
    },
    /** Like /me but answers guests with null instead of 401, so the SPA can check the session without an error. */
    session: async (req: Request, res: Response) => {
      res
        .set('Cache-Control', 'private, no-store')
        .json({ data: req.user ? await auth.me(req.user.id).catch(() => null) : null });
    },
    me: async (req: Request, res: Response) => {
      res.json({ data: await auth.me(actor(req).id) });
    },
    updateProfile: async (req: Request, res: Response) => {
      const user = await auth.updateProfile(actor(req).id, profileBody.parse(req.body));
      issueSession(res, env, user);
      res.json({ data: user });
    },
  };
}

export function catalogHandlers(catalog: CatalogService) {
  return {
    filters: async (_req: Request, res: Response) => {
      res.set('Cache-Control', 'public, max-age=60').json({ data: await catalog.filters() });
    },
    list: async (req: Request, res: Response) => {
      const q = eventListQuery.parse(req.query);
      const { items, total } = await catalog.listEvents(q);
      res
        .set('Cache-Control', 'public, max-age=5')
        .json({ data: items, meta: pageMeta(q.page, q.pageSize, total) });
    },
    detail: async (req: Request, res: Response) => {
      res
        .set('Cache-Control', 'public, max-age=5')
        .json({ data: await catalog.event(param(slugParam, req.params.slug, 'Event')) });
    },
    seatMap: async (req: Request, res: Response) => {
      res
        .set('Cache-Control', 'public, max-age=30')
        .json({ data: await catalog.seatMap(param(idParam, req.params.id, 'Event')) });
    },
    /** Polled every few seconds; Express adds an ETag so unchanged responses come back as 304 without a body. */
    availability: async (req: Request, res: Response) => {
      const data = await catalog.availability(param(idParam, req.params.id, 'Event'), req.user?.id ?? null);
      res.set('Cache-Control', 'private, no-cache').json({ data });
    },
  };
}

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

export function adminHandlers(
  admin: AdminService,
  catalog: CatalogService,
  monitoring: MonitoringService,
  identity: InstanceIdentity,
) {
  return {
    overview: async (_req: Request, res: Response) => {
      res.json({ data: await admin.overview() });
    },
    venues: async (_req: Request, res: Response) => {
      res.json({ data: await admin.venues() });
    },
    createVenue: async (req: Request, res: Response) => {
      res
        .status(201)
        .json({ data: await admin.createVenue(actor(req).id, venueBody.parse(req.body), req.requestId) });
    },
    event: async (req: Request, res: Response) => {
      res
        .set('Cache-Control', 'private, no-store')
        .json({ data: await admin.event(param(slugParam, req.params.slug, 'Event')) });
    },
    createEvent: async (req: Request, res: Response) => {
      const event = await admin.createEvent(actor(req).id, eventBody.parse(req.body), req.requestId);
      catalog.invalidate();
      res.status(201).json({ data: event });
    },
    updateEvent: async (req: Request, res: Response) => {
      await admin.updateEvent(
        actor(req).id,
        param(idParam, req.params.id, 'Event'),
        eventUpdateBody.parse(req.body),
        req.requestId,
      );
      catalog.invalidate();
      res.status(204).end();
    },
    bookings: async (req: Request, res: Response) => {
      const q = adminBookingQuery.parse(req.query);
      const { items, total } = await admin.bookings(q);
      res.json({ data: items, meta: pageMeta(q.page, q.pageSize, total) });
    },
    failures: async (req: Request, res: Response) => {
      const q = adminListQuery.parse(req.query);
      const { items, total } = await admin.failures(q);
      res.json({ data: items, meta: pageMeta(q.page, q.pageSize, total) });
    },
    notifications: async (req: Request, res: Response) => {
      const q = adminListQuery.parse(req.query);
      const { items, total } = await admin.notifications(q);
      res.json({ data: items, meta: pageMeta(q.page, q.pageSize, total) });
    },
    retryNotification: async (req: Request, res: Response) => {
      await admin.retryNotification(
        actor(req).id,
        param(idParam, req.params.id, 'Notification'),
        req.requestId,
      );
      res.status(204).end();
    },
    monitoring: async (req: Request, res: Response) => {
      const { minutes } = monitoringQuery.parse(req.query);
      res.set('Cache-Control', 'private, no-store').json({ data: await monitoring.overview(minutes) });
    },
    /** Lets an admin see exactly which instance answered; the public header only carries an opaque label. */
    diagnostics: (_req: Request, res: Response) => {
      res.json({
        data: {
          instanceId: identity.instanceId,
          availabilityZone: identity.availabilityZone,
          onEc2: identity.onEc2,
          label: identity.publicLabel,
          uptimeSeconds: Math.round(process.uptime()),
          nodeVersion: process.version,
        },
      });
    },
  };
}

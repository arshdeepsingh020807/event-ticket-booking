import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Env } from '../config/env.js';
import { adminHandlers, authHandlers, bookingHandlers, catalogHandlers } from '../controllers/handlers.js';
import type { Db } from '../db/pool.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import type { createRateLimiters } from '../middleware/rate-limit.js';
import type { InstanceIdentity } from '../monitoring/instance.js';
import type { MonitoringService } from '../monitoring/monitoring-service.js';
import type { AdminService } from '../services/admin-service.js';
import type { AuthService } from '../services/auth-service.js';
import type { BookingService } from '../services/booking-service.js';
import type { CatalogService } from '../services/catalog-service.js';

export interface RouteDeps {
  env: Env;
  db: Db;
  identity: InstanceIdentity;
  limits: ReturnType<typeof createRateLimiters>;
  auth: AuthService;
  catalog: CatalogService;
  bookings: BookingService;
  admin: AdminService;
  monitoring: MonitoringService;
  isDraining: () => boolean;
  openapi: object;
}

export function healthRouter(db: Db, isDraining: () => boolean) {
  const router = Router();
  router.get('/live', (_req, res) => res.json({ status: 'ok' }));
  // The ALB health check: fails while draining so the instance is taken out before it stops.
  router.get('/ready', async (_req: Request, res: Response) => {
    if (isDraining()) return res.status(503).json({ status: 'draining' });
    try {
      await db.query({ sql: 'SELECT 1', timeout: 2000 });
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'database unavailable' });
    }
  });
  return router;
}

export function apiRouter(d: RouteDeps) {
  const router = Router();
  const auth = authHandlers(d.env, d.auth);
  const catalog = catalogHandlers(d.catalog);
  const bookings = bookingHandlers(d.bookings);
  const admin = adminHandlers(d.admin, d.catalog, d.monitoring, d.identity);
  const adminOnly = [requireAuth, requireAdmin(d.db)];

  router.get('/openapi.json', (_req, res) => res.json(d.openapi));

  router.post('/auth/register', d.limits.auth, auth.register);
  router.post('/auth/login', d.limits.auth, auth.login);
  router.post('/auth/logout', auth.logout);
  router.get('/auth/session', auth.session);
  router.get('/auth/me', requireAuth, auth.me);
  router.patch('/auth/me', requireAuth, auth.updateProfile);

  router.get('/filters', catalog.filters);
  router.get('/events', catalog.list);
  router.get('/events/:slug', catalog.detail);
  router.get('/events/:id/seat-map', catalog.seatMap);
  router.get('/events/:id/availability', catalog.availability);

  router.post('/holds', requireAuth, d.limits.holds, bookings.hold);
  router.get('/holds/:id', requireAuth, bookings.getHold);
  router.delete('/holds/:id', requireAuth, bookings.releaseHold);

  router.post('/bookings', requireAuth, bookings.confirm);
  router.get('/bookings', requireAuth, bookings.list);
  router.get('/bookings/:reference', requireAuth, bookings.get);
  router.post('/bookings/:reference/cancel', requireAuth, bookings.cancel);
  router.get('/bookings/:reference/ticket.pdf', requireAuth, bookings.ticket);
  router.get('/bookings/:reference/qr.svg', requireAuth, bookings.qr);

  router.get('/admin/overview', ...adminOnly, admin.overview);
  router.get('/admin/venues', ...adminOnly, admin.venues);
  router.post('/admin/venues', ...adminOnly, admin.createVenue);
  router.get('/admin/events/:slug', ...adminOnly, admin.event);
  router.post('/admin/events', ...adminOnly, admin.createEvent);
  router.patch('/admin/events/:id', ...adminOnly, admin.updateEvent);
  router.get('/admin/bookings', ...adminOnly, admin.bookings);
  router.get('/admin/failures', ...adminOnly, admin.failures);
  router.get('/admin/notifications', ...adminOnly, admin.notifications);
  router.post('/admin/notifications/:id/retry', ...adminOnly, admin.retryNotification);
  router.get('/admin/monitoring', ...adminOnly, admin.monitoring);
  router.get('/admin/diagnostics', ...adminOnly, admin.diagnostics);

  if (d.env.ENABLE_TEST_ROUTES) router.use('/test', testRouter(d.db));
  return router;
}

/** Test-only controls (refused in production by config validation) for end-to-end tests of expiry paths. */
function testRouter(db: Db) {
  const router = Router();
  router.post('/expire-holds', async (req: Request, res: Response) => {
    const { eventId } = z.object({ eventId: z.number().int().positive() }).parse(req.body);
    await db.query(
      `UPDATE event_seats es JOIN seat_holds h ON h.id = es.hold_id
       SET es.held_until = NOW(6) - INTERVAL 1 SECOND, h.expires_at = NOW(6) - INTERVAL 1 SECOND
       WHERE es.event_id = ? AND es.status = 'HELD' AND h.status = 'ACTIVE'`,
      [eventId],
    );
    res.status(204).end();
  });
  return router;
}

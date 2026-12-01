import { Router } from 'express';
import type { Env } from '../config/env.js';
import type { Db } from '../db/pool.js';
import type { createRateLimiters } from '../middleware/rate-limit.js';
import type { InstanceIdentity } from '../monitoring/instance.js';
import type { MonitoringService } from '../monitoring/monitoring-service.js';
import type { AdminService } from '../services/admin-service.js';
import type { AuthService } from '../services/auth-service.js';
import type { BookingService } from '../services/booking-service.js';
import type { CatalogService } from '../services/catalog-service.js';
import { adminRoutes } from './admin.routes.js';
import { authRoutes } from './auth.routes.js';
import { bookingRoutes } from './booking.routes.js';
import { catalogRoutes } from './catalog.routes.js';
import { testRoutes } from './test.routes.js';

export { healthRoutes } from './health.routes.js';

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
  openapi: object;
}

/** Everything under /api except health checks, which are mounted before logging and rate limiting. */
export function apiRoutes(d: RouteDeps) {
  const router = Router();
  router.get('/openapi.json', (_req, res) => res.json(d.openapi));
  router.use('/auth', authRoutes(d.env, d.auth, d.limits.auth));
  router.use(catalogRoutes(d.catalog));
  router.use('/admin', adminRoutes(d.db, d.admin, d.catalog, d.monitoring, d.identity));
  if (d.env.ENABLE_TEST_ROUTES) router.use('/test', testRoutes(d.db));
  router.use(bookingRoutes(d.bookings, d.limits.holds));
  return router;
}

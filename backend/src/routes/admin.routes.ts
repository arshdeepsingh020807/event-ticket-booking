import { Router } from 'express';
import { adminHandlers } from '../controllers/admin-controller.js';
import type { Db } from '../db/pool.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import type { InstanceIdentity } from '../monitoring/instance.js';
import type { MonitoringService } from '../monitoring/monitoring-service.js';
import type { AdminService } from '../services/admin-service.js';
import type { CatalogService } from '../services/catalog-service.js';

/** Admin and monitoring endpoints; the role is re-checked in the database on every request. */
export function adminRoutes(
  db: Db,
  admin: AdminService,
  catalog: CatalogService,
  monitoring: MonitoringService,
  identity: InstanceIdentity,
) {
  const h = adminHandlers(admin, catalog, monitoring, identity);
  const router = Router();
  router.use(requireAuth, requireAdmin(db));
  router.get('/overview', h.overview);
  router.get('/venues', h.venues);
  router.post('/venues', h.createVenue);
  router.get('/events/:slug', h.event);
  router.post('/events', h.createEvent);
  router.patch('/events/:id', h.updateEvent);
  router.get('/bookings', h.bookings);
  router.get('/failures', h.failures);
  router.get('/notifications', h.notifications);
  router.post('/notifications/:id/retry', h.retryNotification);
  router.get('/monitoring', h.monitoring);
  router.get('/diagnostics', h.diagnostics);
  return router;
}

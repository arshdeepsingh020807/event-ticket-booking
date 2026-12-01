import { Router } from 'express';
import { catalogHandlers } from '../controllers/catalog-controller.js';
import type { CatalogService } from '../services/catalog-service.js';

/** Public, read-only catalogue endpoints. */
export function catalogRoutes(catalog: CatalogService) {
  const h = catalogHandlers(catalog);
  const router = Router();
  router.get('/filters', h.filters);
  router.get('/events', h.list);
  router.get('/events/:slug', h.detail);
  router.get('/events/:id/seat-map', h.seatMap);
  router.get('/events/:id/availability', h.availability);
  return router;
}

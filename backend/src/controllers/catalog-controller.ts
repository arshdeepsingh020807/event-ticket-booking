import type { Request, Response } from 'express';
import { eventListQuery } from '@houseful/shared';
import type { CatalogService } from '../services/catalog-service.js';
import { idParam, param, slugParam } from '../validators/params.js';
import { pageMeta } from './http.js';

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

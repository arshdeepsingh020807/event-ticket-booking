import type { Request, Response } from 'express';
import {
  adminBookingQuery,
  adminListQuery,
  eventBody,
  eventUpdateBody,
  monitoringQuery,
  venueBody,
} from '@houseful/shared';
import type { InstanceIdentity } from '../monitoring/instance.js';
import type { MonitoringService } from '../monitoring/monitoring-service.js';
import type { AdminService } from '../services/admin-service.js';
import type { CatalogService } from '../services/catalog-service.js';
import { idParam, param, slugParam } from '../validators/params.js';
import { actor, pageMeta } from './http.js';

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

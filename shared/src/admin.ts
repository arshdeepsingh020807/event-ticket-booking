import { z } from 'zod';
import {
  bookingStatuses,
  eventStatuses,
  notificationStatuses,
  sectionGeometry,
  stageGeometry,
  venueKinds,
} from './contract.js';

const inventory = { booked: z.number(), held: z.number(), available: z.number(), total: z.number() };

export const adminOverview = z.object({
  totals: z.object({ bookings: z.number(), cancelled: z.number(), revenue: z.number(), ...inventory }),
  events: z.array(
    z.object({
      id: z.number(),
      slug: z.string(),
      title: z.string(),
      startsAt: z.string(),
      status: z.enum(eventStatuses),
      revenue: z.number(),
      ...inventory,
    }),
  ),
  failures24h: z.array(
    z.object({ stage: z.enum(['HOLD', 'CONFIRM']), reason: z.string(), count: z.number() }),
  ),
  notifications: z.object({ pending: z.number(), sent: z.number(), failed: z.number() }),
  recentActivity: z.array(
    z.object({
      id: z.number(),
      action: z.string(),
      entityType: z.string(),
      entityId: z.string(),
      actor: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
});

export const adminVenue = z.object({
  id: z.number(),
  name: z.string(),
  city: z.string(),
  address: z.string(),
  kind: z.enum(venueKinds),
  stageLabel: z.string(),
  stage: stageGeometry,
  sections: z.array(
    z.object({
      id: z.number(),
      code: z.string(),
      name: z.string(),
      geometry: sectionGeometry,
      seatCount: z.number(),
      rows: z.array(z.string()),
    }),
  ),
});

export const adminBookingRow = z.object({
  id: z.number(),
  reference: z.string(),
  status: z.enum(bookingStatuses),
  eventTitle: z.string(),
  customerName: z.string(),
  customerEmail: z.string(),
  seats: z.number(),
  total: z.number(),
  createdAt: z.string(),
});

export const failureRow = z.object({
  id: z.number(),
  stage: z.enum(['HOLD', 'CONFIRM']),
  reason: z.string(),
  eventTitle: z.string().nullable(),
  seatCount: z.number(),
  requestId: z.string(),
  createdAt: z.string(),
});

export const notificationRow = z.object({
  id: z.number(),
  bookingReference: z.string(),
  type: z.enum(['BOOKING_CONFIRMED', 'BOOKING_CANCELLED']),
  status: z.enum(notificationStatuses),
  attempts: z.number(),
  lastError: z.string().nullable(),
  providerMessageId: z.string().nullable(),
  createdAt: z.string(),
  sentAt: z.string().nullable(),
});

export const adminListQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(notificationStatuses).optional(),
});

export type AdminOverview = z.infer<typeof adminOverview>;
export type AdminVenue = z.infer<typeof adminVenue>;
export type AdminBookingRow = z.infer<typeof adminBookingRow>;
export type FailureRow = z.infer<typeof failureRow>;
export type NotificationRow = z.infer<typeof notificationRow>;
export type AdminListQuery = z.infer<typeof adminListQuery>;

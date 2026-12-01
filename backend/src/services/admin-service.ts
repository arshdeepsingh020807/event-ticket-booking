import {
  resolveTier,
  type AdminBookingQuery,
  type AdminListQuery,
  type EventBody,
  type EventUpdateBody,
  type VenueBody,
} from '@houseful/shared';
import { isDuplicateKey, withTransaction, type Db } from '../db/pool.js';
import type { AdminRepository } from '../repositories/admin-repository.js';
import type { AuditRepository } from '../repositories/audit-repository.js';
import type { CatalogRepository } from '../repositories/catalog-repository.js';
import { AppError, notFound } from '../utils/errors.js';
import { slugify } from '../utils/ids.js';

/**
 * Resolves a price tier for every seat of the venue. Rules apply in order and later rules win,
 * so "whole section = Silver" followed by "rows A-C = Gold" works as expected.
 */
export function assignTiers(
  seats: { id: number; sectionId: number; row: string }[],
  rules: EventBody['tierRules'],
  tierNames: string[],
): { seatId: number; tierName: string }[] {
  const known = new Set(tierNames);
  for (const rule of rules) {
    if (!known.has(rule.tierName))
      throw new AppError('VALIDATION_FAILED', `Unknown tier "${rule.tierName}" in seating rules`);
  }
  const unassigned: number[] = [];
  const assigned = seats.flatMap((seat) => {
    const tierName = resolveTier(seat.sectionId, seat.row, rules);
    if (!tierName) {
      unassigned.push(seat.id);
      return [];
    }
    return [{ seatId: seat.id, tierName }];
  });
  if (unassigned.length) {
    throw new AppError(
      'VALIDATION_FAILED',
      `${unassigned.length} seats have no price tier. Add a rule for every section.`,
    );
  }
  return assigned;
}

export class AdminService {
  constructor(
    private readonly db: Db,
    private readonly admin: AdminRepository,
    private readonly audit: AuditRepository,
    private readonly catalog: CatalogRepository,
  ) {}

  overview() {
    return this.admin.overview();
  }

  venues() {
    return this.admin.venues();
  }

  async event(slug: string) {
    const event = await this.catalog.eventBySlug(slug, true);
    if (!event) throw notFound('Event');
    return event;
  }

  async createVenue(actorId: number, body: VenueBody, requestId: string) {
    const id = await withTransaction(this.db, async (tx) => {
      const venueId = await this.admin.createVenue(tx, body);
      await this.audit.record(tx, {
        actorId,
        action: 'VENUE_CREATED',
        entityType: 'venue',
        entityId: venueId,
        requestId,
      });
      return venueId;
    });
    return (await this.admin.venues()).find((v) => v.id === id);
  }

  async createEvent(actorId: number, body: EventBody, requestId: string) {
    try {
      const slug = await withTransaction(this.db, async (tx) => {
        const seats = await this.admin.venueSeats(tx, body.venueId);
        if (seats.length === 0) throw new AppError('VALIDATION_FAILED', 'This venue has no seats');
        const seatTiers = assignTiers(
          seats,
          body.tierRules,
          body.tiers.map((t) => t.name),
        );
        const base = `${slugify(body.title)}-${body.startsAt.slice(0, 10)}`;
        let slug = base;
        for (let n = 2; await this.admin.slugExists(tx, slug); n++) slug = `${base}-${n}`;
        const eventId = await this.admin.createEvent(tx, body, slug, seatTiers);
        await this.audit.record(tx, {
          actorId,
          action: 'EVENT_CREATED',
          entityType: 'event',
          entityId: eventId,
          requestId,
        });
        return slug;
      });
      return await this.catalog.eventBySlug(slug, true);
    } catch (err) {
      // A missing category or venue surfaces as a foreign-key violation.
      if ((err as { errno?: number }).errno === 1452)
        throw new AppError('VALIDATION_FAILED', 'Unknown category or venue');
      if (isDuplicateKey(err))
        throw new AppError('VALIDATION_FAILED', 'An event with this title and date already exists');
      throw err;
    }
  }

  async updateEvent(actorId: number, eventId: number, body: EventUpdateBody, requestId: string) {
    if (!(await this.admin.eventExists(eventId))) throw notFound('Event');
    const fields: Record<string, unknown> = {};
    if (body.status !== undefined) fields.status = body.status;
    if (body.isFeatured !== undefined) fields.is_featured = body.isFeatured;
    if (body.isFlashSale !== undefined) fields.is_flash_sale = body.isFlashSale;
    if (body.flashSaleEndsAt !== undefined)
      fields.flash_sale_ends_at = body.flashSaleEndsAt ? new Date(body.flashSaleEndsAt) : null;
    await withTransaction(this.db, async (tx) => {
      const ok = await this.admin.updateEvent(tx, eventId, fields, body.tierPrices ?? []);
      if (!ok) throw new AppError('VALIDATION_FAILED', 'A price tier does not belong to this event');
      await this.audit.record(tx, {
        actorId,
        action: 'EVENT_UPDATED',
        entityType: 'event',
        entityId: eventId,
        details: body,
        requestId,
      });
    });
  }

  bookings(q: AdminBookingQuery) {
    return this.admin.bookings(q);
  }

  failures(q: AdminListQuery) {
    return this.admin.failures(q);
  }

  notifications(q: AdminListQuery) {
    return this.admin.notifications(q);
  }

  async retryNotification(actorId: number, id: number, requestId: string) {
    if (!(await this.admin.retryNotification(id)))
      throw new AppError('NOT_FOUND', 'No failed notification with that id');
    await this.audit.record(this.db, {
      actorId,
      action: 'NOTIFICATION_RETRIED',
      entityType: 'notification',
      entityId: id,
      requestId,
    });
  }
}

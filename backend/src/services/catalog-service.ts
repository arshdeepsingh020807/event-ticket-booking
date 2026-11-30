import type { Category, EventDetail, EventListQuery, EventSummary, SeatMap } from '@houseful/shared';
import type { CatalogRepository } from '../repositories/catalog-repository.js';
import { notFound } from '../utils/errors.js';
import { TtlCache } from '../utils/ttl-cache.js';

/**
 * Listings tolerate being a few seconds stale (availability badges only), so they are micro-cached per instance.
 * Seat availability, holds and bookings always read the database directly.
 */
export class CatalogService {
  private readonly lists = new TtlCache<{ items: EventSummary[]; total: number }>(5_000);
  private readonly details = new TtlCache<EventDetail | null>(5_000);
  private readonly maps = new TtlCache<SeatMap | null>(30_000, 100);
  private readonly meta = new TtlCache<{ categories: Category[]; cities: string[] }>(30_000, 2);

  constructor(private readonly catalog: CatalogRepository) {}

  listEvents(q: EventListQuery) {
    return this.lists.get(JSON.stringify(q), () => this.catalog.listEvents(q));
  }

  filters() {
    return this.meta.get('filters', async () => ({
      categories: await this.catalog.categories(),
      cities: await this.catalog.cities(),
    }));
  }

  async event(slug: string): Promise<EventDetail> {
    const event = await this.details.get(slug, () => this.catalog.eventBySlug(slug));
    if (!event) throw notFound('Event');
    return event;
  }

  async seatMap(eventId: number): Promise<SeatMap> {
    const map = await this.maps.get(String(eventId), () => this.catalog.seatMap(eventId));
    if (!map) throw notFound('Event');
    return map;
  }

  availability(eventId: number, userId: number | null) {
    return this.catalog.availability(eventId, userId);
  }

  /** Called after admin edits so the editing instance shows changes immediately; others catch up within the TTL. */
  invalidate() {
    this.lists.clear();
    this.details.clear();
    this.maps.clear();
    this.meta.clear();
  }
}

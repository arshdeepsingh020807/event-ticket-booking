import {
  labelWidth,
  sectionLabelPoint,
  sectionOutline,
  type Availability,
  type Category,
  type EventDetail,
  type EventListQuery,
  type EventSummary,
  type PriceTier,
  type SeatMap,
  type SectionGeometry,
} from '@houseful/shared';
import type { Db, Row } from '../db/pool.js';

/** A held seat whose hold has lapsed counts as free: the database clock decides, not a cleanup job. */
export const SEAT_IS_FREE = "(es.status = 'AVAILABLE' OR (es.status = 'HELD' AND es.held_until <= NOW(6)))";

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const IST_OFFSET = '+05:30';

/** Turns free text into a safe MySQL boolean-mode query: every word must match, as a prefix. */
export function fulltextQuery(q: string): string | null {
  const words =
    q
      .toLowerCase()
      .match(/[\p{L}\p{N}]{2,}/gu)
      ?.slice(0, 8) ?? [];
  return words.length ? words.map((w) => `+${w}*`).join(' ') : null;
}

const likeEscape = (v: string) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;

const SUMMARY_COLUMNS = `
  e.id, e.slug, e.title, e.image_key, e.starts_at, e.status, e.is_featured, e.is_flash_sale, e.flash_sale_ends_at,
  c.slug AS category_slug, c.name AS category_name, v.name AS venue_name, v.city`;

function toSummary(r: Row, inv: Row | undefined): EventSummary {
  return {
    id: r.id as number,
    slug: r.slug as string,
    title: r.title as string,
    category: { slug: r.category_slug as string, name: r.category_name as string },
    venue: { name: r.venue_name as string, city: r.city as string },
    startsAt: iso(r.starts_at as Date) as string,
    imageKey: r.image_key as string,
    status: r.status as EventSummary['status'],
    isFeatured: Boolean(r.is_featured),
    isFlashSale: Boolean(r.is_flash_sale),
    flashSaleEndsAt: iso(r.flash_sale_ends_at as Date | null),
    minPrice: Number(inv?.min_price ?? 0),
    maxPrice: Number(inv?.max_price ?? 0),
    seatsAvailable: Number(inv?.available ?? 0),
    seatsTotal: Number(inv?.total ?? 0),
  };
}

export class CatalogRepository {
  constructor(private readonly db: Db) {}

  async categories(): Promise<Category[]> {
    const [rows] = await this.db.query<Row[]>(
      `SELECT c.id, c.slug, c.name, COUNT(e.id) AS event_count
       FROM categories c
       LEFT JOIN events e ON e.category_id = c.id AND e.status IN ('ON_SALE', 'SOLD_OUT') AND e.starts_at > NOW(6)
       GROUP BY c.id ORDER BY c.sort_order, c.name`,
    );
    return rows.map((r) => ({
      id: r.id as number,
      slug: r.slug as string,
      name: r.name as string,
      eventCount: Number(r.event_count),
    }));
  }

  async cities(): Promise<string[]> {
    const [rows] = await this.db.query<Row[]>(
      `SELECT DISTINCT v.city FROM venues v JOIN events e ON e.venue_id = v.id
       WHERE e.status IN ('ON_SALE', 'SOLD_OUT') AND e.starts_at > NOW(6) ORDER BY v.city`,
    );
    return rows.map((r) => r.city as string);
  }

  private async inventory(eventIds: number[]): Promise<Map<number, Row>> {
    if (eventIds.length === 0) return new Map();
    const [rows] = await this.db.query<Row[]>(
      `SELECT es.event_id, MIN(pt.price_paise) AS min_price, MAX(pt.price_paise) AS max_price,
              SUM(${SEAT_IS_FREE}) AS available, COUNT(*) AS total
       FROM event_seats es JOIN price_tiers pt ON pt.id = es.price_tier_id
       WHERE es.event_id IN (?) GROUP BY es.event_id`,
      [eventIds],
    );
    return new Map(rows.map((r) => [r.event_id as number, r]));
  }

  async listEvents(q: EventListQuery): Promise<{ items: EventSummary[]; total: number }> {
    const where = ["e.status IN ('ON_SALE', 'SOLD_OUT')", 'e.starts_at > NOW(6)'];
    const params: unknown[] = [];
    let relevance: string | null = null;
    const relevanceParams: unknown[] = [];

    if (q.q) {
      const ft = fulltextQuery(q.q);
      const like = likeEscape(q.q);
      where.push(
        `(${ft ? 'MATCH(e.title, e.organiser, e.description) AGAINST (? IN BOOLEAN MODE) OR ' : ''}e.title LIKE ? OR v.name LIKE ? OR v.city LIKE ? OR c.name LIKE ?)`,
      );
      if (ft) params.push(ft);
      params.push(like, like, like, like);
      if (ft) {
        relevance =
          '(MATCH(e.title, e.organiser, e.description) AGAINST (? IN BOOLEAN MODE) + (e.title LIKE ?) * 5)';
        relevanceParams.push(ft, like);
      }
    }
    const add = (sql: string, ...values: unknown[]) => {
      where.push(sql);
      params.push(...values);
    };
    if (q.category) add('c.slug = ?', q.category);
    if (q.city) add('v.city = ?', q.city);
    if (q.from) add('e.starts_at >= ?', new Date(`${q.from}T00:00:00${IST_OFFSET}`));
    if (q.to) add('e.starts_at < ? + INTERVAL 1 DAY', new Date(`${q.to}T00:00:00${IST_OFFSET}`));
    if (q.flashSale !== undefined) add('e.is_flash_sale = ?', q.flashSale);
    if (q.featured !== undefined) add('e.is_featured = ?', q.featured);
    if (q.minPrice !== undefined || q.maxPrice !== undefined) {
      add(
        'EXISTS (SELECT 1 FROM price_tiers p WHERE p.event_id = e.id AND p.price_paise BETWEEN ? AND ?)',
        (q.minPrice ?? 0) * 100,
        (q.maxPrice ?? 100_000) * 100,
      );
    }

    const minPrice = '(SELECT MIN(p.price_paise) FROM price_tiers p WHERE p.event_id = e.id)';
    const order = {
      // A bare literal in ORDER BY would be read as a column position, so relevance is only added when it exists.
      relevance: `${relevance ? `${relevance} DESC, ` : ''}e.is_featured DESC, e.is_flash_sale DESC, e.starts_at ASC`,
      date: 'e.starts_at ASC',
      price_asc: `${minPrice} ASC, e.starts_at ASC`,
      price_desc: `${minPrice} DESC, e.starts_at ASC`,
    }[q.sort];
    const from = 'FROM events e JOIN categories c ON c.id = e.category_id JOIN venues v ON v.id = e.venue_id';
    const whereSql = where.join(' AND ');

    const [[count]] = await this.db.query<Row[]>(
      `SELECT COUNT(*) AS total ${from} WHERE ${whereSql}`,
      params,
    );
    const [rows] = await this.db.query<Row[]>(
      `SELECT ${SUMMARY_COLUMNS} ${from} WHERE ${whereSql} ORDER BY ${order}, e.id LIMIT ? OFFSET ?`,
      [...params, ...(q.sort === 'relevance' ? relevanceParams : []), q.pageSize, (q.page - 1) * q.pageSize],
    );
    const inv = await this.inventory(rows.map((r) => r.id as number));
    return {
      items: rows.map((r) => toSummary(r, inv.get(r.id as number))),
      total: Number(count?.total ?? 0),
    };
  }

  async eventBySlug(slug: string, includeDrafts = false): Promise<EventDetail | null> {
    const [[r]] = await this.db.query<Row[]>(
      `SELECT ${SUMMARY_COLUMNS}, e.description, e.organiser, e.ends_at, e.sale_starts_at,
              v.id AS venue_id, v.address, v.kind
       FROM events e JOIN categories c ON c.id = e.category_id JOIN venues v ON v.id = e.venue_id
       WHERE e.slug = ? ${includeDrafts ? '' : "AND e.status <> 'DRAFT'"}`,
      [slug],
    );
    if (!r) return null;
    const tiers = await this.tiers(r.id as number);
    const inv = await this.inventory([r.id as number]);
    const summary = toSummary(r, inv.get(r.id as number));
    return {
      ...summary,
      description: r.description as string,
      organiser: r.organiser as string,
      endsAt: iso(r.ends_at as Date) as string,
      saleStartsAt: iso(r.sale_starts_at as Date) as string,
      venue: {
        id: r.venue_id as number,
        name: r.venue_name as string,
        city: r.city as string,
        address: r.address as string,
        kind: r.kind as EventDetail['venue']['kind'],
      },
      tiers,
    };
  }

  async tiers(eventId: number): Promise<PriceTier[]> {
    const [rows] = await this.db.query<Row[]>(
      `SELECT pt.id, pt.name, pt.price_paise, pt.color,
              COALESCE(SUM(${SEAT_IS_FREE}), 0) AS available, COUNT(es.id) AS total
       FROM price_tiers pt LEFT JOIN event_seats es ON es.price_tier_id = pt.id
       WHERE pt.event_id = ? GROUP BY pt.id ORDER BY pt.sort_order, pt.price_paise DESC`,
      [eventId],
    );
    return rows.map((t) => ({
      id: t.id as number,
      name: t.name as string,
      price: t.price_paise as number,
      color: t.color as string,
      available: Number(t.available),
      total: Number(t.total),
    }));
  }

  async seatMap(eventId: number): Promise<SeatMap | null> {
    const [[venue]] = await this.db.query<Row[]>(
      `SELECT v.id, v.name, v.kind, v.stage_label, v.stage_geometry FROM events e JOIN venues v ON v.id = e.venue_id WHERE e.id = ? AND e.status <> 'DRAFT'`,
      [eventId],
    );
    if (!venue) return null;
    const [sections] = await this.db.query<Row[]>(
      'SELECT id, code, name, geometry FROM sections WHERE venue_id = ? ORDER BY sort_order, id',
      [venue.id],
    );
    const [seats] = await this.db.query<Row[]>(
      `SELECT es.seat_id, s.section_id, s.row_label, s.seat_number, s.x, s.y, es.price_tier_id, s.is_accessible
       FROM event_seats es JOIN seats s ON s.id = es.seat_id WHERE es.event_id = ? ORDER BY es.seat_id`,
      [eventId],
    );
    const tiers = await this.tiers(eventId);
    return {
      venue: {
        id: venue.id as number,
        name: venue.name as string,
        kind: venue.kind as SeatMap['venue']['kind'],
        stageLabel: venue.stage_label as string,
      },
      stage: venue.stage_geometry as SeatMap['stage'],
      sections: sections.map((s) => ({
        id: s.id as number,
        code: s.code as string,
        name: s.name as string,
        outline: sectionOutline(s.geometry as SectionGeometry),
        label: sectionLabelPoint(s.geometry as SectionGeometry, labelWidth(s.name as string)),
      })),
      tiers: tiers.map(({ id, name, price, color }) => ({ id, name, price, color })),
      seats: seats.map((s) => [
        s.seat_id as number,
        s.section_id as number,
        s.row_label as string,
        s.seat_number as number,
        s.x as number,
        s.y as number,
        s.price_tier_id as number,
        Boolean(s.is_accessible),
      ]),
    };
  }

  async availability(eventId: number, userId: number | null): Promise<Availability> {
    const [rows] = await this.db.query<Row[]>(
      `SELECT es.seat_id, es.status, es.hold_id, h.user_id
       FROM event_seats es LEFT JOIN seat_holds h ON h.id = es.hold_id
       WHERE es.event_id = ? AND (es.status = 'BOOKED' OR (es.status = 'HELD' AND es.held_until > NOW(6)))`,
      [eventId],
    );
    const result: Availability = { eventId, held: [], booked: [], mine: [], myHoldId: null };
    for (const r of rows) {
      if (r.status === 'BOOKED') result.booked.push(r.seat_id as number);
      else if (userId !== null && r.user_id === userId) {
        result.mine.push(r.seat_id as number);
        result.myHoldId = r.hold_id as string;
      } else result.held.push(r.seat_id as number);
    }
    return result;
  }

  async eventIdBySlug(slug: string): Promise<number | null> {
    const [[r]] = await this.db.query<Row[]>("SELECT id FROM events WHERE slug = ? AND status <> 'DRAFT'", [
      slug,
    ]);
    return (r?.id as number | undefined) ?? null;
  }
}

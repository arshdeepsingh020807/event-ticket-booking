import type { ResultSetHeader } from 'mysql2';
import {
  generateSeats,
  type AdminBookingQuery,
  type AdminBookingRow,
  type AdminListQuery,
  type AdminOverview,
  type AdminVenue,
  type EventBody,
  type FailureRow,
  type NotificationRow,
  type SectionGeometry,
  type VenueBody,
} from '@houseful/shared';
import type { Db, Row, Tx } from '../db/pool.js';
import { SEAT_IS_FREE } from './catalog-repository.js';

const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : null);

export class AdminRepository {
  constructor(private readonly db: Db) {}

  async overview(): Promise<AdminOverview> {
    const [events] = await this.db.query<Row[]>(
      `SELECT e.id, e.slug, e.title, e.starts_at, e.status,
              COALESCE(SUM(es.status = 'BOOKED'), 0) AS booked,
              COALESCE(SUM(es.status = 'HELD' AND es.held_until > NOW(6)), 0) AS held,
              COALESCE(SUM(${SEAT_IS_FREE}), 0) AS available,
              COUNT(es.id) AS total,
              (SELECT COALESCE(SUM(b.total_paise), 0) FROM bookings b WHERE b.event_id = e.id AND b.status = 'CONFIRMED') AS revenue
       FROM events e LEFT JOIN event_seats es ON es.event_id = e.id
       GROUP BY e.id ORDER BY e.starts_at`,
    );
    const [[bookings]] = await this.db.query<Row[]>(
      `SELECT SUM(status = 'CONFIRMED') AS confirmed, SUM(status = 'CANCELLED') AS cancelled,
              COALESCE(SUM(IF(status = 'CONFIRMED', total_paise, 0)), 0) AS revenue FROM bookings`,
    );
    const [failures] = await this.db.query<Row[]>(
      `SELECT stage, reason, COUNT(*) AS count FROM booking_failures WHERE created_at >= NOW(6) - INTERVAL 1 DAY
       GROUP BY stage, reason ORDER BY count DESC`,
    );
    const [notes] = await this.db.query<Row[]>(
      'SELECT status, COUNT(*) AS count FROM notification_outbox GROUP BY status',
    );
    const [activity] = await this.db.query<Row[]>(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.created_at, u.name AS actor
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id ORDER BY a.id DESC LIMIT 20`,
    );
    const mapped = events.map((e) => ({
      id: e.id as number,
      slug: e.slug as string,
      title: e.title as string,
      startsAt: iso(e.starts_at) as string,
      status: e.status as AdminOverview['events'][number]['status'],
      booked: Number(e.booked),
      held: Number(e.held),
      available: Number(e.available),
      total: Number(e.total),
      revenue: Number(e.revenue),
    }));
    const sum = (k: 'booked' | 'held' | 'available' | 'total') => mapped.reduce((acc, e) => acc + e[k], 0);
    const noteCount = (s: string) => Number(notes.find((n) => n.status === s)?.count ?? 0);
    return {
      totals: {
        bookings: Number(bookings?.confirmed ?? 0),
        cancelled: Number(bookings?.cancelled ?? 0),
        revenue: Number(bookings?.revenue ?? 0),
        booked: sum('booked'),
        held: sum('held'),
        available: sum('available'),
        total: sum('total'),
      },
      events: mapped,
      failures24h: failures.map((f) => ({
        stage: f.stage as 'HOLD' | 'CONFIRM',
        reason: f.reason as string,
        count: Number(f.count),
      })),
      notifications: { pending: noteCount('PENDING'), sent: noteCount('SENT'), failed: noteCount('FAILED') },
      recentActivity: activity.map((a) => ({
        id: a.id as number,
        action: a.action as string,
        entityType: a.entity_type as string,
        entityId: a.entity_id as string,
        actor: (a.actor as string | null) ?? null,
        createdAt: iso(a.created_at) as string,
      })),
    };
  }

  async venues(): Promise<AdminVenue[]> {
    const [venues] = await this.db.query<Row[]>('SELECT * FROM venues ORDER BY name');
    const [sections] = await this.db.query<Row[]>(
      `SELECT s.id, s.venue_id, s.code, s.name, s.geometry, COUNT(st.id) AS seat_count,
              GROUP_CONCAT(DISTINCT st.row_label ORDER BY LENGTH(st.row_label), st.row_label) AS row_labels
       FROM sections s LEFT JOIN seats st ON st.section_id = s.id GROUP BY s.id ORDER BY s.sort_order, s.id`,
    );
    return venues.map((v) => ({
      id: v.id as number,
      name: v.name as string,
      city: v.city as string,
      address: v.address as string,
      kind: v.kind as AdminVenue['kind'],
      stageLabel: v.stage_label as string,
      stage: v.stage_geometry as AdminVenue['stage'],
      sections: sections
        .filter((s) => s.venue_id === v.id)
        .map((s) => ({
          id: s.id as number,
          code: s.code as string,
          name: s.name as string,
          geometry: s.geometry as SectionGeometry,
          seatCount: Number(s.seat_count),
          rows: s.row_labels ? (s.row_labels as string).split(',') : [],
        })),
    }));
  }

  async createVenue(tx: Tx, v: VenueBody): Promise<number> {
    const [venue] = await tx.query<ResultSetHeader>(
      'INSERT INTO venues (name, city, address, kind, stage_label, stage_geometry) VALUES (?, ?, ?, ?, ?, ?)',
      [v.name, v.city, v.address, v.kind, v.stageLabel, JSON.stringify(v.stage)],
    );
    for (const [order, section] of v.sections.entries()) {
      const [s] = await tx.query<ResultSetHeader>(
        'INSERT INTO sections (venue_id, code, name, geometry, sort_order) VALUES (?, ?, ?, ?, ?)',
        [venue.insertId, section.code, section.name, JSON.stringify(section.geometry), order],
      );
      const accessible = new Set(section.accessibleSeats);
      const seats = generateSeats(section.geometry).map((seat) => [
        s.insertId,
        seat.rowLabel,
        seat.seatNumber,
        seat.x,
        seat.y,
        accessible.has(`${seat.rowLabel}-${seat.seatNumber}`),
      ]);
      await tx.query('INSERT INTO seats (section_id, row_label, seat_number, x, y, is_accessible) VALUES ?', [
        seats,
      ]);
    }
    return venue.insertId;
  }

  async venueSeats(tx: Tx, venueId: number) {
    const [rows] = await tx.query<Row[]>(
      'SELECT st.id, st.section_id, st.row_label FROM seats st JOIN sections s ON s.id = st.section_id WHERE s.venue_id = ?',
      [venueId],
    );
    return rows.map((r) => ({
      id: r.id as number,
      sectionId: r.section_id as number,
      row: r.row_label as string,
    }));
  }

  async createEvent(
    tx: Tx,
    e: EventBody,
    slug: string,
    seatTiers: { seatId: number; tierName: string }[],
  ): Promise<number> {
    const [event] = await tx.query<ResultSetHeader>(
      `INSERT INTO events (slug, title, category_id, venue_id, organiser, description, image_key, starts_at, ends_at,
         sale_starts_at, status, is_featured, is_flash_sale, flash_sale_ends_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        slug,
        e.title,
        e.categoryId,
        e.venueId,
        e.organiser,
        e.description,
        e.imageKey,
        new Date(e.startsAt),
        new Date(e.endsAt),
        new Date(e.saleStartsAt),
        e.status,
        e.isFeatured,
        e.isFlashSale,
        e.flashSaleEndsAt ? new Date(e.flashSaleEndsAt) : null,
      ],
    );
    const tierIds = new Map<string, number>();
    for (const [order, tier] of e.tiers.entries()) {
      const [t] = await tx.query<ResultSetHeader>(
        'INSERT INTO price_tiers (event_id, name, price_paise, color, sort_order) VALUES (?, ?, ?, ?, ?)',
        [event.insertId, tier.name, tier.price, tier.color, order],
      );
      tierIds.set(tier.name, t.insertId);
    }
    await tx.query('INSERT INTO event_seats (event_id, seat_id, price_tier_id) VALUES ?', [
      seatTiers.map((s) => [event.insertId, s.seatId, tierIds.get(s.tierName)]),
    ]);
    return event.insertId;
  }

  async slugExists(tx: Tx, slug: string): Promise<boolean> {
    const [[r]] = await tx.query<Row[]>('SELECT 1 AS hit FROM events WHERE slug = ?', [slug]);
    return Boolean(r);
  }

  /** Column names come from AdminService's fixed mapping, never from request input. */
  async updateEvent(
    tx: Tx,
    id: number,
    fields: Record<string, unknown>,
    tierPrices: { tierId: number; price: number }[],
  ) {
    const entries = Object.entries(fields);
    if (entries.length) {
      await tx.query(`UPDATE events SET ${entries.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`, [
        ...entries.map(([, v]) => v),
        id,
      ]);
    }
    for (const t of tierPrices) {
      const [r] = await tx.query<ResultSetHeader>(
        'UPDATE price_tiers SET price_paise = ? WHERE id = ? AND event_id = ?',
        [t.price, t.tierId, id],
      );
      if (r.affectedRows !== 1) return false;
    }
    return true;
  }

  async eventExists(id: number): Promise<boolean> {
    const [[r]] = await this.db.query<Row[]>('SELECT 1 AS hit FROM events WHERE id = ?', [id]);
    return Boolean(r);
  }

  async bookings(q: AdminBookingQuery): Promise<{ items: AdminBookingRow[]; total: number }> {
    const where = ['1 = 1'];
    const params: unknown[] = [];
    if (q.eventId) {
      where.push('b.event_id = ?');
      params.push(q.eventId);
    }
    if (q.status) {
      where.push('b.status = ?');
      params.push(q.status);
    }
    if (q.q) {
      const like = `%${q.q.replace(/[\\%_]/g, '\\$&')}%`;
      where.push('(b.reference LIKE ? OR b.customer_email LIKE ? OR b.customer_name LIKE ?)');
      params.push(like, like, like);
    }
    const base = `FROM bookings b JOIN events e ON e.id = b.event_id WHERE ${where.join(' AND ')}`;
    const [[count]] = await this.db.query<Row[]>(`SELECT COUNT(*) AS total ${base}`, params);
    const [rows] = await this.db.query<Row[]>(
      `SELECT b.id, b.reference, b.status, e.title, b.customer_name, b.customer_email, b.total_paise, b.created_at,
              (SELECT COUNT(*) FROM booking_items bi WHERE bi.booking_id = b.id) AS seats
       ${base} ORDER BY b.id DESC LIMIT ? OFFSET ?`,
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    return {
      total: Number(count?.total ?? 0),
      items: rows.map((r) => ({
        id: r.id as number,
        reference: r.reference as string,
        status: r.status as AdminBookingRow['status'],
        eventTitle: r.title as string,
        customerName: r.customer_name as string,
        customerEmail: r.customer_email as string,
        seats: Number(r.seats),
        total: r.total_paise as number,
        createdAt: iso(r.created_at) as string,
      })),
    };
  }

  async failures(q: AdminListQuery): Promise<{ items: FailureRow[]; total: number }> {
    const [[count]] = await this.db.query<Row[]>('SELECT COUNT(*) AS total FROM booking_failures');
    const [rows] = await this.db.query<Row[]>(
      `SELECT f.*, e.title FROM booking_failures f LEFT JOIN events e ON e.id = f.event_id ORDER BY f.id DESC LIMIT ? OFFSET ?`,
      [q.pageSize, (q.page - 1) * q.pageSize],
    );
    return {
      total: Number(count?.total ?? 0),
      items: rows.map((r) => ({
        id: r.id as number,
        stage: r.stage as FailureRow['stage'],
        reason: r.reason as string,
        eventTitle: (r.title as string | null) ?? null,
        seatCount: r.seat_count as number,
        requestId: r.request_id as string,
        createdAt: iso(r.created_at) as string,
      })),
    };
  }

  async notifications(q: AdminListQuery): Promise<{ items: NotificationRow[]; total: number }> {
    const where = q.status ? 'WHERE o.status = ?' : '';
    const params = q.status ? [q.status] : [];
    const [[count]] = await this.db.query<Row[]>(
      `SELECT COUNT(*) AS total FROM notification_outbox o ${where}`,
      params,
    );
    const [rows] = await this.db.query<Row[]>(
      `SELECT o.*, b.reference FROM notification_outbox o JOIN bookings b ON b.id = o.booking_id ${where} ORDER BY o.id DESC LIMIT ? OFFSET ?`,
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    return {
      total: Number(count?.total ?? 0),
      items: rows.map((r) => ({
        id: r.id as number,
        bookingReference: r.reference as string,
        type: r.type as NotificationRow['type'],
        status: r.status as NotificationRow['status'],
        attempts: r.attempts as number,
        lastError: (r.last_error as string | null) ?? null,
        providerMessageId: (r.provider_message_id as string | null) ?? null,
        createdAt: iso(r.created_at) as string,
        sentAt: iso(r.sent_at),
      })),
    };
  }

  async retryNotification(id: number): Promise<boolean> {
    const [r] = await this.db.query<ResultSetHeader>(
      "UPDATE notification_outbox SET status = 'PENDING', attempts = 0, next_attempt_at = NOW(6) WHERE id = ? AND status = 'FAILED'",
      [id],
    );
    return r.affectedRows === 1;
  }
}

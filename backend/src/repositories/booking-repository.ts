import type { Booking, BookingListQuery } from '@houseful/shared';
import { CANCELLATION_CUTOFF_HOURS, priceBreakdown } from '@houseful/shared';
import type { ResultSetHeader } from 'mysql2';
import type { Db, Row, Tx } from '../db/pool.js';

export interface LockedSeat {
  seatId: number;
  status: 'AVAILABLE' | 'HELD' | 'BOOKED';
  holdId: string | null;
  free: boolean;
  pricePaise: number;
  tierId: number;
}

export interface HoldRow {
  id: string;
  userId: number;
  eventId: number;
  seatCount: number;
  status: 'ACTIVE' | 'CONFIRMED' | 'RELEASED';
  expired: boolean;
  expiresAt: Date;
}

/** All methods taking a Tx must run inside withTransaction; row locks last until it commits. */
export class BookingRepository {
  constructor(private readonly db: Db) {}

  async eventForSale(tx: Tx, eventId: number) {
    const [[e]] = await tx.query<Row[]>(
      `SELECT id, title, status, sale_starts_at <= NOW(6) AS sale_open, starts_at > NOW(6) AS upcoming
       FROM events WHERE id = ?`,
      [eventId],
    );
    return e
      ? {
          status: e.status as string,
          onSale: e.status === 'ON_SALE' && e.sale_open === 1 && e.upcoming === 1,
        }
      : null;
  }

  /** Locks the user's live holds for this event and frees their seats, so a new selection replaces the old one. */
  async releaseActiveHolds(tx: Tx, userId: number, eventId: number) {
    const [holds] = await tx.query<Row[]>(
      "SELECT id FROM seat_holds WHERE user_id = ? AND event_id = ? AND status = 'ACTIVE' FOR UPDATE",
      [userId, eventId],
    );
    if (holds.length === 0) return;
    const ids = holds.map((h) => h.id as string);
    await tx.query(
      "UPDATE event_seats SET status = 'AVAILABLE', hold_id = NULL, held_until = NULL WHERE hold_id IN (?) AND status = 'HELD'",
      [ids],
    );
    await tx.query("UPDATE seat_holds SET status = 'RELEASED' WHERE id IN (?)", [ids]);
  }

  /** Ordered by seat_id so every transaction takes row locks in the same order, which avoids lock cycles. */
  async lockSeats(tx: Tx, eventId: number, seatIds: number[]): Promise<LockedSeat[]> {
    const [rows] = await tx.query<Row[]>(
      `SELECT es.seat_id, es.status, es.hold_id, es.price_tier_id, pt.price_paise,
              (es.status = 'AVAILABLE' OR (es.status = 'HELD' AND es.held_until <= NOW(6))) AS free
       FROM event_seats es JOIN price_tiers pt ON pt.id = es.price_tier_id
       WHERE es.event_id = ? AND es.seat_id IN (?)
       ORDER BY es.seat_id FOR UPDATE OF es`,
      [eventId, seatIds],
    );
    return rows.map((r) => ({
      seatId: r.seat_id as number,
      status: r.status as LockedSeat['status'],
      holdId: r.hold_id as string | null,
      free: r.free === 1,
      pricePaise: r.price_paise as number,
      tierId: r.price_tier_id as number,
    }));
  }

  /** Expiry is computed by MySQL from its own clock and returned, so the API never trusts its local time. */
  async createHold(
    tx: Tx,
    holdId: string,
    userId: number,
    eventId: number,
    seatIds: number[],
    holdSeconds: number,
  ) {
    await tx.query(
      `INSERT INTO seat_holds (id, user_id, event_id, seat_count, expires_at)
       VALUES (?, ?, ?, ?, NOW(6) + INTERVAL ? SECOND)`,
      [holdId, userId, eventId, seatIds.length, holdSeconds],
    );
    const [result] = await tx.query<ResultSetHeader>(
      `UPDATE event_seats es JOIN seat_holds h ON h.id = ?
       SET es.status = 'HELD', es.hold_id = h.id, es.held_until = h.expires_at, es.booking_id = NULL
       WHERE es.event_id = ? AND es.seat_id IN (?)`,
      [holdId, eventId, seatIds],
    );
    if (result.affectedRows !== seatIds.length)
      throw new Error('Hold update touched an unexpected number of seats');
    const [[times]] = await tx.query<Row[]>('SELECT expires_at, NOW(6) AS now FROM seat_holds WHERE id = ?', [
      holdId,
    ]);
    return { expiresAt: times?.expires_at as Date, serverTime: times?.now as Date };
  }

  async lockHold(tx: Tx, holdId: string): Promise<HoldRow | null> {
    const [[h]] = await tx.query<Row[]>(
      `SELECT id, user_id, event_id, seat_count, status, expires_at, expires_at <= NOW(6) AS expired
       FROM seat_holds WHERE id = ? FOR UPDATE`,
      [holdId],
    );
    return h
      ? {
          id: h.id as string,
          userId: h.user_id as number,
          eventId: h.event_id as number,
          seatCount: h.seat_count as number,
          status: h.status as HoldRow['status'],
          expired: h.expired === 1,
          expiresAt: h.expires_at as Date,
        }
      : null;
  }

  /** Only seats still held by this hold and not yet past expiry; anything reclaimed by others is excluded. */
  async lockHeldSeats(tx: Tx, holdId: string) {
    const [rows] = await tx.query<Row[]>(
      `SELECT es.seat_id, es.event_id, es.price_tier_id, pt.price_paise
       FROM event_seats es JOIN price_tiers pt ON pt.id = es.price_tier_id
       WHERE es.hold_id = ? AND es.status = 'HELD' AND es.held_until > NOW(6)
       ORDER BY es.seat_id FOR UPDATE OF es`,
      [holdId],
    );
    return rows.map((r) => ({
      seatId: r.seat_id as number,
      eventId: r.event_id as number,
      tierId: r.price_tier_id as number,
      pricePaise: r.price_paise as number,
    }));
  }

  async holdView(holdId: string, userId: number) {
    const [rows] = await this.db.query<Row[]>(
      `SELECT h.id, h.event_id, h.expires_at, NOW(6) AS now, es.seat_id, pt.price_paise, pt.name AS tier,
              s.row_label, s.seat_number, sec.name AS section,
              e.slug, e.title, e.starts_at, e.image_key, v.name AS venue, v.city
       FROM seat_holds h JOIN event_seats es ON es.hold_id = h.id AND es.status = 'HELD'
       JOIN price_tiers pt ON pt.id = es.price_tier_id
       JOIN seats s ON s.id = es.seat_id JOIN sections sec ON sec.id = s.section_id
       JOIN events e ON e.id = h.event_id JOIN venues v ON v.id = e.venue_id
       WHERE h.id = ? AND h.user_id = ? AND h.status = 'ACTIVE' AND h.expires_at > NOW(6)
       ORDER BY sec.sort_order, s.row_label, s.seat_number`,
      [holdId, userId],
    );
    return rows;
  }

  async insertBooking(
    tx: Tx,
    b: {
      reference: string;
      ticketCode: string;
      userId: number;
      eventId: number;
      holdId: string;
      price: ReturnType<typeof priceBreakdown>;
      customer: { name: string; email: string; phone: string };
      paymentMethod: string;
    },
  ): Promise<number> {
    const [result] = await tx.query<ResultSetHeader>(
      `INSERT INTO bookings (reference, ticket_code, user_id, event_id, hold_id, subtotal_paise, fee_paise, gst_paise,
         total_paise, customer_name, customer_email, customer_phone, payment_method)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        b.reference,
        b.ticketCode,
        b.userId,
        b.eventId,
        b.holdId,
        b.price.subtotal,
        b.price.bookingFee,
        b.price.gst,
        b.price.total,
        b.customer.name,
        b.customer.email,
        b.customer.phone,
        b.paymentMethod,
      ],
    );
    return result.insertId;
  }

  async insertItemsAndMarkBooked(
    tx: Tx,
    bookingId: number,
    holdId: string,
    seats: { seatId: number; eventId: number; tierId: number; pricePaise: number }[],
  ) {
    await tx.query(
      'INSERT INTO booking_items (booking_id, event_id, seat_id, price_tier_id, price_paise) VALUES ?',
      [seats.map((s) => [bookingId, s.eventId, s.seatId, s.tierId, s.pricePaise])],
    );
    const [result] = await tx.query<ResultSetHeader>(
      "UPDATE event_seats SET status = 'BOOKED', booking_id = ?, held_until = NULL WHERE hold_id = ? AND status = 'HELD'",
      [bookingId, holdId],
    );
    if (result.affectedRows !== seats.length) throw new Error('Booked seat count does not match the hold');
    await tx.query("UPDATE seat_holds SET status = 'CONFIRMED' WHERE id = ?", [holdId]);
  }

  async enqueueNotification(
    tx: Tx,
    bookingId: number,
    type: 'BOOKING_CONFIRMED' | 'BOOKING_CANCELLED',
    payload: object,
  ) {
    // The (booking_id, type) unique key guarantees one message per booking event; a duplicate would fail loudly.
    await tx.query('INSERT INTO notification_outbox (booking_id, type, payload) VALUES (?, ?, ?)', [
      bookingId,
      type,
      JSON.stringify(payload),
    ]);
  }

  async lockBookingForCancel(tx: Tx, bookingId: number) {
    const [[b]] = await tx.query<Row[]>(
      `SELECT b.id, b.user_id, b.status, b.reference, b.customer_email, e.title,
              e.starts_at > NOW(6) + INTERVAL ? HOUR AS cancellable
       FROM bookings b JOIN events e ON e.id = b.event_id WHERE b.id = ? FOR UPDATE OF b`,
      [CANCELLATION_CUTOFF_HOURS, bookingId],
    );
    return b;
  }

  async cancel(tx: Tx, bookingId: number) {
    await tx.query("UPDATE bookings SET status = 'CANCELLED', cancelled_at = NOW(6) WHERE id = ?", [
      bookingId,
    ]);
    await tx.query('UPDATE booking_items SET active = NULL WHERE booking_id = ?', [bookingId]);
    await tx.query(
      "UPDATE event_seats SET status = 'AVAILABLE', booking_id = NULL, hold_id = NULL, held_until = NULL WHERE booking_id = ?",
      [bookingId],
    );
  }

  async bookingIdByReference(reference: string, userId: number | null): Promise<number | null> {
    const [[r]] = await this.db.query<Row[]>(
      `SELECT id FROM bookings WHERE reference = ? ${userId === null ? '' : 'AND user_id = ?'}`,
      userId === null ? [reference] : [reference, userId],
    );
    return (r?.id as number | undefined) ?? null;
  }

  async bookingIdByTicketCode(code: string): Promise<number | null> {
    const [[r]] = await this.db.query<Row[]>('SELECT id FROM bookings WHERE ticket_code = ?', [code]);
    return (r?.id as number | undefined) ?? null;
  }

  async findBookings(ids: number[], conn: Db | Tx = this.db): Promise<(Booking & { userId: number })[]> {
    if (ids.length === 0) return [];
    const [rows] = await conn.query<Row[]>(
      `SELECT b.*, e.slug, e.title, e.starts_at, e.image_key, v.name AS venue_name, v.city,
              e.starts_at > NOW(6) + INTERVAL ? HOUR AS before_cutoff,
              (SELECT o.status FROM notification_outbox o WHERE o.booking_id = b.id ORDER BY o.id DESC LIMIT 1) AS notification_status
       FROM bookings b JOIN events e ON e.id = b.event_id JOIN venues v ON v.id = e.venue_id
       WHERE b.id IN (?)`,
      [CANCELLATION_CUTOFF_HOURS, ids],
    );
    const [items] = await conn.query<Row[]>(
      `SELECT bi.booking_id, bi.seat_id, bi.price_paise, s.row_label, s.seat_number, sec.name AS section, pt.name AS tier
       FROM booking_items bi JOIN seats s ON s.id = bi.seat_id JOIN sections sec ON sec.id = s.section_id
       JOIN price_tiers pt ON pt.id = bi.price_tier_id
       WHERE bi.booking_id IN (?) ORDER BY sec.sort_order, s.row_label, s.seat_number`,
      [ids],
    );
    const byId = new Map(rows.map((r) => [r.id as number, r]));
    return ids.flatMap((id) => {
      const b = byId.get(id);
      if (!b) return [];
      return [
        {
          id,
          userId: b.user_id as number,
          reference: b.reference as string,
          status: b.status as Booking['status'],
          ticketCode: b.ticket_code as string,
          event: {
            id: b.event_id as number,
            slug: b.slug as string,
            title: b.title as string,
            startsAt: (b.starts_at as Date).toISOString(),
            imageKey: b.image_key as string,
            venue: b.venue_name as string,
            city: b.city as string,
          },
          seats: items
            .filter((i) => i.booking_id === id)
            .map((i) => ({
              seatId: i.seat_id as number,
              section: i.section as string,
              row: i.row_label as string,
              number: i.seat_number as number,
              tier: i.tier as string,
              price: i.price_paise as number,
            })),
          price: {
            subtotal: b.subtotal_paise as number,
            bookingFee: b.fee_paise as number,
            gst: b.gst_paise as number,
            total: b.total_paise as number,
          },
          customer: {
            name: b.customer_name as string,
            email: b.customer_email as string,
            phone: b.customer_phone as string,
          },
          paymentMethod: b.payment_method as Booking['paymentMethod'],
          notificationStatus: (b.notification_status as Booking['notificationStatus']) ?? null,
          createdAt: (b.created_at as Date).toISOString(),
          cancelledAt: b.cancelled_at ? (b.cancelled_at as Date).toISOString() : null,
          cancellable: b.status === 'CONFIRMED' && b.before_cutoff === 1,
        },
      ];
    });
  }

  async listForUser(userId: number, q: BookingListQuery) {
    const scope = {
      upcoming: "b.status = 'CONFIRMED' AND e.starts_at > NOW(6)",
      past: "b.status = 'CONFIRMED' AND e.starts_at <= NOW(6)",
      cancelled: "b.status = 'CANCELLED'",
    }[q.scope];
    const order = q.scope === 'upcoming' ? 'e.starts_at ASC' : 'b.created_at DESC';
    const base = `FROM bookings b JOIN events e ON e.id = b.event_id WHERE b.user_id = ? AND ${scope}`;
    const [[count]] = await this.db.query<Row[]>(`SELECT COUNT(*) AS total ${base}`, [userId]);
    const [rows] = await this.db.query<Row[]>(
      `SELECT b.id ${base} ORDER BY ${order}, b.id DESC LIMIT ? OFFSET ?`,
      [userId, q.pageSize, (q.page - 1) * q.pageSize],
    );
    return { ids: rows.map((r) => r.id as number), total: Number(count?.total ?? 0) };
  }
}

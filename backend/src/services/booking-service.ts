import {
  priceBreakdown,
  type Booking,
  type BookingListQuery,
  type ConfirmBody,
  type Hold,
  type HoldBody,
} from '@houseful/shared';
import type { Env } from '../config/env.js';
import { isDuplicateKey, withTransaction, type Db, type Row } from '../db/pool.js';
import type { AuditRepository } from '../repositories/audit-repository.js';
import type { BookingRepository } from '../repositories/booking-repository.js';
import { AppError, notFound } from '../utils/errors.js';
import { bookingReference, randomToken, sha256 } from '../utils/ids.js';

interface Actor {
  id: number;
  role: 'USER' | 'ADMIN';
}

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,64}$/;
const FAILURE_CODES = new Set([
  'SEATS_UNAVAILABLE',
  'SALES_CLOSED',
  'HOLD_EXPIRED',
  'HOLD_NOT_FOUND',
  'NOT_FOUND',
]);

class IdempotentReplay extends Error {}

const maskEmail = (email: string) => email.replace(/^(.)[^@]*(@.*)$/, '$1***$2');

export class BookingService {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly bookings: BookingRepository,
    private readonly audit: AuditRepository,
  ) {}

  async hold(user: Actor, body: HoldBody, requestId: string): Promise<Hold> {
    try {
      const holdId = await withTransaction(this.db, async (tx) => {
        const event = await this.bookings.eventForSale(tx, body.eventId);
        if (!event) throw notFound('Event');
        if (!event.onSale) throw new AppError('SALES_CLOSED', 'Tickets for this event are not on sale');

        await this.bookings.releaseActiveHolds(tx, user.id, body.eventId);
        const seats = await this.bookings.lockSeats(tx, body.eventId, body.seatIds);
        if (seats.length !== body.seatIds.length)
          throw new AppError('NOT_FOUND', 'Some seats do not belong to this event');
        const taken = seats.filter((s) => !s.free).map((s) => s.seatId);
        if (taken.length > 0) {
          throw new AppError('SEATS_UNAVAILABLE', 'Some of these seats were just taken by someone else', {
            seatIds: taken,
          });
        }

        const holdId = randomToken();
        await this.bookings.createHold(
          tx,
          holdId,
          user.id,
          body.eventId,
          body.seatIds,
          this.env.HOLD_SECONDS,
        );
        return holdId;
      });
      return await this.getHold(user, holdId);
    } catch (err) {
      await this.recordFailure(err, user.id, body.eventId, 'HOLD', body.seatIds.length, requestId);
      throw err;
    }
  }

  async getHold(user: Actor, holdId: string): Promise<Hold> {
    const rows = await this.bookings.holdView(holdId, user.id);
    const first = rows[0];
    if (!first) throw new AppError('HOLD_EXPIRED', 'Your seat hold has ended. Please choose seats again.');
    return {
      id: holdId,
      eventId: first.event_id as number,
      seatIds: rows.map((r) => r.seat_id as number),
      expiresAt: (first.expires_at as Date).toISOString(),
      serverTime: (first.now as Date).toISOString(),
      price: priceBreakdown(rows.map((r) => r.price_paise as number)),
      event: {
        slug: first.slug as string,
        title: first.title as string,
        startsAt: (first.starts_at as Date).toISOString(),
        imageKey: first.image_key as string,
        venue: first.venue as string,
        city: first.city as string,
      },
      seats: rows.map((r) => ({
        seatId: r.seat_id as number,
        section: r.section as string,
        row: r.row_label as string,
        number: r.seat_number as number,
        tier: r.tier as string,
        price: r.price_paise as number,
      })),
    };
  }

  async releaseHold(user: Actor, holdId: string) {
    await withTransaction(this.db, async (tx) => {
      const hold = await this.bookings.lockHold(tx, holdId);
      if (!hold || hold.userId !== user.id) throw new AppError('HOLD_NOT_FOUND', 'Hold not found');
      if (hold.status === 'ACTIVE') await this.bookings.releaseActiveHolds(tx, user.id, hold.eventId);
    });
  }

  /**
   * Confirms a hold exactly once per idempotency key. The key row is inserted inside the booking
   * transaction: a concurrent duplicate blocks on the unique index until the first commits, then
   * replays its stored response; if the first rolls back, the key disappears with it.
   */
  async confirm(
    user: Actor,
    idempotencyKey: string | undefined,
    body: ConfirmBody,
    requestId: string,
  ): Promise<{ booking: Booking; replayed: boolean }> {
    if (!idempotencyKey || !IDEMPOTENCY_KEY.test(idempotencyKey)) {
      throw new AppError(
        'VALIDATION_FAILED',
        'An Idempotency-Key header (8–64 URL-safe characters) is required',
      );
    }
    const requestHash = sha256(JSON.stringify(body));
    let eventId: number | null = null;
    let seatCount = 0;
    try {
      const booking = await withTransaction(this.db, async (tx) => {
        try {
          await tx.query('INSERT INTO idempotency_keys (user_id, idem_key, request_hash) VALUES (?, ?, ?)', [
            user.id,
            idempotencyKey,
            requestHash,
          ]);
        } catch (err) {
          if (isDuplicateKey(err)) throw new IdempotentReplay();
          throw err;
        }

        const hold = await this.bookings.lockHold(tx, body.holdId);
        if (!hold || hold.userId !== user.id)
          throw new AppError('HOLD_NOT_FOUND', 'We could not find that seat hold');
        eventId = hold.eventId;
        seatCount = hold.seatCount;
        if (hold.status === 'CONFIRMED')
          throw new AppError('HOLD_NOT_FOUND', 'This hold has already been booked');
        if (hold.status === 'RELEASED' || hold.expired)
          throw new AppError('HOLD_EXPIRED', 'Your seat hold has ended. Please choose seats again.');

        const seats = await this.bookings.lockHeldSeats(tx, hold.id);
        if (seats.length !== hold.seatCount)
          throw new AppError('HOLD_EXPIRED', 'Some of your seats were released. Please choose again.');
        const event = await this.bookings.eventForSale(tx, hold.eventId);
        if (!event?.onSale)
          throw new AppError('SALES_CLOSED', 'Tickets for this event are no longer on sale');

        const bookingId = await this.bookings.insertBooking(tx, {
          reference: bookingReference(),
          ticketCode: randomToken(),
          userId: user.id,
          eventId: hold.eventId,
          holdId: hold.id,
          price: priceBreakdown(seats.map((s) => s.pricePaise)),
          customer: body.customer,
          paymentMethod: body.paymentMethod,
        });
        await this.bookings.insertItemsAndMarkBooked(tx, bookingId, hold.id, seats);

        const [created] = await this.bookings.findBookings([bookingId], tx);
        if (!created) throw new Error('Booking vanished inside its own transaction');
        await this.bookings.enqueueNotification(tx, bookingId, 'BOOKING_CONFIRMED', {
          reference: created.reference,
          event: created.event.title,
          startsAt: created.event.startsAt,
          venue: `${created.event.venue}, ${created.event.city}`,
          seats: created.seats.map((s) => `${s.section} ${s.row}${s.number}`),
          total: created.price.total,
          customer: maskEmail(created.customer.email),
        });
        await this.audit.record(tx, {
          actorId: user.id,
          action: 'BOOKING_CONFIRMED',
          entityType: 'booking',
          entityId: bookingId,
          requestId,
        });
        const { userId: _owner, ...booking } = { ...created, notificationStatus: 'PENDING' as const };
        await tx.query(
          'UPDATE idempotency_keys SET response_status = 201, response_body = ? WHERE user_id = ? AND idem_key = ?',
          [JSON.stringify(booking), user.id, idempotencyKey],
        );
        return booking;
      });
      return { booking, replayed: false };
    } catch (err) {
      if (err instanceof IdempotentReplay)
        return { booking: await this.replay(user.id, idempotencyKey, requestHash), replayed: true };
      await this.recordFailure(err, user.id, eventId, 'CONFIRM', seatCount, requestId);
      throw err;
    }
  }

  private async replay(userId: number, key: string, requestHash: string): Promise<Booking> {
    const [[row]] = await this.db.query<Row[]>(
      'SELECT request_hash, response_body FROM idempotency_keys WHERE user_id = ? AND idem_key = ?',
      [userId, key],
    );
    if (!row) throw new AppError('IDEMPOTENCY_CONFLICT', 'Please retry the request');
    if (row.request_hash !== requestHash) {
      throw new AppError(
        'IDEMPOTENCY_CONFLICT',
        'This Idempotency-Key was already used with a different request',
      );
    }
    if (!row.response_body)
      throw new AppError('IDEMPOTENCY_CONFLICT', 'The original request is still being processed');
    return row.response_body as Booking;
  }

  async cancel(user: Actor, reference: string, requestId: string): Promise<Booking> {
    const bookingId = await this.bookings.bookingIdByReference(
      reference,
      user.role === 'ADMIN' ? null : user.id,
    );
    if (bookingId === null) throw notFound('Booking');
    await withTransaction(this.db, async (tx) => {
      const b = await this.bookings.lockBookingForCancel(tx, bookingId);
      if (!b || b.status === 'CANCELLED') return;
      if (b.cancellable !== 1 && user.role !== 'ADMIN') {
        throw new AppError(
          'CANCELLATION_CLOSED',
          'Bookings can be cancelled until 24 hours before the event',
        );
      }
      await this.bookings.cancel(tx, bookingId);
      await this.bookings.enqueueNotification(tx, bookingId, 'BOOKING_CANCELLED', {
        reference: b.reference as string,
        event: b.title as string,
        customer: maskEmail(b.customer_email as string),
      });
      await this.audit.record(tx, {
        actorId: user.id,
        action: 'BOOKING_CANCELLED',
        entityType: 'booking',
        entityId: bookingId,
        requestId,
      });
    });
    return this.get(user, reference);
  }

  async get(user: Actor, reference: string): Promise<Booking> {
    const id = await this.bookings.bookingIdByReference(reference, user.role === 'ADMIN' ? null : user.id);
    const [found] = id === null ? [] : await this.bookings.findBookings([id]);
    if (!found) throw notFound('Booking');
    const { userId: _owner, ...booking } = found;
    return booking;
  }

  async list(user: Actor, q: BookingListQuery) {
    const { ids, total } = await this.bookings.listForUser(user.id, q);
    const items = (await this.bookings.findBookings(ids)).map(({ userId: _owner, ...b }) => b);
    return { items, total };
  }

  private async recordFailure(
    err: unknown,
    userId: number,
    eventId: number | null,
    stage: 'HOLD' | 'CONFIRM',
    seatCount: number,
    requestId: string,
  ) {
    if (!(err instanceof AppError) || !FAILURE_CODES.has(err.code)) return;
    await this.audit
      .recordFailure({ userId, eventId, stage, reason: err.code, seatCount, requestId })
      .catch(() => undefined);
  }
}

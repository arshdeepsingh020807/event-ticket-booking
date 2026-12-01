import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Row } from '../../src/db/pool.js';
import {
  api,
  assertInventoryConsistent,
  createUsers,
  eventSeats,
  resetEvent,
  sessionFor,
  startTestApp,
  type TestContext,
} from './helpers.js';

const EVENT = 'Neon Monsoon: The Arena Tour';
let ctx: TestContext;
let eventId: number;
let seatIds: number[];

beforeAll(async () => {
  ctx = await startTestApp();
  ({ eventId, seatIds } = await eventSeats(ctx.db, EVENT));
});
afterAll(() => ctx.close());
beforeEach(() => resetEvent(ctx.db, eventId));

const customer = { name: 'Race Tester', email: 'race@example.com', phone: '9876543210' };

function tally(statuses: number[]) {
  return statuses.reduce<Record<number, number>>((acc, s) => ({ ...acc, [s]: (acc[s] ?? 0) + 1 }), {});
}

describe('competing buyers on one seat', () => {
  it.each([100, 500, 1000])('lets exactly one of %i concurrent users hold the same seat', async (n) => {
    const users = await createUsers(ctx.db, n);
    const seat = seatIds[0] as number;
    const results = await Promise.all(
      users.map((id) =>
        api(ctx.url, '/holds', { headers: sessionFor(ctx.env, { id }), body: { eventId, seatIds: [seat] } }),
      ),
    );
    const counts = tally(results.map((r) => r.status));
    expect(counts).toEqual({ 201: 1, 409: n - 1 });
    expect(
      results.filter((r) => r.status === 409).every((r) => r.body.error.code === 'SEATS_UNAVAILABLE'),
    ).toBe(true);

    const [[row]] = await ctx.db.query<Row[]>(
      'SELECT status, hold_id FROM event_seats WHERE event_id = ? AND seat_id = ?',
      [eventId, seat],
    );
    const winner = results.find((r) => r.status === 201)?.body.data;
    expect(row).toMatchObject({ status: 'HELD', hold_id: winner.id });
    expect(await assertInventoryConsistent(ctx.db, eventId)).toEqual({
      duplicateBookings: 0,
      bookedWithoutItem: 0,
      partialHolds: 0,
    });
  });

  it('books a contested seat exactly once when every buyer goes straight to checkout', async () => {
    const users = await createUsers(ctx.db, 200);
    const seat = seatIds[1] as number;
    const outcomes = await Promise.all(
      users.map(async (id, i) => {
        const headers = sessionFor(ctx.env, { id });
        const hold = await api(ctx.url, '/holds', { headers, body: { eventId, seatIds: [seat] } });
        if (hold.status !== 201) return hold.status;
        const confirm = await api(ctx.url, '/bookings', {
          headers: { ...headers, 'idempotency-key': `race-${i}-key` },
          body: { holdId: hold.body.data.id, customer, paymentMethod: 'DEMO_CARD' },
        });
        return confirm.status;
      }),
    );
    expect(tally(outcomes)).toEqual({ 201: 1, 409: 199 });
    const [[count]] = await ctx.db.query<Row[]>(
      'SELECT COUNT(*) AS n FROM booking_items WHERE event_id = ? AND seat_id = ? AND active = 1',
      [eventId, seat],
    );
    expect(Number(count?.n)).toBe(1);
  });
});

describe('overlapping multi-seat holds', () => {
  it('is all-or-nothing and never deadlocks into a failure', async () => {
    const pool = seatIds.slice(0, 12);
    const users = await createUsers(ctx.db, 300);
    // Each request asks for 2-4 seats from a small pool, in shuffled order, to maximise lock overlap.
    const results = await Promise.all(
      users.map((id) => {
        const wanted = [...pool].sort(() => Math.random() - 0.5).slice(0, 2 + (id % 3));
        return api(ctx.url, '/holds', {
          headers: sessionFor(ctx.env, { id }),
          body: { eventId, seatIds: wanted },
        });
      }),
    );
    expect(results.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    const winners = results.filter((r) => r.status === 201).map((r) => r.body.data.seatIds as number[]);
    const claimed = winners.flat();
    expect(new Set(claimed).size).toBe(claimed.length);
    expect(await assertInventoryConsistent(ctx.db, eventId)).toEqual({
      duplicateBookings: 0,
      bookedWithoutItem: 0,
      partialHolds: 0,
    });
  });
});

describe('idempotent confirmation under concurrency', () => {
  it('creates one booking for 50 simultaneous submissions with the same key', async () => {
    const [id] = await createUsers(ctx.db, 1);
    const headers = sessionFor(ctx.env, { id: id as number });
    const hold = await api(ctx.url, '/holds', { headers, body: { eventId, seatIds: seatIds.slice(2, 4) } });
    const body = { holdId: hold.body.data.id, customer, paymentMethod: 'DEMO_UPI' };
    const results = await Promise.all(
      Array.from({ length: 50 }, () =>
        api(ctx.url, '/bookings', { headers: { ...headers, 'idempotency-key': 'double-click-key' }, body }),
      ),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(new Set(results.map((r) => r.body.data.reference)).size).toBe(1);
    expect(results.filter((r) => r.headers.get('idempotent-replayed') === 'true')).toHaveLength(49);
    const [[n]] = await ctx.db.query<Row[]>('SELECT COUNT(*) AS n FROM bookings WHERE hold_id = ?', [
      hold.body.data.id,
    ]);
    expect(Number(n?.n)).toBe(1);
    const [[outbox]] = await ctx.db.query<Row[]>(
      'SELECT COUNT(*) AS n FROM notification_outbox o JOIN bookings b ON b.id = o.booking_id WHERE b.hold_id = ?',
      [hold.body.data.id],
    );
    expect(Number(outbox?.n)).toBe(1);
  });

  it('accepts only one of many different keys racing to confirm the same hold', async () => {
    const [id] = await createUsers(ctx.db, 1);
    const headers = sessionFor(ctx.env, { id: id as number });
    const hold = await api(ctx.url, '/holds', {
      headers,
      body: { eventId, seatIds: [seatIds[5] as number] },
    });
    const body = { holdId: hold.body.data.id, customer, paymentMethod: 'DEMO_UPI' };
    const results = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        api(ctx.url, '/bookings', { headers: { ...headers, 'idempotency-key': `distinct-key-${i}` }, body }),
      ),
    );
    expect(tally(results.map((r) => r.status))).toEqual({ 201: 1, 404: 39 });
  });
});

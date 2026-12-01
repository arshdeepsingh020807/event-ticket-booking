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

const EVENT = 'Hamlet, Retold';
let ctx: TestContext;
let eventId: number;
let seatIds: number[];
const customer = { name: 'Asha Verma', email: 'asha@example.com', phone: '+91 9876543210' };

beforeAll(async () => {
  ctx = await startTestApp();
  ({ eventId, seatIds } = await eventSeats(ctx.db, EVENT));
});
afterAll(() => ctx.close());
beforeEach(() => resetEvent(ctx.db, eventId));

async function user() {
  const [id] = await createUsers(ctx.db, 1, 'bk');
  return sessionFor(ctx.env, { id: id as number });
}

const expireHolds = () =>
  ctx.db.query(
    `UPDATE event_seats es JOIN seat_holds h ON h.id = es.hold_id
     SET es.held_until = NOW(6) - INTERVAL 1 SECOND, h.expires_at = NOW(6) - INTERVAL 1 SECOND
     WHERE es.event_id = ? AND es.status = 'HELD'`,
    [eventId],
  );

async function holdAndBook(
  headers: Record<string, string>,
  seats: number[],
  key = `key-${Math.random().toString(36).slice(2, 12)}`,
) {
  const hold = await api(ctx.url, '/holds', { headers, body: { eventId, seatIds: seats } });
  expect(hold.status).toBe(201);
  return api(ctx.url, '/bookings', {
    headers: { ...headers, 'idempotency-key': key },
    body: { holdId: hold.body.data.id, customer, paymentMethod: 'DEMO_CARD' },
  });
}

describe('holds', () => {
  it('prices the hold from tier prices with fee and GST, using the database clock for expiry', async () => {
    const headers = await user();
    const res = await api(ctx.url, '/holds', {
      headers,
      body: { eventId, seatIds: [seatIds[0], seatIds[1]] },
    });
    expect(res.status).toBe(201);
    const [tiers] = await ctx.db.query<Row[]>(
      'SELECT pt.price_paise FROM event_seats es JOIN price_tiers pt ON pt.id = es.price_tier_id WHERE es.event_id = ? AND es.seat_id IN (?)',
      [eventId, [seatIds[0], seatIds[1]]],
    );
    const subtotal = tiers.reduce((s, t) => s + (t.price_paise as number), 0);
    expect(res.body.data.price.subtotal).toBe(subtotal);
    expect(res.body.data.event.title).toBe(EVENT);
    expect(res.body.data.seats.map((x: { seatId: number }) => x.seatId).sort()).toEqual(
      [seatIds[0], seatIds[1]].sort(),
    );
    expect(res.body.data.seats[0]).toMatchObject({
      section: expect.any(String),
      row: expect.any(String),
      tier: expect.any(String),
    });
    const ttl = Date.parse(res.body.data.expiresAt) - Date.parse(res.body.data.serverTime);
    // serverTime is read just after the insert, so it trails NOW(6) at insert time by a few microseconds.
    expect(Math.abs(ttl - ctx.env.HOLD_SECONDS * 1000)).toBeLessThan(50);
  });

  it('replaces the previous hold when the same user picks different seats', async () => {
    const headers = await user();
    const first = await api(ctx.url, '/holds', { headers, body: { eventId, seatIds: [seatIds[0]] } });
    const second = await api(ctx.url, '/holds', { headers, body: { eventId, seatIds: [seatIds[1]] } });
    expect(second.status).toBe(201);
    const avail = await api(ctx.url, `/events/${eventId}/availability`, { headers });
    expect(avail.body.data.mine).toEqual([seatIds[1]]);
    expect(avail.body.data.myHoldId).toBe(second.body.data.id);
    const old = await api(ctx.url, `/holds/${first.body.data.id}`, { headers });
    expect(old.status).toBe(410);
  });

  it('rolls back the whole request when one seat is taken', async () => {
    const a = await user();
    const b = await user();
    await api(ctx.url, '/holds', { headers: a, body: { eventId, seatIds: [seatIds[2]] } });
    const res = await api(ctx.url, '/holds', {
      headers: b,
      body: { eventId, seatIds: [seatIds[3], seatIds[2], seatIds[4]] },
    });
    expect(res.status).toBe(409);
    expect(res.body.error.details.seatIds).toEqual([seatIds[2]]);
    const [[free]] = await ctx.db.query<Row[]>(
      "SELECT COUNT(*) AS n FROM event_seats WHERE event_id = ? AND seat_id IN (?) AND status = 'AVAILABLE'",
      [eventId, [seatIds[3], seatIds[4]]],
    );
    expect(Number(free?.n)).toBe(2);
  });

  it('lets another buyer reclaim an expired hold even if no cleanup job has run', async () => {
    const a = await user();
    const b = await user();
    const held = await api(ctx.url, '/holds', { headers: a, body: { eventId, seatIds: [seatIds[5]] } });
    await expireHolds();
    const avail = await api(ctx.url, `/events/${eventId}/availability`, { headers: b });
    expect(avail.body.data.held).not.toContain(seatIds[5]);
    const reclaimed = await api(ctx.url, '/holds', { headers: b, body: { eventId, seatIds: [seatIds[5]] } });
    expect(reclaimed.status).toBe(201);
    const late = await api(ctx.url, '/bookings', {
      headers: { ...a, 'idempotency-key': 'late-confirm-key' },
      body: { holdId: held.body.data.id, customer, paymentMethod: 'DEMO_UPI' },
    });
    expect(late.status).toBe(410);
    expect(late.body.error.code).toBe('HOLD_EXPIRED');
  });

  it('rejects an expired hold at checkout', async () => {
    const headers = await user();
    const held = await api(ctx.url, '/holds', { headers, body: { eventId, seatIds: [seatIds[6]] } });
    await expireHolds();
    const res = await api(ctx.url, '/bookings', {
      headers: { ...headers, 'idempotency-key': 'expired-key-1' },
      body: { holdId: held.body.data.id, customer, paymentMethod: 'DEMO_UPI' },
    });
    expect(res.status).toBe(410);
    const [[f]] = await ctx.db.query<Row[]>(
      "SELECT COUNT(*) AS n FROM booking_failures WHERE reason = 'HOLD_EXPIRED' AND event_id = ?",
      [eventId],
    );
    expect(Number(f?.n)).toBeGreaterThan(0);
  });

  it('validates hold requests', async () => {
    const headers = await user();
    const cases = [
      { eventId, seatIds: [] },
      { eventId, seatIds: seatIds.slice(0, 7) },
      { eventId, seatIds: [seatIds[0], seatIds[0]] },
      { eventId: 'x', seatIds: [1] },
    ];
    for (const body of cases) expect((await api(ctx.url, '/holds', { headers, body })).status).toBe(422);
    expect((await api(ctx.url, '/holds', { headers, body: { eventId, seatIds: [999_999] } })).status).toBe(
      404,
    );
    expect((await api(ctx.url, '/holds', { headers, body: { eventId: 999_999, seatIds: [1] } })).status).toBe(
      404,
    );
  });

  it('refuses holds when sales are closed', async () => {
    const headers = await user();
    await ctx.db.query("UPDATE events SET status = 'SOLD_OUT' WHERE id = ?", [eventId]);
    const res = await api(ctx.url, '/holds', { headers, body: { eventId, seatIds: [seatIds[0]] } });
    await ctx.db.query("UPDATE events SET status = 'ON_SALE' WHERE id = ?", [eventId]);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SALES_CLOSED');
  });
});

describe('bookings', () => {
  it('confirms, lists, downloads and cancels a booking', async () => {
    const headers = await user();
    const res = await holdAndBook(headers, [seatIds[7] as number, seatIds[8] as number]);
    expect(res.status).toBe(201);
    const booking = res.body.data;
    expect(booking.reference).toMatch(/^HF[0-9A-Z]{8}$/);
    expect(booking.seats).toHaveLength(2);
    expect(booking.notificationStatus).toBe('PENDING');
    expect(booking.customer.phone).toBe('+91 9876543210');

    const list = await api(ctx.url, '/bookings?scope=upcoming', { headers });
    expect(list.body.data.map((b: { reference: string }) => b.reference)).toContain(booking.reference);

    const pdf = await fetch(`${ctx.url}/bookings/${booking.reference}/ticket.pdf`, { headers });
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(
      Buffer.from(await pdf.arrayBuffer())
        .subarray(0, 4)
        .toString(),
    ).toBe('%PDF');
    const qr = await api(ctx.url, `/bookings/${booking.reference}/qr.svg`, { headers });
    expect(qr.body).toContain('<svg');
    expect(qr.body).not.toContain(booking.customer.email);

    const cancel = await api(ctx.url, `/bookings/${booking.reference}/cancel`, { headers, method: 'POST' });
    expect(cancel.body.data.status).toBe('CANCELLED');
    const again = await api(ctx.url, `/bookings/${booking.reference}/cancel`, { headers, method: 'POST' });
    expect(again.status).toBe(200);
    const avail = await api(ctx.url, `/events/${eventId}/availability`);
    expect(avail.body.data.booked).toEqual([]);
    const cancelled = await api(ctx.url, '/bookings?scope=cancelled', { headers });
    expect(cancelled.body.data[0].reference).toBe(booking.reference);
    expect(await assertInventoryConsistent(ctx.db, eventId)).toEqual({
      duplicateBookings: 0,
      bookedWithoutItem: 0,
      partialHolds: 0,
    });
  });

  it('lets a cancelled seat be booked again', async () => {
    const a = await user();
    const b = await user();
    const first = await holdAndBook(a, [seatIds[9] as number]);
    await api(ctx.url, `/bookings/${first.body.data.reference}/cancel`, { headers: a, method: 'POST' });
    expect((await holdAndBook(b, [seatIds[9] as number])).status).toBe(201);
  });

  it('blocks cancellation within 24 hours of the event for users but not admins', async () => {
    const headers = await user();
    const res = await holdAndBook(headers, [seatIds[10] as number]);
    await ctx.db.query('UPDATE events SET starts_at = NOW(6) + INTERVAL 2 HOUR WHERE id = ?', [eventId]);
    const denied = await api(ctx.url, `/bookings/${res.body.data.reference}/cancel`, {
      headers,
      method: 'POST',
    });
    const [[admin]] = await ctx.db.query<Row[]>(
      "SELECT id FROM users WHERE email = 'admin@houseful.example'",
    );
    const byAdmin = await api(ctx.url, `/bookings/${res.body.data.reference}/cancel`, {
      headers: sessionFor(ctx.env, { id: admin?.id as number, role: 'ADMIN' }),
      method: 'POST',
    });
    await ctx.db.query('UPDATE events SET starts_at = NOW(6) + INTERVAL 11 DAY WHERE id = ?', [eventId]);
    expect(denied.status).toBe(409);
    expect(denied.body.error.code).toBe('CANCELLATION_CLOSED');
    expect(byAdmin.body.data.status).toBe('CANCELLED');
  });

  it("refuses to confirm, view or cancel another user's hold or booking", async () => {
    const owner = await user();
    const intruder = await user();
    const hold = await api(ctx.url, '/holds', { headers: owner, body: { eventId, seatIds: [seatIds[13]] } });
    const stolen = await api(ctx.url, '/bookings', {
      headers: { ...intruder, 'idempotency-key': 'intruder-key-1' },
      body: { holdId: hold.body.data.id, customer, paymentMethod: 'DEMO_UPI' },
    });
    expect(stolen.status).toBe(404);
    expect((await api(ctx.url, `/holds/${hold.body.data.id}`, { headers: intruder })).status).toBe(410);
    expect(
      (await api(ctx.url, `/holds/${hold.body.data.id}`, { headers: intruder, method: 'DELETE' })).status,
    ).toBe(404);
    const booked = await api(ctx.url, '/bookings', {
      headers: { ...owner, 'idempotency-key': 'owner-key-1' },
      body: { holdId: hold.body.data.id, customer, paymentMethod: 'DEMO_UPI' },
    });
    const ref = booked.body.data.reference as string;
    for (const path of [`/bookings/${ref}`, `/bookings/${ref}/ticket.pdf`, `/bookings/${ref}/qr.svg`]) {
      expect((await api(ctx.url, path, { headers: intruder })).status).toBe(404);
    }
    expect(
      (await api(ctx.url, `/bookings/${ref}/cancel`, { headers: intruder, method: 'POST' })).status,
    ).toBe(404);
  });

  it('requires an idempotency key', async () => {
    const headers = await user();
    const hold = await api(ctx.url, '/holds', { headers, body: { eventId, seatIds: [seatIds[11]] } });
    const res = await api(ctx.url, '/bookings', {
      headers,
      body: { holdId: hold.body.data.id, customer, paymentMethod: 'DEMO_CARD' },
    });
    expect(res.status).toBe(422);
  });

  it('enforces one live booking per seat in the schema itself', async () => {
    const headers = await user();
    const res = await holdAndBook(headers, [seatIds[12] as number]);
    const [[item]] = await ctx.db.query<Row[]>('SELECT * FROM booking_items WHERE booking_id = ?', [
      res.body.data.id,
    ]);
    await expect(
      ctx.db.query(
        'INSERT INTO booking_items (booking_id, event_id, seat_id, price_tier_id, price_paise) VALUES (?, ?, ?, ?, ?)',
        [item?.booking_id, item?.event_id, item?.seat_id, item?.price_tier_id, item?.price_paise],
      ),
    ).rejects.toMatchObject({ errno: 1062 });
    await expect(
      ctx.db.query("UPDATE event_seats SET status = 'AVAILABLE' WHERE event_id = ? AND seat_id = ?", [
        eventId,
        item?.seat_id,
      ]),
    ).rejects.toMatchObject({ errno: 3819 });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool, type Row } from '../../src/db/pool.js';
import { OutboxWorker, MAX_ATTEMPTS } from '../../src/workers/outbox-worker.js';
import { createLogger } from '../../src/utils/logger.js';
import {
  api,
  createUsers,
  eventSeats,
  sessionFor,
  startTestApp,
  testEnv,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await startTestApp();
});
afterAll(() => ctx.close());

describe('outbox worker', () => {
  /** Real bookings made through the API, so outbox rows reference valid data. */
  async function makeBookings(count: number): Promise<number[]> {
    const { eventId, seatIds } = await eventSeats(ctx.db, 'Sufi Nights Under the Stars');
    const [[used]] = await ctx.db.query<Row[]>('SELECT COUNT(*) AS n FROM booking_items WHERE event_id = ?', [
      eventId,
    ]);
    const ids: number[] = [];
    for (const [i, userId] of (await createUsers(ctx.db, count, 'obx')).entries()) {
      const headers = sessionFor(ctx.env, { id: userId });
      const hold = await api(ctx.url, '/holds', {
        headers,
        body: { eventId, seatIds: [seatIds[Number(used?.n) + i]] },
      });
      const res = await api(ctx.url, '/bookings', {
        headers: { ...headers, 'idempotency-key': `outbox-${userId}-key` },
        body: {
          holdId: hold.body.data.id,
          customer: { name: 'Obx', email: 'obx@example.com', phone: '9876543210' },
          paymentMethod: 'DEMO_UPI',
        },
      });
      ids.push(res.body.data.id as number);
    }
    return ids;
  }

  it('retries with backoff, gives up after the limit and never touches the booking', async () => {
    const env = testEnv();
    const db = createPool(env);
    const logger = createLogger(env);
    try {
      const [bookingId] = await makeBookings(1);
      await db.query("UPDATE notification_outbox SET status = 'SENT' WHERE status = 'PENDING'");
      const [[booking]] = await db.query<Row[]>('SELECT id, status FROM bookings WHERE id = ?', [bookingId]);
      await db.query(
        "INSERT INTO notification_outbox (booking_id, type, payload) VALUES (?, 'BOOKING_CANCELLED', ?)",
        [booking?.id, JSON.stringify({ reference: 'HFTEST0000', event: 'X', customer: 'a***@b.co' })],
      );
      let calls = 0;
      const failing = {
        kind: 'log' as const,
        publish: () => Promise.reject(new Error(`SNS down ${++calls}`)),
      };
      const worker = new OutboxWorker(db, failing, logger, 'test-node', 1000);
      for (let i = 0; i < MAX_ATTEMPTS; i++) {
        await db.query("UPDATE notification_outbox SET next_attempt_at = NOW(6) WHERE status = 'PENDING'");
        await worker.runOnce();
      }
      const [[row]] = await db.query<Row[]>(
        "SELECT status, attempts, last_error FROM notification_outbox WHERE booking_id = ? AND type = 'BOOKING_CANCELLED'",
        [booking?.id],
      );
      expect(row).toMatchObject({
        status: 'FAILED',
        attempts: MAX_ATTEMPTS,
        last_error: `SNS down ${MAX_ATTEMPTS}`,
      });
      const [[after]] = await db.query<Row[]>('SELECT status FROM bookings WHERE id = ?', [booking?.id]);
      expect(after?.status).toBe(booking?.status);

      const ok = new OutboxWorker(
        db,
        { kind: 'log', publish: () => Promise.resolve('msg-1') },
        logger,
        'test-node',
        1000,
      );
      await db.query(
        "UPDATE notification_outbox SET status = 'PENDING', attempts = 0, next_attempt_at = NOW(6) WHERE booking_id = ? AND type = 'BOOKING_CANCELLED'",
        [booking?.id],
      );
      expect(await ok.runOnce()).toBe(1);
      expect(await ok.runOnce()).toBe(0);
    } finally {
      await db.end();
    }
  });

  it('lets two workers drain the queue without publishing any message twice', async () => {
    const env = testEnv();
    const db = createPool(env);
    try {
      const bookings = await makeBookings(30);
      await db.query("UPDATE notification_outbox SET status = 'SENT' WHERE status = 'PENDING'");
      await db.query('INSERT INTO notification_outbox (booking_id, type, payload) VALUES ?', [
        bookings.map((id) => [
          id,
          'BOOKING_CANCELLED',
          JSON.stringify({ reference: 'HF', event: 'E', customer: 'c' }),
        ]),
      ]);
      const published: string[] = [];
      const notifier = {
        kind: 'log' as const,
        publish: async (subject: string) => {
          published.push(subject);
          await new Promise((r) => setTimeout(r, 5));
          return 'id';
        },
      };
      const logger = createLogger(env);
      const w1 = new OutboxWorker(db, notifier, logger, 'a', 1000);
      const w2 = new OutboxWorker(db, notifier, logger, 'b', 1000);
      for (let i = 0; i < 5; i++) await Promise.all([w1.runOnce(), w2.runOnce()]);
      const [attempts] = await db.query<Row[]>(
        "SELECT outbox_id, COUNT(*) AS n FROM notification_attempts a JOIN notification_outbox o ON o.id = a.outbox_id WHERE o.type = 'BOOKING_CANCELLED' AND a.succeeded GROUP BY outbox_id HAVING n > 1",
      );
      expect(attempts).toEqual([]);
      expect(published.length).toBe(bookings.length);
    } finally {
      await db.end();
    }
  });
});

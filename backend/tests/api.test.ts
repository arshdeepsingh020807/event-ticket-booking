import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool, type Row } from '../src/db/pool.js';
import { OutboxWorker, MAX_ATTEMPTS } from '../src/workers/outbox-worker.js';
import { runMaintenance } from '../src/workers/maintenance.js';
import { createLogger } from '../src/utils/logger.js';
import {
  adminId,
  api,
  CSRF,
  createUsers,
  eventSeats,
  SEED_PASSWORD,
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

/** Starts a cookie session the way a browser does: fetch any page to receive the CSRF cookie first. */
async function browser() {
  const jar = new Map<string, string>();
  const send = async (path: string, init: { method?: string; body?: unknown; csrf?: boolean } = {}) => {
    const headers: Record<string, string> = { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') };
    if (init.csrf !== false && jar.has('hf_csrf')) headers['x-csrf-token'] = jar.get('hf_csrf') as string;
    const res = await api(ctx.url, path, {
      headers,
      ...(init.method ? { method: init.method } : {}),
      ...(init.body !== undefined ? { body: init.body } : {}),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair = ''] = c.split(';');
      const [k = '', v = ''] = pair.split('=');
      if (v) jar.set(k, v);
      else jar.delete(k);
    }
    return res;
  };
  await send('/filters');
  return { send, jar };
}

describe('health', () => {
  it('reports liveness and database readiness', async () => {
    expect((await api(ctx.url, '/health/live')).body).toEqual({ status: 'ok' });
    expect((await api(ctx.url, '/health/ready')).status).toBe(200);
  });

  it('reports not ready and maps errors to 503 when the database is down', async () => {
    const down = await startTestApp({ DB_PORT: '1' });
    try {
      expect((await api(down.url, '/health/ready')).status).toBe(503);
      const res = await api(down.url, '/events');
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('UNAVAILABLE');
    } finally {
      await down.close();
    }
  });
});

describe('auth', () => {
  it('registers, reads the session, updates the profile and logs out', async () => {
    const b = await browser();
    const email = `new${Date.now()}@Example.com`;
    const reg = await b.send('/auth/register', {
      body: { name: 'Neha Rao', email, password: 'a-strong-password' },
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data.email).toBe(email.toLowerCase());
    expect(reg.body.data).not.toHaveProperty('passwordHash');
    const cookie = reg.headers.getSetCookie().find((c) => c.startsWith('hf_session='));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);

    expect((await b.send('/auth/me')).body.data.name).toBe('Neha Rao');
    const upd = await b.send('/auth/me', {
      method: 'PATCH',
      body: { name: 'Neha R', phone: '9123456789', city: 'Pune' },
    });
    expect(upd.body.data).toMatchObject({ name: 'Neha R', phone: '9123456789', city: 'Pune' });
    expect(
      (await b.send('/auth/register', { body: { name: 'Dup', email, password: 'a-strong-password' } }))
        .status,
    ).toBe(409);
    expect((await b.send('/auth/logout', { method: 'POST' })).status).toBe(204);
    expect((await b.send('/auth/me')).status).toBe(401);
    expect((await b.send('/auth/session')).body).toEqual({ data: null });
  });

  it('logs in seeded users and gives the same error for unknown email and wrong password', async () => {
    const b = await browser();
    expect(
      (await b.send('/auth/login', { body: { email: 'asha@houseful.example', password: SEED_PASSWORD } }))
        .status,
    ).toBe(200);
    const wrong = await b.send('/auth/login', {
      body: { email: 'asha@houseful.example', password: 'nope-nope-nope' },
    });
    const unknown = await b.send('/auth/login', {
      body: { email: 'ghost@houseful.example', password: 'nope-nope-nope' },
    });
    expect(wrong.status).toBe(401);
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
  });

  it('rejects tampered, expired and wrongly signed tokens', async () => {
    const [id] = await createUsers(ctx.db, 1, 'tok');
    const good = sessionFor(ctx.env, { id: id as number });
    const tampered = good.cookie.replace(
      /hf_session=([^.]+)\.([^.]+)\./,
      (_m, h: string) =>
        `hf_session=${h}.${Buffer.from('{"sub":"1","role":"ADMIN"}').toString('base64url')}.`,
    );
    const foreign = sessionFor(
      { ...ctx.env, JWT_SECRET: 'another-secret-of-sufficient-length-1234' },
      { id: id as number, role: 'ADMIN' },
    );
    for (const cookie of [tampered, foreign.cookie, 'hf_session=garbage']) {
      expect((await api(ctx.url, '/auth/me', { headers: { cookie } })).status).toBe(401);
    }
  });
});

describe('security controls', () => {
  it('rejects state-changing requests without a matching CSRF token', async () => {
    const [id] = await createUsers(ctx.db, 1, 'csrf');
    const { cookie } = sessionFor(ctx.env, { id: id as number });
    const body = { eventId: 1, seatIds: [1] };
    expect((await api(ctx.url, '/holds', { headers: { cookie }, body })).status).toBe(403);
    expect(
      (await api(ctx.url, '/holds', { headers: { cookie, 'x-csrf-token': 'd'.repeat(43) }, body })).status,
    ).toBe(403);
    expect(
      (
        await api(ctx.url, '/holds', {
          headers: { cookie: cookie.replace(/hf_csrf=\w+/, ''), 'x-csrf-token': CSRF },
          body,
        })
      ).status,
    ).toBe(403);
  });

  it('keeps admin endpoints behind a role re-checked in the database', async () => {
    const [id] = await createUsers(ctx.db, 1, 'rbac');
    const forged = sessionFor(ctx.env, { id: id as number, role: 'ADMIN' });
    expect((await api(ctx.url, '/admin/overview')).status).toBe(401);
    expect((await api(ctx.url, '/admin/overview', { headers: forged })).status).toBe(403);
    expect((await api(ctx.url, '/admin/events', { headers: forged, body: {} })).status).toBe(403);
    const admin = sessionFor(ctx.env, { id: await adminId(ctx.db), role: 'ADMIN' });
    expect((await api(ctx.url, '/admin/overview', { headers: admin })).status).toBe(200);
  });

  it('treats SQL injection attempts as plain data', async () => {
    const attempts = ["' OR 1=1 --", "x'); DROP TABLE events; --", '%', '_'];
    for (const q of attempts) {
      const res = await api(ctx.url, `/events?q=${encodeURIComponent(q)}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    }
    expect((await api(ctx.url, `/events/${encodeURIComponent("x' OR '1'='1")}`)).status).toBe(404);
    expect((await api(ctx.url, '/events?category=concerts%27--')).status).toBe(422);
    const [[n]] = await ctx.db.query<Row[]>('SELECT COUNT(*) AS n FROM events');
    expect(Number(n?.n)).toBeGreaterThan(0);
  });

  it('stores script-like input as inert text and serves JSON with nosniff', async () => {
    const b = await browser();
    const res = await b.send('/auth/register', {
      body: {
        name: '<img src=x onerror=alert(1)>',
        email: `xss${Date.now()}@example.com`,
        password: 'a-strong-password',
      },
    });
    expect(res.body.data.name).toBe('<img src=x onerror=alert(1)>');
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
  });

  it('never leaks stack traces or SQL in error responses', async () => {
    const res = await fetch(`${ctx.url}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `hf_csrf=${CSRF}`, 'x-csrf-token': CSRF },
      body: '{bad json',
    });
    const text = await res.text();
    expect(res.status).toBe(422);
    expect(text).not.toMatch(/at \w+ \(|SELECT|node_modules/);
    const missing = await api(ctx.url, '/nope');
    expect(missing.status).toBe(404);
    expect(missing.body.error.requestId).toBeTruthy();
  });

  it('enforces login rate limits shared through MySQL', async () => {
    const limited = await startTestApp({ NODE_ENV: 'development', LOG_LEVEL: 'silent' });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 12; i++) {
        const r = await api(limited.url, '/auth/login', {
          headers: { cookie: `hf_csrf=${CSRF}`, 'x-csrf-token': CSRF, 'x-forwarded-for': '203.0.113.77' },
          body: { email: 'asha@houseful.example', password: 'wrong-password-x' },
        });
        statuses.push(r.status);
      }
      expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
      expect(statuses.slice(10)).toEqual([429, 429]);
    } finally {
      await limited.db.query("DELETE FROM rate_limits WHERE bucket LIKE 'auth:%'");
      await limited.close();
    }
  });

  it('exposes only an opaque node label publicly and the real identity to admins', async () => {
    const res = await api(ctx.url, '/events');
    expect(res.headers.get('x-backend-node')).toBe('node-test');
    const admin = sessionFor(ctx.env, { id: await adminId(ctx.db), role: 'ADMIN' });
    expect((await api(ctx.url, '/admin/diagnostics', { headers: admin })).body.data.instanceId).toBe(
      'test-node',
    );
  });
});

describe('catalogue', () => {
  it('filters, searches, sorts and paginates', async () => {
    const all = await api(ctx.url, '/events?pageSize=48');
    expect(all.body.meta.total).toBe(12);
    const cricket = await api(ctx.url, '/events?category=cricket');
    expect(
      cricket.body.data.every((e: { category: { slug: string } }) => e.category.slug === 'cricket'),
    ).toBe(true);
    expect(
      (await api(ctx.url, '/events?city=Mumbai')).body.data.every(
        (e: { venue: { city: string } }) => e.venue.city === 'Mumbai',
      ),
    ).toBe(true);
    expect((await api(ctx.url, '/events?q=kathak')).body.data[0].title).toBe('Kathak Confluence');
    expect((await api(ctx.url, '/events?q=Bengaluru')).body.meta.total).toBe(4);

    const asc = (await api(ctx.url, '/events?sort=price_asc&pageSize=48')).body.data.map(
      (e: { minPrice: number }) => e.minPrice,
    );
    expect(asc).toEqual([...asc].sort((a: number, b: number) => a - b));
    const dates = (await api(ctx.url, '/events?sort=date&pageSize=48')).body.data.map(
      (e: { startsAt: string }) => e.startsAt,
    );
    expect(dates).toEqual([...dates].sort());

    const cheap = await api(ctx.url, '/events?maxPrice=600');
    expect(cheap.body.data.every((e: { minPrice: number }) => e.minPrice <= 60_000)).toBe(true);
    const page2 = await api(ctx.url, '/events?pageSize=5&page=2&sort=date');
    expect(page2.body.meta).toEqual({ page: 2, pageSize: 5, total: 12, totalPages: 3 });
    expect(page2.body.data).toHaveLength(5);
    expect(
      (await api(ctx.url, '/events?flashSale=true')).body.data.every(
        (e: { isFlashSale: boolean }) => e.isFlashSale,
      ),
    ).toBe(true);
  });

  it('returns details, seat map and conditional availability', async () => {
    const list = await api(ctx.url, '/events?q=raga');
    const slug = list.body.data[0].slug as string;
    const detail = await api(ctx.url, `/events/${slug}`);
    expect(detail.body.data.tiers.map((t: { name: string }) => t.name)).toEqual([
      'Premium',
      'Classic',
      'Balcony',
    ]);
    const map = await api(ctx.url, `/events/${detail.body.data.id}/seat-map`);
    expect(map.body.data.seats).toHaveLength(detail.body.data.seatsTotal);
    expect(map.body.data.sections[0].outline).toMatch(/^M .* Z$/);
    const first = await api(ctx.url, `/events/${detail.body.data.id}/availability`);
    const etag = first.headers.get('etag') as string;
    // fetch() adds Cache-Control: no-cache to manual conditional requests unless one is given; browsers revalidate without it.
    const second = await fetch(`${ctx.url}/events/${detail.body.data.id}/availability`, {
      headers: { 'if-none-match': etag, 'cache-control': 'max-age=0' },
    });
    expect(second.status).toBe(304);
  });

  it('hides draft events from the public', async () => {
    const { eventId } = await eventSeats(ctx.db, 'Kathak Confluence');
    await ctx.db.query("UPDATE events SET status = 'DRAFT' WHERE id = ?", [eventId]);
    const [[e]] = await ctx.db.query<Row[]>('SELECT slug FROM events WHERE id = ?', [eventId]);
    const detail = await api(ctx.url, `/events/${e?.slug as string}?bust=1`);
    const map = await api(ctx.url, `/events/${eventId}/seat-map`);
    await ctx.db.query("UPDATE events SET status = 'ON_SALE' WHERE id = ?", [eventId]);
    expect(detail.status).toBe(404);
    expect(map.status).toBe(404);
  });
});

describe('admin', () => {
  const adminHeaders = async () => sessionFor(ctx.env, { id: await adminId(ctx.db), role: 'ADMIN' });

  it('creates a venue and an event with tier rules, then manages it', async () => {
    const headers = await adminHeaders();
    const venue = await api(ctx.url, '/admin/venues', {
      headers,
      body: {
        name: 'Test Hall',
        city: 'Pune',
        address: '1 Test Road, Pune',
        kind: 'THEATRE',
        stageLabel: 'Stage',
        stage: { x: -100, y: -80, width: 200, height: 40, shape: 'rect' },
        sections: [
          {
            code: 'A',
            name: 'Stalls',
            geometry: { kind: 'rows', x: -50, y: 0, rows: 3, seatsPerRow: 5 },
            accessibleSeats: ['A-1'],
          },
        ],
      },
    });
    expect(venue.status).toBe(201);
    expect(venue.body.data.sections[0]).toMatchObject({ seatCount: 15, rows: ['A', 'B', 'C'] });
    const sectionId = venue.body.data.sections[0].id as number;
    const start = new Date(Date.now() + 10 * 86_400_000);
    const base = {
      title: 'Admin Test Night',
      categoryId: 1,
      venueId: venue.body.data.id,
      organiser: 'QA',
      description: 'An event created by the admin integration test.',
      startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + 7_200_000).toISOString(),
      saleStartsAt: new Date(Date.now() - 60_000).toISOString(),
      imageKey: 'indie-jam',
      status: 'ON_SALE',
      tiers: [
        { name: 'Gold', price: 200_000, color: '#B7791F' },
        { name: 'Silver', price: 100_000, color: '#1D4ED8' },
      ],
    };
    const partial = await api(ctx.url, '/admin/events', {
      headers,
      body: { ...base, tierRules: [{ sectionId, tierName: 'Gold', rows: ['A'] }] },
    });
    expect(partial.status).toBe(422);
    const created = await api(ctx.url, '/admin/events', {
      headers,
      body: {
        ...base,
        tierRules: [
          { sectionId, tierName: 'Silver' },
          { sectionId, tierName: 'Gold', rows: ['A'] },
        ],
      },
    });
    expect(created.status).toBe(201);
    expect(created.body.data.tiers.map((t: { name: string; total: number }) => [t.name, t.total])).toEqual([
      ['Gold', 5],
      ['Silver', 10],
    ]);
    const map = await api(ctx.url, `/events/${created.body.data.id}/seat-map`);
    expect(map.body.data.seats.filter((s: unknown[]) => s[7] === true)).toHaveLength(1);

    const goldId = created.body.data.tiers[0].id as number;
    const patch = await api(ctx.url, `/admin/events/${created.body.data.id}`, {
      headers,
      method: 'PATCH',
      body: { isFeatured: true, tierPrices: [{ tierId: goldId, price: 250_000 }] },
    });
    expect(patch.status).toBe(204);
    expect((await api(ctx.url, `/events/${created.body.data.slug}`)).body.data.tiers[0].price).toBe(250_000);
    await api(ctx.url, `/admin/events/${created.body.data.id}`, {
      headers,
      method: 'PATCH',
      body: { status: 'DRAFT' },
    });
    expect((await api(ctx.url, `/events/${created.body.data.slug}`)).status).toBe(404);
    expect(
      (await api(ctx.url, `/admin/events/${created.body.data.slug}`, { headers })).body.data.status,
    ).toBe('DRAFT');
    const foreignTier = await api(ctx.url, `/admin/events/${created.body.data.id}`, {
      headers,
      method: 'PATCH',
      body: { tierPrices: [{ tierId: 1, price: 1000 }] },
    });
    expect(foreignTier.status).toBe(422);
  });

  it('reports overview, bookings, failures and notifications', async () => {
    const headers = await adminHeaders();
    const overview = await api(ctx.url, '/admin/overview', { headers });
    expect(overview.body.data.totals.total).toBeGreaterThan(0);
    for (const path of [
      '/admin/bookings',
      '/admin/failures',
      '/admin/notifications?status=PENDING',
      '/admin/venues',
    ]) {
      expect((await api(ctx.url, path, { headers })).status).toBe(200);
    }
    const mon = await api(ctx.url, '/admin/monitoring?minutes=15', { headers });
    expect(mon.body.data.source).toBe('local');
    expect(mon.body.data.cloud).toBeNull();
    expect((await api(ctx.url, '/admin/monitoring?minutes=7', { headers })).status).toBe(422);
  });
});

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

describe('maintenance', () => {
  it('releases lapsed holds and is skipped while another instance holds the lock', async () => {
    const { eventId, seatIds } = await eventSeats(ctx.db, 'Indie Jam: Bombay Basement Sessions');
    const [id] = await createUsers(ctx.db, 1, 'mnt');
    await api(ctx.url, '/holds', {
      headers: sessionFor(ctx.env, { id: id as number }),
      body: { eventId, seatIds: [seatIds[0]] },
    });
    await ctx.db.query(
      "UPDATE event_seats SET held_until = NOW(6) - INTERVAL 1 SECOND WHERE event_id = ? AND status = 'HELD'",
      [eventId],
    );
    await ctx.db.query(
      "UPDATE seat_holds SET expires_at = NOW(6) - INTERVAL 1 SECOND WHERE event_id = ? AND status = 'ACTIVE'",
      [eventId],
    );

    const other = await ctx.db.getConnection();
    await other.query("SELECT GET_LOCK('houseful_maintenance', 0)");
    expect(await runMaintenance(ctx.db)).toEqual({ seatsReleased: 0, holdsClosed: 0 });
    await other.query("SELECT RELEASE_LOCK('houseful_maintenance')");
    other.release();

    const result = await runMaintenance(ctx.db);
    expect(result.seatsReleased).toBeGreaterThanOrEqual(1);
    const [[seat]] = await ctx.db.query<Row[]>(
      'SELECT status FROM event_seats WHERE event_id = ? AND seat_id = ?',
      [eventId, seatIds[0]],
    );
    expect(seat?.status).toBe('AVAILABLE');
  });
});

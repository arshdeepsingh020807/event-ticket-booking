import { fileURLToPath } from 'node:url';
import { eventBody, venueBody } from '@houseful/shared';
import { loadEnv, type Env } from '../src/config/env.js';
import { migrate } from '../src/db/migrate.js';
import { createPool, withTransaction, type Db, type Row } from '../src/db/pool.js';
import { AdminRepository } from '../src/repositories/admin-repository.js';
import { assignTiers } from '../src/services/admin-service.js';
import { hashPassword } from '../src/services/auth-service.js';
import { slugify } from '../src/utils/ids.js';
import { categories, events, venues } from './data.js';

const TABLES = [
  'node_stats',
  'rate_limits',
  'audit_logs',
  'booking_failures',
  'notification_attempts',
  'notification_outbox',
  'idempotency_keys',
  'booking_items',
  'event_seats',
  'bookings',
  'seat_holds',
  'price_tiers',
  'events',
  'seats',
  'sections',
  'venues',
  'categories',
  'users',
];

export const DEMO_USERS = [
  { name: 'Houseful Admin', email: 'admin@houseful.example', role: 'ADMIN' as const },
  { name: 'Asha Verma', email: 'asha@houseful.example', role: 'USER' as const },
  { name: 'Rohan Iyer', email: 'rohan@houseful.example', role: 'USER' as const },
];

/** Converts "in N days at HH:MM IST" to an absolute instant. */
function istInstant(inDays: number, at: string, from = new Date()): Date {
  const ist = new Date(from.getTime() + 5.5 * 3_600_000);
  const day = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + inDays))
    .toISOString()
    .slice(0, 10);
  return new Date(`${day}T${at}:00+05:30`);
}

export async function seed(db: Db, password: string, now = new Date()) {
  const admin = new AdminRepository(db);
  const passwordHash = await hashPassword(password);
  for (const u of DEMO_USERS) {
    await db.query(
      'INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, (SELECT id FROM roles WHERE name = ?))',
      [u.name, u.email, passwordHash, u.role],
    );
  }
  for (const [order, c] of categories.entries()) {
    await db.query('INSERT INTO categories (slug, name, sort_order) VALUES (?, ?, ?)', [
      c.slug,
      c.name,
      order,
    ]);
  }
  const [categoryRows] = await db.query<Row[]>('SELECT id, slug FROM categories');
  const categoryId = new Map(categoryRows.map((r) => [r.slug as string, r.id as number]));

  const venueIds = new Map<string, number>();
  for (const { key, ...v } of venues) {
    venueIds.set(key, await withTransaction(db, (tx) => admin.createVenue(tx, venueBody.parse(v))));
  }

  for (const e of events) {
    const venueId = venueIds.get(e.venue) as number;
    const [sections] = await db.query<Row[]>('SELECT id, code FROM sections WHERE venue_id = ?', [venueId]);
    const sectionId = new Map(sections.map((s) => [s.code as string, s.id as number]));
    const startsAt = istInstant(e.inDays, e.at, now);
    const body = eventBody.parse({
      title: e.title,
      categoryId: categoryId.get(e.category),
      venueId,
      organiser: e.organiser,
      description: e.description,
      imageKey: e.imageKey,
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + e.hours * 3_600_000).toISOString(),
      saleStartsAt: new Date(now.getTime() - 86_400_000).toISOString(),
      status: e.status,
      isFeatured: e.isFeatured,
      isFlashSale: e.isFlashSale,
      flashSaleEndsAt: e.flashHours ? new Date(now.getTime() + e.flashHours * 3_600_000).toISOString() : null,
      tiers: e.tiers,
      tierRules: e.rules.map((r) => ({
        sectionId: sectionId.get(r.section),
        tierName: r.tier,
        ...(r.rows ? { rows: r.rows } : {}),
      })),
    });
    await withTransaction(db, async (tx) => {
      const seats = await admin.venueSeats(tx, venueId);
      const seatTiers = assignTiers(
        seats,
        body.tierRules,
        body.tiers.map((t) => t.name),
      );
      await admin.createEvent(tx, body, `${slugify(body.title)}-${body.startsAt.slice(0, 10)}`, seatTiers);
    });
  }
}

export async function truncateAll(db: Db) {
  const conn = await db.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of TABLES) await conn.query(`TRUNCATE TABLE ${t}`);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

function seedPassword(env: Env): string {
  const password = process.env.SEED_PASSWORD;
  if (password && password.length >= 10) return password;
  if (env.NODE_ENV === 'production')
    throw new Error('Set SEED_PASSWORD (10+ characters) to seed a production database');
  return 'houseful-demo-2026';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = loadEnv();
  await migrate(env);
  const db = createPool(env);
  const [[existing]] = await db.query<Row[]>('SELECT COUNT(*) AS n FROM events');
  if (Number(existing?.n) > 0 && !process.argv.includes('--reset')) {
    // eslint-disable-next-line no-console -- CLI output
    console.log('Database already has events; run with --reset to wipe and reseed.');
  } else {
    await truncateAll(db);
    await seed(db, seedPassword(env));
    // eslint-disable-next-line no-console -- CLI output
    console.log(`Seeded ${venues.length} venues, ${events.length} events and ${DEMO_USERS.length} users.`);
  }
  await db.end();
}

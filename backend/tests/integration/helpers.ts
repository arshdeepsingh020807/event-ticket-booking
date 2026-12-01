import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import jwt from 'jsonwebtoken';
import mysql from 'mysql2/promise';
import type { ResultSetHeader } from 'mysql2';
import { createApp } from '../../src/app.js';
import { loadEnv, type Env } from '../../src/config/env.js';
import { createPool, type Db, type Row } from '../../src/db/pool.js';
import type { InstanceIdentity } from '../../src/monitoring/instance.js';
import { createLogger } from '../../src/utils/logger.js';

export const TEST_DB = 'houseful_test';
export const SEED_PASSWORD = 'houseful-test-password';
export const CSRF = 'c'.repeat(43);

export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: 'test',
    DB_HOST: process.env.DB_HOST ?? '127.0.0.1',
    DB_PORT: process.env.DB_PORT ?? '3307',
    DB_USER: process.env.DB_USER ?? 'houseful',
    DB_PASSWORD: process.env.DB_PASSWORD ?? 'houseful-local',
    DB_NAME: TEST_DB,
    DB_TLS: 'unverified',
    JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256-signing',
    COOKIE_SECURE: 'false',
    DB_QUEUE_LIMIT: '0',
    ...overrides,
  });
}

export const rootConnection = () =>
  mysql.createConnection({
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3307),
    user: 'root',
    password: process.env.MYSQL_ROOT_PASSWORD ?? 'root-local',
    ssl: { rejectUnauthorized: false },
    multipleStatements: true,
  });

export const identity: InstanceIdentity = {
  instanceId: 'test-node',
  availabilityZone: 'local',
  onEc2: false,
  publicLabel: 'node-test',
};

export interface TestContext {
  env: Env;
  db: Db;
  server: Server;
  url: string;
  close: () => Promise<void>;
}

export async function startTestApp(overrides: Record<string, string> = {}): Promise<TestContext> {
  const env = testEnv(overrides);
  const db = createPool(env);
  const server = createServer(createApp({ env, db, logger: createLogger(env), identity }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    env,
    db,
    server,
    url: `http://127.0.0.1:${port}/api`,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await db.end();
    },
  };
}

/** Session cookie + matching CSRF pair, minted directly so tests can act as many users without slow password hashing. */
export function sessionFor(env: Env, user: { id: number; role?: 'USER' | 'ADMIN'; name?: string }) {
  const token = jwt.sign({ role: user.role ?? 'USER', name: user.name ?? 'Test' }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: String(user.id),
    issuer: 'houseful',
    expiresIn: '1h',
  });
  return { cookie: `hf_session=${token}; hf_csrf=${CSRF}`, 'x-csrf-token': CSRF };
}

export async function createUsers(db: Db, count: number, prefix = 'load'): Promise<number[]> {
  const tag = `${prefix}${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const rows = Array.from({ length: count }, (_, i) => [
    `User ${i}`,
    `${tag}-${i}@example.com`,
    'not-a-usable-hash',
    1,
  ]);
  const [result] = await db.query<ResultSetHeader>(
    'INSERT INTO users (name, email, password_hash, role_id) VALUES ?',
    [rows],
  );
  return Array.from({ length: count }, (_, i) => result.insertId + i);
}

export async function adminId(db: Db): Promise<number> {
  const [[r]] = await db.query<Row[]>("SELECT id FROM users WHERE email = 'admin@houseful.example'");
  return r?.id as number;
}

/** Picks an on-sale event and returns its seat ids in the order the API returns them. */
export async function eventSeats(db: Db, title: string): Promise<{ eventId: number; seatIds: number[] }> {
  const [[e]] = await db.query<Row[]>('SELECT id FROM events WHERE title = ?', [title]);
  const [seats] = await db.query<Row[]>(
    'SELECT seat_id FROM event_seats WHERE event_id = ? ORDER BY seat_id',
    [e?.id],
  );
  return { eventId: e?.id as number, seatIds: seats.map((s) => s.seat_id as number) };
}

export async function api(
  url: string,
  path: string,
  init: { method?: string; headers?: Record<string, string>; body?: unknown } = {},
): Promise<{ status: number; body: any; headers: Headers }> {
  const res = await fetch(url + path, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...init.headers },
    body: init.body === undefined ? null : JSON.stringify(init.body),
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Non-JSON bodies (PDF, SVG) are returned as text.
  }
  return { status: res.status, body, headers: res.headers };
}

/** Resets all seat inventory of one event so tests do not depend on each other. */
export async function resetEvent(db: Db, eventId: number) {
  const conn = await db.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    await conn.query('DELETE bi FROM booking_items bi WHERE bi.event_id = ?', [eventId]);
    await conn.query(
      "UPDATE event_seats SET status = 'AVAILABLE', hold_id = NULL, held_until = NULL, booking_id = NULL WHERE event_id = ?",
      [eventId],
    );
    await conn.query(
      'DELETE o FROM notification_outbox o JOIN bookings b ON b.id = o.booking_id WHERE b.event_id = ?',
      [eventId],
    );
    await conn.query('DELETE FROM bookings WHERE event_id = ?', [eventId]);
    await conn.query('DELETE FROM seat_holds WHERE event_id = ?', [eventId]);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

/** Database-level invariants that must hold no matter what the API did. */
export async function assertInventoryConsistent(db: Db, eventId: number) {
  const [[dupes]] = await db.query<Row[]>(
    'SELECT COUNT(*) AS n FROM (SELECT seat_id FROM booking_items WHERE event_id = ? AND active = 1 GROUP BY seat_id HAVING COUNT(*) > 1) d',
    [eventId],
  );
  const [[mismatch]] = await db.query<Row[]>(
    `SELECT COUNT(*) AS n FROM event_seats es
     LEFT JOIN booking_items bi ON bi.event_id = es.event_id AND bi.seat_id = es.seat_id AND bi.active = 1
     WHERE es.event_id = ? AND ((es.status = 'BOOKED') <> (bi.id IS NOT NULL))`,
    [eventId],
  );
  const [[partialHolds]] = await db.query<Row[]>(
    `SELECT COUNT(*) AS n FROM seat_holds h
     WHERE h.event_id = ? AND h.status = 'ACTIVE' AND h.expires_at > NOW(6)
       AND h.seat_count <> (SELECT COUNT(*) FROM event_seats es WHERE es.hold_id = h.id AND es.status = 'HELD')`,
    [eventId],
  );
  return {
    duplicateBookings: Number(dupes?.n),
    bookedWithoutItem: Number(mismatch?.n),
    partialHolds: Number(partialHolds?.n),
  };
}

/** Starts a cookie session the way a browser does: fetch any page to receive the CSRF cookie first. */
export async function browserSession(url: string) {
  const jar = new Map<string, string>();
  const send = async (path: string, init: { method?: string; body?: unknown; csrf?: boolean } = {}) => {
    const headers: Record<string, string> = { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') };
    if (init.csrf !== false && jar.has('hf_csrf')) headers['x-csrf-token'] = jar.get('hf_csrf') as string;
    const res = await api(url, path, {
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

import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool, type Db, type Row } from '../../src/db/pool.js';
import { api, assertInventoryConsistent, createUsers, eventSeats, sessionFor, testEnv } from './helpers.js';

const BACKEND = fileURLToPath(new URL('../..', import.meta.url));
const env = testEnv();
let db: Db;
const nodes: { proc: ChildProcess; url: string; output: string[] }[] = [];

async function startNode(port: number, label: string) {
  const output: string[] = [];
  const proc = spawn(process.execPath, ['--conditions=development', '--import', 'tsx', 'src/server.ts'], {
    cwd: BACKEND,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(port),
      NODE_LABEL: label,
      DB_HOST: env.DB_HOST,
      DB_PORT: String(env.DB_PORT),
      DB_USER: env.DB_USER,
      DB_PASSWORD: env.DB_PASSWORD,
      DB_NAME: env.DB_NAME,
      DB_TLS: 'unverified',
      DB_QUEUE_LIMIT: '0',
      JWT_SECRET: env.JWT_SECRET,
      COOKIE_SECURE: 'false',
    },
  });
  proc.stdout.on('data', (d: Buffer) => output.push(d.toString()));
  proc.stderr.on('data', (d: Buffer) => output.push(d.toString()));
  const url = `http://127.0.0.1:${port}/api`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${url}/health/ready`)).ok) return { proc, url, output };
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  proc.kill('SIGKILL');
  throw new Error(`${label} did not become ready:\n${output.join('')}`);
}

beforeAll(async () => {
  db = createPool(env);
  nodes.push(await startNode(3911, 'node-a'), await startNode(3912, 'node-b'));
});

afterAll(async () => {
  for (const n of nodes) if (n.proc.exitCode === null) n.proc.kill('SIGKILL');
  await db.end();
});

describe('two API instances sharing one database', () => {
  it('serves from both instances and still books a contested seat exactly once', async () => {
    const { eventId, seatIds } = await eventSeats(db, 'Gujarat Giants vs Kolkata Comets');
    const seat = seatIds[0] as number;
    const users = await createUsers(db, 500, 'multi');
    const results = await Promise.all(
      users.map((id, i) => {
        const node = nodes[i % 2]!;
        return api(node.url, '/holds', {
          headers: sessionFor(env, { id }),
          body: { eventId, seatIds: [seat] },
        });
      }),
    );
    const winners = results.filter((r) => r.status === 201);
    expect(winners).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(499);
    expect(new Set(results.map((r) => r.headers.get('x-backend-node'))).size).toBe(2);

    // Confirm on the *other* instance than the one that created the hold: no instance-local state is involved.
    const winnerIndex = results.findIndex((r) => r.status === 201);
    const other = nodes[(winnerIndex + 1) % 2]!;
    const confirm = await api(other.url, '/bookings', {
      headers: {
        ...sessionFor(env, { id: users[winnerIndex] as number }),
        'idempotency-key': 'cross-node-key',
      },
      body: {
        holdId: winners[0]?.body.data.id,
        customer: { name: 'Cross Node', email: 'x@example.com', phone: '9876543210' },
        paymentMethod: 'DEMO_CARD',
      },
    });
    expect(confirm.status).toBe(201);
    expect(await assertInventoryConsistent(db, eventId)).toEqual({
      duplicateBookings: 0,
      bookedWithoutItem: 0,
      partialHolds: 0,
    });
  });

  it('records per-instance traffic in node_stats and shuts down cleanly on SIGTERM', async () => {
    for (const node of nodes) {
      node.proc.kill('SIGTERM');
      // Exit code 0 is only reached at the end of the drain sequence in server.ts.
      const [code] = (await once(node.proc, 'exit')) as [number | null];
      expect(code).toBe(0);
    }
    const [rows] = await db.query<Row[]>(
      "SELECT instance_id, SUM(requests) AS n FROM node_stats WHERE instance_id IN ('node-a', 'node-b') GROUP BY instance_id",
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(Number(r.n)).toBeGreaterThan(200);
  });
});

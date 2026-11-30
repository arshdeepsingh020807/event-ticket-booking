import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { loadEnv } from './config/env.js';
import { isLoadTest } from './middleware/rate-limit.js';
import { errorHandler } from './middleware/request.js';
import { alignSeries, metricSpecs, minuteTimeline } from './monitoring/monitoring-service.js';
import { fulltextQuery } from './repositories/catalog-repository.js';
import { assignTiers } from './services/admin-service.js';
import { AppError } from './utils/errors.js';
import { bookingReference, randomToken, slugify } from './utils/ids.js';
import { createLogger } from './utils/logger.js';
import { TtlCache } from './utils/ttl-cache.js';
import { backoffSeconds, renderMessage } from './workers/outbox-worker.js';

const baseEnv = { DB_PASSWORD: 'x', JWT_SECRET: 'j'.repeat(32) };

describe('configuration', () => {
  it('applies defaults and picks verified TLS in production', () => {
    expect(loadEnv(baseEnv)).toMatchObject({
      PORT: 3000,
      DB_POOL_SIZE: 15,
      HOLD_SECONDS: 300,
      DB_TLS: 'unverified',
    });
    expect(loadEnv({ ...baseEnv, NODE_ENV: 'production' }).DB_TLS).toBe('rds');
  });

  it('refuses unsafe production settings and names missing fields without values', () => {
    expect(() => loadEnv({ ...baseEnv, NODE_ENV: 'production', ENABLE_TEST_ROUTES: 'true' })).toThrow(
      /ENABLE_TEST_ROUTES/,
    );
    expect(() => loadEnv({ ...baseEnv, NODE_ENV: 'production', DB_TLS: 'unverified' })).toThrow(/TLS/);
    expect(() => loadEnv({ DB_PASSWORD: 'secret-value', JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    expect(() => loadEnv({ DB_PASSWORD: 'secret-value', JWT_SECRET: 'short' })).not.toThrow(/secret-value/);
  });
});

describe('assignTiers', () => {
  const seats = [
    { id: 1, sectionId: 10, row: 'A' },
    { id: 2, sectionId: 10, row: 'B' },
    { id: 3, sectionId: 20, row: 'A' },
  ];

  it('lets later rules override earlier ones', () => {
    const result = assignTiers(
      seats,
      [
        { sectionId: 10, tierName: 'Silver' },
        { sectionId: 20, tierName: 'Silver' },
        { sectionId: 10, tierName: 'Gold', rows: ['A'] },
      ],
      ['Gold', 'Silver'],
    );
    expect(result).toEqual([
      { seatId: 1, tierName: 'Gold' },
      { seatId: 2, tierName: 'Silver' },
      { seatId: 3, tierName: 'Silver' },
    ]);
  });

  it('rejects unknown tiers and unpriced seats', () => {
    expect(() => assignTiers(seats, [{ sectionId: 10, tierName: 'Platinum' }], ['Gold'])).toThrow(
      /Unknown tier/,
    );
    expect(() => assignTiers(seats, [{ sectionId: 10, tierName: 'Gold' }], ['Gold'])).toThrow(
      /1 seats have no price tier/,
    );
  });
});

describe('CloudWatch alignment', () => {
  const end = new Date('2026-12-01T10:05:30Z');
  const timeline = minuteTimeline(end, 4);

  it('builds a minute timeline ending at the current minute', () => {
    expect(timeline).toEqual([
      '2026-12-01T10:02:00.000Z',
      '2026-12-01T10:03:00.000Z',
      '2026-12-01T10:04:00.000Z',
      '2026-12-01T10:05:00.000Z',
    ]);
  });

  it('fills real zeros for counts but leaves unpublished minutes empty', () => {
    const published = Date.parse('2026-12-01T10:04:00Z');
    const series = alignSeries(timeline, [new Date('2026-12-01T10:02:00Z')], [12], {
      count: true,
      scale: 1,
      publishedUntil: published,
    });
    expect(series.map(([, v]) => v)).toEqual([12, 0, 0, null]);
  });

  it('never invents values for gauges and converts seconds to milliseconds', () => {
    const series = alignSeries(timeline, [new Date('2026-12-01T10:03:00Z')], [0.1234], {
      count: false,
      scale: 1000,
      publishedUntil: Date.now(),
    });
    expect(series.map(([, v]) => v)).toEqual([null, 123.4, null, null]);
  });

  it('asks for p95 and p99 latency and only adds RDS metrics when configured', () => {
    const ctx = {
      albSuffix: 'app/x/1',
      targetGroupSuffix: 'targetgroup/y/2',
      asgName: 'asg',
      rdsInstanceId: undefined,
    };
    const stats = metricSpecs(ctx).map((s) => s.stat);
    expect(stats).toEqual(expect.arrayContaining(['p95', 'p99']));
    expect(metricSpecs(ctx).some((s) => s.namespace === 'AWS/RDS')).toBe(false);
    expect(
      metricSpecs({ ...ctx, rdsInstanceId: 'db' }).filter((s) => s.namespace === 'AWS/RDS'),
    ).toHaveLength(2);
  });
});

describe('outbox helpers', () => {
  it('backs off exponentially', () => {
    expect([1, 2, 3, 4].map(backoffSeconds)).toEqual([10, 20, 40, 80]);
  });

  it('renders a confirmation without unmasked personal data', () => {
    const { subject, body } = renderMessage({
      id: 1,
      type: 'BOOKING_CONFIRMED',
      attempts: 0,
      payload: {
        reference: 'HF12345678',
        event: 'Show',
        startsAt: '2026-12-04T15:30:00Z',
        venue: 'Hall, Mumbai',
        seats: ['ORC A1'],
        total: 247080,
        customer: 'a***@x.com',
      },
    });
    expect(subject).toBe('Houseful booking HF12345678 confirmed');
    expect(body).toContain('4 Dec 2026, 9:00 pm IST');
    expect(body).toContain('₹2,470.80');
    expect(body).toContain('no money was charged');
  });
});

describe('search sanitising', () => {
  it('keeps only words and makes each a required prefix', () => {
    expect(fulltextQuery('Neon  monsoon!')).toBe('+neon* +monsoon*');
    expect(fulltextQuery("' OR 1=1 --")).toBe('+or*');
    expect(fulltextQuery('% _ -')).toBeNull();
    expect(fulltextQuery('a b c d e f g h i j k')).toBeNull();
  });
});

describe('ids', () => {
  it('generates readable references and 128-bit tokens', () => {
    expect(bookingReference()).toMatch(/^HF[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(randomToken()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(slugify('Hamlet, Retold — Ünïcode!')).toBe('hamlet-retold-unicode');
  });
});

describe('TtlCache', () => {
  it('shares in-flight loads, expires entries and forgets failures', async () => {
    vi.useFakeTimers();
    const cache = new TtlCache<number>(1000);
    const load = vi.fn().mockResolvedValue(1);
    await Promise.all([cache.get('k', load), cache.get('k', load)]);
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1001);
    await cache.get('k', load);
    expect(load).toHaveBeenCalledTimes(2);
    const failing = vi.fn().mockRejectedValueOnce(new Error('db')).mockResolvedValue(2);
    await expect(cache.get('f', failing)).rejects.toThrow('db');
    expect(await cache.get('f', failing)).toBe(2);
    vi.useRealTimers();
  });
});

describe('load-test bypass', () => {
  const req = (key?: string) => ({ get: () => key }) as unknown as Request;
  it('only matches the exact configured key', () => {
    const env = loadEnv({ ...baseEnv, LOADTEST_KEY: 'k'.repeat(32) });
    expect(isLoadTest(req('k'.repeat(32)), env)).toBe(true);
    expect(isLoadTest(req('k'.repeat(31)), env)).toBe(false);
    expect(isLoadTest(req(undefined), env)).toBe(false);
    expect(isLoadTest(req('anything'), loadEnv(baseEnv))).toBe(false);
  });
});

describe('error handler', () => {
  const run = (err: unknown) => {
    const res = {
      headersSent: false,
      statusCode: 0,
      body: undefined as unknown,
      headers: {} as Record<string, string>,
    };
    const response = {
      get headersSent() {
        return res.headersSent;
      },
      setHeader: (k: string, v: string) => (res.headers[k] = v),
      status(code: number) {
        res.statusCode = code;
        return this;
      },
      json(body: unknown) {
        res.body = body;
        return this;
      },
    } as unknown as Response;
    const logger = createLogger({ LOG_LEVEL: 'silent', NODE_ENV: 'test' });
    errorHandler(logger)(err, { requestId: 'rid' } as unknown as Request, response, () => undefined);
    return res;
  };

  it('maps domain, validation and unknown errors without leaking internals', () => {
    expect(run(new AppError('SEATS_UNAVAILABLE', 'taken', { seatIds: [1] }))).toMatchObject({
      statusCode: 409,
      body: {
        error: { code: 'SEATS_UNAVAILABLE', message: 'taken', requestId: 'rid', details: { seatIds: [1] } },
      },
    });
    const zod = z.object({ a: z.number() }).safeParse({ a: 'x' });
    expect(run(zod.error).statusCode).toBe(422);
    const internal = run(new Error('ER_SOMETHING at /app/src/db.ts:42'));
    expect(internal.statusCode).toBe(500);
    expect(JSON.stringify(internal.body)).not.toContain('ER_SOMETHING');
    expect(run(Object.assign(new Error('x'), { code: 'POOL_ENQUEUELIMIT' }))).toMatchObject({
      statusCode: 503,
      headers: { 'Retry-After': '2' },
    });
  });
});

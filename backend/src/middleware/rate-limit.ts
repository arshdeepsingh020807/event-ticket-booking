import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import {
  ipKeyGenerator,
  rateLimit,
  type IncrementResponse,
  type Options,
  type Store,
} from 'express-rate-limit';
import type { Env } from '../config/env.js';
import type { Db, Row } from '../db/pool.js';
import { AppError } from '../utils/errors.js';

/** Fixed-window counters in MySQL, so a limit holds no matter which instance the ALB picks. */
class MySqlStore implements Store {
  windowMs = 60_000;
  readonly localKeys = false;

  constructor(
    private readonly db: Db,
    readonly prefix: string,
  ) {}

  init(options: Options) {
    this.windowMs = options.windowMs;
  }

  async increment(key: string): Promise<IncrementResponse> {
    const bucket = `${this.prefix}:${key}`.slice(0, 160);
    const seconds = this.windowMs / 1000;
    await this.db.execute(
      `INSERT INTO rate_limits (bucket, hits, reset_at) VALUES (?, 1, NOW(6) + INTERVAL ? SECOND)
       ON DUPLICATE KEY UPDATE
         hits = IF(reset_at <= NOW(6), 1, hits + 1),
         reset_at = IF(reset_at <= NOW(6), NOW(6) + INTERVAL ? SECOND, reset_at)`,
      [bucket, seconds, seconds],
    );
    const [[row]] = await this.db.execute<Row[]>('SELECT hits, reset_at FROM rate_limits WHERE bucket = ?', [
      bucket,
    ]);
    return { totalHits: Number(row?.hits ?? 1), resetTime: row?.reset_at as Date | undefined };
  }

  async decrement(key: string) {
    await this.db.execute('UPDATE rate_limits SET hits = GREATEST(hits - 1, 0) WHERE bucket = ?', [
      `${this.prefix}:${key}`,
    ]);
  }

  async resetKey(key: string) {
    await this.db.execute('DELETE FROM rate_limits WHERE bucket = ?', [`${this.prefix}:${key}`]);
  }
}

export function isLoadTest(req: Request, env: Env): boolean {
  const sent = req.get('x-loadtest-key');
  if (!env.LOADTEST_KEY || !sent) return false;
  const [a, b] = [Buffer.from(sent), Buffer.from(env.LOADTEST_KEY)];
  return a.length === b.length && timingSafeEqual(a, b);
}

const reject = (message: string) => () => {
  throw new AppError('RATE_LIMITED', message);
};

export function createRateLimiters(db: Db, env: Env) {
  const skip = (req: Request) => env.NODE_ENV === 'test' || isLoadTest(req, env);
  const ip = (req: Request) => ipKeyGenerator(req.ip ?? 'unknown');

  return {
    /** Cheap per-instance flood guard; not exact across instances, which is acceptable for this purpose. */
    global: rateLimit({
      windowMs: 60_000,
      limit: 600,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip,
      keyGenerator: ip,
      handler: reject('Too many requests. Please slow down.'),
    }),
    auth: rateLimit({
      windowMs: 15 * 60_000,
      limit: 10,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip,
      skipSuccessfulRequests: true,
      keyGenerator: ip,
      store: new MySqlStore(db, 'auth'),
      handler: reject('Too many sign-in attempts. Try again in 15 minutes.'),
    }),
    holds: rateLimit({
      windowMs: 60_000,
      limit: 30,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip,
      keyGenerator: (req) => `u${req.user?.id ?? ip(req)}`,
      store: new MySqlStore(db, 'holds'),
      handler: reject('You are changing seats too quickly. Please wait a moment.'),
    }),
  };
}

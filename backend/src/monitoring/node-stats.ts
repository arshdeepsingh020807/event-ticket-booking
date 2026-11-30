import type { NextFunction, Request, Response } from 'express';
import type { Db } from '../db/pool.js';
import type { Logger } from '../utils/logger.js';

interface Bucket {
  requests: number;
  errors4xx: number;
  errors5xx: number;
  latencySum: number;
  latencyMax: number;
}

const minuteOf = (ms: number) => new Date(Math.floor(ms / 60_000) * 60_000);
const emptyBucket = (): Bucket => ({ requests: 0, errors4xx: 0, errors5xx: 0, latencySum: 0, latencyMax: 0 });

/** Counts this instance's API traffic per minute and periodically adds it to the shared node_stats table. */
export class NodeStats {
  private buckets = new Map<number, Bucket>();
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly db: Db,
    private readonly instanceId: string,
    private readonly az: string,
    private readonly logger: Logger,
  ) {}

  middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/health')) return next();
      const started = performance.now();
      res.on('finish', () => this.record(res.statusCode, performance.now() - started));
      next();
    };
  }

  record(status: number, latencyMs: number, at = Date.now()) {
    const key = minuteOf(at).getTime();
    const b = this.buckets.get(key) ?? emptyBucket();
    b.requests++;
    if (status >= 500) b.errors5xx++;
    else if (status >= 400) b.errors4xx++;
    b.latencySum += Math.round(latencyMs);
    b.latencyMax = Math.max(b.latencyMax, Math.round(latencyMs));
    this.buckets.set(key, b);
  }

  async flush() {
    const pending = this.buckets;
    this.buckets = new Map();
    for (const [minute, b] of pending) {
      try {
        await this.db.query(
          `INSERT INTO node_stats (minute, instance_id, availability_zone, requests, errors_4xx, errors_5xx, latency_ms_sum, latency_ms_max, last_seen)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(6)) AS n
           ON DUPLICATE KEY UPDATE requests = node_stats.requests + n.requests, errors_4xx = node_stats.errors_4xx + n.errors_4xx,
             errors_5xx = node_stats.errors_5xx + n.errors_5xx, latency_ms_sum = node_stats.latency_ms_sum + n.latency_ms_sum,
             latency_ms_max = GREATEST(node_stats.latency_ms_max, n.latency_ms_max), last_seen = NOW(6)`,
          [
            new Date(minute),
            this.instanceId,
            this.az,
            b.requests,
            b.errors4xx,
            b.errors5xx,
            b.latencySum,
            b.latencyMax,
          ],
        );
      } catch (err) {
        this.logger.warn({ err }, 'node stats flush failed; counts for this interval are dropped');
      }
    }
  }

  start(everyMs = 15_000) {
    this.timer = setInterval(() => void this.flush(), everyMs);
    this.timer.unref();
  }

  async stop() {
    clearInterval(this.timer);
    await this.flush();
  }
}

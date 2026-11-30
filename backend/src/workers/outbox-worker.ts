import { formatINR } from '@houseful/shared';
import { withTransaction, type Db, type Row } from '../db/pool.js';
import type { Notifier } from '../services/notifier.js';
import type { Logger } from '../utils/logger.js';

export const MAX_ATTEMPTS = 5;
const BATCH = 10;
const LEASE_SECONDS = 60;

/** 10 s, 20 s, 40 s, 80 s between attempts. */
export const backoffSeconds = (attempts: number) => 10 * 2 ** Math.max(0, attempts - 1);

interface OutboxMessage {
  id: number;
  type: 'BOOKING_CONFIRMED' | 'BOOKING_CANCELLED';
  attempts: number;
  payload: Record<string, unknown>;
}

export function renderMessage(m: OutboxMessage): { subject: string; body: string } {
  const p = m.payload;
  const ref = String(p.reference);
  if (m.type === 'BOOKING_CANCELLED') {
    return {
      subject: `Houseful booking ${ref} cancelled`,
      body: `Booking ${ref} for ${String(p.event)} (${String(p.customer)}) was cancelled.`,
    };
  }
  const seats = Array.isArray(p.seats) ? p.seats.join(', ') : '';
  const when = new Date(String(p.startsAt)).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return {
    subject: `Houseful booking ${ref} confirmed`,
    body: [
      `Booking ${ref} is confirmed.`,
      `Event: ${String(p.event)}`,
      `When: ${when} IST`,
      `Where: ${String(p.venue)}`,
      `Seats: ${seats}`,
      `Total: ${formatINR(Number(p.total))} (demo payment, no money was charged)`,
      `Customer: ${String(p.customer)}`,
    ].join('\n'),
  };
}

/**
 * Publishes outbox rows. Rows are claimed with SKIP LOCKED and leased for 60 s, so several instances
 * can run this loop at once without picking the same row, and a crashed instance's rows are retried.
 * Delivery is therefore at-least-once.
 */
export class OutboxWorker {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  private stopped = false;

  constructor(
    private readonly db: Db,
    private readonly notifier: Notifier,
    private readonly logger: Logger,
    private readonly instanceId: string,
    private readonly pollMs: number,
  ) {}

  start() {
    this.stopped = false;
    this.schedule();
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.runOnce()
        .then(() => undefined)
        .catch((err: unknown) => this.logger.error({ err }, 'outbox tick failed'))
        .finally(() => this.schedule());
    }, this.pollMs);
  }

  async claim(): Promise<OutboxMessage[]> {
    return withTransaction(this.db, async (tx) => {
      const [rows] = await tx.query<Row[]>(
        `SELECT id, type, attempts, payload FROM notification_outbox
         WHERE status = 'PENDING' AND next_attempt_at <= NOW(6)
         ORDER BY next_attempt_at, id LIMIT ? FOR UPDATE SKIP LOCKED`,
        [BATCH],
      );
      if (rows.length === 0) return [];
      await tx.query(
        'UPDATE notification_outbox SET next_attempt_at = NOW(6) + INTERVAL ? SECOND WHERE id IN (?)',
        [LEASE_SECONDS, rows.map((r) => r.id as number)],
      );
      return rows.map((r) => ({
        id: r.id as number,
        type: r.type as OutboxMessage['type'],
        attempts: r.attempts as number,
        payload: r.payload as Record<string, unknown>,
      }));
    });
  }

  /** Returns how many messages were sent successfully. */
  async runOnce(): Promise<number> {
    let sent = 0;
    for (const message of await this.claim()) {
      const { subject, body } = renderMessage(message);
      const attempts = message.attempts + 1;
      try {
        const providerId = await this.notifier.publish(subject, body);
        await this.db.query(
          "UPDATE notification_outbox SET status = 'SENT', attempts = ?, sent_at = NOW(6), provider_message_id = ?, last_error = NULL WHERE id = ?",
          [attempts, providerId, message.id],
        );
        await this.recordAttempt(message.id, true, null, providerId);
        sent++;
      } catch (err) {
        const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
        const failed = attempts >= MAX_ATTEMPTS;
        await this.db.query(
          `UPDATE notification_outbox SET attempts = ?, last_error = ?, status = ?, next_attempt_at = NOW(6) + INTERVAL ? SECOND WHERE id = ?`,
          [attempts, error, failed ? 'FAILED' : 'PENDING', backoffSeconds(attempts), message.id],
        );
        await this.recordAttempt(message.id, false, error, null);
        this.logger.warn({ outboxId: message.id, attempts, failed, error }, 'notification publish failed');
      }
    }
    return sent;
  }

  private async recordAttempt(
    outboxId: number,
    succeeded: boolean,
    error: string | null,
    providerId: string | null,
  ) {
    await this.db.query(
      'INSERT INTO notification_attempts (outbox_id, succeeded, error, provider_message_id, instance_id) VALUES (?, ?, ?, ?, ?)',
      [outboxId, succeeded, error, providerId, this.instanceId],
    );
  }
}

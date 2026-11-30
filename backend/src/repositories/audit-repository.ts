import type { Db, Tx } from '../db/pool.js';

export class AuditRepository {
  constructor(private readonly db: Db) {}

  async record(
    conn: Db | Tx,
    entry: {
      actorId: number | null;
      action: string;
      entityType: string;
      entityId: string | number;
      details?: object;
      requestId?: string;
    },
  ) {
    await conn.query(
      'INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details, request_id) VALUES (?, ?, ?, ?, ?, ?)',
      [
        entry.actorId,
        entry.action,
        entry.entityType,
        String(entry.entityId),
        entry.details ? JSON.stringify(entry.details) : null,
        entry.requestId ?? null,
      ],
    );
  }

  /** Written after the failed transaction rolled back, so it never extends lock time. */
  async recordFailure(f: {
    userId: number | null;
    eventId: number | null;
    stage: 'HOLD' | 'CONFIRM';
    reason: string;
    seatCount: number;
    requestId: string;
  }) {
    await this.db.query(
      'INSERT INTO booking_failures (user_id, event_id, stage, reason, seat_count, request_id) VALUES (?, ?, ?, ?, ?, ?)',
      [f.userId, f.eventId, f.stage, f.reason, f.seatCount, f.requestId],
    );
  }
}

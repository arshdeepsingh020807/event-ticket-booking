import type { ResultSetHeader } from 'mysql2';
import type { Db, Row } from '../db/pool.js';
import type { Logger } from '../utils/logger.js';

const LOCK = 'houseful_maintenance';

/**
 * Frees seats of lapsed holds and prunes short-lived tables. This is housekeeping only:
 * booking correctness never depends on it, because every query already treats a lapsed hold as free.
 * The advisory lock lets one instance do the work per tick instead of all of them.
 */
export async function runMaintenance(db: Db): Promise<{ seatsReleased: number; holdsClosed: number }> {
  const conn = await db.getConnection();
  try {
    const [[lock]] = await conn.query<Row[]>('SELECT GET_LOCK(?, 0) AS ok', [LOCK]);
    if (lock?.ok !== 1) return { seatsReleased: 0, holdsClosed: 0 };
    try {
      const [seats] = await conn.query<ResultSetHeader>(
        "UPDATE event_seats SET status = 'AVAILABLE', hold_id = NULL, held_until = NULL WHERE status = 'HELD' AND held_until <= NOW(6) LIMIT 2000",
      );
      const [holds] = await conn.query<ResultSetHeader>(
        "UPDATE seat_holds SET status = 'RELEASED' WHERE status = 'ACTIVE' AND expires_at <= NOW(6) LIMIT 2000",
      );
      await conn.query('DELETE FROM rate_limits WHERE reset_at < NOW(6) - INTERVAL 1 HOUR LIMIT 5000');
      await conn.query('DELETE FROM idempotency_keys WHERE created_at < NOW(6) - INTERVAL 1 DAY LIMIT 5000');
      return { seatsReleased: seats.affectedRows, holdsClosed: holds.affectedRows };
    } finally {
      await conn.query('SELECT RELEASE_LOCK(?)', [LOCK]);
    }
  } finally {
    conn.release();
  }
}

export function startMaintenance(db: Db, logger: Logger, everyMs = 30_000) {
  const timer = setInterval(() => {
    runMaintenance(db)
      .then((r) => {
        if (r.seatsReleased || r.holdsClosed) logger.info(r, 'released lapsed holds');
      })
      .catch((err: unknown) => logger.error({ err }, 'maintenance failed'));
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}

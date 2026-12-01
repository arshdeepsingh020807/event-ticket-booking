import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Db } from '../db/pool.js';

/**
 * Test-only controls for end-to-end tests of expiry paths. Mounted only when ENABLE_TEST_ROUTES=true,
 * which configuration validation refuses in production.
 */
export function testRoutes(db: Db) {
  const router = Router();
  router.post('/expire-holds', async (req: Request, res: Response) => {
    const { eventId } = z.object({ eventId: z.number().int().positive() }).parse(req.body);
    await db.query(
      `UPDATE event_seats es JOIN seat_holds h ON h.id = es.hold_id
       SET es.held_until = NOW(6) - INTERVAL 1 SECOND, h.expires_at = NOW(6) - INTERVAL 1 SECOND
       WHERE es.event_id = ? AND es.status = 'HELD' AND h.status = 'ACTIVE'`,
      [eventId],
    );
    res.status(204).end();
  });
  return router;
}

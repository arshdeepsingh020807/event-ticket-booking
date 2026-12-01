import { Router, type Request, type Response } from 'express';
import type { Db } from '../db/pool.js';

/** Liveness (process up) and readiness (database reachable, not draining); the ALB checks readiness. */
export function healthRoutes(db: Db, isDraining: () => boolean) {
  const router = Router();
  router.get('/live', (_req, res) => res.json({ status: 'ok' }));
  // Fails while draining so the load balancer stops sending traffic before the process exits.
  router.get('/ready', async (_req: Request, res: Response) => {
    if (isDraining()) return res.status(503).json({ status: 'draining' });
    try {
      await db.query({ sql: 'SELECT 1', timeout: 2000 });
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'database unavailable' });
    }
  });
  return router;
}

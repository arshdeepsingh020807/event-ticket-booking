import { Router, type RequestHandler } from 'express';
import type { Env } from '../config/env.js';
import { authHandlers } from '../controllers/auth-controller.js';
import { requireAuth } from '../middleware/auth.js';
import type { AuthService } from '../services/auth-service.js';

export function authRoutes(env: Env, auth: AuthService, authLimit: RequestHandler) {
  const h = authHandlers(env, auth);
  const router = Router();
  router.post('/register', authLimit, h.register);
  router.post('/login', authLimit, h.login);
  router.post('/logout', h.logout);
  router.get('/session', h.session);
  router.get('/me', requireAuth, h.me);
  router.patch('/me', requireAuth, h.updateProfile);
  return router;
}

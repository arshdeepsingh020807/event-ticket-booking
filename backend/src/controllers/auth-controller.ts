import type { Request, Response } from 'express';
import { loginBody, profileBody, registerBody } from '@houseful/shared';
import type { Env } from '../config/env.js';
import { clearSession, issueSession } from '../middleware/auth.js';
import type { AuthService } from '../services/auth-service.js';
import { actor } from './http.js';

export function authHandlers(env: Env, auth: AuthService) {
  return {
    register: async (req: Request, res: Response) => {
      const user = await auth.register(registerBody.parse(req.body));
      issueSession(res, env, user);
      res.status(201).json({ data: user });
    },
    login: async (req: Request, res: Response) => {
      const user = await auth.login(loginBody.parse(req.body));
      issueSession(res, env, user);
      res.json({ data: user });
    },
    logout: (_req: Request, res: Response) => {
      clearSession(res, env);
      res.status(204).end();
    },
    /** Like /me but answers guests with null instead of 401, so the SPA can check the session without an error. */
    session: async (req: Request, res: Response) => {
      res
        .set('Cache-Control', 'private, no-store')
        .json({ data: req.user ? await auth.me(req.user.id).catch(() => null) : null });
    },
    me: async (req: Request, res: Response) => {
      res.json({ data: await auth.me(actor(req).id) });
    },
    updateProfile: async (req: Request, res: Response) => {
      const user = await auth.updateProfile(actor(req).id, profileBody.parse(req.body));
      issueSession(res, env, user);
      res.json({ data: user });
    },
  };
}

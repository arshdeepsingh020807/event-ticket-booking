import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { roles, type Role } from '@houseful/shared';
import type { Env } from '../config/env.js';
import type { Db, Row } from '../db/pool.js';
import { AppError } from '../utils/errors.js';

export const SESSION_COOKIE = 'hf_session';
export const CSRF_COOKIE = 'hf_csrf';
export const CSRF_HEADER = 'x-csrf-token';
const ISSUER = 'houseful';

interface SessionClaims {
  sub: string;
  role: Role;
  name: string;
}

export function issueSession(res: Response, env: Env, user: { id: number; role: Role; name: string }) {
  const token = jwt.sign(
    { role: user.role, name: user.name } satisfies Omit<SessionClaims, 'sub'>,
    env.JWT_SECRET,
    {
      algorithm: 'HS256',
      subject: String(user.id),
      issuer: ISSUER,
      expiresIn: `${env.SESSION_HOURS}h`,
    },
  );
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/',
    maxAge: env.SESSION_HOURS * 3_600_000,
  });
}

export function clearSession(res: Response, env: Env) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/',
  });
}

/** Decodes the session cookie if present; never rejects, so public routes still work for guests. */
export function readSession(env: Env) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token: unknown = req.cookies[SESSION_COOKIE];
    if (typeof token === 'string') {
      try {
        const claims = jwt.verify(token, env.JWT_SECRET, {
          algorithms: ['HS256'],
          issuer: ISSUER,
        }) as jwt.JwtPayload & Partial<SessionClaims>;
        const id = Number(claims.sub);
        if (Number.isSafeInteger(id) && roles.includes(claims.role as Role)) {
          req.user = { id, role: claims.role as Role, name: claims.name ?? '' };
        }
      } catch {
        // Expired or tampered tokens are treated as anonymous; protected routes answer 401.
      }
    }
    next();
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in to continue');
  next();
}

/** Admin rights are re-read from the database so a demoted admin loses access before the token expires. */
export function requireAdmin(db: Db) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in to continue');
    const [[row]] = await db.query<Row[]>(
      'SELECT r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?',
      [req.user.id],
    );
    if (row?.role !== 'ADMIN') throw new AppError('FORBIDDEN', 'You do not have access to this area');
    next();
  };
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit CSRF protection: a readable random cookie must be echoed in a header on every
 * state-changing request. A cross-site page can neither read the cookie nor set the header.
 */
export function csrf(env: Env) {
  return (req: Request, res: Response, next: NextFunction) => {
    let token: unknown = req.cookies[CSRF_COOKIE];
    if (typeof token !== 'string' || token.length !== 43) {
      token = randomBytes(32).toString('base64url');
      res.cookie(CSRF_COOKIE, token, { secure: env.COOKIE_SECURE, sameSite: 'strict', path: '/' });
      if (!SAFE_METHODS.has(req.method))
        throw new AppError('CSRF_INVALID', 'Security token missing. Please retry.');
    }
    if (!SAFE_METHODS.has(req.method)) {
      const header = req.get(CSRF_HEADER) ?? '';
      const a = Buffer.from(header);
      const b = Buffer.from(token as string);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw new AppError('CSRF_INVALID', 'Security token mismatch. Please refresh and retry.');
      }
    }
    next();
  };
}

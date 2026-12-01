import type { Request } from 'express';
import { AppError } from '../utils/errors.js';

export const pageMeta = (page: number, pageSize: number, total: number) => ({
  page,
  pageSize,
  total,
  totalPages: Math.max(1, Math.ceil(total / pageSize)),
});

/** The signed-in user; only used behind requireAuth, so a missing user is a programming error surfaced as 401. */
export function actor(req: Request) {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in to continue');
  return req.user;
}

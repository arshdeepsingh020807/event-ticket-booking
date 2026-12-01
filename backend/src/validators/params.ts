import { z } from 'zod';
import { AppError } from '../utils/errors.js';

/**
 * URL path parameters. Request bodies and query strings are validated with the shared contract schemas
 * (@houseful/shared), so the API and the SPA can never disagree about a shape.
 */
export const idParam = z.coerce.number().int().positive();
export const slugParam = z.string().regex(/^[a-z0-9-]{1,160}$/);
export const referenceParam = z.string().regex(/^HF[0-9A-Z]{8}$/);
export const holdParam = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

/** A malformed id can never match a record, so it is reported as "not found" rather than a validation error. */
export function param<T>(schema: z.ZodType<T>, value: unknown, what: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError('NOT_FOUND', `${what} not found`);
  return parsed.data;
}

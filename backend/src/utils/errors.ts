import type { ErrorCode } from '@houseful/shared';

const statusByCode: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 422,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  CSRF_INVALID: 403,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  INVALID_CREDENTIALS: 401,
  SEATS_UNAVAILABLE: 409,
  HOLD_LIMIT: 409,
  HOLD_EXPIRED: 410,
  HOLD_NOT_FOUND: 404,
  SALES_CLOSED: 409,
  IDEMPOTENCY_CONFLICT: 422,
  CANCELLATION_CLOSED: 409,
  RATE_LIMITED: 429,
  TIMEOUT: 503,
  UNAVAILABLE: 503,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.status = statusByCode[code];
  }
}

export const notFound = (what: string) => new AppError('NOT_FOUND', `${what} not found`);

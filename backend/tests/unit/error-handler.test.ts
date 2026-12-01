import type { Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { errorHandler } from '../../src/middleware/request.js';
import { AppError } from '../../src/utils/errors.js';
import { createLogger } from '../../src/utils/logger.js';

describe('error handler', () => {
  const run = (err: unknown) => {
    const res = {
      headersSent: false,
      statusCode: 0,
      body: undefined as unknown,
      headers: {} as Record<string, string>,
    };
    const response = {
      get headersSent() {
        return res.headersSent;
      },
      setHeader: (k: string, v: string) => (res.headers[k] = v),
      status(code: number) {
        res.statusCode = code;
        return this;
      },
      json(body: unknown) {
        res.body = body;
        return this;
      },
    } as unknown as Response;
    const logger = createLogger({ LOG_LEVEL: 'silent', NODE_ENV: 'test' });
    errorHandler(logger)(err, { requestId: 'rid' } as unknown as Request, response, () => undefined);
    return res;
  };

  it('maps domain, validation and unknown errors without leaking internals', () => {
    expect(run(new AppError('SEATS_UNAVAILABLE', 'taken', { seatIds: [1] }))).toMatchObject({
      statusCode: 409,
      body: {
        error: { code: 'SEATS_UNAVAILABLE', message: 'taken', requestId: 'rid', details: { seatIds: [1] } },
      },
    });
    const zod = z.object({ a: z.number() }).safeParse({ a: 'x' });
    expect(run(zod.error).statusCode).toBe(422);
    const internal = run(new Error('ER_SOMETHING at /app/src/db.ts:42'));
    expect(internal.statusCode).toBe(500);
    expect(JSON.stringify(internal.body)).not.toContain('ER_SOMETHING');
    expect(run(Object.assign(new Error('x'), { code: 'POOL_ENQUEUELIMIT' }))).toMatchObject({
      statusCode: 503,
      headers: { 'Retry-After': '2' },
    });
  });
});

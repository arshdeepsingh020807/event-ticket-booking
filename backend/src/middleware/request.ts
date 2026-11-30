import { randomUUID } from 'node:crypto';
import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import type { Logger } from '../utils/logger.js';

const INCOMING_ID = /^[\w-]{8,64}$/;

export function requestContext(nodeLabel: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const incoming = req.get('x-request-id');
    req.requestId = incoming && INCOMING_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    res.setHeader('X-Backend-Node', nodeLabel);
    next();
  };
}

export function timeout(ms: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const timer = setTimeout(() => {
      if (!res.headersSent) {
        res.status(503).json({
          error: {
            code: 'TIMEOUT',
            message: 'The request took too long. Please retry.',
            requestId: req.requestId,
          },
        });
      }
    }, ms);
    res.on('close', () => clearTimeout(timer));
    next();
  };
}

export function notFoundHandler(req: Request) {
  throw new AppError('NOT_FOUND', `No route for ${req.method} ${req.path}`);
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err: unknown, req, res, _next) => {
    let error: AppError;
    if (err instanceof AppError) error = err;
    else if (err instanceof ZodError) {
      error = new AppError(
        'VALIDATION_FAILED',
        'Some fields are invalid',
        err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    } else if ((err as { type?: string }).type === 'entity.parse.failed') {
      error = new AppError('VALIDATION_FAILED', 'Request body is not valid JSON');
    } else if ((err as { type?: string }).type === 'entity.too.large') {
      error = new AppError('VALIDATION_FAILED', 'Request body is too large');
    } else if (
      (err as { code?: string }).code === 'POOL_ENQUEUELIMIT' ||
      (err as { code?: string }).code === 'ECONNREFUSED'
    ) {
      logger.error({ err, requestId: req.requestId }, 'database unavailable');
      error = new AppError('UNAVAILABLE', 'The service is busy. Please retry shortly.');
    } else {
      logger.error({ err, requestId: req.requestId }, 'unhandled error');
      error = new AppError('INTERNAL', 'Something went wrong on our side');
    }
    if (res.headersSent) return;
    if (error.code === 'UNAVAILABLE' || error.code === 'RATE_LIMITED') res.setHeader('Retry-After', '2');
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        requestId: req.requestId,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    });
  };
}

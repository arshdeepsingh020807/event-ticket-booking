import { pino, type Logger } from 'pino';
import type { Env } from '../config/env.js';

export type { Logger };

export function createLogger(
  env: Pick<Env, 'LOG_LEVEL' | 'NODE_ENV'>,
  base: Record<string, string> = {},
): Logger {
  return pino({
    level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
    base,
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        'req.headers.cookie',
        'req.headers.authorization',
        'req.headers["x-csrf-token"]',
        'req.headers["x-loadtest-key"]',
        'req.headers["x-origin-verify"]',
        'res.headers["set-cookie"]',
        '*.password',
        '*.passwordHash',
        'password',
      ],
      censor: '[redacted]',
    },
  });
}

import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().default(3307),
  DB_USER: z.string().default('houseful'),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.string().default('houseful'),
  /** Per instance. RDS db.t4g.micro allows ~60 connections: 15 × 3 instances (ASG max) leaves headroom. */
  DB_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(15),
  /** Requests allowed to wait for a free connection; beyond this the API sheds load with 503 instead of queueing forever. 0 = unbounded. */
  DB_QUEUE_LIMIT: z.coerce.number().int().min(0).default(200),
  RUN_MIGRATIONS: bool.default(false),
  /** "rds" verifies the server against the Amazon RDS CA bundle; "unverified" is for the local self-signed MySQL only. */
  DB_TLS: z.enum(['rds', 'unverified']).optional(),

  JWT_SECRET: z.string().min(32),
  SESSION_HOURS: z.coerce.number().int().min(1).max(72).default(12),
  COOKIE_SECURE: bool.default(true),
  HOLD_SECONDS: z.coerce.number().int().min(30).max(1800).default(300),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).default(10_000),
  SHUTDOWN_GRACE_MS: z.coerce.number().int().min(0).default(25_000),
  /** Requests carrying this header value skip per-IP limits (Locust runs from one IP). Unset disables the bypass. */
  LOADTEST_KEY: z.string().min(24).optional(),

  AWS_REGION: z.string().default('ap-south-1'),
  SNS_TOPIC_ARN: z.string().optional(),
  ASG_NAME: z.string().optional(),
  ALB_ARN_SUFFIX: z.string().optional(),
  TARGET_GROUP_ARN: z.string().optional(),
  TARGET_GROUP_ARN_SUFFIX: z.string().optional(),
  RDS_INSTANCE_ID: z.string().optional(),
  /** Fixed instance name for local and test runs. When unset, the API asks the EC2 metadata service. */
  NODE_LABEL: z.string().min(1).optional(),
  OUTBOX_POLL_MS: z.coerce.number().int().min(200).default(2000),
  ENABLE_TEST_ROUTES: bool.default(false),
});

export type Env = z.infer<typeof schema> & { DB_TLS: 'rds' | 'unverified' };

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && env.ENABLE_TEST_ROUTES)
    throw new Error('ENABLE_TEST_ROUTES must never be enabled in production');
  if (env.NODE_ENV === 'production' && env.DB_TLS === 'unverified')
    throw new Error('Unverified database TLS is not allowed in production');
  return { ...env, DB_TLS: env.DB_TLS ?? (env.NODE_ENV === 'production' ? 'rds' : 'unverified') };
}

import awsCaBundle from 'aws-ssl-profiles';
import mysql, { type Pool, type PoolConnection, type RowDataPacket, type SslOptions } from 'mysql2/promise';
import type { Env } from '../config/env.js';

export type Db = Pool;
export type Tx = PoolConnection;
export type Row = RowDataPacket;

/** Every connection uses TLS: RDS is verified against the AWS CA bundle; local Docker MySQL uses its own self-signed cert. */
export const tlsOptions = (env: Pick<Env, 'DB_TLS'>): SslOptions =>
  env.DB_TLS === 'rds' ? { ...awsCaBundle, rejectUnauthorized: true } : { rejectUnauthorized: false };

export function createPool(env: Env): Pool {
  const pool = mysql.createPool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    connectionLimit: env.DB_POOL_SIZE,
    maxIdle: Math.max(2, Math.ceil(env.DB_POOL_SIZE / 3)),
    idleTimeout: 60_000,
    queueLimit: env.DB_QUEUE_LIMIT,
    connectTimeout: 5_000,
    ssl: tlsOptions(env),
    timezone: 'Z',
    decimalNumbers: true,
    enableKeepAlive: true,
  });
  // NOW(6) is the authority for hold expiry, so every session must agree on UTC.
  pool.pool.on('connection', (conn) => {
    conn.query("SET time_zone = '+00:00', SESSION innodb_lock_wait_timeout = 5");
  });
  return pool;
}

const RETRYABLE = new Set([1213 /* deadlock */, 1205 /* lock wait timeout */]);

export const isDuplicateKey = (err: unknown) => (err as { errno?: number } | null)?.errno === 1062;

interface TxOptions {
  retries?: number;
  isolation?: 'READ COMMITTED' | 'REPEATABLE READ';
}

/**
 * Runs fn in a transaction, retrying the whole unit on deadlock or lock-wait timeout.
 * fn must therefore be free of side effects outside the database.
 */
export async function withTransaction<T>(
  db: Pool,
  fn: (tx: Tx) => Promise<T>,
  options: TxOptions = {},
): Promise<T> {
  const { retries = 3, isolation = 'READ COMMITTED' } = options;
  for (let attempt = 0; ; attempt++) {
    const tx = await db.getConnection();
    try {
      await tx.query(`SET TRANSACTION ISOLATION LEVEL ${isolation}`);
      await tx.beginTransaction();
      const result = await fn(tx);
      await tx.commit();
      return result;
    } catch (err) {
      await tx.rollback().catch(() => undefined);
      const errno = (err as { errno?: number }).errno;
      if (attempt >= retries || errno === undefined || !RETRYABLE.has(errno)) throw err;
      await new Promise((resolve) => setTimeout(resolve, 15 * 2 ** attempt + Math.random() * 25));
    } finally {
      tx.release();
    }
  }
}

import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import type { Env } from '../config/env.js';
import { tlsOptions, type Row } from './pool.js';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url));
const LOCK = 'houseful_migrations';

/**
 * Applies pending migrations once, even when several freshly launched instances start together:
 * the MySQL advisory lock makes the others wait and then find nothing left to do.
 */
export async function migrate(env: Env, log: (msg: string) => void = () => undefined): Promise<string[]> {
  const conn = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    ssl: tlsOptions(env),
    multipleStatements: true,
  });
  try {
    const [[lock]] = await conn.query<Row[]>('SELECT GET_LOCK(?, 60) AS ok', [LOCK]);
    if (lock?.ok !== 1) throw new Error('Timed out waiting for the migration lock');
    await conn.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(200) PRIMARY KEY, applied_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6))',
    );
    const [doneRows] = await conn.query<Row[]>('SELECT name FROM schema_migrations');
    const done = new Set(doneRows.map((r) => r.name as string));
    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
    const applied: string[] = [];
    for (const file of files.filter((f) => !done.has(f))) {
      // MySQL commits DDL implicitly, so each file is written to be applied exactly once and recorded right after.
      await conn.query(await readFile(MIGRATIONS_DIR + file, 'utf8'));
      await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      applied.push(file);
      log(`applied migration ${file}`);
    }
    return applied;
  } finally {
    await conn.query('SELECT RELEASE_LOCK(?)', [LOCK]).catch(() => undefined);
    await conn.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { loadEnv } = await import('../config/env.js');
  // eslint-disable-next-line no-console -- CLI entry point
  const applied = await migrate(loadEnv(), console.log);
  // eslint-disable-next-line no-console -- CLI entry point
  console.log(applied.length ? `Applied ${applied.length} migration(s)` : 'Database is up to date');
}

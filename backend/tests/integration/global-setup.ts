import { migrate } from '../../src/db/migrate.js';
import { createPool } from '../../src/db/pool.js';
import { seed } from '../../seeds/seed.js';
import { rootConnection, SEED_PASSWORD, TEST_DB, testEnv } from './helpers.js';

/** Builds a fresh, seeded houseful_test database on the real MySQL server once per run. */
export default async function setup() {
  const root = await rootConnection();
  const user = process.env.DB_USER ?? 'houseful';
  await root.query(
    `DROP DATABASE IF EXISTS ${TEST_DB}; CREATE DATABASE ${TEST_DB}; GRANT ALL ON ${TEST_DB}.* TO '${user}'@'%';`,
  );
  await root.end();
  const env = testEnv();
  await migrate(env);
  const db = createPool(env);
  await seed(db, SEED_PASSWORD);
  await db.end();
}

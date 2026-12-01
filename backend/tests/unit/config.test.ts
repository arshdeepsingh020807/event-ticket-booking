import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env.js';

const baseEnv = { DB_PASSWORD: 'x', JWT_SECRET: 'j'.repeat(32) };

describe('configuration', () => {
  it('applies defaults and picks verified TLS in production', () => {
    expect(loadEnv(baseEnv)).toMatchObject({
      PORT: 3000,
      DB_POOL_SIZE: 15,
      HOLD_SECONDS: 300,
      DB_TLS: 'unverified',
    });
    expect(loadEnv({ ...baseEnv, NODE_ENV: 'production' }).DB_TLS).toBe('rds');
  });

  it('refuses unsafe production settings and names missing fields without values', () => {
    expect(() => loadEnv({ ...baseEnv, NODE_ENV: 'production', ENABLE_TEST_ROUTES: 'true' })).toThrow(
      /ENABLE_TEST_ROUTES/,
    );
    expect(() => loadEnv({ ...baseEnv, NODE_ENV: 'production', DB_TLS: 'unverified' })).toThrow(/TLS/);
    expect(() => loadEnv({ DB_PASSWORD: 'secret-value', JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    expect(() => loadEnv({ DB_PASSWORD: 'secret-value', JWT_SECRET: 'short' })).not.toThrow(/secret-value/);
  });
});

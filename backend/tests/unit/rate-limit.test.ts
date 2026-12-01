import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env.js';
import { isLoadTest } from '../../src/middleware/rate-limit.js';

const baseEnv = { DB_PASSWORD: 'x', JWT_SECRET: 'j'.repeat(32) };

describe('load-test bypass', () => {
  const req = (key?: string) => ({ get: () => key }) as unknown as Request;
  it('only matches the exact configured key', () => {
    const env = loadEnv({ ...baseEnv, LOADTEST_KEY: 'k'.repeat(32) });
    expect(isLoadTest(req('k'.repeat(32)), env)).toBe(true);
    expect(isLoadTest(req('k'.repeat(31)), env)).toBe(false);
    expect(isLoadTest(req(undefined), env)).toBe(false);
    expect(isLoadTest(req('anything'), loadEnv(baseEnv))).toBe(false);
  });
});

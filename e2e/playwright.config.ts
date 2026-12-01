import { existsSync, readFileSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

/**
 * All test traffic comes from one machine, so per-IP rate limits would trip after a few runs. The same bypass key
 * Locust uses is sent when available (E2E_LOADTEST_KEY, or LOADTEST_KEY in the local .env); limits stay enforced
 * for everyone else.
 */
function loadtestKey(): string | undefined {
  if (process.env.E2E_LOADTEST_KEY) return process.env.E2E_LOADTEST_KEY;
  const env = new URL('../.env', import.meta.url);
  return existsSync(env) ? /^LOADTEST_KEY=(\S+)$/m.exec(readFileSync(env, 'utf8'))?.[1] : undefined;
}
const key = loadtestKey();

/** Runs against the full Docker stack (nginx + two API replicas + MySQL) or any deployment via E2E_BASE_URL. */
export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 2,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(key ? { extraHTTPHeaders: { 'x-loadtest-key': key } } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, startTestApp, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await startTestApp();
});
afterAll(() => ctx.close());

describe('health', () => {
  it('reports liveness and database readiness', async () => {
    expect((await api(ctx.url, '/health/live')).body).toEqual({ status: 'ok' });
    expect((await api(ctx.url, '/health/ready')).status).toBe(200);
  });

  it('reports not ready and maps errors to 503 when the database is down', async () => {
    const down = await startTestApp({ DB_PORT: '1' });
    try {
      expect((await api(down.url, '/health/ready')).status).toBe(503);
      const res = await api(down.url, '/events');
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('UNAVAILABLE');
    } finally {
      await down.close();
    }
  });
});

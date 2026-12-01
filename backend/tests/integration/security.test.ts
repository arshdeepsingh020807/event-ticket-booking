import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Row } from '../../src/db/pool.js';
import {
  adminId,
  api,
  CSRF,
  createUsers,
  sessionFor,
  startTestApp,
  type TestContext,
  browserSession,
} from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await startTestApp();
});
afterAll(() => ctx.close());

describe('security controls', () => {
  it('rejects state-changing requests without a matching CSRF token', async () => {
    const [id] = await createUsers(ctx.db, 1, 'csrf');
    const { cookie } = sessionFor(ctx.env, { id: id as number });
    const body = { eventId: 1, seatIds: [1] };
    expect((await api(ctx.url, '/holds', { headers: { cookie }, body })).status).toBe(403);
    expect(
      (await api(ctx.url, '/holds', { headers: { cookie, 'x-csrf-token': 'd'.repeat(43) }, body })).status,
    ).toBe(403);
    expect(
      (
        await api(ctx.url, '/holds', {
          headers: { cookie: cookie.replace(/hf_csrf=\w+/, ''), 'x-csrf-token': CSRF },
          body,
        })
      ).status,
    ).toBe(403);
  });

  it('keeps admin endpoints behind a role re-checked in the database', async () => {
    const [id] = await createUsers(ctx.db, 1, 'rbac');
    const forged = sessionFor(ctx.env, { id: id as number, role: 'ADMIN' });
    expect((await api(ctx.url, '/admin/overview')).status).toBe(401);
    expect((await api(ctx.url, '/admin/overview', { headers: forged })).status).toBe(403);
    expect((await api(ctx.url, '/admin/events', { headers: forged, body: {} })).status).toBe(403);
    const admin = sessionFor(ctx.env, { id: await adminId(ctx.db), role: 'ADMIN' });
    expect((await api(ctx.url, '/admin/overview', { headers: admin })).status).toBe(200);
  });

  it('treats SQL injection attempts as plain data', async () => {
    const attempts = ["' OR 1=1 --", "x'); DROP TABLE events; --", '%', '_'];
    for (const q of attempts) {
      const res = await api(ctx.url, `/events?q=${encodeURIComponent(q)}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    }
    expect((await api(ctx.url, `/events/${encodeURIComponent("x' OR '1'='1")}`)).status).toBe(404);
    expect((await api(ctx.url, '/events?category=concerts%27--')).status).toBe(422);
    const [[n]] = await ctx.db.query<Row[]>('SELECT COUNT(*) AS n FROM events');
    expect(Number(n?.n)).toBeGreaterThan(0);
  });

  it('stores script-like input as inert text and serves JSON with nosniff', async () => {
    const b = await browserSession(ctx.url);
    const res = await b.send('/auth/register', {
      body: {
        name: '<img src=x onerror=alert(1)>',
        email: `xss${Date.now()}@example.com`,
        password: 'a-strong-password',
      },
    });
    expect(res.body.data.name).toBe('<img src=x onerror=alert(1)>');
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
  });

  it('never leaks stack traces or SQL in error responses', async () => {
    const res = await fetch(`${ctx.url}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `hf_csrf=${CSRF}`, 'x-csrf-token': CSRF },
      body: '{bad json',
    });
    const text = await res.text();
    expect(res.status).toBe(422);
    expect(text).not.toMatch(/at \w+ \(|SELECT|node_modules/);
    const missing = await api(ctx.url, '/nope');
    expect(missing.status).toBe(404);
    expect(missing.body.error.requestId).toBeTruthy();
  });

  it('enforces login rate limits shared through MySQL', async () => {
    const limited = await startTestApp({ NODE_ENV: 'development', LOG_LEVEL: 'silent' });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 12; i++) {
        const r = await api(limited.url, '/auth/login', {
          headers: { cookie: `hf_csrf=${CSRF}`, 'x-csrf-token': CSRF, 'x-forwarded-for': '203.0.113.77' },
          body: { email: 'asha@houseful.example', password: 'wrong-password-x' },
        });
        statuses.push(r.status);
      }
      expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
      expect(statuses.slice(10)).toEqual([429, 429]);
    } finally {
      await limited.db.query("DELETE FROM rate_limits WHERE bucket LIKE 'auth:%'");
      await limited.close();
    }
  });

  it('exposes only an opaque node label publicly and the real identity to admins', async () => {
    const res = await api(ctx.url, '/events');
    expect(res.headers.get('x-backend-node')).toBe('node-test');
    const admin = sessionFor(ctx.env, { id: await adminId(ctx.db), role: 'ADMIN' });
    expect((await api(ctx.url, '/admin/diagnostics', { headers: admin })).body.data.instanceId).toBe(
      'test-node',
    );
  });
});

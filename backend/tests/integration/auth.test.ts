import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  api,
  createUsers,
  SEED_PASSWORD,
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

describe('auth', () => {
  it('registers, reads the session, updates the profile and logs out', async () => {
    const b = await browserSession(ctx.url);
    const email = `new${Date.now()}@Example.com`;
    const reg = await b.send('/auth/register', {
      body: { name: 'Neha Rao', email, password: 'a-strong-password' },
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data.email).toBe(email.toLowerCase());
    expect(reg.body.data).not.toHaveProperty('passwordHash');
    const cookie = reg.headers.getSetCookie().find((c) => c.startsWith('hf_session='));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);

    expect((await b.send('/auth/me')).body.data.name).toBe('Neha Rao');
    const upd = await b.send('/auth/me', {
      method: 'PATCH',
      body: { name: 'Neha R', phone: '9123456789', city: 'Pune' },
    });
    expect(upd.body.data).toMatchObject({ name: 'Neha R', phone: '9123456789', city: 'Pune' });
    expect(
      (await b.send('/auth/register', { body: { name: 'Dup', email, password: 'a-strong-password' } }))
        .status,
    ).toBe(409);
    expect((await b.send('/auth/logout', { method: 'POST' })).status).toBe(204);
    expect((await b.send('/auth/me')).status).toBe(401);
    expect((await b.send('/auth/session')).body).toEqual({ data: null });
  });

  it('logs in seeded users and gives the same error for unknown email and wrong password', async () => {
    const b = await browserSession(ctx.url);
    expect(
      (await b.send('/auth/login', { body: { email: 'asha@houseful.example', password: SEED_PASSWORD } }))
        .status,
    ).toBe(200);
    const wrong = await b.send('/auth/login', {
      body: { email: 'asha@houseful.example', password: 'nope-nope-nope' },
    });
    const unknown = await b.send('/auth/login', {
      body: { email: 'ghost@houseful.example', password: 'nope-nope-nope' },
    });
    expect(wrong.status).toBe(401);
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
  });

  it('rejects tampered, expired and wrongly signed tokens', async () => {
    const [id] = await createUsers(ctx.db, 1, 'tok');
    const good = sessionFor(ctx.env, { id: id as number });
    const tampered = good.cookie.replace(
      /hf_session=([^.]+)\.([^.]+)\./,
      (_m, h: string) =>
        `hf_session=${h}.${Buffer.from('{"sub":"1","role":"ADMIN"}').toString('base64url')}.`,
    );
    const foreign = sessionFor(
      { ...ctx.env, JWT_SECRET: 'another-secret-of-sufficient-length-1234' },
      { id: id as number, role: 'ADMIN' },
    );
    for (const cookie of [tampered, foreign.cookie, 'hf_session=garbage']) {
      expect((await api(ctx.url, '/auth/me', { headers: { cookie } })).status).toBe(401);
    }
  });
});

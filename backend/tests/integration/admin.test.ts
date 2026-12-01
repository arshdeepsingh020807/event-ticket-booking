import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminId, api, sessionFor, startTestApp, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await startTestApp();
});
afterAll(() => ctx.close());

describe('admin', () => {
  const adminHeaders = async () => sessionFor(ctx.env, { id: await adminId(ctx.db), role: 'ADMIN' });

  it('creates a venue and an event with tier rules, then manages it', async () => {
    const headers = await adminHeaders();
    const venue = await api(ctx.url, '/admin/venues', {
      headers,
      body: {
        name: 'Test Hall',
        city: 'Pune',
        address: '1 Test Road, Pune',
        kind: 'THEATRE',
        stageLabel: 'Stage',
        stage: { x: -100, y: -80, width: 200, height: 40, shape: 'rect' },
        sections: [
          {
            code: 'A',
            name: 'Stalls',
            geometry: { kind: 'rows', x: -50, y: 0, rows: 3, seatsPerRow: 5 },
            accessibleSeats: ['A-1'],
          },
        ],
      },
    });
    expect(venue.status).toBe(201);
    expect(venue.body.data.sections[0]).toMatchObject({ seatCount: 15, rows: ['A', 'B', 'C'] });
    const sectionId = venue.body.data.sections[0].id as number;
    const start = new Date(Date.now() + 10 * 86_400_000);
    const base = {
      title: 'Admin Test Night',
      categoryId: 1,
      venueId: venue.body.data.id,
      organiser: 'QA',
      description: 'An event created by the admin integration test.',
      startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + 7_200_000).toISOString(),
      saleStartsAt: new Date(Date.now() - 60_000).toISOString(),
      imageKey: 'indie-jam',
      status: 'ON_SALE',
      tiers: [
        { name: 'Gold', price: 200_000, color: '#B7791F' },
        { name: 'Silver', price: 100_000, color: '#1D4ED8' },
      ],
    };
    const partial = await api(ctx.url, '/admin/events', {
      headers,
      body: { ...base, tierRules: [{ sectionId, tierName: 'Gold', rows: ['A'] }] },
    });
    expect(partial.status).toBe(422);
    const created = await api(ctx.url, '/admin/events', {
      headers,
      body: {
        ...base,
        tierRules: [
          { sectionId, tierName: 'Silver' },
          { sectionId, tierName: 'Gold', rows: ['A'] },
        ],
      },
    });
    expect(created.status).toBe(201);
    expect(created.body.data.tiers.map((t: { name: string; total: number }) => [t.name, t.total])).toEqual([
      ['Gold', 5],
      ['Silver', 10],
    ]);
    const map = await api(ctx.url, `/events/${created.body.data.id}/seat-map`);
    expect(map.body.data.seats.filter((s: unknown[]) => s[7] === true)).toHaveLength(1);

    const goldId = created.body.data.tiers[0].id as number;
    const patch = await api(ctx.url, `/admin/events/${created.body.data.id}`, {
      headers,
      method: 'PATCH',
      body: { isFeatured: true, tierPrices: [{ tierId: goldId, price: 250_000 }] },
    });
    expect(patch.status).toBe(204);
    expect((await api(ctx.url, `/events/${created.body.data.slug}`)).body.data.tiers[0].price).toBe(250_000);
    await api(ctx.url, `/admin/events/${created.body.data.id}`, {
      headers,
      method: 'PATCH',
      body: { status: 'DRAFT' },
    });
    expect((await api(ctx.url, `/events/${created.body.data.slug}`)).status).toBe(404);
    expect(
      (await api(ctx.url, `/admin/events/${created.body.data.slug}`, { headers })).body.data.status,
    ).toBe('DRAFT');
    const foreignTier = await api(ctx.url, `/admin/events/${created.body.data.id}`, {
      headers,
      method: 'PATCH',
      body: { tierPrices: [{ tierId: 1, price: 1000 }] },
    });
    expect(foreignTier.status).toBe(422);
  });

  it('reports overview, bookings, failures and notifications', async () => {
    const headers = await adminHeaders();
    const overview = await api(ctx.url, '/admin/overview', { headers });
    expect(overview.body.data.totals.total).toBeGreaterThan(0);
    for (const path of [
      '/admin/bookings',
      '/admin/failures',
      '/admin/notifications?status=PENDING',
      '/admin/venues',
    ]) {
      expect((await api(ctx.url, path, { headers })).status).toBe(200);
    }
    const mon = await api(ctx.url, '/admin/monitoring?minutes=15', { headers });
    expect(mon.body.data.source).toBe('local');
    expect(mon.body.data.cloud).toBeNull();
    expect((await api(ctx.url, '/admin/monitoring?minutes=7', { headers })).status).toBe(422);
  });
});

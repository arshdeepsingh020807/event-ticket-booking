import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Row } from '../../src/db/pool.js';
import { api, eventSeats, startTestApp, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await startTestApp();
});
afterAll(() => ctx.close());

describe('catalogue', () => {
  it('filters, searches, sorts and paginates', async () => {
    const all = await api(ctx.url, '/events?pageSize=48');
    expect(all.body.meta.total).toBe(12);
    const cricket = await api(ctx.url, '/events?category=cricket');
    expect(
      cricket.body.data.every((e: { category: { slug: string } }) => e.category.slug === 'cricket'),
    ).toBe(true);
    expect(
      (await api(ctx.url, '/events?city=Mumbai')).body.data.every(
        (e: { venue: { city: string } }) => e.venue.city === 'Mumbai',
      ),
    ).toBe(true);
    expect((await api(ctx.url, '/events?q=kathak')).body.data[0].title).toBe('Kathak Confluence');
    expect((await api(ctx.url, '/events?q=Bengaluru')).body.meta.total).toBe(4);

    const asc = (await api(ctx.url, '/events?sort=price_asc&pageSize=48')).body.data.map(
      (e: { minPrice: number }) => e.minPrice,
    );
    expect(asc).toEqual([...asc].sort((a: number, b: number) => a - b));
    const dates = (await api(ctx.url, '/events?sort=date&pageSize=48')).body.data.map(
      (e: { startsAt: string }) => e.startsAt,
    );
    expect(dates).toEqual([...dates].sort());

    const cheap = await api(ctx.url, '/events?maxPrice=600');
    expect(cheap.body.data.every((e: { minPrice: number }) => e.minPrice <= 60_000)).toBe(true);
    const page2 = await api(ctx.url, '/events?pageSize=5&page=2&sort=date');
    expect(page2.body.meta).toEqual({ page: 2, pageSize: 5, total: 12, totalPages: 3 });
    expect(page2.body.data).toHaveLength(5);
    expect(
      (await api(ctx.url, '/events?flashSale=true')).body.data.every(
        (e: { isFlashSale: boolean }) => e.isFlashSale,
      ),
    ).toBe(true);
  });

  it('returns details, seat map and conditional availability', async () => {
    const list = await api(ctx.url, '/events?q=raga');
    const slug = list.body.data[0].slug as string;
    const detail = await api(ctx.url, `/events/${slug}`);
    expect(detail.body.data.tiers.map((t: { name: string }) => t.name)).toEqual([
      'Premium',
      'Classic',
      'Balcony',
    ]);
    const map = await api(ctx.url, `/events/${detail.body.data.id}/seat-map`);
    expect(map.body.data.seats).toHaveLength(detail.body.data.seatsTotal);
    expect(map.body.data.sections[0].outline).toMatch(/^M .* Z$/);
    const first = await api(ctx.url, `/events/${detail.body.data.id}/availability`);
    const etag = first.headers.get('etag') as string;
    // fetch() adds Cache-Control: no-cache to manual conditional requests unless one is given; browsers revalidate without it.
    const second = await fetch(`${ctx.url}/events/${detail.body.data.id}/availability`, {
      headers: { 'if-none-match': etag, 'cache-control': 'max-age=0' },
    });
    expect(second.status).toBe(304);
  });

  it('hides draft events from the public', async () => {
    const { eventId } = await eventSeats(ctx.db, 'Kathak Confluence');
    await ctx.db.query("UPDATE events SET status = 'DRAFT' WHERE id = ?", [eventId]);
    const [[e]] = await ctx.db.query<Row[]>('SELECT slug FROM events WHERE id = ?', [eventId]);
    const detail = await api(ctx.url, `/events/${e?.slug as string}?bust=1`);
    const map = await api(ctx.url, `/events/${eventId}/seat-map`);
    await ctx.db.query("UPDATE events SET status = 'ON_SALE' WHERE id = ?", [eventId]);
    expect(detail.status).toBe(404);
    expect(map.status).toBe(404);
  });
});

import { describe, expect, it } from 'vitest';
import { confirmBody, eventBody, eventListQuery, holdBody, loginBody, registerBody } from './contract.js';

describe('contract schemas', () => {
  it('uses plain-English messages', () => {
    const r = loginBody.safeParse({ email: 'nope', password: '' });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toEqual([
      'Enter a valid email address',
      'This field is required',
    ]);
    expect(
      registerBody.safeParse({ name: 'A', email: 'a@b.co', password: 'x'.repeat(12) }).error?.issues[0]
        ?.message,
    ).toBe('Use at least 2 characters');
    expect(
      registerBody.safeParse({ name: 'Asha', email: 'a@b.co', password: 'short' }).error?.issues[0]?.message,
    ).toBe('Use at least 10 characters');
  });

  it('normalises email and rejects short passwords', () => {
    expect(
      registerBody.parse({ name: ' Asha ', email: 'Asha@Example.COM', password: 'long-enough-1' }),
    ).toMatchObject({
      name: 'Asha',
      email: 'asha@example.com',
    });
    expect(registerBody.safeParse({ name: 'Asha', email: 'a@b.co', password: 'short' }).success).toBe(false);
  });

  it('caps holds at six unique seats', () => {
    expect(holdBody.safeParse({ eventId: 1, seatIds: [1, 2, 3, 4, 5, 6] }).success).toBe(true);
    expect(holdBody.safeParse({ eventId: 1, seatIds: [1, 2, 3, 4, 5, 6, 7] }).success).toBe(false);
    expect(holdBody.safeParse({ eventId: 1, seatIds: [1, 1] }).success).toBe(false);
    expect(holdBody.safeParse({ eventId: 1, seatIds: [] }).success).toBe(false);
  });

  it('coerces query strings with defaults', () => {
    expect(eventListQuery.parse({ page: '2', flashSale: 'true' })).toMatchObject({
      page: 2,
      pageSize: 12,
      flashSale: true,
      sort: 'relevance',
    });
    expect(eventListQuery.safeParse({ category: "x' OR 1=1" }).success).toBe(false);
  });

  it('accepts only Indian mobile numbers at checkout', () => {
    const base = {
      holdId: 'a'.repeat(22),
      customer: { name: 'Asha', email: 'a@b.co', phone: '' },
      paymentMethod: 'DEMO_UPI',
    };
    for (const phone of ['9876543210', '+91 9876543210', '+91-9876543210']) {
      expect(confirmBody.safeParse({ ...base, customer: { ...base.customer, phone } }).success).toBe(true);
    }
    for (const phone of ['1234567890', '98765', '<script>']) {
      expect(confirmBody.safeParse({ ...base, customer: { ...base.customer, phone } }).success).toBe(false);
    }
  });

  it('validates event date ordering and flash-sale end', () => {
    const ok = {
      title: 'Night Show',
      categoryId: 1,
      venueId: 1,
      organiser: 'Org',
      description: 'A long enough description for the event.',
      startsAt: '2027-01-10T18:00:00+05:30',
      endsAt: '2027-01-10T21:00:00+05:30',
      saleStartsAt: '2026-12-01T10:00:00+05:30',
      imageKey: 'night-show',
      tiers: [{ name: 'Gold', price: 150000, color: '#C8341B' }],
      tierRules: [{ sectionId: 1, tierName: 'Gold' }],
    };
    expect(eventBody.safeParse(ok).success).toBe(true);
    expect(eventBody.safeParse({ ...ok, endsAt: ok.startsAt }).success).toBe(false);
    expect(eventBody.safeParse({ ...ok, isFlashSale: true }).success).toBe(false);
  });
});

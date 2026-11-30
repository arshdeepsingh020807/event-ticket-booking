import { describe, expect, it } from 'vitest';
import { formatINR, priceBreakdown } from './money.js';

describe('priceBreakdown', () => {
  it('adds a 2.5% booking fee and 18% GST on that fee', () => {
    expect(priceBreakdown([250_000, 250_000])).toEqual({
      subtotal: 500_000,
      bookingFee: 12_500,
      gst: 2_250,
      total: 514_750,
    });
  });

  it('rounds each component to whole paise', () => {
    expect(priceBreakdown([99_999])).toEqual({
      subtotal: 99_999,
      bookingFee: 2_500,
      gst: 450,
      total: 102_949,
    });
  });

  it('is zero for no seats', () => {
    expect(priceBreakdown([])).toEqual({ subtotal: 0, bookingFee: 0, gst: 0, total: 0 });
  });

  it.each([-1, 1.5, Number.NaN])('rejects invalid price %s', (bad) => {
    expect(() => priceBreakdown([bad])).toThrow(RangeError);
  });
});

describe('formatINR', () => {
  it('uses Indian digit grouping and hides zero paise', () => {
    expect(formatINR(12_345_600)).toBe('₹1,23,456');
    expect(formatINR(150)).toBe('₹1.50');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { availabilityLabel, dateParts, formatCountdown } from '../src/utils/format';

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = 'hf_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('formatting', () => {
  it('formats countdowns and never goes negative', () => {
    expect(formatCountdown(299_001)).toBe('05:00');
    expect(formatCountdown(59_000)).toBe('00:59');
    expect(formatCountdown(3_726_000)).toBe('1:02:06');
    expect(formatCountdown(-5)).toBe('00:00');
  });

  it('labels availability by the share of seats left', () => {
    expect(availabilityLabel(0, 100).tone).toBe('out');
    expect(availabilityLabel(8, 100)).toEqual({ label: 'Only 8 left', tone: 'hot' });
    expect(availabilityLabel(30, 100).label).toBe('Selling fast');
    expect(availabilityLabel(90, 100).label).toBe('Available');
  });

  it('builds the ticket date block in IST regardless of the machine time zone', () => {
    // 20:00 UTC is already the next day in India.
    expect(dateParts('2026-12-04T20:00:00Z')).toEqual({ weekday: 'SAT', day: '05', month: 'DEC' });
  });
});

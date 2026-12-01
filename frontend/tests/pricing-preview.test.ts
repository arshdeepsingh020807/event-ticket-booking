import { venueTemplates } from '@houseful/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { previewSeatMap } from '../src/components/seatmap/preview';

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = 'hf_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('admin pricing preview', () => {
  it('prices seats with the same rules the server applies, later rules winning', () => {
    const tiers = [
      { name: 'Gold', price: 200_000, color: '#B7791F' },
      { name: 'Silver', price: 100_000, color: '#1D4ED8' },
    ];
    const map = previewSeatMap(venueTemplates.THEATRE, 'Test', tiers, [
      { sectionId: 1, tierName: 'Silver' },
      { sectionId: 1, tierName: 'Gold', rows: ['A'] },
    ]);
    const orchestra = map.seats.filter((s) => s[1] === 1);
    expect(orchestra.filter((s) => s[2] === 'A').every((s) => s[6] === 1)).toBe(true);
    expect(orchestra.filter((s) => s[2] === 'B').every((s) => s[6] === 2)).toBe(true);
    expect(map.seats.filter((s) => s[1] !== 1).every((s) => s[6] === 0)).toBe(true);
    expect(map.seats.filter((s) => s[7])).toHaveLength(4);
  });
});

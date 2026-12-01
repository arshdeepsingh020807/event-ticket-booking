import { describe, expect, it } from 'vitest';
import { assignTiers } from '../../src/services/admin-service.js';

describe('assignTiers', () => {
  const seats = [
    { id: 1, sectionId: 10, row: 'A' },
    { id: 2, sectionId: 10, row: 'B' },
    { id: 3, sectionId: 20, row: 'A' },
  ];

  it('lets later rules override earlier ones', () => {
    const result = assignTiers(
      seats,
      [
        { sectionId: 10, tierName: 'Silver' },
        { sectionId: 20, tierName: 'Silver' },
        { sectionId: 10, tierName: 'Gold', rows: ['A'] },
      ],
      ['Gold', 'Silver'],
    );
    expect(result).toEqual([
      { seatId: 1, tierName: 'Gold' },
      { seatId: 2, tierName: 'Silver' },
      { seatId: 3, tierName: 'Silver' },
    ]);
  });

  it('rejects unknown tiers and unpriced seats', () => {
    expect(() => assignTiers(seats, [{ sectionId: 10, tierName: 'Platinum' }], ['Gold'])).toThrow(
      /Unknown tier/,
    );
    expect(() => assignTiers(seats, [{ sectionId: 10, tierName: 'Gold' }], ['Gold'])).toThrow(
      /1 seats have no price tier/,
    );
  });
});

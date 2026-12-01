import { afterEach, describe, expect, it, vi } from 'vitest';
import { nearestInDirection, type Seat } from '../src/components/seatmap/geometry';

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = 'hf_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('seat map keyboard navigation', () => {
  const seat = (id: number, x: number, y: number): Seat => ({
    id,
    sectionId: 1,
    row: 'A',
    number: id,
    x,
    y,
    tierId: 1,
    accessible: false,
  });
  const seats = [seat(1, 0, 0), seat(2, 22, 0), seat(3, 44, 2), seat(4, 0, 24), seat(5, 30, 60)];

  it('moves to the nearest seat in the pressed direction', () => {
    expect(nearestInDirection(seats[0]!, seats, 'ArrowRight')?.id).toBe(2);
    expect(nearestInDirection(seats[1]!, seats, 'ArrowRight')?.id).toBe(3);
    expect(nearestInDirection(seats[0]!, seats, 'ArrowDown')?.id).toBe(4);
    expect(nearestInDirection(seats[0]!, seats, 'ArrowLeft')).toBeUndefined();
  });
});

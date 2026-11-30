import type { SeatMap } from '@houseful/shared';

export interface Seat {
  id: number;
  sectionId: number;
  row: string;
  number: number;
  x: number;
  y: number;
  tierId: number;
  accessible: boolean;
}

export type SeatState = 'available' | 'selected' | 'held' | 'booked' | 'mine';

export const toSeats = (map: SeatMap): Seat[] =>
  map.seats.map(([id, sectionId, row, number, x, y, tierId, accessible]) => ({
    id,
    sectionId,
    row,
    number,
    x,
    y,
    tierId,
    accessible,
  }));

export function contentBounds(map: SeatMap, seats: Seat[], pad = 48) {
  const labels = map.sections.map((s) => s.label);
  const xs = [
    ...seats.map((s) => s.x),
    ...labels.map((l) => l.x),
    map.stage.x,
    map.stage.x + map.stage.width,
  ];
  const ys = [
    ...seats.map((s) => s.y),
    ...labels.map((l) => l.y),
    map.stage.y,
    map.stage.y + map.stage.height,
  ];
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  return { minX, minY, width: Math.max(...xs) + pad - minX, height: Math.max(...ys) + pad - minY };
}

export type Direction = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

/**
 * Keyboard navigation over an irregular map: picks the closest seat that lies mostly in the
 * pressed direction, penalising sideways drift so rows feel natural to traverse.
 */
export function nearestInDirection(from: Seat, seats: readonly Seat[], dir: Direction): Seat | undefined {
  let best: Seat | undefined;
  let bestScore = Infinity;
  for (const s of seats) {
    if (s.id === from.id) continue;
    const dx = s.x - from.x;
    const dy = s.y - from.y;
    const along = { ArrowRight: dx, ArrowLeft: -dx, ArrowDown: dy, ArrowUp: -dy }[dir];
    const across = dir === 'ArrowLeft' || dir === 'ArrowRight' ? Math.abs(dy) : Math.abs(dx);
    if (along <= 2 || across > along * 1.5) continue;
    const score = along + across * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

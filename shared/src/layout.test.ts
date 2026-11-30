import { describe, expect, it } from 'vitest';
import {
  boundsOf,
  generateSeats,
  rowLabel,
  sectionCentre,
  sectionOutline,
  seatsInArcRow,
  type ArcGeometry,
} from './layout.js';

describe('rowLabel', () => {
  it('counts A..Z then AA', () => {
    expect([0, 1, 25, 26, 27].map(rowLabel)).toEqual(['A', 'B', 'Z', 'AA', 'AB']);
  });
});

describe('generateSeats', () => {
  it('creates a straight grid for rows geometry', () => {
    const seats = generateSeats({
      kind: 'rows',
      x: 100,
      y: 50,
      rows: 2,
      seatsPerRow: 3,
      rotation: 0,
      curve: 0,
    });
    expect(seats).toHaveLength(6);
    expect(seats[0]).toEqual({ rowLabel: 'A', seatNumber: 1, x: 100, y: 50 });
    expect(seats[5]).toEqual({ rowLabel: 'B', seatNumber: 3, x: 144, y: 74 });
  });

  it('rotates rows around their origin', () => {
    const [, second] = generateSeats({
      kind: 'rows',
      x: 0,
      y: 0,
      rows: 1,
      seatsPerRow: 2,
      rotation: 90,
      curve: 0,
    });
    expect(second).toMatchObject({ x: 0, y: 22 });
  });

  it('pushes outer seats back when curved', () => {
    const seats = generateSeats({
      kind: 'rows',
      x: 0,
      y: 0,
      rows: 1,
      seatsPerRow: 5,
      rotation: 0,
      curve: 20,
    });
    expect(seats.map((s) => s.y)).toEqual([20, 5, 0, 5, 20]);
  });

  it('gives outer arc rows more seats and keeps every seat on its radius', () => {
    const g: ArcGeometry = { kind: 'arc', cx: 0, cy: 0, radius: 200, startAngle: 0, endAngle: 90, rows: 3 };
    expect(seatsInArcRow(g, 2)).toBeGreaterThan(seatsInArcRow(g, 0));
    const seats = generateSeats(g);
    const rowC = seats.filter((s) => s.rowLabel === 'C');
    for (const s of rowC) expect(Math.hypot(s.x, s.y)).toBeCloseTo(248, 0);
    expect(new Set(seats.map((s) => `${s.rowLabel}-${s.seatNumber}`)).size).toBe(seats.length);
  });
});

describe('outline and bounds', () => {
  it('draws a closed path for both kinds', () => {
    expect(sectionOutline({ kind: 'rows', x: 0, y: 0, rows: 2, seatsPerRow: 2, rotation: 0, curve: 0 })).toBe(
      'M -16 -16 L 38 -16 L 38 40 L -16 40 Z',
    );
    expect(
      sectionOutline({ kind: 'arc', cx: 0, cy: 0, radius: 100, startAngle: 0, endAngle: 90, rows: 1 }),
    ).toMatch(/^M .* Z$/);
  });

  it('finds centre and padded bounds', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 20 },
    ];
    expect(sectionCentre(pts)).toEqual({ x: 5, y: 10 });
    expect(boundsOf(pts, 5)).toEqual({ minX: -5, minY: -5, width: 20, height: 30 });
  });
});

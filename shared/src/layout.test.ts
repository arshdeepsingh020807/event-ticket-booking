import { describe, expect, it } from 'vitest';
import {
  generateSeats,
  rowLabel,
  sectionLabelPoint,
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

  it('places labels behind the last row, rotated with the section, and beyond arc stands', () => {
    expect(
      sectionLabelPoint({ kind: 'rows', x: 0, y: 0, rows: 2, seatsPerRow: 3, rotation: 0, curve: 0 }),
    ).toEqual({ x: 22, y: 54 });
    const turned = sectionLabelPoint({
      kind: 'rows',
      x: 0,
      y: 0,
      rows: 2,
      seatsPerRow: 3,
      rotation: 90,
      curve: 0,
    });
    expect(turned).toEqual({ x: -54, y: 22 });
    expect(
      sectionLabelPoint({ kind: 'arc', cx: 0, cy: 0, radius: 100, startAngle: 80, endAngle: 100, rows: 1 }),
    ).toEqual({ x: 0, y: 130 });
    // A stand to the right of centre pushes a 40-unit-wide label out by its full half-width.
    expect(
      sectionLabelPoint(
        { kind: 'arc', cx: 0, cy: 0, radius: 100, startAngle: -10, endAngle: 10, rows: 1 },
        40,
      ),
    ).toEqual({ x: 150, y: 0 });
  });
});

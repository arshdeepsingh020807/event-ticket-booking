/**
 * Venue geometry shared by the seed script, the admin seating builder and the seat map,
 * so a section always renders exactly where its seats were generated.
 * Coordinates are SVG user units; the stage or pitch sits at the top (low y).
 */
export const SEAT_GAP = 22;
export const ROW_GAP = 24;
const SECTION_PADDING = 16;

export interface RowsGeometry {
  kind: 'rows';
  x: number;
  y: number;
  rows: number;
  seatsPerRow: number;
  /** Degrees, clockwise, around (x, y). */
  rotation: number;
  /** Extra depth of the outermost seats, to bend rows around a stage. */
  curve: number;
}

export interface ArcGeometry {
  kind: 'arc';
  cx: number;
  cy: number;
  /** Radius of the front row. */
  radius: number;
  /** Degrees, 0 = right, 90 = down (SVG convention). */
  startAngle: number;
  endAngle: number;
  rows: number;
}

export type SectionGeometry = RowsGeometry | ArcGeometry;

export interface GeneratedSeat {
  rowLabel: string;
  seatNumber: number;
  x: number;
  y: number;
}

export function rowLabel(index: number): string {
  let label = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
  }
  return label;
}

const round = (value: number) => Math.round(value * 10) / 10;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

function rotate(x: number, y: number, ox: number, oy: number, degrees: number) {
  const [cos, sin] = [Math.cos(rad(degrees)), Math.sin(rad(degrees))];
  const [dx, dy] = [x - ox, y - oy];
  return { x: ox + dx * cos - dy * sin, y: oy + dx * sin + dy * cos };
}

function rowsSeats(g: RowsGeometry): GeneratedSeat[] {
  const seats: GeneratedSeat[] = [];
  const mid = (g.seatsPerRow - 1) / 2 || 1;
  for (let r = 0; r < g.rows; r++) {
    for (let s = 0; s < g.seatsPerRow; s++) {
      const offset = (s - mid) / mid;
      const local = { x: g.x + s * SEAT_GAP, y: g.y + r * ROW_GAP + g.curve * offset * offset };
      const p = rotate(local.x, local.y, g.x, g.y, g.rotation);
      seats.push({ rowLabel: rowLabel(r), seatNumber: s + 1, x: round(p.x), y: round(p.y) });
    }
  }
  return seats;
}

/** Arc rows get longer further from the centre, so each row holds as many seats as its arc length allows. */
export function seatsInArcRow(g: ArcGeometry, row: number): number {
  const length = (g.radius + row * ROW_GAP) * rad(g.endAngle - g.startAngle);
  return Math.max(1, Math.floor(length / SEAT_GAP));
}

function arcSeats(g: ArcGeometry): GeneratedSeat[] {
  const seats: GeneratedSeat[] = [];
  for (let r = 0; r < g.rows; r++) {
    const radius = g.radius + r * ROW_GAP;
    const count = seatsInArcRow(g, r);
    const step = (g.endAngle - g.startAngle) / count;
    for (let s = 0; s < count; s++) {
      const angle = rad(g.startAngle + step * (s + 0.5));
      seats.push({
        rowLabel: rowLabel(r),
        seatNumber: s + 1,
        x: round(g.cx + radius * Math.cos(angle)),
        y: round(g.cy + radius * Math.sin(angle)),
      });
    }
  }
  return seats;
}

export function generateSeats(g: SectionGeometry): GeneratedSeat[] {
  return g.kind === 'rows' ? rowsSeats(g) : arcSeats(g);
}

/** SVG path that encloses every seat of the section with some padding. */
export function sectionOutline(g: SectionGeometry): string {
  if (g.kind === 'arc') {
    const inner = g.radius - SECTION_PADDING;
    const outer = g.radius + (g.rows - 1) * ROW_GAP + SECTION_PADDING;
    const point = (r: number, a: number) =>
      `${round(g.cx + r * Math.cos(rad(a)))} ${round(g.cy + r * Math.sin(rad(a)))}`;
    const large = g.endAngle - g.startAngle > 180 ? 1 : 0;
    return [
      `M ${point(inner, g.startAngle)}`,
      `A ${inner} ${inner} 0 ${large} 1 ${point(inner, g.endAngle)}`,
      `L ${point(outer, g.endAngle)}`,
      `A ${outer} ${outer} 0 ${large} 0 ${point(outer, g.startAngle)}`,
      'Z',
    ].join(' ');
  }
  const p = SECTION_PADDING;
  const width = (g.seatsPerRow - 1) * SEAT_GAP;
  const depth = (g.rows - 1) * ROW_GAP + g.curve;
  const corners = [
    [g.x - p, g.y - p],
    [g.x + width + p, g.y - p],
    [g.x + width + p, g.y + depth + p],
    [g.x - p, g.y + depth + p],
  ].map(([x = 0, y = 0]) => rotate(x, y, g.x, g.y, g.rotation));
  return `M ${corners.map((c) => `${round(c.x)} ${round(c.y)}`).join(' L ')} Z`;
}

/**
 * Where the section name goes: just behind the last row, so it never sits on top of seats.
 * Labels are drawn horizontally, so behind a slanted section they are pushed out by the share of
 * their half-width that points back towards the seats.
 */
export function sectionLabelPoint(g: SectionGeometry, labelWidth = 0): { x: number; y: number } {
  const gap = SECTION_PADDING + 14;
  if (g.kind === 'arc') {
    const a = rad((g.startAngle + g.endAngle) / 2);
    const r = g.radius + (g.rows - 1) * ROW_GAP + gap + (Math.abs(Math.cos(a)) * labelWidth) / 2;
    return { x: round(g.cx + r * Math.cos(a)), y: round(g.cy + r * Math.sin(a)) };
  }
  const extra = (Math.abs(Math.sin(rad(g.rotation))) * labelWidth) / 2;
  const local = {
    x: g.x + ((g.seatsPerRow - 1) * SEAT_GAP) / 2,
    y: g.y + (g.rows - 1) * ROW_GAP + g.curve + gap + extra,
  };
  const p = rotate(local.x, local.y, g.x, g.y, g.rotation);
  return { x: round(p.x), y: round(p.y) };
}

/** Approximate rendered width of a section label (12 px monospace, wide tracking) in map units. */
export const labelWidth = (text: string) => text.length * 9.4;

import type { VenueBody } from './contract.js';

export type VenueKind = VenueBody['kind'];
export type VenueLayout = Pick<VenueBody, 'stageLabel' | 'stage' | 'sections'>;

/** Starting layouts for the admin seating builder; the seeded demo venues use them unchanged. */
const arc = (start: number, rows: number, radius: number, span = 50) => ({
  kind: 'arc' as const,
  cx: 0,
  cy: 0,
  radius,
  startAngle: start,
  endAngle: start + span,
  rows,
});

export const venueTemplates: Record<VenueKind, VenueLayout> = {
  THEATRE: {
    stageLabel: 'Stage',
    stage: { x: -230, y: -150, width: 460, height: 64, shape: 'rect' },
    sections: [
      {
        code: 'ORC',
        name: 'Orchestra',
        geometry: { kind: 'rows', x: -209, y: -40, rows: 10, seatsPerRow: 20, rotation: 0, curve: 24 },
        accessibleSeats: ['J-1', 'J-2', 'J-19', 'J-20'],
      },
      {
        code: 'LW',
        name: 'Left Wing',
        geometry: { kind: 'rows', x: -500, y: 40, rows: 8, seatsPerRow: 8, rotation: -22, curve: 0 },
        accessibleSeats: [],
      },
      {
        code: 'RW',
        name: 'Right Wing',
        geometry: { kind: 'rows', x: 345, y: -26, rows: 8, seatsPerRow: 8, rotation: 22, curve: 0 },
        accessibleSeats: [],
      },
      {
        code: 'BAL',
        name: 'Balcony',
        geometry: { kind: 'rows', x: -297, y: 260, rows: 6, seatsPerRow: 28, rotation: 0, curve: 30 },
        accessibleSeats: [],
      },
    ],
  },
  STADIUM: {
    stageLabel: 'Pitch',
    stage: { x: -170, y: -200, width: 340, height: 400, shape: 'oval' },
    sections: [
      { code: 'N', name: 'North Stand', geometry: arc(-115, 10, 270), accessibleSeats: ['A-1', 'A-2'] },
      { code: 'NE', name: 'North-East Stand', geometry: arc(-55, 10, 270), accessibleSeats: [] },
      { code: 'SE', name: 'South-East Stand', geometry: arc(5, 10, 270), accessibleSeats: [] },
      { code: 'S', name: 'South Stand', geometry: arc(65, 10, 270), accessibleSeats: ['A-1', 'A-2'] },
      { code: 'SW', name: 'South-West Stand', geometry: arc(125, 10, 270), accessibleSeats: [] },
      { code: 'PAV', name: 'Pavilion', geometry: arc(185, 10, 270), accessibleSeats: ['A-1', 'A-2', 'A-3'] },
    ],
  },
  ARENA: {
    stageLabel: 'Stage',
    stage: { x: -210, y: -290, width: 420, height: 72, shape: 'rect' },
    sections: [
      {
        code: 'FL',
        name: 'Floor',
        geometry: { kind: 'rows', x: -286, y: -170, rows: 10, seatsPerRow: 27, rotation: 0, curve: 0 },
        accessibleSeats: ['J-1', 'J-27'],
      },
      {
        code: 'L',
        name: 'Lower Left',
        geometry: { kind: 'arc', cx: 0, cy: -230, radius: 462, startAngle: 126, endAngle: 166, rows: 8 },
        accessibleSeats: [],
      },
      {
        code: 'C',
        name: 'Lower Centre',
        geometry: { kind: 'arc', cx: 0, cy: -230, radius: 462, startAngle: 70, endAngle: 110, rows: 8 },
        accessibleSeats: ['A-1', 'A-2'],
      },
      {
        code: 'R',
        name: 'Lower Right',
        geometry: { kind: 'arc', cx: 0, cy: -230, radius: 462, startAngle: 14, endAngle: 54, rows: 8 },
        accessibleSeats: [],
      },
    ],
  },
};

import {
  generateSeats,
  labelWidth,
  resolveTier,
  sectionLabelPoint,
  sectionOutline,
  type SeatMap,
  type TierRule,
  type VenueLayout,
} from '@houseful/shared';

export interface PreviewTier {
  name: string;
  price: number;
  color: string;
}

const UNPRICED = { id: 0, name: 'No tier yet', price: 0, color: '#9a9184' };

/**
 * Builds the same structure the API returns for a real event, from a layout that only exists in the admin form.
 * Seat ids are "section index × 10000 + n", stable while editing; section ids are their index + 1.
 */
export function previewSeatMap(
  layout: VenueLayout,
  name: string,
  tiers: PreviewTier[] = [],
  rules: TierRule[] = [],
): SeatMap {
  const tierIds = new Map(tiers.map((t, i) => [t.name, i + 1]));
  const seats: SeatMap['seats'] = [];
  layout.sections.forEach((section, i) => {
    const accessible = new Set(section.accessibleSeats);
    generateSeats(section.geometry).forEach((s, n) => {
      const tier = resolveTier(i + 1, s.rowLabel, rules);
      seats.push([
        i * 10_000 + n,
        i + 1,
        s.rowLabel,
        s.seatNumber,
        s.x,
        s.y,
        (tier && tierIds.get(tier)) || 0,
        accessible.has(`${s.rowLabel}-${s.seatNumber}`),
      ]);
    });
  });
  return {
    venue: { id: 0, name, kind: 'THEATRE', stageLabel: layout.stageLabel },
    stage: layout.stage,
    sections: layout.sections.map((s, i) => ({
      id: i + 1,
      code: s.code,
      name: s.name,
      outline: sectionOutline(s.geometry),
      label: sectionLabelPoint(s.geometry, labelWidth(s.name)),
    })),
    tiers: [UNPRICED, ...tiers.map((t, i) => ({ id: i + 1, ...t }))],
    seats,
  };
}

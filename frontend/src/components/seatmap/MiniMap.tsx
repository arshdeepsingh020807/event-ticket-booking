import type { SeatMap } from '@houseful/shared';
import { useMemo } from 'react';
import { contentBounds, toSeats } from './geometry';

/** Static overview of a venue: stage and section outlines, tinted by the priciest tier in each section. */
export function MiniMap({ map, className }: { map: SeatMap; className?: string }) {
  const vb = useMemo(() => contentBounds(map, toSeats(map), 24), [map]);
  const sectionTint = useMemo(() => {
    const tierPrice = new Map(map.tiers.map((t) => [t.id, t]));
    const best = new Map<number, { price: number; color: string }>();
    for (const [, sectionId, , , , , tierId] of map.seats) {
      const t = tierPrice.get(tierId);
      const cur = best.get(sectionId);
      if (t && (!cur || t.price > cur.price)) best.set(sectionId, { price: t.price, color: t.color });
    }
    return best;
  }, [map]);
  const { stage } = map;
  return (
    <svg
      viewBox={`${vb.minX} ${vb.minY} ${vb.width} ${vb.height}`}
      className={className}
      role="img"
      aria-label={`Seating plan of ${map.venue.name}`}
    >
      {stage.shape === 'oval' ? (
        <ellipse
          cx={stage.x + stage.width / 2}
          cy={stage.y + stage.height / 2}
          rx={stage.width / 2}
          ry={stage.height / 2}
          fill="var(--success-soft)"
          stroke="var(--success)"
          strokeOpacity={0.4}
          strokeWidth={3}
        />
      ) : (
        <rect x={stage.x} y={stage.y} width={stage.width} height={stage.height} rx={10} fill="var(--ink)" />
      )}
      {map.sections.map((s) => {
        const tint = sectionTint.get(s.id)?.color ?? 'var(--line-strong)';
        return (
          <path
            key={s.id}
            d={s.outline}
            fill={tint}
            fillOpacity={0.22}
            stroke={tint}
            strokeWidth={3}
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
}

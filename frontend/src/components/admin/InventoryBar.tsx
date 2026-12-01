import { type AdminOverview } from '@houseful/shared';

export type EventRow = AdminOverview['events'][number];

export function InventoryBar({ e }: { e: Pick<EventRow, 'booked' | 'held' | 'available' | 'total'> }) {
  const pct = (n: number) => (e.total ? (n / e.total) * 100 : 0);
  return (
    <div className="min-w-40">
      <div
        className="flex h-2 overflow-hidden rounded-full bg-surface-3"
        role="img"
        aria-label={`${e.booked} booked, ${e.held} held, ${e.available} available of ${e.total}`}
      >
        <div className="bg-ink" style={{ width: `${pct(e.booked)}%` }} />
        <div className="bg-marigold" style={{ width: `${pct(e.held)}%` }} />
      </div>
      <p className="mt-1 font-mono text-xs text-ink-2 tabular">
        {e.booked} booked · {e.held} held · {e.available} free
      </p>
    </div>
  );
}

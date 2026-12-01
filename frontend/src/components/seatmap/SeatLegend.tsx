import type { SeatMap } from '@houseful/shared';
import { formatINR } from '../../utils/format';
import { cn } from '../ui/primitives';

function Swatch({
  kind,
  color,
}: {
  kind: 'available' | 'selected' | 'held' | 'booked' | 'accessible';
  color?: string | undefined;
}) {
  const c = color ?? 'var(--line-strong)';
  return (
    <svg viewBox="-10 -10 20 20" className="size-5 shrink-0" aria-hidden>
      {kind === 'available' && <circle r="8" fill={c} fillOpacity={0.2} stroke={c} strokeWidth={1.8} />}
      {kind === 'selected' && (
        <>
          <circle r="8" fill="var(--ink)" />
          <path
            d="M-3.6 .2l2.4 2.4 4.8-5"
            fill="none"
            stroke="var(--bg)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {kind === 'held' && (
        <circle r="8" fill="url(#legend-held)" stroke="var(--seat-held)" strokeWidth={1.4} />
      )}
      {kind === 'booked' && (
        <>
          <circle r="8" fill="var(--seat-booked)" />
          <path d="M-3-3l6 6M3-3l-6 6" stroke="var(--bg)" strokeWidth={1.6} strokeLinecap="round" />
        </>
      )}
      {kind === 'accessible' && (
        <>
          <rect
            x="-8"
            y="-8"
            width="16"
            height="16"
            rx="3"
            fill={c}
            fillOpacity={0.2}
            stroke={c}
            strokeWidth={1.8}
          />
          <circle r="2.2" fill={c} />
        </>
      )}
    </svg>
  );
}

export function SeatLegend({ className }: { className?: string }) {
  const items = [
    { kind: 'available', label: 'Available' },
    { kind: 'selected', label: 'Your selection' },
    { kind: 'held', label: 'Held by someone' },
    { kind: 'booked', label: 'Booked' },
    { kind: 'accessible', label: 'Wheelchair space' },
  ] as const;
  return (
    <>
      <svg width="0" height="0" className="absolute" aria-hidden>
        <defs>
          <pattern
            id="legend-held"
            patternUnits="userSpaceOnUse"
            width="4"
            height="4"
            patternTransform="rotate(45)"
          >
            <rect width="4" height="4" fill="var(--seat-held)" fillOpacity="0.25" />
            <line x1="0" y1="0" x2="0" y2="4" stroke="var(--seat-held)" strokeWidth="2.2" />
          </pattern>
        </defs>
      </svg>
      <ul
        className={cn('flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-2', className)}
        aria-label="Seat legend"
      >
        {items.map((i) => (
          <li key={i.kind} className="flex items-center gap-2">
            <Swatch
              kind={i.kind}
              color={i.kind === 'available' || i.kind === 'accessible' ? 'var(--ink-2)' : undefined}
            />
            {i.label}
          </li>
        ))}
      </ul>
    </>
  );
}

export function TierFilter({
  tiers,
  value,
  onChange,
  counts,
}: {
  tiers: SeatMap['tiers'];
  value: number | null;
  onChange: (id: number | null) => void;
  counts: Map<number, number>;
}) {
  const chip = (active: boolean) =>
    cn(
      'relative inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors',
      active ? 'border-ink bg-ink text-bg' : 'border-line-strong bg-surface text-ink hover:border-ink',
    );
  return (
    <div
      role="radiogroup"
      aria-label="Filter seats by ticket type"
      className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
    >
      <button
        type="button"
        role="radio"
        aria-checked={value === null}
        className={chip(value === null)}
        onClick={() => onChange(null)}
      >
        All tickets
      </button>
      {tiers.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={value === t.id}
          className={chip(value === t.id)}
          onClick={() => onChange(value === t.id ? null : t.id)}
        >
          <span className="size-3 rounded-full" style={{ background: t.color }} aria-hidden />
          {t.name}
          <span className="font-mono tabular opacity-80">{formatINR(t.price)}</span>
          <span className="sr-only">, {counts.get(t.id) ?? 0} available</span>
        </button>
      ))}
    </div>
  );
}

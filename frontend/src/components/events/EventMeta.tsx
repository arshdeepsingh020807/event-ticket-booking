import { Timer } from 'lucide-react';
import { useNow } from '../../hooks/useNow';
import { availabilityLabel, dateParts, formatCountdown } from '../../utils/format';
import { cn } from '../ui/primitives';

export function DateBlock({ iso, className }: { iso: string; className?: string }) {
  const p = dateParts(iso);
  return (
    <div
      className={cn(
        'flex w-14 shrink-0 flex-col items-center rounded-md border border-line bg-surface py-1.5 font-mono leading-none',
        className,
      )}
    >
      <span className="text-[10px] font-semibold tracking-widest text-accent">{p.weekday}</span>
      <span className="mt-1 text-[22px] font-bold text-ink tabular">{p.day}</span>
      <span className="mt-1 text-[10px] font-semibold tracking-widest text-ink-2">{p.month}</span>
    </div>
  );
}

export function AvailabilityMeter({
  available,
  total,
  className,
}: {
  available: number;
  total: number;
  className?: string;
}) {
  const { label, tone } = availabilityLabel(available, total);
  const sold = total ? Math.round(((total - available) / total) * 100) : 100;
  const bar = { neutral: 'bg-success', warn: 'bg-marigold', hot: 'bg-accent', out: 'bg-muted' }[tone];
  return (
    <div className={className}>
      <div className="flex items-center justify-between text-[13px]">
        <span
          className={cn(
            'font-semibold',
            tone === 'hot' ? 'text-accent' : tone === 'out' ? 'text-muted' : 'text-ink-2',
          )}
        >
          {label}
        </span>
        <span className="font-mono text-muted tabular">{sold}% sold</span>
      </div>
      <div
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3"
        role="meter"
        aria-label="Tickets sold"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={sold}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-500', bar)}
          style={{ width: `${Math.max(sold, 2)}%` }}
        />
      </div>
    </div>
  );
}

export function FlashCountdown({ endsAt, compact = false }: { endsAt: string; compact?: boolean }) {
  const now = useNow();
  const left = Date.parse(endsAt) - now;
  if (left <= 0) return null;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm bg-marigold font-mono font-bold text-marigold-ink tabular',
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-1 text-xs',
      )}
    >
      <Timer className={compact ? 'size-3' : 'size-3.5'} aria-hidden />
      <span className="sr-only">Flash sale ends in </span>
      {formatCountdown(left)}
    </span>
  );
}

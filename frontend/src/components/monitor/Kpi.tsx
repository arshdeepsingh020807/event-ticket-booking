import { cn } from '../ui/primitives';

export function Kpi({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string | undefined;
  tone?: 'good' | 'bad';
}) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="font-mono text-[11px] tracking-wider text-muted uppercase">{label}</p>
      <p
        className={cn(
          'mt-1.5 font-display text-[28px] leading-none font-extrabold tabular',
          tone === 'bad' && 'text-[#ff8a7f]',
        )}
      >
        {value}
      </p>
      {sub && <p className="mt-1.5 text-xs text-ink-2">{sub}</p>}
    </div>
  );
}

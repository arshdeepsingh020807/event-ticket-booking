import type { ReactNode } from 'react';
import { cn } from '../ui/primitives';

export function StatCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'accent' | 'danger' | 'success';
}) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="font-mono text-xs tracking-wider text-muted uppercase">{label}</p>
      <p
        className={cn(
          'mt-2 font-display text-3xl font-extrabold tabular',
          tone === 'accent' && 'text-accent',
          tone === 'danger' && 'text-danger',
          tone === 'success' && 'text-success',
        )}
      >
        {value}
      </p>
      {sub && <p className="mt-1 text-sm text-ink-2">{sub}</p>}
    </div>
  );
}

import type { Series } from '@houseful/shared';
import { useId, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/** Validated dark-surface categorical slots (blue, orange, aqua) and the reserved status colours. */
export const SERIES = ['#338ced', '#e76624', '#00a888'] as const;
export const STATUS = { good: '#0aac23', warning: '#fbb315', critical: '#dc3c3d' } as const;

const time = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
export const clock = (iso: string) => time.format(new Date(iso));

export interface ChartLine {
  key: string;
  label: string;
  color: string;
  series: Series;
  dashed?: boolean;
  step?: boolean;
}

/** One-axis time chart with crosshair tooltip, legend for 2+ series, and an accessible table view. */
export function TimeChart({
  title,
  unit,
  lines,
  height = 200,
  empty,
}: {
  title: string;
  unit: string;
  lines: ChartLine[];
  height?: number;
  empty?: string;
}) {
  const id = useId();
  const [table, setTable] = useState(false);
  const rows = useMemo(() => {
    const first = lines[0]?.series ?? [];
    return first.map(
      ([t], i) =>
        Object.fromEntries([['t', t], ...lines.map((l) => [l.key, l.series[i]?.[1] ?? null])]) as Record<
          string,
          string | number | null
        >,
    );
  }, [lines]);
  const hasData = rows.some((r) => lines.some((l) => r[l.key] !== null));
  const fmt = (v: unknown) =>
    typeof v === 'number' ? `${v.toLocaleString('en-IN', { maximumFractionDigits: 1 })}${unit}` : '—';

  return (
    <figure className="rounded-lg border border-line bg-surface p-4" aria-labelledby={`${id}-t`}>
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span id={`${id}-t`} className="text-[15px] font-semibold">
          {title}
        </span>
        <span className="flex items-center gap-3">
          {lines.length > 1 &&
            lines.map((l) => (
              <span key={l.key} className="flex items-center gap-1.5 text-xs text-ink-2">
                <svg width="14" height="6" aria-hidden>
                  <line
                    x1="0"
                    y1="3"
                    x2="14"
                    y2="3"
                    stroke={l.color}
                    strokeWidth="2"
                    strokeDasharray={l.dashed ? '4 3' : undefined}
                  />
                </svg>
                {l.label}
              </span>
            ))}
          <button
            type="button"
            onClick={() => setTable((v) => !v)}
            className="rounded-sm px-1.5 py-0.5 text-xs text-muted underline-offset-2 hover:text-ink hover:underline"
            aria-expanded={table}
          >
            {table ? 'Chart' : 'Table'}
          </button>
        </span>
      </figcaption>
      {!hasData ? (
        <p
          className="flex items-center justify-center rounded-md border border-dashed border-line text-sm text-muted"
          style={{ height }}
        >
          {empty ?? 'No data points in this range yet'}
        </p>
      ) : table ? (
        <div className="overflow-auto" style={{ maxHeight: height }}>
          <table className="w-full text-left font-mono text-xs tabular">
            <thead className="sticky top-0 bg-surface text-muted">
              <tr>
                <th scope="col" className="py-1 pr-3 font-normal">
                  Time (IST)
                </th>
                {lines.map((l) => (
                  <th key={l.key} scope="col" className="py-1 pr-3 font-normal">
                    {l.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.t)} className="border-t border-line">
                  <td className="py-1 pr-3">{clock(String(r.t))}</td>
                  {lines.map((l) => (
                    <td key={l.key} className="py-1 pr-3">
                      {fmt(r[l.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          style={{ height }}
          role="img"
          aria-label={`${title}: line chart over time. Use the Table button for values.`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis
                dataKey="t"
                tickFormatter={clock}
                stroke="var(--muted)"
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                minTickGap={36}
              />
              <YAxis
                stroke="var(--muted)"
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={44}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  background: 'var(--surface-2)',
                  border: '1px solid var(--line-strong)',
                  borderRadius: 8,
                  fontSize: 12,
                }}
                labelStyle={{ color: 'var(--ink)' }}
                itemStyle={{ color: 'var(--ink)' }}
                labelFormatter={(t) => (typeof t === 'string' ? `${clock(t)} IST` : '')}
                formatter={(v, name) => [fmt(v), lines.find((l) => l.key === name)?.label ?? String(name)]}
                cursor={{ stroke: 'var(--line-strong)' }}
              />
              {lines.map((l) => (
                <Line
                  key={l.key}
                  dataKey={l.key}
                  type={l.step ? 'stepAfter' : 'monotone'}
                  stroke={l.color}
                  strokeWidth={2}
                  {...(l.dashed ? { strokeDasharray: '5 4' } : {})}
                  dot={false}
                  activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}

/** Latest non-null value of a series, with the minute it belongs to. */
export function latest(series: Series | undefined): { value: number; at: string } | null {
  for (let i = (series?.length ?? 0) - 1; i >= 0; i--) {
    const p = series?.[i];
    if (p && p[1] !== null) return { value: p[1], at: p[0] };
  }
  return null;
}

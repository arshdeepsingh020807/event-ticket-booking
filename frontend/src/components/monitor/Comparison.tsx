import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '../ui/primitives';
import { formatStamp } from '../../utils/format';

interface LoadTestSummary {
  generatedAt: string;
  runs: { name: string; rows: Record<string, string | number> }[];
}

/** Results are files committed after real load tests; nothing is shown until they exist. */
export function Comparison() {
  const q = useQuery({
    queryKey: ['load-test-summary'],
    queryFn: async () => {
      const res = await fetch('/load-tests/summary.json');
      // A missing file comes back as the SPA's index.html on static hosting, so only JSON counts as results.
      const isJson = res.headers.get('content-type')?.includes('application/json') ?? false;
      return res.ok && isJson ? ((await res.json()) as LoadTestSummary) : null;
    },
    retry: false,
    staleTime: Infinity,
  });
  if (q.isPending) return <Skeleton className="h-40 w-full" />;
  if (!q.data) {
    return (
      <p className="rounded-lg border border-dashed border-line-strong p-6 text-[15px] text-ink-2">
        No load-test results have been recorded yet. After the fixed-capacity and auto-scaling runs, their
        measured summary is published here.
      </p>
    );
  }
  const metrics = Object.keys(q.data.runs[0]?.rows ?? {});
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full min-w-[520px] text-left text-sm">
        <caption className="px-4 pt-3 text-left text-xs text-muted">
          Measured on {formatStamp(q.data.generatedAt)}
        </caption>
        <thead className="text-ink-2">
          <tr>
            <th scope="col" className="px-4 py-2 font-semibold">
              Metric
            </th>
            {q.data.runs.map((r) => (
              <th key={r.name} scope="col" className="px-4 py-2 font-semibold">
                {r.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {metrics.map((m) => (
            <tr key={m}>
              <th scope="row" className="px-4 py-2 font-normal text-ink-2">
                {m}
              </th>
              {q.data?.runs.map((r) => (
                <td key={r.name} className="px-4 py-2 font-mono tabular">
                  {String(r.rows[m] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

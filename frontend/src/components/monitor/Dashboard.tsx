import type { MonitoringOverview } from '@houseful/shared';
import {
  Activity,
  CheckCircle2,
  CircleAlert,
  CloudOff,
  Database,
  Loader2,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Badge, ErrorState, Skeleton, cn } from '../ui/primitives';
import { useMonitoring } from '../../hooks/admin';
import { useNow } from '../../hooks/useNow';
import { formatStamp } from '../../utils/format';
import { SERIES, STATUS, TimeChart, clock, latest } from './charts';
import { Architecture, nodesOf } from './Architecture';
import { Kpi } from './Kpi';
import { Comparison } from './Comparison';

const RANGES = [15, 60, 180] as const;

export function Dashboard() {
  const [minutes, setMinutes] = useState<(typeof RANGES)[number]>(60);
  const mon = useMonitoring(minutes);
  const now = useNow();
  if (mon.isError && !mon.data)
    return <ErrorState message="Monitoring data could not be loaded." onRetry={() => void mon.refetch()} />;
  const d = mon.data;
  if (!d) return <Skeleton className="h-[600px] w-full rounded-lg" />;

  const aws = d.source === 'aws';
  const c = d.cloud;
  const nodes = nodesOf(d, now);
  const healthy = d.targets?.filter((t) => t.state === 'healthy').length ?? null;
  const reqLatest = latest(c?.requestCount);
  const lat = {
    avg: latest(c?.responseTimeAvgMs),
    p95: latest(c?.responseTimeP95Ms),
    p99: latest(c?.responseTimeP99Ms),
  };
  const appReqLastMin = d.app.nodes.reduce((sum, n) => sum + (n.perMinute.at(-2)?.[1] ?? 0), 0);
  const appRequests = d.app.nodes.reduce((sum, n) => sum + n.requests, 0);
  const app5xx = d.app.nodes.reduce((sum, n) => sum + n.errors5xx, 0);
  const sum = (s: MonitoringOverview['app']['nodes'][number]['perMinute'] | undefined, last = 5) =>
    (s ?? []).slice(-last).reduce((a, [, v]) => a + (v ?? 0), 0);
  const errRate = aws ? sum(c?.target5xx) + sum(c?.elb5xx) : app5xx;
  const errBase = aws ? sum(c?.requestCount) : appRequests;
  const age = Math.max(0, Math.round((now - Date.parse(d.fetchedAt)) / 1000));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {aws ? (
            <Badge tone="success">
              <Activity className="size-3.5" aria-hidden /> Live AWS data · ap-south-1
            </Badge>
          ) : (
            <Badge tone="marigold">
              <CloudOff className="size-3.5" aria-hidden /> Local mode — not connected to AWS
            </Badge>
          )}
          <span className="font-mono text-xs text-muted">
            Updated {clock(d.fetchedAt)} IST ({age}s ago) · {d.periodSeconds}s resolution · refreshes every 30
            s
          </span>
          {mon.isFetching && <Loader2 className="size-4 animate-spin text-muted" aria-label="Refreshing" />}
        </div>
        <div className="flex items-center gap-2">
          <div role="radiogroup" aria-label="Time range" className="flex rounded-md border border-line p-0.5">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={minutes === r}
                onClick={() => setMinutes(r)}
                className={cn(
                  'h-8 rounded-sm px-3 font-mono text-xs font-semibold',
                  minutes === r ? 'bg-ink text-bg' : 'text-ink-2 hover:text-ink',
                )}
              >
                {r < 60 ? `${r}m` : `${r / 60}h`}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void mon.refetch()}
            aria-label="Refresh now"
            className="flex size-9 items-center justify-center rounded-md border border-line hover:border-ink"
          >
            <RefreshCw className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <ul className="flex flex-col gap-1 text-sm text-ink-2">
        {d.notes.map((n) => (
          <li key={n} className="flex gap-2">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden /> {n}
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {aws ? (
          <>
            <Kpi
              label="Instances in service"
              value={String(d.asg?.instances.filter((i) => i.lifecycleState === 'InService').length ?? '—')}
              sub={d.asg ? `desired ${d.asg.desired} · min ${d.asg.min} · max ${d.asg.max}` : undefined}
            />
            <Kpi
              label="Healthy targets"
              value={healthy === null ? '—' : `${healthy}/${d.targets?.length ?? 0}`}
              {...(healthy !== null && healthy < (d.targets?.length ?? 0) ? { tone: 'bad' as const } : {})}
            />
            <Kpi
              label="Requests / s"
              value={reqLatest ? (reqLatest.value / 60).toFixed(1) : '—'}
              sub={reqLatest ? `minute ending ${clock(reqLatest.at)}` : 'awaiting CloudWatch'}
            />
            <Kpi
              label="Latency avg · p95"
              value={lat.avg ? `${Math.round(lat.avg.value)} ms` : '—'}
              sub={
                lat.p95
                  ? `p95 ${Math.round(lat.p95.value)} ms · p99 ${lat.p99 ? Math.round(lat.p99.value) : '—'} ms`
                  : undefined
              }
            />
            <Kpi
              label="CPU (ASG average)"
              value={latest(c?.cpuAverage) ? `${Math.round(latest(c?.cpuAverage)?.value ?? 0)}%` : '—'}
            />
            <Kpi
              label="5xx, last 5 min"
              value={errBase ? `${((errRate / errBase) * 100).toFixed(2)}%` : '0%'}
              sub={`${errRate} of ${errBase} requests`}
              {...(errRate > 0 ? { tone: 'bad' as const } : {})}
            />
          </>
        ) : (
          <>
            <Kpi
              label="API processes reporting"
              value={String(nodes.length)}
              sub="from node_stats (last 3 min)"
            />
            <Kpi label="Requests, last full minute" value={appReqLastMin.toLocaleString('en-IN')} />
            <Kpi label="Requests in range" value={appRequests.toLocaleString('en-IN')} />
            <Kpi
              label="Avg API latency"
              value={
                appRequests
                  ? `${Math.round(d.app.nodes.reduce((s, n) => s + (n.avgLatencyMs ?? 0) * n.requests, 0) / appRequests)} ms`
                  : '—'
              }
              sub="measured inside the API"
            />
            <Kpi label="5xx responses" value={String(app5xx)} {...(app5xx ? { tone: 'bad' as const } : {})} />
            <Kpi
              label="DB connections"
              value={d.app.dbThreadsConnected === null ? '—' : String(d.app.dbThreadsConnected)}
              sub="MySQL Threads_connected"
            />
          </>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section className="rounded-lg border border-line bg-surface p-4" aria-labelledby="arch-title">
          <h2 id="arch-title" className="mb-2 text-[15px] font-semibold">
            Live architecture
          </h2>
          <Architecture nodes={nodes} aws={aws} />
          <p className="mt-2 text-xs text-muted">
            Request rates per instance are measured by each API process and stored in MySQL; they lag by up to
            15 s.
          </p>
        </section>
        <section className="flex flex-col gap-3" aria-label="Scaling activity">
          <h2 className="text-[15px] font-semibold">Auto Scaling activity</h2>
          {!d.scalingActivities ? (
            <p className="rounded-lg border border-dashed border-line p-5 text-sm text-muted">
              Available when connected to the AWS Auto Scaling group.
            </p>
          ) : d.scalingActivities.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line p-5 text-sm text-muted">
              No scaling activity recorded.
            </p>
          ) : (
            <ol className="flex max-h-[420px] flex-col gap-0 overflow-y-auto rounded-lg border border-line bg-surface">
              {d.scalingActivities.map((a) => {
                const ok = a.status === 'Successful';
                const failed = a.status === 'Failed' || a.status === 'Cancelled';
                const Icon = ok ? CheckCircle2 : failed ? XCircle : Loader2;
                return (
                  <li key={a.id} className="flex gap-3 border-b border-line px-4 py-3 last:border-b-0">
                    <Icon
                      className={cn('mt-0.5 size-4 shrink-0', !ok && !failed && 'animate-spin')}
                      style={{ color: ok ? STATUS.good : failed ? STATUS.critical : STATUS.warning }}
                      aria-label={a.status}
                    />
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold">{a.description}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-ink-2">{a.cause}</p>
                      <p className="mt-1 font-mono text-[11px] text-muted">
                        {formatStamp(a.startTime)}
                        {a.endTime ? ` → ${clock(a.endTime)}` : ' · in progress'} · {a.status}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {d.targets && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {d.targets.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm"
                >
                  <Server className="size-4 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{t.id}</span>
                  <Badge
                    tone={t.state === 'healthy' ? 'success' : t.state === 'unhealthy' ? 'danger' : 'marigold'}
                  >
                    {t.state}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {c ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <TimeChart
            title="Instances: in service vs desired"
            unit=""
            lines={[
              {
                key: 'inService',
                label: 'In service',
                color: SERIES[0],
                series: c.inServiceInstances,
                step: true,
              },
              {
                key: 'desired',
                label: 'Desired',
                color: SERIES[1],
                series: c.desiredCapacity,
                step: true,
                dashed: true,
              },
            ]}
          />
          <TimeChart
            title="CPU utilisation (ASG average)"
            unit="%"
            lines={[{ key: 'cpu', label: 'CPU', color: SERIES[0], series: c.cpuAverage }]}
          />
          <TimeChart
            title="Requests per minute (ALB)"
            unit=""
            lines={[{ key: 'req', label: 'Requests', color: SERIES[0], series: c.requestCount }]}
          />
          <TimeChart
            title="Requests per target per minute"
            unit=""
            lines={[{ key: 'rpt', label: 'Per target', color: SERIES[0], series: c.requestCountPerTarget }]}
          />
          <TimeChart
            title="Target response time"
            unit=" ms"
            lines={[
              { key: 'avg', label: 'Average', color: SERIES[0], series: c.responseTimeAvgMs },
              { key: 'p95', label: 'p95', color: SERIES[1], series: c.responseTimeP95Ms },
              { key: 'p99', label: 'p99', color: SERIES[2], series: c.responseTimeP99Ms },
            ]}
          />
          <TimeChart
            title="Responses by class"
            unit=""
            lines={[
              { key: 'ok', label: '2xx', color: STATUS.good, series: c.target2xx },
              { key: 'client', label: '4xx', color: STATUS.warning, series: c.target4xx },
              { key: 'server', label: '5xx', color: STATUS.critical, series: c.target5xx },
            ]}
          />
          <TimeChart
            title="Healthy targets"
            unit=""
            lines={[{ key: 'h', label: 'Healthy', color: STATUS.good, series: c.healthyHosts, step: true }]}
          />
          <TimeChart
            title="Database connections (RDS)"
            unit=""
            lines={[{ key: 'db', label: 'Connections', color: SERIES[0], series: c.dbConnections }]}
            empty="Set RDS_INSTANCE_ID to show RDS metrics"
          />
        </div>
      ) : (
        <TimeChart
          title="Requests per minute by API process (measured locally)"
          unit=""
          height={240}
          lines={d.app.nodes.slice(0, 3).map((n, i) => ({
            key: `n${i}`,
            label: n.instanceId,
            color: SERIES[i] ?? SERIES[0],
            series: n.perMinute,
          }))}
          empty="No API traffic recorded in this range"
        />
      )}

      <section aria-labelledby="cmp-title">
        <h2 id="cmp-title" className="mb-3 flex items-center gap-2 text-[15px] font-semibold">
          <Database className="size-4 text-muted" aria-hidden /> Fixed capacity vs auto-scaling (measured)
        </h2>
        <Comparison />
      </section>
    </div>
  );
}

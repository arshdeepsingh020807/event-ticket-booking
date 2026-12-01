import type { MonitoringOverview } from '@houseful/shared';
import { SERIES, STATUS } from './charts';

export type Node = {
  id: string;
  az: string;
  health: 'healthy' | 'unhealthy' | 'starting' | 'draining' | 'local';
  rpm: number | null;
};

export function nodesOf(d: MonitoringOverview, now: number): Node[] {
  const rpmOf = (id: string) => {
    const n = d.app.nodes.find((x) => x.instanceId === id);
    const pts = n?.perMinute ?? [];
    return pts.length > 1 ? (pts.at(-2)?.[1] ?? null) : null;
  };
  if (d.asg) {
    return d.asg.instances.map((i) => {
      const t = d.targets?.find((x) => x.id === i.id);
      const health: Node['health'] =
        t?.state === 'healthy'
          ? 'healthy'
          : t?.state === 'draining'
            ? 'draining'
            : t?.state === 'unhealthy'
              ? 'unhealthy'
              : 'starting';
      return { id: i.id, az: i.availabilityZone, health, rpm: rpmOf(i.id) };
    });
  }
  return d.app.nodes
    .filter((n) => now - Date.parse(n.lastSeen) < 3 * 60_000)
    .map((n) => ({ id: n.instanceId, az: n.availabilityZone, health: 'local', rpm: rpmOf(n.instanceId) }));
}

const healthStyle: Record<Node['health'], { color: string; label: string }> = {
  healthy: { color: STATUS.good, label: 'Healthy' },
  unhealthy: { color: STATUS.critical, label: 'Unhealthy' },
  starting: { color: STATUS.warning, label: 'Starting' },
  draining: { color: STATUS.warning, label: 'Draining' },
  local: { color: SERIES[0], label: 'Local process' },
};

/** Users → CloudFront → ALB → one node per instance → RDS, redrawn as instances join or leave. */
export function Architecture({ nodes, aws }: { nodes: Node[]; aws: boolean }) {
  const W = 760;
  const colW = Math.min(170, (W - 40) / Math.max(nodes.length, 1));
  const startX = W / 2 - (colW * nodes.length) / 2;
  const box = 'fill-[var(--surface-2)] stroke-[var(--line-strong)]';
  return (
    <svg
      viewBox={`0 0 ${W} 400`}
      className="w-full"
      role="img"
      aria-label={`Architecture: ${nodes.length} API ${nodes.length === 1 ? 'instance' : 'instances'} behind the load balancer`}
    >
      <defs>
        <style>
          {
            '@keyframes flow{to{stroke-dashoffset:-20}} .flow{stroke-dasharray:4 6;animation:flow 1s linear infinite} @media (prefers-reduced-motion:reduce){.flow{animation:none}}'
          }
        </style>
      </defs>
      {[
        { y: 18, label: 'Users' },
        { y: 82, label: aws ? 'CloudFront · S3 (SPA)' : 'Browser · Vite dev server' },
        { y: 146, label: aws ? 'Application Load Balancer' : 'nginx (local stand-in for the ALB)' },
      ].map((b, i) => (
        <g key={b.label}>
          <rect x={W / 2 - 150} y={b.y} width={300} height={40} rx={8} className={box} />
          <text
            x={W / 2}
            y={b.y + 25}
            textAnchor="middle"
            className="fill-[var(--ink)] text-[13px] font-semibold"
          >
            {b.label}
          </text>
          {i < 2 && (
            <line
              x1={W / 2}
              y1={b.y + 40}
              x2={W / 2}
              y2={b.y + 64}
              stroke="var(--line-strong)"
              strokeWidth={2}
              className="flow"
            />
          )}
        </g>
      ))}
      {nodes.map((n, i) => {
        const cx = startX + colW * i + colW / 2;
        const s = healthStyle[n.health];
        return (
          <g key={n.id} className="animate-rise">
            <path
              d={`M${W / 2} 186 C ${W / 2} 210, ${cx} 205, ${cx} 228`}
              fill="none"
              stroke={s.color}
              strokeOpacity={0.7}
              strokeWidth={2}
              className={n.health === 'unhealthy' ? undefined : 'flow'}
            />
            <rect
              x={cx - colW / 2 + 6}
              y={228}
              width={colW - 12}
              height={86}
              rx={8}
              fill="var(--surface)"
              stroke={s.color}
              strokeWidth={2}
            />
            <circle cx={cx - colW / 2 + 20} cy={246} r={5} fill={s.color} />
            <text x={cx - colW / 2 + 32} y={250} className="fill-[var(--ink)] text-[12px] font-semibold">
              {s.label}
            </text>
            <text x={cx} y={272} textAnchor="middle" className="fill-[var(--ink-2)] font-mono text-[11px]">
              {n.id.length > 19 ? `…${n.id.slice(-12)}` : n.id}
            </text>
            <text x={cx} y={290} textAnchor="middle" className="fill-[var(--muted)] font-mono text-[11px]">
              {n.az}
            </text>
            <text x={cx} y={306} textAnchor="middle" className="fill-[var(--ink)] font-mono text-[11px]">
              {n.rpm === null ? '— req/min' : `${n.rpm.toLocaleString('en-IN')} req/min`}
            </text>
            <line x1={cx} y1={314} x2={W / 2} y2={344} stroke="var(--line-strong)" strokeWidth={1.5} />
          </g>
        );
      })}
      {nodes.length === 0 && (
        <text x={W / 2} y={276} textAnchor="middle" className="fill-[var(--muted)] text-[13px]">
          No instances reporting
        </text>
      )}
      <rect x={W / 2 - 150} y={344} width={300} height={44} rx={8} className={box} />
      <text x={W / 2} y={371} textAnchor="middle" className="fill-[var(--ink)] text-[13px] font-semibold">
        {aws ? 'Amazon RDS MySQL (single-AZ)' : 'MySQL 8.4 (Docker)'}
      </text>
    </svg>
  );
}

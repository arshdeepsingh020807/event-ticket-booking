import { Link } from 'react-router';
import { Badge } from '../../components/ui/primitives';
import { useAdminOverview } from '../../hooks/admin';
import { formatDay, formatINR, formatStamp } from '../../utils/format';
import { AdminHeader } from '../../components/admin/AdminHeader';
import { StatCard } from '../../components/admin/StatCard';
import { Table } from '../../components/admin/DataTable';
import { statusLabel, statusTone } from '../../components/admin/eventStatus';
import { InventoryBar } from '../../components/admin/InventoryBar';
import { LoadState } from '../../components/admin/LoadState';

export default function AdminOverviewPage() {
  const o = useAdminOverview();
  if (!o.data) return <LoadState error={o.isError} retry={() => void o.refetch()} />;
  const { totals, events, failures24h, notifications, recentActivity } = o.data;
  return (
    <>
      <AdminHeader
        title="Overview"
        description="Sales and inventory across all events. Refreshes every 15 seconds."
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Confirmed bookings"
          value={totals.bookings.toLocaleString('en-IN')}
          sub={`${totals.cancelled} cancelled`}
        />
        <StatCard label="Revenue (demo)" value={formatINR(totals.revenue)} sub="Simulated payments" />
        <StatCard
          label="Seats sold"
          value={totals.booked.toLocaleString('en-IN')}
          sub={`of ${totals.total.toLocaleString('en-IN')} · ${totals.held} held now`}
        />
        <StatCard
          label="Notifications"
          value={notifications.sent}
          sub={`${notifications.pending} pending · ${notifications.failed} failed`}
          {...(notifications.failed ? { tone: 'danger' as const } : {})}
        />
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-xl font-bold">Inventory by event</h2>
        <Table caption="Inventory by event" head={['Event', 'Date', 'Status', 'Inventory', 'Revenue']}>
          {events.map((e) => (
            <tr key={e.id}>
              <td className="px-4 py-3 font-semibold">{e.title}</td>
              <td className="px-4 py-3 whitespace-nowrap text-ink-2">{formatDay(e.startsAt)}</td>
              <td className="px-4 py-3">
                <Badge tone={statusTone[e.status]}>{statusLabel[e.status]}</Badge>
              </td>
              <td className="px-4 py-3">
                <InventoryBar e={e} />
              </td>
              <td className="px-4 py-3 font-mono tabular">{formatINR(e.revenue)}</td>
            </tr>
          ))}
        </Table>
      </section>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
        <section>
          <h2 className="mb-3 text-xl font-bold">Failed attempts, last 24 h</h2>
          {failures24h.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line-strong p-5 text-[15px] text-ink-2">
              No failed holds or confirmations.
            </p>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {failures24h.map((f) => (
                <li
                  key={f.stage + f.reason}
                  className="flex items-center justify-between px-4 py-3 text-[15px]"
                >
                  <span>
                    <span className="font-mono text-xs text-muted">{f.stage}</span>{' '}
                    {f.reason.replaceAll('_', ' ').toLowerCase()}
                  </span>
                  <span className="font-mono font-bold tabular">{f.count}</span>
                </li>
              ))}
            </ul>
          )}
          <Link
            to="/admin/failures"
            className="mt-2 inline-block text-sm font-semibold text-accent hover:underline"
          >
            View all failures
          </Link>
        </section>
        <section>
          <h2 className="mb-3 text-xl font-bold">Recent activity</h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {recentActivity.length === 0 && <li className="px-4 py-3 text-ink-2">No activity yet.</li>}
            {recentActivity.slice(0, 10).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0 truncate">
                  <span className="font-semibold">{a.action.replaceAll('_', ' ').toLowerCase()}</span>{' '}
                  <span className="text-ink-2">
                    {a.entityType} #{a.entityId}
                    {a.actor ? ` · ${a.actor}` : ''}
                  </span>
                </span>
                <time className="shrink-0 font-mono text-xs text-muted" dateTime={a.createdAt}>
                  {formatStamp(a.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

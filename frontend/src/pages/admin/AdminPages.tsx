import { eventStatuses, type AdminOverview, type EventStatus } from '@houseful/shared';
import { Pencil, Plus, RotateCcw, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Dialog, Select, useToast } from '../../components/ui/overlays';
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  ErrorState,
  Field,
  Skeleton,
  cn,
} from '../../components/ui/primitives';
import {
  useAdminBookings,
  useAdminEvent,
  useAdminFailures,
  useAdminNotifications,
  useAdminOverview,
  useRetryNotification,
  useUpdateEvent,
} from '../../hooks/admin';
import { formatDay, formatINR, formatStamp } from '../../lib/format';
import { AdminHeader, Pager, StatCard, Table } from '../../layouts/AdminLayout';

type EventRow = AdminOverview['events'][number];

const statusTone: Record<EventStatus, 'success' | 'neutral' | 'solid' | 'danger'> = {
  ON_SALE: 'success',
  DRAFT: 'neutral',
  SOLD_OUT: 'solid',
  CANCELLED: 'danger',
};
const statusLabel: Record<EventStatus, string> = {
  ON_SALE: 'On sale',
  DRAFT: 'Draft',
  SOLD_OUT: 'Sold out',
  CANCELLED: 'Cancelled',
};

function InventoryBar({ e }: { e: Pick<EventRow, 'booked' | 'held' | 'available' | 'total'> }) {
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

function LoadState({ error, retry }: { error: boolean; retry: () => void }) {
  return error ? (
    <ErrorState message="This data could not be loaded." onRetry={retry} />
  ) : (
    <Skeleton className="h-72 w-full rounded-lg" />
  );
}

export function AdminOverviewPage() {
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

function ManageEventDialog({ row, onClose }: { row: EventRow; onClose: () => void }) {
  const detail = useAdminEvent(row.slug);
  const update = useUpdateEvent();
  const toast = useToast();
  const [status, setStatus] = useState<EventStatus>(row.status);
  const [featured, setFeatured] = useState<boolean | null>(null);
  const [flash, setFlash] = useState<boolean | null>(null);
  const [flashEnds, setFlashEnds] = useState('');
  const [prices, setPrices] = useState<Record<number, string>>({});
  const e = detail.data;
  const isFeatured = featured ?? e?.isFeatured ?? false;
  const isFlash = flash ?? e?.isFlashSale ?? false;

  const save = () => {
    if (!e) return;
    const tierPrices = Object.entries(prices).map(([tierId, rupees]) => ({
      tierId: Number(tierId),
      price: Math.round(Number(rupees) * 100),
    }));
    if (tierPrices.some((t) => !Number.isFinite(t.price) || t.price < 100)) {
      toast({ tone: 'error', title: 'Prices must be at least ₹1' });
      return;
    }
    if (flash === true && !flashEnds) {
      toast({ tone: 'error', title: 'Choose when the flash sale ends' });
      return;
    }
    update.mutate(
      {
        id: row.id,
        body: {
          ...(status !== row.status ? { status } : {}),
          ...(featured !== null ? { isFeatured: featured } : {}),
          ...(flash !== null
            ? { isFlashSale: flash, flashSaleEndsAt: flash ? new Date(flashEnds).toISOString() : null }
            : {}),
          ...(tierPrices.length ? { tierPrices } : {}),
        },
      },
      {
        onSuccess: () => {
          toast({ tone: 'success', title: 'Event updated' });
          onClose();
        },
        onError: (err) => toast({ tone: 'error', title: 'Update failed', body: err.message }),
      },
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="md"
      title={`Manage “${row.title}”`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={save} loading={update.isPending} disabled={!e}>
            Save changes
          </Button>
        </>
      }
    >
      {!e ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <div className="grid gap-5">
          <Select<EventStatus>
            label="Status"
            value={status}
            onChange={setStatus}
            options={eventStatuses.map((s) => ({ value: s, label: statusLabel[s] }))}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex items-center justify-between rounded-md border border-line px-3 py-2.5 text-[15px] font-semibold">
              Featured on home page
              <input
                type="checkbox"
                className="size-5 accent-[var(--accent)]"
                checked={isFeatured}
                onChange={(ev) => setFeatured(ev.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between rounded-md border border-line px-3 py-2.5 text-[15px] font-semibold">
              Flash sale
              <input
                type="checkbox"
                className="size-5 accent-[var(--accent)]"
                checked={isFlash}
                onChange={(ev) => setFlash(ev.target.checked)}
              />
            </label>
          </div>
          {flash === true && (
            <Field
              label="Flash sale ends (your local time)"
              type="datetime-local"
              value={flashEnds}
              onChange={(ev) => setFlashEnds(ev.target.value)}
            />
          )}
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Ticket prices (₹)</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {e.tiers.map((t) => (
                <Field
                  key={t.id}
                  label={t.name}
                  type="number"
                  min={1}
                  step="1"
                  inputMode="numeric"
                  value={prices[t.id] ?? String(t.price / 100)}
                  onChange={(ev) => setPrices((p) => ({ ...p, [t.id]: ev.target.value }))}
                />
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </Dialog>
  );
}

export function AdminEventsPage() {
  const o = useAdminOverview();
  const [editing, setEditing] = useState<EventRow | null>(null);
  return (
    <>
      <AdminHeader
        title="Events"
        description="Publish, pause and price events. Seats are generated from the venue layout when an event is created."
        action={
          <ButtonLink to="/admin/events/new">
            <Plus className="size-4" aria-hidden /> New event
          </ButtonLink>
        }
      />
      {!o.data ? (
        <LoadState error={o.isError} retry={() => void o.refetch()} />
      ) : (
        <Table caption="Events" head={['Event', 'Date', 'Status', 'Inventory', '']}>
          {o.data.events.map((e) => (
            <tr key={e.id}>
              <td className="px-4 py-3">
                <Link to={`/events/${e.slug}`} className="font-semibold hover:underline">
                  {e.title}
                </Link>
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-ink-2">{formatDay(e.startsAt)}</td>
              <td className="px-4 py-3">
                <Badge tone={statusTone[e.status]}>{statusLabel[e.status]}</Badge>
              </td>
              <td className="px-4 py-3">
                <InventoryBar e={e} />
              </td>
              <td className="px-4 py-3 text-right">
                <Button variant="outline" size="sm" icon={Pencil} onClick={() => setEditing(e)}>
                  Manage
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {editing && <ManageEventDialog row={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

export function AdminBookingsPage() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'ALL' | 'CONFIRMED' | 'CANCELLED'>('ALL');
  const [page, setPage] = useState(1);
  const list = useAdminBookings({
    page,
    pageSize: 20,
    ...(search ? { q: search } : {}),
    ...(status !== 'ALL' ? { status } : {}),
  });
  return (
    <>
      <AdminHeader
        title="Bookings"
        description="Every booking across all events. Open one to view the ticket or cancel it."
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <form
          role="search"
          className="relative min-w-60 flex-1"
          onSubmit={(ev) => {
            ev.preventDefault();
            setSearch(q.trim());
            setPage(1);
          }}
        >
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            value={q}
            onChange={(ev) => setQ(ev.target.value)}
            placeholder="Reference, name or email"
            aria-label="Search bookings"
            className="h-11 w-full rounded-md border border-line-strong bg-surface pr-3 pl-9 text-[15px]"
          />
        </form>
        <Select
          label="Status"
          hideLabel
          className="w-44"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            { value: 'ALL', label: 'All statuses' },
            { value: 'CONFIRMED', label: 'Confirmed' },
            { value: 'CANCELLED', label: 'Cancelled' },
          ]}
        />
      </div>
      {!list.data ? (
        <LoadState error={list.isError} retry={() => void list.refetch()} />
      ) : list.data.data.length === 0 ? (
        <EmptyState icon={Search} title="No bookings found">
          Try a different search or status.
        </EmptyState>
      ) : (
        <>
          <Table
            caption="Bookings"
            head={['Reference', 'Event', 'Customer', 'Seats', 'Total', 'Status', 'Booked']}
          >
            {list.data.data.map((b) => (
              <tr key={b.id}>
                <td className="px-4 py-3 font-mono">
                  <Link to={`/bookings/${b.reference}`} className="font-semibold text-accent hover:underline">
                    {b.reference}
                  </Link>
                </td>
                <td className="px-4 py-3">{b.eventTitle}</td>
                <td className="px-4 py-3">
                  {b.customerName}
                  <span className="block text-xs text-muted">{b.customerEmail}</span>
                </td>
                <td className="px-4 py-3 font-mono tabular">{b.seats}</td>
                <td className="px-4 py-3 font-mono tabular">{formatINR(b.total)}</td>
                <td className="px-4 py-3">
                  <Badge tone={b.status === 'CONFIRMED' ? 'success' : 'danger'}>
                    {b.status === 'CONFIRMED' ? 'Confirmed' : 'Cancelled'}
                  </Badge>
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-ink-2">{formatStamp(b.createdAt)}</td>
              </tr>
            ))}
          </Table>
          <Pager page={page} totalPages={list.data.meta.totalPages} onPage={setPage} />
        </>
      )}
    </>
  );
}

export function AdminFailuresPage() {
  const [page, setPage] = useState(1);
  const list = useAdminFailures({ page, pageSize: 25 });
  return (
    <>
      <AdminHeader
        title="Booking failures"
        description="Holds and confirmations that were refused, for example because another buyer took the seat first."
      />
      {!list.data ? (
        <LoadState error={list.isError} retry={() => void list.refetch()} />
      ) : list.data.data.length === 0 ? (
        <EmptyState icon={RotateCcw} title="No failures recorded" />
      ) : (
        <>
          <Table
            caption="Booking failures"
            head={['When', 'Stage', 'Reason', 'Event', 'Seats', 'Request ID']}
          >
            {list.data.data.map((f) => (
              <tr key={f.id}>
                <td className="px-4 py-3 whitespace-nowrap text-ink-2">{formatStamp(f.createdAt)}</td>
                <td className="px-4 py-3 font-mono text-xs">{f.stage}</td>
                <td className="px-4 py-3">
                  <Badge tone={f.reason === 'SEATS_UNAVAILABLE' ? 'marigold' : 'danger'}>
                    {f.reason.replaceAll('_', ' ').toLowerCase()}
                  </Badge>
                </td>
                <td className="px-4 py-3">{f.eventTitle ?? '—'}</td>
                <td className="px-4 py-3 font-mono tabular">{f.seatCount}</td>
                <td className="max-w-48 truncate px-4 py-3 font-mono text-xs text-muted" title={f.requestId}>
                  {f.requestId}
                </td>
              </tr>
            ))}
          </Table>
          <Pager page={page} totalPages={list.data.meta.totalPages} onPage={setPage} />
        </>
      )}
    </>
  );
}

export function AdminNotificationsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<'ALL' | 'PENDING' | 'SENT' | 'FAILED'>('ALL');
  const list = useAdminNotifications({ page, pageSize: 25, ...(status !== 'ALL' ? { status } : {}) });
  const retry = useRetryNotification();
  const toast = useToast();
  return (
    <>
      <AdminHeader
        title="Notifications"
        description="The outbox of booking messages published to Amazon SNS. A failed message never affects its booking."
        action={
          <Select
            label="Status"
            hideLabel
            className="w-44"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'All statuses' },
              { value: 'PENDING', label: 'Pending' },
              { value: 'SENT', label: 'Sent' },
              { value: 'FAILED', label: 'Failed' },
            ]}
          />
        }
      />
      {!list.data ? (
        <LoadState error={list.isError} retry={() => void list.refetch()} />
      ) : list.data.data.length === 0 ? (
        <EmptyState icon={RotateCcw} title="No notifications" />
      ) : (
        <>
          <Table
            caption="Notification outbox"
            head={['Booking', 'Type', 'Status', 'Attempts', 'Provider ID / error', 'Created', '']}
          >
            {list.data.data.map((n) => (
              <tr key={n.id}>
                <td className="px-4 py-3 font-mono">
                  <Link to={`/bookings/${n.bookingReference}`} className="text-accent hover:underline">
                    {n.bookingReference}
                  </Link>
                </td>
                <td className="px-4 py-3 text-xs">
                  {n.type === 'BOOKING_CONFIRMED' ? 'Confirmation' : 'Cancellation'}
                </td>
                <td className="px-4 py-3">
                  <Badge
                    tone={n.status === 'SENT' ? 'success' : n.status === 'FAILED' ? 'danger' : 'marigold'}
                  >
                    {n.status.toLowerCase()}
                  </Badge>
                </td>
                <td className="px-4 py-3 font-mono tabular">{n.attempts}</td>
                <td
                  className={cn(
                    'max-w-64 truncate px-4 py-3 font-mono text-xs',
                    n.lastError ? 'text-danger' : 'text-muted',
                  )}
                  title={n.lastError ?? n.providerMessageId ?? ''}
                >
                  {n.lastError ?? n.providerMessageId ?? '—'}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-ink-2">{formatStamp(n.createdAt)}</td>
                <td className="px-4 py-3 text-right">
                  {n.status === 'FAILED' && (
                    <Button
                      size="sm"
                      variant="outline"
                      icon={RotateCcw}
                      loading={retry.isPending && retry.variables === n.id}
                      onClick={() =>
                        retry.mutate(n.id, {
                          onSuccess: () => toast({ tone: 'success', title: 'Queued for another attempt' }),
                        })
                      }
                    >
                      Retry
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          <Pager page={page} totalPages={list.data.meta.totalPages} onPage={setPage} />
        </>
      )}
    </>
  );
}

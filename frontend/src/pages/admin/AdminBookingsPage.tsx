import { Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Select } from '../../components/ui/overlays';
import { Badge, EmptyState } from '../../components/ui/primitives';
import { useAdminBookings } from '../../hooks/admin';
import { formatINR, formatStamp } from '../../utils/format';
import { AdminHeader } from '../../components/admin/AdminHeader';
import { Pager, Table } from '../../components/admin/DataTable';
import { LoadState } from '../../components/admin/LoadState';

export default function AdminBookingsPage() {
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

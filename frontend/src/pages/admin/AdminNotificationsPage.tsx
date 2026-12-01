import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Select, useToast } from '../../components/ui/overlays';
import { Badge, Button, EmptyState, cn } from '../../components/ui/primitives';
import { useAdminNotifications, useRetryNotification } from '../../hooks/admin';
import { formatStamp } from '../../utils/format';
import { AdminHeader } from '../../components/admin/AdminHeader';
import { Pager, Table } from '../../components/admin/DataTable';
import { LoadState } from '../../components/admin/LoadState';

export default function AdminNotificationsPage() {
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

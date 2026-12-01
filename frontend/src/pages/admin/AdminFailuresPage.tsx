import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Badge, EmptyState } from '../../components/ui/primitives';
import { useAdminFailures } from '../../hooks/admin';
import { formatStamp } from '../../utils/format';
import { AdminHeader } from '../../components/admin/AdminHeader';
import { Pager, Table } from '../../components/admin/DataTable';
import { LoadState } from '../../components/admin/LoadState';

export default function AdminFailuresPage() {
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

import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, ButtonLink } from '../../components/ui/primitives';
import { useAdminOverview } from '../../hooks/admin';
import { formatDay } from '../../utils/format';
import { AdminHeader } from '../../components/admin/AdminHeader';
import { Table } from '../../components/admin/DataTable';
import { statusLabel, statusTone } from '../../components/admin/eventStatus';
import { InventoryBar, type EventRow } from '../../components/admin/InventoryBar';
import { LoadState } from '../../components/admin/LoadState';
import { ManageEventDialog } from '../../components/admin/ManageEventDialog';

export default function AdminEventsPage() {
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

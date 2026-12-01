import { Building2, Plus } from 'lucide-react';
import { MiniMap } from '../../components/seatmap/MiniMap';
import { previewSeatMap } from '../../components/seatmap/preview';
import { Badge, ButtonLink, EmptyState, ErrorState, Skeleton } from '../../components/ui/primitives';
import { useAdminVenues } from '../../hooks/admin';
import { AdminHeader } from '../../components/admin/AdminHeader';
import { kindLabel } from '../../components/admin/venueKind';

export default function AdminVenuesPage() {
  const venues = useAdminVenues();
  return (
    <>
      <AdminHeader
        title="Venues"
        description="Seating layouts. Every event copies its venue's seats into its own inventory."
        action={
          <ButtonLink to="/admin/venues/new">
            <Plus className="size-4" aria-hidden /> New venue
          </ButtonLink>
        }
      />
      {venues.isError ? (
        <ErrorState message="Venues could not be loaded." onRetry={() => void venues.refetch()} />
      ) : !venues.data ? (
        <Skeleton className="h-72 w-full rounded-lg" />
      ) : venues.data.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No venues yet"
          action={<ButtonLink to="/admin/venues/new">Create a venue</ButtonLink>}
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {venues.data.map((v) => {
            const seats = v.sections.reduce((n, s) => n + s.seatCount, 0);
            return (
              <li key={v.id} className="overflow-hidden rounded-lg border border-line bg-surface">
                <div className="bg-surface-2 p-4">
                  <MiniMap
                    map={previewSeatMap(
                      {
                        stage: v.stage,
                        stageLabel: v.stageLabel,
                        sections: v.sections.map((s) => ({ ...s, accessibleSeats: [] })),
                      },
                      v.name,
                    )}
                    className="h-44 w-full"
                  />
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold">{v.name}</h2>
                    <Badge>{kindLabel[v.kind]}</Badge>
                  </div>
                  <p className="text-sm text-ink-2">{v.address}</p>
                  <p className="mt-2 font-mono text-xs text-muted tabular">
                    {v.sections.length} sections · {seats.toLocaleString('en-IN')} seats
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

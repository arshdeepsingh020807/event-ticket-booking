import {
  venueBody,
  venueKinds,
  venueTemplates,
  type SectionGeometryInput,
  type VenueBody,
  type VenueLayout,
} from '@houseful/shared';
import { Building2, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { MiniMap } from '../../components/seatmap/MiniMap';
import { toSeats, type Seat } from '../../components/seatmap/geometry';
import { previewSeatMap } from '../../components/seatmap/preview';
import { SeatMapView } from '../../components/seatmap/SeatMapView';
import { Select, useToast } from '../../components/ui/overlays';
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Skeleton,
} from '../../components/ui/primitives';
import { useAdminVenues, useCreateVenue } from '../../hooks/admin';
import { AdminHeader } from '../../layouts/AdminLayout';

const kindLabel = { THEATRE: 'Theatre', STADIUM: 'Stadium', ARENA: 'Arena' } as const;

export function AdminVenuesPage() {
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

function Num({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
      {label}
      <input
        type="number"
        step={step}
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-9 w-full rounded-md border border-line-strong bg-surface px-2 font-mono text-sm text-ink tabular"
      />
    </label>
  );
}

const rowsDefaults: SectionGeometryInput = {
  kind: 'rows',
  x: -110,
  y: 0,
  rows: 5,
  seatsPerRow: 10,
  rotation: 0,
  curve: 0,
};
const arcDefaults: SectionGeometryInput = {
  kind: 'arc',
  cx: 0,
  cy: 0,
  radius: 300,
  startAngle: 60,
  endAngle: 120,
  rows: 6,
};

function GeometryFields({
  g,
  onChange,
}: {
  g: SectionGeometryInput;
  onChange: (g: SectionGeometryInput) => void;
}) {
  if (g.kind === 'rows') {
    const set = (k: keyof typeof g) => (v: number) => onChange({ ...g, [k]: v });
    return (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <Num label="X" value={g.x} onChange={set('x')} step={10} />
        <Num label="Y" value={g.y} onChange={set('y')} step={10} />
        <Num label="Rows" value={g.rows} onChange={set('rows')} />
        <Num label="Seats/row" value={g.seatsPerRow} onChange={set('seatsPerRow')} />
        <Num label="Rotate °" value={g.rotation} onChange={set('rotation')} step={2} />
        <Num label="Curve" value={g.curve} onChange={set('curve')} step={2} />
      </div>
    );
  }
  const set = (k: keyof typeof g) => (v: number) => onChange({ ...g, [k]: v });
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      <Num label="Centre X" value={g.cx} onChange={set('cx')} step={10} />
      <Num label="Centre Y" value={g.cy} onChange={set('cy')} step={10} />
      <Num label="Radius" value={g.radius} onChange={set('radius')} step={10} />
      <Num label="Start °" value={g.startAngle} onChange={set('startAngle')} step={5} />
      <Num label="End °" value={g.endAngle} onChange={set('endAngle')} step={5} />
      <Num label="Rows" value={g.rows} onChange={set('rows')} />
    </div>
  );
}

export function VenueBuilderPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const create = useCreateVenue();
  const [info, setInfo] = useState({ name: '', city: '', address: '' });
  const [kind, setKind] = useState<VenueBody['kind']>('THEATRE');
  const [layout, setLayout] = useState<VenueLayout>(() => structuredClone(venueTemplates.THEATRE));
  const [issues, setIssues] = useState<string[]>([]);

  const map = useMemo(() => previewSeatMap(layout, info.name || 'New venue'), [layout, info.name]);
  const seats = useMemo(() => toSeats(map), [map]);
  const sectionNames = useMemo(() => new Map(map.sections.map((s) => [s.id, s.name])), [map]);

  const updateSection = (i: number, patch: Partial<VenueLayout['sections'][number]>) =>
    setLayout((l) => ({ ...l, sections: l.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  // Clicking a seat in the preview toggles it as a wheelchair space.
  const toggleAccessible = (seat: Seat) => {
    const i = seat.sectionId - 1;
    const key = `${seat.row}-${seat.number}`;
    const current = layout.sections[i]?.accessibleSeats ?? [];
    updateSection(i, {
      accessibleSeats: current.includes(key) ? current.filter((k) => k !== key) : [...current, key],
    });
  };

  const save = () => {
    const parsed = venueBody.safeParse({ ...info, kind, ...layout });
    if (!parsed.success) {
      setIssues(parsed.error.issues.map((i) => `${i.path.join(' › ') || 'Venue'}: ${i.message}`));
      return;
    }
    setIssues([]);
    create.mutate(parsed.data, {
      onSuccess: () => {
        toast({ tone: 'success', title: 'Venue created' });
        void navigate('/admin/venues');
      },
      onError: (err) => setIssues([err.message]),
    });
  };

  return (
    <>
      <AdminHeader
        title="New venue"
        description="Start from a template, then adjust sections. Click seats in the preview to mark wheelchair spaces."
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-5">
          <section className="grid gap-4 rounded-lg border border-line bg-surface p-5 sm:grid-cols-2">
            <Field
              label="Venue name"
              value={info.name}
              onChange={(e) => setInfo({ ...info, name: e.target.value })}
              className="sm:col-span-2"
            />
            <Field
              label="City"
              value={info.city}
              onChange={(e) => setInfo({ ...info, city: e.target.value })}
            />
            <Select<VenueBody['kind']>
              label="Type (resets the layout)"
              value={kind}
              onChange={(k) => {
                setKind(k);
                setLayout(structuredClone(venueTemplates[k]));
              }}
              options={venueKinds.map((k) => ({ value: k, label: kindLabel[k] }))}
            />
            <Field
              label="Address"
              value={info.address}
              onChange={(e) => setInfo({ ...info, address: e.target.value })}
              className="sm:col-span-2"
            />
            <Field
              label="Stage or pitch label"
              value={layout.stageLabel}
              onChange={(e) => setLayout({ ...layout, stageLabel: e.target.value })}
            />
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Sections</h2>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  icon={Plus}
                  onClick={() =>
                    setLayout({
                      ...layout,
                      sections: [
                        ...layout.sections,
                        {
                          code: `S${layout.sections.length + 1}`,
                          name: 'New section',
                          geometry: rowsDefaults,
                          accessibleSeats: [],
                        },
                      ],
                    })
                  }
                >
                  Rows
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  icon={Plus}
                  onClick={() =>
                    setLayout({
                      ...layout,
                      sections: [
                        ...layout.sections,
                        {
                          code: `A${layout.sections.length + 1}`,
                          name: 'New stand',
                          geometry: arcDefaults,
                          accessibleSeats: [],
                        },
                      ],
                    })
                  }
                >
                  Arc
                </Button>
              </div>
            </div>
            {layout.sections.map((s, i) => (
              <div key={i} className="rounded-lg border border-line bg-surface p-4">
                <div className="mb-3 flex items-end gap-2">
                  <Field
                    label="Code"
                    value={s.code}
                    onChange={(e) => updateSection(i, { code: e.target.value.toUpperCase() })}
                    className="w-24"
                  />
                  <Field
                    label="Name"
                    value={s.name}
                    onChange={(e) => updateSection(i, { name: e.target.value })}
                    className="flex-1"
                  />
                  <IconButton
                    icon={Trash2}
                    label={`Remove ${s.name}`}
                    disabled={layout.sections.length === 1}
                    onClick={() =>
                      setLayout({ ...layout, sections: layout.sections.filter((_, j) => j !== i) })
                    }
                  />
                </div>
                <GeometryFields
                  g={s.geometry}
                  onChange={(geometry) => updateSection(i, { geometry, accessibleSeats: [] })}
                />
                {s.accessibleSeats.length > 0 && (
                  <p className="mt-2 font-mono text-xs text-muted">
                    Wheelchair: {s.accessibleSeats.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </section>

          {issues.length > 0 && (
            <ul
              role="alert"
              className="list-inside list-disc rounded-md border border-danger/40 bg-danger-soft p-4 text-sm text-danger"
            >
              {issues.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-3">
            <Button onClick={save} loading={create.isPending}>
              Create venue
            </Button>
            <ButtonLink to="/admin/venues" variant="ghost">
              Cancel
            </ButtonLink>
          </div>
        </div>

        <div className="xl:sticky xl:top-24 xl:self-start">
          <p className="mb-2 font-mono text-xs text-muted tabular">
            Preview · {seats.length.toLocaleString('en-IN')} seats · {layout.sections.length} sections
          </p>
          <div className="xl:h-[620px]">
            <SeatMapView
              map={map}
              seats={seats}
              stateOf={() => 'available'}
              onToggle={toggleAccessible}
              tierFilter={null}
              sectionNames={sectionNames}
            />
          </div>
        </div>
      </div>
    </>
  );
}

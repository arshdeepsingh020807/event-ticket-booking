import { venueBody, venueKinds, venueTemplates, type VenueBody, type VenueLayout } from '@houseful/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { toSeats, type Seat } from '../../components/seatmap/geometry';
import { previewSeatMap } from '../../components/seatmap/preview';
import { SeatMapView } from '../../components/seatmap/SeatMapView';
import { Select, useToast } from '../../components/ui/overlays';
import { Button, ButtonLink, Field, IconButton } from '../../components/ui/primitives';
import { useCreateVenue } from '../../hooks/admin';
import { AdminHeader } from '../../components/admin/AdminHeader';
import { kindLabel } from '../../components/admin/venueKind';
import { GeometryFields, arcDefaults, rowsDefaults } from '../../components/admin/GeometryFields';

export default function VenueBuilderPage() {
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

import { eventBody, eventStatuses, resolveTier, type EventStatus, type TierRule } from '@houseful/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { EventImage } from '../../components/events/EventImage';
import { toSeats } from '../../components/seatmap/geometry';
import { previewSeatMap } from '../../components/seatmap/preview';
import { SeatMapView } from '../../components/seatmap/SeatMapView';
import { Select, useToast } from '../../components/ui/overlays';
import { Button, ButtonLink, Field, IconButton, Skeleton, cn } from '../../components/ui/primitives';
import { useAdminVenues, useCreateEvent } from '../../hooks/admin';
import { useFilters } from '../../hooks/queries';
import { imageKeys } from '../../utils/images';
import { AdminHeader } from '../../components/admin/AdminHeader';

const PALETTE = ['#C8341B', '#0F766E', '#1D4ED8', '#B7791F', '#7C3AED', '#BE185D'];
const statusLabel: Record<EventStatus, string> = {
  ON_SALE: 'On sale',
  DRAFT: 'Draft',
  SOLD_OUT: 'Sold out',
  CANCELLED: 'Cancelled',
};

/** datetime-local values are in the admin's local time; the API stores UTC instants. */
const toIso = (local: string) => (local ? new Date(local).toISOString() : '');

interface Tier {
  name: string;
  rupees: string;
  color: string;
}

export default function EventCreatorPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const filters = useFilters();
  const venues = useAdminVenues();
  const create = useCreateEvent();
  const [f, setF] = useState({
    title: '',
    organiser: '',
    description: '',
    categoryId: '',
    venueId: '',
    imageKey: imageKeys[0] ?? 'hamlet',
    startsAt: '',
    endsAt: '',
    saleStartsAt: '',
    flashEndsAt: '',
  });
  const [status, setStatus] = useState<EventStatus>('DRAFT');
  const [flags, setFlags] = useState({ featured: false, flash: false });
  const [tiers, setTiers] = useState<Tier[]>([
    { name: 'Premium', rupees: '2500', color: PALETTE[0] ?? '#C8341B' },
    { name: 'Standard', rupees: '1200', color: PALETTE[1] ?? '#0F766E' },
  ]);
  const [sectionTier, setSectionTier] = useState<Record<number, string>>({});
  const [rowRules, setRowRules] = useState<TierRule[]>([]);
  const [draftRule, setDraftRule] = useState<{ sectionId: number; tierName: string; rows: string[] } | null>(
    null,
  );
  const [issues, setIssues] = useState<string[]>([]);

  const venue = venues.data?.find((v) => String(v.id) === f.venueId);
  const tierNames = tiers.map((t) => t.name.trim()).filter(Boolean);
  const defaultTier = tierNames.at(-1) ?? '';
  const rules: TierRule[] = [
    ...(venue?.sections ?? []).map((s) => ({ sectionId: s.id, tierName: sectionTier[s.id] ?? defaultTier })),
    ...rowRules,
  ];

  // Preview uses the real section ids, so the shared tier resolver gives exactly what the server will assign.
  const preview = (() => {
    if (!venue) return null;
    const layout = {
      stage: venue.stage,
      stageLabel: venue.stageLabel,
      sections: venue.sections.map((s) => ({ ...s, accessibleSeats: [] })),
    };
    const byIndex = rules.map((r) => ({
      ...r,
      sectionId: venue.sections.findIndex((s) => s.id === r.sectionId) + 1,
    }));
    const map = previewSeatMap(
      layout,
      venue.name,
      tiers.map((t) => ({
        name: t.name.trim(),
        price: Math.round(Number(t.rupees) * 100) || 0,
        color: t.color,
      })),
      byIndex,
    );
    return { map, seats: toSeats(map), names: new Map(map.sections.map((s) => [s.id, s.name])) };
  })();

  const unpriced = venue
    ? venue.sections.reduce((n, s) => n + s.rows.filter((row) => !resolveTier(s.id, row, rules)).length, 0)
    : 0;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });

  const save = () => {
    const parsed = eventBody.safeParse({
      title: f.title,
      organiser: f.organiser,
      description: f.description,
      categoryId: f.categoryId,
      venueId: f.venueId,
      imageKey: f.imageKey,
      startsAt: toIso(f.startsAt),
      endsAt: toIso(f.endsAt),
      saleStartsAt: toIso(f.saleStartsAt),
      status,
      isFeatured: flags.featured,
      isFlashSale: flags.flash,
      flashSaleEndsAt: flags.flash && f.flashEndsAt ? toIso(f.flashEndsAt) : null,
      tiers: tiers.map((t) => ({
        name: t.name.trim(),
        price: Math.round(Number(t.rupees) * 100),
        color: t.color,
      })),
      tierRules: rules,
    });
    if (!parsed.success) {
      setIssues(parsed.error.issues.map((i) => `${i.path.join(' › ') || 'Event'}: ${i.message}`));
      return;
    }
    setIssues([]);
    create.mutate(parsed.data, {
      onSuccess: (e) => {
        toast({
          tone: 'success',
          title: 'Event created',
          body: e.status === 'DRAFT' ? 'It is a draft until you publish it.' : 'It is now on sale.',
        });
        void navigate('/admin/events');
      },
      onError: (err) => setIssues([err.message]),
    });
  };

  return (
    <>
      <AdminHeader
        title="New event"
        description="Seats are copied from the venue and priced by the rules below."
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <section className="grid gap-4 rounded-lg border border-line bg-surface p-5 sm:grid-cols-2">
            <Field label="Title" value={f.title} onChange={set('title')} className="sm:col-span-2" />
            <Field label="Organiser" value={f.organiser} onChange={set('organiser')} />
            <Select
              label="Category"
              value={f.categoryId || 'none'}
              onChange={(v) => setF({ ...f, categoryId: v === 'none' ? '' : v })}
              options={[
                { value: 'none', label: 'Choose a category' },
                ...(filters.data?.categories ?? []).map((c) => ({ value: String(c.id), label: c.name })),
              ]}
            />
            <label className="flex flex-col gap-1.5 text-sm font-semibold sm:col-span-2">
              Description
              <textarea
                value={f.description}
                onChange={set('description')}
                rows={4}
                className="rounded-md border border-line-strong bg-surface px-3 py-2 text-[15px] font-normal"
              />
            </label>
            <Field label="Starts" type="datetime-local" value={f.startsAt} onChange={set('startsAt')} />
            <Field label="Ends" type="datetime-local" value={f.endsAt} onChange={set('endsAt')} />
            <Field
              label="Sales open"
              type="datetime-local"
              value={f.saleStartsAt}
              onChange={set('saleStartsAt')}
            />
            <Select<EventStatus>
              label="Status"
              value={status}
              onChange={setStatus}
              options={eventStatuses.map((s) => ({ value: s, label: statusLabel[s] }))}
            />
            <label className="flex items-center justify-between rounded-md border border-line px-3 py-2.5 text-[15px] font-semibold">
              Featured
              <input
                type="checkbox"
                className="size-5 accent-[var(--accent)]"
                checked={flags.featured}
                onChange={(e) => setFlags({ ...flags, featured: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between rounded-md border border-line px-3 py-2.5 text-[15px] font-semibold">
              Flash sale
              <input
                type="checkbox"
                className="size-5 accent-[var(--accent)]"
                checked={flags.flash}
                onChange={(e) => setFlags({ ...flags, flash: e.target.checked })}
              />
            </label>
            {flags.flash && (
              <Field
                label="Flash sale ends"
                type="datetime-local"
                value={f.flashEndsAt}
                onChange={set('flashEndsAt')}
                className="sm:col-span-2"
              />
            )}
          </section>

          <fieldset className="rounded-lg border border-line bg-surface p-5">
            <legend className="px-1 text-sm font-semibold">Image</legend>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {imageKeys.map((key) => (
                <label
                  key={key}
                  className={cn(
                    'cursor-pointer overflow-hidden rounded-md border-2',
                    f.imageKey === key ? 'border-accent' : 'border-transparent',
                  )}
                >
                  <input
                    type="radio"
                    name="image"
                    className="sr-only"
                    checked={f.imageKey === key}
                    onChange={() => setF({ ...f, imageKey: key })}
                  />
                  <span className="sr-only">{key}</span>
                  <div className="aspect-[16/9]">
                    <EventImage imageKey={key} alt="" sizes="160px" />
                  </div>
                </label>
              ))}
            </div>
          </fieldset>

          <section className="rounded-lg border border-line bg-surface p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Ticket tiers</h2>
              <Button
                size="sm"
                variant="outline"
                icon={Plus}
                disabled={tiers.length >= 6}
                onClick={() =>
                  setTiers([
                    ...tiers,
                    {
                      name: `Tier ${tiers.length + 1}`,
                      rupees: '500',
                      color: PALETTE[tiers.length % PALETTE.length] ?? '#888888',
                    },
                  ])
                }
              >
                Add tier
              </Button>
            </div>
            <div className="flex flex-col gap-3">
              {tiers.map((t, i) => (
                <div key={i} className="flex items-end gap-2">
                  <Field
                    label="Name"
                    value={t.name}
                    onChange={(e) =>
                      setTiers(tiers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
                    }
                    className="flex-1"
                  />
                  <Field
                    label="Price (₹)"
                    type="number"
                    min={1}
                    value={t.rupees}
                    onChange={(e) =>
                      setTiers(tiers.map((x, j) => (j === i ? { ...x, rupees: e.target.value } : x)))
                    }
                    className="w-28"
                  />
                  <div
                    className="flex h-11 items-center gap-1"
                    role="radiogroup"
                    aria-label={`Colour for ${t.name}`}
                  >
                    {PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={t.color === c}
                        aria-label={c}
                        onClick={() => setTiers(tiers.map((x, j) => (j === i ? { ...x, color: c } : x)))}
                        className={cn(
                          'size-6 rounded-full border-2',
                          t.color === c ? 'border-ink' : 'border-transparent',
                        )}
                        style={{ background: c }}
                      />
                    ))}
                  </div>
                  <IconButton
                    icon={Trash2}
                    label={`Remove ${t.name}`}
                    disabled={tiers.length === 1}
                    onClick={() => setTiers(tiers.filter((_, j) => j !== i))}
                  />
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-lg border border-line bg-surface p-5">
            <h2 className="text-lg font-bold">Venue and pricing</h2>
            <Select
              label="Venue"
              className="mt-3"
              value={f.venueId || 'none'}
              onChange={(v) => {
                setF({ ...f, venueId: v === 'none' ? '' : v });
                setSectionTier({});
                setRowRules([]);
              }}
              options={[
                { value: 'none', label: 'Choose a venue' },
                ...(venues.data ?? []).map((v) => ({ value: String(v.id), label: `${v.name}, ${v.city}` })),
              ]}
            />
            {venue && (
              <div className="mt-4 flex flex-col gap-2">
                {venue.sections.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 rounded-md bg-surface-2 px-3 py-2"
                  >
                    <span className="text-[15px] font-semibold">
                      {s.name} <span className="font-mono text-xs text-muted">{s.seatCount} seats</span>
                    </span>
                    <select
                      aria-label={`Tier for ${s.name}`}
                      value={sectionTier[s.id] ?? defaultTier}
                      onChange={(e) => setSectionTier({ ...sectionTier, [s.id]: e.target.value })}
                      className="h-9 rounded-md border border-line-strong bg-surface px-2 text-sm"
                    >
                      {tierNames.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </div>
                ))}
                {rowRules.map((r, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-3 rounded-md border border-dashed border-line-strong px-3 py-2 text-sm"
                  >
                    <span>
                      {venue.sections.find((s) => s.id === r.sectionId)?.name} rows {r.rows?.join(', ')} →{' '}
                      <strong>{r.tierName}</strong>
                    </span>
                    <IconButton
                      icon={Trash2}
                      label="Remove row rule"
                      className="size-8"
                      onClick={() => setRowRules(rowRules.filter((_, j) => j !== i))}
                    />
                  </div>
                ))}
                {draftRule ? (
                  <div className="rounded-md border border-line p-3">
                    <div className="flex flex-wrap gap-2">
                      <select
                        aria-label="Section"
                        value={draftRule.sectionId}
                        onChange={(e) =>
                          setDraftRule({ ...draftRule, sectionId: Number(e.target.value), rows: [] })
                        }
                        className="h-9 rounded-md border border-line-strong bg-surface px-2 text-sm"
                      >
                        {venue.sections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Tier"
                        value={draftRule.tierName}
                        onChange={(e) => setDraftRule({ ...draftRule, tierName: e.target.value })}
                        className="h-9 rounded-md border border-line-strong bg-surface px-2 text-sm"
                      >
                        {tierNames.map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Rows">
                      {venue.sections
                        .find((s) => s.id === draftRule.sectionId)
                        ?.rows.map((row) => {
                          const on = draftRule.rows.includes(row);
                          return (
                            <button
                              key={row}
                              type="button"
                              aria-pressed={on}
                              onClick={() =>
                                setDraftRule({
                                  ...draftRule,
                                  rows: on
                                    ? draftRule.rows.filter((x) => x !== row)
                                    : [...draftRule.rows, row],
                                })
                              }
                              className={cn(
                                'size-9 rounded-md border font-mono text-sm',
                                on ? 'border-ink bg-ink text-bg' : 'border-line-strong',
                              )}
                            >
                              {row}
                            </button>
                          );
                        })}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        disabled={draftRule.rows.length === 0}
                        onClick={() => {
                          setRowRules([...rowRules, draftRule]);
                          setDraftRule(null);
                        }}
                      >
                        Add rule
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDraftRule(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    icon={Plus}
                    className="self-start"
                    onClick={() =>
                      setDraftRule({
                        sectionId: venue.sections[0]?.id ?? 0,
                        tierName: tierNames[0] ?? '',
                        rows: [],
                      })
                    }
                  >
                    Price specific rows differently
                  </Button>
                )}
              </div>
            )}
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
            <Button onClick={save} loading={create.isPending} disabled={!venue || unpriced > 0}>
              Create event
            </Button>
            <ButtonLink to="/admin/events" variant="ghost">
              Cancel
            </ButtonLink>
          </div>
        </div>

        <div className="xl:sticky xl:top-24 xl:self-start">
          {preview ? (
            <>
              <p className="mb-2 font-mono text-xs text-muted tabular">
                Pricing preview · {preview.seats.length.toLocaleString('en-IN')} seats
                {unpriced ? ` · ${unpriced} rows without a tier` : ''}
              </p>
              <div className="xl:h-[620px]">
                <SeatMapView
                  map={preview.map}
                  seats={preview.seats}
                  stateOf={() => 'available'}
                  onToggle={() => undefined}
                  tierFilter={null}
                  sectionNames={preview.names}
                />
              </div>
            </>
          ) : venues.isPending ? (
            <Skeleton className="h-[420px] w-full rounded-lg" />
          ) : (
            <p className="rounded-lg border border-dashed border-line-strong p-10 text-center text-ink-2">
              Choose a venue to preview how its seats will be priced.
            </p>
          )}
        </div>
      </div>
    </>
  );
}

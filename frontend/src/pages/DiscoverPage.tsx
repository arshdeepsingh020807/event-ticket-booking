import { eventSorts, type EventListQuery, type EventSort } from '@houseful/shared';
import { CalendarSearch, ChevronLeft, ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import { Slider } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { EventCard, EventCardSkeleton } from '../components/events/EventCard';
import { Dialog, Select } from '../components/ui/overlays';
import { Button, Container, EmptyState, ErrorState, cn } from '../components/ui/primitives';
import { useEvents, useFilters } from '../hooks/queries';
import { formatDay } from '../utils/format';

const PAGE_SIZE = 12;
const PRICE_MAX = 5000;
const sortLabels: Record<EventSort, string> = {
  relevance: 'Recommended',
  date: 'Date: soonest first',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
};

type Params = Partial<
  Record<
    'q' | 'category' | 'city' | 'from' | 'to' | 'minPrice' | 'maxPrice' | 'flashSale' | 'sort' | 'page',
    string | undefined
  >
>;

function readQuery(params: URLSearchParams): Partial<EventListQuery> {
  const num = (k: string) => {
    const v = Number(params.get(k));
    return params.has(k) && Number.isFinite(v) ? v : undefined;
  };
  const sort = params.get('sort');
  const q: Partial<EventListQuery> = { pageSize: PAGE_SIZE, page: Math.max(1, num('page') ?? 1) };
  for (const k of ['q', 'category', 'city', 'from', 'to'] as const) {
    const v = params.get(k);
    if (v) q[k] = v;
  }
  const min = num('minPrice');
  const max = num('maxPrice');
  if (min !== undefined) q.minPrice = min;
  if (max !== undefined) q.maxPrice = max;
  if (params.get('flashSale') === 'true') q.flashSale = true;
  if (sort && (eventSorts as readonly string[]).includes(sort)) q.sort = sort as EventSort;
  return q;
}

function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="border-b border-line pb-5">
      <legend className="mb-3 font-mono text-xs font-semibold tracking-[0.14em] text-muted uppercase">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

function OptionList({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: string | undefined;
  options: { value: string; label: string; count?: number }[];
  onChange: (v: string | undefined) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      {[{ value: '', label: 'All', count: undefined }, ...options].map((o) => {
        const active = (value ?? '') === o.value;
        return (
          <label
            key={o.value || 'all'}
            className={cn(
              'flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-[15px] transition-colors hover:bg-surface-2',
              active && 'bg-surface-2 font-semibold',
            )}
          >
            <span className="flex items-center gap-2.5">
              <input
                type="radio"
                name={name}
                className="size-4 accent-[var(--accent)]"
                checked={active}
                onChange={() => onChange(o.value || undefined)}
              />
              {o.label}
            </span>
            {o.count !== undefined && <span className="font-mono text-xs text-muted tabular">{o.count}</span>}
          </label>
        );
      })}
    </div>
  );
}

function PriceRange({
  min,
  max,
  onCommit,
}: {
  min: number;
  max: number;
  onCommit: (min: number, max: number) => void;
}) {
  const [draft, setDraft] = useState<[number, number] | null>(null);
  const [lo, hi] = draft ?? [min, max];
  return (
    <div>
      <div className="mb-4 flex justify-between font-mono text-sm tabular">
        <span>₹{lo.toLocaleString('en-IN')}</span>
        <span>
          {hi >= PRICE_MAX ? `₹${PRICE_MAX.toLocaleString('en-IN')}+` : `₹${hi.toLocaleString('en-IN')}`}
        </span>
      </div>
      <Slider.Root
        className="relative flex h-5 touch-none items-center select-none"
        min={0}
        max={PRICE_MAX}
        step={100}
        minStepsBetweenThumbs={1}
        value={[lo, hi]}
        onValueChange={(v) => setDraft([v[0] ?? 0, v[1] ?? PRICE_MAX])}
        onValueCommit={(v) => {
          setDraft(null);
          onCommit(v[0] ?? 0, v[1] ?? PRICE_MAX);
        }}
      >
        <Slider.Track className="relative h-1.5 grow rounded-full bg-surface-3">
          <Slider.Range className="absolute h-full rounded-full bg-accent" />
        </Slider.Track>
        {(['Minimum price', 'Maximum price'] as const).map((label) => (
          <Slider.Thumb
            key={label}
            aria-label={label}
            className="block size-5 rounded-full border-2 border-accent bg-surface shadow-sm focus-visible:ring-2 focus-visible:ring-focus/50 focus-visible:outline-none"
          />
        ))}
      </Slider.Root>
    </div>
  );
}

export default function DiscoverPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const events = useEvents(query);
  const filters = useFilters();
  const [sheet, setSheet] = useState(false);

  const update = (patch: Params) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  };
  const clearAll = () =>
    setParams(
      params.get('sort') ? new URLSearchParams({ sort: params.get('sort') ?? '' }) : new URLSearchParams(),
    );

  const categoryName = filters.data?.categories.find((c) => c.slug === query.category)?.name;
  const chips: { label: string; clear: Params }[] = [
    ...(query.q ? [{ label: `“${query.q}”`, clear: { q: undefined } }] : []),
    ...(categoryName ? [{ label: categoryName, clear: { category: undefined } }] : []),
    ...(query.city ? [{ label: query.city, clear: { city: undefined } }] : []),
    ...(query.from || query.to
      ? [
          {
            label: `${query.from ? formatDay(`${query.from}T12:00:00+05:30`) : 'Any'} – ${query.to ? formatDay(`${query.to}T12:00:00+05:30`) : 'any'}`,
            clear: { from: undefined, to: undefined },
          },
        ]
      : []),
    ...(query.minPrice !== undefined || query.maxPrice !== undefined
      ? [
          {
            label: `₹${(query.minPrice ?? 0).toLocaleString('en-IN')} – ${query.maxPrice !== undefined && query.maxPrice < PRICE_MAX ? `₹${query.maxPrice.toLocaleString('en-IN')}` : 'any'}`,
            clear: { minPrice: undefined, maxPrice: undefined },
          },
        ]
      : []),
    ...(query.flashSale ? [{ label: 'Flash sales', clear: { flashSale: undefined } }] : []),
  ];

  const panel = (
    <div className="flex flex-col gap-5">
      <FilterGroup title="Category">
        <OptionList
          name="category"
          value={query.category}
          options={(filters.data?.categories ?? []).map((c) => ({
            value: c.slug,
            label: c.name,
            count: c.eventCount,
          }))}
          onChange={(v) => update({ category: v })}
        />
      </FilterGroup>
      <FilterGroup title="City">
        <OptionList
          name="city"
          value={query.city}
          options={(filters.data?.cities ?? []).map((c) => ({ value: c, label: c }))}
          onChange={(v) => update({ city: v })}
        />
      </FilterGroup>
      <FilterGroup title="Dates">
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            From
            <input
              type="date"
              value={query.from ?? ''}
              max={query.to}
              onChange={(e) => update({ from: e.target.value })}
              className="h-11 rounded-md border border-line-strong bg-surface px-2 text-[15px] font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            To
            <input
              type="date"
              value={query.to ?? ''}
              min={query.from}
              onChange={(e) => update({ to: e.target.value })}
              className="h-11 rounded-md border border-line-strong bg-surface px-2 text-[15px] font-normal"
            />
          </label>
        </div>
      </FilterGroup>
      <FilterGroup title="Price per ticket">
        <PriceRange
          min={query.minPrice ?? 0}
          max={query.maxPrice ?? PRICE_MAX}
          onCommit={(lo, hi) =>
            update({
              minPrice: lo > 0 ? String(lo) : undefined,
              maxPrice: hi < PRICE_MAX ? String(hi) : undefined,
            })
          }
        />
      </FilterGroup>
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-3 text-[15px] font-semibold">
        Flash sales only
        <input
          type="checkbox"
          className="size-5 accent-[var(--accent)]"
          checked={query.flashSale === true}
          onChange={(e) => update({ flashSale: e.target.checked ? 'true' : undefined })}
        />
      </label>
    </div>
  );

  const meta = events.data?.meta;
  const page = query.page ?? 1;

  return (
    <Container className="pt-8 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-semibold tracking-[0.14em] text-accent uppercase">Discover</p>
          <h1 className="mt-1 text-4xl font-extrabold sm:text-5xl">
            {query.q ? `Results for “${query.q}”` : 'All events'}
          </h1>
          <p className="mt-2 text-[15px] text-ink-2" aria-live="polite">
            {meta ? `${meta.total} ${meta.total === 1 ? 'event' : 'events'} found` : 'Loading events…'}
          </p>
        </div>
        <div className="flex w-full items-end gap-2 sm:w-auto">
          <Button
            variant="outline"
            icon={SlidersHorizontal}
            className="lg:hidden"
            onClick={() => setSheet(true)}
          >
            Filters{chips.length ? ` (${chips.length})` : ''}
          </Button>
          <Select<EventSort>
            label="Sort events by"
            hideLabel
            className="min-w-52 flex-1 sm:flex-none"
            value={query.sort ?? 'relevance'}
            onChange={(v) => update({ sort: v === 'relevance' ? undefined : v })}
            options={eventSorts.map((s) => ({ value: s, label: sortLabels[s] }))}
          />
        </div>
      </div>

      {chips.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {chips.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => update(c.clear)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-3 text-sm font-semibold text-bg hover:bg-ink-2"
              aria-label={`Remove filter ${c.label}`}
            >
              {c.label} <X className="size-3.5" aria-hidden />
            </button>
          ))}
          <button
            type="button"
            onClick={clearAll}
            className="h-9 px-2 text-sm font-semibold text-accent hover:underline"
          >
            Clear all
          </button>
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="hidden lg:block" aria-label="Filters">
          {panel}
        </aside>
        <section aria-label="Results">
          {events.isError ? (
            <ErrorState
              message="We couldn't load events. Check your connection and try again."
              onRetry={() => void events.refetch()}
            />
          ) : events.isPending ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <EventCardSkeleton key={i} />
              ))}
            </div>
          ) : events.data.data.length === 0 ? (
            <EmptyState
              icon={CalendarSearch}
              title="No events match"
              action={
                <Button variant="outline" onClick={clearAll}>
                  Clear filters
                </Button>
              }
            >
              Try a different date, city or price range.
            </EmptyState>
          ) : (
            <>
              <div
                className={cn(
                  'grid gap-5 transition-opacity sm:grid-cols-2 xl:grid-cols-3',
                  events.isPlaceholderData && 'opacity-60',
                )}
              >
                {events.data.data.map((e) => (
                  <EventCard key={e.id} event={e} />
                ))}
              </div>
              {meta && meta.totalPages > 1 && (
                <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => update({ page: String(page - 1) })}
                    aria-label="Previous page"
                    className="flex size-10 items-center justify-center rounded-md border border-line bg-surface hover:border-ink disabled:opacity-40"
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                  </button>
                  {Array.from({ length: meta.totalPages }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => update({ page: String(n) })}
                      aria-current={n === page ? 'page' : undefined}
                      className={cn(
                        'size-10 rounded-md border font-mono text-sm font-semibold tabular',
                        n === page ? 'border-ink bg-ink text-bg' : 'border-line bg-surface hover:border-ink',
                      )}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={page >= meta.totalPages}
                    onClick={() => update({ page: String(page + 1) })}
                    aria-label="Next page"
                    className="flex size-10 items-center justify-center rounded-md border border-line bg-surface hover:border-ink disabled:opacity-40"
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </button>
                </nav>
              )}
            </>
          )}
        </section>
      </div>

      <Dialog
        open={sheet}
        onOpenChange={setSheet}
        title="Filters"
        size="md"
        footer={<Button onClick={() => setSheet(false)}>Show {meta?.total ?? ''} events</Button>}
      >
        {panel}
      </Dialog>
    </Container>
  );
}

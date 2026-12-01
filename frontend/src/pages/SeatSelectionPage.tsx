import { MAX_SEATS_PER_HOLD, priceBreakdown, type EventDetail } from '@houseful/shared';
import { ArrowLeft, ChevronUp, Clock4, Lock, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toSeats, type Seat, type SeatState } from '../components/seatmap/geometry';
import { SeatLegend, TierFilter } from '../components/seatmap/SeatLegend';
import { SeatMapView } from '../components/seatmap/SeatMapView';
import { useToast } from '../components/ui/overlays';
import { Badge, Button, ButtonLink, Container, ErrorState, Skeleton, cn } from '../components/ui/primitives';
import {
  useAvailability,
  useEvent,
  useHold,
  useHoldSeats,
  useMe,
  useReleaseHold,
  useSeatMap,
} from '../hooks/queries';
import { useNow } from '../hooks/useNow';
import { ApiError } from '../services/api';
import { formatCountdown, formatDay, formatINR, formatTime } from '../utils/format';

const storageKey = (eventId: number) => `hf-selection-${eventId}`;

/** The selection survives a sign-in redirect; storage failures just mean starting empty. */
function loadSelection(eventId: number): number[] {
  try {
    const ids = JSON.parse(sessionStorage.getItem(storageKey(eventId)) ?? '[]') as unknown;
    return Array.isArray(ids)
      ? ids.filter((n): n is number => Number.isInteger(n)).slice(0, MAX_SEATS_PER_HOLD)
      : [];
  } catch {
    return [];
  }
}

function saveSelection(eventId: number, ids: number[]) {
  try {
    if (ids.length) sessionStorage.setItem(storageKey(eventId), JSON.stringify(ids));
    else sessionStorage.removeItem(storageKey(eventId));
  } catch {
    // Persistence is a convenience only.
  }
}

/** Banner for a hold this buyer already has (for example after a refresh), counting down on the server's clock. */
function ActiveHoldBanner({
  holdId,
  onRelease,
  releasing,
}: {
  holdId: string;
  onRelease: () => void;
  releasing: boolean;
}) {
  const hold = useHold(holdId);
  const now = useNow();
  if (!hold.data) return null;
  const left = Date.parse(hold.data.expiresAt) - (now + hold.data.clockOffsetMs);
  if (left <= 0) return null;
  const count = hold.data.seatIds.length;
  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-lg border border-accent/40 bg-accent-soft p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex items-center gap-2 text-[15px] text-accent-soft-ink">
        <Clock4 className="size-5 shrink-0" aria-hidden />
        <span>
          You are holding {count === 1 ? '1 seat' : `${count} seats`}. They are reserved for{' '}
          <span className="font-mono font-bold tabular">{formatCountdown(left)}</span>.
        </span>
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRelease} loading={releasing}>
          Release
        </Button>
        <ButtonLink to={`/checkout/${holdId}?event=${hold.data.event.slug}`} size="sm">
          Continue to checkout
        </ButtonLink>
      </div>
    </div>
  );
}

function SeatPlanner({ event }: { event: EventDetail }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { data: me } = useMe();
  const map = useSeatMap(event.id);
  const availability = useAvailability(event.id);
  const holdSeats = useHoldSeats(event.id);
  const release = useReleaseHold(event.id);
  const [picked, setPicked] = useState<number[]>(() => loadSelection(event.id));
  const [tierFilter, setTierFilter] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const seats = useMemo(() => (map.data ? toSeats(map.data) : []), [map.data]);
  const seatById = useMemo(() => new Map(seats.map((s) => [s.id, s])), [seats]);
  const tierById = useMemo(() => new Map((map.data?.tiers ?? []).map((t) => [t.id, t])), [map.data]);
  const sectionNames = useMemo(
    () => new Map((map.data?.sections ?? []).map((s) => [s.id, s.name])),
    [map.data],
  );
  const taken = useMemo(() => {
    const a = availability.data;
    return { held: new Set(a?.held), booked: new Set(a?.booked), mine: new Set(a?.mine) };
  }, [availability.data]);

  // The server is authoritative: anything someone else now holds or owns is simply not part of the selection.
  const isTaken = useCallback(
    (id: number) => taken.held.has(id) || taken.booked.has(id) || taken.mine.has(id),
    [taken],
  );
  const selected = useMemo(() => picked.filter((id) => !isTaken(id)), [picked, isTaken]);

  useEffect(() => saveSelection(event.id, selected), [event.id, selected]);

  const announced = useRef(new Set<number>());
  useEffect(() => {
    const lost = picked.filter(
      (id) => (taken.held.has(id) || taken.booked.has(id)) && !announced.current.has(id),
    );
    if (lost.length === 0) return;
    lost.forEach((id) => announced.current.add(id));
    const seat = seatById.get(lost[0] ?? -1);
    toast({
      tone: 'error',
      title:
        lost.length === 1 && seat
          ? `Seat ${seat.row}${seat.number} was just taken`
          : `${lost.length} of your seats were just taken`,
      body: 'Someone else got there first. Please pick another seat.',
    });
  }, [picked, taken, seatById, toast]);

  const stateOf = useCallback(
    (s: Seat): SeatState =>
      taken.booked.has(s.id)
        ? 'booked'
        : taken.mine.has(s.id)
          ? 'mine'
          : taken.held.has(s.id)
            ? 'held'
            : selected.includes(s.id)
              ? 'selected'
              : 'available',
    [taken, selected],
  );

  const onToggle = useCallback(
    (s: Seat) => {
      if (isTaken(s.id)) return;
      if (selected.includes(s.id)) {
        setPicked(selected.filter((id) => id !== s.id));
      } else if (selected.length >= MAX_SEATS_PER_HOLD) {
        toast({
          tone: 'info',
          title: `You can select up to ${MAX_SEATS_PER_HOLD} seats`,
          body: 'Remove a seat to choose a different one.',
        });
      } else {
        setPicked([...selected, s.id]);
      }
    },
    [isTaken, selected, toast],
  );

  const freeByTier = useMemo(() => {
    const m = new Map<number, number>();
    for (const s of seats) if (stateOf(s) === 'available') m.set(s.tierId, (m.get(s.tierId) ?? 0) + 1);
    return m;
  }, [seats, stateOf]);

  const chosen = selected.map((id) => seatById.get(id)).filter((s): s is Seat => s !== undefined);
  const price = priceBreakdown(chosen.map((s) => tierById.get(s.tierId)?.price ?? 0));
  const myHoldId = availability.data?.myHoldId ?? null;

  const hold = () => {
    if (!me) {
      void navigate(`/login?next=${encodeURIComponent(`/events/${event.slug}/seats`)}`);
      return;
    }
    holdSeats.mutate(selected, {
      onSuccess: (h) => {
        setPicked([]);
        void navigate(`/checkout/${h.id}?event=${event.slug}`);
      },
      onError: (err) => {
        if (err instanceof ApiError && err.code === 'SEATS_UNAVAILABLE') {
          const lost = (err.details as { seatIds?: number[] } | undefined)?.seatIds ?? [];
          setPicked(selected.filter((id) => !lost.includes(id)));
          toast({
            tone: 'error',
            title: 'Some seats were just taken',
            body: 'We removed them from your selection. Please choose again.',
          });
        } else toast({ tone: 'error', title: 'Could not hold your seats', body: err.message });
      },
    });
  };

  const summary = (withAction: boolean) => (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xl font-bold">Your seats</h2>
        <span className="font-mono text-sm text-muted tabular">
          {chosen.length}/{MAX_SEATS_PER_HOLD}
        </span>
      </div>
      {chosen.length === 0 ? (
        <p className="rounded-md border border-dashed border-line-strong p-4 text-[15px] text-ink-2">
          Select seats on the map. You can choose up to {MAX_SEATS_PER_HOLD}.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
          {chosen.map((s) => {
            const tier = tierById.get(s.tierId);
            return (
              <li key={s.id} className="flex animate-rise items-center gap-3 px-3 py-2.5">
                <span
                  className="size-3 shrink-0 rounded-full"
                  style={{ background: tier?.color }}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">
                    {sectionNames.get(s.sectionId)} · {s.row}
                    {s.number}
                  </p>
                  <p className="text-sm text-muted">{tier?.name}</p>
                </div>
                <span className="font-mono text-sm tabular">{formatINR(tier?.price ?? 0)}</span>
                <button
                  type="button"
                  onClick={() => onToggle(s)}
                  aria-label={`Remove row ${s.row} seat ${s.number}`}
                  className="rounded-sm p-1 text-muted hover:bg-surface-2 hover:text-ink"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[15px]">
        <dt className="text-ink-2">Tickets</dt>
        <dd className="font-mono tabular">{formatINR(price.subtotal)}</dd>
        <dt className="text-ink-2">Booking fee</dt>
        <dd className="font-mono tabular">{formatINR(price.bookingFee)}</dd>
        <dt className="text-ink-2">GST on fee (18%)</dt>
        <dd className="font-mono tabular">{formatINR(price.gst)}</dd>
        <dt className="mt-2 border-t border-line pt-2 font-semibold">Total</dt>
        <dd className="mt-2 border-t border-line pt-2 font-display text-xl font-bold tabular">
          {formatINR(price.total)}
        </dd>
      </dl>
      {withAction && (
        <>
          <Button
            size="lg"
            block
            icon={Lock}
            disabled={chosen.length === 0}
            loading={holdSeats.isPending}
            onClick={hold}
          >
            {me ? `Hold ${chosen.length === 1 ? 'seat' : 'seats'} & continue` : 'Sign in to continue'}
          </Button>
          <p className="text-center text-[13px] text-muted">
            Seats are held for 5 minutes while you check out.
          </p>
        </>
      )}
    </div>
  );

  return (
    <>
      <Container className="mt-5 flex flex-col gap-4">
        {myHoldId && (
          <ActiveHoldBanner
            holdId={myHoldId}
            releasing={release.isPending}
            onRelease={() =>
              release.mutate(myHoldId, { onSuccess: () => toast({ tone: 'info', title: 'Seats released' }) })
            }
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {map.data && (
            <TierFilter
              tiers={map.data.tiers}
              value={tierFilter}
              onChange={setTierFilter}
              counts={freeByTier}
            />
          )}
          {availability.isFetching && <Badge>Updating availability…</Badge>}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex flex-col gap-3">
            <div className="lg:h-[640px]">
              {map.isError || availability.isError ? (
                <ErrorState
                  message="We couldn't load the seat map."
                  onRetry={() => void Promise.all([map.refetch(), availability.refetch()])}
                />
              ) : map.data ? (
                <SeatMapView
                  map={map.data}
                  seats={seats}
                  stateOf={stateOf}
                  onToggle={onToggle}
                  tierFilter={tierFilter}
                  sectionNames={sectionNames}
                />
              ) : (
                <Skeleton className="aspect-[4/3] w-full rounded-lg lg:aspect-auto lg:h-full" />
              )}
            </div>
            <SeatLegend />
          </div>
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-lg border border-line bg-surface p-5">{summary(true)}</div>
          </aside>
        </div>
      </Container>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.25)] lg:hidden">
        {sheetOpen && (
          <div className="max-h-[60dvh] overflow-y-auto border-b border-line p-4">{summary(false)}</div>
        )}
        <div className="flex items-center gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => setSheetOpen((v) => !v)}
            aria-expanded={sheetOpen}
            className="flex flex-1 items-center gap-2 text-left"
          >
            <ChevronUp className={cn('size-5 transition-transform', sheetOpen && 'rotate-180')} aria-hidden />
            <span>
              <span className="block text-sm text-ink-2">
                {chosen.length === 1 ? '1 seat' : `${chosen.length} seats`}
              </span>
              <span className="font-display text-lg font-bold tabular">{formatINR(price.total)}</span>
            </span>
          </button>
          <Button disabled={chosen.length === 0} loading={holdSeats.isPending} onClick={hold}>
            {me ? 'Hold & continue' : 'Sign in'}
          </Button>
        </div>
      </div>
    </>
  );
}

export default function SeatSelectionPage() {
  const { slug = '' } = useParams();
  const event = useEvent(slug);
  const e = event.data;

  if (event.isError) {
    return (
      <Container className="py-16">
        <ErrorState title="Event not found" message="This event may have ended or been removed." />
      </Container>
    );
  }

  return (
    <div className="pb-32 lg:pb-0">
      <div className="border-b border-line bg-surface">
        <Container className="flex items-center gap-3 py-4">
          <Link
            to={`/events/${slug}`}
            className="rounded-md p-2 text-ink hover:bg-surface-2"
            aria-label="Back to event details"
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
          {e ? (
            <div>
              <h1 className="text-xl leading-tight font-bold sm:text-2xl">{e.title}</h1>
              <p className="text-sm text-ink-2">
                {formatDay(e.startsAt)} · {formatTime(e.startsAt)} · {e.venue.name}, {e.venue.city}
              </p>
            </div>
          ) : (
            <Skeleton className="h-10 w-72" />
          )}
        </Container>
      </div>
      {e ? (
        <SeatPlanner key={e.id} event={e} />
      ) : (
        <Container className="mt-5">
          <Skeleton className="aspect-[4/3] w-full rounded-lg lg:aspect-[16/9]" />
        </Container>
      )}
    </div>
  );
}

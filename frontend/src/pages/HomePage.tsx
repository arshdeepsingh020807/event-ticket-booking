import type { EventSummary } from '@houseful/shared';
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock4,
  Drama,
  Flame,
  Laugh,
  MapPin,
  Music,
  PartyPopper,
  QrCode,
  Ticket,
  Trophy,
  Volleyball,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { EventCard, EventCardSkeleton } from '../components/events/EventCard';
import { EventImage } from '../components/events/EventImage';
import { FlashCountdown } from '../components/events/EventMeta';
import { ButtonLink, Container, ErrorState, SectionHeading, Skeleton, cn } from '../components/ui/primitives';
import { useEvents, useFilters, useMe } from '../hooks/queries';
import { formatFullDate, formatINR, formatTime } from '../utils/format';

const categoryIcons: Record<string, LucideIcon> = {
  concerts: Music,
  cricket: Trophy,
  sports: Volleyball,
  comedy: Laugh,
  theatre: Drama,
  festivals: PartyPopper,
};

/** IST calendar date (YYYY-MM-DD) offset by n days. */
function istDate(offsetDays = 0): string {
  const d = new Date(Date.now() + 5.5 * 3_600_000 + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function weekendRange() {
  const istDay = new Date(Date.now() + 5.5 * 3_600_000).getUTCDay();
  const toSat = (6 - istDay + 7) % 7;
  return istDay === 0
    ? { from: istDate(0), to: istDate(0) }
    : { from: istDate(toSat), to: istDate(toSat + 1) };
}

function FeaturedCarousel({ events }: { events: EventSummary[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = events.length;
  const go = useCallback((delta: number) => setIndex((i) => (i + delta + count) % count), [count]);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (paused || reduce || count < 2) return;
    const id = setInterval(() => go(1), 7000);
    return () => clearInterval(id);
  }, [paused, go, count]);

  const e = events[index];
  if (!e) return null;
  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured events"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onKeyDown={(k) => {
        if (k.key === 'ArrowRight') go(1);
        if (k.key === 'ArrowLeft') go(-1);
      }}
      className="relative overflow-hidden rounded-lg border border-line bg-surface"
    >
      <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="order-2 flex flex-col justify-center p-6 sm:p-8 lg:order-1 lg:p-12">
          <div
            key={e.id}
            className="flex animate-rise flex-col gap-5"
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${count}: ${e.title}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold tracking-[0.16em] text-accent uppercase">
                Featured · {e.category.name}
              </span>
              {e.isFlashSale && e.flashSaleEndsAt && <FlashCountdown endsAt={e.flashSaleEndsAt} />}
            </div>
            <h1 className="text-display font-extrabold">{e.title}</h1>
            <dl className="grid gap-2 text-[15px] text-ink-2">
              <div className="flex items-center gap-2">
                <dt className="sr-only">When</dt>
                <CalendarDays className="size-4 text-ink" aria-hidden />
                <dd>
                  {formatFullDate(e.startsAt)} · {formatTime(e.startsAt)}
                </dd>
              </div>
              <div className="flex items-center gap-2">
                <dt className="sr-only">Where</dt>
                <MapPin className="size-4 text-ink" aria-hidden />
                <dd>
                  {e.venue.name}, {e.venue.city}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <ButtonLink to={`/events/${e.slug}/seats`} size="lg">
                Get tickets · from {formatINR(e.minPrice)}
              </ButtonLink>
              <ButtonLink to={`/events/${e.slug}`} variant="ghost" size="lg">
                Details <ArrowRight className="size-4" aria-hidden />
              </ButtonLink>
            </div>
          </div>
          {count > 1 && (
            <div className="mt-8 flex items-center gap-2">
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label="Previous featured event"
                className="flex size-9 items-center justify-center rounded-full border border-line-strong bg-surface text-ink hover:border-ink"
              >
                <ChevronLeft className="size-4" aria-hidden />
              </button>
              <div className="flex items-center px-1">
                {events.map((ev, i) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-label={`Show ${ev.title}`}
                    aria-current={i === index}
                    className="group flex size-6 items-center justify-center"
                  >
                    <span
                      className={cn(
                        'h-2 rounded-full transition-all',
                        i === index ? 'w-6 bg-accent' : 'w-2 bg-line-strong group-hover:bg-ink-2',
                      )}
                    />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label="Next featured event"
                className="flex size-9 items-center justify-center rounded-full border border-line-strong bg-surface text-ink hover:border-ink"
              >
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </div>
          )}
        </div>
        <div
          key={e.id}
          className="relative order-1 aspect-[16/9] animate-rise lg:order-2 lg:aspect-auto lg:min-h-[460px]"
        >
          <EventImage
            imageKey={e.imageKey}
            alt={`${e.title} at ${e.venue.name}`}
            sizes="(min-width: 1024px) 720px, 100vw"
            priority
          />
        </div>
      </div>
    </section>
  );
}

function QuickFilters({ cities }: { cities: string[] }) {
  const weekend = weekendRange();
  const chip =
    'inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-[15px] font-semibold whitespace-nowrap text-ink transition-colors hover:border-ink hover:bg-surface-2';
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
      <Link className={chip} to={`/events?from=${istDate(0)}&to=${istDate(0)}`}>
        <Clock4 className="size-4 text-accent" aria-hidden /> Today
      </Link>
      <Link className={chip} to={`/events?from=${weekend.from}&to=${weekend.to}`}>
        <CalendarDays className="size-4 text-accent" aria-hidden /> This weekend
      </Link>
      <Link className={chip} to={`/events?from=${istDate(0)}&to=${istDate(30)}`}>
        <CalendarDays className="size-4 text-accent" aria-hidden /> Next 30 days
      </Link>
      <span className="mx-1 hidden w-px self-stretch bg-line sm:block" aria-hidden />
      {cities.map((c) => (
        <Link key={c} className={chip} to={`/events?city=${encodeURIComponent(c)}`}>
          <MapPin className="size-4 text-accent" aria-hidden /> {c}
        </Link>
      ))}
    </div>
  );
}

function EventRow({
  events,
  loading,
  error,
  onRetry,
}: {
  events: EventSummary[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  if (error) return <ErrorState message="We couldn't load these events." onRetry={onRetry} />;
  return (
    <div className="no-scrollbar -mx-4 grid auto-cols-[82%] grid-flow-col gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-2 sm:px-0 lg:grid-cols-4">
      {loading
        ? Array.from({ length: 4 }, (_, i) => <EventCardSkeleton key={i} />)
        : events.map((e) => <EventCard key={e.id} event={e} />)}
    </div>
  );
}

export default function HomePage() {
  const { data: me } = useMe();
  const filters = useFilters();
  const featured = useEvents({ featured: true, pageSize: 6 });
  const all = useEvents({ sort: 'date', pageSize: 48 });
  const flash = useEvents({ flashSale: true, sort: 'date', pageSize: 8 });

  const events = useMemo(() => all.data?.data ?? [], [all.data]);
  // Ranked by the real share of seats sold; events with no sales are left out rather than ranked arbitrarily.
  const sellingFast = useMemo(
    () =>
      events
        .filter((e) => e.seatsAvailable < e.seatsTotal)
        .sort((a, b) => a.seatsAvailable / a.seatsTotal - b.seatsAvailable / b.seatsTotal)
        .slice(0, 4),
    [events],
  );
  const recommended = useMemo(() => {
    const local = me?.city ? events.filter((e) => e.venue.city === me.city) : [];
    return local.length
      ? { title: `Near you in ${me?.city ?? ''}`, eyebrow: 'Based on your city', items: local.slice(0, 4) }
      : {
          title: 'Popular picks',
          eyebrow: 'Featured by our team',
          items: events.filter((e) => e.isFeatured).slice(0, 4),
        };
  }, [events, me]);

  return (
    <div className="pt-6 sm:pt-8">
      <Container>
        {featured.isPending ? (
          <Skeleton className="h-[520px] w-full rounded-lg lg:h-[440px]" />
        ) : featured.isError ? (
          <ErrorState
            message="Featured events are unavailable right now."
            onRetry={() => void featured.refetch()}
          />
        ) : (
          <FeaturedCarousel events={featured.data.data} />
        )}
        <div className="mt-6">
          <QuickFilters cities={filters.data?.cities ?? []} />
        </div>
      </Container>

      <Container className="mt-14">
        <SectionHeading title="Browse by category" eyebrow="Categories" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {(filters.data?.categories ?? []).map((c) => {
            const Icon = categoryIcons[c.slug] ?? Ticket;
            return (
              <Link
                key={c.slug}
                to={`/events?category=${c.slug}`}
                className="group flex flex-col gap-6 rounded-lg border border-line bg-surface p-4 transition-colors hover:border-ink"
              >
                <span className="flex size-11 items-center justify-center rounded-md bg-surface-2 text-ink transition-colors group-hover:bg-accent group-hover:text-accent-ink">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-display text-lg font-bold">{c.name}</span>
                  <span className="text-sm text-muted">
                    {c.eventCount === 1 ? '1 event' : `${c.eventCount} events`}
                  </span>
                </span>
              </Link>
            );
          })}
          {filters.isPending &&
            Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[124px] rounded-lg" />)}
        </div>
      </Container>

      {(flash.isPending || (flash.data?.data.length ?? 0) > 0) && (
        <section className="mt-16 border-y border-marigold/40 bg-marigold-soft py-12 [--notch-bg:var(--marigold-soft)]">
          <Container>
            <SectionHeading
              eyebrow="Ends soon"
              title="Flash sales"
              action={
                <Link
                  to="/events?flashSale=true"
                  className="inline-flex items-center gap-1 text-[15px] font-semibold text-ink hover:underline"
                >
                  See all <ArrowRight className="size-4" aria-hidden />
                </Link>
              }
            />
            <p className="-mt-3 mb-6 flex items-center gap-2 text-[15px] text-ink-2">
              <Flame className="size-4 text-accent" aria-hidden /> Limited-time prices. Seats are allocated
              first come, first served.
            </p>
            <EventRow
              events={flash.data?.data ?? []}
              loading={flash.isPending}
              error={flash.isError}
              onRetry={() => void flash.refetch()}
            />
          </Container>
        </section>
      )}

      {(all.isPending || sellingFast.length > 0) && (
        <Container className="mt-16">
          <SectionHeading
            eyebrow="Trending"
            title="Selling fastest"
            action={
              <Link
                to="/events"
                className="inline-flex items-center gap-1 text-[15px] font-semibold text-ink hover:underline"
              >
                All events <ArrowRight className="size-4" aria-hidden />
              </Link>
            }
          />
          <EventRow
            events={sellingFast}
            loading={all.isPending}
            error={all.isError}
            onRetry={() => void all.refetch()}
          />
        </Container>
      )}

      <Container className="mt-16">
        <SectionHeading eyebrow="Coming up" title="Upcoming events" />
        <EventRow
          events={events.slice(0, 8)}
          loading={all.isPending}
          error={all.isError}
          onRetry={() => void all.refetch()}
        />
      </Container>

      {recommended.items.length > 0 && (
        <Container className="mt-16">
          <SectionHeading eyebrow={recommended.eyebrow} title={recommended.title} />
          <EventRow events={recommended.items} loading={false} error={false} onRetry={() => undefined} />
        </Container>
      )}

      <Container className="mt-20">
        <div className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
          {[
            {
              icon: Ticket,
              title: 'Pick your exact seat',
              body: 'A live seat map shows what is free, held or booked, updated every few seconds.',
            },
            {
              icon: Clock4,
              title: 'Held while you pay',
              body: 'Your seats are reserved for five minutes, so nobody can take them at checkout.',
            },
            {
              icon: QrCode,
              title: 'Instant e-ticket',
              body: 'Get a booking reference and a QR ticket you can download straight away.',
            },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="bg-surface p-6">
              <Icon className="size-6 text-accent" aria-hidden />
              <h3 className="mt-4 text-lg font-bold">{title}</h3>
              <p className="mt-1.5 text-[15px] text-ink-2">{body}</p>
            </div>
          ))}
        </div>
      </Container>
    </div>
  );
}

import type { EventDetail } from '@houseful/shared';
import {
  Armchair,
  Building2,
  CalendarDays,
  Clock4,
  Info,
  MapPin,
  ShieldCheck,
  Ticket,
  UserRound,
} from 'lucide-react';
import { useParams } from 'react-router';
import { AvailabilityMeter, DateBlock, FlashCountdown } from '../components/events/EventMeta';
import { EventImage } from '../components/events/EventImage';
import { MiniMap } from '../components/seatmap/MiniMap';
import { Badge, ButtonLink, Container, ErrorState, Skeleton } from '../components/ui/primitives';
import { useEvent, useSeatMap } from '../hooks/queries';
import { formatFullDate, formatINR, formatTime } from '../utils/format';

const venueKind = { THEATRE: 'Theatre', STADIUM: 'Stadium', ARENA: 'Indoor arena' } as const;

function bookingState(e: EventDetail) {
  if (e.status === 'SOLD_OUT' || e.seatsAvailable === 0) return { open: false, label: 'Sold out' };
  if (e.status !== 'ON_SALE') return { open: false, label: 'Sales closed' };
  return { open: true, label: 'Book now' };
}

function BookLink({ event, block = false }: { event: EventDetail; block?: boolean }) {
  const { open, label } = bookingState(event);
  if (!open) {
    return (
      <span
        role="status"
        className="inline-flex h-13 items-center justify-center rounded-md border border-line-strong px-6 font-semibold text-muted"
      >
        {label}
      </span>
    );
  }
  return (
    <ButtonLink to={`/events/${event.slug}/seats`} size="lg" block={block}>
      <Ticket className="size-4" aria-hidden /> {label}
    </ButtonLink>
  );
}

function BookingCard({ event }: { event: EventDetail }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-5 shadow-card">
      <div className="flex items-start gap-4">
        <DateBlock iso={event.startsAt} />
        <div>
          <p className="text-sm text-ink-2">Tickets from</p>
          <p className="font-display text-3xl font-extrabold tabular">{formatINR(event.minPrice)}</p>
        </div>
      </div>
      {event.isFlashSale && event.flashSaleEndsAt && (
        <p className="mt-4 flex items-center gap-2 text-sm font-semibold">
          Flash sale ends in <FlashCountdown endsAt={event.flashSaleEndsAt} />
        </p>
      )}
      <AvailabilityMeter className="mt-5" available={event.seatsAvailable} total={event.seatsTotal} />
      <div className="mt-5 grid">
        <BookLink event={event} block />
      </div>
      <ul className="mt-5 grid gap-2 text-sm text-ink-2">
        <li className="flex items-center gap-2">
          <Armchair className="size-4 text-accent" aria-hidden /> Choose your exact seats
        </li>
        <li className="flex items-center gap-2">
          <Clock4 className="size-4 text-accent" aria-hidden /> Seats held for 5 minutes at checkout
        </li>
        <li className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-accent" aria-hidden /> Free cancellation until 24 h before
        </li>
      </ul>
    </div>
  );
}

export default function EventDetailPage() {
  const { slug = '' } = useParams();
  const event = useEvent(slug);
  const map = useSeatMap(event.data?.id);

  if (event.isError) {
    return (
      <Container className="py-16">
        <ErrorState title="Event not found" message="This event may have ended or been removed." />
      </Container>
    );
  }
  const e = event.data;
  if (!e) {
    return (
      <Container className="py-8">
        <Skeleton className="aspect-[16/9] w-full rounded-lg md:aspect-[21/8]" />
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            <Skeleton className="h-12 w-3/4" />
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-40 w-full" />
          </div>
          <Skeleton className="h-80 w-full rounded-lg" />
        </div>
      </Container>
    );
  }

  const facts = [
    { icon: CalendarDays, label: 'Date', value: formatFullDate(e.startsAt) },
    { icon: Clock4, label: 'Time', value: `${formatTime(e.startsAt)} – ${formatTime(e.endsAt)} IST` },
    { icon: MapPin, label: 'Venue', value: `${e.venue.name}, ${e.venue.city}` },
    { icon: UserRound, label: 'Organiser', value: e.organiser },
  ];

  return (
    <div className="pb-28 lg:pb-0">
      <Container className="pt-6 sm:pt-8">
        <div className="relative aspect-[16/9] overflow-hidden rounded-lg bg-surface-2 md:aspect-[21/8]">
          <EventImage
            imageKey={e.imageKey}
            alt={`${e.title} at ${e.venue.name}`}
            sizes="(min-width: 1280px) 1216px, 100vw"
            priority
          />
        </div>
      </Container>

      <Container className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{e.category.name}</Badge>
            {e.isFlashSale && <Badge tone="marigold">Flash sale</Badge>}
            {e.status === 'SOLD_OUT' && <Badge tone="solid">Sold out</Badge>}
          </div>
          <h1 className="mt-3 text-[34px] leading-[1.05] font-extrabold sm:text-5xl">{e.title}</h1>

          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            {facts.map(({ icon: Icon, label, value }) => (
              // dt and dd must be direct children of the wrapper, so the icon sits inside the dt.
              <div
                key={label}
                className="relative rounded-md border border-line bg-surface py-3.5 pr-3.5 pl-11"
              >
                <dt className="font-mono text-xs tracking-wider text-muted uppercase">
                  <Icon className="absolute top-4 left-3.5 size-5 text-accent" aria-hidden />
                  {label}
                </dt>
                <dd className="mt-0.5 text-[15px] font-semibold">{value}</dd>
              </div>
            ))}
          </dl>

          <section className="mt-10">
            <h2 className="text-2xl font-bold">About the event</h2>
            <p className="mt-3 max-w-prose text-[17px] leading-relaxed text-ink-2">{e.description}</p>
          </section>

          <section className="mt-10">
            <h2 className="text-2xl font-bold">Tickets</h2>
            <div className="mt-4 overflow-hidden rounded-lg border border-line bg-surface">
              <table className="w-full text-left text-[15px]">
                <caption className="sr-only">Ticket categories, prices and availability</caption>
                <thead className="bg-surface-2 text-sm text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Category
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Price
                    </th>
                    <th scope="col" className="hidden px-4 py-3 font-semibold sm:table-cell">
                      Availability
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {e.tiers.map((t) => (
                    <tr key={t.id}>
                      <th scope="row" className="px-4 py-3.5 font-semibold">
                        <span className="flex items-center gap-2.5">
                          <span className="size-3 rounded-full" style={{ background: t.color }} aria-hidden />
                          {t.name}
                        </span>
                        <AvailabilityMeter
                          className="mt-2 sm:hidden"
                          available={t.available}
                          total={t.total}
                        />
                      </th>
                      <td className="px-4 py-3.5 font-mono tabular">{formatINR(t.price)}</td>
                      <td className="hidden w-1/2 px-4 py-3.5 sm:table-cell">
                        <AvailabilityMeter available={t.available} total={t.total} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="mt-10 grid gap-6 rounded-lg border border-line bg-surface p-5 md:grid-cols-[1fr_1.2fr]">
            <div>
              <h2 className="text-2xl font-bold">Venue</h2>
              <p className="mt-3 flex items-start gap-2 text-[15px]">
                <Building2 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                <span>
                  <span className="font-semibold">{e.venue.name}</span>
                  <span className="block text-ink-2">{e.venue.address}</span>
                  <span className="block text-ink-2">{venueKind[e.venue.kind]}</span>
                </span>
              </p>
            </div>
            <div className="rounded-md bg-surface-2 p-3">
              {map.data ? (
                <MiniMap map={map.data} className="h-48 w-full" />
              ) : (
                <Skeleton className="h-48 w-full" />
              )}
            </div>
          </section>

          <section className="mt-10">
            <h2 className="text-2xl font-bold">Before you book</h2>
            <ul className="mt-4 grid gap-3 text-[15px] text-ink-2">
              {[
                'Pick up to 6 seats per booking. Seats are held for 5 minutes while you check out.',
                'Show the QR code on your e-ticket at the gate. Each ticket can be scanned once.',
                'Cancel from My tickets until 24 hours before the start time.',
                'Payment on this site is simulated for demonstration. No money is ever charged.',
              ].map((line) => (
                <li key={line} className="flex gap-3">
                  <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                  {line}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <BookingCard event={e} />
          </div>
        </aside>
      </Container>

      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-line bg-surface px-4 py-3 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.25)] lg:hidden">
        <div className="flex-1">
          <p className="text-sm text-ink-2">From</p>
          <p className="font-display text-xl font-bold tabular">{formatINR(e.minPrice)}</p>
        </div>
        <BookLink event={e} />
      </div>
    </div>
  );
}

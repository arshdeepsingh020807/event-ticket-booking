import type { EventSummary } from '@houseful/shared';
import { MapPin } from 'lucide-react';
import { Link } from 'react-router';
import { formatDay, formatINR, formatTime } from '../../utils/format';
import { Badge, Skeleton } from '../ui/primitives';
import { EventImage } from './EventImage';
import { AvailabilityMeter, FlashCountdown } from './EventMeta';

export function EventCard({ event, priority = false }: { event: EventSummary; priority?: boolean }) {
  const soldOut = event.status === 'SOLD_OUT' || event.seatsAvailable === 0;
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-lg border border-line bg-surface transition-[box-shadow,transform,border-color] duration-200 [--notch-bg:var(--bg)] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-card">
      <div className="relative aspect-[16/10] overflow-hidden bg-surface-2">
        <EventImage
          imageKey={event.imageKey}
          alt=""
          sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 92vw"
          priority={priority}
          className="transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {event.isFlashSale && event.flashSaleEndsAt && (
            <FlashCountdown endsAt={event.flashSaleEndsAt} compact />
          )}
          {soldOut && <Badge tone="solid">Sold out</Badge>}
        </div>
      </div>
      <div className="perforation" aria-hidden />
      <div className="flex flex-1 flex-col gap-3 p-4 pt-3.5">
        <p className="font-mono text-xs font-semibold tracking-wider text-accent uppercase">
          {formatDay(event.startsAt)} · {formatTime(event.startsAt)}
        </p>
        <h3 className="text-lg leading-snug font-bold">
          <Link
            to={`/events/${event.slug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            {event.title}
          </Link>
        </h3>
        <p className="flex items-center gap-1.5 text-sm text-ink-2">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            {event.venue.name}, {event.venue.city}
          </span>
        </p>
        <div className="mt-auto flex items-end justify-between gap-3 pt-1">
          <p className="text-sm text-ink-2">
            from <span className="font-display text-lg font-bold text-ink">{formatINR(event.minPrice)}</span>
          </p>
          <Badge>{event.category.name}</Badge>
        </div>
        <AvailabilityMeter available={event.seatsAvailable} total={event.seatsTotal} />
      </div>
      <span
        className="pointer-events-none absolute inset-0 rounded-lg ring-focus group-has-[a:focus-visible]:ring-2"
        aria-hidden
      />
    </article>
  );
}

export function EventCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface" aria-hidden>
      <Skeleton className="aspect-[16/10] rounded-none" />
      <div className="space-y-3 p-4">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-5 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
        <Skeleton className="h-8 w-full" />
      </div>
    </div>
  );
}

import type { EventSummary } from '@houseful/shared';
import { MapPin, Timer } from 'lucide-react';
import { Link } from 'react-router';
import { useNow } from '../hooks/useNow';
import {
  availabilityLabel,
  dateParts,
  formatCountdown,
  formatDay,
  formatINR,
  formatTime,
} from '../lib/format';
import { eventImage } from '../lib/images';
import { Badge, cn, Skeleton } from './ui/primitives';

export function EventImage({
  imageKey,
  alt,
  sizes,
  className,
  priority = false,
}: {
  imageKey: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
}) {
  const img = eventImage(imageKey);
  return (
    <picture>
      <source type="image/avif" srcSet={img.avif} sizes={sizes} />
      <source type="image/webp" srcSet={img.webp} sizes={sizes} />
      <img
        src={img.fallback}
        alt={alt}
        width={960}
        height={540}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        className={cn('h-full w-full object-cover', className)}
      />
    </picture>
  );
}

export function DateBlock({ iso, className }: { iso: string; className?: string }) {
  const p = dateParts(iso);
  return (
    <div
      className={cn(
        'flex w-14 shrink-0 flex-col items-center rounded-md border border-line bg-surface py-1.5 font-mono leading-none',
        className,
      )}
    >
      <span className="text-[10px] font-semibold tracking-widest text-accent">{p.weekday}</span>
      <span className="mt-1 text-[22px] font-bold text-ink tabular">{p.day}</span>
      <span className="mt-1 text-[10px] font-semibold tracking-widest text-ink-2">{p.month}</span>
    </div>
  );
}

export function AvailabilityMeter({
  available,
  total,
  className,
}: {
  available: number;
  total: number;
  className?: string;
}) {
  const { label, tone } = availabilityLabel(available, total);
  const sold = total ? Math.round(((total - available) / total) * 100) : 100;
  const bar = { neutral: 'bg-success', warn: 'bg-marigold', hot: 'bg-accent', out: 'bg-muted' }[tone];
  return (
    <div className={className}>
      <div className="flex items-center justify-between text-[13px]">
        <span
          className={cn(
            'font-semibold',
            tone === 'hot' ? 'text-accent' : tone === 'out' ? 'text-muted' : 'text-ink-2',
          )}
        >
          {label}
        </span>
        <span className="font-mono text-muted tabular">{sold}% sold</span>
      </div>
      <div
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3"
        role="meter"
        aria-label="Tickets sold"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={sold}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-500', bar)}
          style={{ width: `${Math.max(sold, 2)}%` }}
        />
      </div>
    </div>
  );
}

export function FlashCountdown({ endsAt, compact = false }: { endsAt: string; compact?: boolean }) {
  const now = useNow();
  const left = Date.parse(endsAt) - now;
  if (left <= 0) return null;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm bg-marigold font-mono font-bold text-marigold-ink tabular',
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-1 text-xs',
      )}
    >
      <Timer className={compact ? 'size-3' : 'size-3.5'} aria-hidden />
      <span className="sr-only">Flash sale ends in </span>
      {formatCountdown(left)}
    </span>
  );
}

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

import type { Booking } from '@houseful/shared';
import { formatFullDate, formatINR, formatTime } from '../utils/format';
import { Badge, cn } from './ui/primitives';

const statusTone = { CONFIRMED: 'success', CANCELLED: 'danger' } as const;

/** The e-ticket: event and seats on the left, QR and reference on a perforated stub. */
export function TicketStub({ booking, className }: { booking: Booking; className?: string }) {
  const cancelled = booking.status === 'CANCELLED';
  return (
    <article
      className={cn(
        'relative grid overflow-hidden rounded-lg border border-line bg-surface shadow-card md:grid-cols-[1fr_260px] [--notch-bg:var(--bg)]',
        className,
      )}
      aria-label={`Ticket ${booking.reference}`}
    >
      <div className="p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <span className="font-display text-lg font-extrabold tracking-tight text-accent">houseful</span>
          <Badge tone={statusTone[booking.status]}>{cancelled ? 'Cancelled' : 'Confirmed'}</Badge>
        </div>
        <h2
          className={cn(
            'mt-4 text-3xl leading-tight font-extrabold',
            cancelled && 'text-muted line-through decoration-2',
          )}
        >
          {booking.event.title}
        </h2>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="font-mono text-xs tracking-wider text-muted uppercase">When</dt>
            <dd className="mt-1 font-semibold">
              {formatFullDate(booking.event.startsAt)}
              <span className="block font-normal text-ink-2">{formatTime(booking.event.startsAt)} IST</span>
            </dd>
          </div>
          <div>
            <dt className="font-mono text-xs tracking-wider text-muted uppercase">Where</dt>
            <dd className="mt-1 font-semibold">
              {booking.event.venue}
              <span className="block font-normal text-ink-2">{booking.event.city}</span>
            </dd>
          </div>
        </dl>
        <div className="mt-6">
          <p className="font-mono text-xs tracking-wider text-muted uppercase">Seats</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {booking.seats.map((s) => (
              <li
                key={s.seatId}
                className="rounded-md border border-line bg-surface-2 px-3 py-2 font-mono text-sm"
              >
                <span className="font-bold">
                  {s.row}
                  {s.number}
                </span>{' '}
                <span className="text-ink-2">
                  · {s.section} · {s.tier}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-6 text-sm text-ink-2">
          Total paid{' '}
          <span className="font-mono font-bold text-ink tabular">{formatINR(booking.price.total)}</span> ·
          demo payment, no money was charged
        </p>
      </div>
      <div className="relative flex flex-col items-center justify-center gap-3 border-t-2 border-dashed border-line-strong bg-surface-2 p-6 md:border-t-0 md:border-l-2">
        <span
          className="absolute -top-[11px] -left-[11px] size-5 rounded-full bg-[var(--notch-bg)] md:-top-[11px] md:-left-[11px]"
          aria-hidden
        />
        <span
          className="absolute -top-[11px] -right-[11px] size-5 rounded-full bg-[var(--notch-bg)] md:top-auto md:-bottom-[11px] md:-left-[11px] md:right-auto"
          aria-hidden
        />
        <img
          src={`/api/bookings/${booking.reference}/qr.svg`}
          alt={`QR code for ticket ${booking.reference}`}
          width={168}
          height={168}
          className={cn('rounded-md bg-white p-2', cancelled && 'opacity-30')}
        />
        <p className="font-mono text-xs tracking-wider text-muted uppercase">Booking reference</p>
        <p className="font-mono text-2xl font-bold tracking-wider tabular">{booking.reference}</p>
        {cancelled && <p className="text-sm font-semibold text-danger">Not valid for entry</p>}
      </div>
    </article>
  );
}

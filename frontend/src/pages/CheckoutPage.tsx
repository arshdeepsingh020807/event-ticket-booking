import { confirmBody, type ConfirmBody } from '@houseful/shared';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock4,
  CreditCard,
  Lock,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { EventImage } from '../components/events/EventImage';
import { Dialog } from '../components/ui/overlays';
import { Button, ButtonLink, Container, ErrorState, Field, Skeleton, cn } from '../components/ui/primitives';
import { newIdempotencyKey, useConfirmBooking, useHold, useMe, type TimedHold } from '../hooks/queries';
import { useNow } from '../hooks/useNow';
import { ApiError } from '../services/api';
import { formatCountdown, formatDay, formatINR, formatTime } from '../utils/format';

const steps = ['Seats', 'Details', 'Payment', 'Done'] as const;

function Stepper({ current }: { current: number }) {
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Checkout progress">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2" aria-current={i === current ? 'step' : undefined}>
          <span
            className={cn(
              'flex size-7 items-center justify-center rounded-full border font-mono text-xs font-bold',
              i < current && 'border-success bg-success text-white',
              i === current && 'border-ink bg-ink text-bg',
              i > current && 'border-line-strong text-muted',
            )}
          >
            {i < current ? <Check className="size-3.5" aria-label="done" /> : i + 1}
          </span>
          <span className={cn('hidden font-semibold sm:inline', i > current && 'text-muted')}>{s}</span>
          {i < steps.length - 1 && <span className="h-px w-5 bg-line-strong sm:w-8" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

const msLeft = (hold: TimedHold, now: number) => Date.parse(hold.expiresAt) - (now + hold.clockOffsetMs);

function HoldTimer({ left }: { left: number }) {
  const urgent = left < 60_000;
  return (
    <div
      role="timer"
      aria-live={urgent ? 'assertive' : 'off'}
      className={cn(
        'flex items-center justify-between gap-3 rounded-lg border px-4 py-3 transition-colors',
        urgent ? 'border-accent bg-accent-soft text-accent-soft-ink' : 'border-line bg-surface',
      )}
    >
      <span className="flex items-center gap-2 text-[15px] font-semibold">
        <Clock4 className="size-5" aria-hidden />
        {urgent ? 'Hurry — your seats are about to be released' : 'Your seats are held for'}
      </span>
      <span className="font-mono text-2xl font-bold tabular">{formatCountdown(left)}</span>
    </div>
  );
}

function OrderSummary({ hold }: { hold: TimedHold }) {
  const { event, seats, price } = hold;
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface [--notch-bg:var(--bg)]">
      <div className="flex gap-4 p-4">
        <div className="size-20 shrink-0 overflow-hidden rounded-md">
          <EventImage imageKey={event.imageKey} alt="" sizes="80px" />
        </div>
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold tracking-wider text-accent uppercase">
            {formatDay(event.startsAt)} · {formatTime(event.startsAt)}
          </p>
          <h2 className="mt-1 text-lg leading-snug font-bold">{event.title}</h2>
          <p className="text-sm text-ink-2">
            {event.venue}, {event.city}
          </p>
        </div>
      </div>
      <div className="perforation" aria-hidden />
      <div className="p-4">
        <ul className="flex flex-col gap-2 text-[15px]">
          {seats.map((s) => (
            <li key={s.seatId} className="flex justify-between gap-3">
              <span>
                {s.section} · Row {s.row} · Seat {s.number}
                <span className="block text-sm text-muted">{s.tier}</span>
              </span>
              <span className="font-mono tabular">{formatINR(s.price)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1.5 border-t border-line pt-4 text-[15px]">
          <dt className="text-ink-2">Tickets</dt>
          <dd className="font-mono tabular">{formatINR(price.subtotal)}</dd>
          <dt className="text-ink-2">Booking fee (2.5%)</dt>
          <dd className="font-mono tabular">{formatINR(price.bookingFee)}</dd>
          <dt className="text-ink-2">GST on fee (18%)</dt>
          <dd className="font-mono tabular">{formatINR(price.gst)}</dd>
          <dt className="mt-2 border-t border-line pt-2 font-semibold">Total</dt>
          <dd className="mt-2 border-t border-line pt-2 font-display text-2xl font-bold tabular">
            {formatINR(price.total)}
          </dd>
        </dl>
      </div>
    </div>
  );
}

type FieldErrors = Partial<Record<'name' | 'email' | 'phone', string | undefined>>;

export default function CheckoutPage() {
  const { holdId = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { data: me, isPending: meLoading } = useMe();
  const hold = useHold(holdId);
  const confirm = useConfirmBooking();
  // One key for this checkout: retries after a timeout or network error replay the same request instead of booking twice.
  const [idempotencyKey] = useState(newIdempotencyKey);
  const [customer, setCustomer] = useState<{ name: string; email: string; phone: string } | null>(null);
  const [payment, setPayment] = useState<ConfirmBody['paymentMethod']>('DEMO_UPI');
  const [errors, setErrors] = useState<FieldErrors>({});
  const now = useNow();

  if (!meLoading && !me)
    return <Navigate to={`/login?next=${encodeURIComponent(`/checkout/${holdId}`)}`} replace />;

  const form = customer ?? { name: me?.name ?? '', email: me?.email ?? '', phone: me?.phone ?? '' };
  const holdGone =
    hold.error instanceof ApiError && (hold.error.code === 'HOLD_EXPIRED' || hold.error.status === 404);
  const failure =
    confirm.error instanceof ApiError
      ? confirm.error
      : confirm.error
        ? new ApiError(0, 'NETWORK', confirm.error.message)
        : null;
  const timeUp = hold.data !== undefined && msLeft(hold.data, now) <= 0;
  const holdEnded = timeUp || holdGone || failure?.code === 'HOLD_EXPIRED';

  const submit = () => {
    const parsed = confirmBody.shape.customer.safeParse(form);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const i of parsed.error.issues) next[i.path[0] as keyof FieldErrors] ??= i.message;
      setErrors(next);
      return;
    }
    confirm.mutate(
      { idempotencyKey, body: { holdId, customer: parsed.data, paymentMethod: payment } },
      { onSuccess: (b) => void navigate(`/bookings/${b.reference}?new=1`, { replace: true }) },
    );
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setCustomer({ ...form, [k]: e.target.value });
    setErrors((er) => ({ ...er, [k]: undefined }));
  };

  if (hold.isPending || meLoading) {
    return (
      <Container className="py-10">
        <Skeleton className="h-8 w-72" />
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_400px]">
          <Skeleton className="h-96 w-full rounded-lg" />
          <Skeleton className="h-96 w-full rounded-lg" />
        </div>
      </Container>
    );
  }

  if (hold.isError && !holdGone) {
    return (
      <Container className="py-16">
        <ErrorState message="We couldn't load your checkout." onRetry={() => void hold.refetch()} />
      </Container>
    );
  }

  const data = hold.data;
  const eventSlug = data?.event.slug ?? params.get('event')?.match(/^[a-z0-9-]+$/)?.[0];

  return (
    <Container className="py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {eventSlug && (
            <Link
              to={`/events/${eventSlug}/seats`}
              className="rounded-md p-2 hover:bg-surface-2"
              aria-label="Back to seat selection"
            >
              <ArrowLeft className="size-5" aria-hidden />
            </Link>
          )}
          <h1 className="text-3xl font-extrabold sm:text-4xl">Checkout</h1>
        </div>
        <Stepper current={confirm.isPending ? 2 : 1} />
      </div>

      {data && (
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="flex flex-col gap-6">
            <HoldTimer left={msLeft(data, now)} />

            <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
              <h2 className="text-xl font-bold">Your details</h2>
              <p className="mt-1 text-sm text-ink-2">
                We use these for your ticket. Notifications in this demo go to a project inbox, not to you.
              </p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <Field
                  label="Full name"
                  autoComplete="name"
                  value={form.name}
                  onChange={set('name')}
                  error={errors.name}
                  className="sm:col-span-2"
                />
                <Field
                  label="Email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={set('email')}
                  error={errors.email}
                />
                <Field
                  label="Mobile number"
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="98765 43210"
                  value={form.phone}
                  onChange={set('phone')}
                  error={errors.phone}
                  hint="10-digit Indian mobile number"
                />
              </div>
            </section>

            <section className="rounded-lg border border-line bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-bold">Payment</h2>
                <span className="inline-flex items-center gap-1.5 rounded-sm bg-marigold px-2 py-1 font-mono text-xs font-bold text-marigold-ink uppercase">
                  <ShieldAlert className="size-3.5" aria-hidden /> Demo only
                </span>
              </div>
              <p className="mt-1 text-sm text-ink-2">
                This is a simulated payment for an academic project. No card or UPI account is contacted and
                no money is charged.
              </p>
              <div role="radiogroup" aria-label="Payment method" className="mt-5 grid gap-3 sm:grid-cols-2">
                {(
                  [
                    { value: 'DEMO_UPI', label: 'UPI (demo)', note: 'demo@houseful', icon: Smartphone },
                    {
                      value: 'DEMO_CARD',
                      label: 'Card (demo)',
                      note: '•••• 4242 · test card',
                      icon: CreditCard,
                    },
                  ] as const
                ).map((m) => (
                  <label
                    key={m.value}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-md border p-4 transition-colors',
                      payment === m.value
                        ? 'border-ink bg-surface-2'
                        : 'border-line-strong hover:border-ink-2',
                    )}
                  >
                    <input
                      type="radio"
                      name="payment"
                      value={m.value}
                      checked={payment === m.value}
                      onChange={() => setPayment(m.value)}
                      className="size-4 accent-[var(--accent)]"
                    />
                    <m.icon className="size-5 text-ink-2" aria-hidden />
                    <span>
                      <span className="block font-semibold">{m.label}</span>
                      <span className="font-mono text-xs text-muted">{m.note}</span>
                    </span>
                  </label>
                ))}
              </div>
            </section>

            {failure && failure.code !== 'HOLD_EXPIRED' && (
              <div role="alert" className="flex gap-3 rounded-lg border border-danger/40 bg-danger-soft p-4">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
                <div className="text-[15px]">
                  <p className="font-semibold text-danger">Booking not completed</p>
                  <p className="mt-1 text-ink-2">
                    {failure.message}
                    {failure.code === 'NETWORK' || failure.status >= 500
                      ? ' Retrying is safe: you will not be charged or booked twice.'
                      : ''}
                  </p>
                </div>
              </div>
            )}

            <Button
              size="lg"
              block
              icon={Lock}
              loading={confirm.isPending}
              onClick={submit}
              disabled={holdEnded}
            >
              {confirm.isPending
                ? 'Confirming your booking…'
                : `Pay ${formatINR(data.price.total)} (demo) and book`}
            </Button>
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <OrderSummary hold={data} />
          </aside>
        </div>
      )}

      <Dialog
        open={holdEnded}
        onOpenChange={() => undefined}
        blocking
        title="Your seat hold has ended"
        description="Seats are only held for 5 minutes so that everyone gets a fair chance. They may still be available."
        footer={
          <ButtonLink to={eventSlug ? `/events/${eventSlug}/seats` : '/events'} replace>
            Choose seats again
          </ButtonLink>
        }
      />
    </Container>
  );
}

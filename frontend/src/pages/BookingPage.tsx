import { BellRing, CheckCircle2, Download, Ticket, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { TicketStub } from '../components/TicketStub';
import { Dialog, useToast } from '../components/ui/overlays';
import {
  Badge,
  Button,
  ButtonLink,
  Container,
  ErrorState,
  Skeleton,
  buttonClass,
} from '../components/ui/primitives';
import { useBooking, useCancelBooking, useMe } from '../hooks/queries';
import { formatStamp } from '../utils/format';

const notification = {
  PENDING: { tone: 'marigold', label: 'Queued — sending shortly' },
  SENT: { tone: 'success', label: 'Sent' },
  FAILED: { tone: 'danger', label: 'Could not be sent (your booking is still valid)' },
} as const;

export default function BookingPage() {
  const { reference = '' } = useParams();
  const [params] = useSearchParams();
  const isNew = params.get('new') === '1';
  const booking = useBooking(reference);
  const cancel = useCancelBooking();
  const toast = useToast();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const { data: me, isPending: meLoading } = useMe();

  if (!meLoading && !me)
    return <Navigate to={`/login?next=${encodeURIComponent(`/bookings/${reference}`)}`} replace />;

  if (booking.isError) {
    return (
      <Container className="py-16">
        <ErrorState title="Booking not found" message="Check the reference, or find it under My tickets." />
      </Container>
    );
  }
  const b = booking.data;
  if (!b) {
    return (
      <Container className="max-w-4xl py-10">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="mt-8 h-96 w-full rounded-lg" />
      </Container>
    );
  }
  const note = b.notificationStatus ? notification[b.notificationStatus] : null;

  return (
    <Container className="max-w-4xl py-10">
      {isNew && b.status === 'CONFIRMED' ? (
        <div className="mb-8 flex animate-rise items-start gap-4">
          <CheckCircle2 className="mt-1 size-9 shrink-0 text-success" aria-hidden />
          <div>
            <h1 className="text-4xl font-extrabold">You're going!</h1>
            <p className="mt-1 text-[17px] text-ink-2">
              Your booking is confirmed. Show the QR code at the gate.
            </p>
          </div>
        </div>
      ) : (
        <h1 className="mb-8 text-4xl font-extrabold">Your booking</h1>
      )}

      <TicketStub booking={b} />

      <div className="mt-6 flex flex-wrap gap-3">
        <a
          href={`/api/bookings/${b.reference}/ticket.pdf`}
          download
          className={buttonClass({ variant: 'secondary' })}
        >
          <Download className="size-4" aria-hidden /> Download ticket (PDF)
        </a>
        <ButtonLink to="/account" variant="outline">
          <Ticket className="size-4" aria-hidden /> My tickets
        </ButtonLink>
        {b.cancellable && (
          <Button variant="danger" icon={XCircle} onClick={() => setConfirmCancel(true)}>
            Cancel booking
          </Button>
        )}
      </div>

      <dl className="mt-8 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
        <div className="bg-surface p-4">
          <dt className="font-mono text-xs tracking-wider text-muted uppercase">Booked on</dt>
          <dd className="mt-1 font-semibold">{formatStamp(b.createdAt)}</dd>
        </div>
        <div className="bg-surface p-4">
          <dt className="font-mono text-xs tracking-wider text-muted uppercase">Payment</dt>
          <dd className="mt-1 font-semibold">
            {b.paymentMethod === 'DEMO_UPI' ? 'UPI (demo)' : 'Card (demo)'}
          </dd>
        </div>
        <div className="bg-surface p-4">
          <dt className="flex items-center gap-1.5 font-mono text-xs tracking-wider text-muted uppercase">
            <BellRing className="size-3.5" aria-hidden /> Notification
          </dt>
          <dd className="mt-1" aria-live="polite">
            {note ? <Badge tone={note.tone}>{note.label}</Badge> : <span className="text-ink-2">None</span>}
          </dd>
        </div>
        {b.cancelledAt && (
          <div className="bg-surface p-4 sm:col-span-3">
            <dt className="font-mono text-xs tracking-wider text-muted uppercase">Cancelled on</dt>
            <dd className="mt-1 font-semibold">{formatStamp(b.cancelledAt)}</dd>
          </div>
        )}
      </dl>

      <p className="mt-8 text-[15px] text-ink-2">
        Looking for more?{' '}
        <Link to="/events" className="font-semibold text-accent hover:underline">
          Browse upcoming events
        </Link>
      </p>

      <Dialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel this booking?"
        description={`Your ${b.seats.length === 1 ? 'seat' : `${b.seats.length} seats`} will be released for others to book. This cannot be undone.`}
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmCancel(false)}>
              Keep booking
            </Button>
            <Button
              variant="danger"
              loading={cancel.isPending}
              onClick={() =>
                cancel.mutate(b.reference, {
                  onSuccess: () => {
                    setConfirmCancel(false);
                    toast({
                      tone: 'info',
                      title: 'Booking cancelled',
                      body: 'Your seats have been released.',
                    });
                  },
                  onError: (err) => toast({ tone: 'error', title: 'Could not cancel', body: err.message }),
                })
              }
            >
              Cancel booking
            </Button>
          </>
        }
      />
    </Container>
  );
}

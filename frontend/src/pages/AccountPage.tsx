import { profileBody, type Booking } from '@houseful/shared';
import { ChevronRight, Download, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { DateBlock } from '../components/events/EventMeta';
import { Tabs, useToast } from '../components/ui/overlays';
import {
  Badge,
  Button,
  ButtonLink,
  Container,
  EmptyState,
  ErrorState,
  Field,
  Skeleton,
} from '../components/ui/primitives';
import { useAuthMutations, useBookings, useMe } from '../hooks/queries';
import { formatINR, formatTime } from '../utils/format';

type Tab = 'upcoming' | 'past' | 'cancelled' | 'profile';
const TABS: readonly Tab[] = ['upcoming', 'past', 'cancelled', 'profile'];

function BookingRow({ b }: { b: Booking }) {
  return (
    <li className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong sm:flex-row sm:items-center">
      <DateBlock iso={b.event.startsAt} />
      <div className="min-w-0 flex-1">
        <p className="font-mono text-xs font-semibold tracking-wider text-muted uppercase">
          {b.reference} · {formatTime(b.event.startsAt)}
        </p>
        <h3 className="mt-1 truncate text-lg font-bold">
          <Link to={`/bookings/${b.reference}`} className="hover:underline">
            {b.event.title}
          </Link>
        </h3>
        <p className="text-sm text-ink-2">
          {b.event.venue}, {b.event.city} · {b.seats.length === 1 ? '1 seat' : `${b.seats.length} seats`} ·{' '}
          {formatINR(b.price.total)}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Badge tone={b.status === 'CONFIRMED' ? 'success' : 'danger'}>
          {b.status === 'CONFIRMED' ? 'Confirmed' : 'Cancelled'}
        </Badge>
        {b.status === 'CONFIRMED' && (
          <a
            href={`/api/bookings/${b.reference}/ticket.pdf`}
            download
            aria-label={`Download ticket ${b.reference}`}
            className="flex size-10 items-center justify-center rounded-md border border-line hover:border-ink"
          >
            <Download className="size-4" aria-hidden />
          </a>
        )}
        <Link
          to={`/bookings/${b.reference}`}
          aria-label={`View booking ${b.reference}`}
          className="flex size-10 items-center justify-center rounded-md border border-line hover:border-ink"
        >
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
    </li>
  );
}

function BookingList({ scope }: { scope: Exclude<Tab, 'profile'> }) {
  const [page, setPage] = useState(1);
  const list = useBookings({ scope, page, pageSize: 10 });
  if (list.isError)
    return <ErrorState message="We couldn't load your bookings." onRetry={() => void list.refetch()} />;
  if (list.isPending)
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-lg" />
        ))}
      </div>
    );
  if (list.data.data.length === 0) {
    const copy = {
      upcoming: { title: 'No upcoming tickets', body: 'Find something worth leaving the house for.' },
      past: { title: 'No past events yet', body: 'Events you attend will appear here afterwards.' },
      cancelled: { title: 'No cancelled bookings', body: 'Bookings you cancel will be listed here.' },
    }[scope];
    return (
      <EmptyState
        icon={Ticket}
        title={copy.title}
        action={<ButtonLink to="/events">Browse events</ButtonLink>}
      >
        {copy.body}
      </EmptyState>
    );
  }
  const { meta } = list.data;
  return (
    <>
      <ul className="flex flex-col gap-3">
        {list.data.data.map((b) => (
          <BookingRow key={b.id} b={b} />
        ))}
      </ul>
      {meta.totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span className="font-mono text-sm text-ink-2 tabular">
            Page {page} of {meta.totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= meta.totalPages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </>
  );
}

function ProfileForm() {
  const { data: me } = useMe();
  const { profile } = useAuthMutations();
  const toast = useToast();
  const [draft, setDraft] = useState<{ name: string; phone: string; city: string } | null>(null);
  const [errors, setErrors] = useState<Partial<Record<'name' | 'phone' | 'city', string | undefined>>>({});
  if (!me) return null;
  const form = draft ?? { name: me.name, phone: me.phone ?? '', city: me.city ?? '' };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setDraft({ ...form, [k]: e.target.value });
    setErrors((er) => ({ ...er, [k]: undefined }));
  };
  return (
    <form
      noValidate
      className="max-w-xl rounded-lg border border-line bg-surface p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = profileBody.safeParse({
          name: form.name,
          phone: form.phone.trim() || null,
          city: form.city.trim() || null,
        });
        if (!parsed.success) {
          const next: typeof errors = {};
          for (const i of parsed.error.issues) next[i.path[0] as 'name'] ??= i.message;
          setErrors(next);
          return;
        }
        profile.mutate(parsed.data, {
          onSuccess: () => {
            setDraft(null);
            toast({ tone: 'success', title: 'Profile saved' });
          },
          onError: (err) => toast({ tone: 'error', title: 'Could not save profile', body: err.message }),
        });
      }}
    >
      <div className="grid gap-4">
        <Field
          label="Full name"
          value={form.name}
          onChange={set('name')}
          error={errors.name}
          autoComplete="name"
        />
        <Field
          label="Email"
          value={me.email}
          readOnly
          disabled
          hint="Email cannot be changed in this demo."
        />
        <Field
          label="Mobile number"
          type="tel"
          value={form.phone}
          onChange={set('phone')}
          error={errors.phone}
          placeholder="98765 43210"
        />
        <Field
          label="City"
          value={form.city}
          onChange={set('city')}
          error={errors.city}
          hint="Used to recommend events near you."
          autoComplete="address-level2"
        />
      </div>
      <div className="mt-6 flex gap-3">
        <Button type="submit" loading={profile.isPending} disabled={!draft}>
          Save changes
        </Button>
        {draft && (
          <Button variant="ghost" onClick={() => setDraft(null)}>
            Discard
          </Button>
        )}
      </div>
    </form>
  );
}

export default function AccountPage() {
  const { data: me, isPending } = useMe();
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: Tab = TABS.includes(raw as Tab) ? (raw as Tab) : 'upcoming';
  if (!isPending && !me) return <Navigate to="/login?next=%2Faccount" replace />;
  return (
    <Container className="py-10">
      <p className="font-mono text-xs font-semibold tracking-[0.14em] text-accent uppercase">My account</p>
      <h1 className="mt-1 text-4xl font-extrabold">
        {me ? `Hi, ${me.name.split(' ')[0] ?? ''}` : 'My tickets'}
      </h1>
      <div className="mt-8">
        <Tabs
          label="Account sections"
          value={tab}
          onChange={(v) => setParams(v === 'upcoming' ? {} : { tab: v }, { replace: true })}
          tabs={[
            { value: 'upcoming', label: 'Upcoming' },
            { value: 'past', label: 'Past' },
            { value: 'cancelled', label: 'Cancelled' },
            { value: 'profile', label: 'Profile' },
          ]}
        >
          {tab === 'profile' ? <ProfileForm /> : <BookingList key={tab} scope={tab} />}
        </Tabs>
      </div>
    </Container>
  );
}

import { CalendarSearch, Lock, Ticket } from 'lucide-react';
import { useState } from 'react';
import type { EventSummary } from '@houseful/shared';
import { AvailabilityMeter, DateBlock, FlashCountdown } from '../components/events/EventMeta';
import { EventCard, EventCardSkeleton } from '../components/events/EventCard';
import { SeatLegend } from '../components/seatmap/SeatLegend';
import { Dialog, Select, Tabs, useToast } from '../components/ui/overlays';
import {
  Badge,
  Button,
  Container,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
} from '../components/ui/primitives';

/** Development-only reference of every token and component state; excluded from production builds by the router. */
const swatches = [
  ['bg', 'surface', 'surface-2', 'surface-3'],
  ['ink', 'ink-2', 'muted', 'line-strong'],
  ['accent', 'accent-soft', 'marigold', 'marigold-soft'],
  ['success', 'success-soft', 'danger', 'danger-soft'],
];

const sample: EventSummary = {
  id: 0,
  slug: 'styleguide',
  title: 'The Raga Room: Sitar & Strings',
  category: { slug: 'concerts', name: 'Concerts' },
  venue: { name: 'Lotus Grand Theatre', city: 'Mumbai' },
  startsAt: new Date(Date.now() + 6 * 86_400_000).toISOString(),
  imageKey: 'raga-room',
  status: 'ON_SALE',
  isFeatured: true,
  isFlashSale: true,
  flashSaleEndsAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
  minPrice: 80_000,
  maxPrice: 250_000,
  seatsAvailable: 61,
  seatsTotal: 496,
};

export default function StyleguidePage() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [sort, setSort] = useState<'date' | 'price'>('date');
  const [tab, setTab] = useState<'a' | 'b'>('a');
  return (
    <Container className="flex flex-col gap-14 py-10">
      <header>
        <p className="font-mono text-xs font-semibold tracking-[0.14em] text-accent uppercase">
          Design system
        </p>
        <h1 className="text-display font-extrabold">Houseful styleguide</h1>
        <p className="mt-3 max-w-2xl text-[17px] text-ink-2">
          Tokens, type and every component state, in the current theme.
        </p>
      </header>

      <section>
        <h2 className="mb-4 text-2xl font-bold">Colour tokens</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {swatches.flat().map((name) => (
            <div key={name} className="overflow-hidden rounded-md border border-line bg-surface">
              <div className="h-16" style={{ background: `var(--${name})` }} />
              <p className="px-3 py-2 font-mono text-sm">--{name}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="mb-4 text-2xl font-bold">Typography</h2>
          <p className="text-display font-extrabold">Display</p>
          <p className="font-display text-[40px] leading-tight font-bold">Heading one</p>
          <p className="font-display text-[28px] font-bold">Heading two</p>
          <p className="font-display text-xl font-bold">Heading three</p>
          <p className="mt-2 text-[17px] text-ink-2">Body large for intros and descriptions.</p>
          <p className="text-[15px]">Body text, 15 px, for most interface copy.</p>
          <p className="text-[13px] text-muted">Caption and helper text.</p>
          <p className="mt-2 font-mono text-sm tracking-wider uppercase tabular">
            Fri 4 Dec · 21:00 · HF4C2HE1SB
          </p>
        </div>
        <div className="flex flex-col gap-4">
          <h2 className="text-2xl font-bold">Ticket details</h2>
          <div className="flex items-center gap-4">
            <DateBlock iso={sample.startsAt} />
            <FlashCountdown endsAt={sample.flashSaleEndsAt ?? ''} />
            <Badge tone="accent">Selling fast</Badge>
            <Badge tone="marigold">Flash sale</Badge>
            <Badge tone="success">Sent</Badge>
            <Badge tone="danger">Failed</Badge>
          </div>
          <AvailabilityMeter available={61} total={496} />
          <AvailabilityMeter available={300} total={496} />
          <SeatLegend />
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold">Buttons</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Cancel booking</Button>
          <Button icon={Lock}>With icon</Button>
          <Button loading>Loading</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <IconButton icon={Ticket} label="Icon button" />
        </div>
      </section>

      <section className="grid gap-6 md:grid-cols-3">
        <Field label="Email" type="email" placeholder="you@example.com" hint="We send your tickets here." />
        <Field label="Phone" defaultValue="12345" error="Enter a valid 10-digit Indian mobile number" />
        <Select
          label="Sort by"
          value={sort}
          onChange={setSort}
          options={[
            { value: 'date', label: 'Date' },
            { value: 'price', label: 'Price' },
          ]}
        />
      </section>

      <section className="grid gap-6 lg:grid-cols-[320px_320px_1fr]">
        <EventCard event={sample} />
        <EventCardSkeleton />
        <div className="flex flex-col gap-4">
          <Tabs
            label="Example tabs"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'a', label: 'Upcoming', count: 2 },
              { value: 'b', label: 'Past' },
            ]}
          >
            <p className="text-ink-2">Tab panel content.</p>
          </Tabs>
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => setOpen(true)}>
              Open dialog
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                toast({ tone: 'success', title: 'Booking confirmed', body: 'Reference HF4C2HE1SB' })
              }
            >
              Show toast
            </Button>
          </div>
        </div>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <EmptyState
          icon={CalendarSearch}
          title="No events match"
          action={<Button variant="outline">Clear filters</Button>}
        >
          Try another date or city.
        </EmptyState>
        <ErrorState message="We couldn't load these events." onRetry={() => undefined} />
      </section>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Cancel this booking?"
        description="Your seats will be released and the booking cannot be restored."
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Keep booking
            </Button>
            <Button variant="danger" onClick={() => setOpen(false)}>
              Cancel booking
            </Button>
          </>
        }
      />
    </Container>
  );
}

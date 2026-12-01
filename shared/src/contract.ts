import { z } from 'zod';

/**
 * Plain-English messages for the common validation failures, shared by the API (422 details) and the forms.
 * Issues with a schema-specific message keep it.
 */
z.config({
  customError: (issue) => {
    if (issue.code === 'too_small' && issue.origin === 'string') {
      return Number(issue.minimum) <= 1
        ? 'This field is required'
        : `Use at least ${String(issue.minimum)} characters`;
    }
    if (issue.code === 'too_big' && issue.origin === 'string')
      return `Use at most ${String(issue.maximum)} characters`;
    if (issue.code === 'invalid_format' && issue.format === 'email') return 'Enter a valid email address';
    return undefined;
  },
});

/** Single source of truth for the REST contract: the API validates with these, the SPA types against them, and docs/api/openapi.json is generated from them. */

export const MAX_SEATS_PER_HOLD = 6;
export const CANCELLATION_CUTOFF_HOURS = 24;

export const roles = ['USER', 'ADMIN'] as const;
export const seatStatuses = ['AVAILABLE', 'HELD', 'BOOKED'] as const;
export const eventStatuses = ['DRAFT', 'ON_SALE', 'SOLD_OUT', 'CANCELLED'] as const;
export const bookingStatuses = ['CONFIRMED', 'CANCELLED'] as const;
export const notificationStatuses = ['PENDING', 'SENT', 'FAILED'] as const;
export const venueKinds = ['THEATRE', 'STADIUM', 'ARENA'] as const;
export const eventSorts = ['relevance', 'date', 'price_asc', 'price_desc'] as const;
export const paymentMethods = ['DEMO_CARD', 'DEMO_UPI'] as const;

const id = z.coerce.number().int().positive();
const isoDateTime = z.iso.datetime({ offset: true });
const paise = z.number().int().min(0).max(10_000_000);
const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
const email = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
const phone = z
  .string()
  .trim()
  .regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number');
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i);

// ---------- Auth & profile ----------
export const registerBody = z.object({
  name: trimmed(2, 80),
  email,
  password: z.string().min(10, 'Use at least 10 characters').max(128),
});
export const loginBody = z.object({ email, password: z.string().min(1).max(128) });
export const profileBody = z.object({
  name: trimmed(2, 80),
  phone: phone.nullable(),
  city: trimmed(2, 60).nullable(),
});

export const user = z.object({
  id: z.number(),
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  city: z.string().nullable(),
  role: z.enum(roles),
  createdAt: isoDateTime,
});

// ---------- Catalogue ----------
export const eventListQuery = z.object({
  q: trimmed(1, 80).optional(),
  category: z
    .string()
    .regex(/^[a-z-]{2,40}$/)
    .optional(),
  city: trimmed(2, 60).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  /** Whole rupees, for readable URLs. */
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  flashSale: z.stringbool().optional(),
  featured: z.stringbool().optional(),
  sort: z.enum(eventSorts).default('relevance'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(12),
});

export const category = z.object({
  id: z.number(),
  slug: z.string(),
  name: z.string(),
  eventCount: z.number(),
});

export const priceTier = z.object({
  id: z.number(),
  name: z.string(),
  price: paise,
  color: hexColor,
  available: z.number(),
  total: z.number(),
});

export const eventSummary = z.object({
  id: z.number(),
  slug: z.string(),
  title: z.string(),
  category: z.object({ slug: z.string(), name: z.string() }),
  venue: z.object({ name: z.string(), city: z.string() }),
  startsAt: isoDateTime,
  imageKey: z.string(),
  status: z.enum(eventStatuses),
  isFeatured: z.boolean(),
  isFlashSale: z.boolean(),
  flashSaleEndsAt: isoDateTime.nullable(),
  minPrice: paise,
  maxPrice: paise,
  seatsAvailable: z.number(),
  seatsTotal: z.number(),
});

export const eventDetail = eventSummary.extend({
  description: z.string(),
  organiser: z.string(),
  endsAt: isoDateTime,
  saleStartsAt: isoDateTime,
  venue: z.object({
    id: z.number(),
    name: z.string(),
    city: z.string(),
    address: z.string(),
    kind: z.enum(venueKinds),
  }),
  tiers: z.array(priceTier),
});

export const paginationMeta = z.object({
  page: z.number(),
  pageSize: z.number(),
  total: z.number(),
  totalPages: z.number(),
});

// ---------- Venue geometry ----------
export const rowsGeometry = z.object({
  kind: z.literal('rows'),
  x: z.number().min(-5000).max(5000),
  y: z.number().min(-5000).max(5000),
  rows: z.number().int().min(1).max(40),
  seatsPerRow: z.number().int().min(1).max(60),
  rotation: z.number().min(-180).max(180).default(0),
  curve: z.number().min(0).max(200).default(0),
});
export const arcGeometry = z.object({
  kind: z.literal('arc'),
  cx: z.number().min(-5000).max(5000),
  cy: z.number().min(-5000).max(5000),
  radius: z.number().min(40).max(3000),
  startAngle: z.number().min(-360).max(360),
  endAngle: z.number().min(-360).max(360),
  rows: z.number().int().min(1).max(40),
});
export const sectionGeometry = z.discriminatedUnion('kind', [rowsGeometry, arcGeometry]);

export const seatMap = z.object({
  venue: z.object({ id: z.number(), name: z.string(), kind: z.enum(venueKinds), stageLabel: z.string() }),
  stage: z.object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    shape: z.enum(['rect', 'oval']),
  }),
  sections: z.array(
    z.object({
      id: z.number(),
      code: z.string(),
      name: z.string(),
      outline: z.string(),
      label: z.object({ x: z.number(), y: z.number() }),
    }),
  ),
  tiers: z.array(priceTier.omit({ available: true, total: true })),
  /** Compact rows: [seatId, sectionId, rowLabel, seatNumber, x, y, tierId, accessible]. */
  seats: z.array(
    z.tuple([
      z.number(),
      z.number(),
      z.string(),
      z.number(),
      z.number(),
      z.number(),
      z.number(),
      z.boolean(),
    ]),
  ),
});

export const availability = z.object({
  eventId: z.number(),
  /** Seats someone else currently holds (expired holds are already excluded). */
  held: z.array(z.number()),
  booked: z.array(z.number()),
  /** Seats held by the caller, so a refreshed page can resume its own hold. */
  mine: z.array(z.number()),
  /** The caller's own live hold for this event, so a refreshed page can resume checkout. */
  myHoldId: z.string().nullable(),
});

// ---------- Holds & bookings ----------
export const holdBody = z.object({
  eventId: id,
  seatIds: z
    .array(id)
    .min(1)
    .max(MAX_SEATS_PER_HOLD, `You can hold at most ${MAX_SEATS_PER_HOLD} seats`)
    .refine((ids) => new Set(ids).size === ids.length, 'Seats must be unique'),
});

export const hold = z.object({
  id: z.string(),
  eventId: z.number(),
  seatIds: z.array(z.number()),
  expiresAt: isoDateTime,
  serverTime: isoDateTime,
  price: z.object({ subtotal: paise, bookingFee: paise, gst: paise, total: paise }),
  event: z.object({
    slug: z.string(),
    title: z.string(),
    startsAt: isoDateTime,
    imageKey: z.string(),
    venue: z.string(),
    city: z.string(),
  }),
  seats: z.array(
    z.object({
      seatId: z.number(),
      section: z.string(),
      row: z.string(),
      number: z.number(),
      tier: z.string(),
      price: paise,
    }),
  ),
});

export const confirmBody = z.object({
  holdId: z.string().regex(/^[A-Za-z0-9_-]{16,40}$/),
  customer: z.object({ name: trimmed(2, 80), email, phone }),
  paymentMethod: z.enum(paymentMethods),
});

export const bookingSeat = z.object({
  seatId: z.number(),
  section: z.string(),
  row: z.string(),
  number: z.number(),
  tier: z.string(),
  price: paise,
});

export const booking = z.object({
  id: z.number(),
  reference: z.string(),
  status: z.enum(bookingStatuses),
  ticketCode: z.string(),
  event: z.object({
    id: z.number(),
    slug: z.string(),
    title: z.string(),
    startsAt: isoDateTime,
    imageKey: z.string(),
    venue: z.string(),
    city: z.string(),
  }),
  seats: z.array(bookingSeat),
  price: z.object({ subtotal: paise, bookingFee: paise, gst: paise, total: paise }),
  customer: z.object({ name: z.string(), email: z.string(), phone: z.string() }),
  paymentMethod: z.enum(paymentMethods),
  notificationStatus: z.enum(notificationStatuses).nullable(),
  createdAt: isoDateTime,
  cancelledAt: isoDateTime.nullable(),
  cancellable: z.boolean(),
});

export const bookingListQuery = z.object({
  scope: z.enum(['upcoming', 'past', 'cancelled']).default('upcoming'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

// ---------- Admin ----------
export const stageGeometry = z.object({
  x: z.number().min(-5000).max(5000),
  y: z.number().min(-5000).max(5000),
  width: z.number().min(20).max(4000),
  height: z.number().min(20).max(4000),
  /** Stadium pitches are drawn as ovals, stages as rounded rectangles. */
  shape: z.enum(['rect', 'oval']).default('rect'),
});

export const venueBody = z.object({
  name: trimmed(2, 120),
  city: trimmed(2, 60),
  address: trimmed(4, 240),
  kind: z.enum(venueKinds),
  stageLabel: trimmed(2, 40),
  stage: stageGeometry,
  sections: z
    .array(
      z.object({
        code: z.string().regex(/^[A-Z0-9]{1,4}$/),
        name: trimmed(1, 60),
        geometry: sectionGeometry,
        /** "ROW-NUMBER" keys, e.g. "A-1". */
        accessibleSeats: z
          .array(z.string().regex(/^[A-Z]{1,2}-\d{1,3}$/))
          .max(200)
          .default([]),
      }),
    )
    .min(1)
    .max(24)
    .refine((s) => new Set(s.map((x) => x.code)).size === s.length, 'Section codes must be unique'),
});

export const eventBody = z
  .object({
    title: trimmed(3, 140),
    categoryId: id,
    venueId: id,
    organiser: trimmed(2, 120),
    description: trimmed(20, 4000),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    saleStartsAt: isoDateTime,
    imageKey: z.string().regex(/^[a-z0-9-]{3,60}$/),
    status: z.enum(eventStatuses).default('DRAFT'),
    isFeatured: z.boolean().default(false),
    isFlashSale: z.boolean().default(false),
    flashSaleEndsAt: isoDateTime.nullable().default(null),
    tiers: z
      .array(z.object({ name: trimmed(1, 40), price: paise.min(100), color: hexColor }))
      .min(1)
      .max(8)
      .refine((t) => new Set(t.map((x) => x.name)).size === t.length, 'Tier names must be unique'),
    /** Later rules override earlier ones; omit rows to cover the whole section. */
    tierRules: z
      .array(
        z.object({
          sectionId: id,
          tierName: trimmed(1, 40),
          rows: z
            .array(z.string().regex(/^[A-Z]{1,2}$/))
            .max(40)
            .optional(),
        }),
      )
      .min(1)
      .max(200),
  })
  .refine((e) => new Date(e.endsAt) > new Date(e.startsAt), {
    path: ['endsAt'],
    error: 'End must be after start',
  })
  .refine((e) => new Date(e.saleStartsAt) <= new Date(e.startsAt), {
    path: ['saleStartsAt'],
    error: 'Sales must open before the event starts',
  })
  .refine((e) => !e.isFlashSale || e.flashSaleEndsAt !== null, {
    path: ['flashSaleEndsAt'],
    error: 'Flash sales need an end time',
  });

export const eventUpdateBody = z.object({
  status: z.enum(eventStatuses).optional(),
  isFeatured: z.boolean().optional(),
  isFlashSale: z.boolean().optional(),
  flashSaleEndsAt: isoDateTime.nullable().optional(),
  tierPrices: z
    .array(z.object({ tierId: id, price: paise.min(100) }))
    .max(8)
    .optional(),
});

export const adminBookingQuery = z.object({
  eventId: id.optional(),
  status: z.enum(bookingStatuses).optional(),
  q: trimmed(1, 80).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// ---------- Errors ----------
export const errorCodes = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'CSRF_INVALID',
  'NOT_FOUND',
  'EMAIL_TAKEN',
  'INVALID_CREDENTIALS',
  'SEATS_UNAVAILABLE',
  'HOLD_LIMIT',
  'HOLD_EXPIRED',
  'HOLD_NOT_FOUND',
  'SALES_CLOSED',
  'IDEMPOTENCY_CONFLICT',
  'CANCELLATION_CLOSED',
  'RATE_LIMITED',
  'TIMEOUT',
  'UNAVAILABLE',
  'INTERNAL',
] as const;
export type ErrorCode = (typeof errorCodes)[number];

export const apiError = z.object({
  error: z.object({
    code: z.enum(errorCodes),
    message: z.string(),
    requestId: z.string(),
    details: z.unknown().optional(),
  }),
});

export type User = z.infer<typeof user>;
export type Role = (typeof roles)[number];
export type SeatStatus = (typeof seatStatuses)[number];
export type EventStatus = (typeof eventStatuses)[number];
export type EventSort = (typeof eventSorts)[number];
export type EventListQuery = z.infer<typeof eventListQuery>;
export type Category = z.infer<typeof category>;
export type PriceTier = z.infer<typeof priceTier>;
export type EventSummary = z.infer<typeof eventSummary>;
export type EventDetail = z.infer<typeof eventDetail>;
export type PaginationMeta = z.infer<typeof paginationMeta>;
export type SectionGeometryInput = z.infer<typeof sectionGeometry>;
export type SeatMap = z.infer<typeof seatMap>;
export type Availability = z.infer<typeof availability>;
export type HoldBody = z.infer<typeof holdBody>;
export type Hold = z.infer<typeof hold>;
export type ConfirmBody = z.infer<typeof confirmBody>;
export type Booking = z.infer<typeof booking>;
export type BookingListQuery = z.infer<typeof bookingListQuery>;
export type VenueBody = z.infer<typeof venueBody>;
export type EventBody = z.infer<typeof eventBody>;
export type EventUpdateBody = z.infer<typeof eventUpdateBody>;
export type AdminBookingQuery = z.infer<typeof adminBookingQuery>;
export type ApiError = z.infer<typeof apiError>;
export type RegisterBody = z.infer<typeof registerBody>;
export type LoginBody = z.infer<typeof loginBody>;
export type ProfileBody = z.infer<typeof profileBody>;

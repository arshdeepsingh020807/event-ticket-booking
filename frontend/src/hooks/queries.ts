import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Availability,
  Booking,
  BookingListQuery,
  Category,
  ConfirmBody,
  EventDetail,
  EventListQuery,
  EventSummary,
  Hold,
  LoginBody,
  ProfileBody,
  RegisterBody,
  SeatMap,
  User,
} from '@houseful/shared';
import { api, ApiError, apiPage, newIdempotencyKey } from '../lib/api';

export const keys = {
  me: ['me'] as const,
  filters: ['filters'] as const,
  events: (q: Partial<EventListQuery>) => ['events', q] as const,
  event: (slug: string) => ['event', slug] as const,
  seatMap: (id: number) => ['seat-map', id] as const,
  availability: (id: number) => ['availability', id] as const,
  hold: (id: string) => ['hold', id] as const,
  bookings: (q: Partial<BookingListQuery>) => ['bookings', q] as const,
  booking: (ref: string) => ['booking', ref] as const,
};

/** A hold plus the server-minus-client clock difference, measured once when it arrived, so countdowns follow the database clock. */
export type TimedHold = Hold & { clockOffsetMs: number };
const timed = (h: Hold): TimedHold => ({ ...h, clockOffsetMs: Date.parse(h.serverTime) - Date.now() });

export function toSearch(q: Record<string, string | number | boolean | undefined>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') params.set(k, String(v));
  const s = params.toString();
  return s ? `?${s}` : '';
}

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: () => api<User | null>('/auth/session'),
    staleTime: 60_000,
  });
}

export function useFilters() {
  return useQuery({
    queryKey: keys.filters,
    queryFn: () => api<{ categories: Category[]; cities: string[] }>('/filters'),
    staleTime: 5 * 60_000,
  });
}

export function useEvents(q: Partial<EventListQuery>) {
  return useQuery({
    queryKey: keys.events(q),
    queryFn: ({ signal }) => apiPage<EventSummary>(`/events${toSearch(q)}`, signal),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function useEvent(slug: string) {
  return useQuery({
    queryKey: keys.event(slug),
    queryFn: () => api<EventDetail>(`/events/${slug}`),
    staleTime: 10_000,
  });
}

export function useSeatMap(eventId: number | undefined) {
  return useQuery({
    queryKey: keys.seatMap(eventId ?? 0),
    queryFn: () => api<SeatMap>(`/events/${String(eventId)}/seat-map`),
    enabled: eventId !== undefined,
    staleTime: 5 * 60_000,
  });
}

/** Polls every 5 s only while the tab is visible; the browser revalidates with the ETag so unchanged polls cost a 304. */
export function useAvailability(eventId: number | undefined) {
  return useQuery({
    queryKey: keys.availability(eventId ?? 0),
    queryFn: () => api<Availability>(`/events/${String(eventId)}/availability`),
    enabled: eventId !== undefined,
    refetchInterval: 5_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
}

export function useHold(holdId: string) {
  return useQuery({
    queryKey: keys.hold(holdId),
    queryFn: async () => timed(await api<Hold>(`/holds/${holdId}`)),
    retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
    staleTime: Infinity,
  });
}

export function useBookings(q: Partial<BookingListQuery>, enabled = true) {
  return useQuery({
    queryKey: keys.bookings(q),
    queryFn: () => apiPage<Booking>(`/bookings${toSearch(q)}`),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** Polls while the notification is still pending so the confirmation page shows when the outbox delivers it. */
export function useBooking(reference: string) {
  return useQuery({
    queryKey: keys.booking(reference),
    queryFn: () => api<Booking>(`/bookings/${reference}`),
    refetchInterval: (q) => (q.state.data?.notificationStatus === 'PENDING' ? 3_000 : false),
  });
}

export function useAuthMutations() {
  const qc = useQueryClient();
  const onAuth = (user: User) => {
    qc.setQueryData(keys.me, user);
    void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
  };
  return {
    login: useMutation({
      mutationFn: (body: LoginBody) => api<User>('/auth/login', { method: 'POST', body }),
      onSuccess: onAuth,
    }),
    register: useMutation({
      mutationFn: (body: RegisterBody) => api<User>('/auth/register', { method: 'POST', body }),
      onSuccess: onAuth,
    }),
    logout: useMutation({
      mutationFn: () => api<undefined>('/auth/logout', { method: 'POST' }),
      onSuccess: () => {
        qc.setQueryData(keys.me, null);
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      },
    }),
    profile: useMutation({
      mutationFn: (body: ProfileBody) => api<User>('/auth/me', { method: 'PATCH', body }),
      onSuccess: (u) => qc.setQueryData(keys.me, u),
    }),
  };
}

export function useHoldSeats(eventId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (seatIds: number[]) => api<Hold>('/holds', { method: 'POST', body: { eventId, seatIds } }),
    onSuccess: (hold) => qc.setQueryData(keys.hold(hold.id), timed(hold)),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.availability(eventId) }),
  });
}

export function useReleaseHold(eventId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (holdId: string) => api<undefined>(`/holds/${holdId}`, { method: 'DELETE' }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.availability(eventId) }),
  });
}

/** One idempotency key per checkout attempt: retries after a network error reuse it, so a booking is never made twice. */
export function useConfirmBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: { body: ConfirmBody; idempotencyKey: string }) =>
      api<Booking>('/bookings', { method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }),
    onSuccess: (b) => {
      qc.setQueryData(keys.booking(b.reference), b);
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export { newIdempotencyKey };

export function useCancelBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reference: string) => api<Booking>(`/bookings/${reference}/cancel`, { method: 'POST' }),
    onSuccess: (b) => {
      qc.setQueryData(keys.booking(b.reference), b);
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

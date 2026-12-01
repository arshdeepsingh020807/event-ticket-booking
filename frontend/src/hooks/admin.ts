import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminBookingQuery,
  AdminBookingRow,
  AdminListQuery,
  AdminOverview,
  AdminVenue,
  EventBody,
  EventDetail,
  EventUpdateBody,
  FailureRow,
  MonitoringOverview,
  NotificationRow,
  VenueBody,
} from '@houseful/shared';
import { api, apiPage } from '../services/api';
import { toSearch } from './queries';

const k = {
  overview: ['admin', 'overview'] as const,
  venues: ['admin', 'venues'] as const,
  event: (slug: string) => ['admin', 'event', slug] as const,
  bookings: (q: Partial<AdminBookingQuery>) => ['admin', 'bookings', q] as const,
  failures: (q: Partial<AdminListQuery>) => ['admin', 'failures', q] as const,
  notifications: (q: Partial<AdminListQuery>) => ['admin', 'notifications', q] as const,
  monitoring: (minutes: number) => ['admin', 'monitoring', minutes] as const,
};

export const useAdminOverview = () =>
  useQuery({
    queryKey: k.overview,
    queryFn: () => api<AdminOverview>('/admin/overview'),
    refetchInterval: 15_000,
  });

export const useAdminVenues = () =>
  useQuery({ queryKey: k.venues, queryFn: () => api<AdminVenue[]>('/admin/venues') });

export const useAdminEvent = (slug: string) =>
  useQuery({ queryKey: k.event(slug), queryFn: () => api<EventDetail>(`/admin/events/${slug}`) });

export const useAdminBookings = (q: Partial<AdminBookingQuery>) =>
  useQuery({
    queryKey: k.bookings(q),
    queryFn: () => apiPage<AdminBookingRow>(`/admin/bookings${toSearch(q)}`),
    placeholderData: keepPreviousData,
  });

export const useAdminFailures = (q: Partial<AdminListQuery>) =>
  useQuery({
    queryKey: k.failures(q),
    queryFn: () => apiPage<FailureRow>(`/admin/failures${toSearch(q)}`),
    placeholderData: keepPreviousData,
  });

export const useAdminNotifications = (q: Partial<AdminListQuery>) =>
  useQuery({
    queryKey: k.notifications(q),
    queryFn: () => apiPage<NotificationRow>(`/admin/notifications${toSearch(q)}`),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });

/** The API caches AWS calls for 30 s, so polling faster than that would only re-read the cache. */
export const useMonitoring = (minutes: number) =>
  useQuery({
    queryKey: k.monitoring(minutes),
    queryFn: () => api<MonitoringOverview>(`/admin/monitoring?minutes=${minutes}`),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    placeholderData: keepPreviousData,
  });

function useAdminMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin'] });
      void qc.invalidateQueries({ queryKey: ['events'] });
      void qc.invalidateQueries({ queryKey: ['event'] });
    },
  });
}

export const useCreateVenue = () =>
  useAdminMutation((body: VenueBody) => api<AdminVenue>('/admin/venues', { method: 'POST', body }));
export const useCreateEvent = () =>
  useAdminMutation((body: EventBody) => api<EventDetail>('/admin/events', { method: 'POST', body }));
export const useUpdateEvent = () =>
  useAdminMutation(({ id, body }: { id: number; body: EventUpdateBody }) =>
    api<undefined>(`/admin/events/${id}`, { method: 'PATCH', body }),
  );
export const useRetryNotification = () =>
  useAdminMutation((id: number) => api<undefined>(`/admin/notifications/${id}/retry`, { method: 'POST' }));

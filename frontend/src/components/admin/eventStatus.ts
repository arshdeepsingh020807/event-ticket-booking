import { type EventStatus } from '@houseful/shared';

export const statusTone: Record<EventStatus, 'success' | 'neutral' | 'solid' | 'danger'> = {
  ON_SALE: 'success',
  DRAFT: 'neutral',
  SOLD_OUT: 'solid',
  CANCELLED: 'danger',
};

export const statusLabel: Record<EventStatus, string> = {
  ON_SALE: 'On sale',
  DRAFT: 'Draft',
  SOLD_OUT: 'Sold out',
  CANCELLED: 'Cancelled',
};

import { describe, expect, it } from 'vitest';
import { backoffSeconds, renderMessage } from '../../src/workers/outbox-worker.js';

describe('outbox helpers', () => {
  it('backs off exponentially', () => {
    expect([1, 2, 3, 4].map(backoffSeconds)).toEqual([10, 20, 40, 80]);
  });

  it('renders a confirmation without unmasked personal data', () => {
    const { subject, body } = renderMessage({
      id: 1,
      type: 'BOOKING_CONFIRMED',
      attempts: 0,
      payload: {
        reference: 'HF12345678',
        event: 'Show',
        startsAt: '2026-12-04T15:30:00Z',
        venue: 'Hall, Mumbai',
        seats: ['ORC A1'],
        total: 247080,
        customer: 'a***@x.com',
      },
    });
    expect(subject).toBe('Houseful booking HF12345678 confirmed');
    expect(body).toContain('4 Dec 2026, 9:00 pm IST');
    expect(body).toContain('₹2,470.80');
    expect(body).toContain('no money was charged');
  });
});

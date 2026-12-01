import { venueTemplates } from '@houseful/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nearestInDirection, type Seat } from './components/seatmap/geometry';
import { previewSeatMap } from './components/seatmap/preview';
import { SeatLegend, TierFilter } from './components/seatmap/SeatLegend';
import { Button, Field } from './components/ui/primitives';
import { api, ApiError } from './lib/api';
import { availabilityLabel, dateParts, formatCountdown } from './lib/format';
import { safeNext } from './pages/AuthPage';

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = 'hf_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('formatting', () => {
  it('formats countdowns and never goes negative', () => {
    expect(formatCountdown(299_001)).toBe('05:00');
    expect(formatCountdown(59_000)).toBe('00:59');
    expect(formatCountdown(3_726_000)).toBe('1:02:06');
    expect(formatCountdown(-5)).toBe('00:00');
  });

  it('labels availability by the share of seats left', () => {
    expect(availabilityLabel(0, 100).tone).toBe('out');
    expect(availabilityLabel(8, 100)).toEqual({ label: 'Only 8 left', tone: 'hot' });
    expect(availabilityLabel(30, 100).label).toBe('Selling fast');
    expect(availabilityLabel(90, 100).label).toBe('Available');
  });

  it('builds the ticket date block in IST regardless of the machine time zone', () => {
    // 20:00 UTC is already the next day in India.
    expect(dateParts('2026-12-04T20:00:00Z')).toEqual({ weekday: 'SAT', day: '05', month: 'DEC' });
  });
});

describe('safeNext', () => {
  it('only allows same-site paths after sign-in', () => {
    expect(safeNext('/account?tab=profile')).toBe('/account?tab=profile');
    for (const bad of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      null,
    ]) {
      expect(safeNext(bad)).toBe('/');
    }
  });
});

describe('seat map keyboard navigation', () => {
  const seat = (id: number, x: number, y: number): Seat => ({
    id,
    sectionId: 1,
    row: 'A',
    number: id,
    x,
    y,
    tierId: 1,
    accessible: false,
  });
  const seats = [seat(1, 0, 0), seat(2, 22, 0), seat(3, 44, 2), seat(4, 0, 24), seat(5, 30, 60)];

  it('moves to the nearest seat in the pressed direction', () => {
    expect(nearestInDirection(seats[0]!, seats, 'ArrowRight')?.id).toBe(2);
    expect(nearestInDirection(seats[1]!, seats, 'ArrowRight')?.id).toBe(3);
    expect(nearestInDirection(seats[0]!, seats, 'ArrowDown')?.id).toBe(4);
    expect(nearestInDirection(seats[0]!, seats, 'ArrowLeft')).toBeUndefined();
  });
});

describe('admin pricing preview', () => {
  it('prices seats with the same rules the server applies, later rules winning', () => {
    const tiers = [
      { name: 'Gold', price: 200_000, color: '#B7791F' },
      { name: 'Silver', price: 100_000, color: '#1D4ED8' },
    ];
    const map = previewSeatMap(venueTemplates.THEATRE, 'Test', tiers, [
      { sectionId: 1, tierName: 'Silver' },
      { sectionId: 1, tierName: 'Gold', rows: ['A'] },
    ]);
    const orchestra = map.seats.filter((s) => s[1] === 1);
    expect(orchestra.filter((s) => s[2] === 'A').every((s) => s[6] === 1)).toBe(true);
    expect(orchestra.filter((s) => s[2] === 'B').every((s) => s[6] === 2)).toBe(true);
    expect(map.seats.filter((s) => s[1] !== 1).every((s) => s[6] === 0)).toBe(true);
    expect(map.seats.filter((s) => s[7])).toHaveLength(4);
  });
});

describe('api client', () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('sends the CSRF token on writes and unwraps data', async () => {
    document.cookie = 'hf_csrf=token123';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(201, { data: { id: 'h1' } }));
    await expect(api('/holds', { method: 'POST', body: { a: 1 } })).resolves.toEqual({ id: 'h1' });
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers['X-CSRF-Token']).toBe('token123');
  });

  it('refreshes a missing CSRF cookie once and retries', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(403, { error: { code: 'CSRF_INVALID', message: 'x', requestId: 'r' } }))
      .mockResolvedValueOnce(json(200, { data: {} }))
      .mockResolvedValueOnce(json(200, { data: 'ok' }));
    await expect(api('/auth/logout', { method: 'POST' })).resolves.toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('turns error bodies and network failures into ApiError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      json(409, {
        error: { code: 'SEATS_UNAVAILABLE', message: 'Taken', requestId: 'r1', details: { seatIds: [3] } },
      }),
    );
    await expect(api('/holds', { method: 'POST', body: {} })).rejects.toMatchObject({
      status: 409,
      code: 'SEATS_UNAVAILABLE',
      details: { seatIds: [3] },
    });
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const err: unknown = await api('/events').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('NETWORK');
  });
});

describe('components', () => {
  it('disables a loading button and marks it busy', () => {
    render(<Button loading>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });

  it('links a field to its error message for screen readers', () => {
    render(<Field label="Phone" error="Enter a valid number" />);
    const input = screen.getByLabelText('Phone');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter a valid number');
  });

  it('lists every seat state in the legend, not just colours', () => {
    render(<SeatLegend />);
    for (const label of ['Available', 'Your selection', 'Held by someone', 'Booked', 'Wheelchair space']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('filters by tier and clears the filter when the same tier is chosen again', async () => {
    const onChange = vi.fn();
    const tiers = [{ id: 7, name: 'Gold', price: 150_000, color: '#B7791F' }];
    const { rerender } = render(
      <TierFilter tiers={tiers} value={null} onChange={onChange} counts={new Map([[7, 12]])} />,
    );
    await userEvent.click(screen.getByRole('radio', { name: /Gold/ }));
    expect(onChange).toHaveBeenLastCalledWith(7);
    rerender(<TierFilter tiers={tiers} value={7} onChange={onChange} counts={new Map([[7, 12]])} />);
    expect(screen.getByRole('radio', { name: /Gold/ })).toHaveAccessibleName(/12 available/);
    await userEvent.click(screen.getByRole('radio', { name: /Gold/ }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

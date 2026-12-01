import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeatLegend, TierFilter } from '../src/components/seatmap/SeatLegend';
import { Button, Field } from '../src/components/ui/primitives';

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = 'hf_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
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

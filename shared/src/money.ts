/** All money is integer paise (1 INR = 100 paise) so totals never suffer floating-point drift. */
export const BOOKING_FEE_RATE = 0.025;
export const GST_RATE_ON_FEE = 0.18;

export interface PriceBreakdown {
  subtotal: number;
  bookingFee: number;
  gst: number;
  total: number;
}

export function priceBreakdown(seatPrices: readonly number[]): PriceBreakdown {
  for (const price of seatPrices) {
    if (!Number.isInteger(price) || price < 0) throw new RangeError(`Invalid seat price: ${price}`);
  }
  const subtotal = seatPrices.reduce((sum, price) => sum + price, 0);
  const bookingFee = Math.round(subtotal * BOOKING_FEE_RATE);
  const gst = Math.round(bookingFee * GST_RATE_ON_FEE);
  return { subtotal, bookingFee, gst, total: subtotal + bookingFee + gst };
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatINR(paise: number): string {
  return (paise % 100 === 0 ? inrWhole : inr).format(paise / 100);
}

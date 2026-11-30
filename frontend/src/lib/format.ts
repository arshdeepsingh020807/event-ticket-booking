export { formatINR } from '@houseful/shared';

const TZ = 'Asia/Kolkata';

const dayFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: TZ,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const timeFmt = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const fullFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: TZ,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const partsFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: TZ,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
});
const stampFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: TZ,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** "Fri, 4 Dec" */
export const formatDay = (iso: string) => dayFmt.format(new Date(iso));
/** "9:00 pm" */
export const formatTime = (iso: string) => timeFmt.format(new Date(iso));
/** "Friday, 4 December 2026" */
export const formatFullDate = (iso: string) => fullFmt.format(new Date(iso));
/** "4 Dec 2026, 9:00 pm" */
export const formatStamp = (iso: string) => stampFmt.format(new Date(iso));

/** Ticket-style date block parts: { weekday: 'FRI', day: '04', month: 'DEC' }. */
export function dateParts(iso: string) {
  const parts = Object.fromEntries(partsFmt.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return {
    weekday: String(parts.weekday).toUpperCase(),
    day: String(parts.day),
    month: String(parts.month).toUpperCase(),
  };
}

/** "04:59" for a countdown in milliseconds; never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mmss = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}

export function availabilityLabel(
  available: number,
  total: number,
): { label: string; tone: 'neutral' | 'warn' | 'hot' | 'out' } {
  if (total === 0 || available === 0) return { label: 'Sold out', tone: 'out' };
  const ratio = available / total;
  if (ratio <= 0.1) return { label: `Only ${available} left`, tone: 'hot' };
  if (ratio <= 0.35) return { label: 'Selling fast', tone: 'warn' };
  return { label: 'Available', tone: 'neutral' };
}

export const pluralise = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

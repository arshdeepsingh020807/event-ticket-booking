const WIDTHS = [480, 960, 1600] as const;
const KNOWN = new Set([
  'neon-monsoon',
  'cricket-night',
  'cricket-day',
  'raga-room',
  'comedy-mic',
  'kabaddi',
  'hamlet',
  'improv',
  'sufi-night',
  'indie-jam',
  'kathak',
  'food-festival',
]);

/** Admin-created events may name any key; unknown keys fall back to a neutral photo instead of a broken image. */
const safeKey = (key: string) => (KNOWN.has(key) ? key : 'hamlet');

export const imageKeys = [...KNOWN];

export function eventImage(key: string) {
  const k = safeKey(key);
  const set = (ext: string) => WIDTHS.map((w) => `/images/events/${k}-${w}.${ext} ${w}w`).join(', ');
  return { avif: set('avif'), webp: set('webp'), fallback: `/images/events/${k}-960.webp` };
}

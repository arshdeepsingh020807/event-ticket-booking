import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Reads the colour tokens straight from the stylesheet and checks every text/background pair the UI uses
 * against WCAG 2.2 AA in both themes. Fails the build if any pair falls short.
 */
const css = readFileSync(fileURLToPath(new URL('../src/styles/index.css', import.meta.url)), 'utf8');

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Theme block ${selector} not found`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [
      m[1] ?? '',
      (m[2] ?? '').toLowerCase(),
    ]),
  );
}

const light = tokens(':root');
const dark = { ...light, ...tokens("[data-theme='dark']") };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** [text token, background token, minimum ratio]: 4.5 for body text, 3 for large text and UI marks. */
const pairs: [string, string, number][] = [
  ['ink', 'bg', 4.5],
  ['ink', 'surface', 4.5],
  ['ink', 'surface-2', 4.5],
  ['ink-2', 'bg', 4.5],
  ['ink-2', 'surface', 4.5],
  ['ink-2', 'surface-2', 4.5],
  ['muted', 'bg', 4.5],
  ['muted', 'surface', 4.5],
  ['accent', 'bg', 4.5],
  ['accent', 'surface', 4.5],
  ['accent-ink', 'accent', 4.5],
  ['accent-soft-ink', 'accent-soft', 4.5],
  ['marigold-ink', 'marigold', 4.5],
  ['marigold-soft-ink', 'marigold-soft', 4.5],
  ['success', 'success-soft', 4.5],
  ['success', 'surface', 4.5],
  ['danger', 'danger-soft', 4.5],
  ['danger', 'surface', 4.5],
  ['bg', 'ink', 4.5],
  ['focus', 'bg', 3],
  ['line-strong', 'surface', 1.5],
];

let failed = 0;
for (const [theme, t] of [
  ['light', light],
  ['dark', dark],
] as const) {
  for (const [fg, bg, min] of pairs) {
    const a = t[fg];
    const b = t[bg];
    if (!a || !b) throw new Error(`Missing token --${!a ? fg : bg} in ${theme} theme`);
    const ratio = contrast(a, b);
    const ok = ratio >= min;
    if (!ok) failed++;
    console.log(
      `${ok ? 'PASS' : 'FAIL'}  ${theme.padEnd(5)}  --${fg} on --${bg}`.padEnd(54) +
        `${ratio.toFixed(2)}:1 (needs ${min})`,
    );
  }
}
if (failed) {
  console.error(`\n${failed} colour pair(s) fail WCAG AA.`);
  process.exit(1);
}
console.log('\nAll colour pairs meet WCAG AA.');

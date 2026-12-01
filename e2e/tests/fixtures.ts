import { expect, test as base, type Page } from '@playwright/test';

export const PASSWORD = process.env.E2E_PASSWORD ?? 'houseful-demo-2026';
export const ADMIN = 'admin@houseful.example';

/** Browser console errors fail the test, except API responses the test expects (e.g. a 410 for an expired hold). */
export const test = base.extend<{ allowConsole: RegExp[] }>({
  allowConsole: [[], { option: true }],
  page: async ({ page, allowConsole }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !allowConsole.some((r) => r.test(m.text()))) errors.push(m.text());
    });
    await use(page);
    expect(errors, 'unexpected browser console errors').toEqual([]);
  },
});
export { expect };

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible();
}

export async function registerUser(page: Page, name = 'E2E Buyer') {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto('/register');
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('e2e-password-123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible();
  return email;
}

/** Finds an event by search text and returns its slug and id from the public API. */
export async function findEvent(page: Page, q: string) {
  const res = await page.request.get(`/api/events?q=${encodeURIComponent(q)}`);
  const e = (await res.json()).data[0] as { slug: string; id: number };
  return e;
}

/** Seat ids that are free right now, chosen at random so parallel tests rarely collide. */
export async function freeSeats(page: Page, eventId: number, count: number): Promise<number[]> {
  const [map, avail] = await Promise.all([
    page.request.get(`/api/events/${eventId}/seat-map`).then((r) => r.json()),
    page.request.get(`/api/events/${eventId}/availability`).then((r) => r.json()),
  ]);
  const taken = new Set<number>([...avail.data.held, ...avail.data.booked, ...avail.data.mine]);
  const free = (map.data.seats as [number][]).map((s) => s[0]).filter((id) => !taken.has(id));
  const start = Math.floor(Math.random() * Math.max(1, free.length - count));
  return free.slice(start, start + count);
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0);
}

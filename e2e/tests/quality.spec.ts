import AxeBuilder from '@axe-core/playwright';
import { ADMIN, expect, expectNoHorizontalOverflow, findEvent, signIn, test } from './fixtures';

const publicPages = [
  '/',
  '/events',
  '/events/__EVENT__',
  '/events/__EVENT__/seats',
  '/login',
  '/register',
  '/credits',
];

async function resolve(page: import('@playwright/test').Page, path: string) {
  const { slug } = await findEvent(page, 'Raga');
  return path.replace('__EVENT__', slug);
}

for (const theme of ['light', 'dark'] as const) {
  test(`public pages have no serious accessibility violations (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    for (const raw of publicPages) {
      await page.goto(await resolve(page, raw));
      await page.waitForLoadState('networkidle');
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${raw}: ${v.id} (${v.nodes.length})`)).toEqual([]);
    }
  });
}

test('signed-in and admin pages have no serious accessibility violations', async ({ page }) => {
  await signIn(page, ADMIN);
  for (const path of [
    '/account',
    '/account?tab=profile',
    '/admin',
    '/admin/events',
    '/admin/bookings',
    '/admin/venues/new',
    '/monitor',
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${path}: ${v.id} (${v.nodes.length})`)).toEqual([]);
  }
});

for (const width of [375, 768, 1440]) {
  test(`no page scrolls sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const raw of publicPages) {
      await page.goto(await resolve(page, raw));
      await page.waitForLoadState('networkidle');
      await expectNoHorizontalOverflow(page);
    }
  });
}

test('skip link and keyboard focus reach the main content', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await skip.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});

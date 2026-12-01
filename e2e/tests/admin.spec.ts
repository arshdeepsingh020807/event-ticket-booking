import { ADMIN, expect, registerUser, signIn, test } from './fixtures';

test.describe('admin access', () => {
  test.use({ allowConsole: [/status of 403/] });

  test('regular users cannot use admin pages or APIs', async ({ page }) => {
    await registerUser(page);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Admins only' })).toBeVisible();
    await page.goto('/monitor');
    await expect(page.getByRole('heading', { name: 'Admins only' })).toBeVisible();
    expect((await page.request.get('/api/admin/overview')).status()).toBe(403);
  });
});

test.describe('admin', () => {
  test.beforeEach(async ({ page }) => signIn(page, ADMIN));

  test('every admin section loads', async ({ page }) => {
    for (const [link, heading] of [
      ['Overview', 'Overview'],
      ['Events', 'Events'],
      ['Venues', 'Venues'],
      ['Bookings', 'Bookings'],
      ['Failures', 'Booking failures'],
      ['Notifications', 'Notifications'],
    ] as const) {
      await page.goto('/admin');
      await page
        .getByRole('navigation', { name: 'Admin' })
        .getByRole('link', { name: link, exact: true })
        .click();
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    }
  });

  test('changes a ticket price and the public page shows it', async ({ page }) => {
    await page.goto('/admin/events');
    const row = page.getByRole('row', { name: /Crowd Work/ });
    await row.getByRole('button', { name: 'Manage' }).click();
    const dialog = page.getByRole('dialog');
    const price = String(500 + Math.floor(Math.random() * 400));
    await dialog.getByLabel('Lower Bowl').fill(price);
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Event updated', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: /Crowd Work/ }).click();
    await page.waitForURL(/\/events\/crowd-work/);
    // Each API replica micro-caches public event details for 5 s, so the other replica may briefly serve the old
    // price. Checkout always prices from the database; this asserts the page catches up within the cache window.
    await expect(async () => {
      await page.reload();
      await expect(page.getByRole('row', { name: /Lower Bowl/ })).toContainText(`₹${price}`, {
        timeout: 1000,
      });
    }).toPass({ timeout: 12_000 });
  });

  test('the cloud monitor states where its data comes from', async ({ page }) => {
    await page.goto('/monitor');
    await expect(page.getByRole('heading', { name: 'Cloud monitor' })).toBeVisible();
    await expect(page.getByText(/Local mode — not connected to AWS|Live AWS data/)).toBeVisible();
    await expect(page.getByText(/Updated .* IST/)).toBeVisible();
    await page.getByRole('radio', { name: '15m' }).click();
    await expect(page.getByRole('radio', { name: '15m' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('img', { name: /Architecture/ })).toBeVisible();
  });
});

import { expect, findEvent, freeSeats, registerUser, signIn, test, PASSWORD } from './fixtures';

test.describe('browsing', () => {
  test('home links lead to working pages', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Featured events' })).toBeVisible();
    await page.getByRole('button', { name: 'Next featured event' }).click();
    await page
      .getByRole('link', { name: /Cricket/ })
      .first()
      .click();
    await expect(page).toHaveURL(/category=cricket/);
    await expect(page.getByRole('heading', { name: 'All events' })).toBeVisible();
    for (const [link, heading] of [
      ['Image credits', 'Image credits'],
      ['Flash sales', 'All events'],
    ] as const) {
      await page.getByRole('contentinfo').getByRole('link', { name: link }).click();
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    }
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { name: /isn't on the programme/ })).toBeVisible();
  });

  test('discovery filters, search, sort and clear work and stay in the URL', async ({ page }) => {
    await page.goto('/events');
    await expect(page.getByText(/12 events found/)).toBeVisible();
    await page.getByRole('radio', { name: 'Comedy' }).click();
    await expect(page.getByRole('radio', { name: 'Comedy' })).toBeChecked();
    await expect(page).toHaveURL(/category=comedy/);
    await expect(page.getByText(/2 events found/)).toBeVisible();
    await page.getByRole('radio', { name: 'Mumbai' }).click();
    await expect(page.getByRole('radio', { name: 'Mumbai' })).toBeChecked();
    await expect(page.getByRole('button', { name: 'Remove filter Mumbai' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(page.getByText(/12 events found/)).toBeVisible();

    await page.getByRole('combobox', { name: 'Sort events by' }).click();
    await page.getByRole('option', { name: 'Price: low to high' }).click();
    await expect(page).toHaveURL(/sort=price_asc/);

    await page.getByRole('searchbox', { name: 'Search events' }).first().fill('kathak');
    await page.getByRole('searchbox', { name: 'Search events' }).first().press('Enter');
    await expect(page.getByRole('heading', { name: /Results for “kathak”/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Kathak Confluence' })).toBeVisible();

    await page.goto('/events?q=zzzzzz');
    await expect(page.getByRole('heading', { name: 'No events match' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('link', { name: 'Kathak Confluence' })).toBeVisible();
  });

  test.describe('offline', () => {
    test.use({ allowConsole: [/ERR_FAILED/] });
    test('shows an error with a working retry when the network fails', async ({ page }) => {
      let fail = true;
      await page.route('**/api/events?*', (route) => (fail ? route.abort() : route.fallback()));
      await page.goto('/events');
      await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible({
        timeout: 15_000,
      });
      fail = false;
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByText(/events found/)).toBeVisible();
    });
  });
});

test.describe('booking', () => {
  test('a buyer selects seats, checks out, gets a ticket and cancels', async ({ page }) => {
    await registerUser(page, 'Priya Nair');
    const event = await findEvent(page, 'Hamlet');
    const seats = await freeSeats(page, event.id, 2);
    await page.goto(`/events/${event.slug}`);
    await page
      .getByRole('link', { name: /Book now/ })
      .first()
      .click();
    for (const id of seats) await page.locator(`g[data-seat="${id}"]`).click();
    await expect(page.getByText('2/6')).toBeVisible();
    await page.getByRole('button', { name: /Hold seats & continue/ }).click();

    await expect(page).toHaveURL(/\/checkout\//);
    await expect(page.getByRole('timer')).toContainText(/0[45]:\d\d/);
    await page.getByLabel('Mobile number').fill('12345');
    await page.getByRole('button', { name: /Pay .* and book/ }).click();
    await expect(page.getByText('Enter a valid 10-digit Indian mobile number')).toBeVisible();
    await page.getByLabel('Mobile number').fill('9876543210');
    await page.getByRole('radio', { name: /Card \(demo\)/ }).check();
    await page.getByRole('button', { name: /Pay .* and book/ }).click();

    await expect(page.getByRole('heading', { name: "You're going!" })).toBeVisible();
    const reference =
      (await page
        .getByText(/^HF[0-9A-Z]{8}$/)
        .first()
        .textContent()) ?? '';
    await expect(page.getByRole('img', { name: `QR code for ticket ${reference}` })).toBeVisible();
    await expect(page.getByText('Sent')).toBeVisible({ timeout: 15_000 });

    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: /Download ticket/ }).click();
    expect((await download).suggestedFilename()).toBe(`houseful-${reference}.pdf`);

    await page.getByRole('link', { name: 'My tickets' }).last().click();
    await expect(page.getByRole('link', { name: 'Hamlet, Retold' })).toBeVisible();
    await page.getByRole('link', { name: `View booking ${reference}` }).click();
    await page.getByRole('button', { name: 'Cancel booking' }).click();
    await expect(page.getByRole('dialog', { name: 'Cancel this booking?' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel booking' }).click();
    await expect(page.getByText('Not valid for entry')).toBeVisible();

    await page.goto('/account?tab=cancelled');
    await expect(page.getByText(reference)).toBeVisible();
  });

  test('two buyers race for the same seat: only one can hold it', async ({ browser }) => {
    const [ctxA, ctxB] = [await browser.newContext(), await browser.newContext()];
    const [a, b] = [await ctxA.newPage(), await ctxB.newPage()];
    await registerUser(a, 'Buyer A');
    await registerUser(b, 'Buyer B');
    const event = await findEvent(a, 'Indie Jam');
    const [seat] = await freeSeats(a, event.id, 1);
    for (const p of [a, b]) {
      await p.goto(`/events/${event.slug}/seats`);
      await p.locator(`g[data-seat="${seat}"]`).click();
    }
    await a.getByRole('button', { name: /Hold seat & continue/ }).click();
    await expect(a).toHaveURL(/\/checkout\//);

    await b.getByRole('button', { name: /Hold seat & continue/ }).click();
    await expect(b.getByText(/just taken/).first()).toBeVisible();
    await expect(b.locator(`g[data-seat="${seat}"]`)).toHaveAttribute('aria-disabled', 'true');
    await ctxA.close();
    await ctxB.close();
  });

  test.describe('expired holds', () => {
    test.use({ allowConsole: [/status of 410/] });

    test('checkout explains an expired hold and sends the buyer back to the map', async ({ page }) => {
      await registerUser(page);
      const event = await findEvent(page, 'Kathak');
      const [seat] = await freeSeats(page, event.id, 1);
      await page.goto(`/events/${event.slug}/seats`);
      await page.locator(`g[data-seat="${seat}"]`).click();
      await page.getByRole('button', { name: /Hold seat & continue/ }).click();
      await expect(page).toHaveURL(/\/checkout\//);
      const csrf = (await page.context().cookies()).find((c) => c.name === 'hf_csrf')?.value ?? '';
      const res = await page.request.post('/api/test/expire-holds', {
        data: { eventId: event.id },
        headers: { 'x-csrf-token': csrf },
      });
      test.skip(res.status() === 404, 'test routes are disabled on this deployment');
      await page.reload();
      await expect(page.getByRole('dialog', { name: 'Your seat hold has ended' })).toBeVisible();
      await page.getByRole('link', { name: 'Choose seats again' }).click();
      await expect(page).toHaveURL(/\/seats$/);
    });
  });

  test('the seat map works with the keyboard alone', async ({ page }) => {
    await signIn(page, 'rohan@houseful.example', PASSWORD);
    const event = await findEvent(page, 'Bengaluru Bulls');
    await page.goto(`/events/${event.slug}/seats`);
    await page.locator('g.seat[tabindex="0"]').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(page.locator('g.seat[aria-checked="true"]')).toHaveCount(1);
    await expect(page.getByText('1/6')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByText('0/6')).toBeVisible();
  });
});

test.describe('accounts', () => {
  test.use({ allowConsole: [/status of 401/] });

  test('wrong password, sign in, profile update and sign out', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('asha@houseful.example');
    await page.getByLabel('Password', { exact: true }).fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect');

    const email = await registerUser(page, 'Kabir Shah');
    await page.goto('/account?tab=profile');
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await page.getByLabel('City').fill('Pune');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Profile saved', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: /Account menu/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});

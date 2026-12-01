// Captures the report's UI screenshots from the running Docker stack (http://127.0.0.1:8080).
const { chromium } = require(process.env.PW);
const fs = require('fs');
const OUT = process.argv[2];
const BASE = 'http://127.0.0.1:8080';
const KEY = fs.readFileSync(process.env.HOME + '/Desktop/event-ticket-booking/.env', 'utf8').match(/^LOADTEST_KEY=(.*)$/m)[1];
const shot = (page, name, opts = {}) => page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 86, ...opts });
const settle = async (page) => { await page.waitForLoadState('networkidle'); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600); };

(async () => {
  const browser = await chromium.launch();
  const ctx = (o = {}) => browser.newContext({ baseURL: BASE, extraHTTPHeaders: { 'x-loadtest-key': KEY }, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce', ...o });
  const api = async (page, path) => (await (await page.request.get(path)).json()).data;

  // Buyer journey, desktop
  const c1 = await ctx(); const p = await c1.newPage();
  await p.goto('/'); await settle(p); await shot(p, 'ui-home');
  await p.goto('/events'); await settle(p); await shot(p, 'ui-discover');
  const stadium = (await api(p, '/api/events?q=Monsoons'))[0];
  await p.goto(`/events/${stadium.slug}`); await settle(p); await shot(p, 'ui-event');
  await p.goto('/register');
  await p.getByLabel('Full name').fill('Asha Verma');
  await p.getByLabel('Email').fill(`asha-${Date.now()}@example.com`);
  await p.getByLabel('Password', { exact: true }).fill('report-password-123');
  await p.getByRole('button', { name: 'Create account' }).click();
  await p.getByRole('button', { name: /Account menu/ }).waitFor();
  const [map, avail] = [await api(p, `/api/events/${stadium.id}/seat-map`), await api(p, `/api/events/${stadium.id}/availability`)];
  const taken = new Set([...avail.held, ...avail.booked]);
  const free = map.seats.map((s) => s[0]).filter((id) => !taken.has(id));
  const pick = free.slice(Math.floor(free.length * 0.45), Math.floor(free.length * 0.45) + 2);
  await p.goto(`/events/${stadium.slug}/seats`); await settle(p);
  for (const id of pick) await p.locator(`g[data-seat="${id}"]`).click();
  await p.waitForTimeout(500); await shot(p, 'ui-seats');
  await p.getByRole('button', { name: /Hold seats & continue/ }).click();
  await p.getByRole('timer').waitFor(); await settle(p);
  await p.getByLabel('Mobile number').fill('9876543210');
  await shot(p, 'ui-checkout');
  await p.getByRole('radio', { name: /Card \(demo\)/ }).check();
  await p.getByRole('button', { name: /Pay .* and book/ }).click();
  await p.getByRole('heading', { name: "You're going!" }).waitFor();
  await p.getByText('Sent').waitFor({ timeout: 20000 }).catch(() => {});
  await settle(p); await shot(p, 'ui-ticket');
  await c1.close();

  // Admin
  const c2 = await ctx({ viewport: { width: 1440, height: 1000 } }); const a = await c2.newPage();
  await a.goto('/login');
  await a.getByLabel('Email').fill('admin@houseful.example');
  await a.getByLabel('Password', { exact: true }).fill('houseful-demo-2026');
  await a.getByRole('button', { name: 'Sign in' }).last().click();
  await a.getByRole('button', { name: /Account menu/ }).waitFor();
  await a.goto('/admin'); await settle(a); await shot(a, 'ui-admin');
  await a.goto('/admin/venues/new'); await settle(a);
  await a.getByLabel('Venue name').fill('Riverside Open-Air Theatre').catch(() => {});
  await a.getByLabel('City').fill('Pune').catch(() => {});
  await a.getByLabel('Address').fill('Mula-Mutha riverfront, Pune').catch(() => {});
  await a.waitForTimeout(400); await shot(a, 'ui-venue-builder');
  await a.goto('/monitor'); await settle(a); await a.waitForTimeout(1500); await shot(a, 'ui-monitor');
  await c2.close();

  // Phone and dark theme
  const c3 = await ctx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const m = await c3.newPage();
  await m.goto('/'); await settle(m); await shot(m, 'ui-phone-home');
  await m.goto(`/events/${stadium.slug}/seats`); await settle(m); await shot(m, 'ui-phone-seats');
  await c3.close();
  const c4 = await ctx({ colorScheme: 'dark', viewport: { width: 1100, height: 900 } }); const d = await c4.newPage();
  const theatre = (await api(d, '/api/events?q=Hamlet'))[0];
  await d.goto(`/events/${theatre.slug}/seats`); await settle(d); await shot(d, 'ui-dark');
  await c4.close();
  await browser.close();
  console.log('screenshots done');
})();

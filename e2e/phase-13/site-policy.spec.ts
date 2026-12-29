// The live site's rules (public/_headers), as the preview server sends them too, and the addresses
// that belong to the server and not to the app.
import { expect, test } from '../fixtures';

test.use({ baseURL: process.env.E2E_PROD_URL ?? 'http://localhost:4174' });

test('the page and its workers come with the policy', async ({ page }) => {
  const workers: Promise<string | undefined>[] = [];
  page.on('response', (response) => {
    if (/worker[^/]*\.js$/.test(new URL(response.url()).pathname))
      workers.push(response.headerValue('content-security-policy').then((v) => v ?? undefined));
  });
  const response = await page.goto('/');
  expect(response?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  await expect(page.getByRole('button', { name: 'Menu' }).or(page.locator('main'))).not.toHaveCount(
    0,
  );
  for (const policy of await Promise.all(workers)) expect(policy).toContain("default-src 'self'");
});

test('the service worker answers pages of the app, never /api', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);

  const other = await context.newPage();
  const app = await other.goto('/trash');
  expect(app?.fromServiceWorker()).toBe(true);
  const server = await other.goto('/api/auth/google/callback?state=x&code=y');
  expect(server?.fromServiceWorker()).toBe(false);
});

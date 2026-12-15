import { expect, test } from '@playwright/test';

test('explains when private browsing prevents local storage', async ({ page, browserName }) => {
  test.skip(browserName !== 'webkit');
  await page.goto('/');
  await expect(
    page.getByText(
      "Bookshelf can't store your library in this browser window (private browsing?). Open it in a normal window.",
    ),
  ).toBeVisible();
});

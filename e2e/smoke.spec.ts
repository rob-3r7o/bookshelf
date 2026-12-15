import { expect, test } from '@playwright/test';

test('shows the Bookshelf title', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Bookshelf', { exact: true })).toBeVisible();
});

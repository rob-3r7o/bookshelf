import { expect, test } from './fixtures';

test('shows the Bookshelf title', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Bookshelf', { exact: true })).toBeVisible();
});

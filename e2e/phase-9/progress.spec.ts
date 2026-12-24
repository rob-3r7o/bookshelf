// P9-2: reading progress on a phone and on a desktop, with the keyboard, after a reload.
import { expect, test } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const day = (ago: number) => {
  const d = new Date(Date.now() - ago * 86_400_000);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
};

const BOOKS: BookSpec[] = [
  { id: 1, title: 'The Lantern Keeper', status: 1, pages: 300, started: day(4) },
  {
    id: 2,
    title: 'Maps of Nowhere',
    status: 1,
    pages: 200,
    extra: { bs_progress: `${day(3)}|50` },
  },
];

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('is noted with the keyboard, shown on the list and kept', async ({ page }) => {
      await page.goto('/');
      await restoreLibrary(page, BOOKS);
      await page.goto('/book/1');
      const button = page.getByTestId('update-progress');
      await button.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Reading progress' });
      await expect(dialog.getByLabel('Page you are on')).toBeFocused();
      await page.keyboard.type('150');
      await page.keyboard.press('Enter');
      await expect(dialog).toBeHidden();
      await expect(button).toBeFocused();
      await expect(page.getByTestId('progress-line')).toHaveText('Page 150 of 300 · 50%');
      await expect(page.getByTestId('progress-estimate')).toBeVisible();

      await page.goto('/?list=in-progress');
      const cards = page.getByTestId('book-card');
      await expect(cards.filter({ hasText: 'The Lantern Keeper' })).toContainText(
        'Page 150 of 300 · 50%',
      );
      await expect(cards.filter({ hasText: 'Maps of Nowhere' })).toContainText(
        'Page 50 of 200 · 25%',
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
    });

    test('the last page leads to the rating', async ({ page }) => {
      await page.goto('/');
      await restoreLibrary(page, BOOKS);
      await page.goto('/book/2');
      await page.getByTestId('update-progress').click();
      await page.getByLabel('Page you are on').fill('200');
      await page.getByRole('button', { name: 'Save' }).click();
      const rate = page.getByRole('dialog', { name: 'Rate this book' });
      await expect(rate).toBeVisible();
      await rate.getByRole('button', { name: 'Skip' }).click();
      await expect(page.getByTestId('status-box')).toHaveText('Finished');
      await expect(page.getByTestId('reading-progress')).toHaveCount(0);
    });
  });
}

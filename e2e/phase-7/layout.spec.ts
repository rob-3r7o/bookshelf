// Small things that were visibly out of place on every size of screen.
import { expect, test } from '../fixtures';
import { restoreLibrary } from '../helpers/library';

const book = { id: 1, title: 'The Lantern Keeper', status: 0, finishYear: 2026 };

test('the icons of the book form stand beside the first line of their field', async ({ page }) => {
  await restoreLibrary(page, [book]);
  await page.goto('/book/1/edit');
  await expect(page.getByRole('textbox', { name: 'Enter the title' })).toHaveValue(book.title);
  const offsets = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main .MuiFilledInput-root')].flatMap((root) => {
      const icon = root.querySelector('.MuiInputAdornment-positionStart svg');
      const text = root.querySelector<HTMLElement>('textarea:not([aria-hidden]), input');
      if (!icon || !text) return [];
      const [i, r] = [icon.getBoundingClientRect(), text.getBoundingClientRect()];
      const style = getComputedStyle(text);
      const line = r.top + parseFloat(style.paddingTop) + parseFloat(style.lineHeight) / 2;
      const middle = text.tagName === 'TEXTAREA' ? line : NaN;
      return Number.isNaN(middle) ? [] : [Math.round(i.top + i.height / 2 - middle)];
    }),
  );
  expect(offsets.length).toBeGreaterThan(3);
  for (const offset of offsets) expect(Math.abs(offset), offsets.join()).toBeLessThanOrEqual(3);
});

test('the poster page has one title, a way back and readable dates', async ({ page }) => {
  await restoreLibrary(page, [book]);
  await page.goto('/statistics/year/2026');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('My year in books 2026');
  await expect(page.getByRole('listitem').filter({ hasText: book.title })).toContainText(
    /[A-Z][a-z]+ \d+, 2026$/,
  );
  // Opened directly: back leads to the statistics of that year.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/statistics\?year=2026$/);
});

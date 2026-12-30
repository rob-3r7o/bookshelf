// A list by genre: sections with a book under each of its genres, the filter, and what is chosen,
// focused and scrolled to when a book is there more than once (plans/genres.md, step 3).
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';
import { startSelecting } from '../helpers/select';

const cards = (page: Page) => page.getByTestId('book-card');
const headings = (page: Page) => page.getByTestId('section-heading');
const book = (id: number, title: string, genres: string[], more: Partial<BookSpec> = {}) => ({
  id,
  title,
  status: 0,
  finishYear: 2000 + id,
  ...more,
  extra: genres.length > 0 ? { bs_genres: JSON.stringify([...genres].sort()) } : {},
});
const four = [
  book(1, 'Alpha', ['g:fantasy', 'c:Space opera']),
  book(2, 'Beta', ['g:fantasy'], { cover: 1 }),
  book(3, 'Gamma', ['g:horror']),
  book(4, 'Delta', []),
];

async function openSheet(page: Page) {
  if ((page.viewportSize()?.width ?? 0) < 600) {
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Sort / filter' }).click();
  } else await page.getByRole('button', { name: 'Sort / filter' }).click();
  return page.getByRole('dialog', { name: 'Sort / filter' });
}
async function group(page: Page) {
  const sheet = await openSheet(page);
  await sheet.getByRole('switch', { name: 'Group by genre' }).check();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
}
const noSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('a list in sections: each book under each genre, filtered, closed, kept', async ({
      page,
    }) => {
      await restoreLibrary(page, four);
      await page.goto('/');
      await expect(cards(page)).toHaveCount(4);
      await group(page);
      await expect(headings(page)).toHaveText(['Fantasy2', 'Horror1', 'Space opera1', 'No genre1']);
      await expect(cards(page)).toHaveCount(5);
      // Newest first in each section, as in the list.
      await expect(cards(page).getByRole('heading')).toHaveText([
        'Beta',
        'Alpha',
        'Gamma',
        'Alpha',
        'Delta',
      ]);
      await expect(page.getByTestId('number-of-books')).toHaveText('4');
      expect(await noSideways(page)).toBe(true);

      // Closed, and still so after a book was open.
      await headings(page).first().click();
      await expect(cards(page)).toHaveCount(3);
      await cards(page).getByRole('link', { name: 'Gamma' }).click();
      await expect(page).toHaveURL(/\/book\/3$/);
      await page.goBack();
      await expect(headings(page).first()).toHaveAttribute('aria-expanded', 'false');
      await expect(cards(page)).toHaveCount(3);
      await headings(page).first().click();

      const sheet = await openSheet(page);
      await sheet.getByRole('button', { name: 'Space opera' }).click();
      await sheet.getByRole('button', { name: 'No genre' }).click();
      await page.keyboard.press('Escape');
      await expect(headings(page)).toHaveText(['Space opera1', 'No genre1']);

      // Both are there after the app was opened again.
      await page.reload();
      await expect(headings(page)).toHaveText(['Space opera1', 'No genre1']);
      await page.getByTestId('filters-active').getByRole('button').click();
      await expect(headings(page)).toHaveCount(4);
    });

    test('choosing books that stand in several sections', async ({ page }) => {
      await restoreLibrary(page, four);
      await page.goto('/');
      await group(page);
      await startSelecting(page);
      await cards(page).getByRole('link', { name: 'Alpha' }).last().click();
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
      await expect(page.locator('[data-testid=book-card][data-selected=true]')).toHaveCount(2);
      await page.keyboard.press('ControlOrMeta+a');
      await expect(page.getByTestId('selection-count')).toHaveText('4 selected');
    });
  });
}

for (const display of ['List', 'Grid'] as const)
  test(`${display}: a long library in sections by keyboard, and back to the same card`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const names = ['g:crime', 'g:fantasy', 'g:horror', 'c:Zines'];
    await restoreLibrary(
      page,
      Array.from({ length: 400 }, (_, i) =>
        book(i + 1, `Book ${i + 1}`, [names[i % 4]!, names[(i + 1) % 4]!]),
      ),
    );
    if (display === 'Grid') {
      await page.goto('/display');
      await page.getByRole('radio', { name: 'Grid', exact: true }).check();
    }
    await page.goto('/');
    await group(page);
    await expect(headings(page).first()).toHaveText('Crime and thrillers200');
    // Only what is near the screen is drawn.
    expect(await cards(page).count()).toBeLessThan(120);

    const place = () =>
      page.evaluate(() => (document.activeElement as HTMLElement).dataset.place ?? null);
    await headings(page).first().focus();
    await page.keyboard.press('End');
    await expect.poll(place).toMatch(/^\["c:zines",\d+\]$/);
    const last = await place();
    const link = page.locator(`[data-place='${last}']`);
    await expect(link).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/book\/\d+$/);
    await page.goBack();
    // Not to the other card of the same book.
    await expect.poll(place).toBe(last);
    await expect(link).toBeInViewport();

    // The book is deleted on its page: the list is where it was, on what is there now.
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/book\/\d+$/);
    await page.getByTestId('book-menu-button').click();
    await page.getByRole('menuitem', { name: 'Delete book', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Yes' }).click();
    await expect(page).toHaveURL(/\/$|list=/);
    await expect.poll(place).toMatch(/^\["c:zines",\d+\]$/);
    expect(await place()).not.toBe(last);

    await page.keyboard.press('Home');
    await expect(headings(page).first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(headings(page).first()).toHaveAttribute('aria-expanded', 'false');
    await expect(headings(page).first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(headings(page).nth(1)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(headings(page).nth(1)).toHaveAttribute('aria-expanded', 'false');
    // No two rows on top of each other.
    const rows = await page.locator('[data-index]').evaluateAll((all) =>
      all
        .map((row) => row.getBoundingClientRect())
        .sort((a, b) => a.top - b.top)
        .map(({ top, bottom }) => [top, bottom]),
    );
    for (const [i, row] of rows.entries())
      if (i > 0) expect(row[0]!).toBeGreaterThanOrEqual(rows[i - 1]![1]! - 1);
  });

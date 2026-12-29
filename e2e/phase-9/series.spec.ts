// P9-3: a series from the form, its page, the list of all series, and the bulk change.
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';
import { startSelecting } from '../helpers/select';

const saga = (id: number, title: string, status: number, n: number): BookSpec => ({
  id,
  title,
  status,
  extra: { bs_series: 'The Harbour Cycle', bs_series_number: n },
});
const BOOKS: BookSpec[] = [
  saga(1, 'Low Tide', 0, 1),
  saga(2, 'High Water', 2, 2),
  saga(3, 'The Breakwater', 2, 2.5),
  { id: 4, title: 'Paper Tides', status: 2 },
  { id: 5, title: 'Small Hours', status: 2 },
];
const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });
    test.beforeEach(async ({ page }) => {
      await page.goto('/');
      await restoreLibrary(page, BOOKS);
    });

    test('is found from the menu, says what is next and opens in order', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Series' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Series' })).toBeVisible();
      const card = page.getByTestId('series-card');
      await expect(card).toHaveCount(1);
      await expect(card).toContainText('1 of 3 finished');
      await expect(card.getByTestId('series-next')).toHaveText('Next: High Water');
      expect(await noSideScroll(page)).toBe(true);

      await card.getByRole('link', { name: 'The Harbour Cycle' }).click();
      await expect(page).toHaveURL(/\/similar\/series\/The%20Harbour%20Cycle$/);
      await expect(page.getByTestId('book-card').getByRole('heading')).toHaveText([
        'Low Tide',
        'High Water',
        'The Breakwater',
      ]);
      await page.getByTestId('series-next').click();
      await expect(page).toHaveURL(/\/book\/2$/);
      await expect(page.getByTestId('series-link')).toHaveText('The Harbour Cycle #2');
    });

    test('a book joins it in the form, with a suggestion', async ({ page }) => {
      await page.goto('/book/4/edit');
      const series = page.getByLabel('Series', { exact: true });
      await series.pressSequentially('harb');
      await page.getByRole('option', { name: 'The Harbour Cycle' }).click();
      await page.getByLabel('Number in the series').fill('3');
      await page.getByTestId('save-button').click();
      await expect(page.getByTestId('series-link')).toHaveText('The Harbour Cycle #3');
      // Cleared again, the number goes with it.
      await page.goto('/book/4/edit');
      await series.fill('');
      await page.getByTestId('save-button').click();
      await expect(page.getByTestId('book-status-detail')).toBeVisible();
      await expect(page.getByTestId('series-link')).toHaveCount(0);
    });

    test('several books get one at once', async ({ page }) => {
      await page.goto('/?list=for-later');
      await startSelecting(page);
      for (const title of ['Paper Tides', 'Small Hours'])
        await page.getByRole('checkbox', { name: `Select ${title}` }).click();
      const action = page.getByTestId('bulk-series');
      if (viewport.width < 600) {
        await page.getByTestId('bulk-speed-dial').getByRole('button', { name: 'Selected' }).click();
        // On its label, as slowly as with a mouse: the menu stays open until the button is let go.
        await action.getByText('Change series').click({ delay: 120 });
      } else {
        await action.click();
      }
      const dialog = page.getByRole('dialog', { name: 'Change series' });
      // The name of the field moves up onto its border: there is room for it.
      const name = dialog.locator('label');
      await expect(name).toHaveAttribute('data-shrink', 'true');
      expect(
        await name.evaluate(async (label) => {
          await Promise.all(label.getAnimations().map((move) => move.finished));
          const body = label.closest('form')!.parentElement!;
          return label.getBoundingClientRect().top - body.getBoundingClientRect().top;
        }),
      ).toBeGreaterThanOrEqual(-1); // of its line, which is taller than its letters
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(dialog).toContainText('Series cannot be empty');
      await dialog.getByLabel('Enter series').fill('Night Shelf');
      await page.keyboard.press('Enter');
      await expect(dialog).toBeHidden();
      await page.goto('/series');
      await expect(page.getByTestId('series-card').getByRole('heading')).toHaveText([
        'Night Shelf',
        'The Harbour Cycle',
      ]);
    });
  });
}

// Two apps on one screen, and a small phone held sideways: the menu of the selection would not fit.
for (const [width, height] of [
  [360, 400],
  [568, 320],
] as const)
  test(`${width}x${height}: a low window has the actions of the selection in the top bar`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await restoreLibrary(page, BOOKS);
    await page.goto('/?list=for-later');
    await startSelecting(page);
    await page.getByRole('checkbox', { name: 'Select Paper Tides' }).click();
    await expect(page.getByTestId('bulk-speed-dial')).toHaveCount(0);
    for (const action of ['format', 'publisher', 'author', 'series', 'delete']) {
      await expect(page.getByTestId(`bulk-${action}`)).toBeInViewport({ ratio: 1 });
    }
    await page.getByTestId('bulk-delete').click();
    await expect(page.getByTestId('bulk-delete-dialog')).toBeVisible();
  });

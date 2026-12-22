import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary, backupOf, type BookSpec } from '../helpers/library';

const long = 'LongStatisticsTitle'.repeat(12);
const original: BookSpec[] = [
  { id: 1, title: long, author: long, status: 0, finishYear: 2030, pages: 120 },
  { id: 2, title: 'Undated book', status: 0, pages: 200 },
  { id: 3, title: 'In progress', status: 1 },
  { id: 4, title: 'For later', status: 2 },
  { id: 5, title: 'Unfinished', status: 3 },
];

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

async function noOverflow(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    )
    .toBe(true);
}

async function restoreWhileMounted(page: Page, books: BookSpec[]) {
  await page.evaluate(([name, base64]) => window.__bookshelf!.restoreFileBase64(name, base64), [
    'statistics.backup',
    backupOf(books).toString('base64'),
  ] as const);
}

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
});

for (const viewport of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`statistics ${viewport.width}px`, () => {
    test.use({ viewport });

    test('All, year, keyboard record navigation, history and reload', async ({ page }) => {
      await restoreLibrary(page, original);
      await page.goto('/statistics?year=all');
      await expect(page.getByRole('heading', { name: 'All books by status' })).toBeVisible();
      await expect(
        page.getByText('Finished books', { exact: true }).last().locator('..'),
      ).toContainText('2');
      await expect(
        page.getByText('Unfinished', { exact: true }).last().locator('..'),
      ).toContainText('1');
      await noOverflow(page);
      const year = page.getByRole('combobox', { name: 'Statistics year' });
      await tabTo(page, year);
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('option', { name: 'All', exact: true })).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('option', { name: '2030' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/year=2030/);
      await expect(year).toBeFocused();
      await expect(page.getByText('There are no finished readings for this year.')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'All books by status' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Show monthly data table' })).toHaveCount(2);
      await noOverflow(page);
      const record = page.getByRole('link', { name: new RegExp(long.slice(0, 20)) }).first();
      await tabTo(page, record);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/book\/1$/);
      await expect(page.getByTestId('book-screen')).toBeVisible();
      await tabTo(page, page.getByRole('button', { name: 'Back', exact: true }));
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/year=2030/);
      await expect(year).toHaveText('2030');
      await page.goBack();
      await expect(page).toHaveURL(/year=all/);
      await expect(year).toHaveText('All');
      await page.goForward();
      await expect(page).toHaveURL(/year=2030/);
      await expect(year).toHaveText('2030');
      await page.reload();
      await expect(year).toHaveText('2030');
      await noOverflow(page);
    });

    test('restore updates winner and removes an unavailable year', async ({ page }) => {
      await restoreLibrary(page, original);
      await page.goto('/statistics?year=2030');
      await expect(
        page.getByRole('link', { name: new RegExp(long.slice(0, 20)) }).first(),
      ).toBeVisible();
      await restoreWhileMounted(page, [{ id: 2, title: 'Undated book', status: 0, pages: 200 }]);
      await expect(page).toHaveURL(/year=all/);
      await expect(page.getByRole('link', { name: new RegExp(long.slice(0, 20)) })).toHaveCount(0);
      await expect(
        page.getByText('That statistics year is unavailable. Showing all years.'),
      ).toBeVisible();
      await noOverflow(page);
    });

    test('empty library, challenge-only year and malformed URL', async ({ page }) => {
      await restoreLibrary(page, []);
      await page.goto('/statistics?year=2026');
      await expect(page.getByText('There are no finished readings for this year.')).toBeVisible();
      await expect(page.getByText('Finished books challenge: 0 of 3')).toBeVisible();
      await noOverflow(page);
      await page.goto('/statistics?year=wat');
      await expect(page).toHaveURL(/year=all/);
      await expect(page.getByRole('heading', { name: 'All books by status' })).toBeVisible();
      await noOverflow(page);
    });
  });
}

test('mounted statistics follows a page edit and soft delete', async ({ page }) => {
  await restoreLibrary(page, original);
  await page.goto('/statistics?year=2030');
  const pages = page.getByRole('heading', { name: 'Finished pages', exact: true }).locator('..');
  await expect(pages).toContainText('120');
  await page.evaluate(async () => {
    await window.__bookshelf!.db.exec('UPDATE booksTable SET pages = 500 WHERE id = 1');
    window.__bookshelf!.library.events.emit({ kind: 'books', ids: [1] });
  });
  await expect(pages).toContainText('500');
  await page.evaluate(async () => {
    await window.__bookshelf!.db.exec('UPDATE booksTable SET deleted = 1 WHERE id = 1');
    window.__bookshelf!.library.events.emit({ kind: 'books', ids: [1] });
  });
  await expect(page).toHaveURL(/year=all/);
  await expect(page.getByRole('link', { name: new RegExp(long.slice(0, 20)) })).toHaveCount(0);
});

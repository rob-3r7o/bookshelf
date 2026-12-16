// P2-13 acceptance: contract 3 loads and events seen through the UI. A write that happens behind
// the screen's back (SQL plus the library event the Repository would emit) reaches every open
// screen without a reload, an unrelated event leaves a screen alone, and a draft is never
// overwritten by an event. Synthetic data only.
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const BOOKS: BookSpec[] = [
  { id: 1, title: 'Alpha', status: 0, finishYear: 2024 },
  { id: 2, title: 'Beta', status: 0, finishYear: 2023 },
  { id: 3, title: 'Gamma', status: 1 },
];

/** An outside write: the SQL, then the event the Repository emits after a commit. */
async function outsideWrite(page: Page, sql: string, ids?: number[]) {
  await page.evaluate(
    async ([statement, touched]) => {
      const hooks = window.__bookshelf!;
      await hooks.db.exec(statement);
      hooks.library.events.emit({
        kind: 'books',
        ...(touched ? { ids: touched } : {}),
      });
    },
    [sql, ids ?? null] as const,
  );
}

const titles = (page: Page) => page.locator('[data-testid=book-card] h3').allTextContents();

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await restoreLibrary(page, BOOKS);
      await expect(page.getByTestId('book-card').first()).toBeVisible();
    });

    test('the list follows an outside edit, a soft delete and a restore', async ({ page }) => {
      await expect.poll(() => titles(page)).toEqual(['Alpha', 'Beta']);
      await outsideWrite(page, "UPDATE booksTable SET title = 'Alpha 2' WHERE id = 1", [1]);
      await expect.poll(() => titles(page)).toEqual(['Alpha 2', 'Beta']);
      await outsideWrite(page, 'UPDATE booksTable SET deleted = 1 WHERE id = 2', [2]);
      await expect.poll(() => titles(page)).toEqual(['Alpha 2']);
      await page.goto('/trash');
      await expect(page.getByRole('link', { name: 'Beta', exact: true })).toBeVisible();
      await outsideWrite(page, 'UPDATE booksTable SET deleted = 0 WHERE id = 2', [2]);
      await expect(page.getByRole('link', { name: 'Beta', exact: true })).toHaveCount(0);
      await expect(page.getByTestId('route-trash')).toBeVisible();
    });

    test('selected books that disappear leave the selection', async ({ page }) => {
      await page
        .locator('[data-book-link]')
        .nth(0)
        .click({ modifiers: ['Control'] });
      await page
        .locator('[data-book-link]')
        .nth(1)
        .click({ modifiers: ['Control'] });
      await expect(page.getByTestId('selection-count')).toHaveText('2 selected');
      await outsideWrite(page, 'DELETE FROM booksTable WHERE id = 2', [2]);
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
      await outsideWrite(page, 'DELETE FROM booksTable WHERE id = 1', [1]);
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
    });

    test('the book screen shows an outside change, ignores an unrelated event, shows a delete', async ({
      page,
    }) => {
      await page.goto('/book/1');
      const heading = page.getByRole('heading', { level: 1 });
      await expect(page.getByText('Alpha').first()).toBeVisible();
      await outsideWrite(page, "UPDATE booksTable SET title = 'Alpha renamed' WHERE id = 1", [1]);
      await expect(page.getByText('Alpha renamed').first()).toBeVisible();
      // An event about another book: nothing flickers into a loading or error state.
      await outsideWrite(page, "UPDATE booksTable SET title = 'Beta 2' WHERE id = 2", [2]);
      await expect(page.getByText('Alpha renamed').first()).toBeVisible();
      await expect(page.getByTestId('book-not-found')).toHaveCount(0);
      await expect(heading).toBeVisible();
      // Soft deleted elsewhere: the menu now offers Restore.
      await outsideWrite(page, 'UPDATE booksTable SET deleted = 1 WHERE id = 1', [1]);
      await page.getByTestId('book-menu-button').click();
      await expect(page.getByRole('menuitem', { name: 'Restore book' })).toBeVisible();
      await page.keyboard.press('Escape');
      // Gone for good: the not-found state.
      await outsideWrite(page, 'DELETE FROM booksTable WHERE id = 1', [1]);
      await expect(page.getByTestId('book-not-found')).toBeVisible();
    });

    test('a global event (like a restore) refreshes every screen', async ({ page }) => {
      await page.goto('/book/2');
      await expect(page.getByText('Beta').first()).toBeVisible();
      await outsideWrite(page, "UPDATE booksTable SET title = 'Beta global' WHERE id = 2");
      await expect(page.getByText('Beta global').first()).toBeVisible();
      await page.goto('/?list=read');
      await expect.poll(() => titles(page)).toContain('Beta global');
    });

    test('events never overwrite a draft; the save then reports the conflict', async ({ page }) => {
      await page.goto('/book/1/edit');
      const title = page.getByRole('textbox', { name: 'Enter the title' });
      await expect(title).toHaveValue('Alpha');
      await title.fill('My draft');
      await outsideWrite(page, "UPDATE booksTable SET notes = 'moved' WHERE id = 1", [1]);
      await outsideWrite(page, "UPDATE booksTable SET notes = 'moved again' WHERE id = 1");
      await expect(title).toHaveValue('My draft');
      await page.getByTestId('save-button').click();
      const dialog = page.getByRole('dialog', { name: 'This book was changed meanwhile' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Reload book' }).click();
      await expect(title).toHaveValue('Alpha');
      await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveValue('moved again');
    });

    test('an unrelated event does not conflict the save of an untouched book', async ({ page }) => {
      await page.goto('/book/1/edit');
      const title = page.getByRole('textbox', { name: 'Enter the title' });
      await title.fill('Alpha saved');
      await outsideWrite(page, "UPDATE booksTable SET notes = 'other book' WHERE id = 3", [3]);
      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/1$/);
      await expect(page.getByText('Alpha saved').first()).toBeVisible();
    });
  });
}

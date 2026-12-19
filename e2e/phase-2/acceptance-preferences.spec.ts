// P2-13 acceptance: preferences (contract 5) survive a reload and every bad-storage case leaves
// a working app: display settings, sort and filter per list, the list order, the default format
// and default tags used by the new-book form, malformed values and blocked storage.
// Synthetic data only.
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const BOOKS: BookSpec[] = [
  { id: 1, title: 'Alpha', status: 0, finishYear: 2024, pages: 300, favourite: true },
  { id: 2, title: 'Beta', status: 0, finishYear: 2023, pages: 100 },
  { id: 3, title: 'Gamma', status: 0, finishYear: 2022, pages: 200 },
  { id: 4, title: 'Delta', status: 1 },
  { id: 5, title: 'Epsilon', status: 2 },
];

const key = (store: string) => `bookshelf:pref:v1:${store}`;
const titles = (page: Page) => page.locator('[data-testid=book-card] h3').allTextContents();
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;

async function setStored(page: Page, entries: Record<string, string>) {
  await page.evaluate((e) => {
    for (const [k, v] of Object.entries(e)) localStorage.setItem(k, v);
  }, entries);
}
async function reload(page: Page) {
  await page.reload();
  await expect(page.getByTestId('book-count')).toBeVisible();
}
async function openSheet(page: Page) {
  if (isPhone(page)) {
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Sort / filter' }).click();
  } else {
    await page.getByRole('button', { name: 'Sort / filter' }).click();
  }
  const sheet = page.getByRole('dialog', { name: 'Sort / filter' });
  await expect(sheet).toBeVisible();
  return sheet;
}

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await restoreLibrary(page, BOOKS);
      await expect(page.getByTestId('book-card').first()).toBeVisible();
    });

    test('display settings, sort and filters are the same after a reload', async ({ page }) => {
      // Sort the Finished list by title, descending, favourites only.
      await page.goto('/');
      const sheet = await openSheet(page);
      await sheet.getByRole('combobox', { name: 'Sort by' }).click();
      await page.getByRole('option', { name: 'Title', exact: true }).click();
      const direction = sheet.getByRole('button', { name: /Sort direction/ });
      if ((await direction.getAttribute('aria-label'))?.includes('Ascending'))
        await direction.click();
      await expect.poll(() => titles(page)).toEqual(['Gamma', 'Beta', 'Alpha']);
      await sheet.getByRole('switch', { name: 'Only favourite' }).check();
      await expect.poll(() => titles(page)).toEqual(['Alpha']);
      await page.keyboard.press('Escape');

      // Display: detailed grid, size 4, no count, title over cover off.
      await page.goto('/display');
      await page.getByRole('radio', { name: 'Detailed grid' }).check();
      await page.getByRole('slider', { name: /Grid size/ }).focus();
      await page.keyboard.press('End');
      await expect(page.getByTestId('grid-size-value')).toHaveText('(4)');
      await page.getByRole('switch', { name: 'Show title over cover' }).uncheck();
      await page.getByRole('switch', { name: 'Show number of books on top of the list' }).uncheck();

      await page.goto('/');
      await reload(page);
      // Detailed grid without the title over the cover: one card (the favourite), no count.
      await expect(page.getByTestId('book-card')).toHaveCount(1);
      await expect(page.getByTestId('number-of-books')).toHaveCount(0);
      const again = await openSheet(page);
      await expect(again.getByRole('combobox', { name: 'Sort by' })).toHaveText('Title');
      await expect(again.getByRole('switch', { name: 'Only favourite' })).toBeChecked();
      await page.keyboard.press('Escape');
      await page.goto('/display');
      await expect(page.getByRole('radio', { name: 'Detailed grid' })).toBeChecked();
      await expect(page.getByTestId('grid-size-value')).toHaveText('(4)');
      await expect(page.getByRole('switch', { name: 'Show title over cover' })).not.toBeChecked();
      await page.reload();
      await expect(page.getByRole('radio', { name: 'Detailed grid' })).toBeChecked();
      await expect(page.getByTestId('grid-size-value')).toHaveText('(4)');
    });

    test('?list= beats the remembered tab; the tab is not a stored preference', async ({
      page,
    }) => {
      await page.getByRole('tab', { name: 'In progress' }).click();
      await expect.poll(() => titles(page)).toEqual(['Delta']);
      await page.goto('/?list=for-later');
      await expect(page.getByTestId('book-count')).toBeVisible();
      await expect.poll(() => titles(page)).toEqual(['Epsilon']);
    });

    test('a stored list order decides the tab order and the first list', async ({ page }) => {
      await setStored(page, {
        [key('BookListsOrderCubit')]: JSON.stringify({
          book_lists_order: ['forLater', 'read', 'inProgress', 'unfinished'],
        }),
      });
      await reload(page);
      await expect(page.getByRole('tab')).toHaveText([
        'For later',
        'Finished',
        'In progress',
        'Unfinished',
      ]);
      await expect.poll(() => titles(page)).toEqual(['Epsilon']);
    });

    test('the default format and default tags start a new book', async ({ page }) => {
      await setStored(page, {
        [key('DefaultBooksFormatCubit')]: JSON.stringify({ default_books_format: 2 }),
        [key('DefaultBookTagsCubit')]: JSON.stringify({ default_book_tags: ['from-prefs'] }),
      });
      await page.goto('/book/new');
      await expect(page.getByTestId('format-select')).toContainText('E-book');
      await expect(page.getByTestId('tag-chip')).toHaveText(/from-prefs/);
    });

    test('malformed stored values fall back to the defaults and the app works', async ({
      page,
    }) => {
      await setStored(page, {
        [key('DisplayCubit')]: '{not json',
        [key('BookListsOrderCubit')]: JSON.stringify({ book_lists_order: ['read', 'read'] }),
        [key('SortBlocRead')]: JSON.stringify({ sort_type: 99, is_ascending: 'yes' }),
        [key('DefaultBooksFormatCubit')]: JSON.stringify({ default_books_format: 'big' }),
        [key('RatingTypeBloc')]: '42',
      });
      const warnings: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'warning') warnings.push(m.text());
      });
      await reload(page);
      await expect(page.getByRole('tab')).toHaveText([
        'Finished',
        'In progress',
        'For later',
        'Unfinished',
      ]);
      await expect(page.getByTestId('book-card').first()).toBeVisible();
      await expect(page.getByTestId('number-of-books')).toBeVisible(); // display defaults
      await page.goto('/book/new');
      await expect(page.getByTestId('format-select')).toContainText('Paperback');
      expect(warnings.some((w) => /DisplayCubit/.test(w))).toBe(true);
      // The next change is stored again, replacing the bad value.
      await page.goto('/display');
      await page.getByRole('radio', { name: 'Grid', exact: true }).check();
      expect(await page.evaluate((k) => localStorage.getItem(k), key('DisplayCubit'))).toContain(
        'grid',
      );
    });
  });
}

test.describe('storage that cannot be written', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('settings still work for the session and warn once; a reload starts from defaults', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('quota', 'QuotaExceededError');
      };
    });
    const warnings: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'warning') warnings.push(m.text());
    });
    await restoreLibrary(page, BOOKS);
    await expect(page.getByTestId('book-card').first()).toBeVisible();
    await page.goto('/display');
    await page.getByRole('radio', { name: 'Compact list' }).check();
    await page.getByRole('radio', { name: 'Grid', exact: true }).check();
    await expect(page.getByRole('radio', { name: 'Grid', exact: true })).toBeChecked();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByTestId('book-card').first()).toBeVisible();
    expect(warnings.filter((w) => /DisplayCubit/.test(w))).toHaveLength(1);
    await page.reload();
    await expect(page.getByTestId('book-card').first()).toBeVisible();
    await page.goto('/display');
    await expect(page.getByRole('radio', { name: 'List', exact: true })).toBeChecked();
  });

  test('unreadable storage: the app opens with defaults', async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.getItem = () => {
        throw new DOMException('denied', 'SecurityError');
      };
    });
    await restoreLibrary(page, BOOKS);
    await expect(page.getByTestId('book-card').first()).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Finished', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

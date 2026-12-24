// P9-4: quotes from the book screen, their page and its search.
import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const quotes = (...texts: string[]) =>
  JSON.stringify(
    texts.map((text, i) => ({ text, page: i + 1, added: `2026-0${i + 1}-01T00:00:00.000Z` })),
  );
const BOOKS: BookSpec[] = [
  { id: 1, title: 'Low Tide', status: 0 },
  {
    id: 2,
    title: 'Paper Tides',
    status: 1,
    extra: { bs_quotes: quotes('The harbour slept.', 'L’été, encore une fois.') },
  },
];
const openMenu = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Quotes' }).click();
};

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

    test('add with the keyboard, change, delete and undo', async ({ page }) => {
      await page.goto('/book/1');
      const add = page.getByTestId('add-quote');
      await add.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Add quote' });
      const words = dialog.getByLabel('Quote', { exact: true });
      await expect(words).toBeFocused();
      await expect(dialog).toContainText('0 / 5000');
      await page.keyboard.press('Control+Enter');
      await expect(dialog).toContainText('Enter the quote first.');
      await page.keyboard.type('All rivers know the way.');
      await expect(dialog).toContainText('24 / 5000');
      await page.keyboard.press('Tab');
      await page.keyboard.type('p. 42');
      await page.keyboard.press('Enter');
      await expect(dialog).toBeHidden();
      await expect(add).toBeFocused();
      const quote = page.getByTestId('quote');
      await expect(quote).toHaveText('All rivers know the way.Page 42');
      const pencil = quote.getByRole('button', { name: 'Edit quote' });
      await expect(pencil).toHaveAccessibleDescription(/^All rivers know the way\./);

      await pencil.click();
      const edit = page.getByRole('dialog', { name: 'Edit quote' });
      await edit.getByLabel('Quote', { exact: true }).fill('All rivers lie.');
      await edit.getByRole('button', { name: 'Save' }).click();
      await expect(quote).toHaveText('All rivers lie.Page 42');

      await pencil.click();
      await edit.getByRole('button', { name: 'Delete quote' }).click();
      await expect(quote).toHaveCount(0);
      await expect(add).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(quote).toHaveText('All rivers lie.Page 42');
      await expect(pencil).toBeFocused();
      await page.reload();
      await expect(quote).toHaveText('All rivers lie.Page 42');
    });

    test('deleting one of many leaves the page where it is', async ({ page }) => {
      const many = Array.from({ length: 9 }, (_, i) => `Passage ${i + 1}.\n\nOf three lines.`);
      await restoreLibrary(page, [
        { id: 1, title: 'Low Tide', status: 0, extra: { bs_quotes: quotes(...many) } },
      ]);
      await page.goto('/book/1');
      const quote = page.getByTestId('quote');
      const add = page.getByTestId('add-quote');
      const remove = page.getByRole('button', { name: 'Delete quote' });
      await quote.first().getByRole('button').click();
      const place = () => page.evaluate(() => Math.round(window.scrollY));
      const before = await place();
      await remove.click();
      await expect(quote).toHaveCount(8);
      await expect(add).toBeFocused();
      expect(await place()).toBe(before);

      // With the keyboard the page goes along: the focus has to be seen.
      await quote.first().getByRole('button').click();
      await remove.press('Enter');
      await expect(quote).toHaveCount(7);
      await expect(add).toBeFocused();
      await expect(add).toBeInViewport();
    });

    test('what was typed is not lost by closing or going back', async ({ page }) => {
      await page.goto('/');
      await page.goto('/book/1');
      await page.getByTestId('add-quote').click();
      const dialog = page.getByRole('dialog', { name: 'Add quote' });
      await dialog.getByLabel('Quote', { exact: true }).fill('A long passage');
      const question = page.getByRole('dialog', { name: 'Discard changes?' });
      await page.keyboard.press('Escape');
      await expect(question).toBeVisible();
      await question.getByRole('button', { name: 'Keep editing' }).click();
      await expect(dialog.getByLabel('Quote', { exact: true })).toHaveValue('A long passage');
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await question.getByRole('button', { name: 'Discard' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByTestId('quote')).toHaveCount(0);
    });

    test('all of them are on one page, searched without accents', async ({ page }) => {
      await openMenu(page);
      await expect(page.getByRole('heading', { level: 1, name: 'Quotes' })).toBeVisible();
      const quote = page.getByTestId('quote');
      await expect(page.getByTestId('quote-text')).toHaveText([
        'L’été, encore une fois.',
        'The harbour slept.',
      ]);
      const field = page.getByRole('textbox', { name: 'Search in quotes' });
      await field.fill('ete encore');
      await expect(quote).toHaveCount(1);
      await expect(page.getByRole('status').filter({ hasText: 'Quotes: 1' })).toBeVisible();
      await expect(page).toHaveURL(/\?q=ete/);
      await quote.getByRole('link').click();
      await expect(page).toHaveURL(/\/book\/2$/);
      await page.goBack();
      await expect(field).toHaveValue('ete encore');
      await expect(quote).toHaveCount(1);
      await field.fill('zzz');
      await expect(page.getByText('No quotes found.')).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
      // As on the search page of the books.
      await field.press('Escape');
      await expect(field).toHaveValue('');
      await expect(field).toBeFocused();
      await expect(quote).toHaveCount(2);
    });

    test('the place in a long list is kept, and the end of it can be reached with the keyboard', async ({
      page,
    }) => {
      await restoreLibrary(
        page,
        Array.from({ length: 120 }, (_, i) => ({
          id: i + 1,
          title: `Book ${i + 1}`,
          status: 0,
          extra: { bs_quotes: quotes(`Passage ${i + 1}, about the tide.`) },
        })),
      );
      await page.goto('/quotes');
      const quote = page.getByTestId('quote');
      const more = page.getByRole('button', { name: 'Show more' });
      await expect(quote).toHaveCount(50);
      await more.click();
      await expect(quote).toHaveCount(100);
      const link = quote.nth(90).getByRole('link');
      await link.scrollIntoViewIfNeeded();
      const place = () => page.evaluate(() => Math.round(window.scrollY));
      const before = await place();
      await page.waitForTimeout(400); // the visit is noted a moment later
      await link.click();
      await expect(page.getByRole('heading', { level: 1, name: 'Book 91' })).toBeVisible();
      await page.goBack();
      await expect(link).toBeFocused();
      expect(Math.abs((await place()) - before)).toBeLessThanOrEqual(2);
      await page.reload();
      await expect(quote).toHaveCount(100);

      // The last ones: the button goes away, the first that was added takes the focus.
      await more.focus();
      await page.keyboard.press('Enter');
      await expect(quote).toHaveCount(120);
      await expect(more).toHaveCount(0);
      await expect(quote.nth(100).getByRole('link')).toBeFocused();
    });
  });
}

test.describe('while the next page is still loading', () => {
  test.use({ serviceWorkers: 'block' });

  const pages: [string, (page: Page) => Locator][] = [
    ['/quotes', (page) => page.getByRole('textbox', { name: 'Search in quotes' })],
    ['/search', (page) => page.getByTestId('search-input')],
  ];
  for (const [path, field] of pages)
    test(`writing the search of ${path} into the address does not call it off`, async ({
      page,
    }) => {
      await restoreLibrary(page, BOOKS);
      let arrives = () => undefined as void;
      const code = new Promise<void>((resolve) => (arrives = resolve));
      await page.route(/\/assets\/statistics-screen-.*\.js$/, async (route) => {
        await code;
        await route.continue();
      });
      await page.goto(path);
      await field(page).fill('harbour');
      await page.getByRole('link', { name: 'Statistics' }).click();
      await page.waitForTimeout(400);
      arrives();
      await expect(page.getByRole('heading', { level: 1, name: 'Statistics' })).toBeVisible();
      await expect(page).toHaveURL(/\/statistics$/);
    });
});

// P2-13 acceptance: one keyboard-only journey across the screens (no pointer anywhere): add a book,
// favourite it, find it by search, edit it, bulk-delete it from the list, find it in the trash and
// restore it, with focus checked where it should land. Runs at phone and desktop widths.
// Synthetic data only.
import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const BOOKS: BookSpec[] = [
  { id: 1, title: 'Alpha', status: 0, finishYear: 2024 },
  { id: 2, title: 'Beta', status: 1 },
];

/**
 * Presses `key` until the target has focus. Where the sequential focus starts after a navigation
 * differs between browsers, so a `Tab` search that finds nothing is retried backwards (and the
 * other way round), within a bounded number of presses.
 */
async function tabTo(page: Page, target: Locator, key = 'Tab', max = 60) {
  const opposite = key === 'Tab' ? 'Shift+Tab' : key === 'Shift+Tab' ? 'Tab' : null;
  for (const k of opposite ? [key, opposite] : [key]) {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press(k);
      if (await target.evaluate((el) => el === document.activeElement)) return;
    }
  }
  throw new Error(`${key} never reached the target`);
}

const row = (page: Page, title: string) =>
  page.evaluate(
    async (t) =>
      (await window.__bookshelf!.db.select('SELECT * FROM booksTable WHERE title = ?', [t]))[0] ??
      null,
    title,
  );

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    const phone = vp.width < 600;

    test('add, favourite, search, edit, delete in bulk, trash and restore: keyboard only', async ({
      page,
    }) => {
      await restoreLibrary(page, BOOKS);
      await expect(page.getByTestId('book-card').first()).toBeVisible();
      await page.locator('body').focus();

      // 1. n opens the new-book form with the title focused; type, save with Ctrl+Enter.
      await page.keyboard.press('n');
      await expect(page).toHaveURL(/\/book\/new\?status=read$/);
      const title = page.getByRole('textbox', { name: 'Enter the title' });
      await expect(title).toBeFocused();
      await page.keyboard.type('Journey Book');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await expect(page.getByRole('combobox', { name: 'Enter the author' })).toBeFocused();
      await page.keyboard.type('Jo Journey');
      await page.keyboard.press('Control+Enter');
      await expect(page).toHaveURL(/\/book\/\d+$/);
      await expect(
        page
          .getByRole('heading', { level: 1, name: 'Journey Book' })
          .or(page.getByText('Journey Book').first()),
      ).toBeVisible();
      expect(await row(page, 'Journey Book')).toMatchObject({ author: 'Jo Journey', deleted: 0 });

      // 2. Favourite it with Enter on the button.
      const favourite = page.getByRole('button', { name: 'Favourite' });
      await tabTo(page, favourite);
      await page.keyboard.press('Enter');
      await expect(favourite).toHaveAttribute('aria-pressed', 'true');
      expect(await row(page, 'Journey Book')).toMatchObject({ favourite: 1 });

      // 3. Back (a button in the app bar), then / for search, type, Tab to the result, Enter.
      await tabTo(page, page.getByRole('button', { name: 'Back' }), 'Shift+Tab');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByTestId('book-count')).toBeVisible();
      await page.keyboard.press('/');
      await expect(page).toHaveURL(/\/search$/);
      await expect(page.getByRole('textbox', { name: 'Search in your books' })).toBeFocused();
      await page.keyboard.type('journey');
      const result = page.getByRole('link', { name: 'Journey Book', exact: true });
      await expect(result).toBeVisible();
      await tabTo(page, page.locator('[data-book-link]:not([tabindex="-1"])').first());
      await expect(result).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/book\/\d+$/);

      // 4. Menu: Edit book (the first item), change the subtitle, save with Ctrl+Enter.
      const more = page.getByTestId('book-menu-button');
      await tabTo(page, more);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menuitem', { name: 'Edit book' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/edit$/);
      const subtitle = page.getByRole('textbox', { name: 'Enter the subtitle' });
      await tabTo(page, subtitle);
      await page.keyboard.type('edited by keys');
      await page.keyboard.press('Control+Enter');
      await expect(page).toHaveURL(/\/book\/\d+$/);
      expect(await row(page, 'Journey Book')).toMatchObject({ subtitle: 'edited by keys' });

      // 5. Home: the book is in its list; select it with Space, Delete, Tab to Yes, Enter.
      // Back through the search page to the home screen; the book is in the list of its status.
      const status = (await row(page, 'Journey Book'))!.status as number;
      const back = page.getByRole('button', { name: 'Back' });
      await tabTo(page, back, 'Shift+Tab');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/search\?q=journey$/);
      await tabTo(page, back, 'Shift+Tab');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/$/);
      const tabNames = ['Finished', 'In progress', 'For later', 'Unfinished'];
      const wanted = page.getByRole('tab', { name: tabNames[status]!, exact: true });
      if ((await wanted.getAttribute('aria-selected')) !== 'true') {
        await tabTo(page, page.getByRole('tab', { selected: true }));
        for (let i = 0; i < 3 && (await wanted.getAttribute('aria-selected')) !== 'true'; i++) {
          await page.keyboard.press('ArrowRight');
          await page.keyboard.press('Enter');
        }
      }
      await expect(wanted).toHaveAttribute('aria-selected', 'true');
      const card = page.getByRole('link', { name: 'Journey Book', exact: true });
      // One tab stop for the whole list; the arrow keys move between the cards.
      const anyCard = page.locator('[data-book-link]:not([tabindex="-1"])');
      await tabTo(page, anyCard.first());
      for (let i = 0; i < 5; i++) {
        if (await card.evaluate((el) => el === document.activeElement)) break;
        await page.keyboard.press('ArrowDown');
      }
      await expect(card).toBeFocused();
      await page.keyboard.press('Space');
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
      await page.keyboard.press('Delete');
      const confirm = page.getByRole('dialog', { name: 'Delete selected books?' });
      await expect(confirm.getByRole('button', { name: 'No' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(confirm.getByRole('button', { name: 'Yes' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByText('Updated successfully!')).toBeVisible();
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
      expect(await row(page, 'Journey Book')).toMatchObject({ deleted: 1 });

      // 6. To the trash by keys: the overflow menu on phones, the navigation rail on wide screens.
      if (phone) {
        await tabTo(page, page.getByRole('button', { name: 'More actions' }));
        await page.keyboard.press('Enter');
        await tabTo(page, page.getByRole('menuitem', { name: 'Trash' }), 'ArrowDown');
        await page.keyboard.press('Enter');
      } else {
        await tabTo(
          page,
          page
            .getByRole('navigation', { name: 'Main navigation' })
            .getByRole('link', { name: 'Trash' }),
        );
        await page.keyboard.press('Enter');
      }
      await expect(page).toHaveURL(/\/trash$/);
      await expect(page.getByTestId('route-trash')).toBeVisible();
      const trashed = page.getByRole('link', { name: 'Journey Book', exact: true });
      await tabTo(page, page.locator('[data-book-link]:not([tabindex="-1"])').first());
      await expect(trashed).toBeFocused(); // the only deleted book
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/book\/\d+$/);

      // 7. Restore it: menu, Restore book, Yes.
      await tabTo(page, page.getByTestId('book-menu-button'));
      await page.keyboard.press('Enter');
      await tabTo(page, page.getByRole('menuitem', { name: 'Restore book' }), 'ArrowDown');
      await page.keyboard.press('Enter');
      const restore = page.getByRole('dialog', { name: 'Restore this book?' });
      await tabTo(page, restore.getByRole('button', { name: 'Yes' }));
      await page.keyboard.press('Enter');
      await expect.poll(async () => (await row(page, 'Journey Book'))?.deleted).toBe(0);
      await expect(page).toHaveURL(/\/book\/\d+$/);
    });
  });
}

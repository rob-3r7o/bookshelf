// P2-8 acceptance: bulk edit (format, publisher, author, delete) of the selection at phone,
// large-phone and desktop sizes, including selected books that are not visible, validation, the
// Delete key and keyboard-only operation. Synthetic data only.
import { expect, test, type Locator, type Page } from '../fixtures';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const BOOKS: BookSpec[] = [
  { id: 1, title: 'Alpha', status: 0, finishYear: 2024 },
  { id: 2, title: 'Beta', status: 0, finishYear: 2023 },
  { id: 3, title: 'Gamma', status: 0, finishYear: 2022 },
  { id: 4, title: 'Delta', status: 1 },
];

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;
const link = (page: Page, title: string) => page.getByRole('link', { name: title, exact: true });
const selectionCount = (page: Page) => page.getByTestId('selection-count');
const snackbar = (page: Page) => page.getByText('Updated successfully!');

interface Row {
  id: number;
  author: string;
  publisher: string | null;
  book_type: string;
  deleted: number;
}
async function rows(page: Page): Promise<Record<number, Row>> {
  const list = await page.evaluate(() =>
    window.__bookshelf!.db.select(
      'SELECT id, author, publisher, book_type, deleted FROM booksTable ORDER BY id',
    ),
  );
  return Object.fromEntries((list as unknown as Row[]).map((r) => [r.id, r]));
}

/** Starts a bulk action the way a pointer user does on this width. */
async function chooseAction(page: Page, name: string) {
  if (isPhone(page)) {
    await page.getByTestId('bulk-speed-dial').getByRole('button', { name: 'Selected' }).click();
    await page.getByRole('menuitem', { name }).click();
  } else {
    await page.getByRole('button', { name }).click();
  }
}

async function selectBooks(page: Page, ...titles: string[]) {
  for (const title of titles) await link(page, title).click({ modifiers: ['Control'] });
}

async function tabTo(page: Page, target: Locator, key = 'Tab', max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key);
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`${key} never reached the target`);
}

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await restoreLibrary(page, BOOKS);
      await expect(page.getByTestId('book-card').first()).toBeVisible();
    });

    test('change author: applies to the selected books only, clears the selection, reports success', async ({
      page,
    }) => {
      await selectBooks(page, 'Alpha', 'Beta');
      await expect(selectionCount(page)).toHaveText('2 selected');
      await chooseAction(page, 'Change books author');
      const dialog = page.getByRole('dialog', { name: 'Change books author' });
      await dialog.getByRole('textbox', { name: 'Enter the author' }).fill('New Author');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(snackbar(page)).toBeVisible();
      await expect(selectionCount(page)).toHaveCount(0);
      await expect(dialog).toHaveCount(0);
      const after = await rows(page);
      expect([after[1]!.author, after[2]!.author]).toEqual(['New Author', 'New Author']);
      expect([after[3]!.author, after[4]!.author]).toEqual(['Author 3', 'Author 4']);
    });

    test('an empty author or publisher is refused with a message and nothing is written', async ({
      page,
    }) => {
      await selectBooks(page, 'Alpha');
      await chooseAction(page, 'Change books author');
      let dialog = page.getByRole('dialog', { name: 'Change books author' });
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(dialog.getByText('Author cannot be empty')).toBeVisible();
      await dialog.getByRole('textbox').fill('   ');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(dialog.getByText('Author cannot be empty')).toBeVisible();
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toHaveCount(0);

      await chooseAction(page, 'Change books publisher');
      dialog = page.getByRole('dialog', { name: 'Change books publisher' });
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(dialog.getByText('Publisher cannot be empty')).toBeVisible();
      await dialog.getByRole('button', { name: 'Cancel' }).click();

      const after = await rows(page);
      expect(after[1]!.author).toBe('Author 1');
      expect(after[1]!.publisher).toBeNull();
      await expect(selectionCount(page)).toHaveText('1 selected'); // kept
      await expect(snackbar(page)).toHaveCount(0);
    });

    test('change publisher (works on every width)', async ({ page }) => {
      await selectBooks(page, 'Gamma');
      await chooseAction(page, 'Change books publisher');
      const dialog = page.getByRole('dialog', { name: 'Change books publisher' });
      await dialog.getByRole('textbox', { name: 'Enter the publisher' }).fill('Fresh Press');
      await dialog.getByRole('textbox').press('Enter'); // Enter submits
      await expect(snackbar(page)).toBeVisible();
      const after = await rows(page);
      expect(after[3]!.publisher).toBe('Fresh Press');
      expect(after[1]!.publisher).toBeNull();
    });

    test('change format', async ({ page }) => {
      await selectBooks(page, 'Alpha', 'Gamma');
      await chooseAction(page, 'Change books format');
      const dialog = page.getByRole('dialog', { name: 'Change books format' });
      await expect(dialog.getByRole('radio', { name: 'Paperback' })).toBeChecked();
      await dialog.getByRole('radio', { name: 'E-book' }).check();
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(snackbar(page)).toBeVisible();
      const after = await rows(page);
      expect([after[1]!.book_type, after[3]!.book_type, after[2]!.book_type]).toEqual([
        'ebook',
        'ebook',
        'paperback',
      ]);
    });

    test('delete: No keeps the books, Yes moves them to the trash', async ({ page }) => {
      await selectBooks(page, 'Beta');
      await chooseAction(page, 'Delete books');
      const dialog = page.getByRole('dialog', { name: 'Delete selected books?' });
      await dialog.getByRole('button', { name: 'No' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(link(page, 'Beta')).toBeVisible();
      await expect(selectionCount(page)).toHaveText('1 selected');

      await chooseAction(page, 'Delete books');
      await dialog.getByRole('button', { name: 'Yes' }).click();
      await expect(snackbar(page)).toBeVisible();
      await expect(link(page, 'Beta')).toHaveCount(0);
      await expect(selectionCount(page)).toHaveCount(0);
      const after = await rows(page);
      expect(after[2]!.deleted).toBe(1);
      expect(after[1]!.deleted).toBe(0);
    });

    test('books selected in another list are changed too, and the dialog says so', async ({
      page,
    }) => {
      await selectBooks(page, 'Alpha');
      await page.getByRole('tab', { name: 'In progress' }).click();
      await selectBooks(page, 'Delta');
      await expect(selectionCount(page)).toHaveText('2 selected (1 not visible)');
      await chooseAction(page, 'Change books author');
      const dialog = page.getByRole('dialog', { name: 'Change books author' });
      await expect(dialog.getByTestId('bulk-hidden-note')).toContainText(
        '1 selected books that are not visible',
      );
      await dialog.getByRole('textbox').fill('Everyone');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(snackbar(page)).toBeVisible();
      const after = await rows(page);
      expect([after[1]!.author, after[4]!.author]).toEqual(['Everyone', 'Everyone']);
      expect(after[2]!.author).toBe('Author 2');
    });

    test('hidden selected books are deleted too', async ({ page }) => {
      await selectBooks(page, 'Alpha', 'Beta');
      await page.getByRole('tab', { name: 'In progress' }).click();
      await expect(selectionCount(page)).toHaveText('2 selected (2 not visible)');
      await chooseAction(page, 'Delete books');
      const dialog = page.getByRole('dialog', { name: 'Delete selected books?' });
      await expect(dialog.getByTestId('bulk-hidden-note')).toContainText('2 selected books');
      await dialog.getByRole('button', { name: 'Yes' }).click();
      await expect(snackbar(page)).toBeVisible();
      const after = await rows(page);
      expect([after[1]!.deleted, after[2]!.deleted, after[3]!.deleted]).toEqual([1, 1, 0]);
    });

    test('keyboard only: select with Space, Delete opens the confirmation, Tab to Yes, Enter', async ({
      page,
    }) => {
      const first = page.locator('[data-book-link]').first();
      await tabTo(page, first);
      const title = await first.getAttribute('aria-label');
      await page.keyboard.press('Space');
      await expect(selectionCount(page)).toHaveText('1 selected');
      await page.keyboard.press('Delete');
      const dialog = page.getByRole('dialog', { name: 'Delete selected books?' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'No' })).toBeFocused(); // safe default
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: 'Yes' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(snackbar(page)).toBeVisible();
      await expect(link(page, title!)).toHaveCount(0);
      await expect(selectionCount(page)).toHaveCount(0);
      // The keyboard goes on in the list.
      const focused = page.locator('[data-book-link]:focus-visible');
      await expect(focused).toBeInViewport();
      const next = await focused.getAttribute('aria-label');
      await page.keyboard.press('ArrowDown');
      await expect(focused).not.toHaveAttribute('aria-label', next!);
    });

    test('keyboard only: reach a bulk action from the selection, fill the dialog, save', async ({
      page,
    }) => {
      const first = page.locator('[data-book-link]').first();
      await tabTo(page, first);
      await page.keyboard.press('Space');
      await expect(selectionCount(page)).toHaveText('1 selected');
      const id = await first.getAttribute('data-book-link');
      if (isPhone(page)) {
        // Tab forward to the speed dial, open it and move to the action with the arrow keys.
        await tabTo(
          page,
          page.getByTestId('bulk-speed-dial').getByRole('button', { name: 'Selected' }),
        );
        await page.keyboard.press('Enter');
        const author = page.getByRole('menuitem', { name: 'Change books author' });
        for (
          let i = 0;
          i < 6 && !(await author.evaluate((el) => el === document.activeElement));
          i++
        )
          await page.keyboard.press('ArrowUp');
        await expect(author).toBeFocused();
        await page.keyboard.press('Enter');
      } else {
        // Shift+Tab back to the toolbar button.
        await tabTo(page, page.getByRole('button', { name: 'Change books author' }), 'Shift+Tab');
        await page.keyboard.press('Enter');
      }
      const dialog = page.getByRole('dialog', { name: 'Change books author' });
      await expect(dialog.getByRole('textbox')).toBeFocused();
      await page.keyboard.type('Typed Author');
      await page.keyboard.press('Enter');
      await expect(snackbar(page)).toBeVisible();
      const after = await rows(page);
      expect(after[Number(id)]!.author).toBe('Typed Author');
      await expect(selectionCount(page)).toHaveCount(0);
      await expect(page.locator(`[data-book-link="${id}"]:focus-visible`)).toBeInViewport();
    });

    test('in a long list the page stays where it is, and a click leaves no focus ring', async ({
      page,
    }) => {
      const many = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, title: `Book ${i + 1}` }));
      await restoreLibrary(
        page,
        many.map((book) => ({ ...book, status: 0, finishYear: 2024 })),
      );
      const cards = page.getByTestId('book-card');
      await expect(cards.first()).toBeVisible();
      await page.mouse.move(vp.width / 2, vp.height / 2);
      await page.mouse.wheel(0, 1500);
      // Scrolled, and the rows on the way measured.
      let last = -1;
      await expect
        .poll(async () => {
          const before = last;
          last = await page.evaluate(() => Math.round(window.scrollY));
          return last > 1000 && last === before;
        })
        .toBe(true);
      // By its place: a locator would first scroll to the row that is drawn above the screen.
      const middle = await page.locator('[data-book-link]').evaluateAll((links) => {
        const boxes = links.map((link) => link.getBoundingClientRect());
        const box = boxes.find(({ top }) => top > window.innerHeight / 3)!;
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      });
      await page.keyboard.down('Control');
      await page.mouse.click(middle.x, middle.y);
      await page.keyboard.up('Control');
      await expect(selectionCount(page)).toHaveText('1 selected');
      await chooseAction(page, 'Delete books');
      // What the user sees: how far down the book before it is.
      const chosen = page.getByTestId('book-card').filter({ has: page.locator(':checked') });
      const above = await chosen.evaluate((card) => {
        const links = [...document.querySelectorAll('[data-book-link]')];
        const index = links.findIndex((link) => card.contains(link));
        return links[index - 1]!.getAttribute('data-book-link');
      });
      const place = () =>
        page
          .locator(`[data-book-link="${above}"]`)
          .evaluate((link) => Math.round(link.getBoundingClientRect().top));
      const before = await place();
      const dialog = page.getByRole('dialog', { name: 'Delete selected books?' });
      await dialog.getByRole('button', { name: 'Yes' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('[data-book-link]:focus')).toBeInViewport();
      await expect(page.locator('[data-book-link]:focus-visible')).toHaveCount(0);
      expect(await place()).toBe(before);
    });

    test('no horizontal scroll with a dialog open', async ({ page }) => {
      await selectBooks(page, 'Alpha');
      await chooseAction(page, 'Change books format');
      await expect(page.getByRole('dialog', { name: 'Change books format' })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}

// What syncing does to a book under the open dialog (src/resources/still-as-shown.ts).
for (const [name, viewport, font] of [
  ['small phone, text at 200 %', { width: 320, height: 640 }, '32px'],
  ['desktop', { width: 1440, height: 900 }, '16px'],
] as const)
  test(`changed meanwhile: said, nothing written, and what was typed stays (${name})`, async ({
    page,
  }, info) => {
    await page.setViewportSize(viewport);
    await restoreLibrary(page, BOOKS);
    await selectBooks(page, 'Alpha', 'Beta');
    await chooseAction(page, 'Change books author');
    const dialog = page.getByRole('dialog', { name: 'Change books author' });
    const field = dialog.getByRole('textbox', { name: 'Enter the author' });
    await field.fill('Mine');
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), font);
    await page.evaluate(() =>
      window.__bookshelf!.db.batch([
        { sql: "UPDATE booksTable SET author = 'From afar' WHERE title = 'Beta'" },
      ]),
    );
    const before = await rows(page);
    await field.press('Enter');
    await expect(dialog.getByRole('alert')).toContainText(/^Meanwhile 1 of these books.*Beta/);
    await expect(field).toHaveValue('Mine');
    expect(await rows(page)).toEqual(before);
    expect(await layoutProblems(page)).toEqual([]);
    await page.screenshot({ path: info.outputPath('note.png') });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await rows(page)).toMatchObject({ 1: { author: 'Mine' }, 2: { author: 'Mine' } });
  });

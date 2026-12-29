// P2-9 acceptance: the book screen at phone, large-phone and desktop sizes (synthetic data only):
// open from the list, start -> finish with a rating, favourite, delete / restore / delete
// permanently, direct load and reload, not-found, keyboard-only flow, long text, links.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { expect, test, type Page } from '../fixtures';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const COVER = readFileSync(join('tests', 'fixtures', 'perf', 'cover-1.jpg'));
const LONG_WORD = 'Supercalifragilisticexpialidocious'.repeat(3);
const LONG_TEXT = Array.from(
  { length: 40 },
  (_, i) => `Paragraph ${i + 1} ${LONG_WORD} with a long run of ordinary words to fill lines.`,
).join('\n');

// ids: 1 for later, 2 in progress, 3 finished (two readings), 4 long everything, 5 deleted
const BOOKS = [
  {
    id: 1,
    title: 'Planned Book',
    status: 2,
    author: 'Ann Author',
    tags: 'zeta|||||Alpha|||||beta',
  },
  {
    id: 2,
    title: 'Reading Now',
    status: 1,
    author: 'Bob Writer',
    readings: '2026-01-01T00:00:00.000||',
    rating: 20,
  },
  {
    id: 3,
    title: 'Finished Book',
    status: 0,
    author: 'Cy Scribe',
    rating: 35,
    readings:
      '2026-01-01T00:00:00.000|2026-01-09T00:00:00.000|;2025-05-02T00:00:00.000|2025-05-02T00:00:00.000|',
    publisher: 'Open & Co',
    pages: 321,
    isbn: '9780000000002',
    publication_year: 1999,
    description: 'A short description.',
  },
  {
    id: 4,
    title: `Long title ${LONG_WORD}`,
    subtitle: `Long subtitle ${LONG_WORD}`,
    author: `Author ${LONG_WORD}`,
    status: 0,
    rating: 50,
    publisher: `Publisher ${LONG_WORD}`,
    tags: `${LONG_WORD}|||||another tag that is rather long to wrap onto a second line|||||x`,
    description: LONG_TEXT,
    my_review: LONG_TEXT,
    notes: LONG_WORD,
    cover: true,
    blur_hash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj',
    readings: '2026-02-01T00:00:00.000|2026-02-03T00:00:00.000|',
  },
  { id: 5, title: 'Trash Book', status: 0, author: 'Dee Gone', deleted: 1 },
] as const;

type BookSpec = {
  id: number;
  title: string;
  status: number;
  author: string;
  subtitle?: string;
  tags?: string;
  readings?: string;
  rating?: number;
  publisher?: string;
  pages?: number;
  isbn?: string;
  publication_year?: number;
  description?: string;
  my_review?: string;
  notes?: string;
  cover?: boolean;
  blur_hash?: string;
  deleted?: number;
};

function backup(): Buffer {
  const json = (b: BookSpec) => ({
    id: b.id,
    title: b.title,
    subtitle: b.subtitle ?? null,
    author: b.author,
    description: b.description ?? null,
    status: b.status,
    rating: b.rating ?? null,
    favourite: 0,
    deleted: b.deleted ?? 0,
    pages: b.pages ?? null,
    publisher: b.publisher ?? null,
    publication_year: b.publication_year ?? null,
    isbn: b.isbn ?? null,
    olid: null,
    tags: b.tags ?? null,
    my_review: b.my_review ?? null,
    notes: b.notes ?? null,
    blur_hash: b.blur_hash ?? null,
    has_cover: b.cover ? 1 : 0,
    book_type: 'paperback',
    readings: b.readings ?? '',
    date_added: '2026-01-01T09:05:00',
    date_modified: '2026-01-02T10:07:00',
  });
  const books = BOOKS as readonly BookSpec[];
  const files: Record<string, Uint8Array> = {
    'books.backup': strToU8(books.map((b) => JSON.stringify(json(b))).join('@@@@@')),
    'challenges.backup': strToU8(JSON.stringify({ year: 2026, books: 3, pages: null })),
    'info.txt': strToU8('App version: test\nBackup version: 5'),
  };
  for (const b of books) if (b.cover) files[`${b.id}.jpg`] = COVER;
  return Buffer.from(zipSync(files));
}

async function restore(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  await page.evaluate(([n, b64]) => window.__bookshelf!.restoreFileBase64(n, b64), [
    'book-screen.backup',
    backup().toString('base64'),
  ] as const);
}

/** What the library (database) holds for a book. */
async function stored(page: Page, id: number) {
  return page.evaluate(
    async (bookId) =>
      (
        await window.__bookshelf!.db.select(
          'SELECT deleted, favourite, status, rating, readings FROM booksTable WHERE id = ?',
          [bookId],
        )
      )[0] ?? null,
    id,
  );
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Presses Tab until the focused element satisfies `isTarget(element, arg)`. */
async function tabTo<A>(page: Page, isTarget: (el: Element, arg: A) => boolean, arg: A, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (
      await page.evaluate(
        `(${isTarget.toString()})(document.activeElement, ${JSON.stringify(arg)})`,
      )
    )
      return;
  }
  throw new Error('Tab never reached the target');
}
const hasName = (el: Element, label: string) =>
  (el.getAttribute('aria-label') ?? el.textContent ?? '').trim() === label;
const isSlider = (el: Element) => el.getAttribute('role') === 'slider';

const statusBox = (page: Page) => page.getByTestId('status-box');

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await restore(page);
    });

    test('opens a book from the list, with its details', async ({ page }) => {
      await page.goto('/?list=for-later');
      await page.locator('[data-book-link="1"]').click();
      await expect(page).toHaveURL(/\/book\/1$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Planned Book' })).toBeVisible();
      await expect(statusBox(page)).toHaveText('For later');
      await expect(page.getByRole('link', { name: 'Ann Author' })).toHaveAttribute(
        'href',
        '/similar/author/Ann%20Author',
      );
      // Tags sorted like Dart (case-insensitive) and linked.
      await expect(page.getByTestId('tag-chip')).toHaveText(['Alpha', 'beta', 'zeta']);
      await expect(page.getByTestId('tag-chip').first()).toHaveAttribute(
        'href',
        '/similar/tag/Alpha',
      );
      await expect(page.getByTestId('details-card')).toContainText('Paperback');
      await expectNoHorizontalScroll(page);
      await page.getByRole('button', { name: 'Back' }).click();
      await expect(page).toHaveURL(/\/\?list=for-later$/);
    });

    test('shows readings, "Read N times", rating, details and dates', async ({ page }) => {
      await page.goto('/book/3');
      await expect(page.getByTestId('reading')).toHaveText([
        'January 1, 2026 - January 9, 2026 (9 days)',
        'May 2, 2025 - May 2, 2025 (1 day)',
      ]);
      await expect(page.getByTestId('read-x-times')).toHaveText('Read 2 times');
      await expect(page.getByRole('img', { name: '3.5 out of 5' })).toBeVisible();
      await expect(page.getByTestId('details-card')).toContainText('Open & Co');
      await expect(page.getByTestId('details-card')).toContainText('321');
      await expect(page.getByTestId('details-card')).toContainText('9780000000002');
      await expect(page.getByTestId('date-added')).toHaveText('January 1, 2026 9:05');
      await expect(page.getByTestId('date-modified')).toHaveText('January 2, 2026 10:07');
      await page.getByRole('link', { name: 'Open & Co' }).click();
      await expect(page).toHaveURL(/\/similar\/publisher\/Open%20%26%20Co$/);
    });

    test('start, then finish with a rating', async ({ page }) => {
      await page.goto('/book/1');
      await page.getByRole('button', { name: 'Start' }).click();
      await expect(statusBox(page)).toHaveText('In progress');
      await expect(page.getByTestId('reading')).toContainText(/^Started [A-Z][a-z]+ \d+, \d{4}$/);
      expect((await stored(page, 1))?.status).toBe(1);

      await page.getByRole('button', { name: 'Finish' }).click();
      const dialog = page.getByRole('dialog', { name: 'Rate this book' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('slider', { name: 'Your rating' }).press('ArrowRight');
      await dialog.getByRole('textbox', { name: 'Rating out of 5' }).fill('4');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(statusBox(page)).toHaveText('Finished');
      await expect(page.getByRole('img', { name: '4.0 out of 5' })).toBeVisible();
      await expect(page.getByTestId('reading')).toContainText(/\(1 day\)$/);
      expect(await stored(page, 1)).toMatchObject({ status: 0, rating: 40 });
    });

    test('Skip finishes the book and keeps its rating', async ({ page }) => {
      await page.goto('/book/2');
      await page.getByRole('button', { name: 'Finish' }).click();
      await page.getByRole('button', { name: 'Skip' }).click();
      await expect(statusBox(page)).toHaveText('Finished');
      await expect(page.getByRole('img', { name: '2.0 out of 5' })).toBeVisible();
      expect(await stored(page, 2)).toMatchObject({ status: 0, rating: 20 });
    });

    test('Esc in the rating dialog cancels finishing', async ({ page }) => {
      await page.goto('/book/2');
      await page.getByRole('button', { name: 'Finish' }).click();
      await expect(page.getByRole('dialog', { name: 'Rate this book' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Finish' })).toBeFocused();
      expect((await stored(page, 2))?.status).toBe(1);
    });

    test('favourite toggles and is stored', async ({ page }) => {
      await page.goto('/book/3');
      const heart = page.getByRole('button', { name: 'Favourite' });
      await expect(heart).toHaveAttribute('aria-pressed', 'false');
      await heart.click();
      await expect(heart).toHaveAttribute('aria-pressed', 'true');
      expect((await stored(page, 3))?.favourite).toBe(1);
      await heart.click();
      await expect(heart).toHaveAttribute('aria-pressed', 'false');
      expect((await stored(page, 3))?.favourite).toBe(0);
    });

    test('delete moves the book to the trash state and goes back', async ({ page }) => {
      await page.goto('/?list=for-later');
      await page.locator('[data-book-link="1"]').click();
      await page.getByTestId('book-menu-button').click();
      await page.getByRole('menuitem', { name: 'Delete book', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Delete this book?' });
      await dialog.getByRole('button', { name: 'No' }).click();
      await expect(dialog).toHaveCount(0);
      expect((await stored(page, 1))?.deleted).toBe(0);

      await page.getByTestId('book-menu-button').click();
      await page.getByRole('menuitem', { name: 'Delete book', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Delete this book?' })
        .getByRole('button', { name: 'Yes' })
        .click();
      await expect(page).toHaveURL(/\/\?list=for-later$/);
      expect((await stored(page, 1))?.deleted).toBe(1);
      await expect(page.locator('[data-book-link="1"]')).toHaveCount(0);
    });

    test('a deleted book offers Restore and Delete permanently; restore stays on the book', async ({
      page,
    }) => {
      await page.goto('/book/5');
      await page.getByTestId('book-menu-button').click();
      await expect(page.getByRole('menuitem')).toHaveText([
        'Duplicate book',
        'Restore book',
        'Delete book permanently',
      ]);
      await page.getByRole('menuitem', { name: 'Restore book' }).click();
      await page
        .getByRole('dialog', { name: 'Restore this book?' })
        .getByRole('button', { name: 'Yes' })
        .click();
      await expect(page).toHaveURL(/\/book\/5$/);
      await expect.poll(async () => (await stored(page, 5))?.deleted).toBe(0);
      await page.getByTestId('book-menu-button').click();
      await expect(page.getByRole('menuitem')).toHaveText([
        'Duplicate book',
        'Similar books',
        'Delete book',
      ]);
    });

    test('delete permanently removes the book for good', async ({ page }) => {
      await page.goto('/');
      await page.goto('/book/5');
      await page.getByTestId('book-menu-button').click();
      await page.getByRole('menuitem', { name: 'Delete book permanently' }).click();
      const dialog = page.getByRole('dialog', { name: 'Delete this book permanently?' });
      await expect(dialog.getByRole('button', { name: 'No' })).toBeFocused();
      await dialog.getByRole('button', { name: 'Yes' }).click();
      await expect(page).toHaveURL(/\/$/);
      expect(await stored(page, 5)).toBeNull();
      await page.goto('/book/5');
      await expect(page.getByTestId('book-not-found')).toBeVisible();
    });

    test('edit and duplicate go to their routes', async ({ page }) => {
      await page.goto('/book/3');
      const pencil = (await page.getByTestId('edit-button').boundingBox())!;
      const dots = (await page.getByTestId('book-menu-button').boundingBox())!;
      expect(Math.abs(pencil.x + pencil.width - dots.x)).toBeLessThanOrEqual(1);
      expect(pencil.y).toBeCloseTo(dots.y, 0);
      await page.getByTestId('book-menu-button').click();
      await page.getByRole('menuitem', { name: 'Duplicate book' }).click();
      await expect(page).toHaveURL(/\/book\/3\/duplicate$/);
      await page.goBack();
      await page.getByTestId('edit-button').click();
      await expect(page).toHaveURL(/\/book\/3\/edit$/);
    });

    test('Similar books, by keyboard, opens its page in Discover; Back returns', async ({
      page,
    }) => {
      await page.goto('/book/3');
      await page.getByTestId('book-menu-button').press('Enter');
      await expect(page.getByRole('menuitem', { name: 'Duplicate book' })).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: 'Similar books' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/discover\/book\/own-3$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/book\/3$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Finished Book' })).toBeVisible();
    });

    test('loads directly and after a reload', async ({ page }) => {
      await page.goto('/book/3');
      await expect(page.getByRole('heading', { level: 1, name: 'Finished Book' })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('heading', { level: 1, name: 'Finished Book' })).toBeVisible();
      // Back from a direct entry stays inside the app.
      await page.getByRole('button', { name: 'Back' }).click();
      await expect(page).toHaveURL(/\/$/);
    });

    test('shows the not-found state for a non-numeric and a missing id', async ({ page }) => {
      for (const path of ['/book/abc', '/book/9999', '/book/0']) {
        await page.goto(path);
        await expect(page.getByTestId('book-not-found')).toContainText('does not exist');
        await expectNoHorizontalScroll(page);
      }
      await page.getByRole('link', { name: 'Back to your books' }).click();
      await expect(page).toHaveURL(/\/$/);
    });

    test('long texts, cover and blurhash: no horizontal scroll, full text sheet', async ({
      page,
    }) => {
      await page.goto('/book/4');
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Long title');
      const img = page.getByTestId('cover-image');
      await expect(img).toBeVisible();
      await expect
        .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0);
      await expect(page.getByTestId('blur-hash-background')).toHaveCount(1);
      await expectNoHorizontalScroll(page);

      const buttons = page.getByRole('button', { name: 'Show full text' });
      await expect(buttons).toHaveCount(2); // description and review; the notes are short
      const longTexts = page.getByTestId('long-text');
      await expect(longTexts.first()).toHaveAttribute('data-collapsed', 'true');
      await expect(longTexts.last()).toHaveAttribute('data-collapsed', 'false');
      // Collapsed to ten lines: much shorter than the 40 paragraphs.
      const height = await longTexts.first().evaluate((el) => el.getBoundingClientRect().height);
      expect(height).toBeLessThan(10 * 30);

      await buttons.first().click();
      const sheet = page.getByRole('dialog', { name: 'Description' });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByTestId('long-text-full')).toContainText('Paragraph 40');
      await expectNoHorizontalScroll(page);
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(buttons.first()).toBeFocused();
      // Clicking the cut text opens the sheet too.
      await longTexts.first().click({ position: { x: 5, y: 5 } });
      await expect(page.getByRole('dialog', { name: 'Description' })).toBeVisible();
    });

    if (vp.width >= 900) {
      test('wide: the cover column stays in view while the details scroll', async ({ page }) => {
        await page.goto('/book/4');
        const cover = page.getByTestId('cover-view');
        await expect(cover).toBeVisible();
        const before = await cover.boundingBox();
        await page.mouse.wheel(0, 900);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
        const after = await cover.boundingBox();
        expect(after!.y).toBeGreaterThan(0);
        expect(after!.y).toBeLessThan(before!.y + 200);
        // Cover left, details right.
        const details = await page.getByTestId('status-card').boundingBox();
        expect(details!.x).toBeGreaterThan(after!.x + after!.width - 1);
      });
    }

    test('keyboard only: finish with a rating, favourite, delete', async ({ page }) => {
      await page.goto('/book/2');
      await expect(statusBox(page)).toHaveText('In progress');
      await tabTo(page, hasName, 'Finish');
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Rate this book' });
      await expect(dialog).toBeVisible();
      // Into the stars, pick 3 with the arrow keys, then Save.
      await tabTo(page, isSlider, null);
      for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
      await expect(dialog.getByRole('slider')).toHaveAttribute('aria-valuetext', '3.0 out of 5');
      await tabTo(page, hasName, 'Save');
      await page.keyboard.press('Enter');
      await expect(dialog).toHaveCount(0);
      await expect(statusBox(page)).toHaveText('Finished');
      await expect(statusBox(page)).toBeFocused();
      expect(await stored(page, 2)).toMatchObject({ status: 0, rating: 30 });

      await tabTo(page, hasName, 'Favourite');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('button', { name: 'Favourite' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      // Menu: Delete book, confirm with the keyboard.
      await tabTo(page, hasName, 'More actions');
      await page.keyboard.press('Enter');
      const menu = page.getByRole('menu');
      await expect(menu).toBeVisible();
      // Opening the menu focuses its first item (Duplicate); two steps down is Delete.
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(menu.getByRole('menuitem', { name: 'Delete book', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      const confirm = page.getByRole('dialog', { name: 'Delete this book?' });
      await expect(confirm.getByRole('button', { name: 'No' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(confirm.getByRole('button', { name: 'Yes' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/$/);
      expect((await stored(page, 2))?.deleted).toBe(1);
    });

    test('author and tag links open the similar-books routes with the exact value', async ({
      page,
    }) => {
      await page.goto('/book/4');
      await page.getByTestId('author-link').click();
      await expect(page).toHaveURL(new RegExp(`/similar/author/Author%20${LONG_WORD}$`));
      await page.goBack();
      await page.getByTestId('tag-chip').filter({ hasText: 'another tag' }).click();
      await expect(page).toHaveURL(/\/similar\/tag\/another%20tag/);
    });
  });
}

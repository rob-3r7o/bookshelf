// P2-11 acceptance: Search, Trash and Similar books at phone, large-phone and desktop sizes
// (synthetic data only): results, display types, links, restore from the trash, keyboard-only
// flows, direct load + reload, no horizontal scroll with long text.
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

interface Spec {
  id: number;
  title: string;
  author: string;
  status: number;
  tags?: string;
  publisher?: string;
  year?: number;
  subtitle?: string;
  deleted?: number;
  cover?: boolean;
}

const BOOKS: readonly Spec[] = [
  {
    id: 1,
    title: 'Dune',
    author: 'Frank Herbert',
    status: 0,
    tags: 'Café|||||scifi',
    publisher: 'Éditions du Seuil',
    year: 1965,
    cover: true,
  },
  {
    id: 2,
    title: 'Dune Messiah',
    author: 'frank herbert',
    status: 1,
    tags: 'cafe',
    publisher: 'editions du seuil',
    year: 1969,
  },
  { id: 3, title: 'Emma', author: 'Jane Austen', status: 2, tags: 'Café|||||Café', year: 1815 },
  {
    id: 4,
    title: `Long ${LONG_WORD} title`,
    subtitle: `Subtitle ${LONG_WORD}`,
    author: `Author ${LONG_WORD}`,
    status: 0,
    tags: `${LONG_WORD}|||||Café`,
    publisher: `Publisher ${LONG_WORD}`,
    year: 2001,
  },
  { id: 5, title: 'Trash Alpha', author: 'Dee Gone', status: 0, deleted: 1 },
  { id: 6, title: 'Trash Beta', author: 'Dee Gone', status: 1, deleted: 1, cover: true },
];

function backup(): Buffer {
  const json = (b: Spec) => ({
    id: b.id,
    title: b.title,
    subtitle: b.subtitle ?? null,
    author: b.author,
    description: null,
    status: b.status,
    rating: null,
    favourite: 0,
    deleted: b.deleted ?? 0,
    pages: null,
    publisher: b.publisher ?? null,
    publication_year: b.year ?? null,
    isbn: null,
    olid: null,
    tags: b.tags ?? null,
    my_review: null,
    notes: null,
    blur_hash: null,
    has_cover: b.cover ? 1 : 0,
    book_type: 'paperback',
    readings: '',
    date_added: '2026-01-01T09:05:00',
    date_modified: '2026-01-01T09:05:00',
  });
  const files: Record<string, Uint8Array> = {
    'books.backup': strToU8(BOOKS.map((b) => JSON.stringify(json(b))).join('@@@@@')),
    'challenges.backup': strToU8(JSON.stringify({ year: 2026, books: 3, pages: null })),
    'info.txt': strToU8('App version: test\nBackup version: 5'),
  };
  for (const b of BOOKS) if (b.cover) files[`${b.id}.jpg`] = COVER;
  return Buffer.from(zipSync(files));
}

async function restore(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  await page.evaluate(([n, b64]) => window.__bookshelf!.restoreFileBase64(n, b64), [
    'search-trash-similar.backup',
    backup().toString('base64'),
  ] as const);
}

async function setDisplay(page: Page, type: 'list' | 'list_compact' | 'grid' | 'grid_detailed') {
  await page.evaluate(
    (t) =>
      localStorage.setItem(
        'bookshelf:pref:v1:DisplayCubit',
        JSON.stringify({ display_state: t, tags_on_list: true, grid_size: 3 }),
      ),
    type,
  );
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Titles of the book cards on screen, in order. */
const shown = (page: Page) =>
  page
    .locator('[data-book-link]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));

async function expectShown(page: Page, titles: string[]) {
  await expect.poll(() => shown(page)).toEqual(titles);
}

async function stored(page: Page, id: number) {
  return page.evaluate(
    async (bookId) =>
      (
        await window.__bookshelf!.db.select('SELECT deleted FROM booksTable WHERE id = ?', [bookId])
      )[0] ?? null,
    id,
  );
}

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await restore(page);
    });

    test.describe('search', () => {
      test('starts empty and focused, finds by title, subtitle and author', async ({ page }) => {
        await page.goto('/search');
        const input = page.getByRole('textbox', { name: 'Search in your books' });
        await expect(input).toBeFocused();
        await expect(input).toHaveValue('');
        await expectShown(page, []);
        await input.fill('dune');
        await expectShown(page, ['Dune', 'Dune Messiah']);
        await expect(page.getByTestId('search-status')).toHaveText('2 books');
        await input.fill('jane aust');
        await expectShown(page, ['Emma']);
        await input.fill(`subtitle ${LONG_WORD.toUpperCase()}`);
        await expectShown(page, [`Long ${LONG_WORD} title`]);
        await expectNoHorizontalScroll(page);
        // Tags, publisher and trashed books are not searched.
        await input.fill('scifi');
        await expect(page.getByTestId('search-status')).toHaveText('No books found.');
        await input.fill('seuil');
        await expectShown(page, []);
        await input.fill('trash');
        await expectShown(page, []);
        await input.fill('!!!');
        await expectShown(page, []);
        await expect(page.getByTestId('search-status')).toHaveText('');
      });

      test('shows list cards in every display type and cannot select', async ({ page }) => {
        await setDisplay(page, 'grid_detailed');
        await page.goto('/search');
        await page.getByRole('textbox', { name: 'Search in your books' }).fill('dune');
        await expectShown(page, ['Dune', 'Dune Messiah']);
        await expect(page.getByTestId('book-card').first()).toBeVisible();
        const boxes = await page
          .getByTestId('book-card')
          .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
        expect(new Set(boxes).size).toBe(boxes.length); // one per row: list, not a grid
        await page.locator('[data-book-link="1"]').click({ modifiers: ['Control'] });
        await expect(page.getByTestId('selection-count')).toHaveCount(0);
        await expectNoHorizontalScroll(page);
      });

      test('keyboard only: type, move to a result, open, Back keeps the query', async ({
        page,
      }) => {
        await page.goto('/');
        await expect(page.getByTestId('book-count')).toBeVisible();
        await page.keyboard.press('/');
        await expect(page).toHaveURL(/\/search$/);
        await expect(page.getByRole('textbox', { name: 'Search in your books' })).toBeFocused();
        await page.keyboard.type('dune');
        await expectShown(page, ['Dune', 'Dune Messiah']);
        await expect(page).toHaveURL(/\/search\?q=dune$/);
        // Tab leaves the field (the clear button comes first), then the result list.
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press('Tab');
          if (await page.evaluate(() => document.activeElement?.hasAttribute('data-book-link')))
            break;
        }
        await expect(page.locator('[data-book-link="1"]')).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(page.locator('[data-book-link="2"]')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/\/book\/2$/);
        await page.goBack();
        await expect(page).toHaveURL(/\/search\?q=dune$/);
        await expect(page.getByRole('textbox', { name: 'Search in your books' })).toHaveValue(
          'dune',
        );
        await expectShown(page, ['Dune', 'Dune Messiah']);
        // Esc clears the text.
        await page.getByRole('textbox', { name: 'Search in your books' }).press('Escape');
        await expectShown(page, []);
      });

      test('a fresh visit starts empty; direct load and reload work', async ({ page }) => {
        await page.goto('/search?q=emma');
        await expectShown(page, ['Emma']);
        await page.reload();
        await expectShown(page, ['Emma']);
        await page.goto('/search');
        await expect(page.getByRole('textbox', { name: 'Search in your books' })).toHaveValue('');
        await expectShown(page, []);
      });
    });

    test.describe('trash', () => {
      for (const type of ['list', 'list_compact', 'grid', 'grid_detailed'] as const) {
        test(`${type}: shows the deleted books without horizontal scroll`, async ({ page }) => {
          await setDisplay(page, type);
          await page.goto('/trash');
          await expectShown(page, ['Trash Alpha', 'Trash Beta']);
          await expectNoHorizontalScroll(page);
          await expect(page.getByRole('checkbox')).toHaveCount(0);
        });
      }

      test('open a deleted book, restore it, and the trash shrinks', async ({ page }) => {
        await page.goto('/trash');
        await page.locator('[data-book-link="5"]').click();
        await expect(page).toHaveURL(/\/book\/5$/);
        await page.getByTestId('book-menu-button').click();
        await page.getByRole('menuitem', { name: 'Restore book' }).click();
        await page
          .getByRole('dialog', { name: 'Restore this book?' })
          .getByRole('button', { name: 'Yes' })
          .click();
        await expect.poll(async () => (await stored(page, 5))?.deleted).toBe(0);
        await page.goBack();
        await expect(page).toHaveURL(/\/trash$/);
        await expectShown(page, ['Trash Beta']);
        // The restored book is back in its list and in search.
        await page.goto('/search?q=alpha');
        await expectShown(page, ['Trash Alpha']);
      });

      test('permanent delete empties the trash; the empty state is shown', async ({ page }) => {
        for (const id of [5, 6]) {
          await page.goto(`/book/${id}`);
          await page.getByTestId('book-menu-button').click();
          await page.getByRole('menuitem', { name: 'Delete book permanently' }).click();
          await page
            .getByRole('dialog', { name: 'Delete this book permanently?' })
            .getByRole('button', { name: 'Yes' })
            .click();
          await expect(page).toHaveURL(/\/$/);
        }
        await page.goto('/trash');
        await expect(page.getByTestId('trash-empty')).toHaveText(
          "You don't have any deleted books",
        );
        await expectNoHorizontalScroll(page);
      });

      test('a soft-deleted book appears in the trash; keyboard only', async ({ page }) => {
        await page.goto('/book/3');
        await page.getByTestId('book-menu-button').click();
        await page.getByRole('menuitem', { name: 'Delete book', exact: true }).click();
        await page
          .getByRole('dialog', { name: 'Delete this book?' })
          .getByRole('button', { name: 'Yes' })
          .click();
        await expect(page).toHaveURL(/\/$/);
        await page.goto('/trash');
        await expectShown(page, ['Emma', 'Trash Alpha', 'Trash Beta']);
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press('Tab');
          if (await page.evaluate(() => document.activeElement?.hasAttribute('data-book-link')))
            break;
        }
        await expect(page.locator('[data-book-link="3"]')).toBeFocused();
        await page.keyboard.press('End');
        await expect(page.locator('[data-book-link="6"]')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/\/book\/6$/);
      });

      test('direct load and reload', async ({ page }) => {
        await page.goto('/trash');
        await expectShown(page, ['Trash Alpha', 'Trash Beta']);
        await page.reload();
        await expectShown(page, ['Trash Alpha', 'Trash Beta']);
      });
    });

    test.describe('similar books', () => {
      test('a tag compares exactly and shows a doubled tag once', async ({ page }) => {
        await page.goto(`/similar/tag/${encodeURIComponent('Café')}`);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Café');
        // Dune (1965), Emma (1815, tag listed twice) and the long book (2001) by year.
        await expectShown(page, ['Emma', 'Dune', `Long ${LONG_WORD} title`]);
        await page.goto('/similar/tag/cafe');
        await expectShown(page, ['Dune Messiah']);
        await page.goto('/similar/tag/caf%C3%A9'); // lower case: no book
        await expectShown(page, []);
        await expect(page.getByTestId('similar-empty')).toBeVisible();
      });

      test('author and publisher compare after normalizing; ordered by year', async ({ page }) => {
        await page.goto(`/similar/author/${encodeURIComponent('Frank Herbert')}`);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Author: Frank Herbert');
        await expectShown(page, ['Dune', 'Dune Messiah']);
        await page.goto(`/similar/publisher/${encodeURIComponent('EDITIONS DU SEUIL')}`);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(
          'Publisher: EDITIONS DU SEUIL',
        );
        await expectShown(page, ['Dune', 'Dune Messiah']);
      });

      test('links on the book screen lead here, and Back returns', async ({ page }) => {
        await page.goto('/book/1');
        await page.getByTestId('tag-chip').filter({ hasText: 'Café' }).click();
        await expect(page).toHaveURL(/\/similar\/tag\/Caf%C3%A9$/);
        await expectShown(page, ['Emma', 'Dune', `Long ${LONG_WORD} title`]);
        await page.getByRole('button', { name: 'Back' }).click();
        await expect(page).toHaveURL(/\/book\/1$/);
        await page.getByTestId('author-link').click();
        await expect(page).toHaveURL(/\/similar\/author\/Frank%20Herbert$/);
        await expectShown(page, ['Dune', 'Dune Messiah']);
        await page.reload();
        await expectShown(page, ['Dune', 'Dune Messiah']);
      });

      test('works in every display type, without selection, no horizontal scroll', async ({
        page,
      }) => {
        for (const type of ['list', 'list_compact', 'grid', 'grid_detailed'] as const) {
          await setDisplay(page, type);
          await page.goto(`/similar/author/${encodeURIComponent('Frank Herbert')}`);
          await expectShown(page, ['Dune', 'Dune Messiah']);
          await expectNoHorizontalScroll(page);
        }
        await page.locator('[data-book-link="1"]').click({ modifiers: ['Control'] });
        await expect(page.getByRole('checkbox')).toHaveCount(0);
      });

      test('long values do not overflow the screen', async ({ page }) => {
        await page.goto(`/similar/tag/${encodeURIComponent(LONG_WORD)}`);
        await expectShown(page, [`Long ${LONG_WORD} title`]);
        await expectNoHorizontalScroll(page);
        await page.goto(`/similar/author/${encodeURIComponent(`Author ${LONG_WORD}`)}`);
        await expectShown(page, [`Long ${LONG_WORD} title`]);
        await expectNoHorizontalScroll(page);
        await page.goto(`/similar/publisher/${encodeURIComponent(`Publisher ${LONG_WORD}`)}`);
        await expectNoHorizontalScroll(page);
      });

      test('delete a book opened from the list: Back shows the list without it', async ({
        page,
      }) => {
        await page.goto(`/similar/author/${encodeURIComponent('Frank Herbert')}`);
        await page.locator('[data-book-link="2"]').click();
        await page.getByTestId('book-menu-button').click();
        await page.getByRole('menuitem', { name: 'Delete book', exact: true }).click();
        await page
          .getByRole('dialog', { name: 'Delete this book?' })
          .getByRole('button', { name: 'Yes' })
          .click();
        await expect(page).toHaveURL(/\/similar\/author\//);
        await expectShown(page, ['Dune']);
      });

      test('keyboard only: reach a card and open it', async ({ page }) => {
        await page.goto(`/similar/author/${encodeURIComponent('Frank Herbert')}`);
        await expectShown(page, ['Dune', 'Dune Messiah']);
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press('Tab');
          if (await page.evaluate(() => document.activeElement?.hasAttribute('data-book-link')))
            break;
        }
        await expect(page.locator('[data-book-link="1"]')).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(page.locator('[data-book-link="2"]')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/\/book\/2$/);
        await page.goBack();
        // Back lands on the card that was focused.
        await expect(page.locator('[data-book-link="2"]')).toBeFocused();
      });
    });
  });
}

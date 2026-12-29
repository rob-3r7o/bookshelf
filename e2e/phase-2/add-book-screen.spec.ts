// P2-10 acceptance: the add / edit / duplicate screens at phone, large-phone and desktop sizes
// (synthetic data only): create, edit, duplicate, validation, the conflict dialog, a failed save
// keeping the draft, the unsaved-changes prompt, keyboard-only use, covers, direct load/reload.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '../fixtures';
import { chooseCover } from '../helpers/cover';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const COVER_1 = readFileSync(join('tests', 'fixtures', 'perf', 'cover-1.jpg'));
const COVER_2 = readFileSync(join('tests', 'fixtures', 'perf', 'cover-2.jpg'));
const LONG_WORD = 'Supercalifragilisticexpialidocious'.repeat(3);
const HASH = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';

// ids: 1 for later, 2 finished (imported timestamps), 3 finished with cover, 4 in the trash
const BOOKS = [
  {
    id: 1,
    title: 'Planned Book',
    author: 'Ann Author',
    status: 2,
    tags: 'Alpha|||||beta',
    publisher: 'Pub Co',
    pages: 100,
  },
  {
    id: 2,
    title: 'Finished Book',
    author: 'Cy Scribe',
    status: 0,
    rating: 35,
    readings: '1950-01-02T13:45:10.123|2026-01-09T08:00:00.000|',
  },
  { id: 3, title: 'Covered Book', author: 'Dee Cover', status: 0, rating: 40, cover: true },
  { id: 4, title: 'Trash Book', author: 'Eve Gone', status: 0, deleted: 1 },
] as const;

type Spec = {
  id: number;
  title: string;
  author: string;
  status: number;
  rating?: number;
  tags?: string;
  publisher?: string;
  pages?: number;
  readings?: string;
  cover?: boolean;
  deleted?: number;
};

function backup(): Buffer {
  const json = (b: Spec) => ({
    id: b.id,
    title: b.title,
    subtitle: null,
    author: b.author,
    description: null,
    status: b.status,
    rating: b.rating ?? null,
    favourite: 0,
    deleted: b.deleted ?? 0,
    pages: b.pages ?? null,
    publisher: b.publisher ?? null,
    publication_year: null,
    isbn: null,
    olid: null,
    tags: b.tags ?? null,
    my_review: null,
    notes: null,
    blur_hash: b.cover ? HASH : null,
    has_cover: b.cover ? 1 : 0,
    book_type: 'paperback',
    readings: b.readings ?? '',
    date_added: '2026-01-01T09:05:00',
    date_modified: '2026-01-02T10:07:00',
  });
  const books = BOOKS as readonly Spec[];
  const files: Record<string, Uint8Array> = {
    'books.backup': strToU8(books.map((b) => JSON.stringify(json(b))).join('@@@@@')),
    'challenges.backup': strToU8(JSON.stringify({ year: 2026, books: 3, pages: null })),
    'info.txt': strToU8('App version: test\nBackup version: 5'),
  };
  for (const b of books) if (b.cover) files[`${b.id}.jpg`] = COVER_1;
  return Buffer.from(zipSync(files));
}

async function ready(page: Page) {
  await page.waitForFunction(() => window.__bookshelf !== undefined);
}

async function restore(page: Page) {
  await page.goto('/');
  await ready(page);
  await page.evaluate(([n, b64]) => window.__bookshelf!.restoreFileBase64(n, b64), [
    'add-book.backup',
    backup().toString('base64'),
  ] as const);
}

/** Opens a path and waits until the database hooks are there. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await ready(page);
}

const row = (page: Page, where: string, bind: (string | number)[] = []) =>
  page.evaluate(
    async ([sql, params]) =>
      (await window.__bookshelf!.db.select(`SELECT * FROM booksTable WHERE ${sql}`, params))[0] ??
      null,
    [where, bind] as const,
  );
const byId = (page: Page, id: number) => row(page, 'id = ?', [id]);
const byTitle = (page: Page, title: string) => row(page, 'title = ?', [title]);

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

const text = (page: Page, label: string) => page.getByRole('textbox', { name: label });
const combo = (page: Page, label: string) => page.getByRole('combobox', { name: label });
const dateField = (page: Page, label: string) =>
  page.getByRole('textbox', { name: label, exact: true });
const save = (page: Page) => page.getByTestId('save-button');
const menuToEdit = async (page: Page, item: 'Edit book' | 'Duplicate book') => {
  if (item === 'Edit book') return page.getByTestId('edit-button').click();
  await page.getByTestId('book-menu-button').click();
  await page.getByRole('menuitem', { name: item }).click();
};

/** True when no part of the element is clipped by its own box (text not cut off). */
async function notClipped(locator: Locator) {
  return locator.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
}

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await restore(page);
    });

    test('creates a book with every field, readings, tags and a rating', async ({ page }) => {
      await open(page, '/book/new');
      await expect(page.getByRole('heading', { level: 1, name: 'Add new book' })).toBeVisible();
      await expect(text(page, 'Enter the title')).toBeFocused();

      await text(page, 'Enter the title').fill(`Created ${LONG_WORD}`);
      await text(page, 'Enter the subtitle').fill('A subtitle');
      await combo(page, 'Enter the author').fill('Zed Writer');
      await page.getByRole('radio', { name: 'Finished', exact: true }).check();
      // The fourth of the five stars, on its right half.
      await page
        .getByTestId('rating-bar')
        .getByRole('slider', { name: 'Your rating' })
        .click({ position: { x: 185, y: 24 } });
      await page.getByRole('button', { name: 'Capture reading' }).click();
      await dateField(page, 'Start date').fill('2026-03-05');
      await dateField(page, 'Finish date').fill('2026-03-09');
      await page.getByRole('button', { name: 'Set custom reading time' }).click();
      const dialog = page.getByRole('dialog', { name: 'Set custom reading time' });
      await dialog.getByLabel('Days').fill('1');
      await dialog.getByLabel('Hours').fill('2');
      await dialog.getByRole('button', { name: 'OK' }).click();
      await expect(page.getByTestId('reading-time-button')).toHaveText('1 day 2 hours');
      await page.getByRole('combobox', { name: 'Book format' }).click();
      await page.getByRole('option', { name: 'Hardcover' }).click();
      await combo(page, 'Enter the publisher').fill('Some Press');
      await text(page, 'Number of pages').fill('3x21');
      await text(page, 'Publication year').fill('-500');
      await text(page, 'Enter the description').fill('Line one\nLine two');
      await text(page, 'ISBN').fill('9780000000002');
      await text(page, 'Open Library ID').fill('OL123M');
      const tags = combo(page, 'Tags');
      await tags.fill(LONG_WORD);
      await tags.press('Enter');
      await tags.fill('Second tag');
      await page.getByRole('button', { name: 'Add tag' }).click();
      await text(page, 'My review').fill('Great');
      await text(page, 'Notes').fill('Remember');
      await expect(page.getByTestId('tag-chip')).toHaveCount(2);
      await expectNoHorizontalScroll(page);

      await save(page).click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Created');
      const book = await byTitle(page, `Created ${LONG_WORD}`);
      expect(book).toMatchObject({
        subtitle: 'A subtitle',
        author: 'Zed Writer',
        status: 0,
        rating: 40,
        book_type: 'hardcover',
        publisher: 'Some Press',
        pages: 321,
        publication_year: -500,
        description: 'Line one\nLine two',
        isbn: '9780000000002',
        olid: 'OL123M',
        my_review: 'Great',
        notes: 'Remember',
        has_cover: 0,
        deleted: 0,
      });
      // The tag field takes at most 100 characters.
      expect(book!.tags).toBe(`${LONG_WORD.slice(0, 100)}|||||Second tag`);
      expect(String(book!.readings)).toMatch(
        /^2026-03-05T00:00:00\.000\|2026-03-09T00:00:00\.000\|\d+$/,
      );
    });

    test('Back from the new book leaves the form behind', async ({ page }) => {
      await open(page, '/');
      await page.getByRole('button', { name: 'Add book', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Add book manually' }).click();
      await expect(page).toHaveURL(/\/book\/new\?status=read$/);
      await text(page, 'Enter the title').fill('Brand new');
      await combo(page, 'Enter the author').fill('Someone');
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/($|\?)/);
    });

    test('the status control fits the screen and each choice is readable', async ({ page }) => {
      await open(page, '/book/new');
      const row = page.getByTestId('status-row');
      await expect(row).toBeVisible();
      for (const name of ['Finished', 'In progress', 'For later', 'Unfinished']) {
        const label = page.locator('label', {
          has: page.getByRole('radio', { name, exact: true }),
        });
        await expect(label).toBeVisible();
        const box = (await label.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
        expect(await notClipped(label)).toBe(true);
        expect(await notClipped(label.locator('span'))).toBe(true);
      }
      await expectNoHorizontalScroll(page);
      // Choosing one changes the selection and shows the rating bar for "Finished" only.
      await page.getByRole('radio', { name: 'Finished', exact: true }).check();
      await expect(page.getByTestId('rating-bar')).toBeVisible();
      await page.getByRole('radio', { name: 'Unfinished', exact: true }).check();
      await expect(page.getByTestId('rating-bar')).toHaveCount(0);
    });

    test('uses two columns on wide screens and one on phones', async ({ page }) => {
      await open(page, '/book/new');
      const cover = (await page.getByTestId('cover-edit').boundingBox())!;
      const title = (await text(page, 'Enter the title').boundingBox())!;
      if (vp.width >= 900) expect(cover.x + cover.width).toBeLessThanOrEqual(title.x);
      else expect(cover.y + cover.height).toBeLessThanOrEqual(title.y);
      await expectNoHorizontalScroll(page);
    });

    test('edits a book from its page and goes back to it', async ({ page }) => {
      await open(page, '/book/2');
      await menuToEdit(page, 'Edit book');
      await expect(page).toHaveURL(/\/book\/2\/edit$/);
      await expect(text(page, 'Enter the title')).toHaveValue('Finished Book');
      // An imported date before 1970 is shown and editable (decision 9).
      await expect(dateField(page, 'Start date')).toHaveValue('1950-01-02');
      await text(page, 'Enter the title').fill('Finished Book, revised');
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/2$/);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Finished Book, revised' }),
      ).toBeVisible();
      const book = await byId(page, 2);
      expect(book!.title).toBe('Finished Book, revised');
      // Untouched imported timestamps are kept exactly.
      expect(book!.readings).toBe('1950-01-02T13:45:10.123|2026-01-09T08:00:00.000|');
      expect(book!.date_modified).not.toBe('2026-01-02T10:07:00');
      expect(book!.date_added).toBe('2026-01-01T09:05:00.000');
      // Back from the book page leaves the edit form behind: it goes to where the book was opened.
      await page.goBack();
      await expect(page).not.toHaveURL(/\/edit$/);
    });

    test('a changed date, a cleared date and a cleared rating are stored', async ({ page }) => {
      await open(page, '/book/2/edit');
      await dateField(page, 'Finish date').fill('2026-02-01');
      await page.getByRole('button', { name: 'Clear Start date' }).click();
      await page.getByRole('button', { name: 'Clear rating' }).click();
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/2$/);
      const book = await byId(page, 2);
      expect(book!.readings).toBe('|2026-02-01T00:00:00.000|');
      expect(book!.rating).toBeNull();
    });

    test('duplicates a book with its cover; the original is unchanged', async ({ page }) => {
      await open(page, '/book/3');
      await menuToEdit(page, 'Duplicate book');
      await expect(page).toHaveURL(/\/book\/3\/duplicate$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Duplicate book' })).toBeVisible();
      await expect(text(page, 'Enter the title')).toHaveValue('Covered Book copy');
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      await expect(page).not.toHaveURL(/\/book\/3$/);
      const copy = await byTitle(page, 'Covered Book copy');
      expect(copy).toMatchObject({ has_cover: 1, blur_hash: HASH, rating: null, deleted: 0 });
      const same = await page.evaluate(
        async (id) =>
          (await window.__bookshelf!.readCoverBase64(id)) ===
          (await window.__bookshelf!.readCoverBase64(3)),
        copy!.id as number,
      );
      expect(same).toBe(true);
      expect((await byId(page, 3))!.title).toBe('Covered Book');
    });

    test('duplicating a book from the trash gives a normal book', async ({ page }) => {
      await open(page, '/book/4/duplicate');
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      expect(await byTitle(page, 'Trash Book copy')).toMatchObject({ deleted: 0 });
      expect((await byId(page, 4))!.deleted).toBe(1);
    });

    test('refuses an empty title or author, and a finish date before the start', async ({
      page,
    }) => {
      await open(page, '/book/new');
      await save(page).click();
      await expect(page.getByText('Title cannot be empty')).toBeVisible();
      await expect(text(page, 'Enter the title')).toBeFocused();
      await text(page, 'Enter the title').fill('Needs an author');
      await save(page).click();
      // The second message replaces the first at once.
      await expect(page.getByText('Author cannot be empty')).toBeVisible();
      await expect(page.getByText('Title cannot be empty')).toHaveCount(0);
      await expect(combo(page, 'Enter the author')).toBeFocused();
      await combo(page, 'Enter the author').fill('Someone');
      await page.getByRole('button', { name: 'Capture reading' }).click();
      await dateField(page, 'Start date').fill('2026-03-09');
      await dateField(page, 'Finish date').fill('2026-03-05');
      await expect(page.getByText('Finish date cannot be before start date').first()).toBeVisible();
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/new$/);
      expect(await byTitle(page, 'Needs an author')).toBeNull();
    });

    test('a stale save opens the conflict dialog; Keep editing, Overwrite and Reload', async ({
      page,
    }) => {
      await open(page, '/book/1/edit');
      await expect(text(page, 'Enter the title')).toHaveValue('Planned Book');
      await text(page, 'Enter the title').fill('Mine');
      // Another write to the same book after the form opened.
      await page.evaluate(() =>
        window.__bookshelf!.db.exec("UPDATE booksTable SET notes = 'elsewhere' WHERE id = 1"),
      );
      await save(page).click();
      const dialog = page.getByRole('dialog', { name: 'This book was changed meanwhile' });
      await expect(dialog).toBeVisible();
      expect((await byId(page, 1))!.title).toBe('Planned Book');
      await dialog.getByRole('button', { name: 'Keep editing' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(text(page, 'Enter the title')).toHaveValue('Mine');

      // Reload discards the draft and shows the stored book.
      await save(page).click();
      await dialog.getByRole('button', { name: 'Reload book' }).click();
      await expect(text(page, 'Enter the title')).toHaveValue('Planned Book');
      await expect(text(page, 'Notes')).toHaveValue('elsewhere');

      // Overwrite writes the draft as it is.
      await text(page, 'Enter the title').fill('Mine again');
      await text(page, 'Notes').fill('');
      await page.evaluate(() =>
        window.__bookshelf!.db.exec('UPDATE booksTable SET pages = 7 WHERE id = 1'),
      );
      await save(page).click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Overwrite' }).click();
      await expect(page).toHaveURL(/\/book\/1$/);
      expect(await byId(page, 1)).toMatchObject({ title: 'Mine again', notes: null, pages: 100 });
    });

    test('a failed save keeps the draft and can be retried', async ({ page }) => {
      await open(page, '/book/1/edit');
      await text(page, 'Enter the title').fill('Changed');
      await text(page, 'Enter the subtitle').fill('New subtitle');
      await page.evaluate(() => {
        const db = window.__bookshelf!.db;
        const w = window as unknown as { __batch?: typeof db.batch };
        w.__batch = db.batch.bind(db);
        db.batch = () => Promise.reject(new Error('simulated write failure'));
      });
      await save(page).click();
      await expect(page.getByText(/Could not save the book/)).toBeVisible();
      await expect(text(page, 'Enter the title')).toHaveValue('Changed');
      await expect(text(page, 'Enter the subtitle')).toHaveValue('New subtitle');
      await expect(page).toHaveURL(/\/book\/1\/edit$/);
      expect((await byId(page, 1))!.title).toBe('Planned Book');
      await page.evaluate(() => {
        const w = window as unknown as {
          __batch: NonNullable<typeof window.__bookshelf>['db']['batch'];
        };
        window.__bookshelf!.db.batch = w.__batch;
      });
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/1$/);
      expect(await byId(page, 1)).toMatchObject({ title: 'Changed', subtitle: 'New subtitle' });
    });

    test('asks before discarding edits (Back button, router Back, Cancel)', async ({ page }) => {
      await open(page, '/book/1');
      await menuToEdit(page, 'Edit book');
      await text(page, 'Enter the title').fill('Unsaved');
      const prompt = page.getByRole('dialog', { name: 'Discard changes?' });

      await page.getByRole('button', { name: 'Back' }).click();
      await expect(prompt).toBeVisible();
      await prompt.getByRole('button', { name: 'Keep editing' }).click();
      await expect(prompt).toHaveCount(0);
      await expect(text(page, 'Enter the title')).toHaveValue('Unsaved');

      await page.goBack();
      await expect(prompt).toBeVisible();
      await prompt.getByRole('button', { name: 'Keep editing' }).click();
      await expect(page).toHaveURL(/\/book\/1\/edit$/);

      await page.getByTestId('cancel-button').click();
      await prompt.getByRole('button', { name: 'Discard' }).click();
      await expect(page).toHaveURL(/\/book\/1$/);
      expect((await byId(page, 1))!.title).toBe('Planned Book');
    });

    test('typed tag text that was not added asks before it is discarded', async ({ page }) => {
      await open(page, '/book/1/edit');
      await combo(page, 'Tags').fill('pending tag');
      await page.getByRole('button', { name: 'Back' }).click();
      const prompt = page.getByRole('dialog', { name: 'Discard changes?' });
      await expect(prompt).toBeVisible();
      await prompt.getByRole('button', { name: 'Keep editing' }).click();
      await expect(combo(page, 'Tags')).toHaveValue('pending tag');
    });

    test('long title, author, publisher and tags do not scroll the page sideways', async ({
      page,
    }) => {
      const run255 = 'W'.repeat(255);
      await open(page, '/book/new');
      await text(page, 'Enter the title').fill(run255);
      await text(page, 'Enter the subtitle').fill(run255);
      await combo(page, 'Enter the author').fill(run255);
      await combo(page, 'Enter the publisher').fill(run255);
      for (const tag of ['x'.repeat(100), 'y'.repeat(100), 'a tag with some spaces '.repeat(4)]) {
        await combo(page, 'Tags').fill(tag);
        await combo(page, 'Tags').press('Enter');
      }
      await text(page, 'Notes').fill('N'.repeat(400));
      await expect(page.getByTestId('tag-chip')).toHaveCount(3);
      await expectNoHorizontalScroll(page);
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      await page.getByTestId('edit-button').click();
      await expect(text(page, 'Enter the title')).toHaveValue(run255);
      await expectNoHorizontalScroll(page);
    });

    test('an untouched form leaves without a prompt', async ({ page }) => {
      await open(page, '/book/1');
      await menuToEdit(page, 'Edit book');
      await page.getByTestId('cancel-button').click();
      await expect(page).toHaveURL(/\/book\/1$/);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test('warns before the tab closes only while there are unsaved edits', async ({ page }) => {
      await open(page, '/book/1/edit');
      const prevented = () =>
        page.evaluate(() => {
          const event = new Event('beforeunload', { cancelable: true });
          window.dispatchEvent(event);
          return event.defaultPrevented;
        });
      expect(await prevented()).toBe(false);
      await text(page, 'Enter the title').fill('x');
      expect(await prevented()).toBe(true);
    });

    test('works with the keyboard alone, and Ctrl+Enter saves', async ({ page }) => {
      await open(page, '/book/new');
      await expect(text(page, 'Enter the title')).toBeFocused();
      await page.keyboard.type('Keyboard Book');
      await page.keyboard.press('Tab'); // subtitle
      await expect(text(page, 'Enter the subtitle')).toBeFocused();
      await page.keyboard.press('Tab'); // author
      await expect(combo(page, 'Enter the author')).toBeFocused();
      await page.keyboard.type('Key Author');
      await page.keyboard.press('Tab');
      await expect(page.getByLabel('Series', { exact: true })).toBeFocused();
      // The status group: Tab enters it, arrow keys choose.
      await page.keyboard.press('Tab');
      const checked = page.getByTestId('status-row').getByRole('radio', { checked: true });
      await expect(checked).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('radio', { name: 'For later' })).toBeChecked();
      // Tags: type and press Enter.
      await combo(page, 'Tags').focus();
      await page.keyboard.type('kb-tag');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('tag-chip')).toHaveText(['kb-tag']);
      // Enter in a plain field neither saves nor adds a line break.
      await text(page, 'Enter the title').focus();
      await page.keyboard.press('Enter');
      await expect(text(page, 'Enter the title')).toHaveValue('Keyboard Book');
      await expect(page).toHaveURL(/\/book\/new$/);
      // Dates can be typed.
      await text(page, 'Enter the title').focus();
      await page.keyboard.press('Control+Enter');
      await expect(page).toHaveURL(/\/book\/\d+$/);
      expect(await byTitle(page, 'Keyboard Book')).toMatchObject({
        author: 'Key Author',
        status: 2,
        tags: 'kb-tag',
      });
    });

    test('dates and the custom reading time work from the keyboard', async ({ page }) => {
      await open(page, '/book/1/edit');
      await page.getByRole('button', { name: 'Capture reading' }).focus();
      await page.keyboard.press('Enter');
      const start = dateField(page, 'Start date');
      await start.focus(); // the first segment (a click lands on whichever segment is under it)
      // With separators: WebKit's date field doesn't move to the next part on its own.
      await page.keyboard.type('03/05/2026');
      await expect(start).toHaveValue('2026-03-05');
      await page.getByRole('button', { name: 'Set custom reading time' }).focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Set custom reading time' });
      await expect(dialog.getByLabel('Days')).toBeFocused();
      await page.keyboard.type('2');
      await page.keyboard.press('Enter'); // submits the dialog
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId('reading-time-button')).toHaveText('2 days');
      await expect(page.getByTestId('reading-time-button')).toBeFocused();
      await page.keyboard.press('Control+Enter');
      await expect(page).toHaveURL(/\/book\/1$/);
      expect(String((await byId(page, 1))!.readings)).toMatch(
        /^2026-03-05T00:00:00\.000\|\|172800000$/,
      );
    });

    test('chooses a cover from the device: cropped (all of it), 1024 px JPEG, with a blurhash', async ({
      page,
    }) => {
      await open(page, '/book/new');
      // A 2000 x 1000 PNG made in the page.
      const png = await page.evaluate(async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 2000;
        canvas.height = 1000;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#c33';
        ctx.fillRect(0, 0, 2000, 1000);
        const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
        return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
      });
      await text(page, 'Enter the title').fill('With cover');
      await combo(page, 'Enter the author').fill('Cover Author');
      await chooseCover(page, {
        name: 'wide.png',
        mimeType: 'image/png',
        buffer: Buffer.from(png, 'base64'),
      });
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await expectNoHorizontalScroll(page);
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      const book = await byTitle(page, 'With cover');
      expect(book).toMatchObject({ has_cover: 1, blur_hash: expect.any(String) });
      const info = await page.evaluate(async (id) => {
        const b64 = await window.__bookshelf!.readCoverBase64(id);
        const bytes = Uint8Array.from(atob(b64!), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes]));
        return { soi: [bytes[0], bytes[1]], width: bitmap.width, height: bitmap.height };
      }, book!.id as number);
      expect(info).toEqual({ soi: [0xff, 0xd8], width: 1024, height: 512 });
    });

    test('replaces a cover (hash cleared), keeps it when untouched, removes it', async ({
      page,
    }) => {
      // Untouched: the cover and its hash stay.
      await open(page, '/book/3/edit');
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await text(page, 'Enter the subtitle').fill('kept');
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/3$/);
      expect(await byId(page, 3)).toMatchObject({ has_cover: 1, blur_hash: HASH });

      // Replaced.
      await open(page, '/book/3/edit');
      await chooseCover(page, {
        name: 'other.jpg',
        mimeType: 'image/jpeg',
        buffer: COVER_2,
      });
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/3$/);
      const replacedRow = await byId(page, 3);
      expect(replacedRow).toMatchObject({ has_cover: 1, blur_hash: expect.any(String) });
      expect(replacedRow!.blur_hash).not.toBe(HASH);
      const replaced = await page.evaluate(() => window.__bookshelf!.readCoverBase64(3));
      expect(replaced).not.toBe(COVER_1.toString('base64'));

      // Removed.
      await open(page, '/book/3/edit');
      await page.getByTestId('cover-remove').click();
      await expect(page.getByTestId('cover-add')).toBeVisible();
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/3$/);
      expect(await byId(page, 3)).toMatchObject({ has_cover: 0, blur_hash: null });
      expect(await page.evaluate(() => window.__bookshelf!.readCoverBase64(3))).toBeNull();
    });

    test('a file that is not an image changes nothing', async ({ page }) => {
      await open(page, '/book/new');
      await page.getByTestId('cover-file-input').setInputFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('not an image'),
      });
      await expect(page.getByText(/could not be used as a cover/)).toBeVisible();
      await expect(page.getByTestId('cover-add')).toBeVisible();
    });

    test('edit and duplicate load directly and after reload; a missing book says so', async ({
      page,
    }) => {
      for (const path of ['/book/2/edit', '/book/2/duplicate']) {
        await open(page, path);
        await expect(text(page, 'Enter the title')).toHaveValue(
          path.endsWith('edit') ? 'Finished Book' : 'Finished Book copy',
        );
        await page.reload();
        await expect(text(page, 'Enter the title')).toBeVisible();
        await expectNoHorizontalScroll(page);
      }
      await open(page, '/book/999/edit');
      await expect(page.getByTestId('book-not-found')).toBeVisible();
      await open(page, '/book/999/duplicate');
      await expect(page.getByTestId('book-not-found')).toBeVisible();
    });

    test('suggests authors, publishers and tags from the library', async ({ page }) => {
      await open(page, '/book/new');
      await combo(page, 'Enter the author').fill('cy sc');
      await page.getByRole('option', { name: 'Cy Scribe' }).click();
      await expect(combo(page, 'Enter the author')).toHaveValue('Cy Scribe');
      await combo(page, 'Enter the publisher').fill('pub');
      await page.getByRole('option', { name: 'Pub Co' }).click();
      await expect(combo(page, 'Enter the publisher')).toHaveValue('Pub Co');
      await combo(page, 'Tags').fill('alp');
      await page.getByRole('option', { name: 'Alpha' }).click();
      await expect(page.getByTestId('tag-chip')).toHaveText(['Alpha']);
      // Selected tags are no longer offered.
      await combo(page, 'Tags').fill('alp');
      await expect(page.getByRole('option', { name: 'Alpha' })).toHaveCount(0);
    });
  });
}

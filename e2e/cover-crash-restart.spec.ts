// Copy-on-write covers survive a crash at either side of the commit: the page is reloaded, so the
// real OPFS files and SQLite database are reopened and the real startup cleanup runs.
import { strToU8, zipSync } from 'fflate';
import { expect, test, type Page } from './fixtures';

const jpeg = (n: number) => Buffer.from([0xff, 0xd8, 0xff, n, n, n, 0xff, 0xd9]).toString('base64');

function backupWithCover(): string {
  const entry = JSON.stringify({
    id: 1,
    title: 'Covered',
    author: 'A',
    status: 0,
    favourite: 0,
    deleted: 0,
    has_cover: 1,
    book_type: 'paperback',
    readings: '',
    date_added: '2026-01-01T00:00:00.000',
    date_modified: '2026-01-01T00:00:00.000',
  });
  return Buffer.from(
    zipSync({
      'books.backup': strToU8(entry),
      '1.jpg': Buffer.from(jpeg(1), 'base64'),
      'info.txt': strToU8('App version: test\nBackup version: 5'),
    }),
  ).toString('base64');
}

async function open(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('book-count')).toBeVisible();
}

async function hasCoverFlag(page: Page, id: number): Promise<unknown> {
  return page.evaluate(
    async (bookId) =>
      (
        await window.__bookshelf!.db.select('SELECT has_cover FROM booksTable WHERE id = ?', [
          bookId,
        ])
      )[0]?.has_cover,
    id,
  );
}

async function reopen(page: Page) {
  await page.reload();
  await expect(page.getByTestId('book-count')).toBeVisible();
  // Startup cleanup runs right after the database opens.
  await expect
    .poll(async () => (await page.evaluate(() => window.__bookshelf!.coverState())).files.length)
    .toBe(1);
}

test('crash after writing a new cover file, before the commit', async ({ page }) => {
  await open(page);
  await page.evaluate((b) => window.__bookshelf!.restoreBase64(b), backupWithCover());
  await page.evaluate((b) => window.__bookshelf!.stageOrphanCover(b), jpeg(2));
  expect((await page.evaluate(() => window.__bookshelf!.coverState())).files).toHaveLength(2);
  await reopen(page);
  expect(await page.evaluate(() => window.__bookshelf!.readCoverBase64(1))).toBe(jpeg(1));
  expect(await hasCoverFlag(page, 1)).toBe(1);
  const state = await page.evaluate(() => window.__bookshelf!.coverState());
  expect(state.files).toEqual(Object.values(state.mapping));
});

test('crash after the commit, before garbage collection', async ({ page }) => {
  await open(page);
  await page.evaluate((b) => window.__bookshelf!.restoreBase64(b), backupWithCover());
  await page.evaluate((b) => window.__bookshelf!.replaceCoverWithoutGc(1, b), jpeg(2));
  expect((await page.evaluate(() => window.__bookshelf!.coverState())).files).toHaveLength(2);
  await reopen(page);
  expect(await page.evaluate(() => window.__bookshelf!.readCoverBase64(1))).toBe(jpeg(2));
  expect(await hasCoverFlag(page, 1)).toBe(1);
  const state = await page.evaluate(() => window.__bookshelf!.coverState());
  expect(state.files).toEqual(Object.values(state.mapping));
  expect((await page.evaluate(() => window.__bookshelf!.checkCovers())).missing).toEqual([]);
});

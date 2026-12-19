// P3-2: books with a cover and no blurhash get one in the background after the library loads
// (plans/phase-3.md contract 3), without changing their revision or date_modified.
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, SAMPLE_BLUR_HASH } from '../helpers/library';

type Row = { id: number; blur_hash: string | null; date_modified: string; rev: number };

const rows = async (page: Page) => {
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  return page.evaluate(
    async () =>
      (await window.__bookshelf!.db.select(
        'SELECT b.id, b.blur_hash, b.date_modified, r.rev FROM booksTable b ' +
          'JOIN web_book_rev r ON r.book_id = b.id ORDER BY b.id',
      )) as unknown as Row[],
  );
};

test('missing blurhashes are filled in after load; nothing else changes', async ({ page }) => {
  await restoreLibrary(page, [
    { id: 1, title: 'No hash', status: 0, cover: 1, blurHash: null },
    { id: 2, title: 'No hash either', status: 0, cover: 2, blurHash: null },
    { id: 3, title: 'Has a hash', status: 0, cover: 3 },
    { id: 4, title: 'No cover', status: 0 },
  ]);
  const before = await rows(page);
  expect(before.map((r) => r.blur_hash)).toEqual([null, null, SAMPLE_BLUR_HASH, null]);
  await page.goto('/');
  await expect
    .poll(async () => (await rows(page)).map((r) => r.blur_hash !== null), { timeout: 15_000 })
    .toEqual([true, true, true, false]);
  const after = await rows(page);
  expect(after[0]!.blur_hash).toMatch(/^[0-9A-Za-z#$%*+,\-.:;=?@[\]^_{|}~]{12}$/); // 2x2 components
  expect(after[2]!.blur_hash).toBe(SAMPLE_BLUR_HASH); // an existing hash is left alone
  expect(after.map((r) => [r.date_modified, r.rev])).toEqual(
    before.map((r) => [r.date_modified, r.rev]),
  );
});

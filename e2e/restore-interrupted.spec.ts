import { expect, test } from './fixtures';
import { strToU8, zipSync, type Zippable } from 'fflate';

function backup(n: number, coverBytes: number): string {
  const files: Zippable = {};
  const books = [];
  for (let id = 1; id <= n; id++) {
    books.push(
      JSON.stringify({
        id,
        title: `Book ${id}`,
        author: 'A',
        status: 0,
        favourite: 0,
        deleted: 0,
        has_cover: 1,
        book_type: 'paperback',
        readings: '',
        date_added: '2026-01-01T00:00:00.000',
        date_modified: '2026-01-01T00:00:00.000',
      }),
    );
    const jpg = new Uint8Array(coverBytes);
    jpg.set([0xff, 0xd8, 0xff, id & 0xff]);
    files[`${id}.jpg`] = [jpg, { level: 0 }];
  }
  files['books.backup'] = strToU8(books.join('@@@@@'));
  files['info.txt'] = strToU8('App version: test\nBackup version: 5');
  return Buffer.from(zipSync(files)).toString('base64');
}

test('a restore interrupted by closing the page leaves a consistent library', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('book-count')).toBeVisible();
  await page.evaluate((b64) => window.__bookshelf!.restoreBase64(b64), backup(1, 2_000));
  await page.reload();
  await expect(page.getByTestId('book-count')).toHaveText('1 books');

  // A safety copy to keep.
  const copies = () =>
    page.evaluate(async () => {
      const { db, library } = window.__bookshelf!;
      const rows = await db.select("SELECT value FROM web_meta WHERE key = 'safety_copy'");
      return { current: rows[0]?.value, files: await library.safetyCopies.list() };
    });
  await page.evaluate(
    async (b64) => {
      const { library } = window.__bookshelf!;
      // Under the library lock: the startup cleanup may still be running.
      await navigator.locks.request('bookshelf:library', async () => {
        await window.__bookshelf!.db.exec(
          "INSERT INTO web_meta (key, value) VALUES ('safety_copy', 'kept.backup')",
        );
        await library.safetyCopies.write(
          'kept.backup',
          Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
        );
      });
    },
    backup(2, 10),
  );

  // Start a restore that is provably still running (covers written, not committed), then kill
  // the page by reloading.
  await page.evaluate((b64) => window.__bookshelf!.startStalledRestore(b64, 20), backup(50, 5_000));
  expect((await copies()).files).toHaveLength(2);
  await page.reload();

  // Nothing was committed: the old library is intact.
  await expect(page.getByTestId('book-count')).toHaveText('1 books');
  // Startup cleanup removed the partial cover generation.
  await expect
    .poll(
      async () => (await page.evaluate(() => window.__bookshelf!.checkCovers())).generations.length,
    )
    .toBe(1);
  // The previous safety copy is still the current one; the interrupted restore's is gone.
  await expect.poll(copies).toEqual({ current: 'kept.backup', files: ['kept.backup'] });
  const check = await page.evaluate(() => window.__bookshelf!.checkCovers());
  expect(check.missing).toEqual([]);
  expect(check.generations).toEqual([check.generation]);
});

test('export after restore round-trips through the browser storage', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('book-count')).toBeVisible();
  await page.evaluate((b64) => window.__bookshelf!.restoreBase64(b64), backup(3, 5_000));
  const exported = await page.evaluate(() => window.__bookshelf!.exportBase64());
  await page.evaluate((b64) => window.__bookshelf!.restoreBase64(b64), exported);
  await page.reload();
  await expect(page.getByTestId('book-count')).toHaveText('3 books');
  expect((await page.evaluate(() => window.__bookshelf!.checkCovers())).missing).toEqual([]);
});

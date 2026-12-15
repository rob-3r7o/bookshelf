import { expect, test } from '@playwright/test';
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

  // Start a big restore and reload while it is writing covers.
  const big = backup(150, 40_000);
  await page.evaluate((b64) => {
    void window.__bookshelf!.restoreBase64(b64).catch(() => undefined);
  }, big);
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.getByTestId('book-count')).toBeVisible();

  const n = Number((await page.getByTestId('book-count').textContent())?.split(' ')[0]);
  expect([1, 150]).toContain(n); // all or nothing
  // Startup cleanup removes partial cover generations; covers of current books all exist.
  await expect
    .poll(
      async () => (await page.evaluate(() => window.__bookshelf!.checkCovers())).generations.length,
    )
    .toBe(1);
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

import { expect, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

const backup = zipSync({
  'books.backup': strToU8(
    [
      JSON.stringify(book(1, 'Alpha', true)),
      JSON.stringify(book(2, 'Beta')),
      JSON.stringify(book(3, 'Gamma')),
    ].join('@@@@@'),
  ),
  'challenges.backup': strToU8(JSON.stringify({ year: 2026, books: 3, pages: null })),
  '1.jpg': new Uint8Array([255, 216, 255, 217]),
  'info.txt': strToU8('App version: test\nBackup version: 5'),
});

function book(id: number, title: string, cover = false) {
  return {
    id,
    title,
    subtitle: null,
    author: 'Author',
    description: null,
    status: 0,
    rating: null,
    favourite: 0,
    deleted: 0,
    pages: null,
    publisher: null,
    publication_year: null,
    isbn: null,
    olid: null,
    tags: null,
    my_review: null,
    notes: null,
    blur_hash: null,
    has_cover: cover ? 1 : 0,
    book_type: 'paperback',
    readings: '',
    date_added: '2026-01-01T00:00:00',
    date_modified: '2026-01-01T00:00:00',
  };
}

test('import, export and storage fingerprint survive reload', async ({ page }) => {
  await page.goto('/#/dev/backup');
  await page.getByRole('button', { name: 'Import backup' }).click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'renamed.data',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(backup),
  });
  await expect(
    page.getByText(/This replaces your whole library \(0 active books now\)/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.getByText(/Restored: 3 books, 1 covers/)).toBeVisible();
  await page.goto('/');
  await expect(page.getByTestId('book-count')).toContainText('3 books');

  await page.goto('/#/dev/backup');
  const downloadWait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const download = await downloadWait;
  const stream = await download.createReadStream();
  const chunks: Uint8Array[] = [];
  if (stream) for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const { unzipSync, strFromU8 } = await import('fflate');
  const merged = Buffer.concat(chunks);
  const files = unzipSync(new Uint8Array(merged.buffer, merged.byteOffset, merged.byteLength));
  expect(files['books.backup']).toBeTruthy();
  expect(strFromU8(files['info.txt']!)).toContain('Backup version: 5');

  await page.getByRole('button', { name: 'Import backup' }).click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'bad.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('broken'),
  });
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: /not a valid backup/ })).toBeVisible();
  await page.goto('/');
  await expect(page.getByTestId('book-count')).toContainText('3 books');

  await page.goto('/#/dev/storage');
  const fingerprint = await page.getByTestId('library-fingerprint').textContent();
  await page.reload();
  await expect(page.getByTestId('library-fingerprint')).toHaveText(fingerprint!);
});

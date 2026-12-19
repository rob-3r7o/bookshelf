// Legacy Android backups restored in the browser: v3 goes through the DB worker's
// readDetached request (sqlite3_deserialize), which Node tests can't exercise.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from './fixtures';

const fixture = (name: string) =>
  readFileSync(resolve(import.meta.dirname, '../tests/fixtures', name)).toString('base64');

for (const name of ['openreads_3_synthetic.backup', 'Openreads-4-synthetic.backup']) {
  test(`restores ${name} and survives a reload`, async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('book-count')).toBeVisible();
    const report = await page.evaluate(
      ([n, b64]) => window.__bookshelf!.restoreFileBase64(n, b64),
      [name, fixture(name)] as const,
    );
    expect(report.books).toBe(4);
    await page.reload();
    await expect(page.getByTestId('book-count')).toBeVisible();
    const check = await page.evaluate(() => window.__bookshelf!.checkCovers());
    expect(check.missing).toEqual([]);
  });
}

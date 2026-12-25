// Undoing the last CSV import: from its report, from the entry in the backup settings, with the
// keyboard alone, and what takes the offer away. Made-up books only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '../fixtures';
import { useLanguage } from '../helpers/language';
import { layoutProblems } from '../helpers/layout';
import { backupOf, restoreLibrary, sampleCover, type BookSpec } from '../helpers/library';

const OWN: BookSpec[] = [
  { id: 1, title: 'A Shelf of One', status: 0, cover: 1 },
  { id: 2, title: 'Thrown Out', status: 2, deleted: true },
];
const OWN_TITLES = OWN.map((b) => b.title);
const CSV = [
  'title,author_text,isbn_10,isbn_13,openlibrary_key,rating,review_content',
  'Paper Harbour,Mina Dorval,,,,4,A calm one.',
  'The Slow Kettle,Otto Brandvik,,,,,',
  'Nine Small Doors,Mina Dorval,,,,2.5,',
].join('\n');
const CSV_TITLES = ['Paper Harbour', 'The Slow Kettle', 'Nine Small Doors'];

const settings = (page: Page) => page.getByTestId('route-settings-backup');
const importTile = (page: Page) => settings(page).getByRole('button', { name: /BookWyrm/ });
const entry = (page: Page) => settings(page).getByRole('button', { name: /^Undo last import/ });
const summary = (page: Page) => page.getByRole('dialog', { name: 'Import summary' });
const question = (page: Page) => page.getByRole('dialog', { name: 'Are you sure?' });
const importReport = (page: Page) => page.getByTestId('import-report');
const undoReport = (page: Page) => page.getByTestId('undo-report');
const button = (within: Locator, name: string) => within.getByRole('button', { name, exact: true });

async function open(page: Page) {
  await page.goto('/settings/backup');
  await expect(settings(page)).toBeVisible();
  await page.waitForFunction(() => window.__bookshelf !== undefined);
}
const titles = (page: Page) =>
  page.evaluate(async () =>
    (await window.__bookshelf!.db.select('SELECT title FROM booksTable ORDER BY id')).map((b) =>
      String(b.title),
    ),
  );
async function importCsv(page: Page) {
  await page
    .getByTestId('csv-input-bookwyrm')
    .setInputFiles({ name: 'books.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await button(summary(page), 'Import').click();
  await expect(importReport(page)).toContainText('Books added: 3');
}
const fits = (page: Page) => expect.poll(() => layoutProblems(page)).toEqual([]);
/** What `layoutProblems` takes for a strip that may scroll, like tabs: text must not do that. */
const nothingSideways = (within: Locator) =>
  expect
    .poll(() =>
      within.evaluate((root) =>
        [root, ...root.querySelectorAll('*')]
          .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowX))
          .filter((el) => el.scrollWidth > el.clientWidth)
          .map((el) => `${el.className}: ${el.scrollWidth} in ${el.clientWidth}`),
      ),
    )
    .toEqual([]);

for (const vp of [
  { name: 'phone 360x740', width: 360, height: 740, hasTouch: true },
  { name: 'desktop 1440x900', width: 1440, height: 900, hasTouch: false },
]) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.hasTouch });
    test.beforeEach(async ({ page }) => {
      await restoreLibrary(page, OWN);
      await open(page);
    });

    test('from the report: asks, removes the books with their covers, reports', async ({
      page,
    }) => {
      await importCsv(page);
      const undo = button(importReport(page), 'Undo last import');
      await expect(undo).toBeInViewport({ ratio: 1 });
      await expect(entry(page)).toHaveCount(1); // only the one in the report
      await fits(page);
      // One book gets a cover, one goes to the trash: neither is a change.
      await page.evaluate(
        async ([cover]) => {
          const { db, library } = window.__bookshelf!;
          const [first, second] = await db.select('SELECT id FROM booksTable WHERE id > 2');
          await window.__bookshelf!.replaceCoverWithoutGc(Number(first!.id), cover);
          await db.exec('UPDATE booksTable SET deleted = 1 WHERE id = ?', [Number(second!.id)]);
          library.events.emit({ kind: 'books' });
        },
        [sampleCover(2).toString('base64')] as const,
      );

      await undo.click();
      await expect(question(page)).toContainText('Books that will be deleted for good: 3');
      await expect(question(page)).not.toContainText('Books that stay');
      await expect(question(page)).toContainText('You can import the file again at any time.');
      await expect(button(question(page), 'Cancel')).toBeFocused();
      await fits(page);
      await button(question(page), 'Cancel').click();
      await expect(question(page)).toHaveCount(0);
      await expect(undo).toBeFocused();
      expect(await titles(page)).toEqual([...OWN_TITLES, ...CSV_TITLES]);

      await undo.click();
      await button(question(page), 'Delete books').click();
      await expect(undoReport(page)).toHaveText('Import undoneBooks deleted for good: 3');
      await expect(question(page)).toHaveCount(0);
      await expect(undoReport(page)).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('status')).toHaveText('Import undone');
      await expect(entry(page)).toHaveCount(0);
      await expect(importTile(page)).toBeFocused();
      await fits(page);
      expect(await titles(page)).toEqual(OWN_TITLES);
      const covers = await page.evaluate(() => window.__bookshelf!.coverState());
      expect(Object.keys(covers.mapping)).toEqual(['1']);
      expect(covers.files).toEqual([covers.mapping[1]]);

      // The same file again, as the question says.
      await button(undoReport(page), 'Close').click();
      await importCsv(page);
      expect(await titles(page)).toEqual([...OWN_TITLES, ...CSV_TITLES]);
    });

    test('later, from the entry: a book that was changed since stays', async ({ page }) => {
      await importCsv(page);
      await button(importReport(page), 'Close').click();
      await expect(entry(page)).toContainText('Books: 3');
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(page.getByTestId('route-settings')).toBeVisible();
      await page.reload();
      await page.waitForFunction(() => window.__bookshelf !== undefined);
      const changed = await page.evaluate(async () => {
        const { db } = window.__bookshelf!;
        const rows = await db.select("SELECT id FROM booksTable WHERE title = 'Nine Small Doors'");
        return Number(rows[0]!.id);
      });
      await page.goto(`/book/${changed}`);
      const heart = page.getByRole('button', { name: 'Favourite' });
      await heart.click();
      await expect(heart).toHaveAttribute('aria-pressed', 'true');

      await open(page);
      await expect(entry(page)).toContainText('Books: 2');
      await expect(entry(page)).toContainText(String(new Date().getFullYear()));
      await fits(page);
      await entry(page).click();
      await expect(question(page)).toContainText('Books that will be deleted for good: 2');
      await expect(question(page)).toContainText(
        'Books that stay because they were changed since: 1',
      );
      await fits(page);
      await button(question(page), 'Delete books').click();
      await expect(undoReport(page)).toContainText('Books deleted for good: 2');
      await expect(undoReport(page)).toContainText('changed since: 1');
      await expect(undoReport(page)).toBeInViewport({ ratio: 1 });
      expect(await titles(page)).toEqual([...OWN_TITLES, 'Nine Small Doors']);
      await expect(entry(page)).toHaveCount(0);
      await page.reload();
      await expect(importTile(page)).toBeVisible();
      await expect(entry(page)).toHaveCount(0);
    });

    test('with the keyboard alone', async ({ page }) => {
      const focused = page.locator(':focus');
      const tabTo = async (target: Locator) => {
        await expect(target).toBeVisible();
        for (let i = 0; i < 40; i++) {
          if (await target.evaluate((el) => el === document.activeElement)) return;
          await page.keyboard.press('Tab');
        }
        await expect(target).toBeFocused();
      };
      // Well before the key: the browser closes a file dialog that nobody listens for yet.
      const chooser = page.waitForEvent('filechooser');
      await tabTo(importTile(page));
      await page.keyboard.press('Enter');
      await (
        await chooser
      ).setFiles({ name: 'books.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
      await tabTo(button(summary(page), 'Import'));
      await page.keyboard.press('Enter');
      const undo = button(importReport(page), 'Undo last import');
      await tabTo(undo);
      // It is there at once, and works when the library has been read.
      await expect(undo).not.toHaveAttribute('aria-disabled', 'true');
      await page.keyboard.press('Enter');
      await expect(button(question(page), 'Cancel')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(question(page)).toHaveCount(0);
      await expect(undo).toBeFocused();

      // The report away, then the entry.
      await tabTo(button(importReport(page), 'Close'));
      await page.keyboard.press('Enter');
      await expect(importTile(page)).toBeFocused();
      await tabTo(entry(page));
      await expect(focused).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Space');
      await expect(button(question(page), 'Cancel')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(button(question(page), 'Delete books')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(undoReport(page)).toBeVisible();
      expect(await titles(page)).toEqual(OWN_TITLES);
      await expect(entry(page)).toHaveCount(0);
      await expect(importTile(page)).toBeFocused();
      await tabTo(button(undoReport(page), 'Close'));
      await page.keyboard.press('Enter');
      await expect(undoReport(page)).toHaveCount(0);
      await expect(importTile(page)).toBeFocused();
    });

    test('no entry after a restore, nor after getting the safety copy back', async ({ page }) => {
      await importCsv(page);
      await button(importReport(page), 'Close').click();
      await expect(entry(page)).toBeVisible();
      await page.getByTestId('restore-input').setInputFiles({
        name: 'mine.backup',
        mimeType: 'application/octet-stream',
        buffer: backupOf([{ id: 3, title: 'From the Backup', status: 0 }]),
      });
      await button(question(page), 'Restore backup').click();
      await expect(page).toHaveURL('/');
      expect(await titles(page)).toEqual(['From the Backup']);
      const noEntry = async () => {
        await open(page);
        await expect(button(settings(page), 'Restore safety copy')).toBeVisible();
        const records = await page.evaluate(() =>
          window.__bookshelf!.db.select("SELECT * FROM web_meta WHERE key = 'last_import'"),
        );
        expect(records).toEqual([]);
        await expect(entry(page)).toHaveCount(0);
      };
      await noEntry();
      await button(settings(page), 'Restore safety copy').click();
      await button(question(page), 'Restore backup').click();
      await expect(page).toHaveURL('/');
      expect(await titles(page)).toEqual([...OWN_TITLES, ...CSV_TITLES]);
      await noEntry();
    });
  });
}

test.describe('fits at 320 px with 200% text', () => {
  test.use({ viewport: { width: 320, height: 640 } });
  for (const tag of ['de-DE', 'fr-FR', 'es-ES', 'it-IT', 'ar-SA'])
    test(tag, async ({ page }) => {
      // All of the Arabic title is seen, but its font in Firefox has lines so much taller than the
      // title's that, at this size, the check takes it for cut off.
      const known = tag === 'ar-SA' ? 'cut off: h1' : null;
      const fitsLarge = () =>
        expect
          .poll(async () =>
            (await layoutProblems(page)).filter((p) => known === null || !p.startsWith(known)),
          )
          .toEqual([]);
      await useLanguage(page, tag);
      await restoreLibrary(page, OWN);
      await open(page);
      await page.getByTestId('csv-input-openreads').setInputFiles({
        name: 'books.csv',
        mimeType: 'text/csv',
        buffer: readFileSync(join('tests', 'fixtures', 'csv', 'openreads-full.csv')),
      });
      const dialog = page.getByRole('dialog');
      await dialog.locator('.MuiDialogActions-root button').last().click();
      await expect(importReport(page)).toBeVisible();
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      const undo = importReport(page).locator('button[aria-haspopup=dialog]');
      await undo.scrollIntoViewIfNeeded();
      await fitsLarge();
      await nothingSideways(importReport(page));
      await undo.click();
      await expect(dialog.locator('button').first()).toBeFocused();
      await fitsLarge();
      await nothingSideways(dialog);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await importReport(page).locator('.MuiAlert-action button').click();
      const tiles = settings(page).locator('section').filter({ hasText: 'BookWyrm' });
      const last = tiles.locator('li button').nth(5); // after the export and the four imports
      await last.scrollIntoViewIfNeeded();
      await fitsLarge();
      await last.click();
      await dialog.locator('button').last().click();
      await expect(undoReport(page)).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await fitsLarge();
      await nothingSideways(undoReport(page));
      expect(await titles(page)).toEqual(OWN_TITLES);
    });
});

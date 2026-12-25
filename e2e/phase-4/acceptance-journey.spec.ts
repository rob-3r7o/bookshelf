// P4-10: one synthetic library across statistics, goals, poster export, book edits and restore.
// Every request outside the app origin is blocked; no Open Library service is involved.
import { readFile } from 'node:fs/promises';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { expect, test, type Locator, type Page } from '../fixtures';
import { backupOf, restoreLibrary } from '../helpers/library';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
});

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 80; i++) {
      if (await target.evaluate((el) => el === document.activeElement)) return;
      await page.keyboard.press(key);
    }
  }
  await expect(target).toBeFocused();
}

// Focuses the first segment of a date input. tabTo may arrive with Shift+Tab, which lands on the
// last part of the field, so step back out of it and enter it once with a forward Tab.
async function tabToFirstSegment(page: Page, target: Locator) {
  await tabTo(page, target);
  await expect(async () => {
    await page.keyboard.press('Shift+Tab');
    expect(await target.evaluate((el) => el === document.activeElement)).toBe(false);
  }).toPass({ intervals: [0] });
  await page.keyboard.press('Tab');
  await expect(target).toBeFocused();
}

async function activate(page: Page, target: Locator) {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

async function saveBook(page: Page) {
  await activate(page, page.getByTestId('save-button'));
  // The form returns to detail only after the guarded save has completed.
  await expect(page).toHaveURL(/\/book\/1$/);
}

async function expectDeleted(page: Page, deleted: 0 | 1) {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const [row] = await window.__bookshelf!.db.select(
          'SELECT deleted FROM booksTable WHERE id = 1',
        );
        return row?.deleted;
      }),
    )
    .toBe(deleted);
}

async function fits(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    )
    .toBe(true);
}

function restoredBackup() {
  const files = unzipSync(
    backupOf([{ id: 8, title: 'Restored reading', status: 0, finishYear: 2026, pages: 75 }]),
  );
  files['challenges.backup'] = strToU8(JSON.stringify({ year: 2026, books: 8, pages: 800 }));
  return Buffer.from(zipSync(files)).toString('base64');
}

for (const viewport of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`P4 acceptance at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport, reducedMotion: 'reduce', locale: 'en-US' });

    test('keyboard journey stays coherent through edit, trash, restore and reload', async ({
      page,
    }) => {
      test.slow(); // The longest journey: about 10 s alone, over 30 s beside other test runs.
      await restoreLibrary(page, [
        { id: 1, title: 'Journey cover', status: 0, finishYear: 2026, pages: 100, cover: 1 },
        { id: 2, title: 'Journey paper', status: 0, finishYear: 2026, pages: 200 },
        { id: 3, title: 'Undated read', status: 0, pages: 50 },
        { id: 4, title: 'Later', status: 2 },
      ]);
      await page.goto('/statistics?year=all');
      await expect(page.getByRole('heading', { name: 'All books by status' })).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Finished books', exact: true }).locator('..'),
      ).toContainText('3');
      await fits(page);

      const year = page.getByRole('combobox', { name: 'Statistics year' });
      await activate(page, year);
      await expect(page.getByRole('option', { selected: true })).toBeFocused();
      // 2026 stays the oldest selectable year after the current year rolls over.
      await page.keyboard.press('End');
      await expect(page.getByRole('option', { name: '2026' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/statistics\?year=2026/);
      await expect(
        page.getByRole('heading', { name: 'Finished books', exact: true }).locator('..'),
      ).toContainText('2');
      await expect(
        page.getByRole('heading', { name: 'Finished pages', exact: true }).locator('..'),
      ).toContainText('300');
      const booksTableButton = page
        .getByRole('button', { name: 'Show monthly data table' })
        .first();
      await activate(page, booksTableButton);
      const booksTable = page.getByRole('table', { name: 'Finished books by month' });
      await expect(booksTable.getByRole('rowheader')).toHaveCount(12);
      await expect(booksTable.locator('tbody tr').first().getByRole('cell').last()).toHaveText('2');
      await expect(booksTable.getByRole('columnheader')).toHaveText([
        'Month',
        'Paper books',
        'E-books',
        'Audiobooks',
        'Total',
      ]);
      await fits(page);

      const editGoal = page.getByRole('button', { name: 'Edit goal' });
      await activate(page, editGoal);
      const booksGoal = page.getByRole('textbox', { name: 'Finished books challenge' });
      await tabTo(page, booksGoal);
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('4');
      const usePages = page.getByRole('checkbox', { name: 'Add pages goal?' });
      await tabTo(page, usePages);
      await page.keyboard.press('Space');
      const pagesGoal = page.getByRole('textbox', { name: 'Finished pages challenge' });
      await tabTo(page, pagesGoal);
      await page.keyboard.type('500');
      await activate(page, page.getByRole('button', { name: 'Save', exact: true }));
      const dialog = page.getByRole('dialog', { name: 'Are you sure?' });
      await expect(dialog.getByRole('button', { name: 'No' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog.getByRole('button', { name: 'No' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: 'Yes' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(editGoal).toBeFocused();
      await expect(page.getByText('Finished books challenge: 2 of 4')).toBeVisible();
      await expect(page.getByText('Finished pages challenge: 300 of 500')).toBeVisible();

      await activate(page, page.getByRole('link', { name: 'Share your year in books' }));
      await expect(page).toHaveURL(/statistics\/year\/2026/);
      await expect(page.getByText('Matching readings: 2')).toBeVisible();
      await activate(page, page.getByRole('button', { name: 'Customize' }));
      for (const [label, key, option] of [
        ['Rating', 'ArrowDown', '0.5+'],
        ['Sort by', 'ArrowDown', 'Rating'],
        ['Sort direction', 'Home', 'Oldest or lowest first'],
        ['Poster theme', 'End', 'Light mode'],
      ] as const) {
        const select = page.getByRole('combobox', { name: label, exact: true });
        await activate(page, select);
        await expect(page.getByRole('option', { selected: true })).toBeFocused();
        await page.keyboard.press(key);
        const choice = page.getByRole('option', { name: option, exact: true });
        await expect(choice).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(select).toBeFocused();
      }
      for (const name of [
        'Show only books with covers',
        'Hide re-reads',
        'Finished pages challenge',
      ]) {
        const checkbox = page.getByRole('checkbox', { name });
        await tabTo(page, checkbox);
        await page.keyboard.press('Space');
        await expect(checkbox).toBeChecked();
      }
      const booksTarget = page.getByRole('checkbox', { name: 'Finished books challenge' });
      await expect(booksTarget).toBeChecked();
      await tabTo(page, booksTarget);
      await page.keyboard.press('Space');
      await expect(booksTarget).not.toBeChecked();
      await page.keyboard.press('Space');
      await expect(booksTarget).toBeChecked();
      await expect(page.getByText('Matching readings: 1')).toBeVisible();
      await expect(page.getByTestId('summary-poster')).toContainText('Finished books: 2 / 4');
      await fits(page);
      await page.reload();
      await expect(page.getByText('Matching readings: 1')).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/statistics\?year=2026/);
      await page.goForward();
      await expect(page.getByText('Matching readings: 1')).toBeVisible();
      await expect(page.getByText('Poster image is ready')).toBeVisible();
      const download = page.getByRole('button', { name: 'Download PNG' });
      await tabTo(page, download);
      const pendingDownload = page.waitForEvent('download');
      await page.keyboard.press('Enter');
      const file = await pendingDownload;
      expect(file.suggestedFilename()).toBe('bookshelf_2026.png');
      const bytes = await readFile(await file.path());
      expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1920]);

      // The summary's text list links to the live book. Edit via the normal book form.
      await activate(page, page.getByRole('link', { name: 'Journey cover' }));
      await expect(page).toHaveURL(/\/book\/1$/);
      await activate(page, page.getByTestId('book-menu-button'));
      await expect(page.getByRole('menuitem', { name: 'Edit book' })).toBeFocused();
      await page.keyboard.press('Enter');
      const pages = page.getByRole('textbox', { name: 'Number of pages' });
      await tabTo(page, pages);
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('400');
      const finish = page.getByRole('textbox', { name: 'Finish date', exact: true });
      // The first segment of the US date input is the month.
      await tabToFirstSegment(page, finish);
      await expect(finish).toHaveValue('2026-01-09');
      await page.keyboard.type('02');
      await expect(finish).toHaveValue('2026-02-09');
      await saveBook(page);
      await page.goto('/statistics?year=2026');
      await expect(
        page.getByRole('heading', { name: 'Finished pages', exact: true }).locator('..'),
      ).toContainText('600');
      await expect(page.getByText('Finished pages challenge: 600 of 500')).toBeVisible();
      const showTable = page.getByRole('button', { name: 'Show monthly data table' });
      await expect(showTable).toHaveCount(2);
      for (const [table, january, february] of [
        [booksTable, '1', '1'],
        [page.getByRole('table', { name: 'Finished pages by month' }), '200', '400'],
      ] as const) {
        await activate(page, showTable.first());
        for (const [month, total] of [
          ['January', january],
          ['February', february],
        ] as const) {
          const row = table
            .getByRole('row')
            .filter({ has: page.getByRole('rowheader', { name: month }) });
          await expect(row.getByRole('cell')).toHaveText([total, '0', '0', total]);
        }
      }
      await fits(page);
      await activate(page, page.getByRole('link', { name: 'Share your year in books' }));
      await expect(page.getByTestId('summary-poster')).toContainText('Finished pages: 600');

      await page.goto('/book/1');
      await activate(page, page.getByTestId('book-menu-button'));
      await expect(page.getByRole('menuitem', { name: 'Edit book' })).toBeFocused();
      await page.keyboard.press('Enter');
      await tabTo(page, page.getByRole('radio', { name: 'Finished', exact: true }));
      await page.keyboard.press('ArrowRight');
      await expect(page.getByRole('radio', { name: 'In progress' })).toBeChecked();
      await saveBook(page);
      await page.goto('/statistics?year=2026');
      await expect(
        page.getByRole('heading', { name: 'Finished books', exact: true }).locator('..'),
      ).toContainText('1');
      await page.goto('/book/1');
      await activate(page, page.getByTestId('book-menu-button'));
      await expect(page.getByRole('menuitem', { name: 'Edit book' })).toBeFocused();
      await page.keyboard.press('Enter');
      await tabTo(page, page.getByRole('radio', { name: 'In progress' }));
      await page.keyboard.press('ArrowLeft');
      await expect(page.getByRole('radio', { name: 'Finished', exact: true })).toBeChecked();
      await saveBook(page);
      await page.goto('/statistics?year=2026');
      await expect(
        page.getByRole('heading', { name: 'Finished books', exact: true }).locator('..'),
      ).toContainText('2');

      await page.goto('/book/1');
      await activate(page, page.getByTestId('book-menu-button'));
      await expect(page.getByRole('menuitem', { name: 'Edit book' })).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: 'Delete book', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      const deleteDialog = page.getByRole('dialog', { name: 'Delete this book?' });
      await expect(deleteDialog.getByRole('button', { name: 'No' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(deleteDialog.getByRole('button', { name: 'Yes' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).not.toHaveURL(/\/book\/1$/);
      await expectDeleted(page, 1);
      await page.goto('/statistics?year=2026');
      await expect(
        page.getByRole('heading', { name: 'Finished books', exact: true }).locator('..'),
      ).toContainText('1');
      await page.goto('/book/1');
      await activate(page, page.getByTestId('book-menu-button'));
      await expect(page.getByRole('menuitem', { name: 'Edit book' })).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: 'Restore book' })).toBeFocused();
      await page.keyboard.press('Enter');
      const restoreDialog = page.getByRole('dialog', { name: 'Restore this book?' });
      await expect(restoreDialog.getByRole('button', { name: 'Yes' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expectDeleted(page, 0);
      await page.goto('/statistics?year=2026');
      await expect(
        page.getByRole('heading', { name: 'Finished books', exact: true }).locator('..'),
      ).toContainText('2');

      await page.evaluate(
        (data) => window.__bookshelf!.restoreFileBase64('p4-10.backup', data),
        restoredBackup(),
      );
      await expect(
        page.getByRole('heading', { name: 'Finished pages', exact: true }).locator('..'),
      ).toContainText('75');
      await expect(page.getByText('Finished books challenge: 1 of 8')).toBeVisible();
      await expect(page.getByText('Finished pages challenge: 75 of 800')).toBeVisible();
      await page.reload();
      await expect(page.getByText('Finished books challenge: 1 of 8')).toBeVisible();
      await fits(page);
    });
  });
}

test('no-goal poster keeps full totals while reread filtering and the 52-tile cap change matches', async ({
  page,
}) => {
  const books = Array.from({ length: 53 }, (_, index) => ({
    id: index + 1,
    title: `Synthetic reading ${index + 1}`,
    status: 0,
    finishYear: 2026,
    pages: 100,
  }));
  const files = unzipSync(backupOf(books));
  const rows = new TextDecoder().decode(files['books.backup']).split('@@@@@');
  const first = JSON.parse(rows[0]!) as { readings: string };
  first.readings += ';2026-03-01T00:00:00.000|2026-03-09T00:00:00.000|';
  rows[0] = JSON.stringify(first);
  files['books.backup'] = strToU8(rows.join('@@@@@'));
  await restoreLibrary(page, []);
  await page.evaluate(
    (data) => window.__bookshelf!.restoreFileBase64('p4-10-many.backup', data),
    Buffer.from(zipSync(files)).toString('base64'),
  );
  await page.evaluate(() => window.__bookshelf!.library.challenges.save(null));
  await page.goto('/statistics/year/2026');
  const firstBook = page.getByRole('listitem').filter({
    has: page.getByRole('link', { name: 'Synthetic reading 1', exact: true }),
  });
  await expect(firstBook).toHaveCount(2);
  await expect(firstBook).toContainText(['January 9, 2026', 'March 9, 2026']);
  await expect(page.getByText('Matching readings: 54')).toBeVisible();
  await expect(page.getByText('Poster tiles: 52 of 54 matching readings')).toBeVisible();
  const poster = page.getByTestId('summary-poster');
  await expect(poster).toContainText('Finished books: 54');
  await expect(poster).toContainText('Finished pages: 5400');
  await expect(poster).not.toContainText(' / ');
  await activate(page, page.getByRole('button', { name: 'Customize' }));
  const hide = page.getByRole('checkbox', { name: 'Hide re-reads' });
  await tabTo(page, hide);
  await page.keyboard.press('Space');
  await expect(page.getByText('Matching readings: 53')).toBeVisible();
  await expect(firstBook).toHaveCount(1);
  await expect(firstBook).toContainText('March 9, 2026');
  await expect(page.getByText('Poster tiles: 52 of 53 matching readings')).toBeVisible();
  await expect(poster).toContainText('Finished books: 54');
  await fits(page);
});

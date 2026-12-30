// P5A-9: CSV export and the four imports, on the committed synthetic fixtures. The books written
// are compared, not only counted.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '../fixtures';
import { backupFromHome } from '../helpers/backup-page';
import { restoreLibrary } from '../helpers/library';

// The app's service worker would carry the cross-origin cover requests past `page.route`.
test.use({ serviceWorkers: 'block' });

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740, hasTouch: true },
  { name: 'desktop 1440x900', width: 1440, height: 900, hasTouch: false },
] as const;

type Format = 'openreads' | 'goodreads' | 'bookwyrm' | 'storygraph';
const TILES: Record<Format, string> = {
  openreads: 'Import Openreads CSV',
  goodreads: 'Import Goodreads CSV',
  bookwyrm: 'Import BookWyrm CSV',
  storygraph: 'Import StoryGraph CSV',
};
const fixture = (name: string) => readFileSync(join('tests', 'fixtures', 'csv', name));

const section = (page: Page) => page.getByTestId('route-settings-backup');
const tile = (page: Page, name: string) =>
  section(page).getByRole('button', { name: new RegExp(`^${name}`) });
const summary = (page: Page) => page.getByRole('dialog', { name: 'Import summary' });
const shelfQuestion = (page: Page) =>
  page.getByRole('dialog', { name: 'Choose a shelf with not finished books:' });
const importReport = (page: Page) => page.getByTestId('import-report');
const csvError = (page: Page) => page.getByTestId('csv-error');
const path = (page: Page) => new URL(page.url()).pathname;

const noHorizontalScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

async function openBackup(page: Page) {
  await page.goto('/settings/backup');
  await expect(section(page)).toBeVisible();
  await page.waitForFunction(() => window.__bookshelf !== undefined);
}

async function emptyLibrary(page: Page) {
  await page.evaluate(async () => {
    const { db, library } = window.__bookshelf!;
    await db.exec('DELETE FROM booksTable');
    library.events.emit({ kind: 'all' });
  });
}

const books = (page: Page) =>
  page.evaluate(() => window.__bookshelf!.db.select('SELECT * FROM booksTable ORDER BY id'));
const titles = async (page: Page) => (await books(page)).map((b) => b.title);

async function pick(page: Page, format: Format, name: string, bytes: Buffer) {
  const chooser = page.waitForEvent('filechooser');
  await tile(page, TILES[format]).click();
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: bytes });
}

const confirm = (page: Page) => summary(page).getByRole('button', { name: 'Import' }).click();

/** Picks a fixture, confirms the summary and waits for the report. */
async function importFile(page: Page, format: Format, file: string) {
  await pick(page, format, file, fixture(file));
  await expect(summary(page)).toContainText(file);
  await confirm(page);
  await expect(importReport(page)).toBeVisible();
}

/** title, author, status, rating, ISBN: enough to tell that each book arrived as itself. */
const brief = async (page: Page) =>
  (await books(page)).map((b) => [b.title, b.author, b.status, b.rating, b.isbn]);

const EXPECTED: Record<Format, { file: string; trashed?: number; books: unknown[][] }> = {
  openreads: {
    file: 'openreads-full.csv',
    trashed: 1, // 'Half a Garden' is marked as deleted in the file
    books: [
      ["The Lantern Keeper's Almanac", 'Marguerite Okonkwo-Hale', 0, 45, '0306406152'],
      ['Maps of Nowhere', 'Dario Velez', 1, 33, '9780000000019'],
      ['Salt and Signal', 'Ines Haverford', 2, null, null],
      ['Half a Garden', 'Tomas Quill', 3, 0, '9780000000026'],
      ['Third Row', 'Pia Ndlovu', 0, 23, null],
      [' Spaced Title ', '  Lena Brandt', 0, 3, '0001234567'],
    ],
  },
  goodreads: {
    file: 'goodreads-synthetic.csv',
    books: [
      ['The Salt Orchard', 'Imogen Farrow, Teodor Brandt', 0, 40, '9780300259360'],
      ['Kites Over Quarry Hill', 'Nadia Okafor-Smythe', 1, null, null],
      ['A Field Guide to Small Hours', 'Lars Winterbourne', 2, 38, '0306406152'],
      ['The Long Quiet', 'Perpetua Lund', 3, 25, '9780000000125'],
      ['Odd, Unquoted "Binding" Tales', 'Ruaridh Vance', 0, 44, '0000000001'],
    ],
  },
  bookwyrm: {
    file: 'bookwyrm-synthetic.csv',
    books: [
      ['The Glass Cartographer', 'Odalys Brennan', 0, 45, '9781848872271'],
      ['Winter Ledger, Vol. 2', 'Ines Faulkner, Ola Berg', 1, null, null],
      ['Tidal Notes', 'Cormac Hale', 2, null, '067088040X'],
      ['The Unfinished Hour', 'Marit Solheim', 3, 23, '9780000000132'],
      ['Shelved Elsewhere', 'Yusuf Delacroix', 0, 30, '0000000001'],
    ],
  },
  storygraph: {
    file: 'storygraph_2026.csv',
    books: [
      ['Dune', 'Frank Herbert', 0, 43, '9780450000898'],
      ['Good Omens', 'Terry Pratchett, Neil Gaiman', 0, 50, '0060853980'],
      ['Cien años de soledad', 'Gabriel García Márquez', 1, null, '9780060114183'],
      ['Ulysses', 'James Joyce', 3, null, '0679455132'],
      ['Project Hail Mary', 'Andy Weir', 2, null, null],
      ['Advanced Dungeons & Dragons', 'Gary Gygax', 0, 30, null],
      ['The Name of the Wind', 'Patrick Rothfuss', 0, 45, null],
      ['Guns, Germs, and Steel', 'Jared Diamond', 2, null, '9780393038910'],
      ['Pride and Prejudice', 'Jane Austen', 0, 38, '9781502354310'],
    ],
  },
};

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.hasTouch,
      acceptDownloads: true,
    });

    test('each format imports its fixture after the summary', async ({ page }) => {
      await restoreLibrary(page, []);
      await openBackup(page);
      for (const [format, { file, books: expected, trashed = 0 }] of Object.entries(EXPECTED)) {
        await emptyLibrary(page);
        await pick(page, format as Format, file, fixture(file));
        await expect(summary(page)).toContainText(`Books found: ${expected.length}`);
        await expect(summary(page)).toContainText('in your library already: 0');
        expect(await books(page)).toEqual([]);
        await noHorizontalScroll(page);
        const TRASH = 'Marked as deleted in the file; they go to the trash:';
        if (trashed) await expect(summary(page)).toContainText(`${TRASH} ${trashed}`);
        else await expect(summary(page)).not.toContainText(TRASH);
        const button = summary(page).getByRole('button', { name: 'Import' });
        await (vp.hasTouch ? button.tap() : button.click());
        await expect(importReport(page)).toContainText(`Books added: ${expected.length - trashed}`);
        if (trashed) await expect(importReport(page)).toContainText(`${TRASH} ${trashed}`);
        else await expect(importReport(page)).not.toContainText(TRASH);
        expect((await books(page)).filter((b) => b.deleted === 1).map((b) => b.title)).toEqual(
          trashed ? ['Half a Garden'] : [],
        );
        await expect(importReport(page)).toContainText('already in the library: 0');
        await expect(importReport(page)).toContainText(
          'Do you want to try downloading missing covers',
        );
        expect(await brief(page)).toEqual(expected);
        await expect(tile(page, TILES[format as Format])).toBeFocused();
        await noHorizontalScroll(page);
        // Gone before the next one: it must not pass for the next report.
        if (format !== 'storygraph') {
          await importReport(page).getByRole('button', { name: 'Close' }).click();
          await expect(importReport(page)).toHaveCount(0);
        }
      }
      // "No" goes to the books, as in Dart.
      await importReport(page).getByRole('button', { name: 'No', exact: true }).click();
      await expect.poll(() => path(page)).toBe('/');
      await backupFromHome(page);
      await expect(section(page)).toBeVisible();
      await expect(importReport(page)).toHaveCount(0);
    });

    test('export, then import into an empty library, gives the same books', async ({ page }) => {
      await restoreLibrary(page, []);
      await openBackup(page);
      await importFile(page, 'openreads', 'openreads-full.csv');
      await page.evaluate(async () => {
        const { db, library } = window.__bookshelf!;
        await db.exec(
          `UPDATE booksTable SET subtitle = 'A; "sub", title', notes = 'one' || char(10) || 'two',
             tags = 'x|||||y' WHERE title = 'Third Row'`,
        );
        await db.exec("UPDATE booksTable SET deleted = 1 WHERE title = 'Salt and Signal'");
        library.events.emit({ kind: 'all' });
      });
      const COLUMNS = [
        'title',
        'subtitle',
        'author',
        'description',
        'status',
        'favourite',
        'deleted',
        'rating',
        'pages',
        'publisher',
        'publication_year',
        'isbn',
        'olid',
        'tags',
        'my_review',
        'notes',
        'book_type',
        'readings',
        'date_added',
        'date_modified',
      ];
      /**
       * A CSV cell cannot tell an empty text from none. The order of stored readings does not
       * matter: every load sorts them, as in Dart.
       */
      const value = (column: string, v: unknown) =>
        v === ''
          ? null
          : column === 'readings' && typeof v === 'string'
            ? v.split(';').sort().join(';')
            : v;
      const exported = async () =>
        (await books(page))
          .filter((b) => b.deleted !== 1)
          .map((b) => Object.fromEntries(COLUMNS.map((c) => [c, value(c, b[c])])));
      const before = await exported();
      // Two of the six are not exported: the one the fixture marks deleted, and the one above.
      expect(before.map((b) => b.title)).toEqual([
        "The Lantern Keeper's Almanac",
        'Maps of Nowhere',
        'Third Row',
        ' Spaced Title ',
      ]);
      expect(before[2]).toMatchObject({ subtitle: 'A; "sub", title', tags: 'x|||||y' });

      await tile(page, 'Export books as a CSV file').click();
      const report = page.getByTestId('csv-report');
      await expect(report).toContainText('CSV file created.');
      await expect(tile(page, 'Export books as a CSV file')).toBeFocused();
      const save = async () => {
        const waiting = page.waitForEvent('download');
        await report.getByRole('button', { name: 'Download', exact: true }).click();
        const download = await waiting;
        expect(download.suggestedFilename()).toMatch(/^Bookshelf-.*\.csv$/);
        return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
      };
      const first = await save();
      await noHorizontalScroll(page);
      // A CSV file is no backup.
      expect(await page.evaluate(() => localStorage.getItem('BackupReminder') ?? '')).not.toMatch(
        /"last_backup_at":\d/,
      );

      await emptyLibrary(page);
      await expect(report).toContainText('Your library changed since this file was created.');
      await pick(page, 'openreads', first.name, first.bytes);
      await confirm(page);
      await expect(importReport(page)).toContainText('Books added: 4');
      expect(await exported()).toEqual(before);
      // Exported again, it is the same file.
      await tile(page, 'Export books as a CSV file').click();
      // The report before it says the same, and its button goes away with it.
      await expect(report).not.toContainText('Your library changed since this file was created.');
      await expect(report).toContainText('CSV file created.');
      expect((await save()).bytes.toString('utf8')).toBe(first.bytes.toString('utf8'));
    });

    test('books already here are listed, and left out unless switched off', async ({ page }) => {
      await restoreLibrary(page, []);
      await openBackup(page);
      await importFile(page, 'bookwyrm', 'bookwyrm-synthetic.csv');
      const first = await titles(page);
      await page.evaluate(async () => {
        const { db } = window.__bookshelf!;
        await db.exec("DELETE FROM booksTable WHERE title = 'Tidal Notes'");
      });

      await pick(page, 'bookwyrm', 'again.csv', fixture('bookwyrm-synthetic.csv'));
      await expect(summary(page)).toContainText('in your library already: 4');
      for (const title of first.filter((t) => t !== 'Tidal Notes'))
        await expect(summary(page)).toContainText(String(title));
      await expect(summary(page)).not.toContainText('Tidal Notes');
      await expect(summary(page).getByRole('switch')).toBeChecked();
      // Added between the summary and the write: left out too.
      await page.evaluate(async () => {
        const { db } = window.__bookshelf!;
        await db.exec(
          `INSERT INTO booksTable (title, author, status, favourite, deleted, has_cover,
             book_type, readings, date_added, date_modified)
           VALUES ('Tidal Notes', 'Cormac Hale', 2, 0, 0, 0, 'paperback', '',
             '2026-01-01T00:00:00.000', '2026-01-01T00:00:00.000')`,
        );
      });
      await confirm(page);
      await expect(importReport(page)).toContainText('Books added: 0');
      await expect(importReport(page)).toContainText('already in the library: 5');
      await expect(importReport(page).getByRole('button', { name: 'Yes' })).toHaveCount(0);
      expect(await books(page)).toHaveLength(5);

      await pick(page, 'bookwyrm', 'again.csv', fixture('bookwyrm-synthetic.csv'));
      await summary(page)
        .getByRole('switch', { name: 'Skip books already in the library' })
        .click();
      await confirm(page);
      await expect(importReport(page)).toContainText('Books added: 5');
      await expect(importReport(page)).toContainText('already in the library: 0');
      expect((await titles(page)).slice(5)).toEqual(first);
      // The switch is on again for the next file.
      await pick(page, 'bookwyrm', 'again.csv', fixture('bookwyrm-synthetic.csv'));
      await expect(summary(page).getByRole('switch')).toBeChecked();
    });

    test('a cancelled summary writes nothing and returns the focus', async ({ page }) => {
      await restoreLibrary(page, [{ id: 1, title: 'Kept', status: 2 }]);
      await openBackup(page);
      const before = await books(page);
      for (const cancel of [
        () => summary(page).getByRole('button', { name: 'Cancel' }).click(),
        () => page.keyboard.press('Escape'),
      ]) {
        await pick(page, 'storygraph', 'a.csv', fixture('storygraph_2024.csv'));
        await expect(summary(page)).toBeVisible();
        await cancel();
        await expect(summary(page)).toHaveCount(0);
        await expect(tile(page, TILES.storygraph)).toBeFocused();
        await expect(importReport(page)).toHaveCount(0);
        expect(await books(page)).toEqual(before);
      }
    });

    test('long names and titles do not scroll sideways', async ({ page }) => {
      const long = 'x'.repeat(250);
      const csv = Buffer.from(
        `title,author_text,isbn_10,isbn_13,openlibrary_key,rating,review_content,shelf\n` +
          `${long},${long},,,,,,${long}\n${long}\n`,
      );
      await restoreLibrary(page, [{ id: 1, title: long, author: long, status: 2 }]);
      await openBackup(page);
      await pick(page, 'bookwyrm', `${long}.csv`, csv);
      await expect(summary(page)).toContainText(
        `Row 3: there is no value for "author_text". Title: ${long}`,
      );
      await noHorizontalScroll(page);
      const inside = async () => {
        const dialog = summary(page);
        const box = (await dialog.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
        // Neither the dialog nor a box inside it scrolls sideways.
        expect(
          await dialog.evaluate((el: Element) =>
            Array.from(el.querySelectorAll('.MuiDialogContent-root, .MuiDialogContent-root div'))
              .concat(el)
              .filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0)
              .filter((e) => !e.closest('.MuiSwitch-root'))
              .map((e) => e.className),
          ),
        ).toEqual([]);
      };
      await inside();
      await summary(page).getByRole('switch').click();
      await confirm(page);
      await expect(importReport(page)).toContainText('Books added: 1');
      await noHorizontalScroll(page);
    });
  });
}

test('every wrong pair of format and file is refused and writes nothing', async ({ page }) => {
  await restoreLibrary(page, [{ id: 1, title: 'Kept', status: 2 }]);
  await openBackup(page);
  const before = await books(page);
  const formats = Object.keys(EXPECTED) as Format[];
  let pairs = 0;
  for (const format of formats)
    for (const other of formats.filter((f) => f !== format)) {
      pairs++;
      const { file } = EXPECTED[other];
      await pick(page, format, `${format}-given-${file}`, fixture(file));
      await expect(csvError(page)).toContainText(`${format}-given-${file}`);
      await expect(csvError(page)).toContainText(
        'This CSV file does not match the selected import',
      );
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await csvError(page).getByRole('button', { name: 'Close' }).click();
      await expect(tile(page, TILES[format])).toBeFocused();
      await expect(csvError(page)).toHaveCount(0);
    }
  expect(pairs).toBe(12);
  expect(await books(page)).toEqual(before);

  await pick(page, 'goodreads', 'picture.jpg', Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
  await expect(csvError(page)).toContainText('not a text file in UTF-8');
  await pick(page, 'goodreads', 'nothing.csv', Buffer.alloc(0));
  await expect(csvError(page)).toContainText('This file contains no books.');
  await expect(csvError(page)).not.toContainText('UTF-8');
  expect(await books(page)).toEqual(before);
});

test('the Goodreads shelf question: answered and dismissed', async ({ page }) => {
  await restoreLibrary(page, []);
  await openBackup(page);
  const csv = Buffer.from(
    fixture('goodreads-synthetic.csv').toString('utf8').replace('"","abandoned"', '"","on-hold"'),
  );
  const status = async () => (await books(page)).find((b) => b.title === 'The Long Quiet')!.status;

  await pick(page, 'goodreads', 'shelves.csv', csv);
  await shelfQuestion(page).getByRole('button', { name: 'on-hold' }).click();
  await expect(summary(page)).toContainText('Books found: 5');
  await expect(summary(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
  await confirm(page);
  await expect(importReport(page)).toContainText('Books added: 5');
  expect(await status()).toBe(3);
  await expect(tile(page, TILES.goodreads)).toBeFocused();

  for (const dismiss of [
    () => page.keyboard.press('Escape'),
    () => shelfQuestion(page).getByRole('button', { name: 'None of these' }).click(),
  ]) {
    await emptyLibrary(page);
    await pick(page, 'goodreads', 'shelves.csv', csv);
    await expect(shelfQuestion(page)).toBeVisible();
    await dismiss();
    await expect(summary(page)).toBeVisible();
    expect(await books(page)).toEqual([]);
    await confirm(page);
    await expect(importReport(page)).toContainText('Books added: 5');
    expect(await status()).toBe(0);
  }
});

test('Yes downloads covers for the imported books only, and Back returns', async ({ page }) => {
  const asked: string[] = [];
  await page.route('https://covers.openlibrary.org/**', (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.route('https://openlibrary.org/**', (route) => route.fulfill({ status: 404 }));
  await restoreLibrary(page, []);
  await openBackup(page);
  await importFile(page, 'bookwyrm', 'bookwyrm-old-export.csv');
  await importReport(page).getByRole('button', { name: 'Yes' }).click();
  await expect(page.getByTestId('route-settings-missing-covers')).toBeVisible();
  expect(path(page)).toBe('/settings/missing-covers');
  await expect.poll(() => asked.join()).toContain('9780000000149');
  // This one is asked for by its edition first.
  await expect.poll(() => asked.join()).toContain('0000000002');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(section(page)).toBeVisible();
  await expect(importReport(page)).toHaveCount(0);
});

test.describe('the report of an import on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test('scrolls into view, and then nothing moves under the finger', async ({ page }) => {
    await restoreLibrary(page, []);
    await openBackup(page);
    await pick(page, 'bookwyrm', 'old.csv', fixture('bookwyrm-old-export.csv'));
    await expect(summary(page)).toBeVisible();
    // The section reads what can be undone, then pauses before it looks again: so the answer about
    // the coming import arrives after its report.
    await page.evaluate(() => window.__bookshelf!.library.events.emit({ kind: 'books' }));
    // Where "Yes" is, in every frame in which all of it is on the screen.
    await page.evaluate(() => {
      const places: number[] = [];
      Object.assign(window, { places });
      const look = () => {
        const yes = [...document.querySelectorAll('[data-testid="import-report"] button')].find(
          (button) => button.textContent === 'Yes',
        );
        const box = yes?.getBoundingClientRect();
        if (box && box.bottom <= window.innerHeight) places.push(Math.round(box.top));
        requestAnimationFrame(look);
      };
      look();
    });
    await confirm(page);

    const undo = importReport(page).getByRole('button', { name: 'Undo last import' });
    await expect(undo).not.toHaveAttribute('aria-disabled', 'true');
    await expect(undo).toBeInViewport({ ratio: 1 });
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    const places = await page.evaluate(() => (window as unknown as { places: number[] }).places);
    expect([...new Set(places)]).toHaveLength(1);
  });
});

/** Holds the next call of a library method until `release`. */
const hold = (page: Page, what: 'presence' | 'write') =>
  page.evaluate((what) => {
    const db = window.__bookshelf!.library.db as unknown as Record<string, unknown>;
    const name = what === 'write' ? 'batch' : 'select';
    const real = (db[name] as (...args: unknown[]) => Promise<unknown>).bind(db);
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    db[name] = async (...args: unknown[]) => {
      if (what === 'write' || String(args[0]).startsWith('SELECT title, author, isbn')) await gate;
      return real(...args);
    };
    (window as unknown as { release(): void }).release = open;
  }, what);
const release = (page: Page) =>
  page.evaluate(() => (window as unknown as { release(): void }).release());
const reopen = async (page: Page) => {
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByTestId('route-settings')).toBeVisible();
  await page.getByRole('link', { name: /Backup and restore/ }).click();
  await expect(section(page)).toBeVisible();
};

test('while a file is read the actions wait; a screen that was left imports nothing', async ({
  page,
}) => {
  await restoreLibrary(page, []);
  await openBackup(page);
  await hold(page, 'presence');
  await pick(page, 'openreads', 'a.csv', fixture('openreads-full.csv'));
  await expect(page.getByTestId('job-progress')).toContainText('Reading the file…');
  await expect(page.getByRole('status')).toContainText('Reading the file…');
  for (const name of ['Create local backup', 'Restore backup', 'Export books', TILES.goodreads])
    await expect(tile(page, name)).toBeDisabled();
  await reopen(page);
  await release(page);
  await expect(tile(page, TILES.openreads)).toBeEnabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('job-progress')).toHaveCount(0);
  expect(await books(page)).toEqual([]);
});

test('an import goes on after leaving; a double click writes once', async ({ page }) => {
  await restoreLibrary(page, []);
  await openBackup(page);
  await hold(page, 'write');
  await pick(page, 'openreads', 'a.csv', fixture('openreads-full.csv'));
  await summary(page).getByRole('button', { name: 'Import' }).dblclick();
  await expect(page.getByTestId('job-progress')).toContainText('Importing. Keep this page open.');
  await expect(tile(page, TILES.openreads)).toBeDisabled();
  await reopen(page);
  await expect(page.getByTestId('job-progress')).toContainText('Importing.');
  await release(page);
  await expect(importReport(page)).toContainText('Books added: 5');
  await expect(importReport(page)).toContainText('they go to the trash: 1');
  expect(await books(page)).toHaveLength(6);
  // The report stays until closed.
  await reopen(page);
  await importReport(page).getByRole('button', { name: 'Close' }).click();
  await expect(tile(page, TILES.openreads)).toBeFocused();
  await reopen(page);
  await expect(importReport(page)).toHaveCount(0);
});

test('a lost database is reported, for the import, its write and the export', async ({ page }) => {
  await restoreLibrary(page, []);
  await openBackup(page);
  await pick(page, 'openreads', 'a.csv', fixture('openreads-full.csv'));
  await expect(summary(page)).toBeVisible();
  await page.evaluate(() => {
    const db = window.__bookshelf!.library.db as unknown as Record<string, unknown>;
    db.batch = () => Promise.reject(new Error('simulated: closed'));
    db.select = () => Promise.reject(new Error('simulated: closed'));
  });
  const generic = 'Something went wrong. Reload the page';
  await confirm(page);
  await expect(csvError(page)).toContainText(generic);
  await expect(csvError(page)).not.toContainText('simulated');
  await csvError(page).getByRole('button', { name: 'Close' }).click();
  await expect(tile(page, TILES.openreads)).toBeFocused();
  await pick(page, 'openreads', 'a.csv', fixture('openreads-full.csv'));
  await expect(csvError(page)).toContainText(generic);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await csvError(page).getByRole('button', { name: 'Close' }).click();
  await tile(page, 'Export books').click();
  await expect(csvError(page)).toContainText(generic);
  await csvError(page).getByRole('button', { name: 'Close' }).click();
  await expect(tile(page, 'Export books')).toBeFocused();
});

test('by keyboard: an import; an export shared, then dropped with the screen', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as { shared: string[] };
    state.shared = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data: { files: File[] }) => {
        state.shared.push(data.files[0]!.name);
        return Promise.resolve();
      },
    });
  });
  await restoreLibrary(page, []);
  await openBackup(page);

  const chooser = page.waitForEvent('filechooser');
  await tile(page, TILES.openreads).press('Enter');
  await (
    await chooser
  ).setFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: fixture('openreads-full.csv') });
  await expect(summary(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(importReport(page)).toContainText('Books added: 5');
  await expect(tile(page, TILES.openreads)).toBeFocused();

  await tile(page, 'Export books').press('Enter');
  const report = page.getByTestId('csv-report');
  await report.getByRole('button', { name: 'Share' }).press('Enter');
  expect(await page.evaluate(() => (window as unknown as { shared: string[] }).shared)).toEqual([
    expect.stringMatching(/\.csv$/),
  ]);
  await reopen(page);
  await expect(report.getByRole('button', { name: 'Download' })).toHaveCount(0);
  await report.getByRole('button', { name: 'Create again' }).press('Enter');
  await expect(report.getByRole('button', { name: 'Download' })).toBeVisible();
  await expect(tile(page, 'Export books')).toBeFocused();
});

test('a very long shelf name fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await restoreLibrary(page, []);
  await openBackup(page);
  const shelf = 'y'.repeat(250);
  const csv = Buffer.from(
    fixture('goodreads-synthetic.csv').toString('utf8').replace('"","abandoned"', `"","${shelf}"`),
  );
  const fits = async (dialog: Locator) => {
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(
      await dialog.evaluate((el: Element) =>
        Array.from(el.querySelectorAll('.MuiDialogContent-root, li, button'))
          .concat(el)
          .filter((e) => !e.closest('.MuiSwitch-root') && e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.className),
      ),
    ).toEqual([]);
    await noHorizontalScroll(page);
  };

  await pick(page, 'goodreads', 'shelves.csv', csv);
  await fits(shelfQuestion(page));
  await shelfQuestion(page).getByRole('button', { name: shelf }).click();
  await expect(summary(page)).toContainText(
    `Books on the shelf "${shelf}" are imported as not finished.`,
  );
  await fits(summary(page));
});

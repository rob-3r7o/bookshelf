// P5A-8: backup, share, restore, the safety copy and storage status, on synthetic libraries.
// Whole libraries (books, goals, cover bytes) are compared, not counts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { expect, test, type Page } from '../fixtures';
import { backupFromHome } from '../helpers/backup-page';
import { backupOf, restoreLibrary, type BookSpec } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const LIBRARY: BookSpec[] = [
  { id: 1, title: 'Alpha', status: 0, finishYear: 2025, cover: 1, tags: ['a', 'b'] },
  { id: 2, title: 'Beta', status: 1, cover: 2, favourite: true },
  { id: 3, title: 'Gamma', status: 2 },
  { id: 4, title: 'Trashed', status: 2, deleted: true },
];

/** Everything a backup holds. */
async function snapshot(page: Page) {
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  return page.evaluate(async () => {
    const hooks = window.__bookshelf!;
    const books = await hooks.db.select('SELECT * FROM booksTable ORDER BY id');
    const covers: Record<string, string | null> = {};
    for (const book of books)
      if (book.has_cover === 1)
        covers[String(book.id)] = await hooks.readCoverBase64(Number(book.id));
    return { books, covers, goals: await hooks.challenges.load() };
  });
}

/** A change the app hears of: another title, one book and its cover gone, other goals. */
const changeLibrary = (page: Page) =>
  page.evaluate(async () => {
    const { db, library, challenges } = window.__bookshelf!;
    await db.exec("UPDATE booksTable SET title = 'Changed' WHERE id = 1");
    await db.exec('DELETE FROM booksTable WHERE id = 2');
    await challenges.save(JSON.stringify({ year: 2024, books: 99, pages: 5 }));
    library.events.emit({ kind: 'all' });
  });

const tile = (page: Page, name: string) =>
  page.getByTestId('route-settings-backup').getByRole('button', { name: new RegExp(`^${name}`) });
const createTile = (page: Page) => tile(page, 'Create local backup');
const restoreTile = (page: Page) => tile(page, 'Restore backup');
const report = (page: Page) => page.getByTestId('backup-report');
const jobError = (page: Page) => page.getByTestId('job-error');
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Are you sure?' });
const path = (page: Page) => new URL(page.url()).pathname;

const noHorizontalScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

/** Opens the screen and waits for the hooks. */
async function openBackup(page: Page) {
  await page.goto('/settings/backup');
  await expect(page.getByTestId('route-settings-backup')).toBeVisible();
  await page.waitForFunction(() => window.__bookshelf !== undefined);
}

async function download(page: Page, button = 'Download') {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: button, exact: true }).click();
  const file = await waiting;
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
}

async function pick(page: Page, name: string, bytes: Buffer) {
  const chooser = page.waitForEvent('filechooser');
  await restoreTile(page).click();
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: bytes });
  await expect(dialog(page)).toContainText(name);
}

const confirm = (page: Page) =>
  dialog(page).getByRole('button', { name: 'Restore backup' }).click();

/** Restores a file and comes back to the screen from Home; with `asks`, through the notice there. */
async function restoreFile(page: Page, name: string, bytes: Buffer, asks = false) {
  await pick(page, name, bytes);
  await confirm(page);
  await expect.poll(() => path(page)).toBe('/');
  if (!asks) return backupFromHome(page);
  await page.getByTestId('restore-notice').getByRole('button', { name: 'Show details' }).click();
  await expect(page.getByTestId('route-settings-backup')).toBeVisible();
}

/** When the reminder believes the last backup was made. */
const lastBackup = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.includes('BackupReminder'));
    const value = key === undefined ? null : localStorage.getItem(key);
    return value === null
      ? null
      : ((JSON.parse(value) as { last_backup_at: number | null }).last_backup_at ?? null);
  });

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, acceptDownloads: true });

    test('backup, change, restore gives the same library; the safety copy swaps back', async ({
      page,
    }) => {
      await restoreLibrary(page, LIBRARY);
      await openBackup(page);
      const original = await snapshot(page);

      await createTile(page).click();
      await expect(report(page)).toContainText('Backup file created');
      await expect(report(page)).toContainText('Books: 4');
      await expect(report(page)).toContainText('Covers: 2');
      await expect(createTile(page)).toBeFocused();
      expect(await lastBackup(page)).toBeNull();
      const file = await download(page);
      await expect.poll(() => lastBackup(page)).not.toBeNull();
      const savedAt = await lastBackup(page);
      expect(file.name).toMatch(/^Bookshelf-.*\.backup$/);
      expect(Object.keys(unzipSync(new Uint8Array(file.bytes)))).toContain('books.backup');
      await noHorizontalScroll(page);

      await changeLibrary(page);
      await expect(report(page)).toContainText('Your library changed since this file was created.');
      const changed = await snapshot(page);
      expect(changed).not.toEqual(original);

      // Cancel returns the focus to the tile and changes nothing.
      await pick(page, file.name, file.bytes);
      await expect(dialog(page)).toContainText('Books in your library now: 2.');
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);
      await expect(restoreTile(page)).toBeFocused();
      expect(await snapshot(page)).toEqual(changed);

      await pick(page, file.name, file.bytes);
      await confirm(page);
      await expect.poll(() => path(page)).toBe('/');
      await expect(page.getByRole('alert')).toContainText('Restoration successful');
      expect(await snapshot(page)).toEqual(original);

      // The report stays; the safety copy holds what was there before.
      await backupFromHome(page);
      await expect(page.getByTestId('restore-report')).toContainText('Books: 4');
      await expect(page.getByTestId('restore-report')).toContainText(
        'Reading goals: restored from the backup.',
      );
      await expect(page.getByTestId('safety-copy')).toContainText('saved on');
      const copy = await download(page, 'Download safety copy');
      expect(copy.name).toBe('Bookshelf-before-restore.backup');
      expect(await lastBackup(page)).toBe(savedAt);
      // Another file would push that copy out: said before, not after.
      await pick(page, file.name, file.bytes);
      await expect(dialog(page)).toContainText('will replace the safety copy from');
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);
      expect(Object.keys(unzipSync(new Uint8Array(copy.bytes)))).toContain('books.backup');
      await noHorizontalScroll(page);

      // Twice: to the changed library and back to the start.
      for (const expected of [changed, original]) {
        const button = page.getByRole('button', { name: 'Restore safety copy' });
        await button.click();
        await expect(dialog(page)).toContainText('Restore the safety copy from');
        await expect(dialog(page)).toContainText('Books in your library now:');
        await expect(dialog(page)).not.toContainText('will replace the safety copy');
        await confirm(page);
        await expect.poll(() => path(page)).toBe('/');
        expect(await snapshot(page)).toEqual(expected);
        await backupFromHome(page);
      }
    });

    test('a long file name and long titles do not scroll sideways', async ({ page }) => {
      const long = 'x'.repeat(220);
      await restoreLibrary(page, [{ id: 1, title: long, status: 2, cover: 1 }]);
      await openBackup(page);
      await page.evaluate(() => {
        const { library } = window.__bookshelf!;
        library.covers.readFile = () => Promise.resolve(null);
      });
      await createTile(page).click();
      await expect(report(page)).toContainText('not in the backup: ' + long);
      await noHorizontalScroll(page);
      await pick(page, `${long}.backup`, backupOf(LIBRARY));
      await noHorizontalScroll(page);
      const box = (await dialog(page).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
    });
  });
}

const fixture = (name: string) => readFileSync(join('tests', 'fixtures', name));

test('v3, v4 and v5 fixtures restore; v3 without years keeps the goals', async ({ page }) => {
  await restoreLibrary(page, LIBRARY);
  await openBackup(page);
  const goals = (await snapshot(page)).goals;

  const v3 = unzipSync(new Uint8Array(fixture('openreads_3_synthetic.backup')));
  delete v3['years.sql'];
  await restoreFile(page, 'openreads_3_noyears.backup', Buffer.from(zipSync(v3)));
  await expect(page.getByTestId('restore-report')).toContainText('Books: 4');
  await expect(page.getByTestId('restore-report')).toContainText(
    'Reading goals: kept as they were.',
  );
  expect((await snapshot(page)).goals).toBe(goals);

  const v3Titles = [
    'A House of Small Lamps',
    'Field Notes on Moss',
    'Halfway There',
    'The Unread Shelf',
  ];
  const v4Titles = ['Ninety Winters', 'Salt Roads', 'The Clockmaker of Vey', 'Untitled Notebook'];
  for (const [name, titles] of [
    ['openreads_3_synthetic.backup', v3Titles],
    ['Openreads-4-synthetic.backup', v4Titles],
    [
      'openreads-synthetic.backup',
      [
        'A Deleted Book',
        'Five Stars, Zero Pages',
        'Grammatica dei sogni',
        'Large Id',
        'Minimal',
        'Notes from an Unfinished Garden',
        'Sound of the Long Road',
        'Tabs\tand "quotes" and back\\slashes',
        'The Lighthouse at Quillan Bay',
        'The Re-reader’s Almanac',
        '星の図書館',
      ],
    ],
  ] as const) {
    await restoreFile(page, name, fixture(name));
    await expect(page.getByTestId('restore-report')).toBeVisible();
    const restored = await snapshot(page);
    expect(restored.books.map((b) => String(b.title)).sort()).toEqual([...titles].sort());
    expect(Object.values(restored.covers)).not.toContain(null);
    // The same file again gives the same library. v3 gives new ids, dates and uuids each time,
    // and blurhashes are filled in behind the restore, so those are left out.
    await restoreFile(page, name, fixture(name));
    const content = (s: typeof restored) => ({
      goals: s.goals,
      books: s.books.map((b) => ({
        ...b,
        id: null,
        uuid: null,
        date_added: null,
        date_modified: null,
        blur_hash: null,
        cover: s.covers[String(b.id)] ?? null,
      })),
    });
    expect(content(await snapshot(page))).toEqual(content(restored));
  }
});

const entry = (id: number, over: Record<string, unknown> = {}) =>
  JSON.stringify({
    id,
    title: `Entry ${id}`,
    author: 'A',
    status: 0,
    favourite: 0,
    deleted: 0,
    has_cover: 0,
    book_type: 'paperback',
    readings: '',
    date_added: '2026-01-01T00:00:00.000',
    date_modified: '2026-01-01T00:00:00.000',
    ...over,
  });
const zipOf = (books: string[], version = 5) =>
  Buffer.from(
    zipSync({
      'books.backup': strToU8(books.join('@@@@@')),
      'info.txt': strToU8(`App version: test\nBackup version: ${version}`),
    }),
  );

test('problem files are reported and leave the library as it was', async ({ page }) => {
  await restoreLibrary(page, LIBRARY);
  await openBackup(page);
  const before = await snapshot(page);

  const bad: [string, Buffer, string[]][] = [
    ['random.bin', Buffer.from('not a zip at all'), ['This is not a valid Openreads backup']],
    ['cut.backup', backupOf(LIBRARY).subarray(0, 100), ['This is not a valid Openreads backup']],
    ['new.backup', zipOf([entry(1)], 9), ['This backup is version 9']],
    [
      'repeated.backup',
      zipOf([entry(1), entry(1)]),
      ['cannot be read: 1.', 'Book 2: has the same ID as another book.'],
    ],
    [
      'unreadable.backup',
      zipOf([entry(1), 'garbage']),
      ['cannot be read: 1.', 'Book 2: could not be read.'],
    ],
  ];
  for (const [name, bytes, texts] of bad) {
    await pick(page, name, bytes);
    await confirm(page);
    for (const text of texts) await expect(jobError(page)).toContainText(text);
    expect(path(page)).toBe('/settings/backup');
    expect(await snapshot(page)).toEqual(before);
    await jobError(page).getByRole('button', { name: 'Close' }).click();
    await expect(restoreTile(page)).toBeFocused();
  }

  await restoreFile(
    page,
    'missing.backup',
    zipOf([entry(1, { has_cover: 1 }), entry(2, { uuid: 'no' })]),
    true,
  );
  await expect(page.getByTestId('restore-report')).toContainText(
    'Covers missing from the file: Entry 1',
  );
  await expect(page.getByTestId('restore-report')).toContainText('Covers: 0');
  await expect(page.getByTestId('restore-report')).toContainText(
    'Books given a new internal ID: 1',
  );
  await expect(page.getByTestId('restore-report')).toContainText(
    'Reading goals: cleared, because the backup has none.',
  );
});

test('a failing safety copy stops the restore until the user goes on without one', async ({
  page,
}) => {
  await restoreLibrary(page, LIBRARY);
  await openBackup(page);
  await restoreFile(page, 'first.backup', backupOf(LIBRARY)); // leaves a safety copy
  const before = await snapshot(page);
  await page.evaluate(() => {
    window.__bookshelf!.library.safetyCopies.write = () =>
      Promise.reject(new Error('simulated quota'));
  });

  await pick(page, 'other.backup', zipOf([entry(7)]));
  await confirm(page);
  await expect(jobError(page)).toContainText('so nothing was restored');
  await expect(jobError(page)).not.toContainText('simulated');
  expect(await snapshot(page)).toEqual(before);
  const earlierCopy = await page.getByTestId('safety-copy').textContent();

  // The offer outlives the screen, and still means that file after another one was only looked at.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('link', { name: /Backup and restore/ }).click();
  await pick(page, 'another.backup', zipOf([entry(8)]));
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog(page)).toHaveCount(0);
  const offer = jobError(page).getByRole('button', { name: 'Restore without a copy' });
  await offer.click();
  await expect(dialog(page)).toContainText('Restore "other.backup"?');
  await expect(dialog(page)).toContainText('not be able to get your current library back');
  await page.keyboard.press('Escape');
  await expect(offer).toBeFocused();
  expect(await snapshot(page)).toEqual(before);

  await offer.click();
  await dialog(page).getByRole('button', { name: 'Restore without a copy' }).click();
  await expect.poll(() => path(page)).toBe('/');
  expect((await snapshot(page)).books.map((b) => b.title)).toEqual(['Entry 7']);
  await backupFromHome(page);
  await expect(page.getByTestId('safety-copy')).toHaveText(earlierCopy!);
});

test('a lost database is reported instead of buttons that do nothing', async ({ page }) => {
  await restoreLibrary(page, LIBRARY);
  await openBackup(page);
  await restoreFile(page, 'first.backup', backupOf(LIBRARY));
  await expect(page.getByTestId('safety-copy')).toBeVisible();
  await page.evaluate(() => {
    const db = window.__bookshelf!.library.db as { select: unknown };
    db.select = () => Promise.reject(new Error('simulated: closed'));
  });
  const actions = [
    () =>
      page
        .getByTestId('restore-input')
        .setInputFiles({ name: 'a.backup', mimeType: '', buffer: zipOf([entry(1)]) }),
    () => page.getByRole('button', { name: 'Download safety copy' }).click(),
    () => page.getByRole('button', { name: 'Restore safety copy' }).click(),
  ];
  for (const action of actions) {
    await action();
    await expect(jobError(page)).toContainText('Something went wrong. Reload the page');
    await expect(dialog(page)).toHaveCount(0);
    await jobError(page).getByRole('button', { name: 'Close' }).click();
    await expect(jobError(page)).toHaveCount(0);
  }
});

test('while a job runs the tiles wait; leaving during a build cancels it', async ({ page }) => {
  await restoreLibrary(page, LIBRARY);
  await openBackup(page);
  await page.evaluate(() => {
    const { covers } = window.__bookshelf!.library;
    const read = covers.readFile.bind(covers);
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    covers.readFile = async (g, name) => {
      await gate;
      return read(g, name);
    };
    (window as unknown as { release(): void }).release = open;
  });

  await createTile(page).click();
  await expect(page.getByTestId('job-progress')).toContainText('Creating the backup');
  await expect(page.getByRole('status')).toContainText('Creating the backup');
  await expect(createTile(page)).toBeDisabled();
  await expect(restoreTile(page)).toBeDisabled();
  await expect(createTile(page)).toBeFocused();

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByTestId('route-settings')).toBeVisible();
  await page.evaluate(() => (window as unknown as { release(): void }).release());
  await page.getByRole('link', { name: /Backup and restore/ }).click();
  await expect(createTile(page)).toBeEnabled();
  await expect(report(page)).toHaveCount(0);
  await expect(page.getByTestId('job-progress')).toHaveCount(0);

  // A finished file is dropped on leaving; the report offers to build it again.
  await createTile(page).click();
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('link', { name: /Backup and restore/ }).click();
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Create again' }).click();
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeVisible();
});

test('a restore goes on after leaving, without sending the user Home', async ({ page }) => {
  await restoreLibrary(page, LIBRARY);
  await openBackup(page);
  await page.evaluate(() => {
    const { covers } = window.__bookshelf!.library;
    const write = covers.writeFile.bind(covers);
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    covers.writeFile = async (g, name, bytes) => {
      await gate;
      return write(g, name, bytes);
    };
    (window as unknown as { release(): void }).release = open;
  });

  await pick(page, 'one.backup', backupOf([{ id: 1, title: 'Only', status: 2, cover: 3 }]));
  await confirm(page);
  await expect(page.getByTestId('job-progress')).toContainText('Restoring. Keep this page open.');
  await expect(createTile(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.evaluate(() => (window as unknown as { release(): void }).release());
  await expect.poll(async () => (await snapshot(page)).books.length).toBe(1);
  expect(path(page)).toBe('/settings');
  await page.getByRole('link', { name: /Backup and restore/ }).click();
  await expect(page.getByTestId('restore-report')).toContainText('Books: 1');
  expect(path(page)).toBe('/settings/backup');
});

test('Share: resolved, cancelled and refused', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as { shareMode: string; shared: string[] };
    state.shareMode = 'AbortError';
    state.shared = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data: { files: File[] }) => {
        if (!navigator.userActivation.isActive)
          return Promise.reject(new DOMException('no click', 'NotAllowedError'));
        if (state.shareMode !== 'ok')
          return Promise.reject(new DOMException('no', state.shareMode));
        state.shared.push(data.files[0]!.name);
        return Promise.resolve();
      },
    });
  });
  await restoreLibrary(page, LIBRARY);
  await openBackup(page);
  await createTile(page).click();
  const share = page.getByRole('button', { name: 'Share' });
  const mode = (value: string) =>
    page.evaluate((v) => ((window as unknown as { shareMode: string }).shareMode = v), value);

  await share.click();
  await expect(share).toBeVisible();
  await expect(page.getByText('could not share')).toHaveCount(0);
  expect(await lastBackup(page)).toBeNull();

  await mode('NotAllowedError');
  await share.click();
  await expect(page.getByText('Your browser could not share this file.')).toBeVisible();
  expect(await lastBackup(page)).toBeNull();

  await mode('ok');
  await share.click();
  await expect(page.getByText('could not share')).toHaveCount(0);
  await expect.poll(() => lastBackup(page)).not.toBeNull();
  const shared = await page.evaluate(() => (window as unknown as { shared: string[] }).shared);
  expect(shared).toEqual([expect.stringMatching(/\.backup$/)]);
});

test('no Share button where the browser does not take the file', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
  });
  await restoreLibrary(page, LIBRARY);
  await openBackup(page);
  await createTile(page).click();
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0);
});

for (const outcome of ['completed', 'not-completed'] as const) {
  test(`an interrupted restore (${outcome}) is told once, on any screen`, async ({ page }) => {
    await restoreLibrary(page, LIBRARY);
    await openBackup(page);
    if (outcome === 'completed') {
      await page.evaluate(() =>
        window.__bookshelf!.db.exec(
          "INSERT INTO web_meta (key, value) SELECT 'restore_running', value FROM web_meta " +
            "WHERE key = 'covers_generation'",
        ),
      );
    } else {
      await page.evaluate(
        (b64) => window.__bookshelf!.startStalledRestore(b64, 1),
        backupOf(LIBRARY).toString('base64'),
      );
    }
    await page.goto('/statistics');
    const notice = page.getByRole('dialog').filter({ hasText: 'interrupted' });
    await expect(notice).toContainText(
      outcome === 'completed' ? 'it had already finished' : 'did not finish',
    );
    await notice.getByRole('button', { name: 'OK' }).click();
    await expect(notice).toHaveCount(0);
    await page.reload();
    await page.waitForFunction(() => window.__bookshelf !== undefined);
    await expect(notice).toHaveCount(0);
  });
}

test('storage status, and the reminder switch is kept', async ({ page }) => {
  await openBackup(page);
  await expect(page.getByTestId('storage-status')).toHaveText(
    /has agreed not to delete|may delete your library|cannot promise to keep/,
  );
  const toggle = page.getByRole('switch', { name: 'Remind me to back up' });
  await expect(toggle).toBeChecked();
  await toggle.press('Space');
  await expect(toggle).not.toBeChecked();
  await page.reload();
  await expect(toggle).not.toBeChecked();
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('backup and restore answer to taps', async ({ page }) => {
    await restoreLibrary(page, LIBRARY);
    await openBackup(page);
    await createTile(page).tap();
    await expect(report(page)).toBeVisible();
    const chooser = page.waitForEvent('filechooser');
    await restoreTile(page).tap();
    await (
      await chooser
    ).setFiles({
      name: 'a.backup',
      mimeType: 'application/octet-stream',
      buffer: zipOf([entry(1)]),
    });
    await dialog(page).getByRole('button', { name: 'Cancel' }).tap();
    await expect(dialog(page)).toHaveCount(0);
  });
});

// P5A-13 acceptance: one keyboard-only journey (import a CSV, download covers, back up, change the
// theme, restore) at phone and desktop widths, with the books, cover bytes and theme checked, not
// only the messages; the year poster under another app theme; and every settings route offline on
// the production build with the HTTP cache off. Open Library is mocked.
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer, get } from 'node:http';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { paths } from '../../src/ui/app-shell/routes';
import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary, sampleCover } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const THEME_PREF = 'bookshelf:pref:v1:ThemeBloc';

const screenOf = (page: Page, id: string) => page.getByTestId(`route-settings${id}`);
const path = (page: Page) => new URL(page.url()).pathname;

/**
 * The keyboard focus is on `target`, on screen and drawn as focus. Checked after every action that
 * stays on its screen; going to another screen leaves the focus to the next Tab, here as everywhere
 * in the app.
 */
async function focused(target: Locator) {
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport();
  await expect(target).toHaveClass(/Mui-focusVisible/);
}

/** Where Tab starts after a navigation differs between browsers: forwards, then backwards. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 40; i++) {
      if (await target.evaluate((el) => el === document.activeElement)) return focused(target);
      await page.keyboard.press(key);
    }
  }
  await focused(target);
}

async function press(page: Page, target: Locator, key = 'Enter') {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

const tile = (page: Page, screen: string, title: string) =>
  screenOf(page, screen)
    .locator('a, button')
    .filter({ has: page.getByText(title, { exact: true }) });

const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true });

/** Back by its button, to the screen with this id. */
async function goBack(page: Page, to: string) {
  await press(page, back(page));
  await expect(screenOf(page, to)).toBeVisible();
}

/** From a top-level screen: the navigation on wide screens, the overflow menu on phones. */
async function toSettings(page: Page, phone: boolean) {
  if (phone) {
    await press(page, page.getByRole('button', { name: 'More actions' }));
    const item = page.getByRole('menuitem', { name: 'Settings' });
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    for (let i = 0; i < 6; i++) {
      if (await item.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press('ArrowDown');
    }
    await focused(item);
    await page.keyboard.press('Enter');
  } else {
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await press(page, nav.getByRole('link', { name: 'Settings' }));
  }
  await expect(screenOf(page, '')).toBeVisible();
}

/** A tile's dialog, by keyboard: it opens on the current choice and gives the focus back. */
async function choose(page: Page, title: string, option: string) {
  const trigger = tile(page, '-appearance', title);
  await press(page, trigger);
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('[aria-current="true"]')).toBeFocused();
  expect(path(page)).toBe(paths.settingsAppearance); // a dialog, not a route
  await press(page, dialog.getByRole('button', { name: option, exact: true }));
  await expect(dialog).toHaveCount(0);
  await focused(trigger);
}

async function pickByKeyboard(page: Page, trigger: Locator, name: string, buffer: Buffer) {
  const chooser = page.waitForEvent('filechooser');
  await press(page, trigger);
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer });
}

const isbnCover = (isbn: string) => Buffer.concat([sampleCover(2), Buffer.from(isbn)]);
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** Every ISBN has its own cover, except `missing`; `hold` waits for `release`. */
async function mockCovers(page: Page, { hold, missing }: { hold: string; missing: string }) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('https://openlibrary.org/**', (route) =>
    route.fulfill({ status: 404, headers: cors }),
  );
  await page.route('https://covers.openlibrary.org/**', async (route) => {
    const isbn = /\/b\/isbn\/(\w+)-L\.jpg$/.exec(new URL(route.request().url()).pathname)![1]!;
    if (isbn === hold) await held;
    await (isbn === missing
      ? route.fulfill({ status: 404, headers: cors })
      : route.fulfill({ contentType: 'image/jpeg', headers: cors, body: isbnCover(isbn) }));
  });
  return () => release();
}

const books = (page: Page) =>
  page.evaluate(() => window.__bookshelf!.db.select('SELECT * FROM booksTable ORDER BY id'));

/** Every book and the SHA-256 of its cover. */
async function snapshot(page: Page) {
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  const rows = await books(page);
  const covers: Record<string, string> = {};
  for (const book of rows) {
    if (book.has_cover !== 1) continue;
    const base64 = await page.evaluate(
      (id) => window.__bookshelf!.readCoverBase64(id),
      Number(book.id),
    );
    covers[String(book.title)] = sha(Buffer.from(base64!, 'base64'));
  }
  // Every load sorts the readings, as in Dart: their stored order is not kept and means nothing.
  const sorted: typeof rows = rows.map((row) => ({
    ...row,
    readings: String(row.readings ?? '')
      .split(';')
      .sort()
      .join(';'),
  }));
  return { rows: sorted, covers };
}

/** AMOLED dark with the teal accent: stored, and on the page. */
async function expectTheme(page: Page) {
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-color-scheme', 'dark');
  await expect(html).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(html).toHaveCSS('color-scheme', 'dark');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#000000');
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!) as unknown,
    THEME_PREF,
  );
  expect(stored).toMatchObject({
    theme_state: 2,
    amoled_dark: true,
    primary_color: 0xff009688,
    use_material_you: false,
  });
  // MUI keeps no mode of its own.
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('mui'))),
  ).toEqual([]);
}

const primary = (page: Page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement)
      .getPropertyValue('--mui-palette-primary-main')
      .trim(),
  );

test.describe('journey', () => {
  // The app's service worker would carry the cross-origin cover requests past `page.route`.
  test.use({ serviceWorkers: 'block', acceptDownloads: true });

  for (const vp of VIEWPORTS) {
    test.describe(vp.name, () => {
      test.use({ viewport: { width: vp.width, height: vp.height } });

      test('import a CSV, covers, back up, change the theme, restore: keyboard only', async ({
        page,
      }) => {
        test.slow(); // the whole journey, one key at a time
        await page.emulateMedia({ colorScheme: 'light' });
        const release = await mockCovers(page, { hold: '0306406152', missing: '0001234567' });
        await restoreLibrary(page, []);
        await expect(page.getByTestId('book-count')).toHaveText('0 books');
        await toSettings(page, vp.width < 600);

        // Import.
        await press(page, tile(page, '', 'Backup and restore'));
        const backup = screenOf(page, '-backup');
        await expect(backup).toBeVisible();
        // Any file can be picked: iOS greys out what `accept` does not know (contracts 7 and 8).
        for (const input of await backup.locator('input[type="file"]').all())
          await expect(input).not.toHaveAttribute('accept');
        await expect(backup.locator('input[type="file"]')).toHaveCount(5);

        const importTile = backup.getByRole('button', { name: /^Import Openreads CSV/ });
        await pickByKeyboard(
          page,
          importTile,
          'library.csv',
          readFileSync(join('tests', 'fixtures', 'csv', 'openreads-full.csv')),
        );
        const summary = page.getByRole('dialog', { name: 'Import summary' });
        await focused(summary.getByRole('button', { name: 'Cancel' }));
        await expect(summary).toContainText('Books found: 6');
        expect(await books(page)).toEqual([]);
        await press(page, summary.getByRole('button', { name: 'Import' }));
        const imported = page.getByTestId('import-report');
        await expect(imported).toContainText('Books added: 5');
        await focused(importTile);
        expect((await books(page)).map((b) => [b.title, b.isbn, b.deleted, b.has_cover])).toEqual([
          ["The Lantern Keeper's Almanac", '0306406152', 0, 0],
          ['Maps of Nowhere', '9780000000019', 0, 0],
          ['Salt and Signal', null, 0, 0],
          ['Half a Garden', '9780000000026', 1, 0],
          ['Third Row', null, 0, 0],
          [' Spaced Title ', '0001234567', 0, 0],
        ]);

        // Covers. One is held, so that the run is on screen with its Cancel button.
        await press(page, imported.getByRole('button', { name: 'Yes' }));
        const coversScreen = screenOf(page, '-missing-covers');
        await expect(coversScreen).toBeVisible();
        const status = page.getByTestId('covers-status');
        await expect(status).toHaveText('Downloading covers…');
        await tabTo(page, coversScreen.getByRole('button', { name: 'Cancel' }));
        release();
        await expect(status).toHaveText('Finished downloading covers.');
        // The button under the focus went away: the next one has it.
        await focused(coversScreen.getByRole('link', { name: 'Go to books' }));
        const downloaded = {
          "The Lantern Keeper's Almanac": sha(isbnCover('0306406152')),
          'Maps of Nowhere': sha(isbnCover('9780000000019')),
        };
        expect((await snapshot(page)).covers).toEqual(downloaded);

        // The imported ids were held in memory only: a reload offers the normal Start.
        await page.reload();
        await expect(coversScreen.getByRole('button', { name: /^start$/i })).not.toHaveAttribute(
          'aria-disabled',
          'true',
        );
        await expect(status).toHaveCount(0);
        expect(new URL(page.url()).search).toBe('');

        // Back up.
        await goBack(page, '-backup');
        const createTile = backup.getByRole('button', { name: /^Create local backup/ });
        await press(page, createTile);
        const report = page.getByTestId('backup-report');
        await expect(report).toContainText('Books: 6');
        await expect(report).toContainText('Covers: 2');
        await focused(createTile);
        const waiting = page.waitForEvent('download');
        const download = report.getByRole('button', { name: 'Download', exact: true });
        await press(page, download);
        const file = await waiting;
        await focused(download);
        const bytes = readFileSync(await file.path());
        const zip = unzipSync(new Uint8Array(bytes));
        const saved = await snapshot(page);
        const entries = strFromU8(zip['books.backup']!)
          .split('@@@@@')
          .map((entry) => JSON.parse(entry) as { id: number; title: string; has_cover: number });
        expect(entries.map((e) => e.title)).toEqual(saved.rows.map((b) => String(b.title)));
        expect(
          Object.fromEntries(
            entries.filter((e) => e.has_cover).map((e) => [e.title, sha(zip[`${e.id}.jpg`]!)]),
          ),
        ).toEqual(downloaded);

        // Change the theme.
        await goBack(page, '');
        await press(page, tile(page, '', 'Appearance'));
        await expect(screenOf(page, '-appearance')).toBeVisible();
        await choose(page, 'App theme mode', 'Dark mode');
        await choose(page, 'Dark mode style', 'AMOLED dark mode');
        const standard = await primary(page);
        await press(page, tile(page, '-appearance', 'Accent color'));
        const teal = screenOf(page, '-accent').getByRole('button', { name: 'Teal', exact: true });
        await press(page, teal, 'Space');
        await expect(teal).toHaveAttribute('aria-pressed', 'true');
        await focused(teal);
        await expect.poll(() => primary(page)).not.toBe(standard);
        const accent = await primary(page);
        await expectTheme(page);
        await goBack(page, '-appearance');

        // The library changes, then the backup is restored.
        await page.evaluate(async () => {
          const { db, library } = window.__bookshelf!;
          await db.exec("UPDATE booksTable SET title = 'Changed' WHERE title = 'Salt and Signal'");
          await db.exec("DELETE FROM booksTable WHERE title = 'Maps of Nowhere'");
          library.events.emit({ kind: 'all' });
        });
        await goBack(page, '');
        await press(page, tile(page, '', 'Backup and restore'));
        const restoreTile = backup.getByRole('button', { name: /^Restore backup/ });
        await pickByKeyboard(page, restoreTile, 'mine.backup', bytes);
        const question = page.getByRole('dialog', { name: 'Are you sure?' });
        await focused(question.getByRole('button', { name: 'Cancel' }));
        await expect(question).toContainText('Restore "mine.backup"?');
        await expect(question).toContainText('Books in your library now: 4.');
        await press(page, question.getByRole('button', { name: 'Restore backup' }));
        await expect.poll(() => path(page)).toBe('/');
        await expect(page.getByRole('alert')).toContainText('Restoration successful');
        await expect(page.getByTestId('book-count')).toHaveText('5 books');
        expect(await snapshot(page)).toEqual(saved);

        // The theme is no part of a backup: it stays, also after a reload.
        await expectTheme(page);
        await page.reload();
        await expectTheme(page);
        await expect.poll(() => primary(page)).toBe(accent);

        // The safety copy's question gives the focus back to its button.
        await toSettings(page, vp.width < 600);
        await press(page, tile(page, '', 'Backup and restore'));
        const restoreCopy = backup.getByRole('button', { name: 'Restore safety copy' });
        await press(page, restoreCopy);
        await focused(question.getByRole('button', { name: 'Cancel' }));
        await page.keyboard.press('Escape');
        await expect(question).toHaveCount(0);
        await focused(restoreCopy);
      });

      test('the year poster is the same under another app theme', async ({ page }) => {
        await restoreLibrary(page, [
          { id: 1, title: 'A book of the year', status: 0, finishYear: 2025, cover: 1 },
          { id: 2, title: 'Another without a cover', status: 0, finishYear: 2025 },
        ]);
        const poster = async () => {
          await page.goto('/statistics/year/2025');
          const button = page.getByRole('button', { name: 'Download PNG' });
          await expect(button).toBeEnabled();
          const waiting = page.waitForEvent('download');
          await button.click();
          return sha(readFileSync(await (await waiting).path()));
        };
        const before = await poster();
        await page.evaluate(
          (key) =>
            localStorage.setItem(
              key,
              JSON.stringify({
                theme_state: 2,
                amoled_dark: true,
                primary_color: 0xff009688,
                font_family: 'Lora',
              }),
            ),
          THEME_PREF,
        );
        const after = await poster();
        await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'dark');
        expect(after).toBe(before);
      });
    });
  }
});

const PRODUCTION = () => process.env.E2E_PROD_URL ?? 'http://localhost:4174';

/** A disposable origin in front of the production server, so that it can really be disconnected. */
async function origin(production: string) {
  const upstream = new URL(production);
  const server = createServer((request, response) => {
    get({ hostname: upstream.hostname, port: upstream.port, path: request.url }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    }).on('error', () => response.destroy());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing local port');
  return {
    url: `http://127.0.0.1:${address.port}`,
    async disconnect() {
      if (!server.listening) return;
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}

/** Each settings route, with something on it that only the loaded screen has. */
const ROUTES: readonly (readonly [string, string, (page: Page) => Locator])[] = [
  [paths.settings, '', (p) => tile(p, '', 'Backup and restore')],
  [
    paths.settingsListsOrder,
    '-lists-order',
    (p) => p.getByRole('button', { name: 'Move Finished down' }),
  ],
  [
    paths.settingsDefaultTags,
    '-default-tags',
    (p) => p.getByRole('textbox', { name: 'Add new default tag:' }),
  ],
  [
    paths.settingsMissingCovers,
    '-missing-covers',
    (p) => p.getByRole('button', { name: /^start$/i }),
  ],
  [
    paths.settingsBackup,
    '-backup',
    (p) => p.getByRole('button', { name: /^Import StoryGraph CSV/ }),
  ],
  [paths.settingsAppearance, '-appearance', (p) => tile(p, '-appearance', 'App theme mode')],
  [paths.settingsAccent, '-accent', (p) => p.getByRole('button', { name: 'Default colour' })],
  [paths.settingsLicences, '-licences', (p) => p.getByRole('button', { name: /^react \d/ })],
];

test.describe('offline, production build', () => {
  test.use({ serviceWorkers: 'allow' });

  let app: Awaited<ReturnType<typeof origin>>;
  test.beforeEach(async ({ context }) => {
    test.slow(); // installing the worker takes long on a busy machine
    app = await origin(PRODUCTION());
    // Routing also turns the HTTP cache off, so only Cache Storage can answer once disconnected.
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === app.url ? route.continue() : route.abort(),
    );
  });
  test.afterEach(() => app.disconnect());

  for (const vp of VIEWPORTS) {
    test(`every settings route opens and reloads offline, ${vp.name}`, async ({ page }) => {
      expect(ROUTES.map(([url]) => url).sort()).toEqual(
        Object.entries(paths)
          .filter(([key]) => key.startsWith('settings'))
          .map(([, url]) => url)
          .sort(),
      );
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(app.url + '/');
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      await app.disconnect();
      expect(
        await page.evaluate(() =>
          fetch('/not-stored.txt').then(
            () => 'answered',
            () => 'offline',
          ),
        ),
      ).toBe('offline');

      // None of these screens was opened while online.
      for (const [url, id, content] of ROUTES) {
        await page.goto(app.url + url);
        for (const visit of ['entry', 'reload']) {
          if (visit === 'reload') await page.reload();
          await expect(screenOf(page, id), `${url} ${visit}`).toBeVisible();
          await expect(content(page), `${url} ${visit}`).toBeVisible();
          await expect(page.getByTestId('screen-error')).toHaveCount(0);
        }
        // What the screen loads only on demand is there too.
        if (url === paths.settingsBackup) {
          await page.getByRole('button', { name: /^Create local backup/ }).click();
          await expect(page.getByTestId('backup-report')).toContainText('Backup file created');
        }
        if (url === paths.settingsAppearance) {
          await tile(page, '-appearance', 'Font').click();
          await expect(page.getByRole('dialog').getByRole('button')).toHaveCount(16);
        }
      }
    });
  }
});

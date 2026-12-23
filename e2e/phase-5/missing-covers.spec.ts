// P5A-10: the missing covers screen, with Open Library mocked. Every cover served is different, and
// the bytes each book ends up with are compared, not only the counts.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '../fixtures';
import { backupOf, restoreLibrary, sampleCover, type BookSpec } from '../helpers/library';

// The app's service worker would carry the cross-origin cover requests past `page.route`.
test.use({ serviceWorkers: 'block' });

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740, hasTouch: true },
  { name: 'desktop 1440x900', width: 1440, height: 900, hasTouch: false },
] as const;

const CORS = { 'access-control-allow-origin': '*' };
const LONG = 'Supercalifragilisticexpialidocious'.repeat(5);

const isbnOf = (id: number) => String(9780000000000 + id);
/** A sample JPEG with the ISBN after its end marker: decoders ignore it, so each is different. */
const coverOf = (isbn: string) => Buffer.concat([sampleCover(2), Buffer.from(isbn)]);
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const hashOf = (id: number) => hash(coverOf(isbnOf(id)));

interface Covers {
  /** Every ISBN asked for, in order. */
  asked: string[];
  notFound: Set<string>;
  /** Requests for these ISBNs wait for `release`. */
  hold: Set<string>;
  /** After this many covers in all, Open Library answers 403. */
  limit: number;
  /** Answers the waiting requests for these ISBNs; `drop`: as a lost connection. */
  release(isbns: readonly string[], drop?: boolean): void;
  waiting(): number;
}

async function mockCovers(page: Page): Promise<Covers> {
  let waiting: { isbn: string; answer: (drop: boolean) => void }[] = [];
  let served = 0;
  const mock: Covers = {
    asked: [],
    notFound: new Set(),
    hold: new Set(),
    limit: Infinity,
    release(isbns, drop = false) {
      for (const isbn of isbns) mock.hold.delete(isbn);
      const due = waiting.filter((w) => isbns.includes(w.isbn));
      waiting = waiting.filter((w) => !isbns.includes(w.isbn));
      for (const w of due) w.answer(drop);
    },
    waiting: () => waiting.length,
  };
  await page.route('https://openlibrary.org/**', (route) =>
    route.fulfill({ status: 404, headers: CORS }),
  );
  await page.route('https://covers.openlibrary.org/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    // Editions are asked for first: none has a cover here (e2e/phase-6 has one that does).
    if (pathname.startsWith('/b/olid/')) return route.fulfill({ status: 404, headers: CORS });
    const isbn = /^\/b\/isbn\/(\w+)-L\.jpg$/.exec(pathname)![1]!;
    mock.asked.push(isbn);
    let drop = false;
    if (mock.hold.has(isbn))
      drop = await new Promise<boolean>((answer) => waiting.push({ isbn, answer }));
    const answer = () => {
      if (drop) return route.abort('internetdisconnected');
      if (mock.notFound.has(isbn)) return route.fulfill({ status: 404, headers: CORS });
      if (served >= mock.limit) return route.fulfill({ status: 403, headers: CORS });
      served++;
      return route.fulfill({
        status: 200,
        contentType: 'image/jpeg',
        headers: CORS,
        body: coverOf(isbn),
      });
    };
    // The app may have given the request up (Cancel).
    await answer().catch(() => undefined);
  });
  return mock;
}

type Spec = BookSpec & { isbn?: string | null };
const withIsbn = (id: number, more: Partial<Spec> = {}): Spec => ({
  id,
  title: `Book ${id}`,
  status: 0,
  isbn: isbnOf(id),
  ...more,
});

async function library(page: Page, books: Spec[]) {
  await restoreLibrary(page, books);
  await page.evaluate(
    async (isbns) => {
      const { db, library } = window.__bookshelf!;
      for (const [id, isbn] of isbns)
        await db.exec('UPDATE booksTable SET isbn = ? WHERE id = ?', [isbn, id]);
      library.events.emit({ kind: 'books' });
    },
    books.map((b) => [b.id, b.isbn ?? null] as const),
  );
}

/** For every book: the SHA-256 of its stored cover, or null. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const { db, library } = window.__bookshelf!;
    const meta = await db.select("SELECT value FROM web_meta WHERE key = 'covers_generation'");
    const generation = typeof meta[0]?.value === 'string' ? meta[0].value : 'g0';
    const rows = await db.select(
      'SELECT b.id, b.has_cover, c.file FROM booksTable b ' +
        'LEFT JOIN web_covers c ON c.book_id = b.id ORDER BY b.id',
    );
    const out: Record<number, string | null> = {};
    for (const row of rows) {
      const bytes = row.has_cover
        ? await library.covers.readFile(generation, String(row.file))
        : null;
      out[Number(row.id)] = bytes
        ? Array.from(
            new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))),
            (b) => b.toString(16).padStart(2, '0'),
          ).join('')
        : null;
    }
    return out;
  });

const screenOf = (page: Page) => page.getByTestId('route-settings-missing-covers');
const status = (page: Page) => page.getByTestId('covers-status');
const counts = (page: Page) => page.getByTestId('covers-counts');
const expected = (page: Page) => page.getByTestId('covers-expected');
const button = (page: Page, name: string | RegExp) => screenOf(page).getByRole('button', { name });
const start = (page: Page) => button(page, /^start$/i);
const goToBooks = (page: Page) => screenOf(page).getByRole('link', { name: 'Go to books' });
const tiles = (page: Page) => screenOf(page).getByTestId('downloaded-cover');
const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true });
const path = (page: Page) => new URL(page.url()).pathname;
const tileIds = (page: Page) =>
  tiles(page).evaluateAll((all) => all.map((t) => Number(t.getAttribute('data-book-id'))));

const noHorizontalScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

async function openCovers(page: Page) {
  await page.goto('/settings/missing-covers');
  await expect(screenOf(page)).toBeVisible();
  await page.waitForFunction(() => window.__bookshelf !== undefined);
}

/** To Settings and back, inside the app, so that the run goes on. */
async function returnToCovers(page: Page) {
  await page.getByRole('link', { name: /Download missing covers/ }).click();
  await expect(screenOf(page)).toBeVisible();
}
async function leave(page: Page) {
  await back(page).click();
  await expect(page.getByTestId('route-settings')).toBeVisible();
}

/** The app is opened at Settings first, so that Back from the screen goes there. */
async function openFromSettings(page: Page) {
  await page.goto('/settings');
  await returnToCovers(page);
}

const ISBNS = (...ids: number[]) => ids.map(isbnOf);

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.hasTouch,
    });

    const press = (target: ReturnType<typeof start>) =>
      vp.hasTouch ? target.tap() : target.click();

    test('start, progress, leave and return: finishing elsewhere does not navigate', async ({
      page,
    }) => {
      const covers = await mockCovers(page);
      covers.notFound.add(isbnOf(5));
      covers.hold = new Set(ISBNS(3, 4));
      await library(page, [
        withIsbn(1, { title: LONG }),
        withIsbn(2),
        withIsbn(3),
        withIsbn(4),
        withIsbn(5),
        withIsbn(6, { isbn: null }),
        withIsbn(7, { cover: 1 }),
      ]);
      const before = await stored(page);
      await openFromSettings(page);
      await expect(screenOf(page)).toContainText(
        'Download missing covers for books that have ISBN set',
      );
      await expect(start(page)).not.toHaveAttribute('aria-disabled', 'true');
      await expect(expected(page)).toHaveCount(0);

      await press(start(page));
      await expect(status(page)).toHaveText('Downloading covers…');
      for (const line of [
        'Books checked: 4 of 6',
        'Covers downloaded: 2',
        'No cover found: 1',
        'Skipped: 1',
        'Failed: 0',
        'Remaining: 2',
      ])
        await expect(counts(page)).toContainText(line);
      await expect(tiles(page)).toHaveCount(2);
      covers.release(ISBNS(3));
      await expect(counts(page)).toContainText('Books checked: 5 of 6');
      // Newest first.
      await expect.poll(async () => (await tileIds(page))[0]).toBe(3);
      await expect(screenOf(page).getByRole('img', { name: LONG })).toBeVisible();
      await expect(tiles(page).getByTestId('book-cover').first()).toHaveAttribute(
        'data-loaded',
        'true',
      );
      await noHorizontalScroll(page);

      await leave(page);
      covers.release(ISBNS(4));
      await expect.poll(async () => (await stored(page))[4]).toBe(hashOf(4));
      expect(path(page)).toBe('/settings');

      await returnToCovers(page);
      await expect(status(page)).toHaveText('Finished downloading covers.');
      await expect(counts(page)).toContainText('Books checked: 6 of 6');
      await expect(counts(page)).not.toContainText('Remaining');
      await expect.poll(async () => (await tileIds(page))[0]).toBe(4);
      expect(path(page)).toBe('/settings/missing-covers');
      expect(await stored(page)).toEqual({
        1: hashOf(1),
        2: hashOf(2),
        3: hashOf(3),
        4: hashOf(4),
        5: null,
        6: null,
        7: before[7],
      });
      expect(before[7]).not.toBeNull();
      await noHorizontalScroll(page);
      await press(goToBooks(page));
      await expect.poll(() => path(page)).toBe('/');
    });

    test('cancel, start again, and a restore ends a run', async ({ page }) => {
      const covers = await mockCovers(page);
      covers.hold = new Set(ISBNS(2, 3));
      await library(page, [withIsbn(1), withIsbn(2), withIsbn(3)]);
      await openCovers(page);
      await expect(start(page)).not.toHaveAttribute('aria-disabled', 'true');
      // By keyboard: the focus follows the button that takes the place of the pressed one.
      await start(page).press('Enter');
      await expect(button(page, 'Cancel')).toBeFocused();
      await expect(counts(page)).toContainText('Books checked: 1 of 3');
      await expect.poll(() => covers.waiting()).toBe(2);
      await page.keyboard.press('Enter');
      await expect(status(page)).toHaveText('Downloading was cancelled.');
      await expect(counts(page)).toContainText('Remaining: 2');
      await expect(goToBooks(page)).toBeFocused();
      covers.release(ISBNS(2, 3));
      expect(await stored(page)).toEqual({ 1: hashOf(1), 2: null, 3: null });

      covers.hold = new Set(ISBNS(3));
      await press(start(page));
      await expect(status(page)).toHaveText('Downloading covers…');
      await expect(counts(page)).toContainText('Books checked: 1 of 2');
      await expect.poll(async () => (await stored(page))[2]).toBe(hashOf(2));
      await expect.poll(() => covers.waiting()).toBe(1);

      await page.evaluate(
        (b64) => window.__bookshelf!.restoreFileBase64('other.backup', b64),
        backupOf([{ id: 1, title: 'Another', status: 0 }]).toString('base64'),
      );
      await expect(status(page)).toHaveText('Stopped because your library was restored.');
      await expect(tiles(page)).toHaveCount(0);
      covers.release(ISBNS(3));
      expect(await stored(page)).toEqual({ 1: null });
      await expect(screenOf(page)).toContainText(
        'No book without a cover has an ISBN or an Open Library edition to look it up by.',
      );
      await expect(start(page)).toHaveAttribute('aria-disabled', 'true');
    });

    test('offline before a run and during it', async ({ page, context }) => {
      const covers = await mockCovers(page);
      await library(page, [withIsbn(1), withIsbn(2)]);
      await openCovers(page);
      await expect(start(page)).not.toHaveAttribute('aria-disabled', 'true');

      await context.setOffline(true);
      await expect(screenOf(page)).toContainText(
        'You are offline. Connect to the internet to download covers.',
      );
      await expect(start(page)).toHaveAttribute('aria-disabled', 'true');
      // Playwright will not click what says it is disabled.
      await start(page).press('Enter');
      await expect(status(page)).toHaveCount(0);
      expect(covers.asked).toEqual([]);
      await context.setOffline(false);
      await expect(start(page)).not.toHaveAttribute('aria-disabled', 'true');
      await expect(screenOf(page)).not.toContainText('You are offline');

      covers.hold = new Set(ISBNS(1, 2));
      await press(start(page));
      await expect.poll(() => covers.waiting()).toBe(2);
      await context.setOffline(true);
      covers.release(ISBNS(1, 2), true);
      await expect(status(page)).toHaveText(
        'You are offline. Downloading will continue when you are back online.',
      );
      await expect(button(page, 'Continue now')).toHaveCount(0);
      await expect(button(page, 'Cancel')).toBeVisible();
      await expect(counts(page)).toContainText('Books checked: 0 of 2');
      await context.setOffline(false);
      await expect(status(page)).toHaveText('Finished downloading covers.');
      expect(await stored(page)).toEqual({ 1: hashOf(1), 2: hashOf(2) });
    });

    test('the limit: countdown, by itself, Continue now, stopped, and on to the end', async ({
      page,
    }) => {
      test.slow();
      await page.clock.install();
      const covers = await mockCovers(page);
      covers.limit = 5;
      const ids = Array.from({ length: 101 }, (_, i) => i + 1);
      await library(
        page,
        ids.map((id) => withIsbn(id)),
      );
      await openFromSettings(page);
      await expect(expected(page)).toHaveText('This will take at least 5 minutes.');
      await press(start(page));

      const waiting = /^Waiting because of the Open Library limit\. Continuing in (5:00|4:\d\d)\.$/;
      await expect(status(page)).toHaveText(waiting);
      await expect(counts(page)).toContainText('Covers downloaded: 5');
      await expect(expected(page)).toHaveText('This will take at least 5 minutes.');
      await expect(button(page, 'Continue now')).toBeVisible();
      await expect(button(page, 'Cancel')).toBeVisible();
      await noHorizontalScroll(page);
      await page.clock.fastForward('04:00');
      await expect(status(page)).toHaveText(/Continuing in (1:00|0:\d\d)\./);

      // By itself, when the time is up.
      covers.limit = 8;
      await page.clock.fastForward('01:01');
      await expect(counts(page)).toContainText('Covers downloaded: 8');
      await expect(status(page)).toHaveText(waiting);

      // Asked to go on at once; still refused, so it waits again.
      const asked = covers.asked.length;
      await press(button(page, 'Continue now'));
      await expect.poll(() => covers.asked.length).toBeGreaterThan(asked);
      await expect(status(page)).toHaveText(waiting);
      await expect(button(page, 'Continue now')).toBeVisible();

      // Refused again right after a full wait: left to the user.
      await page.clock.fastForward('05:01');
      await expect(status(page)).toHaveText('Stopped by the Open Library limit. Try again later.');
      await leave(page);
      await returnToCovers(page);
      await expect(status(page)).toHaveText('Stopped by the Open Library limit. Try again later.');
      await expect(counts(page)).toContainText('Books checked: 8 of 101');
      await expect(button(page, 'Cancel')).toBeVisible();

      covers.limit = Infinity;
      await press(button(page, 'Continue now'));
      await expect(status(page)).toHaveText('Finished downloading covers.', { timeout: 60_000 });
      await expect(counts(page)).toContainText('Covers downloaded: 101');
      expect(await stored(page)).toEqual(Object.fromEntries(ids.map((id) => [id, hashOf(id)])));
    });

    test('many covers: only those near the screen are loaded', async ({ page }) => {
      await mockCovers(page);
      const ids = Array.from({ length: 80 }, (_, i) => i + 1);
      await library(
        page,
        ids.map((id) => withIsbn(id)),
      );
      await openCovers(page);
      await expect(start(page)).not.toHaveAttribute('aria-disabled', 'true');
      await press(start(page));
      await expect(status(page)).toHaveText('Finished downloading covers.', { timeout: 30_000 });
      await expect(tiles(page)).toHaveCount(80);
      const images = tiles(page).locator('img');
      await expect(tiles(page).first().locator('img')).toBeVisible();
      await expect(tiles(page).last().locator('img')).toHaveCount(0);
      expect(await images.count()).toBeLessThan(60);
      await tiles(page).last().scrollIntoViewIfNeeded();
      await expect(tiles(page).last().locator('img')).toBeVisible();
      await expect(tiles(page).first().locator('img')).toHaveCount(0);
      await noHorizontalScroll(page);
    });

    test('after an import the run is already going, and goes on elsewhere', async ({ page }) => {
      const covers = await mockCovers(page);
      const imported = ['0000000002', '9780000000149'];
      covers.hold = new Set([...imported, isbnOf(1)]);
      await library(page, [withIsbn(1)]);
      await openFromSettings(page);
      await expect(start(page)).not.toHaveAttribute('aria-disabled', 'true');

      const importThem = async () => {
        await leave(page);
        await page.getByRole('link', { name: /Backup and restore/ }).click();
        await expect(page.getByTestId('route-settings-backup')).toBeVisible();
        const chooser = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: /^Import BookWyrm CSV/ }).click();
        await (
          await chooser
        ).setFiles({
          name: 'old.csv',
          mimeType: 'text/csv',
          buffer: readFileSync(join('tests', 'fixtures', 'csv', 'bookwyrm-old-export.csv')),
        });
        const summary = page.getByRole('dialog', { name: 'Import summary' });
        await summary.getByRole('button', { name: 'Import' }).click();
        await page.getByTestId('import-report').getByRole('button', { name: 'Yes' }).click();
        await expect(screenOf(page)).toBeVisible();
      };
      const coversByIsbn = async () => {
        const rows = await page.evaluate(() =>
          window.__bookshelf!.db.select('SELECT id, isbn FROM booksTable ORDER BY id'),
        );
        const bytes = await stored(page);
        return rows.map((r) => [r.isbn, bytes[Number(r.id)]]);
      };
      const all = [isbnOf(1), ...imported];
      const done = all.map((isbn) => [isbn, hash(coverOf(isbn))]);

      // With no run going: "Yes" starts one.
      await importThem();
      expect(path(page)).toBe('/settings/missing-covers');
      await expect(status(page)).toHaveText('Downloading covers…');
      await expect(counts(page)).toContainText('Books checked: 0 of 2');
      await expect(button(page, 'Cancel')).toBeVisible();
      // Finished while on the backup screen: it stays there.
      await back(page).click();
      await expect(page.getByTestId('route-settings-backup')).toBeVisible();
      covers.release(imported);
      await expect
        .poll(async () => (await coversByIsbn()).filter(([, cover]) => cover !== null))
        .toEqual(done.slice(1));
      expect(path(page)).toBe('/settings/backup');
      await expect(page.getByTestId('route-settings-backup')).toBeVisible();

      // With a run going: the imported books join it.
      await page.evaluate(async () => {
        const { db, library } = window.__bookshelf!;
        await db.exec("DELETE FROM booksTable WHERE title != 'Book 1'");
        library.events.emit({ kind: 'books' });
      });
      covers.hold = new Set(all);
      await back(page).click();
      await returnToCovers(page);
      await expect(start(page)).not.toHaveAttribute('aria-disabled', 'true');
      await press(start(page));
      await expect(counts(page)).toContainText('Books checked: 0 of 1');
      await importThem();
      await expect(counts(page)).toContainText('Books checked: 0 of 3');
      covers.release(all);
      await expect(status(page)).toHaveText('Finished downloading covers.');
      await expect(counts(page)).toContainText('Covers downloaded: 3');
      expect(await coversByIsbn()).toEqual(done);
    });
  });
}

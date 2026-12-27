// P11-1: the switch of "Download missing covers" that asks three online bookshops too, with
// Open Library and the shops mocked. The tests watch which hosts are asked and what goes with them.
import type { Request } from '@playwright/test';
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, sampleCover, type BookSpec } from '../helpers/library';

// The app's service worker would carry the cross-origin cover requests past `page.route`.
test.use({ serviceWorkers: 'block' });

const CORS = { 'access-control-allow-origin': '*' };
const ISBNS = ['9780441013593', '9780306406157'] as const;
const SHOPS = [
  'm.media-amazon.com',
  'images.penguinrandomhouse.com',
  'imagessl3.casadellibro.com',
] as const;

interface Mock {
  /** Every request to Open Library's covers and to a shop, in order. */
  requests: Request[];
  hosts(): string[];
  toShops(): Request[];
  /** Amazon's answers wait until `release`. */
  holdAmazon: boolean;
  release(): void;
}

/** Open Library has no cover; Casa del Libro has one for every book, the other shops none. */
async function mockHosts(page: Page): Promise<Mock> {
  const waiting: (() => void)[] = [];
  const mock: Mock = {
    requests: [],
    hosts: () => mock.requests.map((r) => new URL(r.url()).hostname),
    toShops: () =>
      mock.requests.filter((r) => SHOPS.some((host) => new URL(r.url()).hostname === host)),
    holdAmazon: false,
    release() {
      mock.holdAmazon = false;
      for (const answer of waiting.splice(0)) answer();
    },
  };
  const none = { status: 404, headers: CORS };
  await page.route('https://covers.openlibrary.org/**', (route) => {
    mock.requests.push(route.request());
    return route.fulfill(none);
  });
  for (const host of SHOPS) {
    await page.route(`https://${host}/**`, async (route) => {
      mock.requests.push(route.request());
      if (mock.holdAmazon && host === SHOPS[0])
        await new Promise<void>((resolve) => waiting.push(resolve));
      const answer = host.includes('casadellibro')
        ? route.fulfill({
            status: 200,
            contentType: 'image/jpeg',
            headers: CORS,
            body: sampleCover(2),
          })
        : route.fulfill(none);
      // The app may have given the request up.
      await answer.catch(() => undefined);
    });
  }
  return mock;
}

const books: BookSpec[] = ISBNS.map((_, i) => ({ id: i + 1, title: `Book ${i + 1}`, status: 0 }));

async function library(page: Page) {
  await restoreLibrary(page, books);
  await page.evaluate(async (isbns) => {
    const { db, library } = window.__bookshelf!;
    for (const [i, isbn] of isbns.entries())
      await db.exec('UPDATE booksTable SET isbn = ? WHERE id = ?', [isbn, i + 1]);
    library.events.emit({ kind: 'books' });
  }, ISBNS);
}

const screenOf = (page: Page) => page.getByTestId('route-settings-missing-covers');
const toggle = (page: Page) =>
  screenOf(page).getByRole('switch', {
    name: 'Also ask Amazon, Penguin Random House and Casa del Libro',
  });
const start = (page: Page) => screenOf(page).getByRole('button', { name: /^start$/i });
const counts = (page: Page) => page.getByTestId('covers-counts');
const status = (page: Page) => page.getByTestId('covers-status');

async function openCovers(page: Page) {
  await page.goto('/settings/missing-covers');
  await expect(screenOf(page)).toBeVisible();
}

const hasCovers = (page: Page) =>
  page.evaluate(async () =>
    (await window.__bookshelf!.db.select('SELECT has_cover FROM booksTable ORDER BY id')).map(
      (r) => r.has_cover,
    ),
  );

test('off until turned on: no shop is asked', async ({ page }) => {
  const mock = await mockHosts(page);
  await library(page);
  await openCovers(page);
  await expect(toggle(page)).not.toBeChecked();
  // The text says what turning it on means.
  await expect(toggle(page)).toHaveAccessibleDescription(/ISBNs are sent to these shops/);

  await start(page).click();
  await expect(status(page)).toHaveText('Finished downloading covers.');
  await expect(counts(page)).toContainText('No cover found: 2');
  expect(mock.toShops()).toEqual([]);
});

test('turned on by keyboard, kept after a reload: the shops are asked after Open Library', async ({
  page,
}) => {
  const mock = await mockHosts(page);
  await library(page);
  await openCovers(page);
  await toggle(page).focus();
  await page.keyboard.press('Space');
  await expect(toggle(page)).toBeChecked();
  await page.reload();
  await expect(toggle(page)).toBeChecked();

  await start(page).click();
  await expect(status(page)).toHaveText('Finished downloading covers.');
  await expect(counts(page)).toContainText('Covers downloaded: 2');
  expect(await hasCovers(page)).toEqual([1, 1]);

  // For each book Open Library first, then the shops in their order.
  expect(mock.hosts()[0]).toBe('covers.openlibrary.org');
  for (const isbn of ISBNS) {
    const of = mock.requests.filter((r) => r.url().includes(isbn));
    expect(of.map((r) => new URL(r.url()).hostname)).toEqual([
      'covers.openlibrary.org',
      'images.penguinrandomhouse.com',
      'imagessl3.casadellibro.com',
    ]);
  }
  expect(mock.hosts().filter((host) => host === 'm.media-amazon.com')).toHaveLength(2);
  for (const request of mock.toShops()) {
    const headers = await request.allHeaders();
    expect(headers['referer']).toBeUndefined();
    expect(headers['cookie']).toBeUndefined();
  }
});

test('turned off in the middle of a run: the request is given up and no other follows', async ({
  page,
}) => {
  const mock = await mockHosts(page);
  mock.holdAmazon = true;
  await library(page);
  await openCovers(page);
  await toggle(page).click();
  await start(page).click();
  // Both books are being asked at Amazon.
  await expect.poll(() => mock.toShops().length).toBe(2);
  await toggle(page).click();
  await expect(status(page)).toHaveText('Finished downloading covers.');
  await expect(counts(page)).toContainText('No cover found: 2');
  mock.release();
  expect(mock.toShops()).toHaveLength(2);
  expect(await hasCovers(page)).toEqual([0, 0]);
});

test('cancel during a shop request writes nothing and asks no next shop', async ({ page }) => {
  const mock = await mockHosts(page);
  mock.holdAmazon = true;
  await library(page);
  await openCovers(page);
  await toggle(page).click();
  await start(page).click();
  await expect.poll(() => mock.toShops().length).toBe(2);
  await screenOf(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(status(page)).toHaveText('Downloading was cancelled.');
  mock.release();
  // Time for a next shop to be asked, which must not happen.
  await page.waitForTimeout(500);
  expect(mock.toShops()).toHaveLength(2);
  expect(await hasCovers(page)).toEqual([0, 0]);
});

test('fits a narrow screen with large text', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openCovers(page);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await expect(toggle(page)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
});

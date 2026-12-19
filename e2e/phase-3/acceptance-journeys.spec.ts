// P3-14: cross-screen acceptance journeys. All Open Library traffic is answered locally;
// the image bytes and JSON records are committed fixtures, and the books are synthetic.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '../fixtures';
import { sampleCover, restoreLibrary } from '../helpers/library';
import { mockOpenLibraryEditions, WORK_HOBBIT } from '../helpers/ol-editions-mock';

const ISBN = '9780547928227';
const CORS = { 'access-control-allow-origin': '*' };
const fixture = (name: string) =>
  JSON.parse(readFileSync(join('tests/fixtures/openlibrary', name), 'utf8')) as unknown;

test.use({ serviceWorkers: 'block' });

async function mockOpenLibrary(page: Page) {
  const editions = await mockOpenLibraryEditions(page);
  const requests: string[] = [];
  // Later routes win over the editions helper's routes. Every OL URL is handled by one of them.
  await page.route('https://covers.openlibrary.org/**', (route) => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      status: 200,
      contentType: 'image/jpeg',
      headers: CORS,
      body: sampleCover(1),
    });
  });
  await page.route('https://openlibrary.org/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/search.json')
      return route.fulfill({ status: 200, json: fixture('search-q.json'), headers: CORS });
    if (path === `/isbn/${ISBN}.json`)
      return route.fulfill({
        status: 200,
        json: fixture('isbn-9780547928227.json'),
        headers: CORS,
      });
    return route.fallback();
  });
  return { editions, requests };
}

const field = (page: Page, id: string) => page.getByTestId(id).locator('input, textarea').first();
const savedRow = (page: Page, name: string) =>
  page.evaluate(
    async (title) =>
      (
        await window.__bookshelf!.db.select('SELECT * FROM booksTable WHERE title = ?', [title])
      )[0] ?? null,
    name,
  );

async function tabTo(page: Page, target: Locator) {
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 80; i++) {
      if (await target.evaluate((el) => el === document.activeElement)) return;
      await page.keyboard.press(key);
    }
  }
  await expect(target).toBeFocused();
}

async function noHorizontalScroll(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBe(0);
}

for (const viewport of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('keyboard: home menu → search → edition → prefilled form → saved book, with reload and history', async ({
      page,
    }) => {
      const ol = await mockOpenLibrary(page);
      await page.goto('/?list=for-later');
      const add = page.getByRole('button', { name: 'Add book', exact: true });
      await tabTo(page, add);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menuitem', { name: 'Add book manually' })).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: 'Search in Open Library' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/add\/search\?status=for-later$/);
      const search = page.getByTestId('ol-search-input');
      await expect(search).toBeFocused();
      await page.keyboard.type('hobbit');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('ol-result')).toHaveCount(10);
      const searchUrl = page.url();
      await noHorizontalScroll(page);

      const chooseEdition = page
        .getByTestId('ol-result')
        .first()
        .getByRole('button', { name: 'Choose edition' });
      await tabTo(page, chooseEdition);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/add/work/${WORK_HOBBIT}/editions`));
      const editionsUrl = page.url();
      await expect(page.getByTestId('ol-edition')).toHaveCount(24);
      await noHorizontalScroll(page);
      const edition = page.getByTestId('ol-edition').first();
      await tabTo(page, edition);
      await page.keyboard.press('Enter');
      const formUrl = page.url();
      await expect(page).toHaveURL(/\/book\/new\?/);
      await expect(field(page, 'field-title')).toHaveValue('Edition 0 of the work');
      await expect(field(page, 'field-author')).toHaveValue('J.R.R. Tolkien');
      await expect(page.getByRole('radio', { name: 'For later' })).toBeChecked();
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await expect(page.getByTestId('blur-hash-background')).toBeVisible();
      await expect(field(page, 'field-description')).toHaveValue(
        /The Hobbit is a tale of high adventure/,
      );
      await noHorizontalScroll(page);

      await page.reload();
      await expect(page).toHaveURL(formUrl);
      await expect(field(page, 'field-title')).toHaveValue('Edition 0 of the work');
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(editionsUrl);
      await page.goForward();
      await expect(page).toHaveURL(formUrl);
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await tabTo(page, page.getByTestId('save-button'));
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/book\/\d+$/);
      await expect(page.getByRole('heading', { name: 'Edition 0 of the work' })).toBeVisible();
      await expect(page.getByTestId('cover-image')).toBeVisible();
      expect(await savedRow(page, 'Edition 0 of the work')).toMatchObject({
        status: 2,
        has_cover: 1,
        blur_hash: expect.any(String),
      });
      expect(ol.requests).toContain('/b/id/8100000-L.jpg');
      await noHorizontalScroll(page);

      await page.goBack();
      await expect(page).toHaveURL(editionsUrl);
      await page.goBack();
      await expect(page).toHaveURL(searchUrl);
      await expect(page.getByTestId('ol-result')).toHaveCount(10);
      await page.goBack();
      await expect(page).toHaveURL(/\/\?list=for-later$/);
      await page.goForward();
      await expect(page).toHaveURL(searchUrl);
      await page.goForward();
      await expect(page).toHaveURL(editionsUrl);
      await page.goForward();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      await expect(page.getByRole('heading', { name: 'Edition 0 of the work' })).toBeVisible();
    });

    test('scan from home → ISBN lookup → prefilled form → book', async ({ page }) => {
      await mockOpenLibrary(page);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: {
            getUserMedia: () => Promise.reject(new DOMException('No camera', 'NotFoundError')),
          },
        });
      });
      await page.goto('/');
      await page.getByRole('button', { name: 'Add book', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Scan a barcode' }).click();
      const scanner = page.getByRole('dialog', { name: 'Scan a barcode' });
      await expect(scanner).toBeVisible();
      await expect(page.getByTestId('manual-isbn')).toBeFocused();
      await page.keyboard.type(ISBN);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/book\/new\?/);
      await expect(field(page, 'field-title')).toHaveValue('The Hobbit');
      await expect(field(page, 'field-isbn')).toHaveValue(ISBN);
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await noHorizontalScroll(page);
      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      expect(await savedRow(page, 'The Hobbit')).toMatchObject({
        isbn: ISBN,
        has_cover: 1,
        blur_hash: expect.any(String),
      });
    });
  });
}

test('cover choices across a form and its saved book: device crop, ISBN, and other editions', async ({
  page,
}) => {
  const ol = await mockOpenLibrary(page);
  await page.goto(
    `/book/new?title=Cover%20journey&author=Synthetic%20Author&isbn=${ISBN}&olid=${WORK_HOBBIT}`,
  );
  await page.getByTestId('cover-file-input').setInputFiles({
    name: 'device.jpg',
    mimeType: 'image/jpeg',
    buffer: sampleCover(2),
  });
  await expect(page.getByRole('dialog', { name: 'Edit cover' })).toBeVisible();
  await page.getByTestId('crop-preset-1:1').click();
  await page.getByTestId('crop-apply').click();
  await expect(page.getByTestId('cover-image')).toBeVisible();
  await page.getByTestId('cover-change').click();
  await page.getByRole('menuitem', { name: "Get cover from Open Library by book's ISBN" }).click();
  await expect(page.getByTestId('cover-image')).toBeVisible();
  expect(ol.requests).toContain(`/b/isbn/${ISBN}-L.jpg`);
  await page.getByTestId('cover-change').click();
  await page.getByRole('menuitem', { name: 'Covers from other editions' }).click();
  await expect(page.getByRole('dialog', { name: 'Covers from other editions' })).toBeVisible();
  await expect.poll(() => page.getByTestId('ol-edition').count()).toBeGreaterThanOrEqual(12);
  await page.getByTestId('ol-edition').nth(1).click();
  await expect(page.getByTestId('cover-image')).toBeVisible();
  expect(ol.requests).toContain('/b/id/8100003-L.jpg');
  await page.getByTestId('save-button').click();
  await expect(page).toHaveURL(/\/book\/\d+$/);
  expect(await savedRow(page, 'Cover journey')).toMatchObject({
    has_cover: 1,
    blur_hash: expect.any(String),
  });
});

test('offline Open Library search says so; manual add and later editing still work', async ({
  page,
  context,
}) => {
  await mockOpenLibrary(page);
  // The crop editor is a lazy chunk. This spec blocks service workers, so load it while online
  // before simulating an installed app that already has its assets cached.
  await page.goto('/');
  await page.getByRole('button', { name: 'Add book', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add book manually' }).click();
  await page.getByTestId('cover-file-input').setInputFiles({
    name: 'warm-crop.jpg',
    mimeType: 'image/jpeg',
    buffer: sampleCover(2),
  });
  await expect(page.getByRole('dialog', { name: 'Edit cover' })).toBeVisible();
  await page
    .getByRole('dialog', { name: 'Edit cover' })
    .getByRole('button', { name: 'Cancel' })
    .click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: 'Add book', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Search in Open Library' }).click();
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByTestId('ol-search-input').fill('offline title');
  await page.getByTestId('ol-search-input').press('Enter');
  const notice = page.getByTestId('ol-offline');
  await expect(notice).toContainText('Open Library needs an internet connection');
  await expect(page.getByTestId('ol-loading')).toHaveCount(0);
  await notice.getByRole('button', { name: 'Add book manually' }).click();
  await expect(page.getByTestId('book-form')).toBeVisible();
  await field(page, 'field-title').fill('Offline synthetic book');
  await field(page, 'field-author').fill('Offline Author');
  await field(page, 'field-isbn').fill(ISBN);
  await page.getByTestId('cover-add').click();
  await page.getByRole('menuitem', { name: "Get cover from Open Library by book's ISBN" }).click();
  await expect(page.getByText(/You are offline|Could not reach Open Library/).last()).toBeVisible();
  await page.getByTestId('cover-file-input').setInputFiles({
    name: 'offline-device.jpg',
    mimeType: 'image/jpeg',
    buffer: sampleCover(2),
  });
  await expect(page.getByRole('dialog', { name: 'Edit cover' })).toBeVisible();
  await page.getByTestId('crop-apply').click();
  await expect(page.getByTestId('cover-image')).toBeVisible();
  await page.getByTestId('save-button').click();
  await expect(page).toHaveURL(/\/book\/\d+$/);
  expect(await savedRow(page, 'Offline synthetic book')).toMatchObject({
    author: 'Offline Author',
    has_cover: 1,
    blur_hash: expect.any(String),
  });
  await page.getByTestId('book-menu-button').click();
  await page.getByRole('menuitem', { name: 'Edit book' }).click();
  await field(page, 'field-subtitle').fill('Edited offline');
  await page.getByTestId('save-button').click();
  await expect(page).toHaveURL(/\/book\/\d+$/);
  expect(await savedRow(page, 'Offline synthetic book')).toMatchObject({
    subtitle: 'Edited offline',
  });
});

test('restoring an older cover starts blurhash backfill; editing retains the hash', async ({
  page,
}) => {
  await restoreLibrary(page, [
    { id: 1, title: 'Restored synthetic book', status: 2, cover: 1, blurHash: null },
  ]);
  // A restore stops the current session's backfill; a fresh session starts it again.
  await page.goto('/?list=for-later');
  await expect(
    page.getByRole('link', { name: 'Restored synthetic book', exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () => (await savedRow(page, 'Restored synthetic book'))?.blur_hash, {
      timeout: 15_000,
    })
    .toEqual(expect.any(String));
  const before = await savedRow(page, 'Restored synthetic book');
  await page.getByRole('link', { name: 'Restored synthetic book', exact: true }).click();
  await expect(page.getByTestId('blur-hash-background')).toBeVisible();
  await page.getByTestId('book-menu-button').click();
  await page.getByRole('menuitem', { name: 'Edit book' }).click();
  await field(page, 'field-subtitle').fill('After restore');
  await page.getByTestId('save-button').click();
  await expect(page).toHaveURL(/\/book\/1$/);
  expect(await savedRow(page, 'Restored synthetic book')).toMatchObject({
    subtitle: 'After restore',
    blur_hash: before!.blur_hash,
  });
});

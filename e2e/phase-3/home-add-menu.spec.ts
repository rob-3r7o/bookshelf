import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '../fixtures';

test.use({ serviceWorkers: 'block' });

const ISBN = '9780547928227';
const UNKNOWN_ISBN = '9780306406157';
const LONG_TITLE = 'LongUnbrokenSyntheticTitle'.repeat(7);
const LONG_AUTHOR = 'LongSyntheticAuthor'.repeat(8);
const fixture = (name: string) =>
  JSON.parse(readFileSync(join('tests/fixtures/openlibrary', name), 'utf8')) as Record<
    string,
    unknown
  >;

async function mockOpenLibrary(page: Page) {
  const state = { offline: false, long: false, failIsbn: false };
  await page.route('https://covers.openlibrary.org/**', (route) => route.fulfill({ status: 404 }));
  await page.route('https://openlibrary.org/**', (route) => {
    if (state.offline) return route.abort('internetdisconnected');
    const path = new URL(route.request().url()).pathname;
    if (state.failIsbn && path.startsWith('/isbn/')) return route.abort('failed');
    let body: Record<string, unknown> | undefined;
    if (path === `/isbn/${ISBN}.json`) {
      body = fixture('isbn-9780547928227.json');
      if (state.long) body.title = LONG_TITLE;
    } else if (path === '/works/OL27482W.json') body = fixture('work-hobbit.json');
    else if (path === '/authors/OL26320A.json') {
      body = fixture('author-tolkien.json');
      if (state.long) body.name = LONG_AUTHOR;
    } else if (path === '/search.json') body = fixture('search-q.json');
    return route.fulfill({
      status: body ? 200 : 404,
      json: body ?? {},
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  return state;
}

async function home(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: () => Promise.reject(new DOMException('No camera', 'NotFoundError')) },
    });
  });
  await page.goto('/?list=for-later');
  await expect(page.getByTestId('book-count')).toBeVisible();
}

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

const fab = (page: Page) => page.getByRole('button', { name: 'Add book', exact: true });
const scanner = (page: Page) => page.getByRole('dialog', { name: 'Scan a barcode' });
const hasScannerMarker = (page: Page) =>
  page.evaluate(() => {
    const state = window.history.state as { usr?: { bookshelfDialog?: boolean } } | null;
    return state?.usr?.bookshelfDialog === true;
  });

async function noHorizontalScroll(page: Page, overlay?: Locator) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBe(0);
  // Check only the overlay this flow opened. The desktop sort drawer stays mounted off-screen,
  // and a menu that just navigated away may still be completing its exit transition.
  if (!overlay) return;
  await expect(overlay).toBeInViewport();
  await expect.poll(() => overlay.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
}

async function scanWithKeyboard(page: Page, isbn: string) {
  await tabTo(page, fab(page));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Add book manually' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Scan a barcode' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(scanner(page)).toBeVisible();
  await expect(page.getByTestId('manual-isbn')).toBeFocused();
  await noHorizontalScroll(page, scanner(page));
  await page.keyboard.type(isbn);
  await page.keyboard.press('Enter');
}

for (const viewport of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('responsive add menu: keyboard navigation, Escape focus return, and manual add', async ({
      page,
    }) => {
      await mockOpenLibrary(page);
      await home(page);
      await tabTo(page, fab(page));
      await page.keyboard.press('Enter');
      const sheet = page.getByRole('dialog', { name: 'Add book', exact: true });
      if (viewport.width < 600) {
        await expect(sheet).toBeVisible();
        // Visibility alone does not wait for the sheet's entrance slide to finish.
        await expect
          .poll(async () => {
            const bounds = await sheet.boundingBox();
            return bounds ? Math.abs(bounds.y + bounds.height - viewport.height) : Infinity;
          })
          .toBeLessThan(2);
      } else {
        await expect(sheet).toHaveCount(0);
        await expect(page.getByRole('menu', { name: 'Add book' })).toBeVisible();
      }
      await noHorizontalScroll(
        page,
        viewport.width < 600 ? sheet : page.getByRole('menu', { name: 'Add book' }),
      );
      await expect(page.getByRole('menuitem', { name: 'Add book manually' })).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: 'Search in Open Library' })).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(page.getByRole('menuitem', { name: 'Add book manually' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(fab(page)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menuitem', { name: 'Add book manually' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/book\/new\?status=for-later$/);
      await expect(page.getByTestId('book-form')).toBeVisible();
      await noHorizontalScroll(page);
    });

    test('search menu action and N/O shortcuts use the active list and appear in help', async ({
      page,
    }) => {
      await mockOpenLibrary(page);
      await home(page);
      await page.keyboard.press('?');
      const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
      await expect(help).toContainText('Add book manually');
      await expect(help.locator('kbd', { hasText: /^N$/ })).toBeVisible();
      await expect(help).toContainText('Search in Open Library');
      await expect(help.locator('kbd', { hasText: /^O$/ })).toBeVisible();
      await page.keyboard.press('o');
      await expect(page).toHaveURL(/\/\?list=for-later$/);
      await page.keyboard.press('Escape');
      await expect(help).toHaveCount(0);
      await page.keyboard.press('n');
      await expect(page).toHaveURL(/\/book\/new\?status=for-later$/);
      await page.goBack();
      await expect(fab(page)).toBeVisible();
      await page.keyboard.press('o');
      await expect(page).toHaveURL(/\/add\/search\?status=for-later$/);
      await page.getByTestId('ol-search-input').press('n');
      await page.getByTestId('ol-search-input').press('o');
      await expect(page.getByTestId('ol-search-input')).toHaveValue('no');
      await page.goBack();
      await fab(page).click();
      await page.getByRole('menuitem', { name: 'Search in Open Library' }).click();
      await expect(page).toHaveURL(/\/add\/search\?status=for-later$/);
      await noHorizontalScroll(page);
    });

    test('scanner cancel and browser Back restore the FAB without leaving home', async ({
      page,
    }) => {
      await mockOpenLibrary(page);
      await home(page);
      for (const close of ['Escape', 'Back']) {
        await fab(page).click();
        await page.getByRole('menuitem', { name: 'Scan a barcode' }).click();
        await expect(scanner(page)).toBeVisible();
        if (close === 'Back') await page.goBack();
        else await page.keyboard.press('Escape');
        await expect(scanner(page)).toHaveCount(0);
        await expect(fab(page)).toBeFocused();
        await expect(page).toHaveURL(/\/\?list=for-later$/);
      }
    });

    test('a scanner marker is cleared after reload and after Forward onto it', async ({ page }) => {
      await mockOpenLibrary(page);
      await home(page);
      await fab(page).click();
      await page.getByRole('menuitem', { name: 'Scan a barcode' }).click();
      await expect(scanner(page)).toBeVisible();
      await expect.poll(() => hasScannerMarker(page)).toBe(true);
      await page.reload();
      await expect(scanner(page)).toHaveCount(0);
      await expect.poll(() => hasScannerMarker(page)).toBe(false);
      await expect(page).toHaveURL(/\/\?list=for-later$/);
      await page.goForward();
      await expect.poll(() => hasScannerMarker(page)).toBe(false);
      await expect(scanner(page)).toHaveCount(0);
      await expect(fab(page)).toBeVisible();
    });

    test('dismissing the scanner then going Forward clears the stale marker', async ({ page }) => {
      await mockOpenLibrary(page);
      await home(page);
      await fab(page).click();
      await page.getByRole('menuitem', { name: 'Scan a barcode' }).click();
      await expect(scanner(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(scanner(page)).toHaveCount(0);
      await expect.poll(() => hasScannerMarker(page)).toBe(false);
      await page.goForward();
      await expect.poll(() => hasScannerMarker(page)).toBe(false);
      await expect(scanner(page)).toHaveCount(0);
      await expect(fab(page)).toBeVisible();
    });

    test('scanned ISBN carries a complete prefill URL through reload, and Back returns home', async ({
      page,
    }) => {
      const mock = await mockOpenLibrary(page);
      mock.long = true;
      await home(page);
      await scanWithKeyboard(page, ISBN);
      await expect(page.getByTestId('book-form')).toBeVisible();
      const url = new URL(page.url());
      expect(url.pathname).toBe('/book/new');
      expect(url.searchParams.get('status')).toBe('for-later');
      expect(url.searchParams.get('isbn')).toBe(ISBN);
      expect(url.searchParams.get('title')).toBe(LONG_TITLE);
      expect(url.searchParams.get('author')).toBe(LONG_AUTHOR);
      expect(url.searchParams.get('coverId')).toBe('12003329');
      expect(url.searchParams.get('work')).toBe('OL27482W');
      await expect(page.getByRole('textbox', { name: 'Enter the title' })).toHaveValue(LONG_TITLE);
      await expect(page.getByLabel('Enter the author', { exact: true })).toHaveValue(LONG_AUTHOR);
      await noHorizontalScroll(page);
      await page.reload();
      await expect(page.getByTestId('book-form')).toBeVisible();
      await expect(page).toHaveURL(url.href);
      expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual(
        Object.fromEntries(url.searchParams),
      );
      await expect(page.getByRole('textbox', { name: 'Enter the title' })).toHaveValue(LONG_TITLE);
      await expect(page.getByLabel('Enter the author', { exact: true })).toHaveValue(LONG_AUTHOR);
      await noHorizontalScroll(page);
      await page.goBack();
      await expect(fab(page)).toBeVisible();
      await expect(page).toHaveURL(/\/\?list=for-later$/);
      await expect(scanner(page)).toHaveCount(0);
    });

    test('unknown ISBN falls back to ISBN search and can be added manually', async ({ page }) => {
      await mockOpenLibrary(page);
      await home(page);
      await scanWithKeyboard(page, UNKNOWN_ISBN);
      await expect(page.getByTestId('ol-search-input')).toHaveValue(UNKNOWN_ISBN);
      expect(new URL(page.url()).searchParams.get('type')).toBe('isbn');
      // Direct ISBN URLs stay on search until submitted, so Back/reload never jump away.
      await page.getByTestId('ol-search-input').press('Enter');
      await page.getByRole('button', { name: 'Click here to add the book manually' }).click();
      await expect(page.getByTestId('book-form')).toBeVisible();
      expect(new URL(page.url()).searchParams.get('isbn')).toBe(UNKNOWN_ISBN);
      expect(new URL(page.url()).searchParams.get('status')).toBe('for-later');
      await noHorizontalScroll(page);
    });

    test('a network failure while online shows Retry and manual add immediately', async ({
      page,
    }) => {
      const mock = await mockOpenLibrary(page);
      mock.failIsbn = true;
      await home(page);
      await scanWithKeyboard(page, ISBN);
      await expect(page.getByTestId('ol-search-input')).toHaveValue(ISBN);
      await expect(page.getByTestId('ol-error')).toContainText('Could not reach Open Library');
      await expect(
        page.getByTestId('ol-error').getByRole('button', { name: 'Try again' }),
      ).toBeVisible();
      await expect(
        page.getByTestId('ol-error').getByRole('button', { name: 'Add book manually' }),
      ).toBeVisible();
      expect(await page.evaluate(() => navigator.onLine)).toBe(true);
      mock.failIsbn = false;
      await page.getByTestId('ol-error').getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByTestId('book-form')).toBeVisible();
    });

    test('scanner works offline and retains the ISBN for manual add', async ({ page, context }) => {
      const mock = await mockOpenLibrary(page);
      await home(page);
      // Load the lazily imported scanner before cutting the connection.
      await fab(page).click();
      await page.getByRole('menuitem', { name: 'Scan a barcode' }).click();
      await expect(scanner(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(scanner(page)).toHaveCount(0);
      mock.offline = true;
      await context.setOffline(true);
      await scanWithKeyboard(page, ISBN);
      await expect(page.getByTestId('ol-search-input')).toHaveValue(ISBN);
      await expect(
        page.getByText('You are offline. Open Library needs an internet connection.'),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Add book manually', exact: true }).click();
      await expect(page.getByTestId('book-form')).toBeVisible();
      expect(new URL(page.url()).searchParams.get('isbn')).toBe(ISBN);
      await noHorizontalScroll(page);
    });
  });
}

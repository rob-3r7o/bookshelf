// P5A-5: every tile by keyboard, each settings route directly, after a reload and with Back, the
// default format on new books, and the outside links. Open Library and GitHub are mocked.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '../fixtures';
import { mockOpenLibraryEditions } from '../helpers/ol-editions-mock';

// The app's service worker would carry the cross-origin requests past `page.route` in WebKit.
test.use({ serviceWorkers: 'block' });

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const SCREENS = [
  ['Book lists order', '/settings/lists-order', 'lists-order', 'Book lists order'],
  [
    'Default tags for new books',
    '/settings/default-tags',
    'default-tags',
    'Default tags for new books',
  ],
  [
    'Download missing covers',
    '/settings/missing-covers',
    'missing-covers',
    'Download missing covers',
  ],
  ['Find missing genres', '/settings/missing-genres', 'missing-genres', 'Find missing genres'],
  ['Backup and restore', '/settings/backup', 'backup', 'Backup'],
  ['Appearance', '/settings/appearance', 'appearance', 'Appearance'],
  ['Third-party licences', '/settings/licences', 'licences', 'Third-party licences'],
] as const;
/** The accent screen is reached from Appearance (a later task), not from a tile. */
const ROUTES = [...SCREENS, ['', '/settings/accent', 'accent', 'Select accent color']] as const;

const EXTERNAL = [
  ['Source code', 'https://github.com/rob-3r7o/bookshelf'],
  ['Licence', 'https://github.com/rob-3r7o/bookshelf/blob/main/LICENSE'],
  ['Openreads source code', 'https://github.com/mateusz-bak/openreads'],
  ['Sponsor the author of Openreads', 'https://github.com/sponsors/mateusz-bak'],
] as const;

const root = (page: Page) => page.getByTestId('route-settings');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true });
const path = (page: Page) => new URL(page.url()).pathname;
const tile = (page: Page, title: string) =>
  root(page)
    .locator('a, button')
    .filter({ has: page.getByText(title, { exact: true }) });

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** Tabs to a tile and checks that the keyboard focus can be seen. */
async function reach(page: Page, title: string) {
  const target = tile(page, title);
  await tabTo(page, target);
  await expect(target).toHaveCSS('outline-style', 'solid');
  return target;
}

const noHorizontalScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('every tile works with the keyboard, and Back returns to Settings', async ({ page }) => {
      await page
        .context()
        .route('https://github.com/**', (route) =>
          route.fulfill({ status: 200, contentType: 'text/html', body: '<title>mock</title>' }),
        );
      await page.goto('/settings');
      await expect(root(page)).toBeVisible();
      await noHorizontalScroll(page);

      // Trash keeps its own Back rule (phones only); the browser's Back works everywhere.
      await reach(page, 'Deleted books');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/trash$/);
      await expect(heading(page, 'Deleted books')).toBeVisible(); // Settings has a Back too
      if (vp.width < 600) await back(page).press('Enter');
      else await page.goBack();
      await expect(root(page)).toBeVisible();

      const format = await reach(page, 'Default books format');
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Default books format' });
      await expect(dialog.getByRole('button', { name: 'Paperback' })).toBeFocused();
      await noHorizontalScroll(page);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(format).toBeFocused();
      await page.keyboard.press('Space');
      await expect(dialog.getByRole('button', { name: 'Paperback' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: 'Hardcover' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog).toHaveCount(0);
      await expect(format).toBeFocused();
      await expect(format).toContainText('Hardcover');
      await page.reload();
      await expect(tile(page, 'Default books format')).toContainText('Hardcover');

      for (const [title, url, id, screenTitle] of SCREENS) {
        await reach(page, title);
        await page.keyboard.press('Enter');
        await expect(page.getByTestId(`route-settings-${id}`)).toBeVisible();
        expect(path(page)).toBe(url);
        await expect(heading(page, screenTitle)).toBeVisible();
        await noHorizontalScroll(page);
        await back(page).press('Enter');
        await expect(root(page)).toBeVisible();
        expect(path(page)).toBe('/settings');
      }

      for (const [title, url] of EXTERNAL) {
        const link = await reach(page, title);
        await expect(link).toHaveAttribute('href', url);
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        const opened = page.waitForEvent('popup');
        await page.keyboard.press('Enter');
        const popup = await opened;
        await expect(popup).toHaveURL(url);
        expect(await popup.evaluate(() => window.opener === null)).toBe(true);
        await popup.close();
        expect(path(page)).toBe('/settings');
      }
    });

    for (const [, url, id, screenTitle] of ROUTES) {
      test(`${url}: direct entry, reload, and Back to its parent`, async ({ page }) => {
        await page.goto(url);
        for (const visit of ['entry', 'reload']) {
          if (visit === 'reload') await page.reload();
          await expect(page.getByTestId(`route-settings-${id}`)).toBeVisible();
          await expect(heading(page, screenTitle)).toBeVisible();
          expect(path(page)).toBe(url);
          await noHorizontalScroll(page);
        }
        await back(page).click();
        const parent = url === '/settings/accent' ? '/settings/appearance' : '/settings';
        await expect.poll(() => path(page)).toBe(parent);
      });
    }

    test('/settings: direct entry, reload, and Back to Home', async ({ page }) => {
      await page.goto('/settings');
      await expect(root(page)).toBeVisible();
      await page.reload();
      await expect(root(page)).toBeVisible();
      await back(page).click();
      await expect(page.getByRole('tab', { name: /Finished/ })).toBeVisible();
      expect(path(page)).toBe('/');
    });

    test('Back after in-app navigation returns where the visit came from', async ({ page }) => {
      await page.goto('/statistics');
      if (vp.width < 600) {
        await page.getByRole('button', { name: 'More actions' }).click();
        await page.getByRole('menuitem', { name: 'Settings' }).click();
      } else {
        await page.getByRole('link', { name: 'Settings' }).click();
      }
      await tile(page, 'Appearance').click();
      await back(page).click();
      await expect(root(page)).toBeVisible();
      await back(page).click();
      // From the menu of Statistics back to it; as a section of its own, to Books.
      await expect.poll(() => path(page)).toBe(vp.width < 600 ? '/statistics' : '/');
    });

    test('the default format applies to manual, search and scanned books', async ({ page }) => {
      await mockOpenLibraryEditions(page);
      const fixture = (name: string) =>
        JSON.parse(readFileSync(join('tests', 'fixtures', 'openlibrary', name), 'utf8')) as Record<
          string,
          unknown
        >;
      const json = (body: unknown) => ({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(body),
      });
      await page.route('https://openlibrary.org/search.json*', (route) =>
        route.fulfill(json(fixture('search-q.json'))),
      );
      // Without a `physical_format` of its own, which would rightly win over the default.
      const edition = fixture('isbn-9780547928227.json');
      delete edition.physical_format;
      await page.route('https://openlibrary.org/isbn/9780547928227.json', (route) =>
        route.fulfill(json(edition)),
      );
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: {
            getUserMedia: () => Promise.reject(new DOMException('no camera', 'NotFoundError')),
          },
        });
      });

      await page.goto('/settings');
      await tile(page, 'Default books format').click();
      await page.getByRole('dialog').getByRole('button', { name: 'E-book' }).click();
      await expect(tile(page, 'Default books format')).toContainText('E-book');
      const format = page.getByTestId('format-select').getByRole('combobox');

      await page.goto('/book/new');
      await expect(format).toHaveText('E-book');

      await page.goto('/add/search');
      await page.getByTestId('ol-search-input').fill('hobbit');
      await page.getByTestId('ol-search-input').press('Enter');
      await page.getByTestId('ol-result').first().getByRole('button', { name: 'Add book' }).click();
      await expect(format).toHaveText('E-book');
      expect(new URL(page.url()).searchParams.get('format')).toBe('ebook');

      await page.goto('/');
      await page.getByRole('button', { name: 'Add book', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Scan a barcode' }).click();
      await page.getByTestId('manual-isbn').fill('9780547928227');
      await page.getByTestId('manual-isbn').press('Enter');
      await expect(format).toHaveText('E-book');
      expect(new URL(page.url()).searchParams.get('isbn')).toBe('9780547928227');
      expect(new URL(page.url()).searchParams.get('format')).toBe('ebook');
    });
  });
}

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('tiles and the format dialog answer to taps', async ({ page }) => {
    await page.goto('/settings');
    await tile(page, 'Default books format').tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Audiobook' }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(tile(page, 'Default books format')).toContainText('Audiobook');
    await tile(page, 'Appearance').tap();
    await expect(page.getByTestId('route-settings-appearance')).toBeVisible();
    await back(page).tap();
    await expect(root(page)).toBeVisible();
  });
});

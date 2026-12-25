// P2-4 acceptance: the app shell at phone, large-phone and desktop sizes: navigation per width,
// no horizontal scroll, keyboard-only movement between sections, every route loads directly and
// after a reload (SPA fallback), and dev routes do not exist in a production build.
import { expect, test, type Locator, type Page } from '../fixtures';
import { mockOpenLibraryEditions } from '../helpers/ol-editions-mock';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740, nav: 'bottom' },
  { name: 'phone 390x844', width: 390, height: 844, nav: 'bottom' },
  { name: 'desktop 1440x900', width: 1440, height: 900, nav: 'drawer' },
] as const;

const SIMILAR_VALUES = [
  'plain',
  'with space',
  'a/b',
  '100%',
  'what?',
  'C#',
  'a+b',
  '/ % ? # + and spaces',
];

/** Presses Tab until `target` has focus (fails after `max` presses). */
async function tabTo(page: Page, target: Locator, max = 40) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error('Tab never reached the target');
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

const homeLoaded = (page: Page) => expect(page.getByTestId('book-count')).toBeVisible();

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('shows the navigation that fits the width', async ({ page }) => {
      await page.goto('/');
      await homeLoaded(page);
      const nav = page.getByRole('navigation', { name: 'Main navigation' });
      await expect(nav).toHaveCount(1);
      if (vp.nav === 'bottom') {
        await expect(page.getByTestId('nav-bottom')).toBeVisible();
        await expect(page.getByTestId('nav-drawer')).toHaveCount(0);
        await expect(page.getByTestId('nav-rail')).toHaveCount(0);
        await expect(nav.getByRole('link')).toHaveText(['Books', 'Discover', 'Statistics']);
        // Trash, Display and Settings live in the overflow menu on phones.
        await page.getByRole('button', { name: 'More actions' }).click();
        await expect(page.getByRole('menuitem')).toHaveText([
          'Sort / filter',
          'Series',
          'Quotes',
          'Trash',
          'Display',
          'Settings',
        ]);
      } else {
        await expect(page.getByTestId('nav-drawer')).toBeVisible();
        await expect(page.getByTestId('nav-bottom')).toHaveCount(0);
        await expect(nav.getByRole('link')).toHaveText([
          'Books',
          'Discover',
          'Statistics',
          'Trash',
          'Settings',
        ]);
        await expect(nav.getByRole('link', { name: 'Books' })).toHaveAttribute(
          'aria-current',
          'page',
        );
      }
      await expect(page.getByText('Bookshelf', { exact: true })).toBeVisible();
    });

    test('has no horizontal scroll on any route', async ({ page }) => {
      for (const path of [
        '/',
        '/?list=unfinished',
        '/statistics',
        '/settings',
        '/trash',
        '/search',
        '/display',
        '/book/new',
        '/book/1',
        '/similar/tag/' + encodeURIComponent('a very long tag '.repeat(12)),
        '/nowhere',
      ]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoHorizontalScroll(page);
      }
    });

    test('moves between sections with the keyboard only', async ({ page }) => {
      await page.goto('/');
      await homeLoaded(page);
      const nav = page.getByRole('navigation', { name: 'Main navigation' });

      await tabTo(page, nav.getByRole('link', { name: 'Statistics' }));
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/statistics$/);
      await expect(page.getByTestId('route-statistics')).toContainText('Statistics year');
      await expect(nav.getByRole('link', { name: 'Statistics' })).toHaveAttribute(
        'aria-current',
        'page',
      );

      if (vp.nav === 'drawer') {
        await tabTo(page, nav.getByRole('link', { name: 'Trash' }));
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/\/trash$/);
        await tabTo(page, nav.getByRole('link', { name: 'Settings' }));
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/\/settings$/);
      }

      await tabTo(page, nav.getByRole('link', { name: 'Books' }));
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/$/);
      await homeLoaded(page);
    });

    test('Statistics reaches Settings through its overflow menu on phones only', async ({
      page,
    }) => {
      await page.goto('/statistics');
      await expect(page.getByTestId('route-statistics')).toBeVisible();
      const more = page.getByRole('button', { name: 'More actions' });
      if (vp.nav === 'bottom') {
        await tabTo(page, more);
        await page.keyboard.press('Enter');
        await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/\/settings$/);
      } else {
        await expect(more).toHaveCount(0); // the navigation rail already offers Settings
      }
    });

    test('keyboard shortcuts: / opens search, n a new book, ? the help', async ({ page }) => {
      await page.goto('/');
      await homeLoaded(page);
      await page.keyboard.press('/');
      await expect(page).toHaveURL(/\/search$/);
      // The search field takes focus, so "n" is typed there; shortcuts work from home.
      await page.goBack();
      await homeLoaded(page);
      await page.keyboard.press('n');
      await expect(page).toHaveURL(/\/book\/new\?status=read$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/$/);

      // The help dialog opens on "?" and gives focus back to where it was.
      const search = page.getByRole('link', { name: 'Search in your books' });
      await search.focus();
      await page.keyboard.press('?');
      const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText('Search in your books');
      await expectNoHorizontalScroll(page);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(search).toBeFocused();

      // While the dialog is open the page shortcuts are off.
      await page.keyboard.press('?');
      await expect(dialog).toBeVisible();
      await page.keyboard.press('n');
      await expect(page).toHaveURL(/\/$/);
      await page.keyboard.press('Escape');
    });

    test('?list= selects the list and tab changes replace the query', async ({ page }) => {
      await page.goto('/?list=for-later');
      await homeLoaded(page);
      await expect(page.getByRole('tab', { name: /For later/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await page.getByRole('tab', { name: /Unfinished/ }).click();
      await expect(page).toHaveURL(/\?list=unfinished$/);
      await page.reload();
      await expect(page.getByRole('tab', { name: /Unfinished/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      // One Back leaves the app's home (the tab changes did not add history entries).
      await page.getByRole('link', { name: 'Search in your books' }).click();
      await page.goBack();
      await expect(page).toHaveURL(/\?list=unfinished$/);
    });

    test('Back control falls back to home on a direct entry, and steps back otherwise', async ({
      page,
    }) => {
      await page.goto('/search');
      await page.getByRole('button', { name: 'Back' }).click();
      await expect(page).toHaveURL(/\/$/);
      await homeLoaded(page);

      await page.getByRole('link', { name: 'Search in your books' }).click();
      await expect(page).toHaveURL(/\/search$/);
      await page.getByRole('button', { name: 'Back' }).click();
      await expect(page).toHaveURL(/\/$/);
    });
  });
}

test.describe('direct links and reload', () => {
  // The editions route asks Open Library: mocked, and no service worker to carry it past the mock.
  test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  test.beforeEach(async ({ page }) => {
    await mockOpenLibraryEditions(page);
  });

  const ROUTES: [string, string][] = [
    ['/', 'book-count'],
    ['/?list=in-progress', 'book-count'],
    ['/book/new', 'book-form'],
    ['/book/7', 'book-not-found'],
    ['/book/7/edit', 'book-not-found'],
    ['/book/7/duplicate', 'book-not-found'],
    ['/search', 'route-search'],
    ['/add/search', 'route-ol-search'],
    ['/add/work/OL27482W/editions', 'route-ol-editions'],
    ['/trash', 'route-trash'],
    ['/display', 'route-display'],
    ['/statistics', 'route-statistics'],
    ['/statistics/year/2026', 'route-year-summary'],
    ['/settings', 'route-settings'],
    ['/no/such/page', 'route-not-found'],
  ];

  for (const [path, marker] of ROUTES) {
    test(`${path} loads directly and after reload`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByTestId(marker)).toBeVisible();
      await page.reload();
      await expect(page.getByTestId(marker)).toBeVisible();
      expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(path);
    });
  }

  for (const kind of ['tag', 'author', 'publisher']) {
    for (const value of SIMILAR_VALUES) {
      test(`/similar/${kind}/${encodeURIComponent(value)} keeps its value`, async ({ page }) => {
        const path = `/similar/${kind}/${encodeURIComponent(value)}`;
        await page.goto(path);
        const shown = page.getByTestId('route-param');
        await expect(shown).toHaveText(value);
        await page.reload();
        await expect(shown).toHaveText(value);
        expect(new URL(page.url()).pathname).toBe(path);
      });
    }
  }
});

test.describe('production build (no dev tools)', () => {
  // Served by the second web server in playwright.config.ts (build without VITE_DEV_TOOLS).
  test.use({
    baseURL: process.env.E2E_PROD_URL ?? 'http://localhost:4174',
    viewport: { width: 390, height: 844 },
  });

  for (const hash of [
    '#/dev',
    '#/dev/backup',
    '#/dev/storage',
    '#/dev/cors-probe',
    '#/dev/scanner',
  ]) {
    test(`${hash} shows the normal app and no test hooks`, async ({ page }) => {
      await page.goto(`/${hash}`);
      await homeLoaded(page);
      await expect(page.getByText('Dev tools')).toHaveCount(0);
      await expect(
        page.getByRole('heading', { name: /backup|storage|probe|scanner/i }),
      ).toHaveCount(0);
      expect(await page.evaluate(() => '__bookshelf' in window)).toBe(false);
    });
  }

  test('deep links are served by the SPA fallback', async ({ page }) => {
    await page.goto('/similar/tag/a%2Fb');
    await expect(page.getByTestId('route-param')).toHaveText('a/b');
    await page.goto('/trash');
    await expect(page.getByTestId('route-trash')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('route-trash')).toBeVisible();
  });

  // Cloudflare Pages answers unknown addresses with index.html while there is no 404.html at the
  // top, and unknown /assets/ files with the 404 page of that folder.
  test('the build ships the 404 page for old assets, not one for the app', async ({ request }) => {
    expect(await (await request.get('/assets/404.html')).text()).toContain('older version');
    expect(await (await request.get('/404.html')).text()).toContain('id="root"');
    expect(await (await request.get('/sw.js')).text()).not.toContain('404.html');
  });
});

// P10-6 (plans/phase-10.md): the pages of Discover in a real browser, with the made-up files of
// tests/helpers/discover-data.ts in place of the data site, and with covers and descriptions that
// are made up too. No test reaches the network: whatever is not answered here is refused and fails.
import type { BrowserContext, Route } from '@playwright/test';
import {
  DATA_DAY,
  testCatalogue,
  testCharts,
  testTrending,
} from '../../tests/helpers/discover-data';
import { paths } from '../../src/ui/app-shell/routes';
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, sampleCover, type BookSpec } from '../helpers/library';
import { origin } from '../helpers/origin';

const CORS = { 'access-control-allow-origin': '*' };
const NOON = `${DATA_DAY}T12:00:00`;

interface World {
  /** Neither the data site nor covers nor descriptions can be had. */
  isDown: boolean;
  /** Covers wait for this. */
  covers: Promise<void>;
  /** The addresses that were asked for, without those of the app itself. */
  asked: string[];
  /** Those that nothing here answers. */
  unknown: string[];
}
const worlds = new WeakMap<BrowserContext, World>();
const worldOf = (page: Page) => worlds.get(page.context())!;

const german = testCharts('de');
german.books[0]!.title = 'Der lange Tisch';
const FILES: Record<string, unknown> = {
  'books.json': testCatalogue(),
  'charts/us.json': testCharts('us'),
  'charts/de.json': german,
  'trending.json': testTrending(),
};
/** The same as text, by address, and without the covers. */
const WITHOUT_COVERS: Record<string, string> = Object.fromEntries(
  Object.entries({
    ...FILES,
    'books.json': { ...testCatalogue(), cover: testCatalogue().cover.map(() => 0) },
    'charts/us.json': {
      ...testCharts('us'),
      books: testCharts('us').books.map((book) => ({ ...book, cover: undefined })),
    },
  }).map(([name, file]) => [`/v1/${name}`, JSON.stringify(file)]),
);
const DESCRIPTION =
  'Two sisters are left alone with a wood that grows at night. ' +
  'What they plant by day is gone in the morning, and something else stands in its place. '.repeat(
    9,
  );

/** Everything outside of `app` is answered from here. */
async function makeWorld(context: BrowserContext, app: string): Promise<World> {
  const world: World = { isDown: false, covers: Promise.resolve(), asked: [], unknown: [] };
  worlds.set(context, world);
  const json = (route: Route, body: unknown) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: CORS,
      body: JSON.stringify(body),
    });
  await context.route(
    (url) => url.origin !== app,
    async (route) => {
      const url = new URL(route.request().url());
      world.asked.push(url.href);
      if (world.isDown) return route.abort('internetdisconnected');
      if (url.hostname.endsWith('pages.dev')) {
        const file = FILES[url.pathname.replace('/v1/', '')];
        return file === undefined
          ? route.fulfill({ status: 404, headers: CORS, body: 'no' })
          : json(route, file);
      }
      if (/^(covers\.openlibrary\.org|is1-ssl\.mzstatic\.com)$/.test(url.hostname)) {
        await world.covers;
        return route
          .fulfill({ status: 200, contentType: 'image/jpeg', headers: CORS, body: sampleCover(2) })
          .catch(() => undefined); // the page has gone on meanwhile
      }
      if (url.href.startsWith('https://openlibrary.org/works/'))
        return json(route, { description: { value: DESCRIPTION } });
      if (url.href.startsWith('https://itunes.apple.com/lookup?id='))
        return json(route, { resultCount: 1, results: [{ description: DESCRIPTION }] });
      world.unknown.push(url.href);
      return route.abort();
    },
  );
  return world;
}

/** Somebody who loves The Salt Crown and has put a crime novel aside for later. */
const READER: BookSpec[] = [
  { id: 1, title: 'The Salt Crown', author: 'Mira Holloway', status: 0, extra: { rating: 50 } },
  { id: 2, title: 'Cold Ledger', author: 'Nadia Brandt', status: 2, cover: 1 },
];

const shelf = (page: Page, id: string) => page.getByTestId(`shelf-${id}`);
const card = (page: Page, id: string, title: string) =>
  shelf(page, id)
    .getByTestId('suggestion')
    .filter({ has: page.getByRole('link', { name: title, exact: true }) });
const titles = (page: Page, id: string) => shelf(page, id).locator('.card-link').allTextContents();
const address = (page: Page) => {
  const { pathname, search } = new URL(page.url());
  return pathname + search;
};
const openFeed = async (page: Page) => {
  await page.goto(paths.discover);
  await expect(shelf(page, 'foryou')).toBeVisible();
  await expect(shelf(page, 'charts')).toBeAttached();
};

test.describe('with a library', () => {
  // The app's service worker would carry the requests past the routes in WebKit.
  test.use({ serviceWorkers: 'block' });
  test.beforeEach(async ({ context, page, baseURL }) => {
    await makeWorld(context, new URL(baseURL!).origin);
    await page.clock.setFixedTime(new Date(NOON));
    await restoreLibrary(page, READER);
  });
  test.afterEach(({ page }) => expect(worldOf(page).unknown).toEqual([]));

  for (const [name, width, height] of [
    ['phone', 390, 844],
    ['tablet', 820, 1180],
    ['desktop', 1440, 900],
  ] as const) {
    test(`${name}: the shelves with their reasons; covers that come late move nothing`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      let send = () => {};
      worldOf(page).covers = new Promise((resolve) => (send = resolve));
      await openFeed(page);
      await expect(page.getByRole('heading', { level: 1, name: 'Discover' })).toBeVisible();
      await expect(card(page, 'foryou', 'Thornwood').getByTestId('reason')).toHaveText(
        'Because you liked The Salt Crown',
      );
      await expect(page.getByRole('region', { name: 'Bestsellers' })).toContainText(
        'Apple Books · United States · December 25, 2026',
      );
      // The reader's own book has its own cover and leads to its page in the library.
      const own = card(page, 'later', 'Cold Ledger');
      await expect(own.getByRole('link')).toHaveAttribute('href', '/book/2');
      await expect(own.locator('img')).toHaveAttribute('src', /^blob:/);

      const places = () =>
        page.getByTestId('suggestion').evaluateAll((cards) =>
          cards.map((each) => {
            const { left, top, width, height } = each.getBoundingClientRect();
            return [left, top, width, height].map(Math.round);
          }),
        );
      const before = await places();
      send();
      await expect(card(page, 'foryou', 'Thornwood').locator('img')).toHaveAttribute(
        'data-shown',
        'true',
      );
      expect(await places()).toEqual(before);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
    });
  }

  test('filters act at once, live in the address, and Back brings them back', async ({ page }) => {
    await openFeed(page);
    await page.getByRole('button', { name: 'Filters' }).click();
    const sheet = page.getByTestId('discover-filters');
    await sheet.getByRole('button', { name: 'Crime and thrillers' }).click();
    await sheet.getByRole('button', { name: '251 to 500 pages' }).click();
    await expect(page).toHaveURL(/\?genre=crime&length=medium$/);
    await expect.poll(() => titles(page, 'charts')).toEqual(['The Ninth Witness']);
    await page.keyboard.press('Escape');

    await card(page, 'charts', 'The Ninth Witness').getByRole('link').first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'The Ninth Witness' })).toBeVisible();
    await page.goBack();
    expect(address(page)).toBe('/discover?genre=crime&length=medium');
    expect(await titles(page, 'charts')).toEqual(['The Ninth Witness']);

    await page.getByRole('button', { name: 'Remove filter: Crime and thrillers' }).click();
    await expect(page).toHaveURL(/\/discover\?length=medium$/);
    await page.reload();
    await expect(page.getByTestId('active-filters').getByRole('button')).toHaveText([
      '251 to 500 pages',
    ]);
    // One step back leaves the page: the filters are none.
    await page.goBack();
    expect(address(page)).not.toContain('/discover');
  });

  test('Back finds the page and the row where they were, and the book that was open', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await openFeed(page);
    const row = shelf(page, 'charts').getByRole('list');
    await row.scrollIntoViewIfNeeded();
    await row.evaluate((el) => el.scrollBy({ left: 260 }));
    const place = () =>
      row.evaluate((el) => [Math.round(window.scrollY), Math.round(el.scrollLeft)]);
    await expect.poll(async () => (await place())[1]).toBeGreaterThan(200);
    const before = await place();
    expect(before[0]).toBeGreaterThan(100);

    const link = card(page, 'charts', 'Paper Boats').getByRole('link');
    await link.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Paper Boats' })).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.goBack();
    await expect(link).toBeVisible();
    await expect.poll(place).toEqual(before);
    await expect(link).toBeFocused();
  });

  test('a book for later is in the library at once, with its cover; Undo takes it back', async ({
    page,
  }) => {
    await openFeed(page);
    const before = await titles(page, 'foryou');
    const thornwood = card(page, 'foryou', 'Thornwood');
    await thornwood.getByRole('button', { name: 'For later: Thornwood' }).click();
    const mark = thornwood.getByRole('link', { name: 'In your library: Thornwood' });
    await expect(mark).toBeVisible();
    expect(await titles(page, 'foryou')).toEqual(before);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(thornwood.getByRole('button', { name: 'For later: Thornwood' })).toBeVisible();

    await thornwood.getByRole('button', { name: 'For later: Thornwood' }).click();
    await mark.click();
    await expect(page.getByTestId('book-screen')).toContainText('Thornwood');
    await expect(page.getByTestId('book-screen')).toContainText('Edwin Marsh');
    await expect(page.getByTestId('cover-view').getByTestId('cover-image')).toBeVisible();
    // Opened again, Discover has it among the books that wait.
    await page.goto(paths.discover);
    await expect(card(page, 'later', 'Thornwood')).toBeVisible();
    expect(await titles(page, 'foryou')).not.toContain('Thornwood');
  });

  test('a book of no interest is gone for good, until it is shown again', async ({ page }) => {
    await openFeed(page);
    const before = await titles(page, 'foryou');
    const name = 'Not interested: Murder at Pier Nine';
    await page.getByRole('button', { name }).focus();
    await page.keyboard.press('Enter');
    await expect(card(page, 'foryou', 'Murder at Pier Nine')).toHaveCount(0);
    const next = before[before.indexOf('Murder at Pier Nine') + 1]!;
    await expect(
      shelf(page, 'foryou').getByRole('link', { name: next, exact: true }),
    ).toBeFocused();
    await page.getByRole('button', { name: 'Undo' }).click();
    expect(await titles(page, 'foryou')).toEqual(before);

    await page.getByRole('button', { name }).click();
    await page.reload();
    await expect(shelf(page, 'foryou')).toBeVisible();
    expect(await titles(page, 'foryou')).not.toContain('Murder at Pier Nine');
    await page.getByRole('link', { name: 'Hidden books' }).click();
    await page.getByRole('button', { name: 'Show again: Murder at Pier Nine' }).click();
    await expect(page.getByTestId('hidden-book')).toHaveCount(0);
    await page.goto(paths.discover);
    await expect(card(page, 'foryou', 'Murder at Pier Nine')).toBeAttached();
  });

  test('the page of a book: description, similar books, and the filled form', async ({ page }) => {
    await page.goto(paths.discoverBook('OL4W'));
    await expect(page.getByRole('heading', { level: 1, name: 'Thornwood' })).toBeVisible();
    const text = page.getByTestId('description-text');
    await expect(text).toContainText('Two sisters');
    const height = (await text.boundingBox())!.height;
    await page.getByRole('button', { name: 'Show more' }).click();
    expect((await text.boundingBox())!.height).toBeGreaterThan(height * 1.5);
    await expect(page.getByTestId('description')).toContainText('Source: Open Library');
    // Only this book's description was asked for.
    expect(worldOf(page).asked.filter((url) => url.includes('/works/'))).toEqual([
      'https://openlibrary.org/works/OL4W.json',
    ]);

    await page
      .getByTestId('similar')
      .getByRole('link', { name: 'A Map of Quiet Rivers', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'A Map of Quiet Rivers' }),
    ).toBeVisible();
    await page.getByRole('link', { name: "I've read it" }).click();
    const form = page.getByTestId('book-form');
    await expect(form.getByTestId('field-title').locator('input, textarea').first()).toHaveValue(
      'A Map of Quiet Rivers',
    );
    await expect(page.getByRole('radio', { name: 'Finished', exact: true })).toBeChecked();
  });

  test('a book of the library has its own page here, with what is like it', async ({ page }) => {
    await page.goto(paths.discoverBook('own-1'));
    await expect(page.getByTestId('own-copy')).toContainText('In your library · Finished');
    await expect(
      page.getByTestId('similar').getByRole('link', { name: 'Thornwood', exact: true }),
    ).toBeVisible();
    expect(address(page)).toBe('/discover/book/own-1');
    await page.getByRole('link', { name: 'Open the book in your library' }).click();
    await expect(page.getByTestId('book-screen')).toContainText('The Salt Crown');
  });

  test('nobody is asked about a book because it is in the library', async ({ page }) => {
    const { asked } = worldOf(page);
    await page.goto(paths.discoverBook('own-1'));
    await expect(page.getByTestId('own-copy')).toBeVisible();
    await expect(page.getByTestId('similar').locator('img').first()).toHaveAttribute(
      'data-shown',
      'true',
    );
    // The Salt Crown has neither a cover nor a description in the library.
    expect(asked.filter((url) => /\/works\/|\/id\/101-/.test(url))).toEqual([]);
    await expect(page.getByTestId('cover-backdrop')).toHaveCount(0);
    await expect(page.getByTestId('description')).toHaveCount(0);
  });

  test('nor on any other page, however the book came there, also under another name', async ({
    page,
  }) => {
    await restoreLibrary(page, [
      { id: 1, title: 'Die Salzkrone', author: 'Mira Holloway', status: 0, extra: { rating: 50 } },
      { id: 2, title: 'Paper Boats', author: 'Lucia Ferri', status: 2 },
      { id: 3, title: 'The Ninth Witness', author: 'Nadia Brandt', status: 1 },
    ]);
    const { asked } = worldOf(page);
    const pages = [
      ...['OL1W', '9004', 'OL14W', 'own-1', 'own-2', 'own-3'].map(paths.discoverBook),
      paths.discover,
      ...['charts', 'climbing', 'later', 'popular', 'trending'].map(
        (id) => `${paths.discover}/shelf/${id}`,
      ),
    ];
    for (const path of pages) {
      await page.goto(path);
      await expect(page.getByTestId('cover-picture').first()).toBeVisible();
      // Covers are asked for when they come near the screen.
      for (const picture of await page.getByTestId('cover-picture').all())
        await picture.scrollIntoViewIfNeeded();
      await page.waitForLoadState('networkidle');
    }
    expect(asked.filter((url) => url.includes('covers.openlibrary.org')).length).toBeGreaterThan(3);
    // The works, the pictures and Apple's numbers of the three books.
    const own = /\/works\/OL(?:1|14)W|\/id\/(?:101|114)-|\/(?:9003|9004|9005)\/|id=900[345]/;
    expect(asked.filter((url) => own.test(url))).toEqual([]);
  });

  test('the charts of another country are remembered', async ({ page }) => {
    await page.goto(paths.discoverShelf('charts'));
    const list = page.getByTestId('shelf-books');
    await expect(list.locator('.card-link').first()).toHaveText('The Long Table');
    await page.getByRole('combobox', { name: 'Country of the charts' }).click();
    await page.getByRole('option', { name: 'Germany', exact: true }).click();
    await expect(list.locator('.card-link').first()).toHaveText('Der lange Tisch');
    await expect(page.getByTestId('shelf-source')).toContainText('Germany');
    // France has none in this world: the page says so and keeps the choice.
    await page.getByRole('combobox', { name: 'Country of the charts' }).click();
    await page.getByRole('option', { name: 'France', exact: true }).click();
    await expect(page.getByTestId('charts-failed')).toContainText('France');
    await page.getByRole('combobox', { name: 'Country of the charts' }).click();
    await page.getByRole('option', { name: 'Germany', exact: true }).click();
    await expect(list.locator('.card-link').first()).toHaveText('Der lange Tisch');
    await page.goto(paths.discover);
    await expect(shelf(page, 'charts')).toContainText('Germany');
  });

  test('a row goes on with the arrow keys, always wholly in sight, and with its buttons', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a mouse and a keyboard');
    await page.setViewportSize({ width: 700, height: 900 });
    await openFeed(page);
    const row = shelf(page, 'foryou').getByRole('list');
    const links = row.locator('.card-link');
    await links.first().focus();
    for (let i = 1; i < (await links.count()); i++) {
      await page.keyboard.press('ArrowRight');
      await expect(links.nth(i)).toBeFocused();
      await expect
        .poll(() =>
          links.nth(i).evaluate((link) => {
            const { left, right } = link.closest('li')!.getBoundingClientRect();
            const box = link.closest('ul')!.getBoundingClientRect();
            return left >= box.left - 1 && right <= box.right + 1;
          }),
        )
        .toBe(true);
    }
    await page.keyboard.press('Home');
    await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeLessThan(5);

    await row.hover();
    await expect(shelf(page, 'foryou').getByTestId('row-back')).toHaveCount(0);
    await shelf(page, 'foryou').getByTestId('row-forward').click();
    await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(300);
    await shelf(page, 'foryou').getByTestId('row-back').click();
    await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeLessThan(5);
  });

  test('without the data site the last answer is there; it is asked again a day later', async ({
    page,
  }) => {
    await openFeed(page);
    const before = await titles(page, 'foryou');
    expect(before.length).toBeGreaterThan(3);
    const world = worldOf(page);
    world.isDown = true;
    world.asked.length = 0;
    await page.clock.setFixedTime(new Date(Date.parse(NOON) + 26 * 3600_000));
    await openFeed(page);
    // Another day may put them in another order.
    expect((await titles(page, 'foryou')).sort()).toEqual(before.sort());
    await expect(page.getByTestId('discover-failed')).toHaveCount(0);
    await expect
      .poll(() => world.asked.filter((url) => url.includes('/v1/')).length)
      .toBeGreaterThan(0);
    // Covers that cannot be had leave the ones that are drawn.
    await expect(card(page, 'foryou', 'Thornwood').locator('.made-title')).toHaveText('Thornwood');
  });
});

test.describe('offline, production build', () => {
  test.use({ serviceWorkers: 'allow' });

  /**
   * One switch that works in every browser. (Playwright's own keeps Firefox from its service worker,
   * and in WebKit a service worker carries requests past the routes.) The data has no covers here, so
   * the page asks for nothing but these files.
   */
  const OFFLINE = 'test:offline';
  const connect = (context: BrowserContext) =>
    context.addInitScript(
      ([key, files]) => {
        const isOnline = () => localStorage.getItem(key) === null;
        Object.defineProperty(Navigator.prototype, 'onLine', { get: isOnline });
        const app = window.fetch;
        window.fetch = (input, init) => {
          const url = new URL(input instanceof Request ? input.url : input, location.href);
          if (url.origin === location.origin) return app(input, init);
          const file = files[url.pathname];
          if (!isOnline() || file === undefined) return Promise.reject(new TypeError('No network'));
          return Promise.resolve(new Response(init?.method === 'HEAD' ? null : file));
        };
      },
      [OFFLINE, WITHOUT_COVERS] as const,
    );
  const setOnline = (page: Page, isOnline: boolean) =>
    page.evaluate(
      ([key, value]) => {
        if (value) localStorage.removeItem(key);
        else localStorage.setItem(key, '1');
        window.dispatchEvent(new Event(value ? 'online' : 'offline'));
      },
      [OFFLINE, isOnline] as const,
    );

  test('a first visit without a connection says so and goes on with it; then Discover works offline', async ({
    page,
    context,
  }) => {
    test.slow(); // installing the worker takes long on a busy machine
    const app = await origin(process.env.E2E_PROD_URL ?? 'http://localhost:4174');
    try {
      const outside: string[] = [];
      await context.route(
        (url) => url.origin !== app.url,
        (route) => {
          outside.push(route.request().url());
          return route.abort();
        },
      );
      await connect(context);
      await page.goto(app.url);
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      await app.disconnect();
      await setOnline(page, false);

      await page
        .getByRole('navigation', { name: 'Main navigation' })
        .getByRole('link', { name: 'Discover' })
        .click();
      await expect(page.getByTestId('discover-failed')).toContainText('You are offline.');
      await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();

      await setOnline(page, true);
      await expect(shelf(page, 'foryou')).toBeVisible();
      await expect(page.getByTestId('discover-failed')).toHaveCount(0);
      await expect(page.getByTestId('discover-start')).toBeVisible();
      await expect(shelf(page, 'charts')).toBeAttached();
      const before = await titles(page, 'foryou');
      expect(before.length).toBeGreaterThan(3);

      await setOnline(page, false);
      await page.reload();
      await expect(shelf(page, 'foryou')).toBeVisible();
      expect(await titles(page, 'foryou')).toEqual(before);
      await expect(shelf(page, 'charts')).toBeAttached();
      expect(outside).toEqual([]);
    } finally {
      await app.disconnect();
    }
  });
});

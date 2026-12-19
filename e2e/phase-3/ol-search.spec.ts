// P3-5: the Open Library search screen (plans/phase-3.md contracts 6 and 7, decision 5) with
// openlibrary.org and covers.openlibrary.org mocked from the committed fixtures
// (tests/fixtures/openlibrary/); the real network is never reached.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrowserContext } from '@playwright/test';
import { expect, test, type Page } from '../fixtures';

const fixture = (name: string) =>
  JSON.parse(readFileSync(join('tests', 'fixtures', 'openlibrary', name), 'utf8')) as Record<
    string,
    unknown
  >;

const SEARCH_Q = fixture('search-q.json') as { docs: Record<string, unknown>[] };
const TOTAL = 25;
const PAGE_SIZE = 10;

// A 1x1 transparent PNG: what every cover request answers.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const CORS = { 'access-control-allow-origin': '*' };
const LONG_TITLE = 'Supercalifragilisticexpialidocious'.repeat(5);
const LONG_AUTHORS = Array.from({ length: 12 }, (_, i) => `Longname${i}${'x'.repeat(20)}`);

interface Mock {
  /** Every request to /search.json, in order. */
  searches: URL[];
  /** Every other openlibrary.org request path. */
  others: string[];
  /** Fail the next N requests for offset 10 with a 500. */
  failPage2: number;
  /** Fail every search request with a 500 until cleared. */
  failAll: boolean;
  /** Abort every request, like a dropped connection. */
  offline: boolean;
}

/** Page `offset` of a result list of `total` synthetic works built from the recorded docs. */
function searchBody(url: URL, total: number) {
  const offset = Number(url.searchParams.get('offset') ?? '0');
  const q = url.searchParams.get('q') ?? url.searchParams.get('title') ?? '';
  const count = Math.max(0, Math.min(PAGE_SIZE, total - offset));
  const docs = Array.from({ length: count }, (_, i) => {
    const n = offset + i + 1;
    const base = SEARCH_Q.docs[i % SEARCH_Q.docs.length]!;
    const doc: Record<string, unknown> = {
      ...base,
      key: `/works/OL${900000 + n}W`,
      title: `Result ${n}: ${String(base.title)}`,
      edition_key: [`OL${900000 + n}M`],
      cover_edition_key: i % 3 === 2 ? undefined : `OL${900000 + n}M`,
    };
    if (q.includes('long') && i === 0) {
      doc.title = `Result ${n}: ${LONG_TITLE}`;
      doc.subtitle = `A subtitle ${LONG_TITLE}`;
      doc.author_name = LONG_AUTHORS;
    }
    return doc;
  });
  return { numFound: total, start: offset, numFoundExact: true, docs };
}

async function mockOpenLibrary(page: Page): Promise<Mock> {
  const mock: Mock = {
    searches: [],
    others: [],
    failPage2: 0,
    failAll: false,
    offline: false,
  };
  await page.route('https://covers.openlibrary.org/**', (route) =>
    mock.offline
      ? route.abort('internetdisconnected')
      : route.fulfill({ status: 200, contentType: 'image/png', headers: CORS, body: PNG }),
  );
  await page.route('https://openlibrary.org/**', (route) => {
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify(body),
      });
    if (mock.offline) return route.abort('internetdisconnected');
    if (url.pathname === '/search.json') {
      mock.searches.push(url);
      const offset = Number(url.searchParams.get('offset') ?? '0');
      if (mock.failAll) return json(500, {});
      if (offset === 10 && mock.failPage2 > 0) {
        mock.failPage2--;
        return json(500, {});
      }
      const term =
        url.searchParams.get('q') ??
        url.searchParams.get('title') ??
        url.searchParams.get('author') ??
        '';
      return json(200, searchBody(url, term.startsWith('nothing') ? 0 : TOTAL));
    }
    mock.others.push(url.pathname);
    if (url.pathname === '/isbn/9780547928227.json')
      return json(200, fixture('isbn-9780547928227.json'));
    if (url.pathname === '/works/OL27482W.json') return json(200, fixture('work-hobbit.json'));
    if (url.pathname === '/authors/OL26320A.json') return json(200, fixture('author-tolkien.json'));
    return json(404, {});
  });
  return mock;
}

// The app's service worker would carry the cross-origin requests past `page.route` in WebKit; the
// mocks must see every request, and nothing may reach the real network.
test.use({ serviceWorkers: 'block' });

const field = (page: Page) => page.getByTestId('ol-search-input');
const results = (page: Page) => page.getByTestId('ol-result');
const heading = (page: Page, n: number) =>
  page.getByRole('heading', { name: new RegExp(`^Result ${n}:`) });

async function search(page: Page, text: string) {
  await field(page).fill(text);
  await field(page).press('Enter');
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const width = doc.clientWidth;
    const outside: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('main *')) {
      // The ripple animation is clipped by its overflow-hidden parent and can't scroll the page.
      if (el.closest('.MuiTouchRipple-root')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > width + 1 || r.left < -1)) {
        outside.push(`${el.tagName}.${el.className.toString().slice(0, 30)}`);
      }
    }
    return { scroll: doc.scrollWidth - width, outside: outside.slice(0, 5) };
  });
  expect(overflow).toEqual({ scroll: 0, outside: [] });
}

const without = {
  intersectionObserver: (page: Page) =>
    page.addInitScript(() => {
      Object.defineProperty(window, 'IntersectionObserver', { value: undefined });
    }),
};

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740, columns: 1 },
  { name: 'phone 390x844', width: 390, height: 844, columns: 1 },
  { name: 'desktop 1440x900', width: 1440, height: 900, columns: 2 },
] as const;

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('searches, shows the cards in the right grid and never scrolls sideways', async ({
      page,
    }) => {
      const mock = await mockOpenLibrary(page);
      await page.goto('/add/search');
      await expect(field(page)).toBeFocused();
      await search(page, 'long hobbit');
      await expect(results(page)).toHaveCount(10);
      await expect(page.getByTestId('ol-count')).toHaveText('25 results');
      expect(mock.searches).toHaveLength(1);
      expect(new URL(page.url()).searchParams.get('q')).toBe('long hobbit');
      // Long title, subtitle and a long author list wrap inside the card.
      await expect(page.getByText(`Result 1: ${LONG_TITLE}`)).toBeVisible();
      await noHorizontalScroll(page);
      // 1 column on phones, 2 from the md breakpoint.
      const lefts = await results(page).evaluateAll((els) =>
        els.slice(0, 4).map((el) => Math.round(el.getBoundingClientRect().left)),
      );
      expect(new Set(lefts).size).toBe(vp.columns);
      // The two buttons are comfortable targets.
      const first = results(page).first();
      for (const name of ['Add book', 'Choose edition']) {
        const box = await first.getByRole('button', { name }).boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(40);
      }
      await expect(page.getByRole('button', { name: 'Load more' })).toBeVisible();
      await noHorizontalScroll(page);
    });

    test('keyboard only: type, Enter, Tab to Load more, activate it, Add book', async ({
      page,
    }) => {
      // No scroll observer: the button alone must page.
      await without.intersectionObserver(page);
      await mockOpenLibrary(page);
      await page.goto('/add/search');
      await expect(field(page)).toBeFocused();
      await page.keyboard.type('hobbit');
      await page.keyboard.press('Enter');
      // Focus moves to the first result.
      await expect(heading(page, 1)).toBeFocused();
      await expect(results(page)).toHaveCount(10);

      for (let i = 0; i < 60; i++) {
        const onButton = await page.evaluate(
          () => document.activeElement?.getAttribute('data-testid') === 'ol-load-more',
        );
        if (onButton) break;
        await page.keyboard.press('Tab');
      }
      await expect(page.getByTestId('ol-load-more')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(results(page)).toHaveCount(20);
      // The button kept the focus: Enter again loads the last five and focus lands on result 21.
      await expect(page.getByTestId('ol-load-more')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(results(page)).toHaveCount(25);
      await expect(heading(page, 21)).toBeFocused();
      await expect(page.getByTestId('ol-load-more')).toHaveCount(0);

      // Back to the last card's Add book, and activate it.
      await heading(page, 25).focus();
      await page.keyboard.press('Tab'); // Choose edition
      await page.keyboard.press('Tab'); // Add book
      await expect(results(page).last().getByRole('button', { name: 'Add book' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/book\/new\?/);
      const params = new URL(page.url()).searchParams;
      expect(params.get('title')).toContain('Result 25:');
      expect(params.get('work')).toBe('OL900025W');
      await expect(page.getByTestId('book-form')).toBeVisible();
    });
  });
}

test.describe('behaviour', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the end of the list scrolls the next page in', async ({ page }) => {
    const mock = await mockOpenLibrary(page);
    await page.goto('/add/search?q=hobbit');
    await expect(results(page)).toHaveCount(10);
    await page.getByTestId('ol-load-more').scrollIntoViewIfNeeded();
    await expect(results(page)).toHaveCount(20);
    expect(mock.searches.map((u) => u.searchParams.get('offset'))).toEqual(['0', '10']);
  });

  test('a failed next page keeps the results and shows Retry; no automatic retry', async ({
    page,
  }) => {
    await without.intersectionObserver(page); // a click on the button must be the only trigger
    const mock = await mockOpenLibrary(page);
    mock.failPage2 = 1;
    await page.goto('/add/search?q=hobbit');
    await expect(results(page)).toHaveCount(10);
    await page.getByRole('button', { name: 'Load more' }).click();
    const banner = page.getByTestId('ol-more-error');
    await expect(banner).toBeVisible();
    await expect(banner).toBeFocused();
    await expect(results(page)).toHaveCount(10);
    await page.waitForTimeout(500);
    expect(mock.searches).toHaveLength(2); // the failed request is not repeated by itself
    await banner.getByRole('button', { name: 'Try again' }).click();
    await expect(results(page)).toHaveCount(20);
    await expect(banner).toHaveCount(0);
    expect(mock.searches).toHaveLength(3);
  });

  test('a failed first page shows an error with Retry, not "no results"', async ({ page }) => {
    const mock = await mockOpenLibrary(page);
    mock.failAll = true;
    await page.goto('/add/search?q=hobbit');
    const banner = page.getByTestId('ol-error');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('did not answer');
    await expect(page.getByTestId('ol-empty')).toHaveCount(0);
    mock.failAll = false;
    await banner.getByRole('button', { name: 'Try again' }).click();
    await expect(results(page)).toHaveCount(10);
  });

  test('offline: a message instead of a spinner, then the search runs when back online', async ({
    page,
    context,
  }) => {
    const mock = await mockOpenLibrary(page);
    await page.goto('/add/search');
    await expect(field(page)).toBeFocused();
    await setOffline(context, mock, true);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await search(page, 'hobbit');
    const notice = page.getByTestId('ol-offline');
    await expect(notice).toBeVisible();
    await expect(page.getByTestId('ol-loading')).toHaveCount(0);
    // The manual form stays available.
    await expect(notice.getByRole('button', { name: 'Add book manually' })).toBeVisible();
    expect(mock.searches).toHaveLength(0);
    await notice.getByRole('button', { name: 'Try again' }).click();
    await expect(notice).toBeVisible();
    await expect(page.getByTestId('ol-error')).toHaveCount(0);
    expect(mock.searches).toHaveLength(0);
    await setOffline(context, mock, false);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(results(page)).toHaveCount(10);
    expect(mock.searches).toHaveLength(1);
  });

  test('reserved characters in the query are sent literally', async ({ page }) => {
    const mock = await mockOpenLibrary(page);
    const q = 'a&b #c ?d 100% e+f';
    await page.goto('/add/search');
    await search(page, q);
    await expect(results(page)).toHaveCount(10);
    expect(mock.searches[0]!.searchParams.get('q')).toBe(q);
    expect([...mock.searches[0]!.searchParams.keys()].sort()).toEqual(
      ['fields', 'limit', 'mode', 'offset', 'q'].sort(),
    );
    // The page's own URL carries it too, and a reload shows the same search.
    expect(new URL(page.url()).searchParams.get('q')).toBe(q);
    await page.reload();
    await expect(results(page)).toHaveCount(10);
    await expect(field(page)).toHaveValue(q);
    expect(mock.searches.at(-1)!.searchParams.get('q')).toBe(q);
  });

  test('chips: arrow keys move the choice and re-run the search with that type', async ({
    page,
  }) => {
    const mock = await mockOpenLibrary(page);
    await page.goto('/add/search?q=le%20guin');
    await expect(results(page)).toHaveCount(10);
    const general = page.getByRole('radio', { name: 'General' });
    await general.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Title' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Title' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Author' })).toBeChecked();
    // The Title search may be aborted before it reaches the network: only the last one counts.
    await expect.poll(() => mock.searches.at(-1)?.searchParams.get('author')).toBe('le guin');
    expect(new URL(page.url()).searchParams.get('type')).toBe('author');
    await expect(page.getByRole('radio', { name: 'Author' })).toBeFocused();
  });

  test('direct entry and reload of ?q=&type=', async ({ page }) => {
    const mock = await mockOpenLibrary(page);
    await page.goto('/add/search?q=dune&type=title');
    await expect(results(page)).toHaveCount(10);
    await expect(field(page)).toHaveValue('dune');
    await expect(page.getByRole('radio', { name: 'Title' })).toBeChecked();
    expect(mock.searches[0]!.searchParams.get('title')).toBe('dune');
    await page.reload();
    await expect(results(page)).toHaveCount(10);
    await expect(field(page)).toHaveValue('dune');
    await expect(page.getByRole('radio', { name: 'Title' })).toBeChecked();
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(
      '/add/search?q=dune&type=title',
    );
  });

  test('Back from the form shows the kept results at once, with no new request', async ({
    page,
  }) => {
    await without.intersectionObserver(page); // a click on the button must be the only trigger
    const mock = await mockOpenLibrary(page);
    await page.goto('/add/search?q=hobbit&status=for-later');
    await expect(results(page)).toHaveCount(10);
    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(results(page)).toHaveCount(20);
    await results(page).nth(1).getByRole('button', { name: 'Add book' }).click();
    await expect(page).toHaveURL(/\/book\/new\?/);
    const params = new URL(page.url()).searchParams;
    expect(params.get('status')).toBe('for-later');
    expect(params.get('title')).toContain('Result 2:');
    expect(params.get('coverId')).not.toBeNull();
    await expect(page.getByTestId('book-form')).toBeVisible();
    const requests = mock.searches.length;
    await page.goBack();
    await expect(results(page)).toHaveCount(20);
    await expect(field(page)).toHaveValue('hobbit');
    expect(mock.searches).toHaveLength(requests);
  });

  test('Choose edition opens the editions route with the card context', async ({ page }) => {
    await mockOpenLibrary(page);
    await page.goto('/add/search?q=hobbit&status=in-progress');
    await results(page).first().getByRole('button', { name: 'Choose edition' }).click();
    await expect(page).toHaveURL(/\/add\/work\/OL900001W\/editions\?/);
    const params = new URL(page.url()).searchParams;
    expect(params.get('title')).toContain('Result 1:');
    expect(params.get('status')).toBe('in-progress');
    expect(params.get('author')).not.toBeNull();
    await expect(page.getByTestId('route-ol-editions')).toBeVisible();
  });

  test('no results: the empty state opens the manual form with the typed title', async ({
    page,
  }) => {
    await mockOpenLibrary(page);
    await page.goto('/add/search?status=unfinished');
    await page.getByRole('radio', { name: 'Title' }).click();
    await search(page, 'nothing here');
    await expect(page.getByText('No results found')).toBeVisible();
    await expect(page.getByTestId('ol-empty')).toBeFocused();
    await page.getByRole('button', { name: 'Click here to add the book manually' }).click();
    await expect(page).toHaveURL(/\/book\/new\?/);
    const params = new URL(page.url()).searchParams;
    expect(params.get('title')).toBe('nothing here');
    expect(params.get('status')).toBe('unfinished');
    await expect(page.getByTestId('book-form')).toBeVisible();
  });

  test('ISBN chip: a found book opens the form with the prefill', async ({ page }) => {
    const mock = await mockOpenLibrary(page);
    await page.goto('/add/search?status=for-later');
    await page.getByRole('radio', { name: 'ISBN' }).click();
    await search(page, '978-0-547-92822-7');
    await expect(page).toHaveURL(/\/book\/new\?/);
    const params = new URL(page.url()).searchParams;
    expect(params.get('title')).toBe('The Hobbit');
    expect(params.get('isbn')).toBe('9780547928227');
    expect(params.get('status')).toBe('for-later');
    expect(params.get('coverId')).toBe('12003329');
    expect(params.get('work')).toBe('OL27482W');
    await expect(page.getByTestId('book-form')).toBeVisible();
    expect(mock.searches).toHaveLength(0); // the ISBN chip never uses /search.json
    // Back: the ISBN is still in the field and nothing was looked up again.
    const lookups = mock.others.length;
    await page.goBack();
    await expect(field(page)).toHaveValue('978-0-547-92822-7');
    await expect(page.getByRole('radio', { name: 'ISBN' })).toBeChecked();
    await page.waitForTimeout(300);
    expect(mock.others).toHaveLength(lookups);
  });

  test('ISBN chip with text then Enter opens a filled new book', async ({ page }) => {
    await mockOpenLibrary(page);
    await page.goto('/add/search');
    await field(page).fill('9780547928227');
    await page.getByRole('radio', { name: 'ISBN' }).click();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/book\/new\?/);
    await expect(page.getByTestId('field-title').getByRole('textbox')).toHaveValue('The Hobbit');
    expect(new URL(page.url()).searchParams.get('isbn')).toBe('9780547928227');
  });

  test('ISBN URL: direct entry and reload offer a keyboard lookup; unknown ISBN shows the empty state', async ({
    page,
  }) => {
    const mock = await mockOpenLibrary(page);
    await page.goto('/add/search?q=9780306406157&type=isbn');
    // Direct entry and reload never look up by themselves.
    await expect(field(page)).toHaveValue('9780306406157');
    const ready = page.getByTestId('ol-isbn-ready');
    await expect(ready).toContainText('ISBN: 9780306406157');
    expect(mock.others).toHaveLength(0);
    await page.reload();
    await expect(ready).toContainText('ISBN: 9780306406157');
    await expect(page).toHaveURL(/\/add\/search\?/);
    expect(mock.others).toHaveLength(0);
    await expect(page.getByTestId('ol-empty')).toHaveCount(0);
    const lookup = ready.getByRole('button', { name: 'Search', exact: true });
    await lookup.focus();
    await expect(lookup).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ol-empty')).toBeVisible();
    expect(mock.others.some((url) => url.includes('/isbn/9780306406157.json'))).toBe(true);
    await page.getByTestId('ol-add-manually').click();
    await expect(page).toHaveURL(/\/book\/new\?/);
    expect(new URL(page.url()).searchParams.get('isbn')).toBe('9780306406157');
  });

  test('the camera button opens the scanner and Esc returns the focus to it', async ({ page }) => {
    await mockOpenLibrary(page);
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: () => Promise.reject(new DOMException('no camera', 'NotFoundError')),
        },
      }),
    );
    await page.goto('/add/search');
    const camera = page.getByRole('button', { name: 'Scan a barcode' });
    await camera.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Scan a barcode' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(camera).toBeFocused();
    await expect(page).toHaveURL(/\/add\/search$/);
  });
});

/** Offline in the browser and for the mocks (a routed response would otherwise still arrive). */
async function setOffline(context: BrowserContext, mock: Mock, offline: boolean) {
  mock.offline = offline;
  await context.setOffline(offline);
}

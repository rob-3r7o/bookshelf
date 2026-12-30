// P3-6: the editions screen (plans/phase-3.md decisions 4-6, contract 7) with openlibrary.org and
// covers.openlibrary.org mocked from the committed fixtures (e2e/helpers/ol-editions-mock.ts);
// the real network is never reached.
import type { BrowserContext } from '@playwright/test';
import { expect, test, type Locator, type Page } from '../fixtures';
import {
  BARE_EDITION,
  HOBBIT_TOTAL,
  LONG_EDITION_TITLE,
  mockOpenLibraryEditions,
  NO_COVERS_TOTAL,
  WORK_FOX,
  WORK_HOBBIT,
  WORK_NO_COVERS,
  WORK_UNKNOWN,
  type EditionsMock,
} from '../helpers/ol-editions-mock';

// The app's service worker would carry the cross-origin requests past `page.route` in WebKit; the
// mocks must see every request, and nothing may reach the real network.
test.use({ serviceWorkers: 'block' });

const CONTEXT = 'title=The%20Hobbit&author=J.R.R.%20Tolkien&year=1937&status=for-later';
const hobbit = (query = CONTEXT) =>
  `/add/work/${WORK_HOBBIT}/editions${query === '' ? '' : `?${query}`}`;
const cards = (page: Page) => page.getByTestId('ol-edition');
const onlyCovers = (page: Page) =>
  page.getByRole('switch', { name: 'Show only editions with covers' });
const loadMore = (page: Page) => page.getByTestId('ol-editions-load-more');

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const width = doc.clientWidth;
    const outside: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('main *')) {
      // The ripple animation is clipped by its overflow-hidden parent and can't scroll the page.
      if (el.closest('.MuiTouchRipple-root')) continue;
      // The switch's invisible input is wider than the switch on purpose (a bigger touch target).
      if (el.tagName === 'INPUT' && el.getAttribute('role') === 'switch') continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > width + 1 || r.left < -1)) {
        outside.push(`${el.tagName}.${el.className.toString().slice(0, 30)}`);
      }
    }
    return { scroll: doc.scrollWidth - width, outside: outside.slice(0, 5) };
  });
  expect(overflow).toEqual({ scroll: 0, outside: [] });
}

const withoutIntersectionObserver = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(window, 'IntersectionObserver', { value: undefined });
  });

/** Offline in the browser and for the mocks (a routed response would otherwise still arrive). */
async function setOffline(context: BrowserContext, mock: EditionsMock, offline: boolean) {
  mock.offline = offline;
  await context.setOffline(offline);
}

/** Presses `key` until `target` has the focus (fails after 80 presses). */
async function tabUntil(page: Page, target: Locator, key: 'Tab' | 'Shift+Tab') {
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(target).toBeFocused();
}

const params = (page: Page) => new URL(page.url()).searchParams;

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('shows cover and coverless cards in a grid that never scrolls sideways', async ({
      page,
    }) => {
      const mock = await mockOpenLibraryEditions(page, { longTitles: true });
      await page.goto(hobbit());
      await expect(cards(page)).toHaveCount(24);
      expect(mock.editions).toHaveLength(1);
      await expect(page.getByRole('heading', { name: 'Choose edition' })).toBeVisible();
      await expect(page.getByTestId('ol-editions-count')).toHaveText('24 of 60 editions shown');
      // Edition 0 has a cover (publisher + date under it), edition 1 the long title without one.
      const [first, second] = [cards(page).nth(0), cards(page).nth(1)];
      await expect(first.locator('img')).toHaveCount(1);
      await expect(first.getByText('Press 0')).toBeVisible();
      await expect(second.locator('img')).toHaveCount(0);
      await expect(second.getByText('101 pages')).toBeVisible();
      await expect(second.getByText('May 1951')).toBeVisible();
      // Two columns on a phone, more on a wide screen; the page is at most 960 px wide.
      const lefts = await cards(page).evaluateAll((els) =>
        els.slice(0, 12).map((el) => Math.round(el.getBoundingClientRect().left)),
      );
      const columns = new Set(lefts).size;
      if (vp.width < 600) expect(columns).toBe(2);
      else expect(columns).toBeGreaterThanOrEqual(4);
      const width = await page
        .getByTestId('route-ol-editions')
        .evaluate((el) => el.getBoundingClientRect().width);
      expect(width).toBeLessThanOrEqual(960);
      await noHorizontalScroll(page);
      await expect(loadMore(page)).toBeVisible();
    });

    test('keyboard only: toggle the switch, Load more, choose an edition, the form opens', async ({
      page,
    }) => {
      await withoutIntersectionObserver(page); // the button alone must page
      const mock = await mockOpenLibraryEditions(page);
      await page.goto(hobbit());
      await expect(cards(page)).toHaveCount(24);
      // Focus starts on the first card: Tab on to Load more and use it.
      await expect(cards(page).first()).toBeFocused();
      await tabUntil(page, loadMore(page), 'Tab');
      await page.keyboard.press('Enter');
      await expect(cards(page)).toHaveCount(48);
      await expect(loadMore(page)).toBeFocused(); // more to come: the button keeps the focus
      // Shift+Tab back to the switch and turn it on with Space: 16 of the 48 have covers.
      await tabUntil(page, onlyCovers(page), 'Shift+Tab');
      await page.keyboard.press('Space');
      await expect(onlyCovers(page)).toBeChecked();
      await expect(cards(page)).toHaveCount(16);
      for (const card of await cards(page).all()) await expect(card.locator('img')).toHaveCount(1);
      expect(mock.editions.map((u) => u.searchParams.get('offset'))).toEqual(['0', '24']);
      // The last page brings 4 more covers; the list ends and focus lands on the first new card.
      await tabUntil(page, loadMore(page), 'Tab');
      await page.keyboard.press('Enter');
      await expect(cards(page)).toHaveCount(20);
      await expect(loadMore(page)).toHaveCount(0);
      await expect(cards(page).nth(16)).toBeFocused();
      expect(mock.editions).toHaveLength(3);
      // Choose it with Enter.
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/book\/new\?/);
      const prefill = params(page);
      expect(prefill.get('title')).toBe('Edition 48 of the work');
      expect(prefill.get('status')).toBe('for-later');
      expect(prefill.get('author')).toBe('J.R.R. Tolkien');
      expect(prefill.get('year')).toBe('1998');
      expect(prefill.get('coverId')).toBe('8100048');
      expect(prefill.get('olid')).toBe('OL8000048M');
      expect(prefill.get('work')).toBe(WORK_HOBBIT);
      expect(prefill.get('publisher')).toBe('Press 48');
      expect(prefill.get('pages')).toBe('148');
      await expect(page.getByTestId('book-form')).toBeVisible();
    });
  });
}

test.describe('behaviour', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the end of the list scrolls the next page in', async ({ page }) => {
    const mock = await mockOpenLibraryEditions(page);
    await page.goto(hobbit());
    await expect(cards(page)).toHaveCount(24);
    await loadMore(page).scrollIntoViewIfNeeded();
    await expect(cards(page)).toHaveCount(48);
    expect(mock.editions.map((u) => u.searchParams.get('offset'))).toEqual(['0', '24']);
  });

  test('choosing with the mouse opens the form; Back shows the same cards with no new request', async ({
    page,
  }) => {
    await withoutIntersectionObserver(page);
    const mock = await mockOpenLibraryEditions(page);
    await page.goto(hobbit());
    await expect(cards(page)).toHaveCount(24);
    await loadMore(page).click();
    await expect(cards(page)).toHaveCount(48);
    await onlyCovers(page).check();
    await cards(page).nth(1).click();
    await expect(page).toHaveURL(/\/book\/new\?/);
    await expect(page.getByTestId('book-form')).toBeVisible();
    const requests = mock.editions.length;
    await page.goBack();
    await expect(page.getByTestId('route-ol-editions')).toBeVisible();
    await expect(onlyCovers(page)).toBeChecked(); // kept for the session
    await expect(cards(page).first()).toBeVisible();
    await page.waitForTimeout(300);
    expect(mock.editions).toHaveLength(requests);
  });

  test('direct entry and reload with the context in the URL: no work lookup', async ({ page }) => {
    const mock = await mockOpenLibraryEditions(page);
    await page.goto(hobbit());
    await expect(cards(page)).toHaveCount(24);
    await page.reload();
    await expect(cards(page)).toHaveCount(24);
    await expect(page.getByTestId('route-ol-editions')).toBeVisible();
    expect(mock.others).toEqual([]);
    await cards(page).nth(2).click();
    await expect(page).toHaveURL(/\/book\/new\?/);
    expect(params(page).get('author')).toBe('J.R.R. Tolkien');
    expect(params(page).get('year')).toBe('1952'); // the edition's own date wins over the work's
  });

  test('direct entry and reload without the context: the work and its authors are fetched', async ({
    page,
  }) => {
    const mock = await mockOpenLibraryEditions(page);
    for (const visit of ['entry', 'reload']) {
      if (visit === 'entry') await page.goto(hobbit(''));
      else await page.reload();
      await expect(cards(page)).toHaveCount(24);
      await expect(page.getByTestId('route-ol-editions')).toBeVisible();
      await expect.poll(() => mock.others).toContain(`/works/${WORK_HOBBIT}.json`);
      await expect.poll(() => mock.others).toContain('/authors/OL26320A.json');
      // The edition without title and publish date takes the work's title and first year.
      await cards(page).nth(BARE_EDITION).click();
      await expect(page).toHaveURL(/\/book\/new\?/);
      const prefill = params(page);
      expect(prefill.get('title')).toBe('The Hobbit');
      expect(prefill.get('author')).toBe('J.R.R. Tolkien');
      expect(prefill.get('year')).toBe('1938');
      expect(prefill.get('status')).toBe('read'); // no ?status=: the default list
      expect(prefill.get('olid')).toBe(`OL${8000000 + BARE_EDITION}M`);
      expect(prefill.has('coverId')).toBe(false);
      expect(prefill.get('work')).toBe(WORK_HOBBIT);
      await page.goBack();
      await expect(cards(page).first()).toBeVisible();
    }
  });

  test('partial URL recovers author and year on entry and reload', async ({ page }) => {
    const mock = await mockOpenLibraryEditions(page);
    for (const visit of ['entry', 'reload']) {
      if (visit === 'entry') await page.goto(hobbit('title=Supplied&status=for-later'));
      else await page.reload();
      await expect(cards(page)).toHaveCount(24);
      await expect.poll(() => mock.others).toContain(`/works/${WORK_HOBBIT}.json`);
      await cards(page).nth(BARE_EDITION).click();
      await expect(page).toHaveURL(/\/book\/new\?/);
      expect(params(page).get('title')).toBe('Supplied');
      expect(params(page).get('author')).toBe('J.R.R. Tolkien');
      expect(params(page).get('year')).toBe('1938');
      if (visit === 'entry') await page.goBack();
    }
  });

  test('a lookup that fails leaves the fields empty and does not block choosing', async ({
    page,
  }) => {
    await mockOpenLibraryEditions(page);
    // The work is unknown to the mock's work endpoint for this id: its editions are not either.
    await page.route(`https://openlibrary.org/works/${WORK_HOBBIT}.json`, (route) =>
      route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '{}' }),
    );
    await page.goto(hobbit('status=unfinished'));
    await expect(cards(page)).toHaveCount(24);
    await cards(page).nth(BARE_EDITION).click();
    await expect(page).toHaveURL(/\/book\/new\?/);
    const prefill = params(page);
    expect(prefill.has('title')).toBe(false);
    expect(prefill.has('author')).toBe(false);
    expect(prefill.has('year')).toBe(false);
    expect(prefill.get('status')).toBe('unfinished');
    expect(prefill.get('work')).toBe(WORK_HOBBIT);
    await expect(page.getByTestId('book-form')).toBeVisible();
  });

  test('the recorded editions page: unreadable entries are skipped, a bare edition can be chosen', async ({
    page,
  }) => {
    await mockOpenLibraryEditions(page);
    await page.goto(`/add/work/${WORK_FOX}/editions`);
    await expect(cards(page)).toHaveCount(3);
    await expect(cards(page).first().locator('img')).toHaveAttribute(
      'src',
      'https://covers.openlibrary.org/b/id/9000001-M.jpg',
    );
    await expect(cards(page).first().getByText('Example Press')).toBeVisible();
    // The third has neither title, date nor a usable cover: the work gives title and author.
    await cards(page).nth(2).click();
    await expect(page).toHaveURL(/\/book\/new\?/);
    expect(params(page).get('title')).toBe('Fantastic Mr Fox');
    expect(params(page).get('olid')).toBe('OL9000003M');
    expect(params(page).has('year')).toBe(false); // the work fixture has no first_publish_date
  });

  test('"only with covers" with no match in the whole list shows an empty state, not a spinner', async ({
    page,
  }) => {
    const mock = await mockOpenLibraryEditions(page);
    await page.goto(`/add/work/${WORK_NO_COVERS}/editions?title=Nothing`);
    await expect(cards(page)).toHaveCount(24);
    await onlyCovers(page).check();
    const empty = page.getByTestId('ol-editions-empty');
    await expect(empty).toHaveText('No edition of this book has a cover.');
    await expect(page.getByTestId('ol-editions-loading')).toHaveCount(0);
    await expect(loadMore(page)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(0);
    expect(mock.editions.map((u) => u.searchParams.get('offset'))).toEqual(['0', '24']);
    // Switching off brings every edition back.
    await onlyCovers(page).uncheck();
    await expect(cards(page)).toHaveCount(NO_COVERS_TOTAL);
    await expect(empty).toHaveCount(0);
  });

  test('a work Open Library does not know says so', async ({ page }) => {
    await mockOpenLibraryEditions(page);
    await page.goto(`/add/work/${WORK_UNKNOWN}/editions?title=Nope`);
    await expect(page.getByTestId('ol-editions-not-found')).toBeVisible();
    await expect(page.getByTestId('ol-editions-loading')).toHaveCount(0);
    await page.goto('/add/work/not-a-work/editions');
    await expect(page.getByTestId('ol-editions-not-found')).toBeVisible();
  });

  test('a failed first page shows an error with Try again, never an empty list', async ({
    page,
  }) => {
    const mock = await mockOpenLibraryEditions(page);
    mock.failAll = true;
    await page.goto(hobbit());
    const banner = page.getByTestId('ol-editions-error');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('did not answer');
    await expect(banner).toBeFocused();
    await expect(page.getByTestId('ol-editions-empty')).toHaveCount(0);
    await page.waitForTimeout(400);
    expect(mock.editions).toHaveLength(1); // no automatic retry
    mock.failAll = false;
    await banner.getByRole('button', { name: 'Try again' }).click();
    await expect(cards(page)).toHaveCount(24);
    await expect(cards(page).first()).toBeFocused();
  });

  test('a failed next page keeps the cards and shows Try again; nothing repeats by itself', async ({
    page,
  }) => {
    await withoutIntersectionObserver(page);
    const mock = await mockOpenLibraryEditions(page);
    mock.failSecondPage = 1;
    await page.goto(hobbit());
    await expect(cards(page)).toHaveCount(24);
    await loadMore(page).click();
    const banner = page.getByTestId('ol-editions-more-error');
    await expect(banner).toBeVisible();
    await expect(banner).toBeFocused();
    await expect(cards(page)).toHaveCount(24);
    await page.waitForTimeout(400);
    expect(mock.editions).toHaveLength(2);
    await banner.getByRole('button', { name: 'Try again' }).click();
    await expect(cards(page)).toHaveCount(48);
    await expect(banner).toHaveCount(0);
    expect(mock.editions).toHaveLength(3);
  });

  test('offline: a message instead of a spinner, the cards load when back online', async ({
    page,
    context,
  }) => {
    const mock = await mockOpenLibraryEditions(page);
    await page.goto('/');
    await expect(page.getByTestId('book-count')).toBeVisible();
    // The app fetches this screen once it is shown; without it there is nothing to open offline.
    await page.waitForFunction(() =>
      performance.getEntriesByType('resource').some(({ name }) => /ol-editions-screen/.test(name)),
    );
    await page.waitForLoadState('networkidle');
    await setOffline(context, mock, true);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    // Open the route inside the loaded app (a document load could not happen offline).
    await page.evaluate((path) => {
      window.history.pushState({}, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, hobbit());
    const notice = page.getByTestId('ol-editions-offline');
    await expect(notice).toBeVisible();
    await expect(notice).toBeFocused();
    await expect(page.getByTestId('ol-editions-loading')).toHaveCount(0);
    expect(mock.editions).toHaveLength(0); // navigator.onLine is false: nothing was requested
    // Try again offline really asks; the failed request says the same in other words.
    await notice.getByRole('button', { name: 'Try again' }).click();
    const failed = page.getByTestId('ol-editions-error');
    await expect(failed).toContainText('Could not reach Open Library');
    await expect(failed).toBeFocused();
    await setOffline(context, mock, false);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    // A failed load waits for Try again; coming back online does not repeat it by itself.
    await page.waitForTimeout(300);
    expect(mock.editions).toHaveLength(0);
    await failed.getByRole('button', { name: 'Try again' }).click();
    await expect(cards(page)).toHaveCount(24);
    await expect(cards(page).first()).toBeFocused();
  });

  test('a next page that fails because the connection dropped keeps the cards', async ({
    page,
    context,
  }) => {
    await withoutIntersectionObserver(page);
    const mock = await mockOpenLibraryEditions(page);
    await page.goto(hobbit());
    await expect(cards(page)).toHaveCount(24);
    await setOffline(context, mock, true);
    await loadMore(page).click();
    const banner = page.getByTestId('ol-editions-more-error');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Could not reach Open Library');
    await expect(cards(page)).toHaveCount(24);
    await setOffline(context, mock, false);
    await banner.getByRole('button', { name: 'Try again' }).click();
    await expect(cards(page)).toHaveCount(48);
  });

  test('covers that fail to load do not move "Load more"', async ({ page }) => {
    await withoutIntersectionObserver(page);
    await mockOpenLibraryEditions(page);
    let fail = () => {};
    const failing = new Promise<void>((resolve) => (fail = resolve));
    await page.route('https://covers.openlibrary.org/**', async (route) => {
      await failing;
      await route.abort();
    });
    await page.goto(hobbit());
    await expect(cards(page)).toHaveCount(24);
    const covers = cards(page).locator('img');
    // Covers load lazily: ask for all of them, so every card goes through the failure.
    await covers.evaluateAll((images) =>
      images.forEach((image) => ((image as HTMLImageElement).loading = 'eager')),
    );
    expect(await covers.count()).toBeGreaterThan(0);
    const top = () =>
      loadMore(page).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const before = await top();
    fail();
    await expect(covers).toHaveCount(0);
    expect(await top()).toBeCloseTo(before, 0);
    await loadMore(page).click();
    await expect(cards(page)).toHaveCount(48);
  });

  test('long edition titles and publishers stay inside the screen', async ({ page }) => {
    await mockOpenLibraryEditions(page, { longTitles: true });
    await page.goto(hobbit());
    await expect(cards(page)).toHaveCount(24);
    await expect(page.getByText(LONG_EDITION_TITLE).first()).toBeVisible();
    await noHorizontalScroll(page);
    await onlyCovers(page).check();
    await expect(cards(page).first()).toBeVisible();
    await noHorizontalScroll(page);
    expect(HOBBIT_TOTAL).toBe(60);
  });
});

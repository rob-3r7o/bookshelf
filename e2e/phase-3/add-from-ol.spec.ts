// P3-7: the add form opened from Open Library (plans/phase-3.md decisions 6 and 8, contracts 4 and
// 7) with openlibrary.org and covers.openlibrary.org mocked from the committed fixtures
// (tests/fixtures/openlibrary/, e2e/helpers/ol-editions-mock.ts); the real network is never
// reached. Covers are real JPEGs (a 1x1 PNG would be "no cover": Open Library's placeholder is
// under 500 bytes), served through a gate so a test can keep a download slow.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '../fixtures';
import { mockOpenLibraryEditions, WORK_HOBBIT } from '../helpers/ol-editions-mock';
import { sampleCover } from '../helpers/library';

// The app's service worker would carry the cross-origin requests past `page.route` in WebKit; the
// mocks must see every request, and nothing may reach the real network.
test.use({ serviceWorkers: 'block' });

const fixture = (name: string) =>
  JSON.parse(readFileSync(join('tests', 'fixtures', 'openlibrary', name), 'utf8')) as unknown;
const CORS = { 'access-control-allow-origin': '*' };
const HOBBIT_TEXT = 'The Hobbit is a tale of high adventure';

interface CoversMock {
  /** Every request path to covers.openlibrary.org, in order. */
  requests: string[];
  /** The next cover requests wait until `release()`. */
  hold(): void;
  release(): void;
  /** Answer every cover request with a server error until cleared. */
  failAll: boolean;
}

/** Mocks Open Library (editions, works, authors, search, ISBN) and the covers on top of it. */
async function mockOpenLibrary(page: Page): Promise<CoversMock> {
  await mockOpenLibraryEditions(page);
  let gate: Promise<void> | null = null;
  let open: () => void = () => undefined;
  const covers: CoversMock = {
    requests: [],
    hold() {
      gate = new Promise<void>((resolve) => (open = resolve));
    },
    release() {
      open();
      gate = null;
    },
    failAll: false,
  };
  const jpeg = sampleCover(1);
  // Registered after the base mock: Playwright tries the latest route first.
  await page.route('https://covers.openlibrary.org/**', async (route) => {
    covers.requests.push(new URL(route.request().url()).pathname);
    if (gate) await gate;
    if (covers.failAll) return route.fulfill({ status: 500, headers: CORS, body: '' });
    return route.fulfill({ status: 200, contentType: 'image/jpeg', headers: CORS, body: jpeg });
  });
  await page.route('https://openlibrary.org/**', (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify(body),
      });
    if (url.pathname === '/search.json') return json(fixture('search-q.json'));
    if (url.pathname === '/isbn/9780547928227.json')
      return json(fixture('isbn-9780547928227.json'));
    return route.fallback();
  });
  return covers;
}

/** The full-size cover requests (the editions list asks for thumbnails too). */
const large = (covers: CoversMock) => covers.requests.filter((p) => p.endsWith('-L.jpg'));
const form = (page: Page) => page.getByTestId('book-form');
/** The input inside a form field (`data-testid` sits on the field's wrapper). */
const input = (page: Page, testId: string) =>
  page.getByTestId(testId).locator('input, textarea').first();
const title = (page: Page) => input(page, 'field-title');
const description = (page: Page) => input(page, 'field-description');
const coverImage = (page: Page) => form(page).getByTestId('cover-image');
const params = (page: Page) => new URL(page.url()).searchParams;

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const width = doc.clientWidth;
    const outside: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('main *')) {
      // The ripple animation is clipped by its overflow-hidden parent and can't scroll the page.
      if (el.closest('.MuiTouchRipple-root')) continue;
      // The indeterminate progress bar slides inside its clipping track.
      if (el.closest('.MuiLinearProgress-root')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > width + 1 || r.left < -1)) {
        outside.push(`${el.tagName}.${el.className.toString().slice(0, 30)}`);
      }
    }
    return { scroll: doc.scrollWidth - width, outside: outside.slice(0, 5) };
  });
  expect(overflow).toEqual({ scroll: 0, outside: [] });
}

/** Presses Tab until `testId` has the focus (fails after 60 presses). */
async function tabTo(page: Page, testId: string) {
  for (let i = 0; i < 60; i++) {
    const on = await page.evaluate(
      (id) => document.activeElement?.getAttribute('data-testid') === id,
      testId,
    );
    if (on) return;
    await page.keyboard.press('Tab');
  }
  await expect(page.getByTestId(testId)).toBeFocused();
}

const WORK_URL =
  `/book/new?status=for-later&title=The%20Hobbit&author=J.R.R.%20Tolkien&year=1937&pages=310` +
  `&olid=${WORK_HOBBIT}&coverId=14627509&work=${WORK_HOBBIT}&format=paperback&publisher=Allen%20%26%20Unwin`;
const EDITION_URL =
  `/book/new?status=in-progress&title=The%20Hobbit&author=J.R.R.%20Tolkien&year=2012&pages=300` +
  `&isbn=9780547928227&olid=OL33891995M&publisher=Mariner%20Books&format=hardcover` +
  `&coverId=12003329&work=${WORK_HOBBIT}`;

test.describe('the four URL kinds: direct entry and reload', () => {
  test('plain /book/new: the empty form, nothing requested', async ({ page }) => {
    const covers = await mockOpenLibrary(page);
    const requests: string[] = [];
    page.on('request', (r) => {
      if (/openlibrary\.org/.test(r.url())) requests.push(r.url());
    });
    for (const visit of ['entry', 'reload']) {
      if (visit === 'entry') await page.goto('/book/new');
      else await page.reload();
      await expect(form(page)).toBeVisible();
      await expect(title(page)).toHaveValue('');
      await expect(title(page)).toBeFocused();
      await expect(page.getByTestId('cover-downloading')).toHaveCount(0);
      await expect(page.getByTestId('cover-add')).toBeVisible();
    }
    await page.waitForTimeout(300);
    expect(requests).toEqual([]);
    expect(large(covers)).toEqual([]);
  });

  test('from a search doc (work): fields, cover and description; reload does it again', async ({
    page,
  }) => {
    const covers = await mockOpenLibrary(page);
    await page.goto('/');
    for (const visit of ['entry', 'reload']) {
      if (visit === 'entry') await page.goto(WORK_URL);
      else await page.reload();
      await expect(title(page)).toHaveValue('The Hobbit');
      await expect(input(page, 'field-author')).toHaveValue('J.R.R. Tolkien');
      await expect(input(page, 'field-pages')).toHaveValue('310');
      await expect(input(page, 'field-year')).toHaveValue('1937');
      await expect(input(page, 'field-publisher')).toHaveValue('Allen & Unwin');
      await expect(input(page, 'field-olid')).toHaveValue(WORK_HOBBIT);
      await expect(page.getByRole('radio', { name: 'For later' })).toBeChecked();
      await expect(coverImage(page)).toBeVisible();
      await expect(description(page)).toHaveValue(new RegExp(HOBBIT_TEXT));
    }
    expect(large(covers)).toEqual(['/b/id/14627509-L.jpg', '/b/id/14627509-L.jpg']);
  });

  test('from an edition (olid, coverId, work): reload keeps every field', async ({ page }) => {
    const covers = await mockOpenLibrary(page);
    await page.goto('/');
    for (const visit of ['entry', 'reload']) {
      if (visit === 'entry') await page.goto(EDITION_URL);
      else await page.reload();
      await expect(title(page)).toHaveValue('The Hobbit');
      await expect(input(page, 'field-isbn')).toHaveValue('9780547928227');
      await expect(input(page, 'field-olid')).toHaveValue('OL33891995M');
      await expect(input(page, 'field-pages')).toHaveValue('300');
      await expect(page.getByRole('radio', { name: 'In progress' })).toBeChecked();
      await expect(page.getByRole('combobox', { name: 'Book format' })).toHaveText('Hardcover');
      await expect(coverImage(page)).toBeVisible();
      await expect(description(page)).toHaveValue(new RegExp(HOBBIT_TEXT));
    }
    expect(large(covers)).toEqual(['/b/id/12003329-L.jpg', '/b/id/12003329-L.jpg']);
  });

  test('from an ISBN lookup: the search opens the form; its address reopens the same form', async ({
    page,
  }) => {
    const covers = await mockOpenLibrary(page);
    await page.goto('/');
    await page.goto('/add/search');
    await page.getByTestId('ol-search-input').fill('9780547928227');
    // Choosing the ISBN chip with text in the field runs the lookup.
    await page.getByRole('radio', { name: 'ISBN' }).check();
    await expect(page).toHaveURL(/\/book\/new\?/);
    await expect(title(page)).toHaveValue('The Hobbit');
    await expect(input(page, 'field-isbn')).toHaveValue('9780547928227');
    await expect(input(page, 'field-olid')).toHaveValue('OL33891995M');
    await expect(input(page, 'field-author')).toHaveValue('J.R.R. Tolkien');
    await expect(coverImage(page)).toBeVisible();
    expect(params(page).get('coverId')).toBe('12003329');
    const address = page.url();
    for (const visit of ['reload', 'entry']) {
      if (visit === 'reload') await page.reload();
      else await page.goto(address);
      await expect(title(page)).toHaveValue('The Hobbit');
      await expect(input(page, 'field-isbn')).toHaveValue('9780547928227');
      await expect(input(page, 'field-author')).toHaveValue('J.R.R. Tolkien');
      await expect(coverImage(page)).toBeVisible();
    }
    expect(large(covers)).toEqual(Array(3).fill('/b/id/12003329-L.jpg'));
  });

  test('an untouched prefill is clean: Back leaves silently, even after a reload', async ({
    page,
  }) => {
    await mockOpenLibrary(page);
    await page.goto('/');
    await page.goto(WORK_URL);
    await expect(coverImage(page)).toBeVisible();
    await expect(description(page)).toHaveValue(new RegExp(HOBBIT_TEXT));
    await page.reload();
    await expect(coverImage(page)).toBeVisible();
    await expect(description(page)).toHaveValue(new RegExp(HOBBIT_TEXT));
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('inside the app: a clean prefill goes Back silently; after an edit Back asks first', async ({
    page,
  }) => {
    await mockOpenLibrary(page);
    await page.goto(`/add/work/${WORK_HOBBIT}/editions?title=The%20Hobbit&author=J.R.R.%20Tolkien`);
    await expect(page.getByTestId('ol-edition')).toHaveCount(24);
    await page.getByTestId('ol-edition').first().click();
    await expect(coverImage(page)).toBeVisible();
    await expect(description(page)).toHaveValue(new RegExp(HOBBIT_TEXT));
    await page.goBack();
    await expect(page.getByTestId('route-ol-editions')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.goForward();
    await expect(title(page)).toHaveValue('Edition 0 of the work');
    await expect(coverImage(page)).toBeVisible();
    await title(page).fill('Edition 0, annotated');
    await page.goBack();
    await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toBeVisible();
    await page.getByRole('button', { name: 'Keep editing' }).click();
    await expect(title(page)).toHaveValue('Edition 0, annotated');
    await page.goBack();
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page.getByTestId('route-ol-editions')).toBeVisible();
  });

  test('a typed description is kept when the downloaded one arrives', async ({ page }) => {
    await mockOpenLibrary(page);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`https://openlibrary.org/works/${WORK_HOBBIT}.json`, async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto(WORK_URL);
    await expect(title(page)).toHaveValue('The Hobbit');
    await description(page).fill('My own words');
    release();
    await page.waitForTimeout(300);
    await expect(description(page)).toHaveValue('My own words');
  });

  test('a cover that fails to download tells so; the form still saves', async ({ page }) => {
    const covers = await mockOpenLibrary(page);
    covers.failAll = true;
    await page.goto(WORK_URL);
    await expect(page.getByText('The cover could not be downloaded')).toBeVisible();
    await expect(page.getByTestId('cover-downloading')).toHaveCount(0);
    await page.getByTestId('save-button').click();
    await expect(page).toHaveURL(/\/book\/1$/);
  });
});

test.describe('the flow and the history', () => {
  test('search, editions, form, save; then Back and Forward through all of it', async ({
    page,
  }) => {
    const covers = await mockOpenLibrary(page);
    await page.goto('/');
    await page.goto('/add/search');
    await page.getByTestId('ol-search-input').fill('hobbit');
    await page.getByTestId('ol-search-input').press('Enter');
    await expect(page.getByTestId('ol-result')).toHaveCount(10);
    const searchUrl = page.url();
    await page
      .getByTestId('ol-result')
      .first()
      .getByRole('button', { name: 'Choose edition' })
      .click();
    await expect(page.getByTestId('route-ol-editions')).toBeVisible();
    const editionsUrl = page.url();
    expect(editionsUrl).toContain(`/add/work/${WORK_HOBBIT}/editions`);
    await expect(page.getByTestId('ol-edition')).toHaveCount(24);
    await page.getByTestId('ol-edition').first().click();
    await expect(page).toHaveURL(/\/book\/new\?/);
    await expect(title(page)).toHaveValue('Edition 0 of the work');
    await expect(coverImage(page)).toBeVisible();
    await expect(description(page)).toHaveValue(new RegExp(HOBBIT_TEXT));
    expect(large(covers)).toEqual(['/b/id/8100000-L.jpg']);

    await page.getByTestId('save-button').click();
    await expect(page).toHaveURL(/\/book\/1$/);
    await expect(page.getByTestId('cover-image')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Edition 0 of the work' })).toBeVisible();

    // Saving replaced only the form's entry: Back goes to the editions, then the search, then home.
    await page.goBack();
    await expect(page).toHaveURL(editionsUrl);
    await expect(page.getByTestId('ol-edition').first()).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(searchUrl);
    await expect(page.getByTestId('ol-result')).toHaveCount(10);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    // Forward again, all the way to the saved book (the form is not in between any more).
    await page.goForward();
    await expect(page).toHaveURL(searchUrl);
    await page.goForward();
    await expect(page).toHaveURL(editionsUrl);
    await page.goForward();
    await expect(page).toHaveURL(/\/book\/1$/);
    await expect(page.getByRole('heading', { name: 'Edition 0 of the work' })).toBeVisible();
    // Back from the book after a reload: still the editions (the history survives a reload).
    await page.reload();
    await page.goBack();
    await expect(page).toHaveURL(editionsUrl);
  });

  test('a reload in the middle of the flow: the form reopens, Back and Forward still line up', async ({
    page,
  }) => {
    const covers = await mockOpenLibrary(page);
    await page.goto('/');
    await page.goto(`/add/work/${WORK_HOBBIT}/editions?title=The%20Hobbit&author=J.R.R.%20Tolkien`);
    const editionsUrl = page.url();
    await expect(page.getByTestId('ol-edition')).toHaveCount(24);
    await page.getByTestId('ol-edition').nth(3).click();
    await expect(page).toHaveURL(/\/book\/new\?/);
    await expect(title(page)).toHaveValue('Edition 3 of the work');
    await expect(coverImage(page)).toBeVisible();
    const formUrl = page.url();
    // Reload the form: the same prefill comes back from the address, downloads run again.
    await page.reload();
    await expect(page).toHaveURL(formUrl);
    await expect(title(page)).toHaveValue('Edition 3 of the work');
    await expect(coverImage(page)).toBeVisible();
    await expect(description(page)).toHaveValue(new RegExp(HOBBIT_TEXT));
    expect(large(covers)).toEqual(['/b/id/8100003-L.jpg', '/b/id/8100003-L.jpg']);
    // Back to the editions and reload them; Forward reopens the form, still clean.
    await page.goBack();
    await expect(page).toHaveURL(editionsUrl);
    await page.reload();
    await expect(page.getByTestId('ol-edition')).toHaveCount(24);
    await page.goForward();
    await expect(page).toHaveURL(formUrl);
    await expect(title(page)).toHaveValue('Edition 3 of the work');
    // While the cover is on its way, Save asks whether to wait for it.
    await expect(coverImage(page)).toBeVisible();
    await page.getByTestId('save-button').click();
    await expect(page).toHaveURL(/\/book\/1$/);
    await page.goBack();
    await expect(page).toHaveURL(editionsUrl);
    await page.goForward();
    await expect(page).toHaveURL(/\/book\/1$/);
  });
});

test.describe('save while the cover downloads', () => {
  test('"Wait for downloading to finish": the form locks, then saves with the cover', async ({
    page,
  }) => {
    const covers = await mockOpenLibrary(page);
    covers.hold();
    await page.goto('/');
    await page.goto(WORK_URL);
    await expect(page.getByTestId('cover-downloading')).toBeVisible();
    await page.getByTestId('save-button').click();
    const dialog = page.getByTestId('pending-cover-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Cover is still being downloaded')).toBeVisible();
    const wait = dialog.getByRole('button', { name: 'Wait for downloading to finish' });
    await expect(wait).toBeFocused();
    await wait.click();
    await expect(dialog).toHaveCount(0);
    await expect(form(page)).toHaveAttribute('aria-busy', 'true');
    await expect(page).toHaveURL(/\/book\/new\?/); // nothing saved while it downloads
    covers.release();
    await expect(page).toHaveURL(/\/book\/1$/);
    await expect(page.getByTestId('cover-image')).toBeVisible();
  });

  test('"Save without the cover", keyboard only: saved now, no cover, the late one dropped', async ({
    page,
  }) => {
    const covers = await mockOpenLibrary(page);
    covers.hold();
    await page.goto('/');
    await page.goto(WORK_URL);
    await expect(page.getByTestId('cover-downloading')).toBeVisible();
    await expect(description(page)).toHaveValue(new RegExp(HOBBIT_TEXT));
    await page.keyboard.press('Control+Enter');
    const dialog = page.getByTestId('pending-cover-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('pending-cover-wait')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('pending-cover-without')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/book\/1$/);
    covers.release();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('cover-image')).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'The Hobbit' })).toBeVisible();
    await expect(page.getByTestId('cover-image')).toHaveCount(0);
  });

  test('Escape keeps editing; the download goes on and the next save has the cover', async ({
    page,
  }) => {
    const covers = await mockOpenLibrary(page);
    covers.hold();
    await page.goto('/');
    await page.goto(WORK_URL);
    await expect(page.getByTestId('cover-downloading')).toBeVisible();
    await page.getByTestId('save-button').click();
    await expect(page.getByTestId('pending-cover-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pending-cover-dialog')).toHaveCount(0);
    await expect(page.getByTestId('save-button')).toBeFocused();
    await expect(page).toHaveURL(/\/book\/new\?/);
    covers.release();
    await expect(coverImage(page)).toBeVisible();
    await page.getByTestId('save-button').click();
    await expect(page).toHaveURL(/\/book\/1$/);
    await expect(page.getByTestId('cover-image')).toBeVisible();
  });
});

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('keyboard only: prefilled form, slow cover, dialog, wait, saved; no sideways scroll', async ({
      page,
    }) => {
      const covers = await mockOpenLibrary(page);
      covers.hold();
      await page.goto('/');
      await page.goto(WORK_URL);
      await expect(page.getByTestId('cover-downloading')).toBeVisible();
      await expect(description(page)).toHaveValue(new RegExp(HOBBIT_TEXT));
      await expect(title(page)).toBeFocused();
      await noHorizontalScroll(page);
      // Tab on to Save (bottom) and press it.
      await tabTo(page, 'save-button-bottom');
      await page.keyboard.press('Enter');
      const dialog = page.getByTestId('pending-cover-dialog');
      await expect(dialog).toBeVisible();
      const box = await dialog.getByRole('dialog').boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);
      await expect(page.getByTestId('pending-cover-wait')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog).toHaveCount(0);
      covers.release();
      await expect(page).toHaveURL(/\/book\/1$/);
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await noHorizontalScroll(page);
    });

    test('the cover and the fields of an edition fit the screen', async ({ page }) => {
      await mockOpenLibrary(page);
      await page.goto('/');
      await page.goto(EDITION_URL);
      await expect(coverImage(page)).toBeVisible();
      await expect(description(page)).toHaveValue(new RegExp(HOBBIT_TEXT));
      await noHorizontalScroll(page);
    });
  });
}

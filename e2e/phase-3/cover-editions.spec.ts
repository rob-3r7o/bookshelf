// P3-15: the cover option "Covers from other editions" (plans/phase-3.md addendum). A picker of
// the covers of the other editions of the book's work, from Open Library (mocked with the
// committed fixtures and synthetic editions, e2e/helpers/ol-editions-mock.ts; the real network is
// never reached), at three viewports, keyboard only for the main flow.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '../fixtures';
import {
  mockOpenLibraryEditions,
  WORK_HOBBIT,
  type EditionsMock,
} from '../helpers/ol-editions-mock';
import { sampleCover } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const CORS = { 'access-control-allow-origin': '*' };
const ISBN = '9780547928227'; // an edition of The Hobbit (OL27482W)
const ITEM = 'Covers from other editions';

interface Setup {
  mock: EditionsMock;
  /** Paths requested from covers.openlibrary.org. */
  covers: string[];
  /** Paths requested from openlibrary.org that are not an editions list. */
  lookups: string[];
}

/** The editions mock, with real JPEG covers (a download needs 500+ bytes that decode). */
async function mockOpenLibrary(page: Page): Promise<Setup> {
  const mock = await mockOpenLibraryEditions(page);
  const setup: Setup = { mock, covers: [], lookups: [] };
  // Registered after the mock's own: it takes the cover requests.
  await page.route('https://covers.openlibrary.org/**', (route) => {
    setup.covers.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      status: 200,
      contentType: 'image/jpeg',
      headers: CORS,
      body: sampleCover(1),
    });
  });
  const edition = readFileSync(
    join('tests', 'fixtures', 'openlibrary', 'isbn-9780547928227.json'),
    'utf8',
  );
  await page.route(`https://openlibrary.org/isbn/${ISBN}.json`, (route) => {
    setup.lookups.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: CORS,
      body: edition,
    });
  });
  return setup;
}

async function openForm(page: Page) {
  await page.goto('/book/new');
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  await expect(page.getByTestId('book-form')).toBeVisible();
}

const byTitle = (page: Page, title: string) =>
  page.evaluate(
    async (name) =>
      (
        await window.__bookshelf!.db.select('SELECT * FROM booksTable WHERE title = ?', [name])
      )[0] ?? null,
    title,
  );
const olidField = (page: Page) => page.getByTestId('field-olid').locator('input');
const isbnField = (page: Page) => page.getByTestId('field-isbn').locator('input');
const cards = (page: Page) => page.getByTestId('ol-edition');
const picker = (page: Page) => page.getByRole('dialog', { name: ITEM });

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>(
      '[data-testid="cover-editions"] [role="dialog"]',
    );
    const width = document.documentElement.clientWidth;
    const outside: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="cover-editions"] *')) {
      // The ripple animation is clipped by its overflow-hidden parent and can't scroll the page.
      if (el.closest('.MuiTouchRipple-root')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > width + 1 || r.left < -1)) outside.push(el.tagName);
    }
    return {
      page: document.documentElement.scrollWidth - width,
      dialog: dialog ? dialog.scrollWidth - dialog.clientWidth : 0,
      outside: outside.slice(0, 5),
    };
  });
  expect(overflow).toEqual({ page: 0, dialog: 0, outside: [] });
}

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    // WebKit's service worker would bypass `page.route`: block it (the mocks must see every request).
    test.use({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });

    test('keyboard only: open the options, Covers from other editions, pick a cover, save', async ({
      page,
    }) => {
      const ol = await mockOpenLibrary(page);
      await openForm(page);
      await page.getByRole('textbox', { name: 'Enter the title' }).fill('Edition cover');
      await page.getByRole('textbox', { name: 'Enter the author' }).fill('Cover Author');
      await olidField(page).fill(WORK_HOBBIT);

      await page.getByTestId('cover-add').focus();
      await page.keyboard.press('Enter');
      await expect(
        page.getByRole('menuitem', { name: 'Load cover from your device' }),
      ).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: ITEM })).toBeFocused();
      await page.keyboard.press('Enter');

      // Focus goes into the dialog, onto the first cover.
      const dialog = picker(page);
      await expect(dialog).toBeVisible();
      await expect(cards(page).first()).toBeFocused();
      // Only editions with covers: every 3rd of the 60, loaded until at least 12 show.
      await expect.poll(() => cards(page).count()).toBeGreaterThanOrEqual(12);
      const box = (await dialog.boundingBox())!;
      if (vp.width < 600) {
        expect(box).toMatchObject({ x: 0, y: 0, width: vp.width, height: vp.height });
      } else {
        expect(box.width).toBeLessThan(vp.width);
        expect(box.height).toBeLessThan(vp.height);
        expect(box.width).toBeLessThanOrEqual(900);
      }
      await noHorizontalScroll(page);
      expect(ol.lookups).toEqual([]); // a work olid needs no lookup

      // Choose the second cover (Edition 3 → cover id 8100003), by keyboard.
      await page.keyboard.press('Tab');
      await expect(cards(page).nth(1)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await expect(page.getByTestId('crop-dialog')).toHaveCount(0); // not cropped
      await expect(page.getByTestId('cover-change')).toBeFocused();
      expect(ol.covers).toContain('/b/id/8100003-L.jpg');
      await noHorizontalScroll(page);

      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      expect(await byTitle(page, 'Edition cover')).toMatchObject({
        has_cover: 1,
        blur_hash: expect.any(String),
      });
    });

    test('an ISBN is looked up for its work; Load more adds covers; Esc returns focus', async ({
      page,
    }) => {
      const ol = await mockOpenLibrary(page);
      await openForm(page);
      await isbnField(page).fill(ISBN);
      const button = page.getByTestId('cover-add');
      await button.click();
      await page.getByRole('menuitem', { name: ITEM }).click();
      await expect(picker(page)).toBeVisible();
      await expect(cards(page).first()).toBeVisible();
      expect(ol.lookups).toEqual([`/isbn/${ISBN}.json`]);
      expect(ol.mock.editions[0]?.pathname).toBe(`/works/${WORK_HOBBIT}/editions.json`);
      const shown = await cards(page).count();
      // Scrolling to the end asks for the next page (the sentinel; the button does the same).
      await page.getByTestId('ol-editions-load-more').scrollIntoViewIfNeeded();
      await expect.poll(() => cards(page).count()).toBeGreaterThan(shown);
      await noHorizontalScroll(page);
      await page.keyboard.press('Escape');
      await expect(picker(page)).toHaveCount(0);
      await expect(button).toBeFocused();
      await expect(page.getByTestId('cover-add')).toBeVisible(); // nothing chosen, no cover
    });

    test('no olid or ISBN says what is needed; a failure and offline show a message with Retry', async ({
      page,
    }) => {
      const ol = await mockOpenLibrary(page);
      await openForm(page);
      const open = async () => {
        await page.getByTestId('cover-add').click();
        await page.getByRole('menuitem', { name: ITEM }).click();
      };
      await open();
      await expect(
        page.getByText('To find other editions, enter an ISBN or an Open Library ID'),
      ).toBeVisible();
      await expect(picker(page)).toHaveCount(0);

      await olidField(page).fill(WORK_HOBBIT);
      ol.mock.failAll = true;
      await open();
      const error = page.getByTestId('cover-editions-error');
      await expect(error).toBeVisible();
      await expect(error).toBeFocused();
      await noHorizontalScroll(page);
      ol.mock.failAll = false;
      await error.getByRole('button', { name: 'Try again' }).click();
      await expect(cards(page).first()).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(picker(page)).toHaveCount(0);

      await page.context().setOffline(true);
      await open();
      await expect(page.getByTestId('cover-editions-offline')).toBeVisible();
      await noHorizontalScroll(page);
      await page.context().setOffline(false);
      await expect(cards(page).first()).toBeVisible();
      await page.getByTestId('cover-editions-close').click();
      await expect(picker(page)).toHaveCount(0);
      await expect(page.getByTestId('cover-add')).toBeFocused();
    });
  });
}

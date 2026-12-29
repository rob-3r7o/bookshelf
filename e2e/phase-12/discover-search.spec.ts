// The search of all of Open Library from the bar of Discover (plans/phase-12.md P12-5): by mouse and
// by key, back again, and the list a book found this way goes to. The network is made up.
import { expect, test, type Page } from '../fixtures';
import { useLanguage } from '../helpers/language';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary } from '../helpers/library';

test.use({ serviceWorkers: 'block' });

const CORS = { 'access-control-allow-origin': '*' };
const DOC = {
  key: '/works/OL27482W',
  title: 'The Hobbit',
  author_name: ['J.R.R. Tolkien'],
  first_publish_year: 1937,
};

test.beforeEach(async ({ context, page, baseURL }) => {
  const app = new URL(baseURL!).origin;
  await context.route(
    (url) => url.origin !== app,
    (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== 'openlibrary.org' || url.pathname !== '/search.json')
        return route.fulfill({ status: 404, headers: CORS, body: 'no' });
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify({ numFound: 1, start: 0, docs: [DOC] }),
      });
    },
  );
  await restoreLibrary(page, [{ id: 1, title: 'Alpha', author: 'Someone', status: 0 }]);
});

const search = (page: Page) => page.getByRole('link', { name: 'Search in Open Library' });
const field = (page: Page) => page.getByTestId('ol-search-input');

for (const [name, width, height] of [
  ['phone', 360, 740],
  ['desktop', 1440, 900],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } });

    test('finds a book that is not in the library, for later', async ({ page }) => {
      await page.goto('/discover');
      const boxOf = (each: ReturnType<typeof search>) => each.boundingBox();
      const icon = (await boxOf(search(page)))!;
      const filters = (await boxOf(page.getByRole('button', { name: 'Filters' })))!;
      expect(icon.x + icon.width).toBeLessThanOrEqual(filters.x + 1);
      await search(page).click();
      await expect(field(page)).toBeFocused();
      await page.keyboard.type('hobbit');
      await page.keyboard.press('Enter');
      await expect(page.getByText('The Hobbit')).toBeVisible();
      await page.getByRole('button', { name: 'Add book' }).click();
      await expect(page).toHaveURL(/\/book\/new\?/);
      await expect(page.getByRole('radio', { name: 'For later' })).toBeChecked();
      await page.goBack();
      await expect(page.getByText('The Hobbit')).toBeVisible();
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(page).toHaveURL(/\/discover$/);
    });
  });
}

test('the key O opens it, "/" still searches the own books', async ({ page }) => {
  await page.goto('/discover');
  await expect(search(page)).toBeVisible();
  await page.keyboard.press('?');
  const help = page.getByRole('dialog');
  await expect(help).toContainText('Search in Open Library');
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await page.keyboard.press('o');
  await expect(field(page)).toBeFocused();
  await page.goBack();
  await expect(search(page)).toBeVisible();
  await page.keyboard.press('/');
  await expect(page).toHaveURL(/\/search$/);
});

test('the bar holds its three buttons on a narrow phone with large text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await useLanguage(page, 'de-DE');
  await page.goto('/discover');
  await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
  const bar = page.locator('.MuiAppBar-root');
  await expect(bar.getByRole('heading', { name: 'Entdecken' })).toBeVisible();
  const buttons = bar.locator('a, button');
  await expect(buttons).toHaveCount(3);
  for (const button of await buttons.all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  await expect
    .poll(async () => (await layoutProblems(page)).filter((each) => each.includes('Entdecken')))
    .toEqual([]);
});

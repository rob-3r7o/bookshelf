// P10-7 (plans/phase-10.md): what was wrong with the pages of Discover on small screens, in large
// text, with the keyboard and for a screen reader, or is easily broken again. Made-up data; no test
// reaches the network.
import type { Route } from '@playwright/test';
import {
  DATA_DAY,
  testCatalogue,
  testCharts,
  testTrending,
} from '../../tests/helpers/discover-data';
import type { ChartCountry } from '../../src/model/discover/countries';
import { paths } from '../../src/ui/app-shell/routes';
import { expect, test, type Locator, type Page } from '../fixtures';
import { fontIsThere, useFont } from '../helpers/font';
import { useLanguage } from '../helpers/language';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const DYSLEXIC = 'OpenDyslexic';

// The app's service worker would carry the requests past the routes in WebKit.
test.use({ serviceWorkers: 'block' });

/** What the data site answers; `charts: false` is a day without them. */
const world = { charts: true };
test.beforeEach(async ({ context, page, baseURL }) => {
  world.charts = true;
  const app = new URL(baseURL!).origin;
  await context.route(
    (url) => url.origin !== app,
    async (route: Route) => {
      const url = new URL(route.request().url());
      const name = url.hostname.endsWith('pages.dev') ? url.pathname.replace('/v1/', '') : '';
      const country = /^charts\/(\w\w)\.json$/.exec(name)?.[1] as ChartCountry | undefined;
      const file =
        name === 'books.json'
          ? testCatalogue()
          : name === 'trending.json'
            ? testTrending()
            : country !== undefined && world.charts
              ? testCharts(country)
              : undefined;
      if (file === undefined) return route.abort();
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(file),
      });
    },
  );
  await page.clock.setFixedTime(new Date(`${DATA_DAY}T12:00:00`));
});

/** Has a book of the French chart, so that a card says "Dans votre bibliothèque". */
const READER: BookSpec[] = [
  { id: 1, title: 'The Salt Crown', author: 'Mira Holloway', status: 0, extra: { rating: 50 } },
];

const largeText = (page: Page) =>
  page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('at 320 px with 200% text in OpenDyslexic', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const [language, pages] of [
    // A long address among the sources, and a button with a long word on a card of the chart.
    ['fr-FR', [paths.discover, paths.discoverShelf('charts'), paths.discoverAbout]],
    // "ausgeblendeten" is wider than the screen.
    ['de-DE', [paths.discoverHidden]],
  ] as const) {
    test(`${language}: no page is wider than the screen`, async ({ page }) => {
      await useLanguage(page, language);
      await useFont(page, DYSLEXIC);
      await restoreLibrary(page, READER);
      for (const address of pages) {
        await page.goto(address);
        await expect(page.locator('html')).toHaveAttribute('lang', language);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        if (address === paths.discoverShelf('charts'))
          await expect(page.getByTestId('shelf-books')).toBeVisible();
        if (address === paths.discoverAbout) await expect(page.getByTestId('basis')).toBeVisible();
        await fontIsThere(page, DYSLEXIC);
        await largeText(page);
        await expect.poll(() => sideways(page), address).toBeLessThanOrEqual(0);
      }
    });
  }

  test('the country of the charts is named whole', async ({ page }) => {
    await useFont(page, DYSLEXIC);
    await page.goto(paths.discoverShelf('charts'));
    await expect(page.getByTestId('shelf-books')).toBeVisible();
    await fontIsThere(page, DYSLEXIC);
    await largeText(page);
    const field = page.getByTestId('chart-country');
    for (const words of [field.locator('.MuiInputLabel-root'), field.getByRole('combobox')]) {
      await expect.poll(() => words.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    }
  });
});

test.describe('the names in the rail', () => {
  test.use({ viewport: { width: 800, height: 900 } });

  /** The names that stand on more than one line. */
  const broken = (page: Page) =>
    page
      .getByTestId('nav-rail')
      .locator('.MuiListItemText-primary')
      .evaluateAll((names) =>
        names
          .filter((name) => {
            const range = document.createRange();
            range.selectNodeContents(name);
            return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1;
          })
          .map((name) => name.textContent),
      );

  for (const [font, size] of [
    [DYSLEXIC, 16],
    [null, 32],
  ] as const) {
    test(`are whole: ${font ?? 'system font'} at ${size} px`, async ({ page }) => {
      await useFont(page, font);
      await page.goto(paths.discover);
      await expect(page.getByTestId('nav-rail')).toBeVisible();
      if (font !== null) await fontIsThere(page, font);
      if (size !== 16) await largeText(page);
      await expect.poll(() => broken(page)).toEqual([]);
    });
  }
});

test.describe('with the keyboard and a screen reader', () => {
  test.beforeEach(({ page }) => restoreLibrary(page, READER));

  test('a card says why its book is there, also when its title gets the focus', async ({
    page,
  }) => {
    await page.goto(paths.discover);
    const title = page.getByTestId('shelf-foryou').locator('.card-link').first();
    await expect(title).toHaveAccessibleDescription(/Because you liked .*The Salt Crown/);
    // Without filters there is no figure in the button, not even a hidden one.
    await expect(page.getByRole('button', { name: 'Filters', exact: true })).toHaveText('');
  });

  test('"Clear filters" leaves the focus on the filter button, and no match is said', async ({
    page,
  }) => {
    await page.goto(`${paths.discover}?genre=business&length=short&years=old`);
    const nothing = page.getByTestId('discover-nothing');
    await expect(nothing).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'No books match' })).toHaveCount(1);
    await nothing.getByRole('button', { name: 'Clear filters' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('shelf-foryou')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeFocused();
  });

  test('"Retry" leaves the focus at the title of the page', async ({ page }) => {
    world.charts = false;
    await page.goto(paths.discover);
    await page.getByTestId('charts-failed').getByRole('button', { name: 'Try again' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Discover' })).toBeFocused();
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the main buttons are at least 44 px high', async ({ page }) => {
    const heights = (buttons: Locator) =>
      buttons.evaluateAll((all) => all.map((each) => each.getBoundingClientRect().height));
    const atLeast = async (buttons: Locator, count: number) => {
      await expect(buttons).toHaveCount(count);
      for (const height of await heights(buttons)) expect(height).toBeGreaterThanOrEqual(44);
    };
    // Nobody's taste is known yet: the ways to begin.
    await page.goto(paths.discover);
    const start = page.getByTestId('discover-start');
    await atLeast(start.locator('a'), 2);
    const card = page.getByTestId('shelf-foryou').getByTestId('suggestion').first();
    await atLeast(card.locator('.later, .dismiss'), 2);
    await card.locator('.card-link').click();
    await atLeast(page.getByTestId('suggestion-choices').locator('a, button'), 4);
  });
});

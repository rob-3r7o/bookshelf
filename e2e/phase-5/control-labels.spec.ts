// The labels of switches, checkboxes and radio buttons in large text and the widest font: a word that
// is longer than its line is broken, not pushed off the screen. Synthetic data only.
import { paths } from '../../src/ui/app-shell/routes';
import { expect, test, type Page } from '../fixtures';
import { fontIsThere, useFont } from '../helpers/font';
import { useLanguage } from '../helpers/language';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const BOOKS: BookSpec[] = [
  {
    id: 1,
    title: 'Alpha',
    author: 'Ann',
    status: 0,
    finishYear: 2024,
    pages: 300,
    tags: ['a', 'b'],
  },
  { id: 2, title: 'Beta', author: 'Bob', status: 1, pages: 200, tags: ['b'] },
];

/** Opens one after the other what has such labels, in any language. */
async function eachPlace(page: Page, look: (place: string) => Promise<void>) {
  const go = async (path: string, route: string) => {
    await page.goto(path);
    await expect(page.getByTestId(route)).toBeVisible();
    return page.getByTestId(route);
  };
  await go(paths.display, 'route-display');
  await look('display');
  await go(paths.settingsMissingCovers, 'route-settings-missing-covers');
  await look('missing covers');

  const goal = await go(`${paths.statistics}?year=2024`, 'route-statistics');
  await goal.locator('.MuiCard-root button.MuiButton-root').first().click();
  await expect(goal.getByRole('checkbox')).toHaveCount(2);
  await look('reading goal');

  const summary = await go(`${paths.yearSummary(2024)}?booksGoal=1`, 'route-year-summary');
  await summary.locator('button[aria-expanded=false]').first().click();
  await expect(summary.getByRole('checkbox').first()).toBeVisible();
  await look('year summary');

  await page.goto(paths.home);
  await expect(page.getByTestId('book-card').first()).toBeVisible();
  const more = page.locator('main header button');
  await more.last().click();
  await page.getByRole('menuitem').first().click();
  await expect(page.locator('[role=dialog]').getByRole('switch').first()).toBeVisible();
  await look('sort and filter');

  await page.goto(paths.home);
  await expect(page.getByTestId('book-card').first()).toBeVisible();
  await more.last().click();
  await page.getByRole('menuitem').nth(1).click();
  await page.locator('[data-testid=book-card] input[type=checkbox]').first().click();
  for (const kind of ['format', 'genres']) {
    await page.getByTestId('bulk-speed-dial').locator('button').first().click();
    await page.getByTestId(`bulk-${kind}`).click();
    await expect(page.getByTestId(`bulk-${kind}-dialog`).getByRole('radio').first()).toBeVisible();
    await look(`${kind} of the selected books`);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(`bulk-${kind}-dialog`)).toHaveCount(0);
  }
}

/** Labels whose text goes beyond the screen, or beyond their own place. */
const cutLabels = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.MuiFormControlLabel-root')].flatMap((label) => {
      const range = document.createRange();
      range.selectNodeContents(label.querySelector('.MuiFormControlLabel-label')!);
      const place = label.getBoundingClientRect();
      const left = Math.max(0, place.left) - 1.5;
      const right = Math.min(document.documentElement.clientWidth, place.right) + 1.5;
      const isCut = [...range.getClientRects()].some((r) => r.left < left || r.right > right);
      return isCut ? [label.textContent] : [];
    }),
  );

test.use({ viewport: { width: 320, height: 640 } });

for (const tag of ['en-US', 'it-IT', 'de-DE', 'fr-FR', 'es-ES'])
  test(`${tag}: every word is on the screen at 320 px, OpenDyslexic, 200 %`, async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    await useLanguage(page, tag);
    await useFont(page, 'OpenDyslexic');
    await restoreLibrary(page, BOOKS);
    await eachPlace(page, async (place) => {
      await expect(page.locator('html')).toHaveAttribute('lang', tag);
      await fontIsThere(page, 'OpenDyslexic');
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      await expect(page.locator('.MuiFormControlLabel-root').first()).toBeAttached();
      await expect
        .soft(async () => expect(await cutLabels(page), place).toEqual([]))
        .toPass({ timeout: 3000 });
      await page.screenshot({ path: info.outputPath(`${place}.png`) });
      await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    });
  });

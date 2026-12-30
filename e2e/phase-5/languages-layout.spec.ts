// P5B-4, P5B-7: every main screen at 360 px in the languages with the longest texts and in other
// scripts, two of them right to left. Nothing scrolls sideways, and no button, tab, chip, heading,
// field label or navigation label is cut off or lies over another. Synthetic data only.
import { paths } from '../../src/ui/app-shell/routes';
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';
import { layoutProblems } from '../helpers/layout';
import { useLanguage } from '../helpers/language';

// The longest short labels upstream (el, ca, es, fr, pt, eu, de, ro, et, pl, ru, it), other scripts
// (hi, ka, ja) and right to left (ar, he); he shows most texts in English.
const LANGUAGES = [
  'ar-SA',
  'ca-ES',
  'de-DE',
  'el',
  'es-ES',
  'et',
  'eu',
  'fi-FI',
  'fr-FR',
  'he',
  'hi-IN',
  'it-IT',
  'ja-JP',
  'ka-GE',
  'pl-PL',
  'pt-PT',
  'ro-RO',
  'ru-RU',
];

const BOOKS: BookSpec[] = [
  {
    id: 1,
    title: 'A Garden of Small Machines',
    subtitle: 'Notes from a long winter',
    author: 'Marta Ferreira',
    publisher: 'Lighthouse Press',
    description: 'A made-up book. '.repeat(40),
    status: 0,
    finishYear: 2024,
    favourite: true,
    cover: 1,
    tags: ['science fiction', 'borrowed'],
    pages: 412,
  },
  { id: 2, title: 'אבן על ההר', author: 'דנה לוי', status: 0, finishYear: 2023, tags: ['שירה'] },
  { id: 3, title: 'Rivers, Twice.', status: 1, format: 'ebook' },
  { id: 4, title: 'The Later One', status: 2 },
  { id: 5, title: 'Put Down', status: 3 },
  { id: 6, title: 'Thrown Out', status: 0, finishYear: 2022, deleted: true },
];

// Name, address and what shows that the screen is there.
const ROUTES: [string, string, string][] = [
  ['home', paths.home, '[data-testid=book-card] >> nth=0'],
  ['book', paths.book(1), '[data-testid=book-detail] >> nth=0'],
  ['edit', paths.bookEdit(1), '[data-testid=field-title]'],
  ['search', paths.search, '[data-testid=route-search]'],
  ['open library', paths.openLibrarySearch, '[data-testid=route-ol-search]'],
  [
    'similar',
    paths.similar('tag', 'science fiction'),
    '[data-testid=route-similar-tag] [data-testid=book-card] >> nth=0',
  ],
  ['trash', paths.trash, '[data-testid=route-trash]'],
  ['display', paths.display, '[data-testid=route-display]'],
  ['statistics', paths.statistics, '[data-testid=route-statistics] h2 >> nth=0'],
  [
    'years compared',
    `${paths.statistics}?year=2024&compare=2023`,
    '[data-testid=year-comparison] table >> nth=0',
  ],
  ['year summary', paths.yearSummary(2024), '[data-testid=summary-poster]'],
  ['settings', paths.settings, '[data-testid=route-settings]'],
  ['lists order', paths.settingsListsOrder, '[data-testid=route-settings-lists-order]'],
  ['default tags', paths.settingsDefaultTags, '[data-testid=route-settings-default-tags]'],
  ['missing covers', paths.settingsMissingCovers, '[data-testid=route-settings-missing-covers]'],
  ['missing genres', paths.settingsMissingGenres, '[data-testid=route-settings-missing-genres]'],
  ['backup', paths.settingsBackup, '[data-testid=route-settings-backup]'],
  ['appearance', paths.settingsAppearance, '[data-testid=route-settings-appearance]'],
  ['accent', paths.settingsAccent, '[data-testid=route-settings-accent]'],
  ['licences', paths.settingsLicences, '[data-testid=route-settings-licences] h2 >> nth=0'],
  ['diagnostics', paths.settingsDiagnostics, '[data-testid=route-settings-diagnostics]'],
];

async function expectFits(page: Page, screen: string) {
  // Polled: texts arrive, and sheets and menus slide in from outside the screen.
  await expect
    .soft(async () => expect(await layoutProblems(page), screen).toEqual([]))
    .toPass({ timeout: 4000, intervals: [100, 200, 500] });
}

/** Goes to a page of the running app, as a link does: loading it again takes far longer. */
const open = (page: Page, path: string) =>
  page.evaluate((to) => {
    const { idx } = history.state as { idx: number };
    history.pushState({ idx: idx + 1, key: to, usr: null }, '', to);
    dispatchEvent(new PopStateEvent('popstate', { state: history.state as unknown }));
  }, path);

/** Opens what `opener` opens, checks it and closes it. */
async function expectOverlayFits(page: Page, screen: string, opener: () => Promise<void>) {
  await opener();
  await expect(page.locator('[role=dialog], [role=menu]').first()).toBeVisible();
  await expectFits(page, screen);
  await page.keyboard.press('Escape');
  await expect(page.locator('[role=dialog], [role=menu]')).toHaveCount(0);
}

test.use({ viewport: { width: 360, height: 740 }, showWelcome: true });

for (const tag of LANGUAGES) {
  test(`every screen fits at 360 px in ${tag}`, async ({ page }) => {
    test.setTimeout(90_000);
    await useLanguage(page, tag);
    await page.goto(paths.home);
    await expect(page.getByTestId('route-welcome')).toBeVisible();
    await expectFits(page, 'welcome');

    await restoreLibrary(page, BOOKS);
    await page.goto(paths.home);
    await expect(page.getByTestId('book-card').first()).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', tag);

    for (const [name, path, ready] of ROUTES) {
      await open(page, path);
      await expect(page.locator(ready)).toBeVisible();
      await expect(page.locator('main .MuiCircularProgress-root')).toHaveCount(0);
      await expectFits(page, name);
    }

    await page.goto(paths.home);
    // On a phone the sort and filter sheet is the first item of the home menu.
    const more = page.locator('main header button');
    await expectOverlayFits(page, 'home menu', () => more.click());
    await expectOverlayFits(page, 'sort and filter', async () => {
      await more.click();
      await page.getByRole('menuitem').first().click();
      // The sheet opens once the menu has gone.
      await expect(page.locator('[role=menu]')).toHaveCount(0);
      await expect(page.locator('[role=dialog]')).toBeVisible();
    });
    await expectOverlayFits(page, 'add menu', () => page.locator('.MuiFab-root').click());
    // Select is its second item.
    await more.click();
    await page.getByRole('menuitem').nth(1).click();
    await page.locator('[data-testid=book-card] input[type=checkbox]').first().click();
    await page.getByTestId('bulk-speed-dial').locator('button').first().click();
    await expect(page.getByTestId('bulk-delete')).toBeVisible();
    await expectFits(page, 'selection');

    await page.goto(paths.settings);
    const tiles = page.getByTestId('route-settings').locator('button[aria-haspopup=dialog]');
    await expect(tiles.first()).toBeVisible();
    await expectOverlayFits(page, 'first settings dialog', () => tiles.first().click());
  });
}

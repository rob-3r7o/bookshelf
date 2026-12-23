// P5A-11: the backup reminder banner on Home: when it is there, that it never pushes the list down
// later, what makes it go, and that it fits the lists, the grid and selection. Synthetic libraries.
import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const PREF = 'bookshelf:pref:v1:BackupReminder';

const LIBRARY: BookSpec[] = [
  { id: 1, title: 'Alpha', status: 0, finishYear: 2025, cover: 1 },
  { id: 2, title: 'Beta', status: 1 },
  { id: 3, title: 'Gamma', status: 2 },
  { id: 4, title: 'Delta', status: 3 },
  { id: 5, title: 'Epsilon', status: 0, finishYear: 2024 },
];
const MANY: BookSpec[] = Array.from({ length: 200 }, (_, i) => ({
  id: i + 1,
  title: `Book ${String(i + 1).padStart(3, '0')}`,
  status: 0,
  finishYear: 2025,
}));

const banner = (page: Page) => page.getByTestId('backup-reminder');
const later = (page: Page) => banner(page).getByRole('button', { name: 'Later' });
const backUp = (page: Page) => banner(page).getByRole('link', { name: 'Back up now' });
const cards = (page: Page) => page.getByTestId('book-card');
const collection = (page: Page) => page.getByTestId('book-collection');
const bookCount = (page: Page) => page.getByTestId('book-count');

const quietUntil = (page: Page) =>
  page.evaluate(
    (key) =>
      (JSON.parse(localStorage.getItem(key) ?? '{}') as { quiet_until?: number | null })
        .quiet_until ?? null,
    PREF,
  );

/** Ends the quiet time, as if it had passed, and starts the app again. */
async function makeDue(page: Page) {
  // Written once the reminder has seen the books.
  await expect.poll(() => quietUntil(page)).not.toBeNull();
  await page.evaluate((key) => {
    const value = JSON.parse(localStorage.getItem(key)!) as Record<string, unknown>;
    localStorage.setItem(key, JSON.stringify({ ...value, quiet_until: 0 }));
  }, PREF);
  await page.reload();
}

/** Notes, in every page load, whether the banner was there the moment the list appeared. */
const watchFirstList = (page: Page) =>
  page.addInitScript(() => {
    const seen = window as unknown as { bannerWithList?: boolean };
    new MutationObserver(() => {
      if (seen.bannerWithList !== undefined) return;
      if (!document.querySelector('[data-testid="book-collection"]')) return;
      seen.bannerWithList = !!document.querySelector('[data-testid="backup-reminder"]');
    }).observe(document, { childList: true, subtree: true });
  });
const bannerWithList = (page: Page) =>
  page.evaluate(() => (window as unknown as { bannerWithList?: boolean }).bannerWithList);

const top = async (locator: Locator) => (await locator.boundingBox())!.y;

const noHorizontalScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

async function openDue(page: Page, books: BookSpec[] = LIBRARY) {
  await restoreLibrary(page, books);
  await expect(bookCount(page)).toContainText(`${books.length} `);
  await makeDue(page);
  await expect(cards(page).first()).toBeVisible();
  await expect(banner(page)).toBeVisible();
}

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, acceptDownloads: true });

    test('a new library waits; a due one has the banner with the first books', async ({ page }) => {
      await watchFirstList(page);
      await restoreLibrary(page, LIBRARY);
      await expect(bookCount(page)).toContainText('5 ');
      await expect.poll(() => quietUntil(page)).not.toBeNull();
      await page.reload();
      await expect(cards(page).first()).toBeVisible();
      await expect(banner(page)).toHaveCount(0);

      await makeDue(page);
      await expect(cards(page).first()).toBeVisible();
      await expect(banner(page)).toContainText('Back up your books');
      expect(await bannerWithList(page)).toBe(true);
      await noHorizontalScroll(page);
      for (const control of [later(page), backUp(page)]) {
        await expect(control).toBeVisible();
        await expect(control).toBeInViewport({ ratio: 1 });
      }
      // Above the books, not over them.
      const box = (await banner(page).boundingBox())!;
      expect(await top(cards(page).first())).toBeGreaterThanOrEqual(box.y + box.height);
    });

    test('every tab, the grid and selection keep it, and the books stay put', async ({ page }) => {
      await openDue(page);
      for (const tab of ['In progress', 'For later', 'Unfinished', 'Finished']) {
        await page.getByRole('tab', { name: tab, exact: true }).click();
        await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute(
          'aria-selected',
          'true',
        );
        await expect(banner(page)).toBeVisible();
        await noHorizontalScroll(page);
      }

      const first = cards(page).filter({ hasText: 'Alpha' });
      const before = await top(first);
      await page
        .locator('[data-book-link]')
        .first()
        .click({ modifiers: ['Control'] });
      await expect(page.getByTestId('selection-count')).toContainText('1 selected');
      await expect(banner(page)).toBeVisible();
      expect(await top(first)).toBe(before);
      await noHorizontalScroll(page);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('selection-count')).toHaveCount(0);

      await page.goto('/display');
      await page.getByRole('radio', { name: 'Grid', exact: true }).check();
      await page.getByRole('button', { name: 'Back' }).click();
      await expect(collection(page)).toBeVisible();
      await expect(banner(page)).toBeVisible();
      await noHorizontalScroll(page);
    });

    test('"Later" by keyboard: the banner goes, the focus stays on the list tab', async ({
      page,
    }) => {
      await openDue(page);
      await tabTo(page, later(page));
      await expect(later(page)).toHaveCSS('outline-style', 'solid');
      await tabTo(page, backUp(page));
      await expect(backUp(page)).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Enter');
      await expect(banner(page)).toHaveCount(0);
      await expect(page.getByRole('tab', { name: 'Finished', exact: true })).toBeFocused();
      expect(await quietUntil(page)).toBeGreaterThan(Date.now() + 6 * 86_400_000);
      await page.reload();
      await expect(cards(page).first()).toBeVisible();
      await expect(banner(page)).toHaveCount(0);
    });

    test('"Back up now" opens the backup screen; after a backup the banner is gone', async ({
      page,
    }) => {
      await openDue(page);
      await backUp(page).click();
      const screen = page.getByTestId('route-settings-backup');
      await expect(screen).toBeVisible();
      await screen.getByRole('button', { name: /^Create local backup/ }).click();
      await expect(page.getByTestId('backup-report')).toContainText('Backup file created');
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download', exact: true }).click();
      await download;
      await expect.poll(() => quietUntil(page)).toBeGreaterThan(Date.now() + 29 * 86_400_000);
      await page.goBack();
      await expect(cards(page).first()).toBeVisible();
      await expect(banner(page)).toHaveCount(0);
    });

    test('the switch on the backup screen turns it off and on', async ({ page }) => {
      await openDue(page);
      await backUp(page).click();
      const remind = page.getByRole('switch', { name: 'Remind me to back up' });
      await remind.click();
      await expect(remind).not.toBeChecked();
      await page.goBack();
      await expect(cards(page).first()).toBeVisible();
      await expect(banner(page)).toHaveCount(0);
      await page.goto('/settings/backup');
      await remind.click();
      await expect(remind).toBeChecked();
      await page.goto('/');
      await expect(cards(page).first()).toBeVisible();
      await expect(banner(page)).toBeVisible();
    });

    test('an empty library has none', async ({ page }) => {
      await openDue(page);
      await restoreLibrary(page, []);
      await expect(bookCount(page)).toHaveText('0 books');
      await page.reload();
      await expect(bookCount(page)).toHaveText('0 books');
      await expect(banner(page)).toHaveCount(0);
    });

    test('a long list: Back returns to the book, and the keyboard reaches both ends', async ({
      page,
    }) => {
      await openDue(page, MANY);
      // The list is sorted newest first here: Book 200 is at the top, Book 001 at the end.
      const link = (id: number) => page.locator(`[data-book-link="${id}"]`);
      await page.evaluate(() => window.scrollTo(0, 7000));
      await expect(link(200)).toHaveCount(0);
      const middle = page.locator('[data-book-link]').nth(6);
      const id = Number(await middle.getAttribute('data-book-link'));
      await link(id).click();
      await expect(page).toHaveURL(new RegExp(`/book/${id}$`));
      await page.goBack();
      await expect(link(id)).toBeFocused();
      await expect(link(id)).toBeInViewport();
      await expect(banner(page)).toHaveCount(1);
      expect(await cards(page).count()).toBeLessThan(50); // still virtualized

      const bothEnds = async () => {
        await page.keyboard.press('End');
        await expect(link(1)).toBeFocused();
        await expect(link(1)).toBeInViewport();
        await page.keyboard.press('Home');
        await expect(link(200)).toBeFocused();
        await expect(link(200)).toBeInViewport();
      };
      await bothEnds();
      // Without the banner the list starts higher: still right.
      await later(page).click();
      await expect(banner(page)).toHaveCount(0);
      await link(200).focus();
      await bothEnds();
    });
  });
}

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('both buttons answer to taps', async ({ page }) => {
    await openDue(page);
    await backUp(page).tap();
    await expect(page.getByTestId('route-settings-backup')).toBeVisible();
    await page.goBack();
    await later(page).tap();
    await expect(banner(page)).toHaveCount(0);
  });
});

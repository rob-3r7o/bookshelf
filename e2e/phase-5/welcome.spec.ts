// P5B-6: the welcome screen of a new user, on a phone and a desktop, mostly with the keyboard.
import { paths } from '../../src/ui/app-shell/routes';
import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary } from '../helpers/library';

test.use({ showWelcome: true });

const VIEWPORTS = [
  { name: 'phone 360x640', width: 360, height: 640, hasTouch: true },
  { name: 'desktop 1440x900', width: 1440, height: 900, hasTouch: false },
] as const;

const IMPORTS = [
  'Import Openreads CSV',
  'Import Goodreads CSV',
  'Import BookWyrm CSV',
  'Import StoryGraph CSV',
];
const CHOICES = ['Restore backup', ...IMPORTS];
const KEY = 'bookshelf:pref:v1:WelcomeBloc';

const welcome = (page: Page) => page.getByTestId('route-welcome');
const choice = (page: Page, name: string) => welcome(page).getByRole('button', { name });
const start = (page: Page) => choice(page, 'Go to the app');
const firstList = (page: Page) => page.getByRole('tab', { name: 'Finished', exact: true });
const onBackup = (page: Page, name: string) =>
  page.getByTestId('route-settings-backup').getByRole('button', { name: new RegExp(`^${name}`) });
const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);
const path = (page: Page) => new URL(page.url()).pathname;

/** Notes every screen that was ever drawn, however briefly. */
const watchScreens = (page: Page) =>
  page.addInitScript(() => {
    const seen = new Set<string>();
    Object.assign(window, { __seen: seen });
    new MutationObserver(() => {
      if (document.querySelector('[role="tablist"]')) seen.add('home');
      if (document.querySelector('[data-testid="route-welcome"]')) seen.add('welcome');
    }).observe(document, { childList: true, subtree: true });
  });
const seen = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { __seen: Set<string> }).__seen]);

/** Tab until the button has the focus. */
async function tabTo(page: Page, button: Locator) {
  for (let i = 0; i < 20; i++) {
    if (await button.evaluate((node) => node === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(button).toBeFocused();
}

for (const viewport of VIEWPORTS) {
  test.describe(viewport.name, () => {
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: viewport.hasTouch,
    });

    test('a new user gets the welcome, never Home first, and can start by keyboard', async ({
      page,
    }) => {
      await watchScreens(page);
      await page.goto('/');
      await expect(
        page.getByRole('heading', { name: 'Welcome to Bookshelf', level: 1 }),
      ).toBeVisible();
      expect(await seen(page)).toEqual(['welcome']);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
      // The choices show without scrolling, also on a phone.
      await expect(choice(page, 'Restore backup')).toBeInViewport({ ratio: 1 });
      expect(await stored(page)).toBeNull();

      // Still there after a reload: only a choice dismisses it.
      await page.reload();
      await tabTo(page, start(page));
      await expect(start(page)).toBeInViewport();
      await page.keyboard.press('Enter');
      await expect(welcome(page)).toHaveCount(0);
      await expect(firstList(page)).toBeFocused();
      expect(await stored(page)).toBe('{"show_welcome_screen":false}');
      await page.reload();
      await expect(firstList(page)).toBeVisible();
      expect(await seen(page)).toEqual(['home']);
    });

    for (const name of CHOICES) {
      test(`${name}: that button has the focus on the backup page`, async ({ page }) => {
        // Listening from the start: Playwright can miss a picker that opens just after it is asked.
        const chooser = new Promise((resolve) => page.once('filechooser', resolve));
        await watchScreens(page);
        await page.goto('/');
        await tabTo(page, choice(page, name));
        await page.keyboard.press('Enter');
        await expect(onBackup(page, name)).toBeFocused();
        await expect(onBackup(page, name)).toBeInViewport({ ratio: 1 });
        await expect(onBackup(page, name)).toHaveClass(/Mui-focusVisible/);
        expect(path(page)).toBe(paths.settingsBackup);
        expect(await seen(page)).toEqual(['welcome']);
        expect(await stored(page)).toBe('{"show_welcome_screen":false}');
        // One more key press opens the file picker.
        await page.keyboard.press('Enter');
        await chooser;
        // Back is Home, not the welcome again.
        await page.goBack();
        await expect(firstList(page)).toBeVisible();
        await expect(welcome(page)).toHaveCount(0);
      });
    }

    test('a pointer works too', async ({ page }) => {
      await page.goto('/');
      const restore = choice(page, 'Restore backup');
      if (viewport.hasTouch) await restore.tap();
      else await restore.click();
      await expect(onBackup(page, 'Restore backup')).toBeFocused();
    });

    test('other addresses open as always, and leaving does not dismiss it', async ({ page }) => {
      await page.goto(paths.settings);
      await expect(page.getByTestId('route-settings')).toBeVisible();
      await expect(welcome(page)).toHaveCount(0);
      await page.goto('/');
      if (viewport.width < 600) {
        await page.getByRole('button', { name: 'More actions' }).click();
        await page.getByRole('menuitem', { name: 'Settings' }).click();
      } else await page.getByRole('link', { name: 'Settings' }).click();
      await expect(page.getByTestId('route-settings')).toBeVisible();
      expect(await stored(page)).toBeNull();
      await page.goBack();
      await expect(welcome(page)).toBeVisible();
    });
  });
}

for (const [name, deleted] of [
  ['books', false],
  ['only books in the trash', true],
] as const) {
  test(`someone with ${name} never sees it`, async ({ page }) => {
    await restoreLibrary(page, [{ id: 1, title: 'Alpha', status: 0, deleted }]);
    // Books that arrive while the welcome is up take it away.
    await expect(firstList(page)).toBeVisible();
    // As after an update of the app: books, and nothing stored about a welcome.
    await page.evaluate((key) => localStorage.removeItem(key), KEY);
    await watchScreens(page);
    await page.goto('/');
    await expect(firstList(page)).toBeVisible();
    await expect(page.getByTestId('book-count')).toHaveText(deleted ? '0 books' : '1 books');
    expect(await seen(page)).toEqual(['home']);
    expect(await stored(page)).toBe('{"show_welcome_screen":false}');
  });
}

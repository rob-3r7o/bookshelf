// "Back" as in an app: from a section to Books, from Books out of the app.
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary } from '../helpers/library';
import { startSelecting } from '../helpers/select';

const LIBRARY = Array.from({ length: 40 }, (_, i) => ({
  id: i + 1,
  title: `B${i + 1}`,
  status: 0,
}));
const go = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('link', { name, exact: true }).click();
const at = (page: Page, path: string) =>
  expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe(path);
const entry = (page: Page) => page.evaluate(() => (window.history.state as { idx: number }).idx);
const cards = (page: Page) => page.getByTestId('book-card');

for (const [name, width] of [
  ['phone', 390],
  ['desktop', 1280],
] as const)
  test.describe(name, () => {
    test.use({ viewport: { width, height: 800 } });

    // In a tab of its own whose history begins with the app, as when it is opened from its icon.
    test.beforeEach(async ({ page }) => {
      await restoreLibrary(page, LIBRARY);
      await page.goto('about:blank');
      await page.goto('/');
      await expect(cards(page).first()).toBeVisible();
    });

    test('Back goes from any section to Books, and then out of the app', async ({ page }) => {
      for (const section of ['Discover', 'Books', 'Discover', 'Statistics', 'Discover'])
        await go(page, section);
      await at(page, '/discover');
      await expect.poll(() => entry(page)).toBe(1);
      await page.goBack();
      await at(page, '/');
      await expect(cards(page).first()).toBeVisible();
      await page.goBack();
      expect(page.url()).toBe('about:blank');
    });

    test('Books are where they were left, on their list; pressed twice it stays', async ({
      page,
    }) => {
      await page.evaluate(() => window.scrollTo(0, 900));
      await page.waitForTimeout(100);
      await go(page, 'Statistics');
      await at(page, '/statistics');
      await page
        .getByRole('navigation')
        .getByRole('link', { name: 'Books', exact: true })
        .evaluate((link: HTMLElement) => {
          link.click();
          link.click();
        });
      await at(page, '/');
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(700);
      expect(await entry(page)).toBe(0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole('tab', { name: /For later/ }).click();
      await go(page, 'Discover');
      await at(page, '/discover');
      await page.reload(); // What the first page was is still known.
      await go(page, 'Books');
      await at(page, '/?list=for-later');
      expect(await entry(page)).toBe(0);
    });
  });

test('from a page deeper down too, and not past a form with changes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await restoreLibrary(page, LIBRARY);
  await page.goto('/');
  await go(page, 'Trash');
  await go(page, 'Settings');
  await page.getByRole('link', { name: /Appearance/ }).click();
  await at(page, '/settings/appearance');
  await go(page, 'Statistics');
  await at(page, '/statistics');
  expect(await entry(page)).toBe(1);
  await page.goBack();
  await at(page, '/');

  await cards(page).first().getByRole('link').first().click();
  await page
    .getByRole('link', { name: /Edit/ })
    .or(page.getByRole('button', { name: /Edit/ }))
    .first()
    .click();
  await expect(page).toHaveURL(/\/edit$/);
  const form = page.url();
  await page.getByRole('textbox', { name: 'Title', exact: false }).first().fill('Changed');
  await go(page, 'Statistics');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button').first().click();
  await expect(dialog).toHaveCount(0);
  if (page.url() === form) {
    await go(page, 'Statistics');
    await dialog.getByRole('button').last().click();
  }
  await at(page, '/statistics');
  expect(await entry(page)).toBe(1);
  await page.goBack();
  await at(page, '/');
});

test('opened with Discover, that is the bottom; elsewhere, Books take its place', async ({
  page,
}) => {
  await restoreLibrary(page, LIBRARY);
  await page.goto('/discover');
  await go(page, 'Books');
  await go(page, 'Statistics');
  await at(page, '/statistics');
  await page.goBack();
  await at(page, '/discover');
  await page.goto('/statistics');
  await go(page, 'Books');
  await at(page, '/');
  await expect(cards(page).first()).toBeVisible();
});

test('opened at Settings, Books come to lie under the next section', async ({ page }) => {
  await restoreLibrary(page, LIBRARY);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/settings');
  await go(page, 'Statistics');
  await at(page, '/statistics');
  await expect.poll(() => entry(page)).toBe(1);
  await page.goBack();
  await at(page, '/');
  await expect(cards(page).first()).toBeVisible();
});

test('a browser that lost the pages before still goes there, and nothing comes after', async ({
  page,
}) => {
  await restoreLibrary(page, LIBRARY);
  await page.goto('/');
  await go(page, 'Discover');
  await at(page, '/discover');
  // As after a restored session: the entry says there are others, and there are none.
  await page.evaluate(() => {
    history.go = () => undefined;
  });
  await go(page, 'Books');
  await at(page, '/');
  await expect(cards(page).first()).toBeVisible();
  await page.getByRole('link', { name: 'Search in your books' }).click();
  await at(page, '/search');
  await page.waitForTimeout(1200);
  await at(page, '/search');
});

test('from choosing books to a section, and Back: Books, with nothing chosen', async ({ page }) => {
  await restoreLibrary(page, LIBRARY);
  await page.goto('/');
  await startSelecting(page);
  await cards(page).first().click();
  await go(page, 'Statistics');
  await at(page, '/statistics');
  await expect.poll(() => entry(page)).toBe(1);
  await page.goBack();
  await at(page, '/');
  await expect(cards(page).first()).toBeVisible();
  await expect(page.getByTestId('selection-count')).toHaveCount(0);
});

test('what is pressed while Back does not come counts, and stays', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await restoreLibrary(page, LIBRARY);
  await page.goto('/');
  await go(page, 'Settings');
  await page.getByRole('link', { name: /Appearance/ }).click();
  await at(page, '/settings/appearance');
  await page.evaluate(() => {
    history.go = () => undefined;
  });
  await go(page, 'Statistics'); // One back, which does not come, and then Statistics.
  await page.keyboard.press('/');
  await at(page, '/search');
  await page.waitForTimeout(1300);
  await at(page, '/search');
});

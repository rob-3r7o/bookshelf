// P5A-2: the stored theme is applied before the first paint and everywhere outside MUI.
import { expect, test, type Page } from '../fixtures';

const KEY = 'bookshelf:pref:v1:ThemeBloc';
const store = (page: Page, prefs: object) =>
  page.addInitScript(
    ([key, value]) => localStorage.setItem(key!, value!),
    [KEY, JSON.stringify(prefs)],
  );
const htmlBackground = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
const bodyBackground = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

for (const [name, system, prefs, colour] of [
  ['dark on a light system', 'light', { theme_state: 2 }, 'rgb(20, 18, 24)'],
  ['AMOLED on a light system', 'light', { theme_state: 2, amoled_dark: true }, 'rgb(0, 0, 0)'],
  ['light on a dark system', 'dark', { theme_state: 1 }, 'rgb(254, 247, 255)'],
] as const) {
  test(`${name}: right colour before the app's code arrives, and after`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: system });
    await store(page, prefs);
    // MUI's own key must not win over ours.
    await page.addInitScript(() => localStorage.setItem('mui-mode', 'system'));
    const release = await holdScripts(page);
    await page.goto('/', { waitUntil: 'commit' });
    await expect.poll(() => htmlBackground(page)).toBe(colour);
    await expect(page.locator('#root')).toBeEmpty();
    release();
    await expect(page.getByRole('navigation')).toBeVisible();
    expect(await htmlBackground(page)).toBe(colour);
    expect(await bodyBackground(page)).toBe(colour);
  });
}

test('follows a live change of the system scheme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/statistics');
  await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'dark');
  await expect.poll(() => bodyBackground(page)).toBe('rgb(20, 18, 24)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#141218');
});

for (const [system, state, paper] of [
  ['light', 2, '#ba8ee8'],
  ['dark', 1, '#8251b5'],
] as const) {
  test(`charts use the app's scheme, not the system's ${system}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: system });
    await store(page, { theme_state: state });
    await page.goto('/#/dev/monthly-charts');
    const chart = page.locator('.monthly-chart').first();
    await expect(chart).toBeVisible();
    expect(
      await chart.evaluate((e) => getComputedStyle(e).getPropertyValue('--chart-paper').trim()),
    ).toBe(paper);
  });
}

/** Holds the app's code back until the returned function is called. */
async function holdScripts(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/assets\/.*\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  return () => release();
}

for (const screen of ['db-in-use', 'db-unavailable'] as const) {
  test(`the ${screen} screen is black from the start in AMOLED`, async ({ page, context }) => {
    const target = screen === 'db-in-use' ? await context.newPage() : page;
    if (screen === 'db-in-use') {
      await page.goto('/');
      await expect(page.getByRole('navigation')).toBeVisible();
    } else {
      await target.addInitScript(() => {
        Object.defineProperty(StorageManager.prototype, 'getDirectory', { value: undefined });
      });
    }
    await target.emulateMedia({ colorScheme: 'light' });
    await store(target, { theme_state: 2, amoled_dark: true });
    const release = await holdScripts(target);
    await target.goto('/', { waitUntil: 'commit' });
    await expect.poll(() => htmlBackground(target)).toBe('rgb(0, 0, 0)');
    release();
    await expect(target.getByTestId(screen)).toBeVisible();
    expect(await htmlBackground(target)).toBe('rgb(0, 0, 0)');
    expect(await bodyBackground(target)).toBe('rgb(0, 0, 0)');
  });
}

for (const [width, height, nav] of [
  [390, 844, 'nav-bottom'],
  [800, 900, 'nav-rail'],
  [1440, 900, 'nav-drawer'],
] as const) {
  test(`AMOLED at ${width} px: black bars, but sheets stay visible`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await store(page, { theme_state: 2, amoled_dark: true });
    await page.goto('/');
    const colour = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((e) => getComputedStyle(e).backgroundColor);
    const navigation = nav === 'nav-bottom' ? '.MuiBottomNavigation-root' : '.MuiDrawer-paper';
    await expect(page.getByTestId(nav)).toBeVisible();
    expect(await colour(`[data-testid="${nav}"] ${navigation}`)).toBe('rgb(0, 0, 0)');
    expect(await colour('.MuiAppBar-root')).toBe('rgb(0, 0, 0)');
    if (nav === 'nav-bottom') await page.getByRole('button', { name: 'More' }).click();
    else await page.getByRole('button', { name: 'Sort / filter' }).click();
    const sheet = page
      .locator('.MuiDrawer-paper, .MuiDialog-paper, .MuiPopover-paper')
      .filter({ hasText: nav === 'nav-bottom' ? 'Sort / filter' : 'Sort by' });
    await expect(sheet).toBeVisible();
    expect(await sheet.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(
      'rgb(33, 31, 38)',
    );
  });
}

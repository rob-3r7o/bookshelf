import { unzipSync, zipSync } from 'fflate';
import { expect, test, type Page, type Locator } from '../fixtures';
import { backupOf, restoreLibrary } from '../helpers/library';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
});

async function tabTo(page: Page, target: Locator, reverse = false) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 35; i++) {
    if (await target.evaluate((el) => document.activeElement === el)) return;
    await page.keyboard.press(reverse ? 'Shift+Tab' : 'Tab');
  }
  await expect(target).toBeFocused();
}

async function choose(page: Page, name: string, key: string, expected: string) {
  const control = page.getByRole('combobox', { name, exact: true });
  await tabTo(page, control);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { selected: true })).toBeFocused();
  await page.keyboard.press(key);
  await expect(page.getByRole('option', { name: expected, exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(control).toBeFocused();
  await expect(control).toHaveText(expected);
}

for (const viewport of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`year summary ${viewport.width}px`, () => {
    test.use({ viewport });
    test('direct route, keyboard options, preview and navigation', async ({ page }) => {
      await restoreLibrary(page, [
        {
          id: 1,
          title: 'Synthetic long title '.repeat(12),
          status: 0,
          finishYear: 2026,
          pages: 120,
        },
      ]);
      await page.goto('/statistics?year=2026');
      const entry = page.getByRole('link', { name: 'Share your year in books' });
      await tabTo(page, entry);
      await page.keyboard.press('Enter');
      const poster = page.getByRole('figure', { name: 'Year summary poster preview' });
      await expect(poster).toBeVisible();
      const geometry = await poster.evaluate((el) => {
        const inner = el.firstElementChild!;
        return [
          el.getBoundingClientRect().width,
          el.getBoundingClientRect().height,
          // Laid out at 360 wide, then scaled to the preview.
          inner.getBoundingClientRect().width,
          parseFloat(getComputedStyle(inner).paddingLeft),
          parseFloat(getComputedStyle(inner.firstElementChild!.firstElementChild!).fontSize),
        ] as const;
      });
      const [width, height, scaled, padding, titleSize] = geometry;
      expect(Math.abs(height - (width * 640) / 360)).toBeLessThan(1);
      expect(Math.abs(scaled - width)).toBeLessThan(1);
      expect([padding, titleSize]).toEqual([20, 22]);
      await expect(page.getByRole('listitem').filter({ hasText: 'Author 1' })).toContainText(
        'January 9, 2026',
      );
      const appColors = () =>
        page.evaluate(() => [
          getComputedStyle(document.body).backgroundColor,
          getComputedStyle(document.body).color,
        ]);
      const original = await appColors();
      const customize = page.getByRole('button', { name: 'Customize' });
      await tabTo(page, customize);
      await page.keyboard.press('Enter');
      await choose(page, 'Rating', 'ArrowDown', '0.5+');
      await choose(page, 'Sort by', 'ArrowDown', 'Rating');
      await choose(page, 'Sort direction', 'Home', 'Oldest or lowest first');
      await choose(page, 'Poster theme', 'End', 'Light mode');
      await expect(poster).toHaveCSS('color', 'rgb(23, 23, 23)');
      expect(await appColors()).toEqual(original);
      const covers = page.getByRole('checkbox', { name: 'Show only books with covers' });
      await tabTo(page, covers);
      await page.keyboard.press('Space');
      await expect(covers).toBeChecked();
      await expect(page).toHaveURL(/covers=1/);
      await expect(page.getByText('No books with covers match these options.')).toBeVisible();
      const url = page.url();
      await page.reload();
      await expect(page.getByText('Matching readings: 0')).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/statistics\?year=2026/);
      await page.goForward();
      await expect(page).toHaveURL(url);
      await expect(poster).toHaveCSS('color', 'rgb(23, 23, 23)');
      await tabTo(page, customize);
      await page.keyboard.press('Enter');
      await expect(covers).toBeChecked();
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
          ),
        )
        .toBe(true);
      await tabTo(page, page.getByRole('button', { name: 'Reset options' }));
      await page.keyboard.press('Enter');
      await expect(page.getByText('Matching readings: 1')).toBeVisible();
      await tabTo(page, page.getByRole('button', { name: 'Back', exact: true }), true);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/statistics\?year=2026/);
      await page.goForward();
      await expect(page.getByTestId('summary-poster')).toBeVisible();
    });
    test('invalid year recovers', async ({ page }) => {
      await restoreLibrary(page, []);
      await page.goto('/statistics/year/not-a-year');
      await expect(page.getByText(/This year is unavailable/)).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
          ),
        )
        .toBe(true);
    });
  });
}

test('restore removes a year and replaces the mounted preview', async ({ page }) => {
  await restoreLibrary(page, [{ id: 1, title: 'Before restore', status: 0, finishYear: 2035 }]);
  await page.goto('/statistics/year/2035');
  await expect(page.getByText('Matching readings: 1')).toBeVisible();
  await page.evaluate(([name, base64]) => window.__bookshelf!.restoreFileBase64(name, base64), [
    'summary-restored.backup',
    backupOf([{ id: 2, title: 'After restore', status: 0, finishYear: 2026 }]).toString('base64'),
  ] as const);
  await expect(page.getByText(/This year is unavailable/)).toBeVisible();
  await expect(page.getByTestId('summary-poster')).toHaveCount(0);
});

test('preview theme and long text fit at 200 percent zoom', async ({ page }) => {
  await restoreLibrary(page, [
    { id: 1, title: 'A very long synthetic title '.repeat(20), status: 0, finishYear: 2026 },
  ]);
  await page.setViewportSize({ width: 720, height: 1480 });
  await page.goto('/statistics/year/2026?theme=light');
  await page.evaluate(() => {
    document.documentElement.style.zoom = '2';
  });
  await expect(page.getByTestId('summary-poster')).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    )
    .toBe(true);
});

test('targets and theme remain independent of filtering', async ({ page }) => {
  await restoreLibrary(
    page,
    [1, 2, 3].map((id) => ({
      id,
      title: `Synthetic ${id}`,
      status: 0,
      finishYear: 2026,
      pages: 100,
    })),
  );
  await page.goto('/statistics/year/2026?theme=light&pagesGoal=1');
  const poster = page.getByTestId('summary-poster');
  await expect(poster).toContainText('Finished books: 3 / 3');
  await expect(poster).toContainText('Finished pages: 300');
  await page.getByRole('button', { name: 'Customize' }).click();
  const covers = page.getByRole('checkbox', { name: 'Show only books with covers' });
  await covers.check();
  await expect(covers).toBeChecked();
  await expect(page).toHaveURL(/covers=1/);
  await expect(page.getByText('Matching readings: 0')).toBeVisible();
  await expect(poster).toContainText('Finished books: 3 / 3');
  await expect(poster).toContainText('🏆');
});

test('mounted summary follows a book edit and trash event', async ({ page }) => {
  await restoreLibrary(page, [
    { id: 1, title: 'Before edit', status: 0, finishYear: 2026, pages: 120 },
  ]);
  await page.goto('/statistics/year/2026');
  await expect(page.getByTestId('summary-poster')).toContainText('Finished pages: 120');
  await page.evaluate(async () => {
    await window.__bookshelf!.db.exec(
      "UPDATE booksTable SET title = 'After edit', pages = 500 WHERE id = 1",
    );
    window.__bookshelf!.library.events.emit({ kind: 'books', ids: [1] });
  });
  await expect(page.getByTestId('summary-poster')).toContainText('Finished pages: 500');
  await expect(page.getByRole('link', { name: 'After edit' })).toBeVisible();
  await page.evaluate(async () => {
    await window.__bookshelf!.db.exec('UPDATE booksTable SET deleted = 1 WHERE id = 1');
    window.__bookshelf!.library.events.emit({ kind: 'books', ids: [1] });
  });
  await expect(page.getByText('Matching readings: 0')).toBeVisible();
  await expect(page.getByTestId('summary-poster')).toContainText('Finished pages: 0');
});

test('mounted summary follows a goal edit', async ({ page }) => {
  await restoreLibrary(page, [{ id: 1, title: 'Goal book', status: 0, finishYear: 2026 }]);
  await page.goto('/statistics/year/2026');
  await expect(page.getByTestId('summary-poster')).toContainText('Finished books: 1 / 3');
  await page.evaluate(() => window.__bookshelf!.challenges.change(2026, 1, 500));
  await expect(page.getByTestId('summary-poster')).toContainText('Finished books: 1 / 1');
  await expect(page.getByTestId('summary-poster')).toContainText('🏆');
});

test('a corrupt local JPEG keeps its title beside a decoded cover in covers-only mode', async ({
  page,
}) => {
  await restoreLibrary(page, []);
  const files = unzipSync(
    backupOf([
      { id: 1, title: 'Broken image', status: 0, finishYear: 2026, cover: 1 },
      { id: 2, title: 'Local cover', status: 0, finishYear: 2026, cover: 2 },
    ]),
  );
  files['1.jpg'] = new Uint8Array([0xff, 0xd8, 0xff]);
  await page.evaluate(
    (base64) => window.__bookshelf!.restoreFileBase64('summary.backup', base64),
    Buffer.from(zipSync(files)).toString('base64'),
  );
  await page.goto('/statistics/year/2026?covers=1');
  const poster = page.getByRole('figure');
  await expect(poster.getByRole('img', { name: 'Local cover' })).toBeVisible();
  await expect(poster.getByText('Broken image')).toBeVisible();
  await expect(page.getByText('Poster tiles: 2 of 2 matching readings')).toBeVisible();
  await expect(page.getByText('Preparing poster image')).toHaveCount(0);
});

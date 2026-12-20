import { expect, test, type Page } from '../fixtures';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
});

async function fits(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll('.monthly-chart, table, th, td'),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
    )
    .toBe(true);
}

for (const viewport of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`monthly chart at ${viewport.width}px`, () => {
    test.use({ viewport, reducedMotion: 'reduce' });
    for (const fixture of ['books', 'negative', 'cancel', 'large', 'empty'] as const) {
      test(`${fixture} — keyboard, stack geometry and monthly table`, async ({ page }) => {
        await page.emulateMedia({
          colorScheme: fixture === 'cancel' || fixture === 'large' ? 'dark' : 'light',
        });
        await page.goto('/?fixture=' + fixture + '#/dev/monthly-charts');
        const books = fixture === 'books';
        const title = books ? 'Finished books by month' : 'Finished pages by month';
        const chart = page.getByRole('img', { name: new RegExp(title + '.*arrow keys', 'i') });
        const zero = chart.locator('.monthly-chart-zero');
        await expect(zero).toHaveCount(1);
        await expect(page.getByRole('heading', { name: title })).toBeVisible();
        await fits(page);
        await page.keyboard.press('Tab');
        await expect(chart).toBeFocused();
        const paper = books ? 3 : fixture === 'large' ? 123456789 : fixture === 'cancel' ? 100 : 0;
        const ebook = books ? 3 : fixture === 'negative' || fixture === 'cancel' ? -100 : 0;
        const audio = books ? 4 : 0;
        const total = paper + ebook + audio;
        const selection = page.locator('.monthly-chart-selection');
        await expect(selection).toHaveText(
          `January: Paper books ${paper}, E-books ${ebook}, Audiobooks ${audio}, total ${total}.`,
        );
        const legend = page.getByRole('list', { name: 'Format' });
        await expect(legend.getByRole('listitem')).toHaveText([
          'Audiobooks: ' + audio,
          'E-books: ' + ebook,
          'Paper books: ' + (fixture === 'large' ? 12 * paper + 66 : paper),
        ]);
        if (ebook < 0) {
          const baseline = await zero.evaluate((el) => el.getBoundingClientRect().top);
          const negative = (await chart.locator('path.monthly-chart-ebook').boundingBox())!;
          expect(Math.abs(negative.y - baseline)).toBeLessThanOrEqual(1.5);
          expect(negative.height).toBeGreaterThan(0);
          if (paper) {
            const positive = (await chart.locator('path.monthly-chart-paper').boundingBox())!;
            expect(Math.abs(positive.y + positive.height - baseline)).toBeLessThanOrEqual(1.5);
            expect(positive.y).toBeLessThan(baseline);
          }
          await expect(chart.locator('.monthly-chart-value')).toHaveText([String(total)]);
        }
        if (fixture === 'empty')
          await expect(page.getByText(/Monthly page totals are zero/)).toBeVisible();
        if (fixture === 'large') {
          const labels = chart.locator('.monthly-chart-value');
          await expect(labels.first()).toHaveText('123456789');
          await expect
            .poll(() =>
              labels.evaluateAll((nodes) => {
                const svg = nodes[0]?.closest('svg')?.getBoundingClientRect();
                if (!svg) return false;
                let right = svg.left;
                return nodes.every((node) => {
                  const rect = node.getBoundingClientRect();
                  const fits =
                    rect.left >= right &&
                    rect.right <= svg.right &&
                    rect.top >= svg.top &&
                    rect.bottom <= svg.bottom;
                  right = rect.right;
                  return fits;
                });
              }),
            )
            .toBe(true);
          if (viewport.width < 400) expect(await labels.count()).toBeLessThan(12);
        }
        await page.keyboard.press('ArrowRight');
        await expect(selection).toContainText(
          'February: Paper books ' + (fixture === 'large' ? 123456790 : 0),
        );
        await page.keyboard.press('End');
        await expect(selection).toContainText('December:');
        await page.keyboard.press('Tab');
        const toggle = page.getByRole('button', { name: 'Show monthly data table' });
        await expect(toggle).toBeFocused();
        await page.keyboard.press('Enter');
        const table = page.getByRole('table', { name: title });
        await expect(table.getByRole('columnheader')).toHaveText([
          'Month',
          'Paper books',
          'E-books',
          'Audiobooks',
          'Total',
        ]);
        await expect(table.getByRole('rowheader')).toHaveCount(12);
        await expect(table.locator('tbody tr').first().getByRole('cell')).toHaveText(
          [paper, ebook, audio, total].map(String),
        );
        if (fixture === 'large')
          await expect(table.locator('tbody tr').last()).toContainText('123456800');
        await fits(page);
        await page.keyboard.press('Enter');
        await expect(table).toBeHidden();
        await expect(toggle).toBeFocused();
      });
    }
  });
}

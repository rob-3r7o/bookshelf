// The rows of the grid displays never lie over each other, whatever shape the covers have. Before, a
// cover taller than 2:3 stretched its row over the next one (found by the owner, 2026-12-30).
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary } from '../helpers/library';

async function picture(page: Page, width: number, height: number): Promise<Buffer> {
  const data = await page.evaluate(
    ([width, height]) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d')!.fillRect(0, 0, width, height);
      return canvas.toDataURL('image/jpeg').split(',')[1]!;
    },
    [width, height] as const,
  );
  return Buffer.from(data, 'base64');
}

for (const [width, height] of [
  [360, 740],
  [390, 844],
  [1440, 900],
] as const)
  for (const [name, display] of [
    ['grid', { display_state: 'grid' }],
    ['detailed grid', { display_state: 'grid_detailed', show_title_over_cover: false }],
    [
      'detailed grid, title over the cover',
      { display_state: 'grid_detailed', show_title_over_cover: true },
    ],
  ] as const)
    test(`${name}, ${width}x${height}: 8 pixels between the rows, also with tall covers`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const shapes = [
        await picture(page, 300, 700),
        await picture(page, 300, 510),
        await picture(page, 500, 500),
      ];
      await restoreLibrary(
        page,
        Array.from({ length: 30 }, (_, i) => ({
          id: i + 1,
          title: `Book ${i + 1}`,
          status: 0,
          ...(i % 4 < 3 && { picture: shapes[i % 4] }),
        })),
      );
      await page.evaluate(
        (kept) => localStorage.setItem('bookshelf:pref:v1:DisplayCubit', JSON.stringify(kept)),
        display,
      );
      await page.goto('/');
      const cards = page.getByTestId('book-card');
      await expect(cards.nth(8)).toBeVisible();
      await expect(page.locator('[data-testid="book-cover"][data-loaded="false"]')).toHaveCount(0);
      const boxes = await cards.evaluateAll((all) =>
        all.map((card) => {
          const { top, bottom, left } = card.getBoundingClientRect();
          return { top, bottom, left };
        }),
      );
      const firsts = boxes.filter(({ left }) => left === boxes[0]!.left);
      expect(firsts.length).toBeGreaterThan(1);
      for (const [i, next] of firsts.slice(1).entries())
        for (const { bottom } of boxes.filter(({ top }) => top === firsts[i]!.top))
          expect(Math.abs(next.top - bottom - 8)).toBeLessThan(1);
    });

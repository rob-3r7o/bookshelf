// P9-5: the authors and tags read most, pages per day, months and days in a row.
import { expect, test } from '../fixtures';
import { fontIsThere, useFont, WIDE_FONT } from '../helpers/font';
import { useLanguage } from '../helpers/language';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const finished = (id: number, day: string, extra: Partial<BookSpec> = {}): BookSpec => ({
  id,
  title: `Book ${id}`,
  status: 0,
  pages: 90,
  ...extra,
  extra: { readings: `${day.slice(0, 8)}01T00:00:00.000|${day}T00:00:00.000|` },
});
const BOOKS: BookSpec[] = [
  finished(1, '2020-01-09', { author: 'Marta Ferreira', tags: ['essays'] }),
  finished(2, '2020-02-09', { author: 'Marta Ferreira', tags: ['essays', 'sea'] }),
  finished(3, '2020-03-09', { author: 'Ivo Lindqvist', tags: ['essays'] }),
  finished(4, '2019-07-09', { author: 'Ivo Lindqvist' }),
  {
    id: 5,
    title: 'Going on',
    status: 1,
    extra: { bs_progress: '2020-05-01|5;2020-05-02|10;2020-05-03|15' },
  },
];

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
]) {
  test(`${viewport.width}x${viewport.height}: the new cards, for all years and for one`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await restoreLibrary(page, BOOKS);
    await page.goto('/statistics');
    await expect(page.getByTestId('top-author').getByRole('listitem')).toHaveText([
      'Ivo Lindqvist2',
      'Marta Ferreira2',
    ]);
    await expect(page.getByTestId('top-tag').getByRole('listitem')).toHaveText(['essays3']);
    await expect(page.getByTestId('pages-per-day')).toHaveText('10');
    await expect(page.getByTestId('months-in-a-row')).toHaveText('Longest: 3Now: 0');
    await expect(page.getByTestId('days-in-a-row')).toHaveText('Longest: 3Now: 0');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);

    await page.goto('/statistics?year=2020');
    await expect(page.getByTestId('top-author').getByRole('listitem')).toHaveText([
      'Marta Ferreira2',
    ]);
    // A year that is over has no run that still goes on.
    await expect(page.getByTestId('months-in-a-row')).toHaveText('Longest: 3');
    await page.getByTestId('top-author').getByRole('link').click();
    await expect(page).toHaveURL(/\/similar\/author\/Marta%20Ferreira$/);
  });
}

// The longest words: "Durchschnittliche Seitenzahl" in a card, "Statistiques" in the bottom bar.
for (const [tag, font] of [
  ['de-DE', null],
  ['de-DE', WIDE_FONT],
  ['fr-FR', null],
  ['fr-FR', WIDE_FONT],
] as const)
  test(`320 px and twice the text size, ${tag}, ${font ?? 'system font'}: nothing is cut off`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await useLanguage(page, tag);
    await useFont(page, font);
    await page.goto('/');
    await restoreLibrary(page, BOOKS);
    for (const path of ['/statistics', '/statistics?year=2020']) {
      await page.goto(path);
      await expect(page.getByTestId('top-author')).toBeVisible();
      await fontIsThere(page, font);
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      await expect.poll(() => layoutProblems(page), path).toEqual([]);
    }
  });

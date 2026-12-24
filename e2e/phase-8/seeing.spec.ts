// For people who need larger text or Windows' high contrast mode.
import { expect, test, type Locator, type Page } from '../fixtures';
import { fontIsThere, useFont, WIDE_FONT } from '../helpers/font';
import { useLanguage } from '../helpers/language';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary } from '../helpers/library';

const books = [
  { id: 1, title: 'The Lantern Keeper', status: 0, finishYear: 2026 },
  { id: 2, title: 'Half a Garden', status: 0, finishYear: 2026 },
];
const reading = {
  id: 3,
  title: 'Tides',
  status: 1,
  extra: { bs_quotes: JSON.stringify([{ text: 'Low water.', page: 4, added: '2026-01-01' }]) },
};
const size = (l: Locator) => l.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
/** The dialog of the reading progress, with the choice between pages and percent. */
async function openProgress(page: Page) {
  await page.goto(`/book/${reading.id}`);
  await page.getByTestId('update-progress').click();
  const dialog = page.getByRole('dialog', { name: 'Reading progress' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('text follows the font size set in the browser', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await restoreLibrary(page, books);
  const larger = () => page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  await page.goto('/');
  const title = page.getByTestId('book-card').first().getByRole('heading');
  const before = await size(title);
  await larger();
  expect(await size(title)).toBe(before * 2);
  // The labels of the bottom menu are whole, and the add button is above the menu.
  const menu = page.getByTestId('nav-bottom');
  const bar = (await menu.boundingBox())!;
  const label = (await menu.getByText('Statistics').boundingBox())!;
  expect(label.y + label.height).toBeLessThanOrEqual(844);
  const add = (await page.locator('.MuiFab-root').last().boundingBox())!;
  expect(add.y + add.height).toBeLessThanOrEqual(bar.y);

  // The longest month beside the stars, on a small phone.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.evaluate(() =>
    window.__bookshelf!.db.exec(
      `UPDATE booksTable SET rating = 50, readings = '2026-09-01T00:00:00.000|2026-09-19T00:00:00.000|'`,
    ),
  );
  await page.reload();
  await expect(page.getByText('September 19, 2026').first()).toBeVisible();
  await larger();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.goto('/book/1');
  const author = page.getByTestId('author-link');
  const authorBefore = await size(author);
  await larger();
  expect(await size(author)).toBe(authorBefore * 2);
});

test('large text: the labels of the book form are above the text', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await restoreLibrary(page, books);
  await page.goto('/book/1/edit');
  await expect(page.getByRole('textbox', { name: 'Enter the title' })).toHaveValue(books[0]!.title);
  const overlaps = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('main .MuiTextField-root')].flatMap((field) => {
        const label = field.querySelector('label.MuiInputLabel-shrink');
        const text = field.querySelector('textarea:not([aria-hidden]), input, .MuiSelect-select');
        if (!label || !text) return [];
        const top =
          text.getBoundingClientRect().top + parseFloat(getComputedStyle(text).paddingTop);
        return [Math.round(label.getBoundingClientRect().bottom - top)];
      }),
    );
  expect((await overlaps()).length).toBeGreaterThan(5);
  expect(Math.max(...(await overlaps()))).toBeLessThanOrEqual(1);
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  await expect.poll(async () => Math.max(...(await overlaps()))).toBeLessThanOrEqual(1);
});

test('large text: the chosen year does not lie under the arrow', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await restoreLibrary(page, [...books, { id: 3, title: 'Tides', status: 0, finishYear: 2025 }]);
  await page.goto('/statistics?year=2026');
  const field = page.getByRole('combobox', { name: 'Compare with' });
  await expect(field).toBeVisible();
  const room = () =>
    field.evaluate((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      const arrow = el.parentElement!.querySelector('.MuiSelect-icon')!;
      return arrow.getBoundingClientRect().left - text.getBoundingClientRect().right;
    });
  const before = await field.evaluate((el) => getComputedStyle(el).paddingRight);
  expect(before).toBe('32px');
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  await expect.poll(room).toBeGreaterThanOrEqual(0);
});

for (const [width, locale, font] of [
  [320, 'de-DE', null],
  [320, 'de-DE', WIDE_FONT],
  [320, 'fr-FR', null],
  [320, 'fr-FR', WIDE_FONT],
  [600, 'fr-FR', null],
] as const) {
  test.describe(`large text, ${width} px, ${locale}, ${font ?? 'system font'}`, () => {
    test.use({ viewport: { width, height: 740 }, locale });

    test('the buttons of a dialog are whole, apart and on the screen', async ({ page }) => {
      await useFont(page, font);
      await restoreLibrary(page, [reading]);
      await page.goto(`/book/${reading.id}`);
      await fontIsThere(page, font);
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      const buttons = page.getByRole('dialog').getByRole('button');
      for (const [opener, count] of [
        [page.getByTestId('update-progress'), 5],
        [page.getByTestId('quote').getByRole('button'), 4],
      ] as const) {
        await opener.click();
        await expect(buttons).toHaveCount(count);
        await expect.poll(() => layoutProblems(page)).toEqual([]); // once it has come to rest
        for (const button of await buttons.all()) {
          const { x, width: w } = (await button.boundingBox())!;
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x + w, await button.innerText()).toBeLessThanOrEqual(width);
        }
        await page.keyboard.press('Escape');
        await expect(buttons).toHaveCount(0);
      }
    });
  });
}

// Long words: "Benutzerdefinierte Lesezeit" beside the button that removes a reading, and a line
// of the details whose name left nothing for "Libro de tapa blanda".
for (const locale of ['de-DE', 'es-ES'])
  test(`large text, 320 px, ${locale}: a book and its form are as wide as the screen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await restoreLibrary(page, books);
    await useLanguage(page, locale);
    for (const path of ['/book/1', '/book/1/edit']) {
      await page.goto(path);
      await expect(
        page.getByTestId(path === '/book/1' ? 'book-detail' : 'reading-row').first(),
      ).toBeVisible();
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth), path)
        .toBeLessThanOrEqual(320);
    }
  });

test('the choice between pages and percent is as easy to read as other text', async ({ page }) => {
  await restoreLibrary(page, [reading]);
  const dialog = await openProgress(page);
  const colour = (l: Locator) => l.evaluate((el) => getComputedStyle(el).color);
  // The colour of secondary text is readable in every theme (theme.test.ts).
  expect(await colour(dialog.getByRole('button', { name: 'Percent' }))).toBe(
    await colour(dialog.getByText('Enter a whole number from 0 to 100.')),
  );
});

test('high contrast mode shows what is selected', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari has no such mode');
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 1100, height: 800 });
  await restoreLibrary(page, [...books, reading]);
  const back = (l: Locator) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.goto('/');
  const nav = page.getByTestId('nav-rail');
  const selected = await back(nav.getByRole('link', { name: 'Books' }));
  expect(selected).not.toBe(await back(nav.getByRole('link', { name: 'Statistics' })));
  const tabs = page.getByRole('tab');
  expect(await back(tabs.nth(0))).not.toBe(await back(tabs.nth(1)));
  await page.goto('/book/1/edit');
  expect(await back(page.getByTestId('status-0'))).not.toBe(
    await back(page.getByTestId('status-1')),
  );
  await page.goto('/settings/accent');
  expect(await back(page.getByRole('button', { name: 'Red', exact: true }))).toBe(
    'rgb(244, 67, 54)',
  );
  await page.goto('/book/1');
  const heart = page.getByTestId('favourite-toggle');
  const fill = () => heart.locator('svg').evaluate((el) => getComputedStyle(el).fill);
  expect(await fill()).toBe('none');
  await heart.click();
  await expect.poll(fill).not.toBe('none');
  const dialog = await openProgress(page);
  expect(await back(dialog.getByRole('button', { name: 'Pages' }))).toBe(selected);
  expect(await back(dialog.getByRole('button', { name: 'Percent' }))).not.toBe(selected);
});

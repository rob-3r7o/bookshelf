// Monthly reading goals: set, followed, changed and removed on a phone and on a desktop.
import { expect, test, type Locator, type Page } from '../fixtures';
import { useLanguage } from '../helpers/language';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const TODAY = new Date(2026, 2, 10, 12);
const finished = (id: number, day: string, pages: number): BookSpec => ({
  id,
  title: `Book ${id}`,
  status: 0,
  pages,
  extra: { readings: `${day}T00:00:00.000|${day}T00:00:00.000|` },
});
// 2026: two books in January and one in March. 2025: two in June. The backup that restores them
// brings a yearly goal of 3 books for 2026.
const BOOKS: BookSpec[] = [
  finished(1, '2026-01-10', 300),
  finished(2, '2026-01-31', 300),
  finished(3, '2026-03-02', 100),
  finished(4, '2025-06-20', 250),
  finished(5, '2025-06-21', 400),
];

async function tabTo(page: Page, target: Locator, reverse = false) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(reverse ? 'Shift+Tab' : 'Tab');
  }
  await expect(target).toBeFocused();
}

async function press(page: Page, target: Locator, key = 'Enter', reverse = false) {
  await tabTo(page, target, reverse);
  await page.keyboard.press(key);
}

/** Saves the editor and answers the question about the goal that is there. */
async function saveAndConfirm(page: Page) {
  await press(page, page.getByRole('button', { name: 'Save', exact: true }));
  const dialog = page.getByRole('dialog', { name: 'Are you sure?' });
  await expect(dialog.getByRole('button', { name: 'No' })).toBeFocused();
  await press(page, dialog.getByRole('button', { name: 'Yes' }));
  await expect(dialog).toBeHidden();
}

const stored = (page: Page) => page.evaluate(() => window.__bookshelf!.library.challenges.load());
const noSidewaysScrolling = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(TODAY);
});

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('set, followed, changed and removed with the keyboard', async ({ page }) => {
      await restoreLibrary(page, BOOKS);
      await page.goto('/statistics?year=2026');
      const edit = page.getByRole('button', { name: 'Edit goal' });
      const box = page.getByRole('checkbox', { name: 'Add a monthly goal' });
      const books = page.getByRole('textbox', { name: 'Books a month' });
      const pages = page.getByRole('textbox', { name: 'Pages a month' });
      const yearly = page.getByText('Finished books challenge: 3 of 3 · Goal attained');
      const month = page.getByRole('heading', { level: 3, name: 'Monthly goal: March' });
      await expect(yearly).toBeVisible();
      await expect(month).toHaveCount(0);

      await press(page, edit);
      await press(page, box, 'Space');
      await tabTo(page, books);
      await page.keyboard.type('2');
      const more = page.getByRole('button', { name: 'Increase monthly pages goal' });
      for (let i = 0; i < 5; i++) await press(page, more);
      await expect(pages).toHaveValue('500');
      expect(await noSidewaysScrolling(page)).toBe(true);
      await saveAndConfirm(page);

      await expect(edit).toBeFocused();
      await expect(month).toBeVisible();
      await expect(page.getByText('Books finished this month: 1 of 2')).toBeVisible();
      await expect(page.getByText('Pages finished this month: 100 of 500')).toBeVisible();
      const bar = page.getByRole('progressbar', { name: 'Books finished this month' });
      await expect(bar).toHaveAttribute('aria-valuenow', '50');
      await expect(bar).toHaveAttribute('aria-valuetext', '1 of 2');
      // January reached both targets, February neither, and March is still running.
      await expect(page.getByText('Months with the book goal reached: 1 of 2')).toBeVisible();
      await expect(page.getByText('Months with the page goal reached: 1 of 2')).toBeVisible();
      await expect(yearly).toBeVisible();

      // Kept after a reload, and shown with all years too.
      await page.goto('/statistics');
      await expect(month).toBeVisible();
      await expect(page.getByText('Books finished this month: 1 of 2')).toBeVisible();

      await press(page, edit);
      await expect(books).toHaveValue('2');
      await expect(pages).toHaveValue('500');
      await tabTo(page, books);
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('1');
      await saveAndConfirm(page);
      await expect(
        page.getByText('Books finished this month: 1 of 1 · Goal attained'),
      ).toBeVisible();
      await expect(page.getByText('Months with the book goal reached: 2 of 3')).toBeVisible();
      await expect(yearly).toBeVisible();

      // A new yearly goal keeps the monthly one.
      await press(page, edit);
      const year = page.getByRole('textbox', { name: 'Finished books challenge' });
      await expect(year).toBeFocused();
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('4');
      await saveAndConfirm(page);
      await expect(page.getByText('Finished books challenge: 3 of 4')).toBeVisible();
      await expect(page.getByText('Months with the book goal reached: 2 of 3')).toBeVisible();

      await press(page, edit);
      await press(page, box, 'Space');
      await expect(books).toHaveCount(0);
      await saveAndConfirm(page);
      await expect(edit).toBeFocused();
      await expect(month).toHaveCount(0);
      await expect(page.getByText(/Months with/)).toHaveCount(0);
      await expect(page.getByText('Finished books challenge: 3 of 4')).toBeVisible();
      // As Openreads writes it: nothing is left of the monthly goal.
      expect(await stored(page)).toBe('{"year":2026,"books":4,"pages":null}');
    });

    test('a year in the past counts its twelve months', async ({ page }) => {
      await restoreLibrary(page, BOOKS);
      await page.goto('/statistics?year=2025');
      await press(page, page.getByRole('button', { name: 'Set goal' }));
      await press(page, page.getByRole('checkbox', { name: 'Add a monthly goal' }), 'Space');
      await tabTo(page, page.getByRole('textbox', { name: 'Books a month' }));
      await page.keyboard.type('2');
      await tabTo(page, page.getByRole('textbox', { name: 'Pages a month' }));
      await page.keyboard.type('650');
      // There was no goal for this year, so nothing is asked.
      await press(page, page.getByRole('button', { name: 'Save', exact: true }));
      await expect(page.getByRole('button', { name: 'Edit goal' })).toBeFocused();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByText('Months with the book goal reached: 1 of 12')).toBeVisible();
      await expect(page.getByText('Months with the page goal reached: 1 of 12')).toBeVisible();
      // No month of it is the current one.
      await expect(page.getByRole('heading', { level: 3 })).toHaveCount(0);
      await expect(page.getByRole('progressbar')).toHaveCount(0);
      expect(await stored(page)).toBe(
        '{"year":2026,"books":3,"pages":null}|||||' +
          '{"year":2025,"books":null,"pages":null,"monthly":{"books":2,"pages":650}}',
      );
      await page.goto('/statistics?year=2026');
      await expect(
        page.getByText('Finished books challenge: 3 of 3 · Goal attained'),
      ).toBeVisible();
      await expect(page.getByText(/Months with/)).toHaveCount(0);
    });
  });
}

test('320 px, right to left and twice the text size: the editor stays usable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await useLanguage(page, 'he');
  await restoreLibrary(page, BOOKS);
  await page.evaluate(() =>
    window.__bookshelf!.library.challenges.change(2026, 30, 9000, { books: 2, pages: 500 }),
  );
  await page.goto('/statistics?year=2026');
  // Bookshelf's own texts have no Hebrew; the others are.
  await page.getByRole('button', { name: 'Edit goal' }).click();
  await expect(page.getByRole('textbox', { name: 'Pages a month' })).toHaveValue('500');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect(await layoutProblems(page)).toEqual([]);

  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  expect(await noSidewaysScrolling(page)).toBe(true);
  // The names of the new fields are whole; the box and the buttons can be brought into view.
  for (const name of ['Books a month', 'Pages a month'])
    expect(
      await page
        .locator('label', { hasText: name })
        .evaluate((label) => label.scrollWidth - label.clientWidth),
      name,
    ).toBeLessThanOrEqual(0);
  for (const control of [
    page.getByRole('checkbox', { name: 'Add a monthly goal' }),
    page.getByRole('button', { name: 'Increase monthly pages goal' }),
  ]) {
    await control.scrollIntoViewIfNeeded();
    await expect(control).toBeInViewport({ ratio: 1 });
  }
});

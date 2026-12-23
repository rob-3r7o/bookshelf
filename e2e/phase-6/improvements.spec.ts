// Phase 6: focus after a change of page, two years compared, settings in backups, and the end of a
// restore told on another screen.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '../fixtures';
import { backupOf, restoreLibrary, type BookSpec } from '../helpers/library';

const BOOKS: BookSpec[] = Array.from({ length: 30 }, (_, i) => ({
  id: i + 1,
  title: `Book ${String(i + 1).padStart(2, '0')}`,
  status: 0,
  finishYear: 2020 + (i % 3),
}));

const heading = (page: Page) => page.locator('main h1');

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('the focus goes to the new page, and Back returns to what was used', async ({ page }) => {
      await page.goto('/');
      await restoreLibrary(page, BOOKS);
      await page.goto('/settings');
      const appearance = page.locator('main a[href="/settings/appearance"]');
      await appearance.focus();
      await page.keyboard.press('Enter');
      await expect(heading(page)).toHaveText('Appearance');
      await expect(heading(page)).toBeFocused();
      await expect(page).toHaveTitle('Appearance – Bookshelf');
      // The next Tab stays on the page.
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('main'))).toBe(true);
      await page.goBack();
      await expect(appearance).toBeFocused();
    });

    test('a book opened from the list: its title, then back to the same book', async ({ page }) => {
      await page.goto('/');
      await restoreLibrary(page, BOOKS);
      const book = page.locator('[data-book-link="20"]');
      await page.locator('[data-book-link]').first().focus();
      await page.keyboard.press('End');
      for (
        let i = 0;
        i < 40 && !(await book.evaluateAll((e) => e.includes(document.activeElement as never)));
        i++
      )
        await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/book\/20$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Book 20' })).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await page.goBack();
      await expect(book).toBeFocused();
      await expect(book).toBeInViewport();
    });

    test('screens that place the focus themselves keep doing so', async ({ page }) => {
      await page.goto('/settings');
      await expect(page.getByTestId('route-settings')).toBeVisible();
      await page.keyboard.press('/');
      await expect(
        page.getByRole('searchbox').or(page.locator('main input')).first(),
      ).toBeFocused();
      await page.goto('/settings');
      await expect(page.getByTestId('route-settings')).toBeVisible();
      await page.keyboard.press('n');
      await expect(page.getByRole('textbox', { name: 'Enter the title' })).toBeFocused();
    });

    test('two years side by side fit the screen', async ({ page }) => {
      await page.goto('/');
      await restoreLibrary(page, BOOKS);
      await page.goto('/statistics?year=2022');
      await page.getByRole('combobox', { name: 'Compare with' }).click();
      await page.getByRole('option', { name: '2021' }).click();
      const card = page.getByTestId('year-comparison');
      await expect(card.getByRole('heading', { name: '2022 compared with 2021' })).toBeVisible();
      await expect(card.getByRole('row', { name: /^Finished books/ })).toContainText('10');
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page.reload();
      await expect(card).toBeVisible();
    });
  });
}

test('settings travel in the backup file', async ({ page }) => {
  await page.goto('/settings/default-tags');
  await page.locator('main input').fill('book club');
  await page.keyboard.press('Enter');
  await expect(page.getByText('book club', { exact: true })).toBeVisible();
  await page.goto('/settings/backup');
  await page.getByRole('button', { name: /^Create local backup/ }).click();
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const file = await readFile(await (await event).path());

  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.includes('DefaultBookTags')) localStorage.removeItem(key);
  });
  await page.goto('/settings/default-tags');
  await expect(page.locator('main input')).toBeVisible();
  await expect(page.getByText('book club', { exact: true })).toHaveCount(0);
  await page.evaluate(
    (data) => window.__bookshelf!.restoreFileBase64('b.backup', data),
    file.toString('base64'),
  );
  await expect(page.getByText('book club', { exact: true })).toBeVisible();
});

test('a restore that fails is told on the screen the user went to', async ({ page }) => {
  await page.goto('/settings');
  await page.locator('main a[href="/settings/backup"]').click();
  const good = backupOf(BOOKS);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'broken.backup',
      mimeType: 'application/octet-stream',
      buffer: good.subarray(0, good.length - 40),
    });
  // The restore waits for the library until the user is on the other screen.
  await page.evaluate(
    () =>
      new Promise<void>((held) => {
        void navigator.locks.request(
          'bookshelf:library',
          () =>
            new Promise<void>((release) => {
              Object.assign(window, { release });
              held();
            }),
        );
      }),
  );
  await page.getByRole('dialog').getByRole('button').last().click();
  await expect(page.getByTestId('job-progress')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('route-settings')).toBeVisible();
  await page.evaluate(() => (window as unknown as { release: () => void }).release());
  const notice = page.getByRole('dialog', { name: 'The restore failed' });
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'Show details' }).click();
  await expect(page.getByTestId('job-error')).toBeVisible();
});

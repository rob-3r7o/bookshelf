import { expect, test, type Locator, type Page } from '../fixtures';
import { backupOf, restoreLibrary } from '../helpers/library';

async function tabTo(page: Page, target: Locator, reverse = false) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(reverse ? 'Shift+Tab' : 'Tab');
  }
  await expect(target).toBeFocused();
}

async function replaceNumber(page: Page, field: Locator, digits: string, reverse = false) {
  await tabTo(page, field, reverse);
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
  if (digits) await page.keyboard.type(digits);
  await expect(field).toHaveValue(digits);
}

async function confirmWithKeyboard(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Are you sure?' });
  await expect(dialog.getByRole('button', { name: 'No' })).toBeFocused();
  await noOverflow(page);
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Yes' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

test('restore invalidates an open goal draft', async ({ page }) => {
  await restoreLibrary(page, []);
  await page.goto('/statistics?year=2026');
  await page.getByRole('button', { name: 'Edit goal' }).click();
  await page.getByRole('textbox', { name: 'Finished books challenge' }).fill('9');
  await page.evaluate(([name, base64]) => window.__bookshelf!.restoreFileBase64(name, base64), [
    'restored-goal.backup',
    backupOf([{ id: 7, title: 'After restore', status: 0, finishYear: 2026 }]).toString('base64'),
  ] as const);
  await expect(
    page.getByText(
      'The library changed while you were editing this goal. Reload the current goals before trying again.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Finished books challenge' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: 'Edit goal' })).toBeVisible();
});

async function noOverflow(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    )
    .toBe(true);
}

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
});

for (const viewport of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`reading goal ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a delayed confirmed save locks the editor and returns focus after commit', async ({
      page,
    }) => {
      await restoreLibrary(page, []);
      await page.goto('/statistics?year=2026');
      const edit = page.getByRole('button', { name: 'Edit goal' });
      await tabTo(page, edit);
      await page.keyboard.press('Enter');
      const books = page.getByRole('textbox', { name: 'Finished books challenge' });
      await replaceNumber(page, books, '2');
      await tabTo(page, page.getByRole('checkbox', { name: 'Add pages goal?' }));
      await page.keyboard.press('Space');
      const pages = page.getByRole('textbox', { name: 'Finished pages challenge' });
      await replaceNumber(page, pages, '500');
      await page.evaluate(() => {
        const storage = window.__bookshelf!.library.challenges;
        const write = storage.changeIfUnchanged.bind(storage);
        const gate = new Promise<void>((resolve) => {
          window.addEventListener('release-goal-save', () => resolve(), { once: true });
        });
        storage.changeIfUnchanged = async (...args) => {
          await gate;
          return write(...args);
        };
      });
      await tabTo(page, page.getByRole('button', { name: 'Save' }));
      await page.keyboard.press('Enter');
      await confirmWithKeyboard(page);
      await expect(books).toBeDisabled();
      await expect(pages).toBeDisabled();
      await expect(page.getByRole('checkbox', { name: 'Add pages goal?' })).toBeDisabled();
      for (const name of [
        'Increase books goal',
        'Decrease books goal',
        'Increase pages goal',
        'Decrease pages goal',
        'Save',
        'Cancel',
      ])
        await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
      await page.evaluate(() => window.dispatchEvent(new Event('release-goal-save')));
      await expect(edit).toBeFocused();
      await expect(page.getByText('Finished books challenge: 0 of 2')).toBeVisible();
      await expect(page.getByText('Finished pages challenge: 0 of 500')).toBeVisible();
      await expect(edit).toBeFocused();
    });

    test('keyboard edit, confirm, remove and reload', async ({ page }) => {
      await restoreLibrary(page, [
        { id: 1, title: 'Read book', status: 0, finishYear: 2026, pages: 150 },
      ]);
      await page.goto('/statistics?year=2026');
      const edit = page.getByRole('button', { name: 'Edit goal' });
      await tabTo(page, edit);
      await page.keyboard.press('Enter');
      const books = page.getByRole('textbox', { name: 'Finished books challenge' });
      await replaceNumber(page, books, '2');
      const pagesSwitch = page.getByRole('checkbox', { name: 'Add pages goal?' });
      await tabTo(page, pagesSwitch);
      await page.keyboard.press('Space');
      const pages = page.getByRole('textbox', { name: 'Finished pages challenge' });
      await tabTo(page, pages);
      await page.keyboard.type('500');
      await noOverflow(page);
      const save = page.getByRole('button', { name: 'Save', exact: true });
      await tabTo(page, save);
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Are you sure?' });
      await expect(dialog).toBeVisible();
      await noOverflow(page);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(save).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog.getByRole('button', { name: 'No' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog).toBeHidden();
      await expect(save).toBeFocused();
      await page.keyboard.press('Enter');
      await confirmWithKeyboard(page);
      await expect(edit).toBeFocused();
      await expect(page.getByText('Finished books challenge: 1 of 2')).toBeVisible();
      await expect(page.getByText('Finished pages challenge: 150 of 500')).toBeVisible();
      const bar = page.getByRole('progressbar', { name: 'Finished pages challenge' });
      await expect(bar).toHaveAttribute('aria-valuenow', '30');
      await expect(bar).toHaveAttribute('aria-valuetext', '150 of 500');
      await page.reload();
      await expect(page.getByText('Finished books challenge: 1 of 2')).toBeVisible();
      await noOverflow(page);
      await tabTo(page, edit);
      await page.keyboard.press('Enter');
      await replaceNumber(page, books, '0');
      await replaceNumber(page, pages, '0');
      await noOverflow(page);
      await tabTo(page, save);
      await page.keyboard.press('Enter');
      await confirmWithKeyboard(page);
      await expect(page.getByRole('button', { name: 'Set goal' })).toBeFocused();
      await expect(bar).toHaveCount(0);
      await noOverflow(page);
    });

    test('empty library accepts a new pages-only goal and rejects invalid input', async ({
      page,
    }) => {
      await restoreLibrary(page, []);
      await page.evaluate(() => window.__bookshelf!.library.challenges.save(null));
      const year = await page.evaluate(() => new Date().getFullYear());
      await page.goto(`/statistics?year=${year}`);
      await expect(page.getByText('Add some books and come here again')).toBeVisible();
      const set = page.getByRole('button', { name: 'Set goal' });
      await tabTo(page, set);
      await page.keyboard.press('Enter');
      const books = page.getByRole('textbox', { name: 'Finished books challenge' });
      await expect(books).toHaveAttribute('inputmode', 'numeric');
      await tabTo(page, books);
      await page.keyboard.type('1e3');
      await tabTo(page, page.getByRole('button', { name: 'Save' }));
      await page.keyboard.press('Enter');
      await expect(page.getByText('Enter a whole number from 0 to 999999.')).toBeVisible();
      await expect(books).toHaveAccessibleDescription('Enter a whole number from 0 to 999999.');
      await noOverflow(page);
      await replaceNumber(page, books, '', true);
      await tabTo(page, page.getByRole('checkbox', { name: 'Add pages goal?' }));
      await page.keyboard.press('Space');
      const pages = page.getByRole('textbox', { name: 'Finished pages challenge' });
      await expect(pages).toHaveAttribute('inputmode', 'numeric');
      await replaceNumber(page, pages, '999999');
      await noOverflow(page);
      await tabTo(page, page.getByRole('button', { name: 'Save' }));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('button', { name: 'Edit goal' })).toBeFocused();
      await expect(page.getByText('Finished pages challenge: 0 of 999999')).toBeVisible();
      await page.goto('/statistics?year=all');
      await expect(page.getByText('Finished pages challenge: 0 of 999999')).toBeVisible();
      await noOverflow(page);
    });

    test('a change during confirmation exposes Retry and preserves the newer goal', async ({
      page,
    }) => {
      await restoreLibrary(page, []);
      await page.goto('/statistics?year=2026');
      const edit = page.getByRole('button', { name: 'Edit goal' });
      await tabTo(page, edit);
      await page.keyboard.press('Enter');
      const books = page.getByRole('textbox', { name: 'Finished books challenge' });
      await replaceNumber(page, books, '12');
      await tabTo(page, page.getByRole('button', { name: 'Save' }));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.evaluate(() => window.__bookshelf!.library.challenges.change(2026, 8, null));
      await expect(page.getByText('Finished books challenge: 0 of 8')).toBeVisible();
      await confirmWithKeyboard(page);
      await expect(page.getByRole('alert')).toContainText('The library changed');
      await noOverflow(page);
      await tabTo(page, page.getByRole('button', { name: 'Retry loading statistics' }));
      await page.keyboard.press('Enter');
      await expect(edit).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(books).toHaveValue('8');
      await tabTo(page, page.getByRole('button', { name: 'Cancel' }));
      await page.keyboard.press('Enter');
      await expect(edit).toBeFocused();
      await page.reload();
      await expect(page.getByText('Finished books challenge: 0 of 8')).toBeVisible();
    });
  });
}

// Buttons that go away when they are used hand the focus on, for keyboards and screen readers.
import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary } from '../helpers/library';

const enter = async (page: Page, button: Locator) => {
  await button.focus();
  await page.keyboard.press('Enter');
};

test('the book form: clearing a field leads to it, removing a reading to "add"', async ({
  page,
}) => {
  await restoreLibrary(page, [
    { id: 1, title: 'A Garden', status: 0, finishYear: 2025, publisher: 'Press', description: 'x' },
  ]);
  await page.goto('/book/1/edit');
  const field = (id: string) => page.getByTestId(id);
  for (const id of ['field-title', 'field-publisher', 'field-pages', 'field-description']) {
    await enter(page, field(id).getByRole('button', { name: /^Clear / }));
    await expect(field(id).locator('input, textarea').first()).toBeFocused();
    await expect(field(id).locator('input, textarea').first()).toHaveValue('');
  }
  await enter(page, field('reading-finish').getByRole('button', { name: /^Clear / }));
  await expect(field('reading-finish').locator('input')).toBeFocused();
  await enter(page, page.getByRole('button', { name: 'Clear rating' }));
  await expect(page.getByRole('slider', { name: 'Your rating' })).toBeFocused();
  await enter(page, page.getByTestId('remove-reading'));
  await expect(page.getByTestId('add-reading')).toBeFocused();
});

test('a click on "clear" leaves the focus alone: no keyboard comes up', async ({ page }) => {
  await restoreLibrary(page, [{ id: 1, title: 'A Garden', status: 0 }]);
  await page.goto('/book/1/edit');
  await page
    .getByTestId('field-title')
    .getByRole('button', { name: /^Clear / })
    .click();
  await expect(page.getByTestId('field-title').getByRole('textbox')).toHaveValue('');
  await expect(page.getByTestId('field-title').getByRole('textbox')).not.toBeFocused();
});

test('setting a goal starts in its field; cleared filters keep the button', async ({ page }) => {
  await restoreLibrary(page, [
    { id: 1, title: 'A Garden', status: 0, finishYear: 2026, favourite: true },
  ]);
  await page.goto('/statistics?year=2025');
  await page.goto('/statistics?year=2026');
  await enter(page, page.getByRole('button', { name: /goal$/ }).first());
  await expect(page.getByRole('textbox', { name: 'Books' })).toBeFocused();

  await page.goto('/');
  await page.getByRole('button', { name: 'Sort / filter' }).click();
  const sheet = page.getByTestId('sort-filter-sheet');
  await sheet
    .getByRole('switch', { name: 'Only favourite' })
    .or(sheet.getByLabel(/favourite/i))
    .first()
    .check();
  const clear = sheet.getByRole('button', { name: 'Clear filters' });
  await enter(page, clear);
  await expect(clear).toHaveAttribute('aria-disabled', 'true');
  await expect(clear).toBeFocused();
});

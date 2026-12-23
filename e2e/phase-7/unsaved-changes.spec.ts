// Unsaved changes in the book form are asked about also with, and after, the barcode scanner, which
// guards the Back button too.
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary } from '../helpers/library';

async function changedForm(page: Page) {
  await restoreLibrary(page, [{ id: 1, title: 'A Garden of Small Machines', status: 0 }]);
  await page.getByTestId('book-card').click();
  await expect(page).toHaveURL(/\/book\/1$/);
  await page
    .getByRole('link', { name: 'Edit book' })
    .or(page.getByRole('button', { name: 'Edit book' }))
    .click();
  await page.getByTestId('field-title').getByRole('textbox').fill('Changed');
}
const question = (page: Page) => page.getByRole('dialog', { name: 'Discard changes?' });
const scan = (page: Page) => page.getByRole('button', { name: 'Scan a barcode' }).click();
const closeScanner = (page: Page) => page.getByRole('button', { name: 'Close scanner' });

for (const leave of ['Back', 'a link'] as const)
  test(`after the scanner was closed, ${leave} asks`, async ({ page }) => {
    await changedForm(page);
    await scan(page);
    await closeScanner(page).click();
    await expect(closeScanner(page)).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => JSON.stringify(history.state)))
      .not.toContain('bookshelfDialog');

    const go = () =>
      leave === 'Back'
        ? page.evaluate(() => history.back())
        : page.getByRole('link', { name: 'Statistics' }).click();
    await go();
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(question(page)).toHaveCount(0);
    await expect(page.getByTestId('field-title').getByRole('textbox')).toHaveValue('Changed');
    await go();
    await question(page).getByRole('button', { name: 'Discard' }).click();
    await expect(page).toHaveURL(leave === 'Back' ? /\/book\/1$/ : /\/statistics$/);
  });

test('a jump far back with the scanner open does not lose the changes', async ({ page }) => {
  await changedForm(page);
  await scan(page);
  await expect(closeScanner(page)).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => JSON.stringify(history.state)))
    .toContain('bookshelfDialog');
  await page.evaluate(() => history.go(-3)); // Home, from the list of a long press on Back
  await question(page).getByRole('button', { name: 'Keep editing' }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(closeScanner(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/book\/1\/edit$/);
  await expect(page.getByTestId('field-title').getByRole('textbox')).toHaveValue('Changed');

  // The history is in order: Back asks again, and leads to the book.
  await page.evaluate(() => history.back());
  await question(page).getByRole('button', { name: 'Discard' }).click();
  await expect(page).toHaveURL(/\/book\/1$/);
});

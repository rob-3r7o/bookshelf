import { expect, type Page } from '../fixtures';

/** "Select" in the menu of Home: from then on a press on a book chooses it. */
export async function startSelecting(page: Page) {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Select', exact: true }).click();
  await expect(page.getByTestId('selection-count')).toBeVisible(); // once the menu has closed
}

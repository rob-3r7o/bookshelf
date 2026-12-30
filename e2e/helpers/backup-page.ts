import { expect, type Page } from '../fixtures';

/** From Home to "Backup and restore" through the app: a reload would forget the last report. */
export async function backupFromHome(page: Page) {
  await expect(page).toHaveURL(/\/(\?list=[a-z-]+)?$/);
  const settings = page.getByRole('navigation').getByRole('link', { name: 'Settings' });
  const menu = page.getByRole('button', { name: 'More actions' });
  if ((page.viewportSize()?.width ?? 1280) >= 600) await settings.click();
  else {
    await menu.click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
  }
  await page.getByRole('link', { name: 'Backup and restore' }).click();
  await expect(page.getByTestId('route-settings-backup')).toBeVisible();
}

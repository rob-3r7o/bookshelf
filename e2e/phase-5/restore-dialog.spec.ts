// P5A-9 review: the restore confirmation while another job runs, and where the focus goes when
// "Restore without a copy" fails.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '../fixtures';
import { backupOf, restoreLibrary, type BookSpec } from '../helpers/library';

const LIBRARY: BookSpec[] = [{ id: 1, title: 'Alpha', status: 0 }];

const screenOf = (page: Page) => page.getByTestId('route-settings-backup');
const tile = (page: Page, name: string) =>
  screenOf(page).getByRole('button', { name: new RegExp(`^${name}`) });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Are you sure?' });
const restoreInput = (page: Page) => page.getByTestId('restore-input');
const file = {
  name: 'mine.backup',
  mimeType: 'application/octet-stream',
  buffer: backupOf(LIBRARY),
};

async function openBackup(page: Page) {
  await restoreLibrary(page, LIBRARY);
  await page.goto('/settings/backup');
  await expect(screenOf(page)).toBeVisible();
  await page.waitForFunction(() => window.__bookshelf !== undefined);
}

test('a restore waits for a job that is running, and says which', async ({ page }) => {
  await openBackup(page);
  // The write of a CSV import is held, so that its job goes on.
  await page.evaluate(() => {
    const db = window.__bookshelf!.library.db as unknown as Record<string, unknown>;
    const real = (db.batch as (...args: unknown[]) => Promise<unknown>).bind(db);
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    db.batch = async (...args: unknown[]) => {
      await gate;
      return real(...args);
    };
    (window as unknown as { release(): void }).release = open;
  });
  await page.getByTestId('csv-input-openreads').setInputFiles({
    name: 'a.csv',
    mimeType: 'text/csv',
    buffer: readFileSync(join('tests', 'fixtures', 'csv', 'openreads-full.csv')),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await expect(page.getByTestId('job-progress')).toContainText('Importing.');

  await restoreInput(page).setInputFiles(file);
  const button = dialog(page).getByRole('button', { name: 'Restore backup' });
  await expect(dialog(page).getByRole('status')).toHaveText('Importing. Keep this page open.');
  await expect(button).toBeDisabled();
  await page.evaluate(() => (window as unknown as { release(): void }).release());
  await expect(dialog(page).getByRole('status')).toHaveCount(0);
  await expect(button).toBeEnabled();
});

// Safari rejects the lock of a page that goes away; its screen then took one for the next page.
test('after a restore that was cut off by a reload, the next page can write', async ({ page }) => {
  await openBackup(page);
  await page.evaluate(() => {
    const db = window.__bookshelf!.library.db as { batch: unknown };
    db.batch = () => {
      (window as unknown as { reached: boolean }).reached = true;
      return new Promise(() => undefined);
    };
  });
  await restoreInput(page).setInputFiles(file);
  await dialog(page).getByRole('button', { name: 'Restore backup' }).click();
  await page.waitForFunction(() => (window as unknown as { reached?: boolean }).reached);
  page.on('dialog', (question) => void question.accept()); // "Leave the page?"
  await page.reload();
  await expect(screenOf(page)).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { held = [], pending = [] } = await navigator.locks.query();
        return [...held, ...pending].filter(({ name }) => name === 'bookshelf:library').length;
      }),
    )
    .toBe(0);
  await restoreInput(page).setInputFiles(file);
  await dialog(page).getByRole('button', { name: 'Restore backup' }).click();
  await expect(page.getByRole('alert')).toContainText('Restoration successful');
});

test('a failed "Restore without a copy" leaves the focus on the restore tile', async ({ page }) => {
  await openBackup(page);
  await page.evaluate(() => {
    window.__bookshelf!.library.safetyCopies.write = () =>
      Promise.reject(new Error('simulated quota'));
  });
  await restoreInput(page).setInputFiles(file);
  await dialog(page).getByRole('button', { name: 'Restore backup' }).click();
  const offer = page.getByRole('button', { name: 'Restore without a copy' });
  await offer.click();
  await page.evaluate(() => {
    const db = window.__bookshelf!.library.db as { batch: unknown };
    db.batch = () => Promise.reject(new Error('simulated'));
  });
  await dialog(page).getByRole('button', { name: 'Restore without a copy' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('job-error')).toBeVisible();
  await expect(page.getByTestId('job-error')).not.toContainText('so nothing was restored');
  await expect(tile(page, 'Restore backup')).toBeFocused();
});

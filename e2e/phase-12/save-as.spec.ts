// Saving a backup or CSV file where the reader wants it: with a "Save as" window of our own in place
// of the system's, which writes real files into the browser's private storage.
import { unzipSync } from 'fflate';
import { expect, test, type Page } from '../fixtures';
import { backupFromHome } from '../helpers/backup-page';
import { restoreLibrary } from '../helpers/library';

type Mode = 'ok' | 'cancel' | 'refused' | 'write-fails';
interface Asked {
  suggestedName: string;
  types: { accept: Record<string, string[]> }[];
}
type Hooks = { saveMode: Mode; asked: Asked[]; goOn?: () => void; hold?: boolean };

/** The window: the reader calls the file "mine" and keeps its ending. */
const saveWindow = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as Hooks & Record<string, unknown>;
    w.saveMode = 'ok';
    w.asked = [];
    w.showSaveFilePicker = async (options: Asked) => {
      if (!navigator.userActivation.isActive) throw new DOMException('no click', 'SecurityError');
      w.asked.push(options);
      if (w.hold) await new Promise<void>((resolve) => (w.goOn = resolve));
      if (w.saveMode === 'cancel') throw new DOMException('closed', 'AbortError');
      if (w.saveMode === 'refused') throw new DOMException('not here', 'NotAllowedError');
      const root = await navigator.storage.getDirectory();
      const ending = options.suggestedName.slice(options.suggestedName.lastIndexOf('.'));
      const handle = await root.getFileHandle('mine' + ending, { create: true });
      if (w.saveMode === 'write-fails')
        return {
          name: handle.name,
          createWritable: async () => {
            const writable = await handle.createWritable();
            return {
              write: (blob: Blob) => writable.write(blob.slice(0, 20)),
              close: () => Promise.reject(new DOMException('full', 'QuotaExceededError')),
              abort: () => writable.abort(),
            };
          },
        };
      return handle;
    };
  });

const set = (page: Page, values: Partial<Hooks>) =>
  page.evaluate((v) => void Object.assign(window, v), values);
const asked = (page: Page) => page.evaluate(() => (window as unknown as Hooks).asked);
const saved = async (page: Page, name: string) =>
  Buffer.from(
    await page.evaluate(async (n) => {
      const root = await navigator.storage.getDirectory();
      const file = await (await root.getFileHandle(n)).getFile();
      return Array.from(new Uint8Array(await file.arrayBuffer()));
    }, name),
  );
const lastBackup = (page: Page) =>
  page.evaluate(() => {
    const value = localStorage.getItem(
      Object.keys(localStorage).find((k) => k.includes('BackupReminder')) ?? '',
    );
    return value === null
      ? null
      : ((JSON.parse(value) as { last_backup_at: number | null }).last_backup_at ?? null);
  });

async function open(page: Page) {
  test.skip(test.info().project.name === 'webkit', 'WebKit pages cannot write such files');
  await saveWindow(page);
  await restoreLibrary(page, [
    { id: 1, title: 'Alpha', status: 0, finishYear: 2025, cover: 1 },
    { id: 2, title: 'Beta', status: 2 },
  ]);
  await page.goto('/settings/backup');
  await page.waitForFunction(() => window.__bookshelf !== undefined);
}
const tile = (page: Page, name: string) =>
  page.getByTestId('route-settings-backup').getByRole('button', { name: new RegExp(`^${name}`) });

for (const viewport of [
  { width: 360, height: 740 },
  { width: 1440, height: 900 },
]) {
  test(`a backup and a CSV file go where the reader says (${viewport.width})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    let downloads = 0;
    page.on('download', () => downloads++);
    await open(page);

    await tile(page, 'Create local backup').click();
    const backup = page.getByTestId('backup-report');
    const button = backup.getByRole('button', { name: 'Save as…' });
    await button.press('Enter');
    await expect(backup.getByRole('status')).toContainText('mine.backup');
    await expect(button).toBeFocused();
    expect(Object.keys(unzipSync(new Uint8Array(await saved(page, 'mine.backup'))))).toContain(
      'books.backup',
    );
    await expect.poll(() => lastBackup(page)).not.toBeNull();

    await tile(page, 'Export books').click();
    const csv = page.getByTestId('csv-report');
    await csv.getByRole('button', { name: 'Save as…' }).click();
    await expect(csv.getByRole('status')).toContainText('mine.csv');
    expect((await saved(page, 'mine.csv')).toString('utf8')).toContain('Alpha');

    const [first, second] = await asked(page);
    expect(first!.suggestedName).toMatch(/^Bookshelf-.*\.backup$/);
    expect(first!.types).toEqual([{ accept: { 'application/octet-stream': ['.backup'] } }]);
    expect(second!.suggestedName).toMatch(/^Bookshelf-.*\.csv$/);
    expect(second!.types).toEqual([{ accept: { 'text/csv': ['.csv'] } }]);
    expect(downloads).toBe(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
  });
}

test('closed, failed or refused: only a file that was saved counts as a backup', async ({
  page,
}) => {
  await open(page);
  await tile(page, 'Create local backup').click();
  const report = page.getByTestId('backup-report');
  const button = report.getByRole('button', { name: 'Save as…' });

  // A second click while the window is open does not open another, nor starts a download.
  await set(page, { saveMode: 'cancel', hold: true });
  await button.click();
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await button.click({ force: true }); // it only says that it waits, so a click arrives
  await page.evaluate(() => (window as unknown as Hooks).goOn!());
  await expect(button).not.toHaveAttribute('aria-disabled', 'true');
  expect(await asked(page)).toHaveLength(1);
  await expect(report.getByRole('alert')).toHaveCount(0);
  expect(await lastBackup(page)).toBeNull();

  // Half written: an older backup of that name is still whole.
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const old = await (await root.getFileHandle('mine.backup', { create: true })).createWritable();
    await old.write('an older backup');
    await old.close();
  });
  await set(page, { saveMode: 'write-fails', hold: false });
  await button.click();
  await expect(report.getByRole('alert')).toContainText('could not be saved there');
  expect((await saved(page, 'mine.backup')).toString()).toBe('an older backup');
  expect(await lastBackup(page)).toBeNull();

  await set(page, { saveMode: 'refused' });
  const download = page.waitForEvent('download');
  await button.click();
  expect((await download).suggestedFilename()).toMatch(/\.backup$/);
  await expect(report.getByRole('alert')).toHaveCount(0);
  await expect(report.getByRole('status')).toContainText('went to your downloads');
  await expect.poll(() => lastBackup(page)).not.toBeNull();
});

test('the safety copy too', async ({ page }) => {
  await open(page);
  await tile(page, 'Create local backup').click();
  await page.getByRole('button', { name: 'Save as…' }).click();
  await expect(page.getByText('Saved as')).toBeVisible();
  const bytes = await saved(page, 'mine.backup');
  await page
    .getByTestId('restore-input')
    .setInputFiles({ name: 'mine.backup', mimeType: '', buffer: bytes });
  await page.getByRole('dialog').getByRole('button', { name: 'Restore backup' }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  await backupFromHome(page);
  await page.getByRole('button', { name: 'Save safety copy as…' }).click();
  await expect(page.getByText('Saved as')).toBeVisible();
  expect((await asked(page)).at(-1)!.suggestedName).toBe('Bookshelf-before-restore.backup');
});

test('a browser without such a window says how to choose the place', async ({ page }) => {
  await restoreLibrary(page, [{ id: 1, title: 'Alpha', status: 0 }]);
  await page.goto('/settings/backup');
  await tile(page, 'Export books').click();
  const report = page.getByTestId('csv-report');
  await expect(report.getByRole('button', { name: 'Download' })).toBeVisible();
  await expect(report).toContainText('To choose the place yourself');
});

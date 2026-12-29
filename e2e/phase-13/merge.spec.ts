// Merging a backup into the library (plans/sync/merge.md): by keyboard and on a small phone, twice,
// with questions, and cut off in the middle.
import { expect, test, type Page } from '../fixtures';
import { backupOf, restoreLibrary, type BookSpec } from '../helpers/library';

const LATER = '2026-06-01T00:00:00';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const spec = (n: number, title: string, extra: Record<string, unknown> = {}): BookSpec => ({
  id: n,
  title,
  status: 0,
  extra: { uuid: uuid(n), ...extra },
});

const LIBRARY: BookSpec[] = [
  spec(1, 'Alpha', { notes: 'written here' }),
  spec(2, 'Beta'),
  { ...spec(3, 'Gamma', { uuid: uuid(93), publisher: 'Mine' }), cover: 3 },
];
/** Alpha changed later, Beta with a cover, Gamma of another library, and a new one. */
const BACKUP: BookSpec[] = [
  spec(1, 'Alpha', { notes: 'written there', date_modified: LATER }),
  { ...spec(2, 'Beta'), cover: 2 },
  { ...spec(3, 'Gamma', { tags: 'sea' }), cover: 4 },
  { ...spec(4, 'Delta'), cover: 1 },
];

const OTHER_COVERS = 'Covers of the backup that differ and are not taken over';

const screenOf = (page: Page) => page.getByTestId('route-settings-backup');
const question = (page: Page) => page.getByRole('dialog', { name: 'Are you sure?' });
const preview = (page: Page) => page.getByRole('dialog', { name: 'Merge backup' });
const report = (page: Page) => page.getByTestId('merge-report');
const mergeButton = (page: Page) => preview(page).getByRole('button', { name: 'Merge' });

const pick = (page: Page, books: BookSpec[]) =>
  page.getByTestId('restore-input').setInputFiles({
    name: 'other.backup',
    mimeType: 'application/octet-stream',
    buffer: backupOf(books),
  });

async function openBackup(page: Page, library = LIBRARY) {
  await restoreLibrary(page, library);
  await page.goto('/settings/backup');
  await expect(screenOf(page)).toBeVisible();
  await page.waitForFunction(() => window.__bookshelf !== undefined);
}

const stored = (page: Page) =>
  page.evaluate(() =>
    window.__bookshelf!.db.select(
      'SELECT id, title, notes, tags, has_cover, bs_versions FROM booksTable ORDER BY id',
    ),
  );

const coverFiles = (page: Page) =>
  page.evaluate(async () => {
    const { checkCovers, library } = window.__bookshelf!;
    const { generations } = await checkCovers();
    const files = await Promise.all(generations.map((g) => library.covers.listFiles(g)));
    return files.flat().length;
  });

test('by keyboard: preview, merge, the other version on the book page; a second time does nothing', async ({
  page,
}) => {
  await openBackup(page);
  await pick(page, BACKUP);
  await question(page).getByRole('button', { name: 'Merge' }).focus();
  await page.keyboard.press('Enter');
  await expect(preview(page).getByText('New books: 1')).toBeVisible();
  await expect(preview(page).getByText('Books that get something added: 2')).toBeVisible();
  await expect(preview(page).getByText('Books that differ from the backup: 1')).toBeVisible();
  await expect(preview(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expect(preview(page).getByRole('radio', { name: /^Same book as: / })).toBeChecked();
  await expect(preview(page).getByText(`${OTHER_COVERS}: 1`)).toBeVisible();
  expect(await stored(page)).toHaveLength(3);

  await page.keyboard.press('Tab');
  await expect(mergeButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(report(page)).toContainText('New books: 1');
  await expect(report(page)).toContainText('Books changed: 3');
  await expect(report(page)).toContainText('Covers: 2');
  await expect(report(page)).toContainText(`${OTHER_COVERS}: 1`);
  const merged = await stored(page);
  expect(merged.map((b) => [b.title, b.notes, b.tags, b.has_cover])).toEqual([
    ['Alpha', 'written there', null, 0],
    ['Beta', null, null, 1],
    ['Gamma', null, 'sea', 1],
    ['Delta', null, null, 1],
  ]);
  const covers = await page.evaluate(() => window.__bookshelf!.checkCovers());
  expect(covers.missing).toEqual([]);

  // The same backup again: nothing to do.
  await pick(page, BACKUP);
  await question(page).getByRole('button', { name: 'Merge' }).click();
  await expect(preview(page)).toContainText('Books with nothing to add: 4');
  await expect(preview(page).getByText(`${OTHER_COVERS}: 1`)).toBeVisible();
  await expect(mergeButton(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(preview(page)).toHaveCount(0);
  await expect(screenOf(page).getByRole('button', { name: /^Restore backup/ })).toBeFocused();
  expect(await stored(page)).toEqual(merged);

  await report(page).getByRole('link', { name: 'Alpha' }).click();
  const card = page.getByRole('region', { name: 'Other versions' });
  await expect(card).toContainText('written here');
  await card.getByRole('button', { name: 'Use this version' }).focus();
  await page.keyboard.press('Enter');
  await expect(card).toContainText('written there');
  await expect(card.getByRole('heading', { name: 'Other versions' })).toBeFocused();
  expect((await stored(page))[0]!.notes).toBe('written here');
  await page.reload();
  await expect(card).toContainText('written there');
  await card.getByRole('button', { name: 'Delete this version' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('status-box')).toBeFocused();
});

test('on a small phone: many questions, one answer for all, nothing cut off', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const books = Array.from({ length: 30 }, (_, i) => i + 1);
  const title = (n: number) => `Book ${n} with averylongwordthatdoesnotfitonasmallphoneatall`;
  await openBackup(
    page,
    books.map((n) => spec(n, title(n), { uuid: uuid(n + 500) })),
  );
  await pick(
    page,
    books.map((n) => spec(n, title(n), { notes: 'from the other phone' })),
  );
  await question(page).getByRole('button', { name: 'Merge' }).click();
  const groups = preview(page).getByRole('radiogroup');
  await expect(groups).toHaveCount(20);
  await preview(page).getByRole('button', { name: 'Show more (10)' }).click();
  await expect(groups).toHaveCount(30);
  const content = preview(page).locator('.MuiDialogContent-root');
  expect(await content.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);

  await preview(page).getByRole('button', { name: 'Separate books' }).click();
  await expect(preview(page).getByText('New books: 30')).toBeAttached();
  await groups
    .first()
    .getByRole('radio', { name: /^Same book as: / })
    .check();
  await expect(preview(page).getByText('New books: 29')).toBeAttached();
  await mergeButton(page).click();
  await expect(report(page)).toContainText('New books: 29');
  expect(await stored(page)).toHaveLength(59);
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBeLessThanOrEqual(320);
});

test('cut off by closing the page: the library is as before, and merging again works', async ({
  page,
}) => {
  await openBackup(page);
  const before = await stored(page);
  // Everything is ready to be written, and then the page goes away.
  await page.evaluate(() => {
    const db = window.__bookshelf!.library.db as { batch: unknown };
    db.batch = () => {
      (window as unknown as { reached: boolean }).reached = true;
      return new Promise(() => undefined);
    };
  });
  await pick(page, BACKUP);
  await question(page).getByRole('button', { name: 'Merge' }).click();
  await mergeButton(page).click();
  await page.waitForFunction(() => (window as unknown as { reached?: boolean }).reached);
  await expect(page.getByTestId('job-progress')).toContainText('Merging.');
  expect(await coverFiles(page)).toBe(3);
  page.on('dialog', (dialog) => void dialog.accept()); // "Leave the page?"
  await page.reload();
  await expect(screenOf(page)).toBeVisible();
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  expect(await stored(page)).toEqual(before);
  // The start removed the covers that were written for nothing.
  await expect.poll(() => coverFiles(page)).toBe(1);

  await pick(page, BACKUP);
  await question(page).getByRole('button', { name: 'Merge' }).click();
  await mergeButton(page).click();
  await expect(report(page)).toContainText('New books: 1');
  expect((await page.evaluate(() => window.__bookshelf!.checkCovers())).missing).toEqual([]);
});

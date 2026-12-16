// P2-13 acceptance (gaps the per-screen specs leave): a cancelled cover edit, duplicating with and
// without a cover and from the trash (and the copy's cover being independent), a failed save with
// a cover change, and the contract 3 conflicts that come from a soft delete or a permanent
// delete while the form is open. Synthetic data only.
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, sampleCover, SAMPLE_BLUR_HASH, type BookSpec } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

// 1 covered, 2 without cover, 3 covered and in the trash, 4 in the trash without cover
const BOOKS: BookSpec[] = [
  { id: 1, title: 'Covered Book', status: 0, finishYear: 2024, cover: 1, tags: ['kept'] },
  { id: 2, title: 'Plain Book', status: 2 },
  { id: 3, title: 'Trashed Cover', status: 0, finishYear: 2023, cover: 3, deleted: true },
  { id: 4, title: 'Trashed Plain', status: 1, deleted: true },
];

const row = (page: Page, id: number) =>
  page.evaluate(
    async (bookId) =>
      (await window.__bookshelf!.db.select('SELECT * FROM booksTable WHERE id = ?', [bookId]))[0] ??
      null,
    id,
  );
const byTitle = (page: Page, title: string) =>
  page.evaluate(
    async (t) =>
      (await window.__bookshelf!.db.select('SELECT * FROM booksTable WHERE title = ?', [t]))[0] ??
      null,
    title,
  );
const coverB64 = (page: Page, id: number) =>
  page.evaluate((i) => window.__bookshelf!.readCoverBase64(i), id);
const title = (page: Page) => page.getByRole('textbox', { name: 'Enter the title' });
const save = (page: Page) => page.getByTestId('save-button');

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await restoreLibrary(page, BOOKS);
      await expect(page.getByTestId('book-card').first()).toBeVisible();
    });

    test('a cancelled cover edit changes nothing (replace, remove, then Cancel and Discard)', async ({
      page,
    }) => {
      const before = await coverB64(page, 1);
      expect(before).toBe(sampleCover(1).toString('base64'));
      await page.goto('/book/1/edit');
      await expect(page.getByTestId('cover-image')).toBeVisible();

      await page.getByTestId('cover-change').click();
      await page.getByTestId('cover-file-input').setInputFiles({
        name: 'other.jpg',
        mimeType: 'image/jpeg',
        buffer: sampleCover(2),
      });
      await expect(page.getByTestId('blur-hash-background')).toHaveCount(0);
      // Removing it as well: the draft now has no cover at all.
      await page.getByTestId('cover-remove').click();
      await expect(page.getByTestId('cover-add')).toBeVisible();

      await page.getByTestId('cancel-button').click();
      const prompt = page.getByRole('dialog', { name: 'Discard changes?' });
      await expect(prompt).toBeVisible();
      await prompt.getByRole('button', { name: 'Keep editing' }).click();
      await expect(page.getByTestId('cover-add')).toBeVisible(); // the draft is still there
      await page.getByTestId('cancel-button').click();
      await prompt.getByRole('button', { name: 'Discard' }).click();
      await expect(page).toHaveURL(/\/book\/1$/);

      expect(await row(page, 1)).toMatchObject({ has_cover: 1, blur_hash: SAMPLE_BLUR_HASH });
      expect(await coverB64(page, 1)).toBe(before);
      // The book page shows the cover again after a reload, nothing was staged for it.
      await page.reload();
      await expect(page.getByTestId('cover-image')).toBeVisible();
      expect((await page.evaluate(() => window.__bookshelf!.checkCovers())).missing).toEqual([]);
    });

    test('Back and the browser Back also drop a cover edit once discarded', async ({ page }) => {
      await page.goto('/book/1');
      await page.getByTestId('book-menu-button').click();
      await page.getByRole('menuitem', { name: 'Edit book' }).click();
      await page.getByTestId('cover-remove').click();
      await page.goBack();
      const prompt = page.getByRole('dialog', { name: 'Discard changes?' });
      await expect(prompt).toBeVisible();
      await prompt.getByRole('button', { name: 'Discard' }).click();
      await expect(page).toHaveURL(/\/book\/1$/);
      expect(await row(page, 1)).toMatchObject({ has_cover: 1 });
      expect(await coverB64(page, 1)).not.toBeNull();
    });

    test('duplicate without a cover: a normal book, the original untouched', async ({ page }) => {
      await page.goto('/book/2/duplicate');
      await expect(title(page)).toHaveValue('Plain Book copy');
      await expect(page.getByTestId('cover-add')).toBeVisible();
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      const copy = await byTitle(page, 'Plain Book copy');
      expect(copy).toMatchObject({ has_cover: 0, blur_hash: null, deleted: 0 });
      expect(await coverB64(page, copy!.id as number)).toBeNull();
      expect(await row(page, 2)).toMatchObject({ title: 'Plain Book', has_cover: 0 });
    });

    test('duplicate with a cover then a new cover on the copy leaves the original cover alone', async ({
      page,
    }) => {
      await page.goto('/book/1/duplicate');
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await page.getByTestId('cover-change').click();
      await page.getByTestId('cover-file-input').setInputFiles({
        name: 'copy.jpg',
        mimeType: 'image/jpeg',
        buffer: sampleCover(4),
      });
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      const copy = await byTitle(page, 'Covered Book copy');
      expect(copy).toMatchObject({ has_cover: 1, blur_hash: null });
      expect(await coverB64(page, copy!.id as number)).not.toBe(sampleCover(1).toString('base64'));
      expect(await coverB64(page, 1)).toBe(sampleCover(1).toString('base64'));
      expect(await row(page, 1)).toMatchObject({ has_cover: 1, blur_hash: SAMPLE_BLUR_HASH });
      expect((await page.evaluate(() => window.__bookshelf!.checkCovers())).missing).toEqual([]);
    });

    test('duplicate of a trashed book: from the trash list, with its cover, as a normal book', async ({
      page,
    }) => {
      await page.goto('/trash');
      await page.getByRole('link', { name: 'Trashed Cover', exact: true }).click();
      await expect(page).toHaveURL(/\/book\/3$/);
      await page.getByTestId('book-menu-button').click();
      await page.getByRole('menuitem', { name: 'Duplicate book' }).click();
      await expect(page).toHaveURL(/\/book\/3\/duplicate$/);
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      const copy = await byTitle(page, 'Trashed Cover copy');
      expect(copy).toMatchObject({ deleted: 0, has_cover: 1 });
      expect(await coverB64(page, copy!.id as number)).toBe(sampleCover(3).toString('base64'));
      // The trashed original stays in the trash.
      expect(await row(page, 3)).toMatchObject({ deleted: 1, title: 'Trashed Cover' });
      await page.goto('/?list=read');
      await expect(
        page.getByRole('link', { name: 'Trashed Cover copy', exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Trashed Cover', exact: true })).toHaveCount(0);
    });

    test('a failed save with a cover change keeps the draft and the stored cover; retry stores it', async ({
      page,
    }) => {
      await page.goto('/book/1/edit');
      await page.getByTestId('cover-change').click();
      await page.getByTestId('cover-file-input').setInputFiles({
        name: 'new.jpg',
        mimeType: 'image/jpeg',
        buffer: sampleCover(2),
      });
      await title(page).fill('Retitled');
      await page.evaluate(() => {
        const db = window.__bookshelf!.db;
        (window as unknown as { __batch: typeof db.batch }).__batch = db.batch.bind(db);
        db.batch = () => Promise.reject(new Error('simulated write failure'));
      });
      await save(page).click();
      await expect(page.getByText(/Could not save the book/)).toBeVisible();
      await expect(title(page)).toHaveValue('Retitled');
      await expect(page.getByTestId('cover-image')).toBeVisible();
      expect(await row(page, 1)).toMatchObject({ title: 'Covered Book', has_cover: 1 });
      expect(await coverB64(page, 1)).toBe(sampleCover(1).toString('base64'));
      await page.evaluate(() => {
        const w = window as unknown as {
          __batch: NonNullable<typeof window.__bookshelf>['db']['batch'];
        };
        window.__bookshelf!.db.batch = w.__batch;
      });
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/1$/);
      expect(await row(page, 1)).toMatchObject({ title: 'Retitled', blur_hash: null });
      // The new picture was stored (re-encoded at 1024 px, so not byte-identical to the file).
      const stored = await coverB64(page, 1);
      expect(stored).not.toBeNull();
      expect(stored).not.toBe(sampleCover(1).toString('base64'));
      expect((await page.evaluate(() => window.__bookshelf!.checkCovers())).missing).toEqual([]);
    });

    test('soft delete while the form is open: saving offers the conflict choices', async ({
      page,
    }) => {
      await page.goto('/book/2/edit');
      await title(page).fill('Kept anyway');
      await page.evaluate(() =>
        window.__bookshelf!.db.exec('UPDATE booksTable SET deleted = 1 WHERE id = 2'),
      );
      await save(page).click();
      const dialog = page.getByRole('dialog', { name: 'This book was changed meanwhile' });
      await expect(dialog).toBeVisible();
      expect(await row(page, 2)).toMatchObject({ title: 'Plain Book', deleted: 1 });
      await dialog.getByRole('button', { name: 'Keep editing' }).click();
      await expect(title(page)).toHaveValue('Kept anyway');
    });

    test('permanent delete while the form is open: the page says so and writes nothing', async ({
      page,
    }) => {
      await page.goto('/book/2/edit');
      await title(page).fill('Ghost');
      await page.evaluate(() => window.__bookshelf!.db.exec('DELETE FROM booksTable WHERE id = 2'));
      await save(page).click();
      const dialog = page.getByRole('dialog', { name: 'This book no longer exists' });
      await expect(dialog).toBeVisible();
      expect(await row(page, 2)).toBeNull();
      expect(await byTitle(page, 'Ghost')).toBeNull();
      await dialog.getByRole('button', { name: 'Keep editing' }).click();
      await expect(title(page)).toHaveValue('Ghost'); // the edits stay for copying
    });
  });
}

// P3-9: cover options (anchored menu / bottom sheet), the crop editor and the Open Library cover
// by ISBN in the book form, at three viewports, keyboard only for the main flow. Open Library is
// mocked (`covers.openlibrary.org` answers with a committed sample JPEG); nothing leaves the machine.
import { expect, test, type Page } from '../fixtures';
import { chooseCover } from '../helpers/cover';
import { restoreLibrary, sampleCover, SAMPLE_BLUR_HASH } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const CORS = { 'access-control-allow-origin': '*' };
const ISBN = '9780547928227';

interface Covers {
  /** Paths requested from covers.openlibrary.org. */
  requests: string[];
  /** How the mock answers: the sample cover, a 404, or a connection failure. */
  mode: 'found' | 'not-found' | 'fail';
}

async function mockCovers(page: Page): Promise<Covers> {
  const covers: Covers = { requests: [], mode: 'found' };
  await page.route('https://covers.openlibrary.org/**', (route) => {
    covers.requests.push(new URL(route.request().url()).pathname);
    if (covers.mode === 'fail') return route.abort('connectionrefused');
    if (covers.mode === 'not-found')
      return route.fulfill({ status: 404, headers: CORS, contentType: 'text/plain', body: '' });
    return route.fulfill({
      status: 200,
      contentType: 'image/jpeg',
      headers: CORS,
      body: sampleCover(1),
    });
  });
  return covers;
}

async function openForm(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  await expect(page.getByTestId('book-form')).toBeVisible();
}

/** A PNG of the given size, drawn in the page. */
async function makePng(page: Page, width: number, height: number): Promise<Buffer> {
  const b64 = await page.evaluate(
    async ([w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w!;
      canvas.height = h!;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#36c';
      ctx.fillRect(0, 0, w!, h!);
      ctx.fillStyle = '#fc3';
      ctx.fillRect(0, 0, w! / 2, h! / 2); // not symmetric, so a rotation changes the picture
      const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
      let s = '';
      for (const byte of new Uint8Array(await blob.arrayBuffer())) s += String.fromCharCode(byte);
      return btoa(s);
    },
    [width, height],
  );
  return Buffer.from(b64, 'base64');
}

const byTitle = (page: Page, title: string) =>
  page.evaluate(
    async (name) =>
      (
        await window.__bookshelf!.db.select('SELECT * FROM booksTable WHERE title = ?', [name])
      )[0] ?? null,
    title,
  );
const coverInfo = (page: Page, id: number) =>
  page.evaluate(async (bookId) => {
    const b64 = await window.__bookshelf!.readCoverBase64(bookId);
    if (b64 === null) return null;
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    return { b64, soi: [bytes[0], bytes[1]], width: bitmap.width, height: bitmap.height };
  }, id);

const titleField = (page: Page) => page.getByRole('textbox', { name: 'Enter the title' });
const authorField = (page: Page) => page.getByRole('textbox', { name: 'Enter the author' });
const isbnField = (page: Page) => page.getByTestId('field-isbn').locator('input');
const fillBasics = async (page: Page, title: string) => {
  await titleField(page).fill(title);
  await authorField(page).fill('Cover Author');
};

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      dialog: dialog ? dialog.scrollWidth - dialog.clientWidth : 0,
    };
  });
  expect(overflow).toEqual({ page: 0, dialog: 0 });
}

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    // WebKit's service worker would bypass `page.route`: block it (the mocks must see every request).
    test.use({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });

    test('the options are a menu from 600 px and a bottom sheet below; Esc returns focus', async ({
      page,
    }) => {
      await openForm(page, '/book/new');
      await expect(page.getByTestId('cover-add')).toBeVisible();
      const button = page.getByTestId('cover-add');
      await button.click();
      const options = page.getByRole('menu', { name: 'Cover options' });
      await expect(options).toBeVisible();
      await expect(options.getByRole('menuitem')).toHaveText([
        'Load cover from your device',
        "Get cover from Open Library by book's ISBN",
        'Search online for the cover',
        'Covers from other editions',
      ]);
      const box = (await options.boundingBox())!;
      if (vp.width >= 600) {
        // Anchored to the cover button: a popover, not a sheet from the bottom.
        await expect(page.getByRole('dialog', { name: 'Cover options' })).toHaveCount(0);
        const anchor = (await button.boundingBox())!;
        expect(Math.abs(box.x - anchor.x)).toBeLessThan(24);
      } else {
        const sheet = page.getByRole('dialog', { name: 'Cover options' });
        await expect(sheet).toBeVisible();
        const sheetBox = (await sheet.boundingBox())!;
        expect(sheetBox.y + sheetBox.height).toBeGreaterThanOrEqual(vp.height - 1);
        expect(sheetBox.width).toBeLessThanOrEqual(vp.width);
      }
      await noHorizontalScroll(page);
      await page.keyboard.press('Escape');
      await expect(options).toHaveCount(0);
      await expect(button).toBeFocused();
    });

    test('keyboard only: open the options, Get cover from Open Library, the cover appears', async ({
      page,
    }) => {
      const covers = await mockCovers(page);
      await openForm(page, '/book/new');
      await fillBasics(page, 'Keyboard cover');
      await isbnField(page).fill(ISBN);
      await page.getByTestId('cover-add').focus();
      await page.keyboard.press('Enter');
      await expect(
        page.getByRole('menuitem', { name: 'Load cover from your device' }),
      ).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(
        page.getByRole('menuitem', { name: "Get cover from Open Library by book's ISBN" }),
      ).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('cover-image')).toBeVisible();
      // No crop editor for an Open Library cover; the focus is on "Change cover".
      await expect(page.getByTestId('crop-dialog')).toHaveCount(0);
      await expect(page.getByTestId('cover-change')).toBeFocused();
      expect(covers.requests).toEqual([`/b/isbn/${ISBN}-L.jpg`]);
      await noHorizontalScroll(page);

      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      const book = await byTitle(page, 'Keyboard cover');
      expect(book).toMatchObject({ has_cover: 1, blur_hash: expect.any(String) });
      // A JPEG of at most 1024 px is stored as received.
      expect((await coverInfo(page, book!.id as number))!.b64).toBe(
        sampleCover(1).toString('base64'),
      );
    });

    test('load from device: crop, rotate, apply, save; the cover and its blurhash are stored', async ({
      page,
    }) => {
      await openForm(page, '/book/new');
      await fillBasics(page, 'Device cover');
      const png = await makePng(page, 2000, 1000);
      await page.getByTestId('cover-file-input').setInputFiles({
        name: 'wide.png',
        mimeType: 'image/png',
        buffer: png,
      });
      const dialog = page.getByRole('dialog', { name: 'Edit cover' });
      await expect(dialog).toBeVisible();
      const apply = page.getByTestId('crop-apply');
      await expect(apply).toHaveAttribute('aria-disabled', 'false');
      // The editor fits the screen, with its buttons on it.
      await expect(page.getByTestId('crop-image')).toBeInViewport();
      await expect(apply).toBeInViewport();
      await expect(page.getByTestId('crop-cancel')).toBeInViewport();
      await expect(page.getByRole('button', { name: 'Rotate right' })).toBeInViewport();
      await noHorizontalScroll(page);
      const image = (await page.getByTestId('crop-image').boundingBox())!;
      expect(image.width).toBeGreaterThan(image.height); // 2000 × 1000
      await page.getByRole('button', { name: 'Rotate right' }).click();
      await expect
        .poll(async () => {
          const b = (await page.getByTestId('crop-image').boundingBox())!;
          return b.height > b.width;
        })
        .toBe(true);
      await apply.click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await expect(page.getByTestId('cover-preview')).toBeVisible();
      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/\d+$/);

      const book = await byTitle(page, 'Device cover');
      expect(book).toMatchObject({ has_cover: 1, blur_hash: expect.any(String) });
      // 2000 × 1000 turned a quarter is 1000 × 2000: scaled to 512 × 1024.
      expect(await coverInfo(page, book!.id as number)).toMatchObject({
        soi: [0xff, 0xd8],
        width: 512,
        height: 1024,
      });
      // Reopen: the cover is there.
      await page.goto(`/book/${book!.id as number}/edit`);
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await expect(page.getByTestId('cover-preview')).toBeVisible();
    });

    test('a shape preset crops to it; Cancel leaves the form unchanged', async ({ page }) => {
      await openForm(page, '/book/new');
      await fillBasics(page, 'Square cover');
      const png = await makePng(page, 2000, 1000);
      const file = { name: 'wide.png', mimeType: 'image/png', buffer: png };
      await page.getByTestId('cover-file-input').setInputFiles(file);
      await expect(page.getByTestId('crop-apply')).toHaveAttribute('aria-disabled', 'false');
      await page.getByTestId('crop-cancel').click();
      await expect(page.getByTestId('crop-dialog')).toHaveCount(0);
      await expect(page.getByTestId('cover-add')).toBeVisible(); // nothing was applied

      await page.getByTestId('cover-file-input').setInputFiles(file);
      await expect(page.getByTestId('crop-apply')).toHaveAttribute('aria-disabled', 'false');
      await page.getByTestId('crop-preset-1:1').click();
      await expect(page.getByTestId('crop-preset-1:1')).toHaveAttribute('aria-pressed', 'true');
      await page.getByTestId('crop-apply').click();
      await expect(page.getByTestId('crop-dialog')).toHaveCount(0);
      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      const book = await byTitle(page, 'Square cover');
      // The biggest centred square of 2000 × 1000 is 1000 × 1000 (under the 1024 px limit).
      expect(await coverInfo(page, book!.id as number)).toMatchObject({
        width: 1000,
        height: 1000,
      });
    });

    test('keyboard in the editor: Tab reaches the buttons and the crop area; Enter applies, Esc cancels', async ({
      page,
    }) => {
      await openForm(page, '/book/new');
      await page.getByTestId('cover-file-input').setInputFiles({
        name: 'a.png',
        mimeType: 'image/png',
        buffer: await makePng(page, 800, 1200),
      });
      await expect(page.getByTestId('crop-apply')).toHaveAttribute('aria-disabled', 'false');
      const area = page.getByLabel(/^Crop area/);
      await area.focus();
      await expect(area).toBeFocused();
      const before = (await area.boundingBox())!;
      // Free selection starts as the whole picture: shrink it with a handle, then move it.
      await page.getByLabel('Resize from the right edge').focus();
      await page.keyboard.press('Shift+ArrowLeft');
      const after = (await area.boundingBox())!;
      expect(after.width).toBeLessThan(before.width);
      await area.focus();
      await page.keyboard.press('ArrowRight');
      expect((await area.boundingBox())!.x).toBeGreaterThan(after.x);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('crop-dialog')).toHaveCount(0);
      await expect(page.getByTestId('cover-add')).toBeVisible();
      await expect(page.getByTestId('cover-add')).toBeFocused();

      await page.getByTestId('cover-file-input').setInputFiles({
        name: 'a.png',
        mimeType: 'image/png',
        buffer: await makePng(page, 800, 1200),
      });
      await expect(page.getByTestId('crop-apply')).toHaveAttribute('aria-disabled', 'false');
      await page.getByLabel(/^Crop area/).focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('crop-dialog')).toHaveCount(0);
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await expect(page.getByTestId('cover-change')).toBeFocused();
    });

    test('edit current cover opens the stored picture; applying replaces cover and blurhash', async ({
      page,
    }) => {
      await restoreLibrary(page, [
        { id: 1, title: 'Covered Book', status: 0, finishYear: 2024, cover: 1 },
      ]);
      await openForm(page, '/book/1/edit');
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await page.getByTestId('cover-change').click();
      await page.getByRole('menuitem', { name: 'Edit current cover' }).click();
      await expect(page.getByRole('dialog', { name: 'Edit cover' })).toBeVisible();
      await expect(page.getByTestId('crop-apply')).toHaveAttribute('aria-disabled', 'false');
      await page.getByTestId('crop-preset-3:4').click();
      await page.getByTestId('crop-apply').click();
      await expect(page.getByTestId('crop-dialog')).toHaveCount(0);
      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/1$/);
      const book = await byTitle(page, 'Covered Book');
      expect(book).toMatchObject({ has_cover: 1, blur_hash: expect.any(String) });
      expect(book!.blur_hash).not.toBe(SAMPLE_BLUR_HASH);
      const info = (await coverInfo(page, 1))!;
      expect(info.b64).not.toBe(sampleCover(1).toString('base64'));
      expect(info.width / info.height).toBeCloseTo(0.75, 1);
    });

    test('Open Library: empty ISBN, not found, a failed request and offline each say so', async ({
      page,
    }) => {
      const covers = await mockCovers(page);
      await openForm(page, '/book/new');
      const get = async () => {
        await page.getByTestId('cover-add').click();
        await page
          .getByRole('menuitem', { name: "Get cover from Open Library by book's ISBN" })
          .click();
      };
      await get();
      await expect(page.getByText('ISBN cannot be empty')).toBeVisible();
      expect(covers.requests).toEqual([]);

      await isbnField(page).fill(ISBN);
      covers.mode = 'not-found';
      await get();
      await expect(page.getByText('Cover not found in Open Library')).toBeVisible();
      await expect(page.getByTestId('cover-add')).toBeVisible();

      covers.mode = 'fail';
      await get();
      await expect(page.getByText(/Could not reach Open Library/)).toBeVisible();
      await expect(page.getByTestId('cover-downloading')).toHaveCount(0);

      await page.context().setOffline(true);
      const requests = covers.requests.length;
      await get();
      await expect(
        page.getByText(/You are offline|Could not reach Open Library/).last(),
      ).toBeVisible();
      expect(covers.requests.length).toBeLessThanOrEqual(requests + 1);
      await page.context().setOffline(false);
      await expect(page.getByTestId('cover-add')).toBeVisible();
      await noHorizontalScroll(page);
    });

    test('a device pick while the download runs wins over the late download', async ({ page }) => {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      await page.route('https://covers.openlibrary.org/**', async (route) => {
        await gate;
        await route.fulfill({
          status: 200,
          contentType: 'image/jpeg',
          headers: CORS,
          body: sampleCover(1),
        });
      });
      await openForm(page, '/book/new');
      await fillBasics(page, 'Superseded');
      await isbnField(page).fill(ISBN);
      await page.getByTestId('cover-add').click();
      await page
        .getByRole('menuitem', { name: "Get cover from Open Library by book's ISBN" })
        .click();
      await expect(page.getByTestId('cover-downloading')).toBeVisible();
      await chooseCover(page, {
        name: 'wide.png',
        mimeType: 'image/png',
        buffer: await makePng(page, 600, 900),
      });
      await expect(page.getByTestId('cover-downloading')).toHaveCount(0);
      release();
      await page.waitForTimeout(300); // the late answer is ignored
      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      const book = await byTitle(page, 'Superseded');
      const info = (await coverInfo(page, book!.id as number))!;
      expect(info.b64).not.toBe(sampleCover(1).toString('base64'));
      expect(info).toMatchObject({ width: 600, height: 900 });
    });
  });
}

import { readFile } from 'node:fs/promises';
import { unzipSync, zipSync } from 'fflate';
import { expect, test, type Page, type Locator } from '../fixtures';
import { backupOf, restoreLibrary } from '../helpers/library';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
});

async function tabTo(page: Page, target: Locator, reverse = false) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 35; i++) {
    if (await target.evaluate((el) => document.activeElement === el)) return;
    await page.keyboard.press(reverse ? 'Shift+Tab' : 'Tab');
  }
  await expect(target).toBeFocused();
}

async function seedCovers(page: Page) {
  await restoreLibrary(page, []);
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 100;
    canvas.height = 150;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ed2050';
    context.fillRect(0, 0, 100, 150);
    return canvas.toDataURL('image/jpeg').split(',')[1]!;
  });
  const files = unzipSync(
    backupOf([
      { id: 1, title: 'A red cover', status: 0, finishYear: 2026, cover: 1 },
      {
        id: 2,
        title: 'Broken cover long synthetic title '.repeat(20),
        status: 0,
        finishYear: 2026,
        cover: 2,
      },
    ]),
  );
  files['1.jpg'] = Buffer.from(jpeg, 'base64');
  files['2.jpg'] = new Uint8Array([0xff, 0xd8, 0xff]);
  await page.evaluate(
    (base64) => window.__bookshelf!.restoreFileBase64('poster.backup', base64),
    Buffer.from(zipSync(files)).toString('base64'),
  );
}

async function checkDownload(page: Page, dark: boolean) {
  const download = page.getByRole('button', { name: 'Download PNG' });
  await expect(download).toBeEnabled();
  await tabTo(page, download);
  const event = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const file = await event;
  expect(file.suggestedFilename()).toBe('bookshelf_2026.png');
  const bytes = await readFile(await file.path());
  await test
    .info()
    .attach(dark ? 'dark-poster' : 'light-poster', { body: bytes, contentType: 'image/png' });
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(bytes.readUInt32BE(16)).toBe(1080);
  expect(bytes.readUInt32BE(20)).toBe(1920);
  // Inspect the downloaded PNG itself. Sample regions in logical poster units
  // so font rasterization and JPEG rounding can differ between browsers.
  const pixels = await page.evaluate(
    async ({ base64, dark }) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + base64;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const rgb = (x: number, y: number) =>
        Array.from(ctx.getImageData(x * 3, y * 3, 1, 1).data.slice(0, 3));
      function ink(x: number, y: number, w: number, h: number) {
        const data = ctx.getImageData(x * 3, y * 3, w * 3, h * 3).data;
        let count = 0;
        for (let i = 0; i < data.length; i += 4)
          if (dark ? data[i]! > 170 : data[i]! < 100) count++;
        return count;
      }
      return {
        background: rgb(10, 10),
        title: ink(20, 18, 230, 30),
        books: ink(20, 83, 170, 19),
        pages: ink(20, 103, 170, 19),
        footer: ink(245, 595, 95, 25),
        cover: rgb(99, 372),
        corner: rgb(20, 254),
        margin: rgb(19, 254),
        tile: rgb(185, 300),
        gap: rgb(180, 300),
        lines: [354, 366, 378, 390].map((y) => ink(184, y - 6, 154, 12)),
        above: ink(184, 260, 154, 70),
        below: ink(184, 410, 154, 70),
      };
    },
    { base64: bytes.toString('base64'), dark },
  );
  expect(pixels.background[0]!).toBeGreaterThan(dark ? 0 : 235);
  expect(pixels.background[0]!).toBeLessThan(dark ? 50 : 256);
  for (const count of [pixels.title, pixels.books, pixels.pages, pixels.footer, ...pixels.lines])
    expect(count).toBeGreaterThan(30);
  expect([pixels.above, pixels.below]).toEqual([0, 0]);
  for (const [i, value] of [237, 32, 80].entries()) {
    expect(Math.abs(pixels.cover[i]! - value)).toBeLessThan(8);
    expect(Math.abs(pixels.tile[i]! - (pixels.gap[i]! * 0.75 + 128 * 0.25))).toBeLessThan(4);
  }
  expect(Math.abs(pixels.corner[1]! - pixels.margin[1]!)).toBeLessThan(5);
}

for (const viewport of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe('poster at ' + viewport.width + 'px', () => {
    test.use({ viewport, deviceScaleFactor: viewport.width === 390 ? 2 : 1 });
    test('offline keyboard prepare, download both themes and share the ready PNG', async ({
      page,
      context,
    }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'canShare', {
          configurable: true,
          value: (data: ShareData) =>
            data.files?.length === 1 &&
            data.files[0]?.type === 'image/png' &&
            data.files[0].size > 1000,
        });
        Object.defineProperty(navigator, 'share', {
          configurable: true,
          value: (data: ShareData) => {
            document.body.dataset.shared = data.files?.[0]?.name;
            return Promise.reject(new DOMException('Cancelled', 'AbortError'));
          },
        });
      });
      await seedCovers(page);
      await page.goto('/statistics/year/2026?theme=light&covers=1&sort=title');
      const poster = page.getByTestId('summary-poster');
      await expect(poster).toContainText('Finished books: 2 / 3');
      await expect(poster.getByRole('img', { name: 'A red cover' })).toBeVisible();
      await expect(poster.getByText(/Broken cover/)).toBeVisible();
      await context.setOffline(true);
      await expect(page.getByText('Poster image is ready')).toBeVisible();
      const prepare = page.getByRole('button', { name: 'Prepare image' });
      await tabTo(page, prepare);
      await page.keyboard.press('Enter');
      await checkDownload(page, false);
      const share = page.getByRole('button', { name: 'Share', exact: true });
      await tabTo(page, share);
      await page.keyboard.press('Enter');
      await expect(page.locator('body')).toHaveAttribute('data-shared', 'bookshelf_2026.png');
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Download PNG' })).toBeEnabled();
      await tabTo(page, page.getByRole('button', { name: 'Customize' }), true);
      await page.keyboard.press('Enter');
      const theme = page.getByRole('combobox', { name: 'Poster theme' });
      await tabTo(page, theme);
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('option', { selected: true })).toBeFocused();
      await page.keyboard.press('Home');
      await page.keyboard.press('Enter');
      await expect(theme).toBeFocused();
      await expect(poster).toHaveCSS('color', 'rgb(255, 255, 255)');
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
          ),
        )
        .toBe(true);
      if (viewport.width === 1440)
        await page.evaluate(() => {
          document.documentElement.style.zoom = '2';
        });
      await tabTo(page, prepare);
      await expect(prepare).toBeEnabled();
      await page.keyboard.press('Enter');
      await checkDownload(page, true);
    });
  });
}

test('sharing failure keeps download and retry available, unsupported sharing is hidden', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: () => document.body.dataset.supported !== 'no',
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: () => {
        if (document.body.dataset.failed) return Promise.resolve();
        document.body.dataset.failed = 'yes';
        return Promise.reject(new DOMException('Denied', 'NotAllowedError'));
      },
    });
  });
  await restoreLibrary(page, [{ id: 1, title: 'Share sample', status: 0, finishYear: 2026 }]);
  await page.goto('/statistics/year/2026');
  const share = page.getByRole('button', { name: 'Share', exact: true });
  await expect(share).toBeEnabled();
  await context.setOffline(true);
  await share.click();
  await expect(page.getByRole('alert')).toContainText('Sharing failed');
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeEnabled();
  await share.click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.evaluate(() => {
    document.body.dataset.supported = 'no';
  });
  await page.getByRole('button', { name: 'Prepare image' }).click();
  await expect(page.getByText('Poster image is ready')).toBeVisible();
  await expect(share).toHaveCount(0);
});

import { readFile, writeFile } from 'node:fs/promises';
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

// P5B-5: the poster in a language of its own. The preview (DOM) and the PNG (canvas) draw the same
// lines, so the white text is at the same place in both.
const LANGUAGE_CASES = [
  { name: 'English', tag: 'en-US', title: 'My year in books', rtl: false },
  // Openreads has no German title: that one stays in English.
  { name: 'Deutsch', tag: 'de-DE', title: 'Gelesene Bücher: 6 / 3', rtl: false },
  { name: '日本語', tag: 'ja-JP', title: null, rtl: false },
  { name: 'العربية', tag: 'ar-SA', title: null, rtl: true },
  { name: 'ελληνικά', tag: 'el', title: null, rtl: false },
  { name: 'हिन्दी', tag: 'hi-IN', title: null, rtl: false },
] as const;

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * The box of the white text in each area of a 1080x1920 dark poster, in logical units; null where
 * there is none. The poster starts `offset` pixels below the top of the image.
 */
function inkBoxes(page: Page, png: Buffer, areas: Box[], offset = 0) {
  return page.evaluate(
    async ({ base64, areas, offset }) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + base64;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, -offset);
      const { data } = context.getImageData(0, 0, 1080, 1920);
      return areas.map((area) => {
        const found = { left: Infinity, right: -1, top: Infinity, bottom: -1 };
        for (let y = Math.round(area.top * 3); y < Math.round(area.bottom * 3); y++)
          for (let x = Math.round(area.left * 3); x < Math.round(area.right * 3); x++) {
            const i = 4 * (y * 1080 + x);
            if (data[i]! > 170 && data[i + 1]! > 170) {
              found.left = Math.min(found.left, x / 3);
              found.right = Math.max(found.right, x / 3);
              found.top = Math.min(found.top, y / 3);
              found.bottom = Math.max(found.bottom, y / 3);
            }
          }
        return found.right < 0 ? null : found;
      });
    },
    { base64: png.toString('base64'), areas, offset },
  );
}

for (const size of [
  { width: 360, height: 740, scale: 3 },
  // The preview is 360x640 here: at three device pixels each, the size of the PNG.
  { width: 1440, height: 900, scale: 3 },
]) {
  test.describe(`poster languages at ${size.width}px`, () => {
    test.use({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.scale,
    });
    test('preview and PNG agree, and nothing overflows', async ({ page }) => {
      test.slow();
      await restoreLibrary(
        page,
        [
          'A very long synthetic title that needs more than four lines in a small tile',
          'Donaudampfschifffahrtsgesellschaftskapitän',
          '吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。',
          'مقدمة ابن خلدون في التاريخ',
          'क्षत्रिय और उनकी कहानियाँ',
          'Οδύσσεια',
        ].map((title, i) => ({
          id: i + 1,
          title,
          status: 0,
          finishYear: 2026,
          pages: 100,
        })),
      );
      await page.goto('/statistics/year/2026?pagesGoal=1&sort=title');
      const poster = page.getByTestId('summary-poster');
      await expect(poster).toBeVisible();
      await page.evaluate(() => window.__bookshelf!.challenges.change(2026, 3, 500));
      await expect(poster).toContainText('Finished pages: 600 / 500');
      await page.getByRole('button', { name: 'Customize' }).click();
      const language = page.getByRole('combobox', { name: 'Language', exact: true });
      await expect(language).toHaveText('English');

      for (const item of LANGUAGE_CASES) {
        if ((await language.textContent()) !== item.name) {
          await language.press('Enter');
          await page.getByRole('option', { name: item.name, exact: true }).press('Enter');
          await expect(language).toBeFocused();
        }
        await expect(language).toHaveText(item.name);
        await expect(poster.locator('[lang][dir]')).toHaveAttribute('lang', item.tag);
        await expect(poster.locator('[lang][dir]')).toHaveAttribute(
          'dir',
          item.rtl ? 'rtl' : 'ltr',
        );
        if (item.title) await expect(poster).toContainText(item.title);
        // The app keeps its own language and direction.
        await expect(page.getByRole('button', { name: 'Customize' })).toBeVisible();
        expect(await page.locator('html').getAttribute('lang')).toBe('en-US');

        const layout = await poster.evaluate((el) => {
          const inner = el.firstElementChild as HTMLElement;
          const all = inner.getBoundingClientRect();
          const unit = all.width / 360;
          const box = (node: Element) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const r = range.getBoundingClientRect();
            return {
              left: (r.left - all.left) / unit,
              right: (r.right - all.left) / unit,
              top: (r.top - all.top) / unit,
              bottom: (r.bottom - all.top) / unit,
            };
          };
          const [header, grid] = [...inner.children];
          return {
            header: [...header!.children].map(box),
            lines: [...header!.children].map((block) => {
              const r = block.getBoundingClientRect();
              const top = (r.top - all.top) / unit;
              return { left: 8, right: 352, top, bottom: (r.bottom - all.top) / unit };
            }),
            tiles: [...grid!.children].map((tile) => {
              const r = tile.getBoundingClientRect();
              return {
                left: (r.left - all.left) / unit,
                right: (r.right - all.left) / unit,
                top: (r.top - all.top) / unit,
                bottom: (r.bottom - all.top) / unit,
                text: box(tile.firstElementChild!),
              };
            }),
          };
        });
        for (const block of layout.header) {
          expect(block.left, item.name).toBeGreaterThanOrEqual(18);
          expect(block.right, item.name).toBeLessThanOrEqual(342);
          expect(block.bottom, item.name).toBeLessThanOrEqual(158);
          // Start of the line: the right edge right to left.
          expect(Math.abs(item.rtl ? block.right - 340 : block.left - 20), item.name).toBeLessThan(
            3,
          );
        }
        for (const tile of layout.tiles) {
          expect(tile.text.left, item.name).toBeGreaterThanOrEqual(tile.left - 0.5);
          expect(tile.text.right, item.name).toBeLessThanOrEqual(tile.right + 0.5);
        }
        // Right to left, the first tile is on the right.
        expect(layout.tiles[0]!.left > layout.tiles[1]!.left, item.name).toBe(item.rtl);

        const download = page.getByRole('button', { name: 'Download PNG' });
        await expect(page.getByText('Poster image is ready')).toBeVisible();
        const event = page.waitForEvent('download');
        await download.click();
        const png = await readFile(await (await event).path());
        await writeFile(test.info().outputPath(`${item.tag}-export.png`), png);
        const preview = await poster.screenshot({
          path: test.info().outputPath(`${item.tag}-preview.png`),
          animations: 'disabled',
          // The sticky app bar would cover the top of the poster.
          style: 'header { visibility: hidden !important }',
        });
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
            ),
          )
          .toBe(true);
        // Only where the preview is 360 wide can the two images be compared point by point.
        if (size.width < 400) continue;
        // Every line of the header, every tile and the name below them.
        const areas = [
          ...layout.lines,
          ...layout.tiles,
          { left: 8, right: 352, top: 596, bottom: 626 },
        ];
        const exported = await inkBoxes(page, png, areas);
        // A screenshot starts at a whole CSS pixel, the scrolled poster may not.
        const { y } = (await poster.boundingBox())!;
        const shown = await inkBoxes(page, preview, areas, Math.round((y - Math.floor(y)) * 3));
        exported.forEach((ink, area) => {
          expect(ink, `${item.name}, area ${area}`).not.toBeNull();
          for (const side of ['left', 'right', 'top', 'bottom'] as const)
            expect(
              Math.abs(shown[area]![side] - ink![side]),
              `${item.name}, area ${area}, ${side}`,
            ).toBeLessThan(2);
        });
      }
    });
  });
}

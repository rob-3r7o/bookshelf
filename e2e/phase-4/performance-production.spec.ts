import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type Locator } from '../fixtures';
import { makeBackup, bookEntry } from '../../tests/helpers/synthetic-backup';
import { SAMPLE_BLUR_HASH, backupOf } from '../helpers/library';
import { summaryTileLayout } from '../../src/ui/year-summary-screen/summary-layout';

test.use({ serviceWorkers: 'block' });
test.setTimeout(180_000);
test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
});

const ids = Array.from({ length: 52 }, (_, i) => i + 1);
const title = (id: number) => 'Synthetic covered book ' + id;
const colors = ids.map((id) => [24 + (id % 8) * 28, 24 + Math.floor(id / 8) * 28, 180]);

async function coveredBackup(page: Page, corrupt: boolean) {
  const palette = await page.evaluate(
    (rgb) => {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 24;
      const ctx = canvas.getContext('2d')!;
      return rgb.map((color) => {
        ctx.fillStyle = 'rgb(' + color.join(',') + ')';
        ctx.fillRect(0, 0, 16, 24);
        return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]!;
      });
    },
    [...colors, [240, 20, 20]],
  );
  const covers: Record<number, Uint8Array> = {};
  const books = Array.from({ length: 2000 }, (_, i) => {
    const id = i + 1;
    const jpeg = Buffer.from(palette[Math.min(i, 52)]!, 'base64');
    // JPEG comment carries the ID even for a rejected decode.
    const marker = Buffer.from([255, 216, 255, 254, 0, 4, id >> 8, id & 255]);
    covers[id] = corrupt && id === 1 ? marker : Buffer.concat([marker, jpeg.subarray(2)]);
    return bookEntry(id, {
      title: title(id),
      status: 0,
      deleted: 0,
      pages: 100,
      rating: 40,
      readings: '2026-01-01T00:00:00.000|2026-01-09T00:00:00.000|',
      has_cover: 1,
      blur_hash: SAMPLE_BLUR_HASH,
    });
  });
  return Buffer.from(
    makeBackup({
      books,
      covers,
      challenges: JSON.stringify({ year: 2026, books: 3, pages: null }),
    }),
  ).toString('base64');
}

interface Probe {
  reads: number[];
  files: number[];
  decodes: number[];
  active: number;
  peak: number;
  retained: number;
  peakRetained: number;
  release: () => void;
  headers: string[];
  previewId: (src: string) => number | undefined;
  downloadedHeaders: string[];
}
declare global {
  interface Window {
    p49: Probe;
  }
}

function installProbe() {
  const { db, library } = window.__bookshelf!;
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const imageIds = new Map<string, number>();
  const encoded = new WeakMap<Blob, string[]>();
  const labels = new WeakMap<HTMLCanvasElement, string[]>();
  const probe: Probe = {
    reads: [],
    files: [],
    decodes: [],
    active: 0,
    peak: 0,
    retained: 0,
    peakRetained: 0,
    release,
    headers: [],
    downloadedHeaders: [],
    previewId: (src) => imageIds.get(src),
  };
  window.p49 = probe;
  const select = db.select.bind(db);
  db.select = async (sql, bind) => {
    if (sql.includes('FROM web_covers c WHERE c.book_id = ?')) {
      probe.reads.push(Number(Array.isArray(bind) ? bind[0] : NaN));
      probe.peak = Math.max(probe.peak, ++probe.active);
    }
    return select(sql, bind);
  };
  const idOf = (bytes: Uint8Array) => bytes[6]! * 256 + bytes[7]!;
  const read = library.covers.readFile.bind(library.covers);
  library.covers.readFile = async (...args) => {
    const bytes = await read(...args);
    probe.files.push(idOf(bytes!));
    return bytes;
  };
  const owned = new Map<string, Blob>();
  const create = URL.createObjectURL.bind(URL);
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (object) => {
    const url = create(object);
    if (object instanceof Blob && object.type === 'image/png') {
      probe.downloadedHeaders = encoded.get(object) ?? [];
    } else if (object instanceof Blob) {
      owned.set(url, object);
      probe.retained = owned.size;
      probe.peakRetained = Math.max(probe.peakRetained, owned.size);
    }
    return url;
  };
  URL.revokeObjectURL = (url) => {
    owned.delete(url);
    imageIds.delete(url);
    probe.retained = owned.size;
    revoke(url);
  };
  const decode = HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode = async function () {
    const blob = owned.get(this.src);
    if (!blob) return decode.call(this);
    try {
      const id = idOf(new Uint8Array(await blob.arrayBuffer()));
      imageIds.set(this.src, id);
      probe.decodes.push(id);
      // Start native decoding, but keep the job pending until the test releases it.
      const result = decode.call(this).then(
        () => true,
        () => false,
      );
      await barrier;
      if (!(await result)) throw new Error('Cover decode failed');
    } finally {
      probe.active--;
    }
  };
  const fill = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (...args) {
    if (this.canvas.width === 1080 && this.canvas.height === 1920 && args[2] < 156) {
      probe.headers.push(args[0]);
      const lines = labels.get(this.canvas) ?? [];
      lines.push(args[0]);
      labels.set(this.canvas, lines);
    }
    fill.apply(this, args);
  };
  const encode = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
    const lines = labels.get(this) ?? [];
    encode.call(
      this,
      (blob) => {
        if (blob) encoded.set(blob, lines);
        callback(blob);
      },
      ...args,
    );
  };
}

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 35; i++) {
    if (await target.evaluate((el) => document.activeElement === el)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

async function startCold(page: Page, corrupt = false) {
  // Empty direct entry. No list, dashboard thumbnails or background hash backfill.
  await page.goto('/statistics/year/2026?covers=1');
  await page.waitForFunction(() => !!window.__bookshelf);
  await expect(page.getByTestId('route-year-summary')).toBeVisible();
  const backup = await coveredBackup(page, corrupt);
  await page.evaluate(installProbe);
  const report = await page.evaluate(
    (data) => window.__bookshelf!.restoreFileBase64('cold.backup', data),
    backup,
  );
  expect(report).toMatchObject({ books: 2000, covers: 2000, skipped: [], coversMissing: [] });
  await expect(page.getByText('Poster tiles: 52 of 2000 matching readings')).toBeVisible({
    timeout: 30000,
  });
  await expect.poll(() => page.evaluate(() => window.p49.decodes.length)).toBe(4);
  const customize = page.getByRole('button', { name: 'Customize' });
  await tabTo(page, customize);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('checkbox', { name: 'Show only books with covers' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeDisabled();
  await page.keyboard.press('Enter');
  await expect(customize).toHaveAttribute('aria-expanded', 'false');
}

async function checkJobs(page: Page, expected: number[], retained: number) {
  const probe = await page.evaluate(() => {
    const {
      reads,
      files,
      decodes,
      peak,
      active,
      retained,
      peakRetained,
      headers,
      downloadedHeaders,
    } = window.p49;
    return {
      reads,
      files,
      decodes,
      peak,
      active,
      retained,
      peakRetained,
      headers,
      downloadedHeaders,
    };
  });
  for (const attempts of [probe.reads, probe.files, probe.decodes])
    expect(attempts.sort((a, b) => a - b)).toEqual(expected);
  expect(probe.active).toBe(0);
  expect(probe.peak).toBeLessThanOrEqual(4);
  expect(probe.peakRetained).toBeLessThanOrEqual(expected.length);
  expect(probe.retained).toBe(retained);
  return probe;
}

async function checkExport(page: Page, corrupt = false) {
  await page.evaluate(() => window.p49.release());
  const poster = page.getByTestId('summary-poster');
  const download = page.getByRole('button', { name: 'Download PNG' });
  await expect(download).toBeEnabled({ timeout: 60000 });
  await expect(poster).toContainText('Finished books: 2000 / 3');
  await expect(poster).toContainText('Finished pages: 200000');
  const tiles = poster.locator(':scope > div > div:nth-child(2) > div');
  expect(
    await tiles.evaluateAll((nodes) =>
      nodes.map(
        (el) =>
          el.querySelector('img')?.alt ??
          el.querySelector('[role="img"]')?.getAttribute('aria-label'),
      ),
    ),
  ).toEqual(ids.map(title));
  if (corrupt) {
    const shown = (await tiles.first().innerText()).replace(/\n|…$/g, '');
    expect(shown.length).toBeGreaterThan(5);
    expect(title(1).replaceAll(' ', '').startsWith(shown.replaceAll(' ', ''))).toBe(true);
  }
  await expect(poster.locator('img')).toHaveCount(corrupt ? 51 : 52);
  expect(
    await poster
      .locator('img')
      .evaluateAll((images) =>
        images.map((image) => window.p49.previewId((image as HTMLImageElement).src)),
      ),
  ).toEqual(ids.slice(corrupt ? 1 : 0));
  await tabTo(page, download);
  const event = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const file = await event;
  expect(file.suggestedFilename()).toBe('bookshelf_2026.png');
  const bytes = await readFile(await file.path());
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1920]);
  const probe = await checkJobs(page, ids, corrupt ? 51 : 52);
  expect(probe.downloadedHeaders).toContain('Finished books: 2000 / 3 🏆');
  expect(probe.downloadedHeaders).toContain('Finished pages: 200000');
  const pixels = await page.evaluate(
    async ({ data, grid }) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      function ink(x: number, y: number, w: number, h: number) {
        const bytes = ctx.getImageData(x * 3, y * 3, w * 3, h * 3).data;
        let count = 0;
        for (let i = 0; i < bytes.length; i += 4)
          if (bytes[i]! > 210 && bytes[i + 1]! > 210 && bytes[i + 2]! > 210) count++;
        return count;
      }
      const dx = grid.width + 4,
        dy = grid.height + 4;
      const x0 = (360 - grid.columns * dx + 4) / 2,
        y0 = 156 + (432 - grid.rows * dy + 4) / 2;
      return {
        books: ink(20, 85, 200, 18),
        pages: ink(20, 105, 200, 18),
        fallback: ink(x0, y0, grid.width, grid.height),
        rgb: Array.from({ length: 52 }, (_, i) =>
          Array.from(
            ctx
              .getImageData(
                3 * (x0 + (i % grid.columns) * dx + grid.width / 2),
                3 * (y0 + Math.floor(i / grid.columns) * dy + grid.height / 2),
                1,
                1,
              )
              .data.slice(0, 3),
          ),
        ),
      };
    },
    { data: bytes.toString('base64'), grid: summaryTileLayout(52) },
  );
  expect(pixels.books).toBeGreaterThan(100);
  expect(pixels.pages).toBeGreaterThan(100);
  if (corrupt) expect(pixels.fallback).toBeGreaterThan(30);
  for (let i = corrupt ? 1 : 0; i < 52; i++)
    for (let c = 0; c < 3; c++)
      expect(Math.abs(pixels.rgb[i]![c]! - colors[i]![c]!), 'tile ' + (i + 1)).toBeLessThan(9);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  ).toBe(true);
}

for (const [width, height] of [
  [360, 740],
  [390, 844],
  [1440, 900],
] as const) {
  test(
    'cold 2,000-cover selection, export and keyboard navigation at ' + width + 'px',
    async ({ page }) => {
      await page.setViewportSize({ width, height });
      await startCold(page);
      await checkExport(page);
    },
  );
}
test('corrupt tile stays first through download without pulling tile 53', async ({ page }) => {
  await startCold(page, true);
  await checkExport(page, true);
});

test('restore during decode retires all old jobs and publishes only the new poster', async ({
  page,
}) => {
  await startCold(page);
  const next = backupOf([{ id: 88, title: 'Restored', status: 0, finishYear: 2026, pages: 789 }]);
  await page.evaluate(
    (data) => window.__bookshelf!.restoreFileBase64('next.backup', data),
    next.toString('base64'),
  );
  await expect(page.getByTestId('summary-poster')).toContainText('Finished pages: 789');
  await expect.poll(() => page.evaluate(() => window.p49.retained)).toBe(0);
  await page.evaluate(() => window.p49.release());
  await expect.poll(() => page.evaluate(() => window.p49.active)).toBe(0);
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeEnabled();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  const probe = await checkJobs(page, ids.slice(0, 4), 0);
  expect(probe.headers.filter((x) => x.startsWith('Finished pages:'))).toEqual([
    'Finished pages: 789',
  ]);
});

// Runs only in the 'chromium-camera' project: Chromium with a fake camera filming an ISBN barcode.
import { expect, test, type Page } from '@playwright/test';
import { FAKE_CAMERA_ISBN } from './helpers/fake-camera';

// The fake camera films a valid ISBN. To keep the scanner running without a result, the bitmap
// grab fails and the canvas fallback draws nothing from the video, so every frame is blank (no
// barcode, but no capture error either).
const blockFrames = (page: Page) =>
  page.addInitScript(() => {
    window.createImageBitmap = () => Promise.reject(new Error('blocked by test'));
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...args: Parameters<CanvasRenderingContext2D['drawImage']>
    ) {
      if (args[0] instanceof HTMLVideoElement) return;
      return (draw as (...a: unknown[]) => void).apply(this, args as unknown[]);
    } as CanvasRenderingContext2D['drawImage'];
  });

const trackCount = (page: Page) => page.evaluate(() => window.__scanner?.activeTrackCount() ?? -1);

test('opening the scanner starts the camera and closing it stops every track', async ({ page }) => {
  await blockFrames(page);
  await page.goto('/#/dev/scanner');
  await expect(page.getByTestId('scanner-video')).toBeVisible();
  await expect.poll(() => trackCount(page)).toBe(1);

  await page.getByRole('button', { name: 'Close scanner' }).click();
  await expect(page.getByTestId('scanner-closed')).toBeVisible();
  await expect.poll(() => trackCount(page)).toBe(0);
});

test('navigating away from the scanner stops every track', async ({ page }) => {
  await blockFrames(page);
  await page.goto('/#/dev/scanner');
  await expect.poll(() => trackCount(page)).toBe(1);
  await page.evaluate(() => {
    location.hash = '#/';
  });
  await expect(page.getByTestId('scanner-video')).toHaveCount(0);
  await expect.poll(() => trackCount(page)).toBe(0);
});

for (const [label, url] of [
  ['default decoder', '/#/dev/scanner'],
  ['forced zxing-wasm fallback', '/?decoder=zxing#/dev/scanner'],
] as const) {
  test(`scans the barcode from the fake camera and releases it (${label})`, async ({ page }) => {
    await page.goto(url);
    await expect(page.getByTestId('scanned-isbn')).toHaveText(FAKE_CAMERA_ISBN, {
      timeout: 20_000,
    });
    // The screen releases the camera itself as soon as it has a result, while still mounted.
    await expect.poll(() => trackCount(page)).toBe(0);
    if (label.startsWith('forced')) {
      await expect(page.getByTestId('decoder-kind')).toHaveText('Decoder: zxing');
    }
  });
}

test('shows the scan time in the dev build', async ({ page }) => {
  await page.goto('/?decoder=zxing#/dev/scanner');
  await expect(page.getByTestId('scan-time')).toBeVisible({ timeout: 20_000 });
});

test('still scans without OffscreenCanvas or createImageBitmap (older iOS), via ImageData', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'OffscreenCanvas');
    Reflect.deleteProperty(window, 'createImageBitmap');
  });
  // noOffscreen also hides OffscreenCanvas inside the worker (honoured in dev builds only).
  await page.goto('/?decoder=zxing&noOffscreen=1#/dev/scanner');
  await expect(page.getByTestId('scanned-isbn')).toHaveText(FAKE_CAMERA_ISBN, { timeout: 20_000 });
  await expect.poll(() => trackCount(page)).toBe(0);
});

test('uses ImageData when only the worker lacks OffscreenCanvas (page still has it)', async ({
  page,
}) => {
  await page.goto('/?decoder=zxing&noOffscreen=1#/dev/scanner');
  expect(await page.evaluate(() => typeof OffscreenCanvas)).toBe('function');
  await expect(page.getByTestId('scanned-isbn')).toHaveText(FAKE_CAMERA_ISBN, { timeout: 20_000 });
  await expect.poll(() => trackCount(page)).toBe(0);
});

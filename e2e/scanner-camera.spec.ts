// Runs only in the 'chromium-camera' project: Chromium with a fake camera filming an ISBN barcode.
import { expect, test, type Page } from './fixtures';
import { FAKE_CAMERA_ISBN } from './helpers/fake-camera';
import { sampleCover } from './helpers/library';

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
  // The destination stays current: closing the dialog must not step back to the scanner.
  await page.waitForTimeout(500);
  expect(new URL(page.url()).hash).toBe('#/');
  await expect(page.getByTestId('scanner-video')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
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

// --- The scanner dialog (P3-8, plans/phase-3.md contract 9) ----------------------------------

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Scan a barcode' });
const entry = (page: Page) =>
  page.evaluate(() => {
    const state = history.state as { idx?: number; usr?: { bookshelfDialog?: boolean } } | null;
    return { idx: state?.idx ?? 0, marked: state?.usr?.bookshelfDialog === true };
  });
const overflow = (page: Page) =>
  page.evaluate(() => {
    const paper = document.querySelector('[role="dialog"]') as HTMLElement;
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      dialog: paper.scrollWidth - paper.clientWidth,
    };
  });
const setVisibility = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((next) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => next });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('the preview is at most 640 px wide and centred; the viewfinder is the central 80 %', async ({
      page,
    }) => {
      await blockFrames(page);
      await page.goto('/#/dev/scanner');
      await expect.poll(() => trackCount(page)).toBe(1);
      const video = page.getByTestId('scanner-video');
      // The preview takes the camera's proportions once it knows them.
      await expect
        .poll(async () => {
          const box = await video.boundingBox();
          return box ? Math.abs(box.width / box.height - 4 / 3) < 0.02 : false;
        })
        .toBe(true);
      const box = (await video.boundingBox())!;
      expect(box.width).toBeLessThanOrEqual(640.5);
      expect(box.width).toBeLessThanOrEqual(vp.width);
      expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThan(1.5);
      expect(box.y + box.height).toBeLessThan(vp.height);

      const finder = (await page.getByTestId('scanner-viewfinder').boundingBox())!;
      expect(finder.width / box.width).toBeCloseTo(0.8, 1);
      expect(finder.height / box.height).toBeCloseTo(0.8, 1);
      expect(Math.abs(finder.x + finder.width / 2 - (box.x + box.width / 2))).toBeLessThan(1.5);
      expect(Math.abs(finder.y + finder.height / 2 - (box.y + box.height / 2))).toBeLessThan(1.5);

      expect(await overflow(page)).toEqual({ page: 0, dialog: 0 });
      await expect(page.getByTestId('scanner-status')).toHaveText('Scanning…');
    });

    test('keyboard only: open, type an ISBN, submit', async ({ page }) => {
      await blockFrames(page);
      await page.goto('/?open=0#/dev/scanner');
      await expect(page.getByTestId('scanner-closed')).toBeVisible();
      await page.getByRole('button', { name: 'Open scanner' }).focus();
      await page.keyboard.press('Enter');
      await expect(dialog(page)).toBeVisible();
      await expect.poll(() => trackCount(page)).toBe(1);
      // The dialog traps focus: Tab only visits what is inside it.
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press('Tab');
        expect(
          await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')),
        ).toBe(true);
      }
      await page.getByTestId('manual-isbn').focus();
      await page.keyboard.type(FAKE_CAMERA_ISBN);
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('scanned-isbn')).toHaveText(FAKE_CAMERA_ISBN);
      await expect.poll(() => trackCount(page)).toBe(0);
    });

    test('rotating the phone keeps the picture inside the screen and the camera running', async ({
      page,
    }) => {
      await blockFrames(page);
      await page.goto('/#/dev/scanner');
      await expect.poll(() => trackCount(page)).toBe(1);
      await page.setViewportSize({ width: vp.height, height: vp.width });
      const box = (await page.getByTestId('scanner-video').boundingBox())!;
      expect(box.width).toBeLessThanOrEqual(Math.min(640.5, vp.height));
      expect(await overflow(page)).toEqual({ page: 0, dialog: 0 });
      expect(await trackCount(page)).toBe(1);
    });
  });
}

test('browser Back closes the dialog and releases the camera', async ({ page }) => {
  await blockFrames(page);
  await page.goto('/?open=0#/dev/scanner');
  const before = await entry(page);
  await page.getByRole('button', { name: 'Open scanner' }).click();
  await expect.poll(() => trackCount(page)).toBe(1);
  expect(await entry(page)).toEqual({ idx: before.idx + 1, marked: true });

  await page.goBack();
  await expect(dialog(page)).toBeHidden();
  await expect.poll(() => trackCount(page)).toBe(0);
  expect(await entry(page)).toEqual(before);
  await expect(page.getByRole('button', { name: 'Open scanner' })).toBeFocused();
});

test('hiding the page releases the camera; showing it again restarts it', async ({ page }) => {
  await blockFrames(page);
  await page.goto('/#/dev/scanner');
  await expect.poll(() => trackCount(page)).toBe(1);
  await setVisibility(page, 'hidden');
  await expect.poll(() => trackCount(page)).toBe(0);
  await setVisibility(page, 'visible');
  await expect.poll(() => trackCount(page)).toBe(1);
  await expect(page.getByTestId('scanner-status')).toHaveText('Scanning…');
  await page.getByRole('button', { name: 'Close scanner' }).click();
  await expect.poll(() => trackCount(page)).toBe(0);
});

test('pagehide releases the camera and pageshow restarts it', async ({ page }) => {
  await blockFrames(page);
  await page.goto('/#/dev/scanner');
  await expect.poll(() => trackCount(page)).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await expect.poll(() => trackCount(page)).toBe(0);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')));
  await expect.poll(() => trackCount(page)).toBe(1);
});

test('a hint appears after 20 seconds without a read', async ({ page }) => {
  test.setTimeout(60_000);
  await blockFrames(page);
  await page.goto('/#/dev/scanner');
  await expect(page.getByTestId('scanner-status')).toHaveText('Scanning…');
  await expect(page.getByTestId('scanner-hint')).toHaveCount(0);
  await expect(page.getByTestId('scanner-hint')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('status')).toContainText('torch');
});

test('a result is announced and the scan is delivered once', async ({ page }) => {
  await page.goto('/#/dev/scanner');
  await expect(page.getByTestId('scanned-isbn')).toHaveText(FAKE_CAMERA_ISBN, { timeout: 20_000 });
  await expect(page.getByTestId('scanner-status')).toHaveText(`Scanned ISBN ${FAKE_CAMERA_ISBN}`);
  await expect.poll(() => trackCount(page)).toBe(0);
});

test.describe('home scan acceptance', () => {
  test.use({ serviceWorkers: 'block' });

  test('fake camera decodes an ISBN, looks it up, and opens a prefilled form', async ({ page }) => {
    await page.addInitScript(() => {
      const mediaDevices = navigator.mediaDevices;
      const originalGetUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
      (window as Window & { __cameraTracks?: MediaStreamTrack[] }).__cameraTracks = [];
      mediaDevices.getUserMedia = async (...args) => {
        const stream = await originalGetUserMedia(...args);
        (window as Window & { __cameraTracks?: MediaStreamTrack[] }).__cameraTracks!.push(
          ...stream.getTracks(),
        );
        return stream;
      };
    });
    const requests: string[] = [];
    const cors = { 'access-control-allow-origin': '*' };
    await page.route('https://openlibrary.org/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      if (path === `/isbn/${FAKE_CAMERA_ISBN}.json`)
        return route.fulfill({
          status: 200,
          headers: cors,
          json: {
            key: '/books/OL99999001M',
            title: 'Synthetic camera book',
            authors: [{ key: '/authors/OL99999001A' }],
            isbn_13: [FAKE_CAMERA_ISBN],
            publish_date: '2024',
            covers: [99999001],
          },
        });
      if (path === '/authors/OL99999001A.json')
        return route.fulfill({
          status: 200,
          headers: cors,
          json: { key: '/authors/OL99999001A', name: 'Synthetic Author' },
        });
      return route.fulfill({ status: 404, headers: cors, json: {} });
    });
    await page.route('https://covers.openlibrary.org/**', (route) => {
      requests.push(new URL(route.request().url()).pathname);
      return route.fulfill({
        status: 200,
        contentType: 'image/jpeg',
        headers: cors,
        body: sampleCover(1),
      });
    });

    await page.goto('/?list=for-later');
    await page.getByRole('button', { name: 'Add book', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Scan a barcode' }).click();
    await expect(page).toHaveURL(/\/book\/new\?/, { timeout: 20_000 });
    expect(requests).toContain(`/isbn/${FAKE_CAMERA_ISBN}.json`);
    expect(requests).toContain('/authors/OL99999001A.json');
    await expect(page.getByLabel('Enter the title', { exact: true })).toHaveValue(
      'Synthetic camera book',
    );
    await expect(page.getByLabel('Enter the author', { exact: true })).toHaveValue(
      'Synthetic Author',
    );
    await expect(page.getByTestId('field-isbn').locator('input')).toHaveValue(FAKE_CAMERA_ISBN);
    await expect(page.getByRole('radio', { name: 'For later' })).toBeChecked();
    await expect(page.getByTestId('cover-image')).toBeVisible();
    expect(requests).toContain('/b/id/99999001-L.jpg');
    await expect
      .poll(() =>
        page.evaluate(() => {
          const tracks = (window as Window & { __cameraTracks?: MediaStreamTrack[] })
            .__cameraTracks;
          return !!tracks?.length && tracks.every((track) => track.readyState === 'ended');
        }),
      )
      .toBe(true);
  });
});

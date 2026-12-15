// Still-image decoding in the browser through both decoders: native BarcodeDetector (where the
// browser has it) and the zxing-wasm worker (forced with { forceFallback: true }).
import { expect, test, type Page } from '@playwright/test';
import { drawEan13, STILL_STYLES } from '../tests/helpers/ean13-image';

const BOOK = '9780306406157';
const NON_BOOK = '4006381333931';

type Still = keyof typeof STILL_STYLES | 'non-book';

function image(still: Still) {
  const raw =
    still === 'non-book'
      ? drawEan13(NON_BOOK, STILL_STYLES.normal)
      : drawEan13(BOOK, STILL_STYLES[still]);
  return { width: raw.width, height: raw.height, data: Array.from(raw.data) };
}

async function decode(page: Page, still: Still, forceFallback: boolean) {
  await page.goto('/#/dev/scanner');
  await page.waitForFunction(() => window.__scanner !== undefined);
  const img = image(still);
  return page.evaluate(([i, force]) => window.__scanner!.decodeStill(i, { forceFallback: force }), [
    img,
    forceFallback,
  ] as const);
}

const EXPECTED: Record<Still, { read: string[]; accepted: string[] }> = {
  normal: { read: [BOOK], accepted: [BOOK] },
  small: { read: [BOOK], accepted: [BOOK] },
  dim: { read: [BOOK], accepted: [BOOK] },
  'non-book': { read: [NON_BOOK], accepted: [] },
};

test.describe('zxing-wasm worker (fallback forced)', () => {
  for (const still of Object.keys(EXPECTED) as Still[]) {
    test(`${still} image`, async ({ page }) => {
      const result = await decode(page, still, true);
      expect(result.kind).toBe('zxing');
      expect(result).toMatchObject(EXPECTED[still]);
    });
  }
});

test.describe('native BarcodeDetector', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/dev/scanner');
    const supported = await page.evaluate(async () => {
      const Detector = (
        globalThis as { BarcodeDetector?: { getSupportedFormats(): Promise<string[]> } }
      ).BarcodeDetector;
      return Detector ? (await Detector.getSupportedFormats()).includes('ean_13') : false;
    });
    test.skip(
      !supported,
      'SKIPPED, NOT PASSED: this browser has no BarcodeDetector with ean_13, so the native decoder is not exercised here (unit-tested with a mock in tests/ui/native-decoder.test.ts; real behaviour is covered by the P0-12 device test)',
    );
  });

  for (const still of Object.keys(EXPECTED) as Still[]) {
    test(`${still} image`, async ({ page }) => {
      const result = await decode(page, still, false);
      expect(result.kind).toBe('native');
      expect(result).toMatchObject(EXPECTED[still]);
    });
  }
});

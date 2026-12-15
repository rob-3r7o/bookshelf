// The zxing-wasm part that runs inside the worker. Kept free of worker globals so that
// the unit tests can run it directly in Node.
import { prepareZXingModule, readBarcodes, type ZXingModuleOverrides } from 'zxing-wasm/reader';

/** Chooses where the wasm binary comes from (a URL in the browser, bytes in tests). */
export function configureZxing(overrides: ZXingModuleOverrides): Promise<unknown> {
  return prepareZXingModule({ overrides, fireImmediately: true });
}

export async function readEan13(image: ImageData): Promise<string[]> {
  const results = await readBarcodes(image, {
    formats: ['EAN-13'],
    tryHarder: true,
    tryRotate: false,
    tryInvert: false,
    maxNumberOfSymbols: 4,
  });
  return results.filter((r) => r.isValid && r.format === 'EAN13').map((r) => r.text);
}

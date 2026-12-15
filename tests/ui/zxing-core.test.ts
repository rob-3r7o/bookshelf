import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { acceptScannedCode } from '../../src/ui/barcode-scanner-screen/isbn';
import { configureZxing, readEan13 } from '../../src/ui/barcode-scanner-screen/zxing-core';
import { drawEan13, STILL_STYLES, type RawImage } from '../helpers/ean13-image';

const BOOK = '9780306406157';
const NON_BOOK = '4006381333931';

// Node has no ImageData; zxing-wasm only reads width, height and data.
function asImageData(image: RawImage): ImageData {
  return { ...image, colorSpace: 'srgb' } as ImageData;
}

beforeAll(async () => {
  const wasmPath = createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm');
  const bytes = await readFile(wasmPath);
  const wasmBinary = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  await configureZxing({ wasmBinary });
});

describe('zxing-wasm EAN-13 decoding of still images', () => {
  it('reads a normal barcode', async () => {
    const codes = await readEan13(asImageData(drawEan13(BOOK, STILL_STYLES.normal)));
    expect(codes).toEqual([BOOK]);
  });

  it('reads a small barcode with 1px modules', async () => {
    const codes = await readEan13(asImageData(drawEan13(BOOK, STILL_STYLES.small)));
    expect(codes).toEqual([BOOK]);
  });

  it('reads a dim, low-contrast barcode', async () => {
    const codes = await readEan13(asImageData(drawEan13(BOOK, STILL_STYLES.dim)));
    expect(codes).toEqual([BOOK]);
  });

  it('decodes a non-book EAN-13, which the scanner then rejects', async () => {
    const codes = await readEan13(asImageData(drawEan13(NON_BOOK, STILL_STYLES.normal)));
    expect(codes).toEqual([NON_BOOK]);
    expect(codes.map(acceptScannedCode)).toEqual([null]);
  });

  it('finds nothing in a blank image', async () => {
    const blank: RawImage = {
      width: 200,
      height: 100,
      data: new Uint8ClampedArray(200 * 100 * 4).fill(255),
    };
    expect(await readEan13(asImageData(blank))).toEqual([]);
  });
});

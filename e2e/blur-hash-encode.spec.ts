// P3-1: the blurhash encoder runs in a real browser (decode + canvas), in every engine.
import { isBlurhashValid, decode } from 'blurhash';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { expect, test } from './fixtures';

const COVER = readFileSync(join('tests', 'fixtures', 'perf', 'cover-1.jpg')).toString('base64');

// A synthetic solid-colour PNG, built here so the test needs no binary fixture.
function solidPng(width: number, height: number, [r, g, b]: [number, number, number]): string {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = (crcTable[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rows.set([r, g, b], y * (width * 3 + 1) + 1 + x * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.__bookshelf !== undefined);
});

test('a JPEG cover encodes to a valid 2×2 blurhash that decodes at any size', async ({ page }) => {
  const hash = await page.evaluate((b64) => window.__bookshelf!.encodeBlurHashBase64(b64), COVER);
  expect(hash).not.toBeNull();
  expect(isBlurhashValid(hash!).result).toBe(true);
  expect(hash).toHaveLength(12); // 2×2 components
  const pixels = decode(hash!, 32, 48);
  expect(pixels).toHaveLength(32 * 48 * 4);
  // A real image, not an empty or black canvas.
  expect(new Set(Array.from(pixels.filter((_, i) => i % 4 !== 3))).size).toBeGreaterThan(8);
});

test('a solid-colour PNG keeps its colour (decode, canvas, encode)', async ({ page }) => {
  const hash = await page.evaluate(
    (b64) => window.__bookshelf!.encodeBlurHashBase64(b64),
    solidPng(300, 200, [200, 40, 90]),
  );
  expect(hash).not.toBeNull();
  const [r = 0, g = 0, b = 0] = decode(hash!, 1, 1);
  expect(Math.abs(r - 200)).toBeLessThanOrEqual(8);
  expect(Math.abs(g - 40)).toBeLessThanOrEqual(8);
  expect(Math.abs(b - 90)).toBeLessThanOrEqual(8);
});

// A JPEG with an EXIF orientation tag inserted (after the JFIF segment when there is one).
function withExifOrientation(jpeg: Buffer, orientation: number): Buffer {
  const tiff = Buffer.from([
    0x4d,
    0x4d,
    0x00,
    0x2a,
    0x00,
    0x00,
    0x00,
    0x08, // big-endian header, first IFD at 8
    0x00,
    0x01, // one entry
    0x01,
    0x12,
    0x00,
    0x03,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    orientation,
    0x00,
    0x00, // Orientation
    0x00,
    0x00,
    0x00,
    0x00, // no next IFD
  ]);
  const payload = Buffer.concat([Buffer.from('Exif\0\0'), tiff]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 0]), payload]);
  app1.writeUInt16BE(payload.length + 2, 2);
  const at = jpeg[2] === 0xff && jpeg[3] === 0xe0 ? 4 + jpeg.readUInt16BE(4) : 2;
  return Buffer.concat([jpeg.subarray(0, at), app1, jpeg.subarray(at)]);
}

test('an EXIF-rotated JPEG gets the same hash as the same picture stored upright', async ({
  page,
}) => {
  // The browser makes the JPEGs: `stored` is 60×40 (left half red, right half blue); with
  // orientation 6 it displays turned 90° clockwise, as 40×60 (top red, bottom blue), which is what
  // `upright` stores directly.
  const [stored, upright] = await page.evaluate(async () => {
    const jpeg = async (width: number, height: number, split: 'x' | 'y') => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#d02020';
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#2020d0';
      if (split === 'x') context.fillRect(width / 2, 0, width / 2, height);
      else context.fillRect(0, height / 2, width, height / 2);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.95),
      );
      const bytes = new Uint8Array(await blob!.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    };
    return [await jpeg(60, 40, 'x'), await jpeg(40, 60, 'y')];
  });
  const rotated = withExifOrientation(Buffer.from(stored, 'base64'), 6).toString('base64');
  const encodeB64 = (b64: string) =>
    page.evaluate((b) => window.__bookshelf!.encodeBlurHashBase64(b), b64);
  const [rotatedHash, uprightHash, unrotatedHash] = [
    await encodeB64(rotated),
    await encodeB64(upright),
    await encodeB64(stored),
  ];
  expect(rotatedHash).not.toBeNull();
  expect(uprightHash).not.toBeNull();
  const pixels = (hash: string | null) => decode(hash!, 8, 8);
  const distance = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
    Math.max(...Array.from(a, (value, i) => Math.abs(value - (b[i] ?? 0))));
  expect(distance(pixels(rotatedHash), pixels(uprightHash))).toBeLessThanOrEqual(12);
  // Without the tag the picture would stay left/right: clearly different from the upright one.
  expect(distance(pixels(unrotatedHash), pixels(uprightHash))).toBeGreaterThan(60);
});

test('bytes that are not an image give null', async ({ page }) => {
  const hash = await page.evaluate(
    (b64) => window.__bookshelf!.encodeBlurHashBase64(b64),
    Buffer.from('definitely not an image').toString('base64'),
  );
  expect(hash).toBeNull();
});

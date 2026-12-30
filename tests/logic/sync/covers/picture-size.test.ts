// The heads are written out here by hand, from the descriptions of the formats.
import { describe, expect, test } from 'vitest';
import { isShowable } from '../../../../src/logic/sync/covers/check-picture';
import { pictureSize } from '../../../../src/logic/sync/covers/picture-size';

const text = (word: string) => [...word].map((letter) => letter.charCodeAt(0));
const big = (value: number, count: number) =>
  Array.from({ length: count }, (_, i) => (value >>> (8 * (count - 1 - i))) & 255);
const little = (value: number, count: number) => big(value, count).reverse();
const riff = (kind: string, ...rest: number[]) =>
  new Uint8Array([...text('RIFF'), 0, 0, 0, 0, ...text(`WEBP${kind}`), 0, 0, 0, 0, ...rest]);

const png = (w: number, h: number) =>
  new Uint8Array([
    0x89,
    ...text('PNG\r\n'),
    0x1a,
    0x0a,
    0,
    0,
    0,
    13,
    ...text('IHDR'),
    ...big(w, 4),
    ...big(h, 4),
  ]);
const jpeg = (w: number, h: number, marker = 0xc2) =>
  new Uint8Array([
    ...[0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2],
    // A table before it that looks like a frame inside, and a letter to fill up.
    ...[0xff, 0xc4, 0, 6, 0xff, 0xc0, 0, 0, 0xff],
    ...[0xff, marker, 0, 11, 8, ...big(h, 2), ...big(w, 2)],
  ]);

describe('width and height', () => {
  test.each<[string, Uint8Array]>([
    ['PNG', png(600, 900)],
    ['JPEG', jpeg(600, 900)],
    ['GIF', new Uint8Array([...text('GIF89a'), ...little(600, 2), ...little(900, 2)])],
    ['WebP', riff('VP8 ', 0, 0, 0, 0x9d, 1, 0x2a, ...little(600, 2), ...little(900, 2))],
    ['WebP without loss', riff('VP8L', 0x2f, ...little(599 | (899 << 14), 4))],
    ['WebP with more in it', riff('VP8X', 0, 0, 0, 0, ...little(599, 3), ...little(899, 3))],
  ])('%s', (_, bytes) => {
    expect(pictureSize(bytes)).toEqual({ width: 600, height: 900 });
    // Cut off, and where it lies in a larger piece of memory.
    expect(pictureSize(bytes.subarray(0, bytes.length - 1))).toBeNull();
    const larger = new Uint8Array([1, 2, 3, ...bytes, 4]);
    expect(pictureSize(larger.subarray(3))).toEqual({ width: 600, height: 900 });
  });
  test('anything else has none', () => {
    for (const bytes of [
      [],
      text('<svg width="1">'),
      [0xff, 0xd8, 0xff, 0xd9, 0, 0],
      [0xff, 0xd8, 1],
    ])
      expect(pictureSize(new Uint8Array(bytes))).toBeNull();
    expect(pictureSize(png(0, 900))).toBeNull();
  });
});

test('one that would take too much memory is not tried', () => {
  expect(isShowable(png(3000, 4000))).toBe(true);
  expect(isShowable(png(3001, 4000))).toBe(false);
  expect(isShowable(png(100, 4097))).toBe(false);
  expect(isShowable(png(0xffffffff, 1))).toBe(false);
  expect(isShowable(new Uint8Array(20))).toBe(false);
});

import { expect, test } from 'vitest';
import {
  digestOf,
  MAX_BUNDLE_BYTES,
  readBundle,
  readCheckedBundle,
  writeBundle,
} from '../../server/cover-bundle';
import { MAX_BUNDLE_COVERS, MAX_BUNDLE_HEAD_BYTES } from '../../server/sync-protocol';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cover = async (n: number, size: number, rev = n) => {
  const bytes = new Uint8Array(size).fill(n + 1);
  return { uuid: uuid(n), rev, digest: await digestOf(bytes), size, bytes };
};
/** A bundle with any head, right or wrong. */
const raw = (head: unknown, pictures: number, length?: number) => {
  const text = new TextEncoder().encode(typeof head === 'string' ? head : JSON.stringify(head));
  const all = new Uint8Array(4 + text.length + pictures);
  new DataView(all.buffer).setUint32(0, length ?? text.length);
  all.set(text, 4);
  return all;
};

test('what is written is read again, also from the middle of other bytes', async () => {
  const covers = [await cover(1, 10), await cover(2, 1), await cover(3, 70_000)];
  const all = writeBundle(covers);
  expect(readBundle(all)).toEqual(covers);
  expect(await readCheckedBundle(all)).toEqual(covers);
  const within = new Uint8Array(all.length + 9);
  within.set(all, 5);
  expect(readBundle(within.subarray(5, 5 + all.length))).toEqual(covers);
  expect(readBundle(writeBundle([]))).toEqual([]);
});

test('the digest is that of SHA-256, base64url', async () => {
  expect(await digestOf(new TextEncoder().encode('abc'))).toBe(
    'ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0',
  );
});

test('forty covers with the longest numbers fit, and are as big as a bundle gets', async () => {
  const covers = await Promise.all(
    Array.from({ length: MAX_BUNDLE_COVERS }, (_, i) =>
      cover(i, 75_000, Number.MAX_SAFE_INTEGER - i),
    ),
  );
  const all = writeBundle(covers);
  expect(all.length).toBeLessThanOrEqual(MAX_BUNDLE_BYTES);
  expect(readBundle(all)).toHaveLength(MAX_BUNDLE_COVERS);
  const one = await cover(99, 75_001);
  expect(() => writeBundle([...covers.slice(1), one])).toThrow();
  expect(() => writeBundle([...covers, one])).toThrow();
});

test('every byte less or more, and every changed length, is noticed', async () => {
  const all = writeBundle([await cover(1, 10), await cover(2, 20)]);
  for (let length = 0; length < all.length; length++)
    expect(readBundle(all.slice(0, length))).toBeNull();
  const longer = new Uint8Array(all.length + 1);
  longer.set(all);
  expect(readBundle(longer)).toBeNull();
  const damaged = all.slice();
  damaged[all.length - 1]! ^= 1;
  expect(readBundle(damaged)).not.toBeNull();
  expect(await readCheckedBundle(damaged)).toBeNull();
});

test('heads that are not right', async () => {
  const { digest } = await cover(1, 3);
  const good = [uuid(1), 0, digest, 3];
  const head = (...covers: unknown[]) => ({ format: 1, covers });
  expect(readBundle(raw(head(good), 3))).toHaveLength(1);
  const wrong: [unknown, number][] = [
    ['{', 0],
    [null, 0],
    [[], 0],
    [{ format: 2, covers: [good] }, 3],
    [{ format: 1 }, 3],
    [head(null), 0],
    [head([...good, 1]), 3],
    [head([uuid(1).replace('0', 'A'), 0, digest, 3]), 3],
    [head([uuid(1), -1, digest, 3]), 3],
    [head([uuid(1), 0.5, digest, 3]), 3],
    [head([uuid(1), '0', digest, 3]), 3],
    [head([uuid(1), 0, `${digest}=`, 3]), 3],
    [head([uuid(1), 0, digest, 0]), 0],
    [head([uuid(1), 0, digest, -3]), 0],
    [head([uuid(1), 0, digest, '3']), 3],
    [head([uuid(1), 0, digest, 1_000_001]), 1_000_001],
    // The same book twice: which one would count?
    [head(good, good), 6],
    [`${JSON.stringify(head(good))}${' '.repeat(MAX_BUNDLE_HEAD_BYTES)}`, 3],
  ];
  for (const [text, pictures] of wrong)
    expect(readBundle(raw(text, pictures)), JSON.stringify(text)?.slice(0, 200)).toBeNull();
  expect(readBundle(raw(head(good), 3, 0xffffffff))).toBeNull();
});

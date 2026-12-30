// The files of the browser are real only in e2e/; here a stand-in that writes as WebKit does: the whole
// buffer that a view is of.
import { afterEach, expect, it, vi } from 'vitest';
import { OpfsCoverStore } from '../../src/resources/cover-store';
import { OpfsSafetyCopyStore } from '../../src/resources/safety-copy';

afterEach(() => vi.unstubAllGlobals());

it('a part of a larger buffer is written alone', async () => {
  const written: number[][] = [];
  const file = {
    createWritable: () =>
      Promise.resolve({
        write: (view: Uint8Array) => {
          written.push([...new Uint8Array(view.buffer)]);
          return Promise.resolve();
        },
        close: () => Promise.resolve(),
      }),
  };
  const directory = {
    getDirectoryHandle: () => Promise.resolve(directory),
    getFileHandle: () => Promise.resolve(file),
  };
  vi.stubGlobal('navigator', { storage: { getDirectory: () => Promise.resolve(directory) } });
  const all = new Uint8Array([0, 1, 2, 3, 4, 5]);
  await new OpfsCoverStore().writeFile('g0', 'a.jpg', all.subarray(2, 4));
  await new OpfsCoverStore().writeFile('g0', 'b.jpg', all.subarray(0, 3));
  await new OpfsSafetyCopyStore().write('a.backup', all.subarray(4));
  await new OpfsCoverStore().writeFile('g0', 'c.jpg', all);
  expect(written).toEqual([[2, 3], [0, 1, 2], [4, 5], [...all]]);
});

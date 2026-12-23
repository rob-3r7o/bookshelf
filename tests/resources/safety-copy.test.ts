// The screen opens the safety copy for its date and to download it (plans/phase-5a.md contract 7).
import { describe, expect, it } from 'vitest';
import { MemorySafetyCopyStore, openSafetyCopy } from '../../src/resources/safety-copy';
import { memoryLibrary } from '../helpers/library';

describe('openSafetyCopy', () => {
  it('is null without a copy, then the current one', async () => {
    const lib = await memoryLibrary();
    const safetyCopies = new MemorySafetyCopyStore();
    expect(await openSafetyCopy({ ...lib, safetyCopies })).toBeNull();
    await safetyCopies.write('last-before-restore.backup', new Uint8Array([1, 2]));
    const copy = await openSafetyCopy({ ...lib, safetyCopies });
    expect(new Uint8Array(await copy!.blob.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
    expect(copy!.modified).toBeInstanceOf(Date);
  });
});

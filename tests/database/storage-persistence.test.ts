import { describe, expect, it } from 'vitest';
import {
  requestPersistentStorage,
  type PersistResult,
} from '../../src/database/storage-persistence';

function run(storage: Parameters<typeof requestPersistentStorage>[0]) {
  const recorded: PersistResult[] = [];
  return requestPersistentStorage(storage, (r) => recorded.push(r)).then((r) => ({ r, recorded }));
}

describe('requestPersistentStorage', () => {
  it('reports unsupported when the API is missing', async () => {
    expect(await run(undefined)).toEqual({ r: 'unsupported', recorded: ['unsupported'] });
  });
  it('does not ask again when already persisted', async () => {
    let asked = false;
    const res = await run({
      persisted: () => Promise.resolve(true),
      persist: () => ((asked = true), Promise.resolve(true)),
    });
    expect(res.r).toBe('granted');
    expect(asked).toBe(false);
  });
  it('reports granted / denied from persist()', async () => {
    expect(
      (await run({ persisted: () => Promise.resolve(false), persist: () => Promise.resolve(true) }))
        .r,
    ).toBe('granted');
    expect(
      (
        await run({
          persisted: () => Promise.resolve(false),
          persist: () => Promise.resolve(false),
        })
      ).r,
    ).toBe('denied');
  });
  it('treats errors as denied', async () => {
    expect(
      (
        await run({
          persisted: () => Promise.reject(new Error('x')),
          persist: () => Promise.resolve(true),
        })
      ).r,
    ).toBe('denied');
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import {
  CHALLENGES_META_KEY,
  ChallengeStorage,
  parseChallenges,
} from '../../src/logic/bloc/challenge-bloc/challenge-storage';
import { memoryLibrary, type TestLibrary } from '../helpers/library';

describe('ChallengeStorage', () => {
  let lib: TestLibrary;
  let store: ChallengeStorage;
  const raw = () =>
    lib.sql.select('SELECT value FROM web_meta WHERE key = ?', [CHALLENGES_META_KEY])[0]?.value ??
    null;

  beforeEach(async () => {
    lib = await memoryLibrary();
    store = lib.challenges;
  });

  it('is empty when nothing is stored', async () => {
    expect(await store.load()).toBeNull();
    expect(await store.list()).toEqual([]);
  });

  it('writes the exact Openreads string format', async () => {
    await store.change(2025, 20, null);
    await store.change(2026, 30, 9000);
    expect(raw()).toBe(
      '{"year":2025,"books":20,"pages":null}|||||{"year":2026,"books":30,"pages":9000}',
    );
  });

  it('replaces a year and moves it to the end, like ChangeChallengeEvent', async () => {
    await store.change(2025, 20, null);
    await store.change(2026, 30, 9000);
    await store.change(2025, 25, 6000);
    expect((await store.list()).map((c) => c.toJSON())).toEqual([
      { year: 2026, books: 30, pages: 9000 },
      { year: 2025, books: 25, pages: 6000 },
    ]);
  });

  it('restores and clears raw strings verbatim', async () => {
    const s = '{"year":2024,"books":null,"pages":3000}';
    await store.save(s);
    expect(await store.load()).toBe(s);
    await store.save(null);
    expect(raw()).toBeNull();
  });

  it('rejects malformed strings, including non-integer targets', async () => {
    expect(() => parseChallenges('{"year":2024}|||||not json')).toThrow();
    expect(() => parseChallenges('[1]')).toThrow();
    expect(() => parseChallenges('{"year":2024,"books":1.5,"pages":null}')).toThrow();
    await expect(store.save('{"year":"2024"}')).rejects.toThrow();
  });
});

describe('ChallengeStorage concurrency', () => {
  it('keeps both of two concurrent changes', async () => {
    const lib = await memoryLibrary();
    await Promise.all([
      lib.challenges.change(2025, 10, null),
      lib.challenges.change(2026, 20, null),
    ]);
    expect((await lib.challenges.list()).map((c) => c.year).sort()).toEqual([2025, 2026]);
  });
});

describe('ChallengeStorage.change validation', () => {
  it('rejects non-integer targets and stores nothing', async () => {
    const lib = await memoryLibrary();
    await expect(lib.challenges.change(2027, 1.5, null)).rejects.toThrow();
    expect(await lib.challenges.list()).toEqual([]);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import {
  CHALLENGES_META_KEY,
  ChallengeStorage,
  parseChallenges,
} from '../../src/logic/bloc/challenge-bloc/challenge-storage';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { makeBackup, bookEntry } from '../helpers/synthetic-backup';
import { unzipSync, strFromU8 } from 'fflate';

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

describe('guarded challenge edits', () => {
  it('preserves raw goals across synthetic export and restore, and clears absent goals', async () => {
    const lib = await memoryLibrary();
    const raw = '{"year":2025, "books":3,"pages":null}|||||{"year":2026,"books":null,"pages":4000}';
    await restoreBackup(lib, makeBackup({ books: [bookEntry(1)], challenges: raw }), {
      skipSafetyCopy: true,
    });
    const first = unzipSync((await createBackup(lib)).bytes);
    expect(strFromU8(first['challenges.backup']!)).toBe(raw);
    const target = await memoryLibrary();
    await restoreBackup(target, (await createBackup(lib)).bytes, { skipSafetyCopy: true });
    expect(strFromU8(unzipSync((await createBackup(target)).bytes)['challenges.backup']!)).toBe(
      raw,
    );
    await restoreBackup(target, makeBackup({ books: [bookEntry(2)] }), { skipSafetyCopy: true });
    expect(await target.challenges.load()).toBeNull();
  });

  it('keeps other raw entries, removes all duplicate years and emits once', async () => {
    const lib = await memoryLibrary();
    const other = '{"year":2025, "books":3,"pages":null}';
    await lib.challenges.save(
      `${other}|||||{"year":2026,"books":1,"pages":null}|||||{"year":2026,"books":2,"pages":null}`,
    );
    const snapshot = await lib.challenges.getSnapshot();
    expect(snapshot.challenges.find((c) => c.year === 2026)?.books).toBe(1);
    const kinds: string[] = [];
    lib.events.subscribe((e) => kinds.push(e.kind));
    expect(await lib.challenges.changeIfUnchanged(2026, null, null, snapshot)).toBe('saved');
    expect(await lib.challenges.load()).toBe(
      `${other}|||||{"year":2026,"books":null,"pages":null}`,
    );
    expect(kinds).toEqual(['challenges']);
  });

  it('rejects intervening edits and a restore with identical raw goals', async () => {
    const lib = await memoryLibrary();
    const snapshot = await lib.challenges.getSnapshot();
    await lib.challenges.change(2025, 1, null);
    expect(await lib.challenges.changeIfUnchanged(2026, 2, null, snapshot)).toBe('conflict');
    const current = await lib.challenges.getSnapshot();
    lib.sql.select(
      "INSERT INTO web_meta(key,value) VALUES ('covers_generation','restored') ON CONFLICT(key) DO UPDATE SET value='restored'",
    );
    expect(await lib.challenges.changeIfUnchanged(2026, 2, null, current)).toBe('conflict');
    expect(await lib.challenges.load()).toBe(current.raw);
  });

  it('does not emit or write on failed commit or malformed source', async () => {
    const lib = await memoryLibrary();
    const snapshot = await lib.challenges.getSnapshot();
    const seen: string[] = [];
    lib.events.subscribe((e) => seen.push(e.kind));
    const batch = lib.db.batch;
    lib.db.batch = () => Promise.reject(new Error('write failed'));
    await expect(lib.challenges.changeIfUnchanged(2026, 5, null, snapshot)).rejects.toThrow(
      'write failed',
    );
    lib.db.batch = batch;
    expect(seen).toEqual([]);
    expect(await lib.challenges.load()).toBeNull();
    lib.sql.select("INSERT INTO web_meta(key,value) VALUES ('reading_challenges','broken')");
    await expect(lib.challenges.getSnapshot()).rejects.toThrow();
  });
});

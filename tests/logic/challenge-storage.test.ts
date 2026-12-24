import { beforeEach, describe, expect, it } from 'vitest';
import {
  CHALLENGES_META_KEY,
  ChallengeStorage,
  parseChallenges,
} from '../../src/logic/bloc/challenge-bloc/challenge-storage';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { loadSafetyCopy } from '../../src/resources/safety-copy';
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

describe('monthly goals', () => {
  const plain = '{"year":2025,"books":20,"pages":null}|||||{"year":2026,"books":30,"pages":9000}';
  const monthly = { books: 2, pages: 500 };
  const of = async (lib: TestLibrary, year: number) =>
    (await lib.challenges.list()).find((c) => c.year === year)?.toJSON();
  const file = async (lib: TestLibrary) =>
    strFromU8(unzipSync((await createBackup(lib)).bytes)['challenges.backup']!);

  it('leaves the bytes as they were when no month has a target', async () => {
    const lib = await memoryLibrary();
    await lib.challenges.change(2025, 20, null, null);
    await lib.challenges.change(2026, 30, 9000, { books: null, pages: null });
    expect(await lib.challenges.load()).toBe(plain);
    expect(await file(lib)).toBe(plain);
    const snapshot = await lib.challenges.getSnapshot();
    await lib.challenges.changeIfUnchanged(2026, 30, 9000, snapshot, { books: 0, pages: null });
    expect(await lib.challenges.load()).toBe(plain);
  });

  it('writes it last in the year, also without a yearly target', async () => {
    const lib = await memoryLibrary();
    await lib.challenges.change(2026, null, null, monthly);
    expect(await lib.challenges.load()).toBe(
      '{"year":2026,"books":null,"pages":null,"monthly":{"books":2,"pages":500}}',
    );
  });

  it('change() with three arguments keeps the monthly goal of that year', async () => {
    const lib = await memoryLibrary();
    await lib.challenges.change(2025, 1, null, { books: 9, pages: null });
    await lib.challenges.change(2026, 30, null, monthly);
    await lib.challenges.change(2026, 40, 100);
    expect(await of(lib, 2026)).toEqual({ year: 2026, books: 40, pages: 100, monthly });
    await lib.challenges.change(2026, null, null);
    expect(await of(lib, 2026)).toEqual({ year: 2026, books: null, pages: null, monthly });
    expect((await of(lib, 2025))!.monthly).toEqual({ books: 9, pages: null });
  });

  it('keeps one half of a goal while the other changes, and removes it on null', async () => {
    const lib = await memoryLibrary();
    await lib.challenges.change(2026, 30, 9000, monthly);
    const save = async (
      ...args: [
        number | null,
        number | null,
        ({ books: number | null; pages: number | null } | null)?,
      ]
    ) => {
      const snapshot = await lib.challenges.getSnapshot();
      const [books, pages, next] = args;
      expect(await lib.challenges.changeIfUnchanged(2026, books, pages, snapshot, next)).toBe(
        'saved',
      );
      return of(lib, 2026);
    };
    expect(await save(31, null)).toEqual({ year: 2026, books: 31, pages: null, monthly });
    expect(await save(31, null, { books: null, pages: 800 })).toEqual({
      year: 2026,
      books: 31,
      pages: null,
      monthly: { books: null, pages: 800 },
    });
    expect(await save(31, null, null)).toEqual({ year: 2026, books: 31, pages: null });
  });

  it('leaves the text of other years alone, damaged monthly goals included', async () => {
    const lib = await memoryLibrary();
    const other = '{"year":2025, "books":3,"pages":null,"monthly":{"books":"x"}}';
    await lib.challenges.save(`${other}|||||{"year":2026,"books":1,"pages":null,"monthly":7}`);
    expect((await lib.challenges.list()).map((c) => c.monthly)).toEqual([null, null]);
    await lib.challenges.change(2026, 2, null);
    expect(await lib.challenges.load()).toBe(`${other}|||||{"year":2026,"books":2,"pages":null}`);
  });

  it('keeps the monthly goal of the entry that is shown when a year is there twice', async () => {
    const lib = await memoryLibrary();
    await lib.challenges.save(
      '{"year":2026,"books":1,"pages":null,"monthly":{"books":1,"pages":null}}|||||' +
        '{"year":2026,"books":2,"pages":null,"monthly":{"books":2,"pages":null}}',
    );
    await lib.challenges.change(2026, 3, null);
    expect(await lib.challenges.load()).toBe(
      '{"year":2026,"books":3,"pages":null,"monthly":{"books":1,"pages":null}}',
    );
  });

  it('goes into a backup file and comes back, and the safety copy holds it', async () => {
    const source = await memoryLibrary();
    await source.challenges.change(2025, 20, null);
    await source.challenges.change(2026, 30, null, monthly);
    const { bytes } = await createBackup(source);
    const written = strFromU8(unzipSync(bytes)['challenges.backup']!);
    expect(written).toBe(await source.challenges.load());
    expect(written).toContain('"monthly":{"books":2,"pages":500}');

    const target = await memoryLibrary();
    await target.challenges.change(2024, null, null, { books: 4, pages: null });
    const before = await target.challenges.load();
    await restoreBackup(target, bytes);
    expect(await target.challenges.load()).toBe(written);
    expect(await of(target, 2026)).toEqual({ year: 2026, books: 30, pages: null, monthly });
    expect(await file(target)).toBe(written);

    await restoreBackup(target, (await loadSafetyCopy(target))!.bytes, { skipSafetyCopy: true });
    expect(await target.challenges.load()).toBe(before);
  });
});

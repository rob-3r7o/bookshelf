import { createHash } from 'node:crypto';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { BackupError, currentCoverGeneration } from '../../src/core/helpers/backup/backup-general';
import { parseBackup, restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { Book } from '../../src/model/book';
import { asyncDb, memoryLibrary, type TestLibrary } from '../helpers/library';
import { hasRealBackup, readRealBackup } from '../helpers/real-fixture';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

async function snapshot(lib: TestLibrary) {
  const gen = await currentCoverGeneration(lib.db);
  return {
    rows: lib.sql.select('SELECT * FROM booksTable ORDER BY id'),
    gen,
    covers: [...(lib.covers.files.get(gen) ?? new Map<number, Uint8Array>()).entries()].map(
      ([id, b]) => [id, sha(b)],
    ),
    generations: [...lib.covers.files.keys()].sort(),
    challenges: lib.challenges.load(),
  };
}

async function seeded(): Promise<TestLibrary> {
  const lib = await memoryLibrary();
  await restoreBackup(
    lib,
    makeBackup({
      books: [bookEntry(1, { has_cover: 1 }), bookEntry(2)],
      covers: { 1: jpeg(1) },
      challenges: '{"year":2026,"books":10,"pages":null}',
    }),
  );
  return lib;
}

describe.runIf(hasRealBackup)('real Openreads backup', () => {
  it('restores, exports and re-imports with identical books, covers and challenges', async () => {
    const original = readRealBackup();
    const files = unzipSync(original);
    const lib = await memoryLibrary();

    const report = await restoreBackup(lib, original);
    expect(report.skipped).toEqual([]);
    expect(report.coversMissing).toEqual([]);

    const { bytes, report: exp } = await createBackup(lib);
    const out = unzipSync(bytes);

    // books.backup is identical to Openreads' except for the added uuid keys.
    const exported = strFromU8(out['books.backup'] ?? new Uint8Array())
      .split('@@@@@')
      .map((e) =>
        JSON.stringify(Book.fromJSON(JSON.parse(e) as Record<string, unknown>).toJSON(false)),
      )
      .join('@@@@@');
    expect(exported).toBe(strFromU8(files['books.backup'] ?? new Uint8Array()));

    const jpgs = (f: Record<string, Uint8Array>) =>
      Object.entries(f)
        .filter(([n]) => n.endsWith('.jpg'))
        .map(([n, b]) => [n, sha(b)])
        .sort();
    expect(jpgs(out)).toEqual(jpgs(files));
    expect(exp.covers).toBe(report.covers);
    expect(out['challenges.backup'] === undefined).toBe(files['challenges.backup'] === undefined);
    expect(strFromU8(out['info.txt'] ?? new Uint8Array())).toMatch(/\nBackup version: 5$/);

    // Web -> web keeps uuids.
    const uuids = lib.sql.select('SELECT id, uuid FROM booksTable ORDER BY id');
    const lib2 = await memoryLibrary();
    await restoreBackup(lib2, bytes);
    expect(lib2.sql.select('SELECT id, uuid FROM booksTable ORDER BY id')).toEqual(uuids);
  });
});

describe('restoreBackup — synthetic', () => {
  it('restores books, covers and challenges; uuids are generated', async () => {
    const lib = await seeded();
    const rows = lib.sql.select('SELECT id, title, has_cover, uuid FROM booksTable ORDER BY id');
    expect(rows.map((r) => [r.id, r.has_cover])).toEqual([
      [1, 1],
      [2, 0],
    ]);
    expect(rows.every((r) => typeof r.uuid === 'string')).toBe(true);
    const gen = await currentCoverGeneration(lib.db);
    expect(lib.covers.files.get(gen)?.get(1)).toEqual(jpeg(1));
    expect(lib.challenges.list().map((c) => c.year)).toEqual([2026]);
  });

  it('replaces the previous library and removes old covers', async () => {
    const lib = await seeded();
    const oldGen = await currentCoverGeneration(lib.db);
    await restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(9, { has_cover: 1 })], covers: { 9: jpeg(9) } }),
    );
    expect(lib.sql.select('SELECT id FROM booksTable').map((r) => r.id)).toEqual([9]);
    const gen = await currentCoverGeneration(lib.db);
    expect(gen).not.toBe(oldGen);
    expect([...lib.covers.files.keys()]).toEqual([gen]);
  });

  it('clears challenges when the backup has none, like Openreads', async () => {
    const lib = await seeded();
    const report = await restoreBackup(lib, makeBackup({ books: [bookEntry(1)] }));
    expect(report.challenges).toBe('cleared');
    expect(lib.challenges.load()).toBeNull();
  });

  it('keeps books whose cover file is missing, with has_cover = 0', async () => {
    const lib = await memoryLibrary();
    const report = await restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(3, { has_cover: 1 })] }),
    );
    expect(report.coversMissing).toEqual([3]);
    expect(lib.sql.select('SELECT has_cover FROM booksTable')[0]?.has_cover).toBe(0);
  });

  it('accepts the legacy |||||-separated books', async () => {
    const lib = await memoryLibrary();
    const text = [bookEntry(1), bookEntry(2)].map((b) => JSON.stringify(b)).join('|||||');
    expect((await restoreBackup(lib, makeBackup({ booksText: text }))).books).toBe(2);
  });

  it('skips unreadable entries and reports them', async () => {
    const lib = await memoryLibrary();
    const text = [JSON.stringify(bookEntry(1)), '{"id":2,"title":null}', 'garbage'].join('@@@@@');
    const report = await restoreBackup(lib, makeBackup({ booksText: text }));
    expect(report.books).toBe(1);
    expect(report.skipped.map((s) => s.index)).toEqual([1, 2]);
  });

  it('regenerates duplicate or malformed uuids', () => {
    const u = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';
    const parsed = parseBackup(
      makeBackup({
        books: [bookEntry(1, { uuid: u }), bookEntry(2, { uuid: u }), bookEntry(3, { uuid: 'x' })],
      }),
    );
    expect(parsed.books.map((b) => b.uuid)).toEqual([u, null, null]);
    expect(parsed.uuidsRegenerated).toBe(2);
  });

  it('restores an empty library', async () => {
    const lib = await seeded();
    expect((await restoreBackup(lib, makeBackup({ booksText: '' }))).books).toBe(0);
    expect(lib.sql.select('SELECT COUNT(*) AS n FROM booksTable')[0]?.n).toBe(0);
  });
});

describe('restoreBackup — failures leave the library untouched', () => {
  const bad: [string, () => Uint8Array][] = [
    ['not a zip', () => new Uint8Array([1, 2, 3, 4])],
    ['no info.txt', () => makeBackup({ books: [bookEntry(1)], info: null })],
    [
      'wrong version',
      () => makeBackup({ books: [bookEntry(1)], info: 'App version: 1\nBackup version: 4' }),
    ],
    ['no readable book', () => makeBackup({ booksText: 'nope@@@@@also nope' })],
    ['damaged challenges', () => makeBackup({ books: [bookEntry(1)], challenges: '{"year":' })],
  ];
  it.each(bad)('%s', async (_name, make) => {
    const lib = await seeded();
    const before = await snapshot(lib);
    await expect(restoreBackup(lib, make())).rejects.toBeInstanceOf(BackupError);
    expect(await snapshot(lib)).toEqual(before);
  });

  it('storage full while writing covers', async () => {
    const lib = await seeded();
    const before = await snapshot(lib);
    lib.covers.failWritesAfter = 1;
    const covers = { 1: jpeg(1), 2: jpeg(2), 3: jpeg(3) };
    const books = [1, 2, 3].map((i) => bookEntry(i, { has_cover: 1 }));
    await expect(restoreBackup(lib, makeBackup({ books, covers }))).rejects.toThrow(/Quota/);
    expect(await snapshot(lib)).toEqual(before);
  });

  it('database failure during the swap', async () => {
    const lib = await seeded();
    const before = await snapshot(lib);
    const failing = { ...lib, db: asyncDb(lib.sql, { failBatch: true }) };
    await expect(
      restoreBackup(
        failing,
        makeBackup({ books: [bookEntry(5, { has_cover: 1 })], covers: { 5: jpeg(5) } }),
      ),
    ).rejects.toThrow();
    expect(await snapshot(lib)).toEqual(before);
  });

  it('safety copy failure aborts the restore', async () => {
    const lib = await seeded();
    const before = await snapshot(lib);
    await expect(
      restoreBackup(lib, makeBackup({ books: [bookEntry(5)] }), {
        saveSafetyCopy: () => Promise.reject(new Error('disk full')),
      }),
    ).rejects.toThrow('disk full');
    expect(await snapshot(lib)).toEqual(before);
  });

  it('the safety copy is a valid backup of the previous library', async () => {
    const lib = await seeded();
    let copy: Uint8Array | undefined;
    await restoreBackup(lib, makeBackup({ books: [bookEntry(5)] }), {
      saveSafetyCopy: (b) => ((copy = b), Promise.resolve()),
    });
    const parsed = parseBackup(copy ?? new Uint8Array());
    expect(parsed.books.map((b) => b.id)).toEqual([1, 2]);
    expect(parsed.covers.get(1)).toEqual(jpeg(1));
    expect(parsed.challenges).toBe('{"year":2026,"books":10,"pages":null}');
  });
});

describe('createBackup', () => {
  it('writes has_cover = 0 when the cover file is gone', async () => {
    const lib = await seeded();
    await lib.covers.remove(await currentCoverGeneration(lib.db), 1);
    const { bytes, report } = await createBackup(lib);
    expect(report.missingCovers).toEqual([1]);
    const entry = parseBackup(bytes).books.find((b) => b.id === 1);
    expect(entry?.hasCover).toBe(false);
  });

  it('refuses books containing the separator', async () => {
    const lib = await seeded();
    lib.sql.exec("UPDATE booksTable SET notes = 'a @@@@@ b' WHERE id = 2");
    await expect(createBackup(lib)).rejects.toThrow(/@@@@@/);
  });

  it('includes uuids and the version line Openreads checks', async () => {
    const lib = await seeded();
    const files = unzipSync((await createBackup(lib)).bytes);
    const first = JSON.parse(
      strFromU8(files['books.backup'] ?? new Uint8Array()).split('@@@@@')[0] ?? '',
    ) as Record<string, unknown>;
    expect(typeof first.uuid).toBe('string');
    expect(strFromU8(files['info.txt'] ?? new Uint8Array()).split('\n')[1]).toBe(
      'Backup version: 5',
    );
  });
});

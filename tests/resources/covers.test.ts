// P1-1b: copy-on-write covers. Invariant after every operation and failure:
// has_cover = 1  <=>  a web_covers row exists  <=>  its file exists in the current generation.
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { currentCoverGeneration } from '../../src/core/helpers/backup/backup-general';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { cleanupCoverGenerations } from '../../src/resources/storage-cleanup';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { openBooksDatabase } from '../../src/database/database-provider';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { collectCoverGarbage } from '../../src/resources/covers';
import { Repository, type CoverAction } from '../../src/resources/repository';
import { asyncDb, memoryLibrary, reopenableLibrary, type TestLibrary } from '../helpers/library';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

const d = DartDateTime.parse('2026-01-01T00:00:00.000');
const book = (title: string, extra: Partial<ConstructorParameters<typeof Book>[0]> = {}) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: d,
    dateModified: d,
    ...extra,
  });
const bytes = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, n, n, n]);

async function invariant(lib: TestLibrary): Promise<void> {
  const gen = await currentCoverGeneration(lib.db);
  const rows = lib.sql.select(
    'SELECT b.id, b.has_cover, c.file FROM booksTable b LEFT JOIN web_covers c ON c.book_id = b.id',
  );
  for (const r of rows) {
    const hasRow = r.file !== null;
    expect({ id: r.id, has_cover: r.has_cover === 1 }).toEqual({ id: r.id, has_cover: hasRow });
    if (hasRow) expect(await lib.covers.readFile(gen, String(r.file))).not.toBeNull();
  }
  // No web_covers row without a book.
  expect(
    lib.sql.select(
      'SELECT COUNT(*) AS n FROM web_covers WHERE book_id NOT IN (SELECT id FROM booksTable)',
    ),
  ).toEqual([{ n: 0 }]);
}

async function filesIn(lib: TestLibrary): Promise<string[]> {
  return (await lib.covers.listFiles(await currentCoverGeneration(lib.db))).sort();
}

async function setup() {
  const lib = await memoryLibrary();
  return { lib, repo: new Repository(lib) };
}

describe('cover actions', () => {
  it('addBook with a cover stores it; readCover returns it', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    expect((await repo.getBook(id))?.hasCover).toBe(true);
    expect(await repo.readCover(id)).toEqual(bytes(1));
    await invariant(lib);
  });

  it('replacing a cover never touches the old file until the new one is committed', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const before = await filesIn(lib);
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: bytes(2) });
    expect(await repo.readCover(id)).toEqual(bytes(2));
    const after = await filesIn(lib);
    expect(after).toHaveLength(1); // old file collected
    expect(after).not.toEqual(before); // new name, never overwritten in place
    await invariant(lib);
  });

  it('remove clears has_cover and blur_hash and collects the file', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a', { blurHash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' }), {
      kind: 'set',
      bytes: bytes(1),
    });
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'remove' });
    const stored = await repo.getBook(id);
    expect([stored?.hasCover, stored?.blurHash]).toEqual([false, null]);
    expect(await repo.readCover(id)).toBeNull();
    expect(await filesIn(lib)).toEqual([]);
    await invariant(lib);
  });

  it('keep ignores the caller hasCover; plain writes cannot change has_cover', async () => {
    const { lib, repo } = await setup();
    const withCover = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const without = await repo.addBook(book('b'), { kind: 'keep' });
    await repo.updateBookWithCover((await repo.getBook(withCover))!.copyWith({ hasCover: false }), {
      kind: 'keep',
    });
    await repo.updateBook((await repo.getBook(without))!.copyWith({ hasCover: true }));
    const plain = await repo.insertBook(book('c', { hasCover: true }));
    expect((await repo.getBook(withCover))?.hasCover).toBe(true);
    expect((await repo.getBook(without))?.hasCover).toBe(false);
    expect((await repo.getBook(plain))?.hasCover).toBe(false);
    await invariant(lib);
  });

  it('saveCovers sets covers for existing books only', async () => {
    const { lib, repo } = await setup();
    const id = await repo.insertBook(book('a'));
    await repo.saveCovers(
      new Map([
        [id, { bytes: bytes(3), blurHash: null }],
        [id + 50, { bytes: bytes(4), blurHash: null }],
      ]),
    );
    expect(await repo.readCover(id)).toEqual(bytes(3));
    expect(lib.sql.select('SELECT book_id FROM web_covers')).toEqual([{ book_id: id }]);
    expect(await filesIn(lib)).toHaveLength(1);
    await invariant(lib);
  });

  it('deleting books removes their mapping and files (all delete paths)', async () => {
    const { lib, repo } = await setup();
    const a = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const b = await repo.addBook(book('b'), { kind: 'set', bytes: bytes(2) });
    const c = await repo.addBook(book('c'), { kind: 'set', bytes: bytes(3) });
    await repo.addBook(book('d'), { kind: 'set', bytes: bytes(4) });
    await repo.deleteBooksAndCovers(new Set([a]));
    await repo.deleteBook(b); // Dart's plain delete also leaves no orphan here
    await repo.deleteBooks(new Set([c]));
    expect(await filesIn(lib)).toHaveLength(1);
    await invariant(lib);
    await repo.removeAllBooks();
    expect(await filesIn(lib)).toEqual([]);
    await invariant(lib);
  });
});

describe('failures never lose the committed cover', () => {
  it('file write fails: nothing committed, old cover intact', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    lib.covers.failWritesAfter = 0;
    await expect(
      repo.updateBookWithCover((await repo.getBook(id))!.copyWith({ title: 'changed' }), {
        kind: 'set',
        bytes: bytes(2),
      }),
    ).rejects.toThrow();
    lib.covers.failWritesAfter = null;
    expect((await repo.getBook(id))?.title).toBe('a');
    expect(await repo.readCover(id)).toEqual(bytes(1));
    await invariant(lib);
  });

  it('commit fails: old cover intact; the orphan new file is collected', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const failing = new Repository({ ...lib, db: asyncDb(lib.sql, { failBatch: true }) });
    await expect(
      failing.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: bytes(2) }),
    ).rejects.toThrow();
    expect(await repo.readCover(id)).toEqual(bytes(1));
    await collectCoverGarbage(lib); // as at the next operation or startup
    expect(await filesIn(lib)).toHaveLength(1);
    await invariant(lib);
  });

  it('a new book whose commit fails leaves no book and, after GC, no file', async () => {
    const lib = await memoryLibrary();
    const failing = new Repository({ ...lib, db: asyncDb(lib.sql, { failBatch: true }) });
    await expect(failing.addBook(book('a'), { kind: 'set', bytes: bytes(1) })).rejects.toThrow();
    await collectCoverGarbage(lib);
    expect(lib.sql.select('SELECT COUNT(*) AS n FROM booksTable')).toEqual([{ n: 0 }]);
    expect(await filesIn(lib)).toEqual([]);
  });

  it('GC never removes a referenced file, only unreferenced ones', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const gen = await currentCoverGeneration(lib.db);
    await lib.covers.writeFile(gen, 'c-orphan.jpg', bytes(9));
    await collectCoverGarbage(lib);
    expect(await filesIn(lib)).toHaveLength(1);
    expect(await repo.readCover(id)).toEqual(bytes(1));
  });

  it('a GC failure does not fail the cover operation that triggered it', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const remove = lib.covers.removeFile.bind(lib.covers);
    lib.covers.removeFile = () => Promise.reject(new Error('disk says no'));
    await expect(
      repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: bytes(2) }),
    ).resolves.toBe(1);
    lib.covers.removeFile = remove;
    expect(await repo.readCover(id)).toEqual(bytes(2));
    await invariant(lib);
  });
});

describe('restore, export and startup with web_covers', () => {
  it('restore maps every restored cover; export after a replace has the new bytes', async () => {
    const { lib, repo } = await setup();
    await restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(1, { has_cover: 1 }), bookEntry(2)], covers: { 1: jpeg(1) } }),
      { skipSafetyCopy: true },
    );
    await invariant(lib);
    expect(await repo.readCover(1)).toEqual(jpeg(1));

    await repo.updateBookWithCover((await repo.getBook(1))!, { kind: 'set', bytes: bytes(7) });
    const files = unzipSync((await createBackup(lib)).bytes);
    expect(files['1.jpg']).toEqual(bytes(7));
    expect(strFromU8(files['books.backup']!)).toContain('"has_cover":1');
  });

  it('startup cleanup also collects unreferenced files in the current generation', async () => {
    const { lib, repo } = await setup();
    await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    await lib.covers.writeFile(
      await currentCoverGeneration(lib.db),
      'c-left-by-crash.jpg',
      bytes(2),
    );
    await cleanupCoverGenerations(lib);
    expect(await filesIn(lib)).toHaveLength(1);
    await invariant(lib);
  });

  it('web migration 3 maps covers of an existing (web schema 2) library', async () => {
    const lib = await memoryLibrary();
    lib.sql.exec(
      "INSERT INTO booksTable (title, author, status, has_cover, readings, date_added, date_modified, book_type) VALUES ('t', 'a', 0, 1, '', 'x', 'x', 'paperback')",
    );
    lib.sql.exec('DROP TABLE web_covers');
    lib.sql.exec('DROP TRIGGER IF EXISTS web_covers_follow_book_delete');
    lib.sql.exec("UPDATE web_meta SET value = '2' WHERE key = 'web_schema_version'");
    openBooksDatabase(lib.sql, { now: '2026-12-15T00:00:00.000' });
    expect(lib.sql.select('SELECT book_id, file FROM web_covers')).toEqual([
      { book_id: 1, file: '1.jpg' },
    ]);
  });
});

describe('review follow-ups (P1-1b)', () => {
  it('addBook with remove clears the blurhash too', async () => {
    const { repo } = await setup();
    const id = await repo.addBook(book('a', { blurHash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' }), {
      kind: 'remove',
    });
    expect((await repo.getBook(id))?.blurHash).toBeNull();
  });

  it('a failure after the mapping changed inside the transaction rolls everything back', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    // update book (1st), upsert mapping (2nd), then fail before the has_cover update.
    const failing = new Repository({ ...lib, db: asyncDb(lib.sql, { failAfterStatements: 2 }) });
    await expect(
      failing.updateBookWithCover((await repo.getBook(id))!.copyWith({ title: 'x' }), {
        kind: 'set',
        bytes: bytes(2),
      }),
    ).rejects.toThrow(/mid-transaction/);
    expect((await repo.getBook(id))?.title).toBe('a');
    expect(await repo.readCover(id)).toEqual(bytes(1));
    await collectCoverGarbage(lib);
    expect(await filesIn(lib)).toHaveLength(1);
    await invariant(lib);
  });

  it('saveCovers with the second file write failing commits nothing', async () => {
    const { lib, repo } = await setup();
    const a = await repo.insertBook(book('a'));
    const b = await repo.insertBook(book('b'));
    lib.covers.failWritesAfter = 1;
    await expect(
      repo.saveCovers(
        new Map([
          [a, { bytes: bytes(1), blurHash: null }],
          [b, { bytes: bytes(2), blurHash: null }],
        ]),
      ),
    ).rejects.toThrow();
    lib.covers.failWritesAfter = null;
    expect(lib.sql.select('SELECT COUNT(*) AS n FROM web_covers')).toEqual([{ n: 0 }]);
    await collectCoverGarbage(lib);
    expect(await filesIn(lib)).toEqual([]);
    await invariant(lib);
  });

  /** A "restart": fresh library objects over the same database and files. */
  async function restart(lib: TestLibrary): Promise<TestLibrary> {
    const fresh = await memoryLibrary();
    const restarted = { ...fresh, sql: lib.sql, db: lib.db, covers: lib.covers };
    await cleanupCoverGenerations(restarted);
    return restarted;
  }

  it('restart after a crash before the commit: the staged file is collected, old cover kept', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    // Crash right after writing the new file, before the transaction.
    await lib.covers.writeFile(await currentCoverGeneration(lib.db), 'c-staged.jpg', bytes(2));
    const after = await restart(lib);
    expect(await new Repository(after).readCover(id)).toEqual(bytes(1));
    expect(await filesIn(after)).toHaveLength(1);
    await invariant(after);
  });

  it('restart after a crash after the commit but before GC: the new cover wins, old file goes', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const remove = lib.covers.removeFile.bind(lib.covers);
    lib.covers.removeFile = () => Promise.reject(new Error('crash before GC'));
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: bytes(2) });
    lib.covers.removeFile = remove;
    expect(await filesIn(lib)).toHaveLength(2); // old file still there
    const after = await restart(lib);
    expect(await new Repository(after).readCover(id)).toEqual(bytes(2));
    expect(await filesIn(after)).toHaveLength(1);
    await invariant(after);
  });

  it('startup reconciles mappings whose file is missing (pre-migration-3 databases)', async () => {
    const lib = await memoryLibrary();
    lib.sql.exec(
      "INSERT INTO booksTable (title, author, status, has_cover, readings, date_added, date_modified, book_type) VALUES ('t', 'a', 0, 1, '', 'x', 'x', 'paperback')",
    );
    lib.sql.exec('DROP TABLE web_covers');
    lib.sql.exec('DROP TRIGGER IF EXISTS web_covers_follow_book_delete');
    lib.sql.exec("UPDATE web_meta SET value = '2' WHERE key = 'web_schema_version'");
    openBooksDatabase(lib.sql, { now: '2026-12-15T00:00:00.000' });
    await cleanupCoverGenerations(lib);
    expect(lib.sql.select('SELECT has_cover FROM booksTable')).toEqual([{ has_cover: 0 }]);
    await invariant(lib);
  });
});

describe('reopen after a crash (persisted storage, review round 2)', () => {
  it('crash after writing the new file, before the commit: old cover kept, file collected', async () => {
    const { lib, reopen } = await reopenableLibrary();
    const id = await new Repository(lib).addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const crashing = new Repository({ ...lib, db: asyncDb(lib.sql, { failBatch: true }) });
    await expect(
      crashing.updateBookWithCover((await new Repository(lib).getBook(id))!, {
        kind: 'set',
        bytes: bytes(2),
      }),
    ).rejects.toThrow();
    expect(await filesIn(lib)).toHaveLength(2); // the staged file is on disk
    const after = await reopen();
    const repo = new Repository(after);
    expect(await repo.readCover(id)).toEqual(bytes(1));
    expect((await repo.getBook(id))?.hasCover).toBe(true);
    expect(await filesIn(after)).toHaveLength(1);
    await invariant(after);
  });

  it('crash after the commit, before GC: new cover after reopen, old file collected', async () => {
    const { lib, reopen } = await reopenableLibrary();
    const repo = new Repository(lib);
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    lib.covers.removeFile = () => Promise.reject(new Error('crash before GC'));
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: bytes(2) });
    expect(await filesIn(lib)).toHaveLength(2);
    const after = await reopen();
    expect(await new Repository(after).readCover(id)).toEqual(bytes(2));
    expect(await filesIn(after)).toHaveLength(1);
    await invariant(after);
  });
});

describe('what the reader did in the form, for covers online', () => {
  const said = (lib: TestLibrary) =>
    lib.sql.select('SELECT book_id, removed, chosen, unsent FROM web_cover_sync')[0];
  const tokenOf = async (lib: TestLibrary) =>
    `${await currentCoverGeneration(lib.db)}/${String(lib.sql.select('SELECT file FROM web_covers')[0]!.file)}`;
  const saves = {
    unchanged: async (repo: Repository, id: number, cover: CoverAction) => {
      const { book: stored, rev } = (await repo.getBookSnapshot(id))!;
      expect(await repo.updateBookIfUnchanged(stored, rev, cover)).toMatchObject({ kind: 'saved' });
    },
    overwrite: async (repo: Repository, id: number, cover: CoverAction) =>
      void (await repo.overwriteBook((await repo.getBook(id))!, cover)),
    plain: async (repo: Repository, id: number, cover: CoverAction) =>
      void (await repo.updateBookWithCover((await repo.getBook(id))!, cover)),
  };

  it.each(Object.entries(saves))('chosen or taken away is written with it: %s', async (_, save) => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    expect(said(lib)).toBeUndefined();
    await save(repo, id, { kind: 'set', bytes: bytes(2) });
    const first = await tokenOf(lib);
    expect(said(lib)).toEqual({ book_id: id, removed: 0, chosen: first, unsent: first });
    await save(repo, id, { kind: 'keep' });
    expect(said(lib)).toMatchObject({ removed: 0, chosen: await tokenOf(lib) });
    await save(repo, id, { kind: 'remove' });
    expect(said(lib)).toEqual({ book_id: id, removed: 1, chosen: null, unsent: null });
    await save(repo, id, { kind: 'set', bytes: bytes(3) });
    const token = await tokenOf(lib);
    expect(said(lib)).toEqual({ book_id: id, removed: 0, chosen: token, unsent: token });
  });

  it('a picture that the app found is no choice, and there is nothing to take away', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const id = await repo.addBook(book('a'), { kind: 'keep' });
    await saves.unchanged(repo, id, { kind: 'remove' });
    expect(said(lib)).toBeUndefined();
    await saves.unchanged(repo, id, { kind: 'set', bytes: bytes(1) });
    const chosen = await tokenOf(lib);
    await repo.saveCovers(new Map([[id, { bytes: bytes(2), blurHash: null }]]));
    expect(said(lib)).toMatchObject({ chosen });
    expect(await tokenOf(lib)).not.toBe(chosen);
  });

  it('a lost file is not taken away by the reader, and a restore forgets what was said', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    await saves.plain(repo, id, { kind: 'set', bytes: bytes(2) });
    lib.covers.files.clear();
    await cleanupCoverGenerations(lib);
    expect((await repo.getBook(id))!.hasCover).toBe(false);
    expect(said(lib)).toMatchObject({ removed: 0 });
    const { bytes: backup } = await createBackup(lib);
    await restoreBackup(lib, backup);
    expect(said(lib)).toBeUndefined();
  });

  it('a save that fails says nothing', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const failing = new Repository({ ...lib, db: asyncDb(lib.sql, { failAfterStatements: 3 }) });
    await expect(saves.plain(failing, id, { kind: 'remove' })).rejects.toThrow();
    expect(said(lib)).toBeUndefined();
    expect(await repo.readCover(id)).toEqual(bytes(1));
  });
});

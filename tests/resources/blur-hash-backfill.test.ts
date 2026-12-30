// P3-2 (database part): blurhash follows the cover, and the backfill can't cause edit conflicts
// (plans/phase-3.md contracts 1 and 2).
import { describe, expect, it } from 'vitest';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { BookFormat } from '../../src/core/constants/enums/book-format';
import { openBooksDatabase } from '../../src/database/database-provider';
import { WEB_SCHEMA_VERSION } from '../../src/database/web-migrations';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Repository, type CoverAction } from '../../src/resources/repository';
import type { LibraryEvent } from '../../src/resources/library-events';
import { memoryLibrary, reopenableLibrary, type TestLibrary } from '../helpers/library';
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

async function setup() {
  const lib = await memoryLibrary();
  const events: LibraryEvent[] = [];
  lib.events.subscribe((e) => void events.push(e));
  return { lib, repo: new Repository(lib), events };
}

const rev = (lib: TestLibrary, id: number) =>
  Number(lib.sql.select('SELECT rev FROM web_book_rev WHERE book_id = ?', [id])[0]?.rev);
const hashOf = (lib: TestLibrary, id: number) =>
  lib.sql.select('SELECT blur_hash FROM booksTable WHERE id = ?', [id])[0]?.blur_hash ?? null;

/** A book with a cover and no hash, as a v3 restore or a Phase 2 cover change leaves it. */
async function bookWithCover(repo: Repository, title = 'c', n = 1) {
  return repo.addBook(book(title), { kind: 'set', bytes: jpeg(n) });
}

/** Backfills `id` through the repository API (list → read → write). */
async function backfill(repo: Repository, id: number, hash: string) {
  const [entry] = (await repo.listBooksMissingBlurHash(id - 1, 1)).filter((e) => e.id === id);
  expect(entry).toBeDefined();
  return repo.setBlurHashesIfCoversUnchanged([{ id, blurHash: hash, token: entry!.token }]);
}

describe('migration 5: the revision trigger ignores blur_hash', () => {
  it('lists every booksTable column except blur_hash; that of the copy online also no cover', async () => {
    const { lib } = await setup();
    const columns = lib.sql
      .select('PRAGMA table_info(booksTable)')
      .map((r) => String(r.name))
      .filter((c) => c !== 'blur_hash')
      .sort();
    for (const trigger of [
      'web_book_rev_update',
      'web_content_book_update',
      'web_copy_book_update',
    ]) {
      const sql = String(
        lib.sql.select('SELECT sql FROM sqlite_master WHERE name = ?', [trigger])[0]?.sql,
      );
      const listed = /UPDATE OF (.+?) ON booksTable/i
        .exec(sql)![1]!
        .split(',')
        .map((c) => c.trim())
        .sort();
      expect(listed, trigger).toEqual(
        trigger === 'web_copy_book_update' ? columns.filter((c) => c !== 'has_cover') : columns,
      );
    }
    expect(WEB_SCHEMA_VERSION).toBe(11);
  });

  it('a blur-only update keeps the revision; any other column bumps it, even unchanged', async () => {
    const { lib, repo } = await setup();
    const id = await bookWithCover(repo);
    const r0 = rev(lib, id);
    lib.sql.exec("UPDATE booksTable SET blur_hash = 'LKO2?U%2Tw=w' WHERE id = ?", [id]);
    expect(rev(lib, id)).toBe(r0);
    lib.sql.exec('UPDATE booksTable SET has_cover = 1 WHERE id = ?', [id]); // same value
    expect(rev(lib, id)).toBeGreaterThan(r0);
  });

  it('upgrades a populated web-v4 library; revisions stay unique', async () => {
    const { lib, reopen } = await reopenableLibrary();
    const repo = new Repository(lib);
    const id = await bookWithCover(repo);
    await repo.insertBooks([book('x'), book('y')]);
    // Simulate web schema 4: the update trigger fired on every column.
    lib.sql.exec('DROP TRIGGER web_book_rev_update');
    lib.sql.exec(
      'CREATE TRIGGER web_book_rev_update AFTER UPDATE ON booksTable BEGIN ' +
        "UPDATE web_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'book_rev_seq'; " +
        'INSERT OR REPLACE INTO web_book_rev (book_id, rev) ' +
        "VALUES (NEW.id, (SELECT CAST(value AS INTEGER) FROM web_meta WHERE key = 'book_rev_seq')); END",
    );
    lib.sql.exec("UPDATE web_meta SET value = '4' WHERE key = 'web_schema_version'");
    openBooksDatabase(lib.sql, { now: '2026-12-18T00:00:00.000' });
    const r0 = rev(lib, id);
    expect(await backfill(repo, id, 'LKO2?U%2Tw=w')).toEqual([id]);
    expect(rev(lib, id)).toBe(r0);
    const after = await reopen();
    const all = after.sql.select('SELECT rev FROM web_book_rev').map((r) => r.rev);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('every write path except the blur-only write still bumps the revision', () => {
  type Case = [string, (repo: Repository, id: number, other: number) => Promise<unknown>];
  const cases: Case[] = [
    ['updateBook', async (r, id) => r.updateBook((await r.getBook(id))!.copyWith({ title: 'u' }))],
    [
      'updateBookWithCover keep',
      async (r, id) =>
        r.updateBookWithCover((await r.getBook(id))!.copyWith({ title: 'k' }), { kind: 'keep' }),
    ],
    [
      'updateBookWithCover set',
      async (r, id) =>
        r.updateBookWithCover((await r.getBook(id))!, { kind: 'set', bytes: jpeg(9) }),
    ],
    [
      'updateBookWithCover remove',
      async (r, id) => r.updateBookWithCover((await r.getBook(id))!, { kind: 'remove' }),
    ],
    [
      'updateBookIfUnchanged',
      async (r, id) => {
        const s = (await r.getBookSnapshot(id))!;
        return r.updateBookIfUnchanged(s.book.copyWith({ title: 'g' }), s.rev, { kind: 'keep' });
      },
    ],
    ['overwriteBook', async (r, id) => r.overwriteBook((await r.getBook(id))!, { kind: 'keep' })],
    ['bulkUpdateBookFormat', (r, id) => r.bulkUpdateBookFormat(new Set([id]), BookFormat.ebook)],
    ['bulkUpdateBookAuthor', (r, id) => r.bulkUpdateBookAuthor(new Set([id]), 'B')],
    ['bulkUpdateBookPublisher', (r, id) => r.bulkUpdateBookPublisher(new Set([id]), 'P')],
    ['bulkSetDeleted', (r, id) => r.bulkSetDeleted(new Set([id]), true)],
    [
      'saveCovers',
      (r, id) => r.saveCovers(new Map([[id, { bytes: jpeg(8), blurHash: 'LKO2?U%2Tw=w' }]])),
    ],
  ];
  it.each(cases)('%s', async (_name, write) => {
    const { lib, repo } = await setup();
    const id = await bookWithCover(repo);
    const other = await repo.insertBook(book('o'));
    const r0 = rev(lib, id);
    await write(repo, id, other);
    expect(rev(lib, id)).toBeGreaterThan(r0);
  });
});

describe('keep rule: the stored hash survives a keep, whatever the draft carries', () => {
  const H = 'LKO2?U%2Tw=w';
  const N = 'L00000fQfQfQ';

  type KeepCase = [string, (repo: Repository, stale: Book) => Promise<unknown>];
  const keeps: KeepCase[] = [
    ['updateBook', (r, b) => r.updateBook(b)],
    ['updateBookWithCover', (r, b) => r.updateBookWithCover(b, { kind: 'keep' })],
    ['overwriteBook', (r, b) => r.overwriteBook(b, { kind: 'keep' })],
  ];
  it.each(keeps)('%s keep keeps the backfilled hash', async (_n, write) => {
    const { lib, repo } = await setup();
    const id = await bookWithCover(repo);
    const stale = (await repo.getBook(id))!.copyWith({ title: 'edited' }); // blurHash null
    await backfill(repo, id, H);
    await write(repo, stale);
    expect(hashOf(lib, id)).toBe(H);
    expect((await repo.getBook(id))!.title).toBe('edited');
  });

  it('a draft loaded before a backfill saves without a conflict and keeps the hash', async () => {
    const { lib, repo } = await setup();
    const id = await bookWithCover(repo);
    const snap = (await repo.getBookSnapshot(id))!;
    await backfill(repo, id, H);
    const saved = await repo.updateBookIfUnchanged(snap.book.copyWith({ title: 'x' }), snap.rev, {
      kind: 'keep',
    });
    expect(saved.kind).toBe('saved');
    expect(hashOf(lib, id)).toBe(H);
  });

  it('set writes the caller hash; remove clears it', async () => {
    const { lib, repo } = await setup();
    const id = await bookWithCover(repo);
    await backfill(repo, id, H);
    const b = (await repo.getBook(id))!;
    await repo.updateBookWithCover(b.copyWith({ blurHash: N }), { kind: 'set', bytes: jpeg(5) });
    expect(hashOf(lib, id)).toBe(N);
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'remove' });
    expect(hashOf(lib, id)).toBeNull();
  });

  it('a new book with keep has no cover and no hash; with set it has the caller hash', async () => {
    const { lib, repo } = await setup();
    const a = await repo.addBook(book('a', { blurHash: H }), { kind: 'keep' });
    expect(hashOf(lib, a)).toBeNull();
    const b = await repo.addBook(book('b', { blurHash: N }), { kind: 'set', bytes: jpeg(3) });
    expect(hashOf(lib, b)).toBe(N);
  });

  it('saveCovers writes each cover with its own hash', async () => {
    const { lib, repo } = await setup();
    const a = await repo.insertBook(book('a'));
    const b = await bookWithCover(repo, 'b');
    await repo.saveCovers(
      new Map([
        [a, { bytes: jpeg(1), blurHash: H }],
        [b, { bytes: jpeg(2), blurHash: null }],
      ]),
    );
    expect(hashOf(lib, a)).toBe(H);
    expect(hashOf(lib, b)).toBeNull();
    expect(await repo.readCover(a)).toEqual(jpeg(1));
  });
});

describe('write method x cover action matrix (stale non-null draft hash)', () => {
  const STORED = 'LKO2?U%2Tw=w';
  const STALE = 'LSTALEhash00';
  const NEW = 'L00000fQfQfQ';
  type Write = (repo: Repository, b: Book, cover: CoverAction) => Promise<unknown>;
  const writes: [string, Write][] = [
    ['updateBookWithCover', (r, b, c) => r.updateBookWithCover(b, c)],
    [
      'updateBookIfUnchanged',
      async (r, b, c) => {
        const res = await r.updateBookIfUnchanged(b, (await r.getBookSnapshot(b.id!))!.rev, c);
        expect(res.kind).toBe('saved');
      },
    ],
    ['overwriteBook', (r, b, c) => r.overwriteBook(b, c)],
  ];
  const covers: [string, CoverAction, string | null][] = [
    ['keep', { kind: 'keep' }, STORED],
    ['set', { kind: 'set', bytes: jpeg(7) }, NEW],
    ['remove', { kind: 'remove' }, null],
  ];
  for (const [wname, write] of writes) {
    it.each(covers)(`${wname} %s`, async (_c, cover, expected) => {
      const { lib, repo } = await setup();
      const id = await bookWithCover(repo);
      await backfill(repo, id, STORED);
      const r0 = rev(lib, id);
      const draft = (await repo.getBook(id))!.copyWith({
        blurHash: cover.kind === 'set' ? NEW : STALE, // a set brings its own hash
      });
      await write(repo, draft, cover);
      expect(hashOf(lib, id)).toBe(expected);
      expect(rev(lib, id)).toBeGreaterThan(r0);
    });
  }
  it.each(covers)('addBook %s', async (_c, cover) => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(
      book('n', { blurHash: cover.kind === 'set' ? NEW : STALE }),
      cover,
    );
    expect(hashOf(lib, id)).toBe(cover.kind === 'set' ? NEW : null);
    expect(rev(lib, id)).toBeGreaterThan(0);
  });
});

describe('backfill repository methods', () => {
  it('lists covered, hashless, not deleted books after the cursor, in id order', async () => {
    const { repo } = await setup();
    const a = await bookWithCover(repo, 'a');
    await repo.insertBook(book('no cover'));
    const b = await bookWithCover(repo, 'b', 2);
    const c = await bookWithCover(repo, 'c', 3);
    await repo.bulkSetDeleted(new Set([c]), true);
    const e = await bookWithCover(repo, 'e', 4);
    await backfill(repo, e, 'LKO2?U%2Tw=w');
    const listed = await repo.listBooksMissingBlurHash(0, 10);
    expect(listed.map((x) => x.id)).toEqual([a, b]);
    expect(listed[0]!.token.file).toMatch(/\.jpg$/);
    expect((await repo.listBooksMissingBlurHash(a, 10)).map((x) => x.id)).toEqual([b]);
    expect((await repo.listBooksMissingBlurHash(0, 1)).map((x) => x.id)).toEqual([a]);
  });

  it('reads the bytes only while the cover is still the listed one', async () => {
    const { repo } = await setup();
    const id = await bookWithCover(repo, 'a', 1);
    const [entry] = await repo.listBooksMissingBlurHash(0, 1);
    expect(await repo.readCoverIfToken(id, entry!.token)).toEqual(jpeg(1));
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: jpeg(2) });
    expect(await repo.readCoverIfToken(id, entry!.token)).toBeNull();
  });

  it('writes only blur_hash: no date_modified, no revision; one event with the written ids', async () => {
    const { lib, repo, events } = await setup();
    const a = await bookWithCover(repo, 'a', 1);
    const b = await bookWithCover(repo, 'b', 2);
    const listed = await repo.listBooksMissingBlurHash(0, 10);
    const before = lib.sql.select('SELECT * FROM booksTable ORDER BY id');
    const revs = [rev(lib, a), rev(lib, b)];
    events.length = 0;
    const written = await repo.setBlurHashesIfCoversUnchanged(
      listed.map((x) => ({ id: x.id, blurHash: `H${x.id}xxxxxxxxx`, token: x.token })),
    );
    expect(written).toEqual([a, b]);
    const after = lib.sql.select('SELECT * FROM booksTable ORDER BY id');
    expect(after.map((r) => ({ ...r, blur_hash: null }))).toEqual(
      before.map((r) => ({ ...r, blur_hash: null })),
    );
    expect([rev(lib, a), rev(lib, b)]).toEqual(revs);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'books', ids: [a, b] });
  });

  it('skips a cover replaced or removed, a deleted book, and a hash already set', async () => {
    const { lib, repo, events } = await setup();
    const replaced = await bookWithCover(repo, 'r', 1);
    const removed = await bookWithCover(repo, 'x', 2);
    const deleted = await bookWithCover(repo, 'd', 3);
    const hashed = await bookWithCover(repo, 'h', 4);
    const listed = await repo.listBooksMissingBlurHash(0, 10);
    await repo.updateBookWithCover((await repo.getBook(replaced))!, {
      kind: 'set',
      bytes: jpeg(9),
    });
    await repo.updateBookWithCover((await repo.getBook(removed))!, { kind: 'remove' });
    await repo.bulkSetDeleted(new Set([deleted]), true);
    await repo.updateBookWithCover((await repo.getBook(hashed))!.copyWith({ blurHash: 'MINE' }), {
      kind: 'set',
      bytes: jpeg(4),
    });
    events.length = 0;
    const written = await repo.setBlurHashesIfCoversUnchanged(
      listed.map((x) => ({ id: x.id, blurHash: 'LKO2?U%2Tw=w', token: x.token })),
    );
    expect(written).toEqual([]);
    expect(events).toHaveLength(0);
    expect(hashOf(lib, replaced)).toBeNull();
    expect(hashOf(lib, hashed)).toBe('MINE');
  });

  it('a restore with the same id and file name in a new generation is not the listed cover', async () => {
    const { lib, repo } = await setup();
    await restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(7, { has_cover: 1 })], covers: { 7: jpeg(1) } }),
      { skipSafetyCopy: true },
    );
    const [entry] = await repo.listBooksMissingBlurHash(0, 10);
    expect(entry!.id).toBe(7);
    await restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(7, { has_cover: 1 })], covers: { 7: jpeg(2) } }),
      { skipSafetyCopy: true },
    );
    const [again] = await repo.listBooksMissingBlurHash(0, 10);
    expect(again!.token.file).toBe(entry!.token.file); // same name ...
    expect(again!.token.generation).not.toBe(entry!.token.generation); // ... new generation
    expect(await repo.readCoverIfToken(7, entry!.token)).toBeNull();
    expect(
      await repo.setBlurHashesIfCoversUnchanged([{ id: 7, blurHash: 'X', token: entry!.token }]),
    ).toEqual([]);
    expect(hashOf(lib, 7)).toBeNull();
  });
});

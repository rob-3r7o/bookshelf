// P2-2c (database part): optimistic concurrency with per-book revisions (contract 3).
import { describe, expect, it } from 'vitest';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { openBooksDatabase } from '../../src/database/database-provider';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary, reopenableLibrary } from '../helpers/library';
import { bookEntry, makeBackup } from '../helpers/synthetic-backup';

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
  return { lib, repo: new Repository(lib) };
}

describe('revisions', () => {
  it('every insert and update gets a new, never reused revision; deletes drop it', async () => {
    const { lib, repo } = await setup();
    const a = await repo.insertBook(book('a'));
    const s1 = (await repo.getBookSnapshot(a))!;
    await repo.updateBook(s1.book.copyWith({ title: 'a2' }));
    const s2 = (await repo.getBookSnapshot(a))!;
    expect(s2.rev).toBeGreaterThan(s1.rev);
    await repo.bulkSetDeleted(new Set([a]), true); // soft delete is a change too
    const s3 = (await repo.getBookSnapshot(a))!;
    expect(s3.rev).toBeGreaterThan(s2.rev);
    await repo.deleteBook(a);
    expect(await repo.getBookSnapshot(a)).toBeNull();
    expect(lib.sql.select('SELECT COUNT(*) AS n FROM web_book_rev')).toEqual([{ n: 0 }]);
  });

  it('a restore that recreates the same id gets a revision never seen before', async () => {
    const { lib, repo } = await setup();
    await restoreBackup(lib, makeBackup({ books: [bookEntry(7)] }), { skipSafetyCopy: true });
    const before = (await repo.getBookSnapshot(7))!.rev;
    await restoreBackup(lib, makeBackup({ books: [bookEntry(7)] }), { skipSafetyCopy: true });
    expect((await repo.getBookSnapshot(7))!.rev).toBeGreaterThan(before);
  });

  it('migration 4 backfills existing books with distinct revisions and a counter beyond them', async () => {
    const { lib, reopen } = await reopenableLibrary();
    const repo = new Repository(lib);
    await repo.insertBooks([book('x'), book('y'), book('z')]);
    // Simulate a web-schema-3 library: drop what migration 4 created.
    lib.sql.exec('DROP TRIGGER web_book_rev_insert');
    lib.sql.exec('DROP TRIGGER web_book_rev_update');
    lib.sql.exec('DROP TRIGGER web_book_rev_delete');
    lib.sql.exec('DROP TABLE web_book_rev');
    lib.sql.exec("DELETE FROM web_meta WHERE key = 'book_rev_seq'");
    lib.sql.exec("UPDATE web_meta SET value = '3' WHERE key = 'web_schema_version'");
    openBooksDatabase(lib.sql, { now: '2026-12-15T00:00:00.000' });
    const revs = lib.sql.select('SELECT rev FROM web_book_rev ORDER BY book_id').map((r) => r.rev);
    expect(new Set(revs).size).toBe(3);
    const snap = (await repo.getBookSnapshot(1))!;
    const saved = await repo.updateBookIfUnchanged(snap.book.copyWith({ title: 'x2' }), snap.rev, {
      kind: 'keep',
    });
    expect(saved.kind).toBe('saved');
    const after = await reopen();
    const all = after.sql.select('SELECT rev FROM web_book_rev').map((r) => r.rev);
    expect(new Set(all).size).toBe(all.length);
    expect((await new Repository(after).getBook(1))?.title).toBe('x2');
  });
});

describe('getBookSnapshot', () => {
  it('returns the book and its revision from one query', async () => {
    const { lib, repo } = await setup();
    const id = await repo.insertBook(book('a'));
    const queries: string[] = [];
    const select = lib.db.select.bind(lib.db);
    lib.db.select = (sql, bind) => {
      queries.push(sql);
      return select(sql, bind);
    };
    const snap = await repo.getBookSnapshot(id);
    expect(queries).toHaveLength(1);
    expect(snap?.book.title).toBe('a');
    expect(typeof snap?.rev).toBe('number');
  });
});

describe('updateBookIfUnchanged', () => {
  it('saves when unchanged and returns the new revision; emits one event', async () => {
    const { lib, repo } = await setup();
    const id = await repo.insertBook(book('a'));
    const snap = (await repo.getBookSnapshot(id))!;
    const events: unknown[] = [];
    lib.events.subscribe((e) => events.push(e.ids));
    const res = await repo.updateBookIfUnchanged(snap.book.copyWith({ title: 'b' }), snap.rev, {
      kind: 'set',
      bytes: new Uint8Array([1]),
    });
    expect(res.kind).toBe('saved');
    expect(res.kind === 'saved' && res.rev > snap.rev).toBe(true);
    expect((await repo.getBook(id))?.title).toBe('b');
    expect(events).toEqual([[id]]);
  });

  it('a change in between (edit, soft delete, cover) is a conflict: nothing is written', async () => {
    const { lib, repo } = await setup();
    const id = await repo.insertBook(book('a'));
    for (const change of [
      async () => repo.updateBook((await repo.getBook(id))!.copyWith({ notes: 'other tab' })),
      () => repo.bulkSetDeleted(new Set([id]), true),
      () => repo.saveCovers(new Map([[id, { bytes: new Uint8Array([9]), blurHash: null }]])),
    ]) {
      const snap = (await repo.getBookSnapshot(id))!;
      await change();
      const before = (await repo.getBookSnapshot(id))!;
      const files = [...lib.covers.files.values()].reduce((n, m) => n + m.size, 0);
      const res = await repo.updateBookIfUnchanged(
        snap.book.copyWith({ title: 'stale' }),
        snap.rev,
        {
          kind: 'set',
          bytes: new Uint8Array([7]),
        },
      );
      expect(res.kind).toBe('conflict');
      const after = (await repo.getBookSnapshot(id))!;
      expect(after.rev).toBe(before.rev);
      expect(after.book.title).toBe(before.book.title);
      expect([...lib.covers.files.values()].reduce((n, m) => n + m.size, 0)).toBe(files); // no file written
    }
  });

  it('a book deleted or replaced by a restore: missing / conflict', async () => {
    const { lib, repo } = await setup();
    await restoreBackup(lib, makeBackup({ books: [bookEntry(5)] }), { skipSafetyCopy: true });
    const snap = (await repo.getBookSnapshot(5))!;
    await restoreBackup(lib, makeBackup({ books: [bookEntry(5, { title: 'Replaced' })] }), {
      skipSafetyCopy: true,
    });
    expect((await repo.updateBookIfUnchanged(snap.book, snap.rev, { kind: 'keep' })).kind).toBe(
      'conflict',
    );
    await repo.deleteBook(5);
    expect((await repo.updateBookIfUnchanged(snap.book, snap.rev, { kind: 'keep' })).kind).toBe(
      'missing',
    );
  });

  it('a change between the caller validating and the commit is caught (lock barrier)', async () => {
    const { lib, repo } = await setup();
    const id = await repo.insertBook(book('a'));
    const snap = (await repo.getBookSnapshot(id))!;
    // Another write is queued on the lock before our guarded save starts.
    const other = repo.updateBook(snap.book.copyWith({ notes: 'queued first' }));
    const guarded = repo.updateBookIfUnchanged(snap.book.copyWith({ title: 'mine' }), snap.rev, {
      kind: 'keep',
    });
    await other;
    expect((await guarded).kind).toBe('conflict');
    expect((await repo.getBook(id))?.notes).toBe('queued first');
    void lib;
  });
});

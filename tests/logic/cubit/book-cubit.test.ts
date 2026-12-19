// P2-2a: library store (Dart BookCubit lists and derived data) + event ids.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { createLibraryStore, createTrashStore } from '../../../src/logic/cubit/book-cubit';
import { Book } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { Reading } from '../../../src/model/reading';
import type { LibraryEvent } from '../../../src/resources/library-events';
import { Repository } from '../../../src/resources/repository';
import { restoreBackup } from '../../../src/core/helpers/backup/backup-import';
import { memoryLibrary } from '../../helpers/library';
import { bookEntry, makeBackup } from '../../helpers/synthetic-backup';

const d = (s: string) => DartDateTime.parse(s);
const date = d('2026-01-01T00:00:00.000');
const book = (title: string, extra: Partial<ConstructorParameters<typeof Book>[0]> = {}) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: date,
    dateModified: date,
    ...extra,
  });
const tick = () => new Promise((r) => setTimeout(r, 0));

async function setup() {
  const lib = await memoryLibrary();
  return { lib, repo: new Repository(lib) };
}

describe('event ids (contract 2)', () => {
  it('every repository write lists the ids it touched; global writes list none', async () => {
    const { lib, repo } = await setup();
    const seen: LibraryEvent[] = [];
    lib.events.subscribe((e) => seen.push(e));
    const a = await repo.insertBook(book('a'));
    const [b, c] = await repo.insertBooks([book('b'), book('c')]);
    await repo.updateBook((await repo.getBook(a))!.copyWith({ title: 'a2' }));
    await repo.bulkUpdateBookAuthor(new Set([b!, c!]), 'Z');
    await repo.bulkSetDeleted(new Set([c!]), true);
    const n = await repo.addBook(book('n'), { kind: 'set', bytes: new Uint8Array([1]) });
    await repo.updateBookWithCover((await repo.getBook(n))!, { kind: 'remove' });
    await repo.saveCovers(new Map([[a, { bytes: new Uint8Array([2]), blurHash: null }]]));
    await repo.deleteBooksAndCovers(new Set([n]));
    await repo.deleteBook(b!);
    await repo.removeAllBooks();
    await restoreBackup(lib, makeBackup({ books: [bookEntry(1)] }), { skipSafetyCopy: true });
    expect(seen.map((e) => [e.kind, e.ids])).toEqual([
      ['books', [a]],
      ['books', [b, c]],
      ['books', [a]],
      ['books', [b, c]],
      ['books', [c]],
      ['books', [n]],
      ['books', [n]],
      ['books', [a]],
      ['books', [n]],
      ['books', [b]],
      ['books', undefined],
      ['all', undefined],
    ]);
  });
});

describe('library store (BookCubit lists)', () => {
  it('loads the four lists in rowid order and derives tags, authors, publishers, years like Dart', async () => {
    const { lib, repo } = await setup();
    await repo.insertBooks([
      book('r1', {
        tags: 'b|||||A',
        author: 'Zed',
        publisher: 'P',
        readings: [new Reading(null, d('2024-05-01T00:00:00.000'))],
      }),
      book('ip', { status: BookStatus.inProgress, tags: 'a', author: 'alice', publisher: '' }),
      book('fl', { status: BookStatus.forLater, author: 'Zed', publisher: 'Q' }),
      book('un', {
        status: BookStatus.unfinished,
        readings: [new Reading(null, d('2019-01-01T00:00:00.000'))],
      }),
      book('r2', {
        readings: [
          new Reading(null, d('2026-01-01T00:00:00.000')),
          new Reading(null, d('2024-02-02T00:00:00.000')),
        ],
      }),
      book('gone', { deleted: true, tags: 'zz' }),
    ]);
    const store = createLibraryStore(lib);
    await store.getState().load();
    const s = store.getState();
    expect(s.status).toBe('ready');
    expect(s.lists[BookStatus.read].map((b) => b.title)).toEqual(['r1', 'r2']);
    expect(s.lists[BookStatus.inProgress].map((b) => b.title)).toEqual(['ip']);
    expect(s.lists[BookStatus.forLater].map((b) => b.title)).toEqual(['fl']);
    expect(s.lists[BookStatus.unfinished].map((b) => b.title)).toEqual(['un']);
    expect(s.tags).toEqual(['A', 'a', 'b']); // code-unit order; deleted books excluded
    expect(s.authors).toEqual(['A', 'Zed', 'alice']);
    expect(s.publishers).toEqual(['P', 'Q']); // empty publisher skipped
    expect(s.finishedYears).toEqual([2026, 2024]); // read list only, unique, descending
  });

  it('reloads on events; only the latest load applies (slow first load loses)', async () => {
    const { lib, repo } = await setup();
    await repo.insertBook(book('first'));
    const store = createLibraryStore(lib);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const select = lib.db.select.bind(lib.db);
    let calls = 0;
    lib.db.select = async (sql, bind) => {
      calls++;
      const rows = await select(sql, bind);
      if (calls === 1) await gate; // the first load is slow and returns old data
      return rows;
    };
    const slow = store.getState().load();
    await tick();
    lib.db.select = select;
    await repo.insertBook(book('second'));
    const fast = store.getState().load();
    await fast;
    release();
    await slow;
    expect(store.getState().lists[BookStatus.read].map((b) => b.title)).toEqual([
      'first',
      'second',
    ]);
  });

  it('subscribes to library events and unsubscribes on stop', async () => {
    const { lib, repo } = await setup();
    const store = createLibraryStore(lib);
    const stop = store.getState().start();
    await store.getState().load();
    await repo.insertBook(book('x'));
    await new Promise((r) => setTimeout(r, 10));
    expect(store.getState().lists[BookStatus.read]).toHaveLength(1);
    stop();
    await repo.insertBook(book('y'));
    await new Promise((r) => setTimeout(r, 10));
    expect(store.getState().lists[BookStatus.read]).toHaveLength(1);
  });

  it('never mutates the arrays it hands out', async () => {
    const { lib, repo } = await setup();
    await repo.insertBooks([book('b'), book('a')]);
    const store = createLibraryStore(lib);
    await store.getState().load();
    const before = store.getState().lists[BookStatus.read];
    expect(Object.isFrozen(before)).toBe(true);
  });

  it('a failed load reports the error and keeps the previous data', async () => {
    const { lib, repo } = await setup();
    await repo.insertBook(book('kept'));
    const store = createLibraryStore(lib);
    await store.getState().load();
    const select = lib.db.select.bind(lib.db);
    lib.db.select = () => Promise.reject(new Error('disk gone'));
    await store.getState().load();
    lib.db.select = select;
    expect(store.getState().error?.message).toBe('disk gone');
    expect(store.getState().lists[BookStatus.read].map((b) => b.title)).toEqual(['kept']);
  });
});

describe('trash store', () => {
  it('loads deleted books of any status', async () => {
    const { lib, repo } = await setup();
    await repo.insertBooks([
      book('live'),
      book('t1', { deleted: true, status: BookStatus.forLater }),
      book('t2', { deleted: true }),
    ]);
    const trash = createTrashStore(lib);
    await trash.getState().load();
    expect(trash.getState().books.map((b) => b.title)).toEqual(['t1', 't2']);
  });
});

describe('P2-2a review fixes', () => {
  it('event ids are captured before the write, so callers changing their set cannot erase them', async () => {
    const { lib, repo } = await setup();
    const ids = await repo.insertBooks([book('a'), book('b')]);
    const set = new Set(ids);
    const seen: (readonly number[] | undefined)[] = [];
    lib.events.subscribe((e) => seen.push(e.ids));
    const pending = repo.bulkSetDeleted(set, true);
    set.clear(); // caller mutates its own set while the write is pending
    await pending;
    expect(seen).toEqual([ids]);
    expect((await repo.getDeletedBooks()).map((b) => b.id)).toEqual(ids);
  });

  it('imports emit a global event; remaining write paths list their ids', async () => {
    const { lib, repo } = await setup();
    const ids = await repo.insertBooks([book('a'), book('b')]);
    const seen: (readonly number[] | undefined)[] = [];
    lib.events.subscribe((e) => seen.push(e.ids));
    await repo.importAdditionalBooks([book('c')]);
    await repo.bulkUpdateBookFormat(new Set(ids), 1);
    await repo.bulkUpdateBookPublisher(new Set([ids[0]!]), 'P');
    await repo.deleteBooks(new Set([ids[1]!]));
    expect(seen).toEqual([undefined, ids, [ids[0]], [ids[1]]]);
  });

  it('start() loads, and a restart picks up changes made while stopped', async () => {
    const { lib, repo } = await setup();
    await repo.insertBook(book('a'));
    const store = createLibraryStore(lib);
    const stop = store.getState().start();
    await new Promise((r) => setTimeout(r, 10));
    expect(store.getState().lists[BookStatus.read].map((b) => b.title)).toEqual(['a']);
    stop();
    await repo.insertBook(book('b'));
    const stop2 = store.getState().start();
    await new Promise((r) => setTimeout(r, 10));
    expect(store.getState().lists[BookStatus.read].map((b) => b.title)).toEqual(['a', 'b']);
    stop2();
    const trash = createTrashStore(lib);
    const stopT = trash.getState().start();
    await new Promise((r) => setTimeout(r, 10));
    expect(trash.getState().status).toBe('ready');
    stopT();
  });
});

describe('P2-2a review round 2', () => {
  it('changing book.id while the write waits for the lock changes neither the write nor the event', async () => {
    const { lib, repo } = await setup();
    const [a, b] = await repo.insertBooks([book('a'), book('b')]);
    const seen: (readonly number[] | undefined)[] = [];
    lib.events.subscribe((e) => seen.push(e.ids));
    const { withLibraryLock } = await import('../../../src/core/helpers/backup/backup-general');
    let release!: () => void;
    const holding = withLibraryLock(() => new Promise<void>((r) => (release = r)));
    const target = (await repo.getBook(a!))!.copyWith({ title: 'A2' });
    const writing = repo.updateBookWithCover(target, { kind: 'set', bytes: new Uint8Array([7]) });
    target.id = b!; // caller mutates its object while the write waits
    release();
    await holding;
    await writing;
    expect((await repo.getBook(a!))?.title).toBe('A2');
    expect((await repo.getBook(b!))?.title).toBe('b');
    expect(await repo.readCover(a!)).toEqual(new Uint8Array([7]));
    expect(seen).toEqual([[a]]);
  });
});

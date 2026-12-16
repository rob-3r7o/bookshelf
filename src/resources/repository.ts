// Port of lib/resources/repository.dart, plus the data-writing parts of
// lib/logic/cubit/book_cubit.dart that have no repository equivalent in Dart.
//
// The only data API for screens and importers. Every write holds the library lock
// (`bookshelf:library`), so it never interleaves with a restore, export or cover cleanup.
// Every committed write emits one event on the library's shared LibraryEvents. Covers: P1-1b.
import { withLibraryLock, type Library } from '../core/helpers/backup/backup-general';
import type { BookFormat } from '../core/constants/enums/book-format';
import {
  DatabaseController,
  insertBookStatement,
  updateBookStatement,
} from '../database/database-controler';
import type { SqlStatement } from '../database/sql-db';
import type { Book } from '../model/book';
import { currentCoverGeneration } from '../core/helpers/backup/backup-general';
import { newCoverFileName } from './cover-store';
import {
  collectCoverGarbageQuietly,
  readCoverOf,
  removeCoverStatements,
  setCoverStatements,
} from './covers';

/** What to do with a book's cover in a composite write (contract 1). */
/** Result of `updateBookIfUnchanged`. */
export type GuardedSave =
  { kind: 'saved'; rev: number } | { kind: 'conflict'; currentRev: number } | { kind: 'missing' };

export type CoverAction =
  { kind: 'keep' } | { kind: 'set'; bytes: Uint8Array } | { kind: 'remove' };

/** The id a write touched; a book without id touches nothing (the write itself will fail). */
const idOf = (book: Book): number[] => (book.id === null ? [] : [book.id]);

export class Repository {
  private readonly dbController: DatabaseController;

  private readonly lib: Pick<Library, 'db' | 'covers' | 'events'>;

  constructor(lib: Pick<Library, 'db' | 'covers' | 'events'>) {
    this.lib = lib;
    this.dbController = new DatabaseController(lib.db);
  }

  /**
   * Locked write; afterwards (still locked) unreferenced cover files are collected, best effort.
   * One 'books' event after it commits, none if it fails.
   */
  private async write<T>(
    fn: (c: DatabaseController) => Promise<T>,
    ids?: (result: T) => readonly number[],
  ): Promise<T> {
    const result = await withLibraryLock(async () => {
      const r = await fn(this.dbController);
      await collectCoverGarbageQuietly(this.lib);
      return r;
    });
    this.lib.events.emit(ids ? { kind: 'books', ids: ids(result) } : { kind: 'books' });
    return result;
  }

  /** Writes the cover file (if any) under a fresh name and returns its statements. */
  private async coverStatements(
    bookId: number | 'lastInsert',
    cover: CoverAction,
  ): Promise<SqlStatement[]> {
    if (cover.kind === 'keep') return [];
    if (cover.kind === 'remove') {
      if (bookId === 'lastInsert') return [];
      return removeCoverStatements(bookId);
    }
    const file = newCoverFileName();
    await this.lib.covers.writeFile(await currentCoverGeneration(this.lib.db), file, cover.bytes);
    return setCoverStatements(bookId, file);
  }

  // Reads (no lock).
  getAllNotDeletedBooks = () => this.dbController.getAllNotDeletedBooks();
  getAllBooks = () => this.dbController.getAllBooks();
  getBooks = (status: number) => this.dbController.getBooks(status);
  searchBooks = (query: string) => this.dbController.searchBooks(query);
  countBooks = (status: number) => this.dbController.countBooks(status);
  getBook = (id: number) => this.dbController.getBook(id);
  getDeletedBooks = () => this.dbController.getDeletedBooks();
  getDatabaseVersion = () => this.dbController.getDatabaseVersion();
  getBooksWithSameTag = (tag: string) => this.dbController.getBooksWithSameTag(tag);
  getBooksWithSameAuthor = (author: string) => this.dbController.getBooksWithSameAuthor(author);
  getBooksWithSamePublisher = (publisher: string) =>
    this.dbController.getBooksWithSamePublisher(publisher);

  // Writes from repository.dart (locked).
  insertBook = (book: Book) =>
    this.write(
      (c) => c.createBook(book),
      (id) => [id],
    );
  insertBooks = (books: Book[]) =>
    this.write(
      (c) => c.createBooks(books),
      (ids) => ids,
    );
  updateBook = (input: Book) => {
    const book = input.copyWith({}); // snapshot: Book fields are mutable
    const touched = idOf(book);
    return this.write(
      (c) => c.updateBook(book),
      () => touched,
    );
  };
  deleteBook = (id: number) =>
    this.write(
      (c) => c.deleteBook(id),
      () => [id],
    );
  deleteBooks = (ids: Set<number>) => {
    const s = new Set(ids); // snapshot: the caller may change its set meanwhile
    const touched = [...s];
    return this.write(
      (c) => c.deleteBooks(s),
      () => touched,
    );
  };
  removeAllBooks = () => this.write((c) => c.removeAllBooks());
  bulkUpdateBookFormat = (ids: Set<number>, bookFormat: BookFormat) => {
    const s = new Set(ids); // snapshot: the caller may change its set meanwhile
    const touched = [...s];
    return this.write(
      (c) => c.bulkUpdateBookFormat(s, bookFormat),
      () => touched,
    );
  };
  bulkUpdateBookAuthor = (ids: Set<number>, author: string) => {
    const s = new Set(ids); // snapshot: the caller may change its set meanwhile
    const touched = [...s];
    return this.write(
      (c) => c.bulkUpdateBookAuthor(s, author),
      () => touched,
    );
  };
  /** Phase 2 additions (one lock, one transaction, one event). */
  bulkUpdateBookPublisher = (ids: Set<number>, publisher: string) => {
    const s = new Set(ids); // snapshot: the caller may change its set meanwhile
    const touched = [...s];
    return this.write(
      (c) => c.bulkUpdateBookPublisher(s, publisher),
      () => touched,
    );
  };
  bulkSetDeleted = (ids: Set<number>, deleted: boolean) => {
    const s = new Set(ids); // snapshot: the caller may change its set meanwhile
    const touched = [...s];
    return this.write(
      (c) => c.bulkSetDeleted(s, deleted),
      () => touched,
    );
  };

  /**
   * `BookCubit.importAdditionalBooks`: insert every book, return the new ids. Dart inserts one by
   * one; here it is one transaction (all or nothing) under one lock.
   */
  /** Imports emit a global event (contract 2): their size is unbounded. */
  importAdditionalBooks = (books: Book[]) => this.write((c) => c.createBooks(books));

  // Composite writes with covers (book_cubit.dart / edit_book_cubit.dart; contract 3).

  /** `BookCubit.addBook(book, cover:)`. Returns the new id. */
  addBook = (book: Book, cover: CoverAction): Promise<number> =>
    this.write(
      async (c) => {
        const [ready] = await c.withInsertableUuids([
          book.copyWith({
            id: null,
            hasCover: false,
            // `remove` means no cover and no blurhash, also for a new book.
            ...(cover.kind === 'remove' ? { blurHash: null } : {}),
          }),
        ]);
        const statements = [
          insertBookStatement(ready!),
          ...(await this.coverStatements('lastInsert', cover)),
        ];
        return (await this.lib.db.batch(statements)).lastInsertRowids[0]!;
      },
      (id) => [id],
    );

  /**
   * `BookCubit.updateBook(book, cover:)` + `EditBookCoverCubit.deleteCover`: `keep` leaves the
   * stored cover (and has_cover) alone, `set` replaces it, `remove` deletes it. Returns changed rows.
   */
  updateBookWithCover = (input: Book, cover: CoverAction): Promise<number> => {
    const book = input.copyWith({}); // snapshot: id, SQL, cover and event all use this copy
    const touched = idOf(book);
    const id = book.id;
    return this.write(
      async () => {
        if (id === null) throw new Error('updateBookWithCover needs a book id');
        const statements = [updateBookStatement(book), ...(await this.coverStatements(id, cover))];
        return (await this.lib.db.batch(statements)).changes[0]!;
      },
      () => touched,
    );
  };

  /**
   * Guarded save of a draft (contract 3). Under the exclusive library lock — which every write
   * holds, so nothing can change between the check and the write — the update (and its cover
   * action) is applied only if the book's revision is still `expectedRev`. Otherwise nothing is
   * written, not even the cover file, and the caller keeps its draft.
   */
  updateBookIfUnchanged = async (
    input: Book,
    expectedRev: number,
    cover: CoverAction,
  ): Promise<GuardedSave> => {
    const book = input.copyWith({});
    if (book.id === null) throw new Error('updateBookIfUnchanged needs a book id');
    const id = book.id;
    let result = { kind: 'missing' } as GuardedSave;
    await withLibraryLock(async () => {
      const current = await this.dbController.getBookRev(id);
      if (current === null) return;
      if (current !== expectedRev) {
        result = { kind: 'conflict', currentRev: current };
        return;
      }
      const statements = [updateBookStatement(book), ...(await this.coverStatements(id, cover))];
      await this.lib.db.batch(statements);
      result = { kind: 'saved', rev: (await this.dbController.getBookRev(id))! };
      await collectCoverGarbageQuietly(this.lib);
    });
    if (result.kind === 'saved') this.lib.events.emit({ kind: 'books', ids: [id] });
    return result;
  };

  /** Book + revision from one query (contract 3); drafts start from this. */
  getBookSnapshot = (id: number) => this.dbController.getBookSnapshot(id);

  /** `BookCubit.saveCovers`: set covers of existing books (ids without a book are ignored). */
  saveCovers = (covers: Map<number, Uint8Array>): Promise<void> => {
    const entries = [...covers]; // snapshot: the caller may change its map meanwhile
    const touched = entries.map(([id]) => id);
    return this.write(
      async () => {
        const statements: SqlStatement[] = [];
        for (const [id, bytes] of entries) {
          statements.push(...(await this.coverStatements(id, { kind: 'set', bytes })));
        }
        if (statements.length > 0) await this.lib.db.batch(statements);
      },
      () => touched,
    );
  };

  /** `BookCubit.deleteBooks`: rows and their cover files (mapping follows by trigger; files by GC). */
  deleteBooksAndCovers = (ids: Set<number>): Promise<void> => {
    const s = new Set(ids);
    const touched = [...s];
    return this.write(
      async (c) => {
        await c.deleteBooks(s);
      },
      () => touched,
    );
  };

  /**
   * Permanent delete that revalidates under the library lock (book screen, after a confirmation):
   * the rows and covers go only if the book is still in the trash. `restored` = it is a normal
   * book again (a restore or another write got there first), `missing` = already gone; both
   * write nothing.
   */
  deleteBookIfStillDeleted = async (id: number): Promise<'deleted' | 'restored' | 'missing'> => {
    let result = 'missing' as 'deleted' | 'restored' | 'missing';
    await withLibraryLock(async () => {
      const current = await this.dbController.getBook(id);
      if (current === null) return;
      if (!current.deleted) {
        result = 'restored';
        return;
      }
      await this.dbController.deleteBooks(new Set([id]));
      await collectCoverGarbageQuietly(this.lib);
      result = 'deleted';
    });
    if (result === 'deleted') this.lib.events.emit({ kind: 'books', ids: [id] });
    return result;
  };

  /**
   * The conflict dialog's explicit "Overwrite": save without the revision check, returning the
   * revision this write produced — read under the same lock, so it can't belong to a later write.
   */
  overwriteBook = async (
    input: Book,
    cover: CoverAction,
  ): Promise<{ kind: 'saved'; rev: number } | { kind: 'missing' }> => {
    const book = input.copyWith({});
    if (book.id === null) throw new Error('overwriteBook needs a book id');
    const id = book.id;
    let result = { kind: 'missing' } as { kind: 'saved'; rev: number } | { kind: 'missing' };
    await withLibraryLock(async () => {
      if ((await this.dbController.getBookRev(id)) === null) return;
      await this.lib.db.batch([
        updateBookStatement(book),
        ...(await this.coverStatements(id, cover)),
      ]);
      result = { kind: 'saved', rev: (await this.dbController.getBookRev(id))! };
      await collectCoverGarbageQuietly(this.lib);
    });
    if (result.kind === 'saved') this.lib.events.emit({ kind: 'books', ids: [id] });
    return result;
  };

  /** The book's committed cover, or null (shared lock: never overlaps a replacement or GC). */
  readCover = (id: number) => withLibraryLock(() => readCoverOf(this.lib, id), { mode: 'shared' });
}

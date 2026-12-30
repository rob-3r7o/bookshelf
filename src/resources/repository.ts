// Port of lib/resources/repository.dart, plus the data-writing parts of
// lib/logic/cubit/book_cubit.dart that have no repository equivalent in Dart.
//
// The only data API for screens and importers. Every write holds the library lock
// (`bookshelf:library`), so it never interleaves with a restore, export or cover cleanup.
// Every committed write emits one event on the library's shared LibraryEvents. Covers: P1-1b.
import { splitByPresence, type PresenceKey } from '../core/helpers/backup/already-present';
import { runInSlices } from '../core/helpers/in-slices';
import { withLibraryLock, type Library } from '../core/helpers/backup/backup-general';
import type { BookGenre } from '../model/book-genre';
import type { BookFormat } from '../core/constants/enums/book-format';
import {
  DatabaseController,
  insertBookStatement,
  updateBookStatement,
} from '../database/database-controler';
import type { SqlStatement } from '../database/sql-db';
import type { Book } from '../model/book';
import { currentCoverGeneration } from '../core/helpers/backup/backup-general';
import { DEFAULT_COVER_GENERATION, newCoverFileName } from './cover-store';
import { normalizeIsbn } from './open-library-ids';
import { savedFormReceipt } from './saved-forms';
import {
  collectCoverGarbageQuietly,
  readCoverOf,
  readersCoverStatement,
  removeCoverStatements,
  setCoverStatements,
} from './covers';

/** What to do with a book's cover in a composite write (contract 1). */
/** Result of `updateBookIfUnchanged`. */
export type GuardedSave =
  { kind: 'saved'; rev: number } | { kind: 'conflict'; currentRev: number } | { kind: 'missing' };

export type CoverAction =
  { kind: 'keep' } | { kind: 'set'; bytes: Uint8Array } | { kind: 'remove' };

/**
 * Which cover a backfill read (plans/phase-3.md contract 2): copy-on-write file name in a cover
 * generation. The name alone is not enough, a restore reuses `7.jpg` in a new generation.
 */
export interface CoverToken {
  generation: string;
  file: string;
}

/** Before a bulk edit, under its lock: the books that it is to change. */
export type BulkCheck = (c: DatabaseController, ids: Set<number>) => Promise<Set<number>>;

/** Blurhash follows the cover (Phase 3 contract 1): only `set` and `remove` change it. */
const keepsHash = (cover: CoverAction) => ({ keepBlurHash: cover.kind === 'keep' });

/** Written with the save of a form, so that its snapshot is known to be saved (saved-forms.ts). */
const receiptOf = (formToken: string | undefined) =>
  formToken === undefined ? [] : savedFormReceipt(formToken);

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
   * One 'books' event after it commits, none if it fails or `ids` returns null: nothing was
   * written. Not private for adding a suggestion (logic/discover/add-suggestion.ts).
   */
  async write<T>(
    fn: (c: DatabaseController) => Promise<T>,
    ids?: (result: T) => readonly number[] | null,
  ): Promise<T> {
    const result = await withLibraryLock(async () => {
      const r = await fn(this.dbController);
      await collectCoverGarbageQuietly(this.lib);
      return r;
    });
    const touched = ids?.(result);
    if (touched !== null) {
      this.lib.events.emit(touched ? { kind: 'books', ids: touched } : { kind: 'books' });
    }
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

  /** The same for what the reader did in the form. */
  private async readersCoverStatements(id: number, cover: CoverAction): Promise<SqlStatement[]> {
    const statements = await this.coverStatements(id, cover);
    if (cover.kind === 'set') statements.push(readersCoverStatement(id, 'set'));
    if (cover.kind === 'remove') statements.unshift(readersCoverStatement(id, 'remove'));
    return statements;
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
  /** Keeps the stored cover, so it keeps the stored blurhash too (Phase 3 contract 1). */
  updateBook = (input: Book) => {
    const book = input.copyWith({}); // snapshot: Book fields are mutable
    const touched = idOf(book);
    return this.write(
      (c) => c.updateBook(book, { keepBlurHash: true }),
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
  /** One lock, one transaction, one event. `check` can throw, or leave some out (still-as-shown.ts). */
  private bulk(
    ids: Set<number>,
    check: BulkCheck | undefined,
    update: (c: DatabaseController, ids: Set<number>) => Promise<unknown>,
  ) {
    let s = new Set(ids); // snapshot: the caller may change its set meanwhile
    return this.write(
      async (c) => {
        if (check) s = await check(c, s);
        await update(c, s);
      },
      () => [...s],
    );
  }
  bulkUpdateBookFormat = (ids: Set<number>, bookFormat: BookFormat, check?: BulkCheck) =>
    this.bulk(ids, check, (c, s) => c.bulkUpdateBookFormat(s, bookFormat));
  bulkUpdateBookAuthor = (ids: Set<number>, author: string, check?: BulkCheck) =>
    this.bulk(ids, check, (c, s) => c.bulkUpdateBookAuthor(s, author));
  bulkUpdateBookPublisher = (ids: Set<number>, publisher: string, check?: BulkCheck) =>
    this.bulk(ids, check, (c, s) => c.bulkUpdateBookPublisher(s, publisher));
  bulkUpdateBookSeries = (ids: Set<number>, series: string, check?: BulkCheck) =>
    this.bulk(ids, check, (c, s) => c.bulkUpdateBookSeries(s, series));
  bulkUpdateBookGenres = (
    ids: Set<number>,
    genres: readonly BookGenre[],
    how: 'add' | 'remove',
    check?: BulkCheck,
  ) => {
    const s = new Set(ids); // snapshot: the caller may change its set meanwhile
    return this.write(
      async (c) => c.bulkUpdateBookGenres(check ? await check(c, s) : s, genres, how),
      (changed) => changed,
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
  importAdditionalBooks = (books: Book[]) => this.write((c) => c.importBooks(books));

  /**
   * Imports only the books that are not in the library yet, decided under the lock so a book added
   * since the summary was shown is seen too. Trashed books do not count as present.
   */
  importBooksNotPresent = async (
    books: Book[],
  ): Promise<{ ids: number[]; present: number; trashed: number }> => {
    const result = await withLibraryLock(async () => {
      const keys = await this.getPresenceKeys();
      const { fresh, present } = await runInSlices(splitByPresence(keys, books));
      const ids = await this.dbController.importBooks(fresh);
      // Books a file marks as deleted go to the trash: counted apart for the report.
      const trashed = fresh.filter((b) => b.deleted).length;
      return { ids, present: present.length, trashed };
    });
    if (result.ids.length > 0) this.lib.events.emit({ kind: 'books' });
    return result;
  };

  /** What `presenceIn` compares, for the books not in the trash. */
  getPresenceKeys = async (): Promise<PresenceKey[]> => {
    const rows = await this.lib.db.select(
      'SELECT title, author, isbn FROM booksTable WHERE deleted = 0',
    );
    return rows.map((r) => ({
      title: typeof r.title === 'string' ? r.title : '',
      author: typeof r.author === 'string' ? r.author : '',
      isbn: typeof r.isbn === 'string' ? r.isbn : null,
    }));
  };

  // Composite writes with covers (book_cubit.dart / edit_book_cubit.dart; contract 3).

  /** `BookCubit.addBook(book, cover:)`. Returns the new id. */
  addBook = (book: Book, cover: CoverAction, formToken?: string): Promise<number> =>
    this.write(
      async (c) => {
        const [ready] = await c.withInsertableUuids([
          book.copyWith({
            id: null,
            hasCover: false,
            // Only `set` gives a new book a cover, so only `set` keeps the caller's blurhash:
            // `keep` and `remove` both mean no cover and no hash (Phase 3 contract 1).
            ...(cover.kind === 'set' ? {} : { blurHash: null }),
          }),
        ]);
        const statements = [
          insertBookStatement(ready!),
          ...(await this.coverStatements('lastInsert', cover)),
          ...receiptOf(formToken),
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
        const statements = [
          updateBookStatement(book, keepsHash(cover)),
          ...(await this.readersCoverStatements(id, cover)),
        ];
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
    formToken?: string,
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
      const statements = [
        updateBookStatement(book, keepsHash(cover)),
        ...(await this.readersCoverStatements(id, cover)),
        ...receiptOf(formToken),
      ];
      await this.lib.db.batch(statements);
      result = { kind: 'saved', rev: (await this.dbController.getBookRev(id))! };
      await collectCoverGarbageQuietly(this.lib);
    });
    if (result.kind === 'saved') this.lib.events.emit({ kind: 'books', ids: [id] });
    return result;
  };

  /** Book + revision from one query (contract 3); drafts start from this. */
  getBookSnapshot = (id: number) => this.dbController.getBookSnapshot(id);

  /**
   * `BookCubit.saveCovers`: set covers of existing books (ids without a book are ignored). Each
   * cover comes with its blurhash (Phase 3 contract 1; Dart's caller set it on the book).
   */
  saveCovers = (
    covers: Map<number, { bytes: Uint8Array; blurHash: string | null }>,
  ): Promise<void> => {
    const entries = [...covers].map(([id, c]) => [id, { ...c }] as const); // snapshot
    const touched = entries.map(([id]) => id);
    return this.write(
      async () => {
        const statements: SqlStatement[] = [];
        for (const [id, { bytes, blurHash }] of entries) {
          statements.push(...(await this.coverStatements(id, { kind: 'set', bytes })), {
            sql: 'UPDATE booksTable SET blur_hash = ? WHERE id = ?',
            bind: [blurHash, id],
          });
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
   * revision this write produced — read under the same lock, so it can't belong to a later write —
   * and the book as it was saved: progress, quotes and other versions stay as stored, since the form
   * does not show them and its user cannot know that they changed. So do the genres, unless they
   * were changed in the form (`genresChosen`).
   */
  overwriteBook = async (
    input: Book,
    cover: CoverAction,
    formToken?: string,
    { genresChosen = false } = {},
  ): Promise<{ kind: 'saved'; rev: number; book: Book } | { kind: 'missing' }> => {
    const draft = input.copyWith({});
    if (draft.id === null) throw new Error('overwriteBook needs a book id');
    const id = draft.id;
    let result = { kind: 'missing' } as
      { kind: 'saved'; rev: number; book: Book } | { kind: 'missing' };
    await withLibraryLock(async () => {
      const stored = await this.dbController.getBook(id);
      if (stored === null) return;
      const book = draft.copyWith({
        progress: stored.progress,
        quotes: stored.quotes,
        versions: stored.versions,
        ...(!genresChosen && { genres: stored.genres }),
      });
      await this.lib.db.batch([
        updateBookStatement(book, keepsHash(cover)),
        ...(await this.readersCoverStatements(id, cover)),
        ...receiptOf(formToken),
      ]);
      result = { kind: 'saved', rev: (await this.dbController.getBookRev(id))!, book };
      await collectCoverGarbageQuietly(this.lib);
    });
    if (result.kind === 'saved') this.lib.events.emit({ kind: 'books', ids: [id] });
    return result;
  };

  /** The book's committed cover, or null (shared lock: never overlaps a replacement or GC). */
  readCover = (id: number) => withLibraryLock(() => readCoverOf(this.lib, id), { mode: 'shared' });

  // Blurhash backfill (plans/phase-3.md contract 2). No Dart equivalent.

  /** Books with a cover and no hash, not deleted, `id > afterId`, in id order, with their cover. */
  listBooksMissingBlurHash = async (
    afterId: number,
    limit: number,
  ): Promise<{ id: number; token: CoverToken }[]> => {
    const rows = await this.lib.db.select(
      `SELECT b.id, c.file, ${GENERATION_SQL} AS gen FROM booksTable b ` +
        'JOIN web_covers c ON c.book_id = b.id ' +
        'WHERE b.has_cover = 1 AND b.blur_hash IS NULL AND b.deleted = 0 AND b.id > ? ' +
        'ORDER BY b.id LIMIT ?',
      [afterId, limit],
    );
    return rows.map((r) => ({
      id: Number(r.id),
      token: { generation: String(r.gen), file: String(r.file) },
    }));
  };

  /** The cover bytes, only if the book's cover is still `token` (shared lock). */
  readCoverIfToken = (id: number, token: CoverToken): Promise<Uint8Array | null> =>
    withLibraryLock(
      async () => {
        if (!(await this.coverIsToken(id, token))) return null;
        return this.lib.covers.readFile(token.generation, token.file);
      },
      { mode: 'shared' },
    );

  /**
   * Writes each hash only if, under the lock, the book is not deleted, still has no hash and its
   * cover is still `token`. Sets nothing but `blur_hash`: no `date_modified`, no revision (web
   * migration 5). One event listing the books written; none if nothing was. Returns their ids.
   */
  setBlurHashesIfCoversUnchanged = async (
    entries: readonly { id: number; blurHash: string; token: CoverToken }[],
    opts: { stillWanted?: () => boolean } = {},
  ): Promise<number[]> => {
    const items = entries.map((e) => ({ ...e, token: { ...e.token } })); // snapshot
    let written: number[] = [];
    await withLibraryLock(async () => {
      // Checked once the lock is held: a caller that gave up while waiting for it writes nothing.
      if (items.length === 0 || opts.stillWanted?.() === false) return;
      const result = await this.lib.db.batch(
        items.map(({ id, blurHash, token }) => ({
          sql:
            'UPDATE booksTable SET blur_hash = ? WHERE id = ? AND deleted = 0 AND has_cover = 1 ' +
            'AND blur_hash IS NULL AND EXISTS (SELECT 1 FROM web_covers WHERE book_id = ? AND file = ?) ' +
            `AND ${GENERATION_SQL} = ?`,
          bind: [blurHash, id, id, token.file, token.generation],
        })),
      );
      written = items.filter((_, i) => result.changes[i]! > 0).map((e) => e.id);
    });
    if (written.length > 0) this.lib.events.emit({ kind: 'books', ids: written });
    return written;
  };

  /**
   * Books for "download missing covers" (contract 11): not deleted, no cover, optionally only
   * `ids`; with the covers generation they were listed in. ISBN as stored (the caller checks it).
   */
  listBooksMissingCovers = async (
    ids?: readonly number[],
  ): Promise<{ id: number; isbn: string | null; olid: string | null; generation: string }[]> =>
    withLibraryLock(
      async () => {
        const only = ids ? ' AND id IN (SELECT value FROM json_each(?))' : '';
        const rows = await this.lib.db.select(
          `SELECT id, isbn, olid, ${GENERATION_SQL} AS generation FROM booksTable ` +
            `WHERE deleted = 0 AND has_cover = 0${only} ORDER BY id`,
          ids ? [JSON.stringify(ids)] : [], // one value: no variable limit
        );
        return rows.map((r) => ({
          id: Number(r.id),
          isbn: typeof r.isbn === 'string' ? r.isbn : null,
          olid: typeof r.olid === 'string' ? r.olid : null,
          generation: String(r.generation),
        }));
      },
      { mode: 'shared' },
    );

  /**
   * Sets a downloaded cover only if, under the lock, the book still exists, is not deleted, has no
   * cover, its normalised ISBN is `expected.isbn`'s and its Open Library id `expected.olid` (when
   * given), and the covers generation is unchanged (a restore in between skips it). Writes the cover
   * file, `has_cover` and `blur_hash`, nothing else: no `date_modified` (Dart), but the revision is
   * bumped (the cover really changed).
   * `stillWanted` is checked once the lock is held and immediately before the database commit.
   * Cancellation after the file write removes the uncommitted file.
   */
  setCoverIfStillMissing = async (
    id: number,
    expected: { isbn: string | null; olid?: string | null; coversGeneration: string },
    bytes: Uint8Array,
    blurHash: string | null,
    opts: { stillWanted?: () => boolean } = {},
  ): Promise<'written' | 'skipped' | 'cancelled'> => {
    const want = { ...expected };
    const isbnOf = (isbn: unknown) => (typeof isbn === 'string' ? normalizeIsbn(isbn) : '');
    const result = await withLibraryLock(async () => {
      if (opts.stillWanted?.() === false) return 'cancelled' as const;
      const rows = await this.lib.db.select(
        `SELECT isbn, olid, deleted, has_cover, ${GENERATION_SQL} AS generation FROM booksTable WHERE id = ?`,
        [id],
      );
      const row = rows[0];
      if (
        !row ||
        Number(row.deleted) !== 0 ||
        Number(row.has_cover) !== 0 ||
        isbnOf(row.isbn) !== isbnOf(want.isbn) ||
        ('olid' in want && row.olid !== want.olid) ||
        String(row.generation) !== want.coversGeneration
      ) {
        return 'skipped' as const;
      }
      const generation = await currentCoverGeneration(this.lib.db);
      const file = newCoverFileName();
      await this.lib.covers.writeFile(generation, file, bytes);
      const statements = setCoverStatements(id, file);
      statements.push({
        sql: 'UPDATE booksTable SET blur_hash = ? WHERE id = ?',
        bind: [blurHash, id],
      });
      if (opts.stillWanted?.() === false) {
        await this.lib.covers.removeFile(generation, file);
        return 'cancelled' as const;
      }
      await this.lib.db.batch(statements);
      return 'written' as const;
    });
    if (result === 'written') this.lib.events.emit({ kind: 'books', ids: [id] });
    return result;
  };

  private async coverIsToken(id: number, token: CoverToken): Promise<boolean> {
    const rows = await this.lib.db.select(
      `SELECT 1 AS ok FROM web_covers WHERE book_id = ? AND file = ? AND ${GENERATION_SQL} = ?`,
      [id, token.file, token.generation],
    );
    return rows.length > 0;
  }
}

/** The current cover generation as SQL (the default when web_meta has none, like `coverSnapshot`). */
const GENERATION_SQL = `coalesce((SELECT value FROM web_meta WHERE key = 'covers_generation'), '${DEFAULT_COVER_GENERATION}')`;

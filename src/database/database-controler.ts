// Port of lib/database/database_controler.dart (upstream file name kept for traceability).
//
// This is the unlocked layer: it runs SQL and nothing else. `Repository` wraps every write in
// the library lock; code that already holds the lock (restore, imports) may call this directly.
import {
  genreKey,
  genresToString,
  parseGenres,
  type BookGenre,
  countGenres,
  MAX_GENRES,
  TooManyGenresError,
} from '../model/book-genre';
import type { AsyncDb } from '../core/helpers/backup/backup-general';
import { bookFormatToBookType, type BookFormat } from '../core/constants/enums/book-format';
import { normalizeForSearch } from '../core/helpers/helpers';
import { Book } from '../model/book';
import { forgetLastImport, rememberImport } from './last-import';
import type { SqlBind, SqlRow, SqlStatement } from './sql-db';

// Same validation as restore: case-insensitive, compared lowercase.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const rowsToBooks = (rows: SqlRow[]) => rows.map((r) => Book.fromJSON(r));

/** INSERT for `book.toJSON()`; a null id is left to SQLite, a null uuid to the insert trigger. */
export function insertBookStatement(book: Book): SqlStatement {
  const entries = Object.entries(book.toJSON()).filter(([k, v]) => !(k === 'id' && v === null));
  return {
    sql:
      `INSERT INTO booksTable (${entries.map(([k]) => k).join(', ')}) ` +
      `VALUES (${entries.map(() => '?').join(', ')})`,
    bind: entries.map(([, v]) => v as string | number | null),
  };
}

/**
 * UPDATE every column of `book.toRow()` where id matches (Dart `db.update(..., where: id)`),
 * except `has_cover` (only cover actions change it, contract 3) and `uuid` (a book's identity
 * never changes once stored, contract 1). `keepBlurHash` leaves `blur_hash` out too: the hash
 * follows the cover, so a write that keeps the stored cover keeps its stored hash (Phase 3
 * contract 1), whatever the caller's copy carries.
 */
export function updateBookStatement(
  book: Book,
  { keepBlurHash = false }: { keepBlurHash?: boolean } = {},
): SqlStatement {
  if (book.id === null) throw new Error('updateBook needs a book id');
  const entries = Object.entries(book.toRow()).filter(
    ([k]) =>
      k !== 'id' && k !== 'has_cover' && k !== 'uuid' && !(keepBlurHash && k === 'blur_hash'),
  );
  return {
    sql: `UPDATE booksTable SET ${entries.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`,
    bind: [...entries.map(([, v]) => v), book.id],
  };
}

export class DatabaseController {
  constructor(private readonly db: AsyncDb) {}

  private select(sql: string, bind?: SqlBind): Promise<SqlRow[]> {
    return this.db.select(sql, bind);
  }

  /**
   * Bookshelf addition (no Dart equivalent): drop uuids that are malformed, already stored, or
   * repeated within `books`, so the insert trigger generates fresh ones instead of failing on the
   * unique index. Same rule as restore.
   */
  async withInsertableUuids(books: Book[]): Promise<Book[]> {
    const wanted = books
      .map((b) => b.uuid?.toLowerCase())
      .filter((u): u is string => u !== undefined);
    const taken = new Set<string>();
    if (wanted.length > 0) {
      const rows = await this.select(
        `SELECT lower(uuid) AS u FROM booksTable WHERE lower(uuid) IN (SELECT value FROM json_each(?))`,
        [JSON.stringify(wanted)], // one value: an import can exceed SQLite's variable limit
      );
      for (const r of rows) if (typeof r.u === 'string') taken.add(r.u);
    }
    return books.map((b) => {
      if (b.uuid === null) return b;
      const key = b.uuid.toLowerCase();
      if (!UUID_RE.test(b.uuid) || taken.has(key)) return b.copyWith({ uuid: null });
      taken.add(key);
      return b;
    });
  }

  /**
   * Plain inserts store has_cover = 0: a cover only exists through a cover action (contract 3).
   * Deviation: Dart writes whatever `hasCover` the caller set.
   */
  async createBook(book: Book): Promise<number> {
    const [ready] = await this.withInsertableUuids([book.copyWith({ hasCover: false })]);
    const result = await this.db.batch([insertBookStatement(ready!)]);
    return result.lastInsertRowids[0]!;
  }

  async getAllNotDeletedBooks(): Promise<Book[]> {
    return rowsToBooks(await this.select('SELECT * FROM booksTable WHERE deleted = 0'));
  }

  async getAllBooks(): Promise<Book[]> {
    return rowsToBooks(await this.select('SELECT * FROM booksTable'));
  }

  async getBooks(status: number): Promise<Book[]> {
    return rowsToBooks(
      await this.select('SELECT * FROM booksTable WHERE status = ? AND deleted = 0', [status]),
    );
  }

  /** Filtered in code, as in Dart: SQLite can't ignore accents. */
  async searchBooks(query: string): Promise<Book[]> {
    const normalizedQuery = normalizeForSearch(query);
    return (await this.getAllNotDeletedBooks()).filter((book) =>
      [book.title, book.subtitle ?? '', book.author].some((value) =>
        normalizeForSearch(value).includes(normalizedQuery),
      ),
    );
  }

  async countBooks(status: number): Promise<number> {
    const rows = await this.select(
      'SELECT COUNT(*) AS n FROM booksTable WHERE status = ? AND deleted = 0',
      [status],
    );
    return Number(rows[0]?.n ?? 0);
  }

  /** `keepBlurHash`: see `updateBookStatement` (the repository's plain update keeps the cover). */
  async updateBook(book: Book, opts: { keepBlurHash?: boolean } = {}): Promise<number> {
    return (await this.db.batch([updateBookStatement(book, opts)])).changes[0]!;
  }

  async deleteBook(id: number): Promise<number> {
    return (await this.db.batch([{ sql: 'DELETE FROM booksTable WHERE id = ?', bind: [id] }]))
      .changes[0]!;
  }

  async getBook(id: number): Promise<Book | null> {
    const rows = await this.select('SELECT * FROM booksTable WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? Book.fromJSON(rows[0]) : null;
  }

  /**
   * Bookshelf addition (contract 3): the book and its revision from ONE query, so they always
   * belong together.
   */
  async getBookSnapshot(id: number): Promise<{ book: Book; rev: number } | null> {
    const rows = await this.select(
      'SELECT b.*, r.rev AS web_rev FROM booksTable b JOIN web_book_rev r ON r.book_id = b.id ' +
        'WHERE b.id = ? LIMIT 1',
      [id],
    );
    const row = rows[0];
    return row ? { book: Book.fromJSON(row), rev: Number(row.web_rev) } : null;
  }

  /** Current revision of a book, or null when it doesn't exist. */
  async getBookRev(id: number): Promise<number | null> {
    const row = (await this.select('SELECT rev FROM web_book_rev WHERE book_id = ?', [id]))[0];
    return row ? Number(row.rev) : null;
  }

  async getDeletedBooks(): Promise<Book[]> {
    return rowsToBooks(await this.select('SELECT * FROM booksTable WHERE deleted = 1'));
  }

  async removeAllBooks(): Promise<number> {
    const { changes } = await this.db.batch([{ sql: 'DELETE FROM booksTable' }, forgetLastImport]);
    return changes[0]!;
  }

  /** One transaction, like Dart's `batch.commit()`; `after` are the last statements in it. */
  async createBooks(books: Book[], after: SqlStatement[] = []): Promise<number[]> {
    if (books.length === 0) return [];
    const ready = await this.withInsertableUuids(books.map((b) => b.copyWith({ hasCover: false })));
    const { lastInsertRowids } = await this.db.batch([...ready.map(insertBookStatement), ...after]);
    return lastInsertRowids.slice(0, ready.length);
  }

  /** Bookshelf addition: `createBooks` for an import, which can be undone (last-import.ts). */
  async importBooks(books: Book[]): Promise<number[]> {
    if (books.length === 0) return [];
    return this.createBooks(books, [await rememberImport(this.db)]);
  }

  async deleteBooks(ids: Set<number>): Promise<number[]> {
    if (ids.size === 0) return [];
    return (
      await this.db.batch(
        [...ids].map((id) => ({ sql: 'DELETE FROM booksTable WHERE id = ?', bind: [id] })),
      )
    ).changes;
  }

  async getDatabaseVersion(): Promise<number> {
    const rows = await this.select('PRAGMA user_version');
    return Number(rows[0]?.user_version ?? 0);
  }

  async bulkUpdateBookFormat(ids: Set<number>, bookFormat: BookFormat): Promise<number[]> {
    if (ids.size === 0) return [];
    const value = bookFormatToBookType(bookFormat); // same mapping as Dart's bulk update
    return (
      await this.db.batch(
        [...ids].map((id) => ({
          sql: 'UPDATE booksTable SET book_type = ? WHERE id = ?',
          bind: [value, id],
        })),
      )
    ).changes;
  }

  async bulkUpdateBookAuthor(ids: Set<number>, author: string): Promise<number[]> {
    if (ids.size === 0) return [];
    return (
      await this.db.batch(
        [...ids].map((id) => ({
          sql: 'UPDATE booksTable SET author = ? WHERE id = ?',
          bind: [author, id],
        })),
      )
    ).changes;
  }

  /**
   * Bookshelf addition (Dart's multi_select_fab.dart updates books one by one): set the publisher
   * of every id in one transaction. date_modified is untouched, like Dart.
   */
  async bulkUpdateBookPublisher(ids: Set<number>, publisher: string): Promise<number[]> {
    if (ids.size === 0) return [];
    return (
      await this.db.batch(
        [...ids].map((id) => ({
          sql: 'UPDATE booksTable SET publisher = ? WHERE id = ?',
          bind: [publisher, id],
        })),
      )
    ).changes;
  }

  /** Bookshelf addition: the series of every id, in one transaction; their numbers stay. */
  async bulkUpdateBookSeries(ids: Set<number>, series: string): Promise<number[]> {
    if (ids.size === 0) return [];
    return (
      await this.db.batch(
        [...ids].map((id) => ({
          sql: 'UPDATE booksTable SET bs_series = ? WHERE id = ?',
          bind: [series, id],
        })),
      )
    ).changes;
  }

  /**
   * Bookshelf addition: adds these genres to every book, or takes them away, in one transaction; the
   * others each book has stay. All or nothing, also when a book would have too many. Gives the ids of the books that changed.
   */
  async bulkUpdateBookGenres(
    ids: Set<number>,
    genres: readonly BookGenre[],
    how: 'add' | 'remove',
  ): Promise<number[]> {
    const keys = new Set(genres.map(genreKey));
    const changes: { id: number; genres: string | null }[] = [];
    for (const row of await this.select(
      'SELECT id, bs_genres FROM booksTable WHERE id IN (SELECT value FROM json_each(?))',
      [JSON.stringify([...ids])],
    )) {
      const before = parseGenres(row.bs_genres);
      const others = before.filter((genre) => !keys.has(genreKey(genre)));
      // A genre the book has already keeps its spelling.
      const has = new Set(before.map(genreKey));
      const after =
        how === 'remove'
          ? others
          : [...before, ...genres.filter((genre) => !has.has(genreKey(genre)))];
      // Two libraries together may have given it more: only adding to them is refused.
      if (after.length > before.length && countGenres(after) > MAX_GENRES)
        throw new TooManyGenresError();
      if (after.length !== before.length)
        changes.push({ id: Number(row.id), genres: genresToString(after) });
    }
    if (changes.length > 0)
      await this.db.batch(
        changes.map(({ id, genres }) => ({
          sql: 'UPDATE booksTable SET bs_genres = ? WHERE id = ?',
          bind: [genres, id],
        })),
      );
    return changes.map(({ id }) => id);
  }

  /** Bookshelf addition: soft delete / restore (Dart: `copyWith(deleted:)` + update per book). */
  async bulkSetDeleted(ids: Set<number>, deleted: boolean): Promise<number[]> {
    if (ids.size === 0) return [];
    return (
      await this.db.batch(
        [...ids].map((id) => ({
          sql: 'UPDATE booksTable SET deleted = ? WHERE id = ?',
          bind: [deleted ? 1 : 0, id],
        })),
      )
    ).changes;
  }

  /** A book is returned once per matching tag, as in Dart. */
  async getBooksWithSameTag(tag: string): Promise<Book[]> {
    const books = rowsToBooks(
      await this.select(
        'SELECT * FROM booksTable WHERE tags IS NOT NULL AND deleted = 0 ORDER BY publication_year ASC',
      ),
    );
    const out: Book[] = [];
    for (const book of books) {
      if (book.tags !== null && book.tags.length > 0) {
        for (const bookTag of book.tags.split('|||||')) if (bookTag === tag) out.push(book);
      }
    }
    return out;
  }

  async getBooksWithSameAuthor(author: string): Promise<Book[]> {
    const books = rowsToBooks(
      await this.select('SELECT * FROM booksTable WHERE deleted = 0 ORDER BY publication_year ASC'),
    );
    const normalizedAuthor = normalizeForSearch(author);
    return books.filter((book) => normalizeForSearch(book.author) === normalizedAuthor);
  }

  async getBooksWithSamePublisher(publisher: string): Promise<Book[]> {
    const books = rowsToBooks(
      await this.select(
        'SELECT * FROM booksTable WHERE deleted = 0 AND publisher IS NOT NULL ORDER BY publication_year ASC',
      ),
    );
    const normalizedPublisher = normalizeForSearch(publisher);
    return books.filter((book) => normalizeForSearch(book.publisher ?? '') === normalizedPublisher);
  }
}

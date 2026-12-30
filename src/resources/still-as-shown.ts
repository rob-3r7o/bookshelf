// The edits of several books replace only what the reader saw: syncing can have written something else
// since, which nobody would ever miss. Loaded when such an edit is saved. No Dart counterpart.
import type { DatabaseController } from '../database/database-controler';
import type { Book } from '../model/book';

export type BulkField = 'bookFormat' | 'author' | 'publisher' | 'series';

/** Nothing was written: `changed` are not as they were shown. `books`: all of them as they are now. */
export class BooksChangedError extends Error {
  readonly books: readonly Book[];
  readonly changed: readonly Book[];
  constructor(books: readonly Book[], changed: readonly Book[]) {
    super('Some of the books were changed meanwhile');
    this.books = books;
    this.changed = changed;
  }
}

/**
 * For the bulk edits of the repository, which call it under the lock that they write under. Gives the
 * ids of the books that are there, or throws when one is gone or its value is another by now (`field`
 * null: when one is gone).
 */
export const stillAsShown =
  (field: BulkField | null, shown: readonly Book[]) =>
  async (c: DatabaseController, ids: ReadonlySet<number>): Promise<Set<number>> => {
    const isOne = ({ id }: Book) => ids.has(id!);
    const books = (await c.getAllNotDeletedBooks()).filter(isOne);
    const now = new Map(books.map((book) => [book.id, book]));
    const before = new Map(shown.filter(isOne).map((book) => [book.id, book]));
    const isSame = ({ id }: Book) =>
      now.has(id) &&
      before.has(id) &&
      (field === null || now.get(id)![field] === before.get(id)![field]);
    const changed = [...new Map([...before, ...now]).values()].filter((book) => !isSame(book));
    if (changed.length > 0) throw new BooksChangedError(books, changed);
    return new Set(books.map(({ id }) => id!));
  };

// What a bulk edit says when syncing has changed one of the books under it. Loaded when one is saved.
import { ts } from '../../../core/i18n/sync';
import type { Book } from '../../../model/book';
import type { BulkCheck } from '../../../resources/repository';
import { BooksChangedError, stillAsShown, type BulkField } from '../../../resources/still-as-shown';
import { isolate } from '../../common/rtl';

/** So many titles are named. */
const NAMED = 5;

/** Null: it is written. Else nothing is: why, and the books as they are now. */
export async function ifUnchanged(
  field: BulkField | null,
  shown: readonly Book[],
  write: (check: BulkCheck) => Promise<unknown>,
): Promise<{ note: string; shown: readonly Book[] } | null> {
  try {
    await write(stillAsShown(field, shown));
    return null;
  } catch (error) {
    if (!(error instanceof BooksChangedError)) throw error;
    const { books, changed } = error;
    const titles = changed.slice(0, NAMED).map(({ title }) => isolate(title));
    const names = titles.join(', ') + (changed.length > NAMED ? ' …' : '');
    // Said each time: there is nothing left to agree to.
    if (books.length === 0) return { note: ts('bookshelf_bulk_none_left', [names]), shown };
    return { note: ts('bookshelf_bulk_meanwhile', [changed.length, names]), shown: books };
  }
}

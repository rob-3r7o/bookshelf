// The quotes of the whole library (plans/phase-9.md contract 6). Pure. No Dart counterpart.
import { normalizeForSearch } from '../core/helpers/helpers';
import type { Book } from '../model/book';
import type { Quote } from '../model/quote';

export interface BookQuote {
  readonly book: Book;
  readonly quote: Quote;
  /** Unique in the list, and the same after a change elsewhere. */
  readonly key: string;
}

/** The newest first; those of one moment in the order of their book. */
export function allQuotes(books: readonly Book[]): BookQuote[] {
  return books
    .flatMap((book) =>
      book.quotes.map((quote, i) => ({ book, quote, key: `${book.id}:${quote.added}:${i}` })),
    )
    .sort((a, b) => (a.quote.added < b.quote.added ? 1 : a.quote.added > b.quote.added ? -1 : 0));
}

/** Those with the words in the quote, the title or the author; all of them without words. */
export function searchQuotes(quotes: readonly BookQuote[], query: string): readonly BookQuote[] {
  const wanted = normalizeForSearch(query);
  if (wanted === '') return query.trim() === '' ? quotes : [];
  return quotes.filter(({ book, quote }) =>
    [quote.text, book.title, book.author].some((text) => normalizeForSearch(text).includes(wanted)),
  );
}

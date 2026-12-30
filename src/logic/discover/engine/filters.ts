// The filters of the pages, applied before anything is chosen.
import { genreMask } from '../../../model/discover/genres.ts';
import type { DiscoverFilters, LengthFilter, YearsFilter } from '../contract.ts';
import type { Books } from './books.ts';
import type { Library } from './library.ts';

export const yearOf = (day: string): number => Number(day.slice(0, 4));

/** The first year that counts as new: this year and the two before it do. */
export const newSince = (today: string): number => yearOf(today) - 2;

export function fitsLength(filter: LengthFilter | null, pages: number): boolean {
  if (filter === null) return true;
  if (pages <= 0) return false;
  if (typeof filter === 'number') return pages === filter;
  if (filter === 'short') return pages <= 250;
  return filter === 'long' ? pages > 500 : pages > 250 && pages <= 500;
}

export function fitsYears(filter: YearsFilter | null, year: number, today: string): boolean {
  if (filter === null) return true;
  if (year === 0) return false;
  if (typeof filter === 'number') return year === filter;
  if (filter === 'new') return year >= newSince(today);
  if (filter === 'recent') return year >= 2000;
  if (filter === 'modern') return year >= 1950 && year < 2000;
  return year < 1950;
}

/** The year a book of the chart is taken to be of: only a new e-book says something about the book. */
export function chartYear(books: Books, id: number, today: string): number {
  const released = yearOf(books.chartAt(id)?.released ?? '0000');
  return released >= newSince(today) ? released : 0;
}

/** Which books pass, by their number. `authors`: those that count as known for `newAuthors`. */
export function filterOf(
  books: Books,
  library: Library,
  filters: DiscoverFilters,
  authors: Uint8Array = library.hasAuthor,
): (id: number) => boolean {
  const { length, years, newAuthors } = filters;
  const { today } = library.reader;
  const genres = genreMask(filters.genres);
  return (id) => {
    if (genres !== 0 && (books.genres[id]! & genres) === 0) return false;
    if (length !== null && !fitsLength(length, library.copies.get(id)?.pages ?? books.pages[id]!))
      return false;
    if (years !== null) {
      const year = id < books.known ? books.year[id]! : chartYear(books, id, today);
      if (!fitsYears(years, year, today)) return false;
    }
    return !newAuthors || !books.authorsAt(id).some((author) => authors[author] === 1);
  };
}

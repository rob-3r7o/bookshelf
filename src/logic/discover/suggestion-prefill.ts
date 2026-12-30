// A suggestion on its way into the library: the book it becomes, and the address of the filled form
// ("I've read it", "Reading it now"). What prefill-params.ts does not know travels beside it, so
// that the app's first script does not carry it. No Dart counterpart.
import { BookFormat } from '../../core/constants/enums/book-format';
import type { BookStatus } from '../../core/constants/enums/book-status';
import { listedGenre } from '../../model/book-genre';
import { isCoverPath } from '../../model/discover/charts';
import { isChartCountry, type ChartCountry } from '../../model/discover/countries';
import { normalizeSeries, seriesNumberOrNull, type Book } from '../../model/book';
import { newBookDraftSource } from '../actions/book-actions';
import { clipText, FORM_LIMITS, isValidText } from '../open-library/form-limits';
import { fromPrefillParams, toPrefillParams } from '../open-library/prefill-params';
import type { NewBookDefaults } from '../open-library/types';
import type { DiscoverBook } from './contract';

/** What a suggestion's address has beyond the fields of `fromPrefillParams`. */
export interface SuggestionParams {
  series: string | null;
  seriesNumber: number | null;
  /** Apple's picture, a path for `appleCoverUrl`. */
  cover: string | null;
  /** Apple's number of the book, to ask for its description. */
  apple: string | null;
  /** The country of Apple's shop, when it is not the one chosen for Discover. */
  store: ChartCountry | null;
}

const APPLE_ID = /^\d{1,20}$/;
/** `seriesNumberOrNull` takes two decimals; the field of the form is 7 characters wide. */
const SERIES_NUMBER = /^\d{1,4}(?:\.\d{1,2})?$/;

/**
 * The book in the fields of the library, as known. The release day of Apple's e-book is not the
 * year a book was written, so only the catalogue's year counts (`work`). The ISBN is the e-book's:
 * it goes in only when the reader's books are e-books, or it would name an edition that this is not.
 */
function libraryBook(book: DiscoverBook, status: BookStatus, defaults: NewBookDefaults): Book {
  return newBookDraftSource(status, defaults.bookFormat, defaults.clock).copyWith({
    title: book.title,
    author: book.author,
    olid: book.work,
    publicationYear: book.work !== null && book.year !== null && book.year !== 0 ? book.year : null,
    pages: book.pages,
    publisher: book.chart?.publisher ?? null,
    isbn: defaults.bookFormat === BookFormat.ebook ? (book.chart?.isbn ?? null) : null,
  });
}

/** The address of the filled form: for `bookNewPath`. */
export function suggestionPrefill(
  book: DiscoverBook,
  status: BookStatus,
  defaults: NewBookDefaults,
): URLSearchParams {
  const { cover, series, work, chart, genres } = book;
  const params = toPrefillParams({
    book: libraryBook(book, status, defaults),
    coverId: cover?.from === 'openlibrary' ? cover.id : null,
    work,
    genres,
  });
  // Tells the form to take the description from where the book's page took it.
  params.set('from', 'discover');
  const name = clipText(normalizeSeries(series?.name ?? '') ?? '', FORM_LIMITS.title);
  if (name !== '') {
    params.set('series', name);
    const number = seriesNumberOrNull(series!.number);
    if (number !== null) params.set('number', String(number));
  }
  if (cover?.from === 'apple' && isCoverPath(cover.path)) params.set('image', cover.path);
  if (chart !== null && APPLE_ID.test(chart.id)) {
    params.set('apple', chart.id);
    if (chart.store !== undefined) params.set('store', chart.store);
  }
  return params;
}

/**
 * The further fields of an address `suggestionPrefill` made, null for any other. Everything in an
 * address is untrusted: what is not as expected is left out.
 */
export function readSuggestionParams(input: URLSearchParams | string): SuggestionParams | null {
  const params = typeof input === 'string' ? new URLSearchParams(input) : input;
  if (params.get('from') !== 'discover') return null;
  const nameRaw = params.get('series');
  const series =
    nameRaw !== null && isValidText(nameRaw, FORM_LIMITS.title) ? normalizeSeries(nameRaw) : null;
  const numberRaw = params.get('number');
  const cover = params.get('image');
  const apple = params.get('apple');
  const store = params.get('store');
  return {
    series,
    seriesNumber:
      series !== null && numberRaw !== null && SERIES_NUMBER.test(numberRaw)
        ? seriesNumberOrNull(Number(numberRaw))
        : null,
    cover: isCoverPath(cover) ? cover : null,
    apple: apple !== null && APPLE_ID.test(apple) ? apple : null,
    store: isChartCountry(store) ? store : null,
  };
}

/** The book as the library would hold it, without the cover and the description. */
export function suggestedBook(
  book: DiscoverBook,
  status: BookStatus,
  defaults: NewBookDefaults,
): Book {
  // Through the address and back: limits and cleaning are the same as for the filled form.
  const params = suggestionPrefill(book, status, defaults);
  const { series, seriesNumber } = readSuggestionParams(params)!;
  const { book: prefilled, genres } = fromPrefillParams(params, defaults);
  return prefilled.copyWith({ series, seriesNumber, genres: genres.map(listedGenre) });
}

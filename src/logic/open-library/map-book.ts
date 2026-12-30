// The three Open Library → Book mappings (plans/phase-3.md contract 5, decision 9; inventory §5.1):
//   A. `bookFromWorkDoc`  — a search result ("Add book" on a work card), Dart `_saveNoEdition`.
//   B/C. `bookFromEdition` — an edition from the ISBN lookup or the editions grid, Dart
//        `_saveEdition` in both screens, now ONE mapping.
// Pure: status, defaults and the clock come in. Deviations from Dart, all listed in decision 9:
// - no crash without `edition_key` (not read) or an edition without `title` (falls back);
// - `covers` entries ≤ 0 or null mean "no cover"; the first usable id is taken, not `covers[0]`;
// - the edition path's publisher is set in both uses, and its year is the edition's own
//   `publish_date` year when it has one, else `fallbackYear` (Dart: `int.tryParse` of the whole
//   date on the ISBN path, the search doc's year on the editions path);
// - the scanned ISBN is kept when the edition record lists none (`fallbackIsbn`).
import { Book, TAG_SEPARATOR } from '../../model/book';
import { DartDateTime } from '../../model/dart-date-time';
import type { Genre } from '../../model/discover/genres';
import type { OLEditionResult } from '../../model/ol-edition-result';
import type { OLSearchResultDoc } from '../../model/ol-search-result';
import { workIdFromKey } from '../../resources/open-library-ids';
import { yearFromDateText } from './publish-year';
import type { NewBookDefaults, OlPrefill } from './types';

/** First cover id that is a positive integer (OL sends `-1` and null entries), else null. */
export function firstUsableCoverId(
  covers: readonly (number | null)[] | null | undefined,
): number | null {
  for (const id of covers ?? []) {
    if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) return id;
  }
  return null;
}

/** `cover_i` of a search doc: a positive integer or null. */
function usableCoverId(id: number | null | undefined): number | null {
  return firstUsableCoverId([id ?? null]);
}

function newBook(
  defaults: NewBookDefaults,
  fields: Partial<ConstructorParameters<typeof Book>[0]>,
): Book {
  const now = DartDateTime.now(defaults.clock);
  return new Book({
    title: '',
    author: '',
    status: defaults.status,
    favourite: false,
    bookFormat: defaults.bookFormat,
    readings: [],
    tags: defaults.tags.length > 0 ? defaults.tags.join(TAG_SEPARATOR) : null,
    dateAdded: now,
    dateModified: now,
    ...fields,
  });
}

/** Path A: "Add book" on a search result. */
export function bookFromWorkDoc(doc: OLSearchResultDoc, defaults: NewBookDefaults): OlPrefill {
  const book = newBook(defaults, {
    title: doc.title ?? '',
    subtitle: doc.subtitle,
    author: (doc.authorName ?? []).join(', '),
    pages: doc.medianPages,
    isbn: doc.isbn?.[0] ?? null,
    olid: doc.key?.replaceAll('/works/', '') ?? null,
    publicationYear: doc.firstPublishYear,
  });
  return { book, coverId: usableCoverId(doc.coverI), work: workIdFromKey(doc.key) };
}

export interface EditionMappingOptions {
  /** Author names joined with ", " (search doc's, or resolved from author keys). */
  author: string;
  /** Used when the edition has no title (the search doc's or the work's title). */
  fallbackTitle?: string | null;
  /** Used when `publish_date` has no year (the work's first publish year). */
  fallbackYear?: number | null;
  /** Used when the edition lists no ISBN (the ISBN that was looked up). */
  fallbackIsbn?: string | null;
  /** Used when the edition does not say which work it is of (the one whose editions are listed). */
  fallbackWork?: string | null;
  /** From the edition's own subjects: for when those of the work say nothing. */
  genres?: readonly Genre[];
}

/** Paths B and C: an edition record. */
export function bookFromEdition(
  edition: OLEditionResult,
  defaults: NewBookDefaults,
  options: EditionMappingOptions,
): OlPrefill {
  const book = newBook(defaults, {
    title: edition.title?.trim() ? edition.title : (options.fallbackTitle ?? ''),
    subtitle: edition.subtitle,
    author: options.author,
    pages: edition.numberOfPages,
    isbn: edition.isbn13?.[0] ?? edition.isbn10?.[0] ?? options.fallbackIsbn ?? null,
    olid: edition.key?.replaceAll('/books/', '') ?? null,
    publisher: edition.publishers?.[0] ?? null,
    publicationYear: yearFromDateText(edition.publishDate) ?? options.fallbackYear ?? null,
    bookFormat: edition.physicalFormat ?? defaults.bookFormat,
  });
  return {
    book,
    coverId: firstUsableCoverId(edition.covers),
    work: workIdFromKey(edition.works?.[0]?.key) ?? options.fallbackWork ?? null,
    genres: options.genres,
  };
}

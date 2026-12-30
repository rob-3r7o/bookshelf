// The prefill of `/book/new` as URL query parameters (plans/phase-3.md decision 6): the mapped
// fields travel in the address, so a reload or a shared link reopens the same form.
//
//   status   list slug (`read`, `in-progress`, `for-later`, `unfinished`; same as `?list=`)
//   title, subtitle, author, publisher, isbn   text, the form's limits apply
//   olid     a work or edition id (`OL…W` / `OL…M`, at most 20 characters); anything else is
//            dropped, the URL is untrusted even though the form's OLID field is free text
//   pages    digits, year   `-?` and up to 4 digits
//   format   `paperback | hardcover | ebook | audiobook`
//   coverId  positive integer: download `b/id/<id>-L.jpg` after the form opens
//   work     `OL…W`: download the work's description after the form opens
//   genres   listed genres (model/discover/genres.ts) by their keys: `fantasy,classics`
//
// `toPrefillParams` clips what it writes to the form's limits (an overlong author list loses its
// last names, other text is cut), so what it produces always validates. `fromPrefillParams`
// validates everything and DROPS what is invalid (too long, control characters, lone surrogates,
// wrong shape, unknown values); it never throws. Only the first value of a repeated name is read.
import type { BookFormat } from '../../core/constants/enums/book-format';
import { BookStatus } from '../../core/constants/enums/book-status';
import { OLSearchType } from '../../core/constants/enums/ol-search-type';
import { bookFormatToBookType, bookTypeToBookFormat } from '../../core/constants/enums/book-format';
import { TAG_SEPARATOR, type Book } from '../../model/book';
import { GENRES, MOST_DEFAULT_GENRES, type Genre } from '../../model/discover/genres';
import { editionIdFromKey, workIdFromKey } from '../../resources/open-library-ids';
import { listSlug, parseListParam } from '../../ui/app-shell/routes';
import { newBookDraftSource } from '../actions/book-actions';
import { cleanText, clipText, FORM_LIMITS, isValidText } from './form-limits';
import type { NewBookDefaults, OlPrefill } from './types';

/** A bare work or edition id, by the shared validators (at most 15 digits, so never clipped). */
const isOlid = (v: string) => workIdFromKey(v) === v || editionIdFromKey(v) === v;
const OLID_PATTERN = { test: isOlid };
const FORMATS: readonly string[] = ['paperback', 'hardcover', 'ebook', 'audiobook'];

/** Author names joined with ", ", cut at a name boundary when over the limit. */
function fitAuthor(author: string): string {
  const clean = cleanText(author);
  if (clean.length <= FORM_LIMITS.author) return clean;
  const names = clean.split(', ');
  let fitted = '';
  for (const name of names) {
    const next = fitted === '' ? name : `${fitted}, ${name}`;
    if (next.length > FORM_LIMITS.author) break;
    fitted = next;
  }
  return fitted === '' ? clipText(clean, FORM_LIMITS.author) : fitted;
}

/** The query parameters that reopen `prefill` on `/book/new`; blank fields are left out. */
export function toPrefillParams(prefill: OlPrefill): URLSearchParams {
  const { book } = prefill;
  const params = new URLSearchParams();
  params.set('status', listSlug(book.status));
  const text = (name: string, value: string | null, max: number) => {
    const clipped = value === null ? '' : clipText(value, max);
    if (clipped !== '') params.set(name, clipped);
  };
  text('title', book.title, FORM_LIMITS.title);
  text('subtitle', book.subtitle, FORM_LIMITS.subtitle);
  const author = fitAuthor(book.author);
  if (author !== '') params.set('author', author);
  if (book.pages !== null && Number.isSafeInteger(book.pages) && book.pages >= 0) {
    const pages = String(book.pages);
    if (pages.length <= FORM_LIMITS.pagesDigits) params.set('pages', pages);
  }
  text('isbn', book.isbn, FORM_LIMITS.isbn);
  if (book.olid !== null && isOlid(book.olid)) text('olid', book.olid, FORM_LIMITS.olid);
  if (book.publicationYear !== null && Number.isSafeInteger(book.publicationYear)) {
    params.set('year', String(book.publicationYear));
  }
  text('publisher', book.publisher, FORM_LIMITS.publisher);
  params.set('format', bookFormatToBookType(book.bookFormat));
  if (prefill.coverId !== null && Number.isSafeInteger(prefill.coverId) && prefill.coverId > 0) {
    params.set('coverId', String(prefill.coverId));
  }
  if (prefill.work !== null && workIdFromKey(prefill.work) !== null) {
    params.set('work', prefill.work);
  }
  if (prefill.genres?.length) params.set('genres', prefill.genres.join());
  return params;
}

/** The "add manually" block: the search text goes to `title`, `author` or `isbn` by search mode. */
export function manualPrefillParams(
  searchType: OLSearchType,
  text: string,
  status: BookStatus,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set('status', listSlug(status));
  const name =
    searchType === OLSearchType.title
      ? 'title'
      : searchType === OLSearchType.author
        ? 'author'
        : searchType === OLSearchType.isbn
          ? 'isbn'
          : null;
  if (name !== null) {
    const clipped =
      name === 'author'
        ? fitAuthor(text)
        : clipText(text, name === 'title' ? FORM_LIMITS.title : FORM_LIMITS.isbn);
    if (clipped !== '') params.set(name, clipped);
  }
  return params;
}

export interface ParsedPrefill extends OlPrefill {
  genres: readonly Genre[];
  /** True when at least one field, `coverId` or `work` was present and valid (not just `status`). */
  prefilled: boolean;
}

const INT_DIGITS = /^\d+$/;

/**
 * The draft `/book/new?…` opens with. Missing or invalid values fall back to `defaults` (status,
 * format, default tags, dates "now") or to blank, so the result is always a usable draft.
 */
export function fromPrefillParams(
  input: URLSearchParams | string,
  defaults: NewBookDefaults,
): ParsedPrefill {
  const params = typeof input === 'string' ? new URLSearchParams(input) : input;
  const status = parseListParam(params.get('status')) ?? defaults.status;
  let prefilled = false;

  const text = (
    name: string,
    max: number,
    pattern?: { test(v: string): boolean },
  ): string | null => {
    const value = params.get(name);
    if (value === null || !isValidText(value, max)) return null;
    if (pattern !== undefined && !pattern.test(value)) return null;
    prefilled = true;
    return value;
  };
  const title = text('title', FORM_LIMITS.title);
  const subtitle = text('subtitle', FORM_LIMITS.subtitle);
  const author = text('author', FORM_LIMITS.author);
  const publisher = text('publisher', FORM_LIMITS.publisher);
  const isbn = text('isbn', FORM_LIMITS.isbn);
  const olid = text('olid', FORM_LIMITS.olid, OLID_PATTERN);

  const pagesRaw = params.get('pages');
  const pages =
    pagesRaw !== null && INT_DIGITS.test(pagesRaw) && pagesRaw.length <= FORM_LIMITS.pagesDigits
      ? Number(pagesRaw)
      : null;
  const yearRaw = params.get('year');
  const year =
    yearRaw !== null && /^-?\d{1,4}$/.test(yearRaw) && yearRaw !== '-0' ? Number(yearRaw) : null;

  const formatRaw = params.get('format');
  const format: BookFormat | null =
    formatRaw !== null && FORMATS.includes(formatRaw) ? bookTypeToBookFormat(formatRaw) : null;

  const coverRaw = params.get('coverId');
  const coverId = coverRaw !== null && /^[1-9]\d{0,14}$/.test(coverRaw) ? Number(coverRaw) : null;
  const workRaw = params.get('work');
  const work = workRaw === null ? null : workIdFromKey(workRaw);

  if (pages !== null || year !== null || coverId !== null || work !== null) {
    prefilled = true;
  }

  const book: Book = newBookDraftSource(
    status,
    format ?? defaults.bookFormat,
    defaults.clock,
  ).copyWith({
    title: title ?? '',
    subtitle,
    author: author ?? '',
    publisher,
    isbn,
    olid,
    pages,
    publicationYear: year,
    tags: defaults.tags.length > 0 ? defaults.tags.join(TAG_SEPARATOR) : null,
  });
  const named = params.get('genres')?.split(',') ?? [];
  // An address may name them all.
  const genres = GENRES.filter((g) => named.includes(g)).slice(0, MOST_DEFAULT_GENRES);
  return { book, coverId, work, genres, prefilled };
}

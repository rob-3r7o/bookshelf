// Port of lib/model/book.dart (persistence parts; cover-file helpers live in the cover store).
import {
  BookFormat,
  BookStatus,
  bookFormatToBookType,
  bookTypeToBookFormat,
  parseBookStatus,
  type BookType,
} from '../core/constants/enums/enums';
import { genresToString, parseGenres, type BookGenre } from './book-genre';
import { DartDateTime } from './dart-date-time';
import { parseVersions, versionsToString, type OtherVersion } from './other-version';
import { parseProgress, progressToString, type ProgressEntry } from './progress-entry';
import { parseQuotes, quotesToString, type Quote } from './quote';
import { Reading } from './reading';

/** Row of `booksTable` / one entry of `books.backup`, in Dart's `toJSON()` key order. */
export interface BookJSON {
  id: number | null;
  title: string;
  subtitle: string | null;
  author: string;
  description: string | null;
  status: number;
  rating: number | null;
  favourite: 0 | 1;
  deleted: 0 | 1;
  pages: number | null;
  publisher: string | null;
  publication_year: number | null;
  isbn: string | null;
  olid: string | null;
  tags: string | null;
  my_review: string | null;
  notes: string | null;
  blur_hash: string | null;
  has_cover: 0 | 1;
  book_type: BookType;
  readings: string;
  date_added: string;
  date_modified: string;
  /** Bookshelf only (web schema 1). Openreads ignores it on import and drops it on export. */
  uuid?: string;
  // Bookshelf only (web schema 7), and in a backup only when the book has them.
  bs_series?: string;
  bs_series_number?: number;
  bs_progress?: string;
  bs_quotes?: string;
  /** Web schema 8. */
  bs_versions?: string;
  /** Web schema 10. */
  bs_genres?: string;
}

/** The columns of web schemas 7, 8 and 10, in the order they are written. */
export const EXTRA_COLUMNS = [
  'bs_series',
  'bs_series_number',
  'bs_progress',
  'bs_quotes',
  'bs_versions',
  'bs_genres',
] as const satisfies readonly (keyof BookJSON)[];

/** Tags are stored as one string joined by this separator. */
export const TAG_SEPARATOR = '|||||';

export interface BookInit {
  id?: number | null;
  title: string;
  author: string;
  status: BookStatus;
  subtitle?: string | null;
  description?: string | null;
  favourite?: boolean;
  deleted?: boolean;
  rating?: number | null;
  pages?: number | null;
  publisher?: string | null;
  publicationYear?: number | null;
  isbn?: string | null;
  olid?: string | null;
  tags?: string | null;
  myReview?: string | null;
  notes?: string | null;
  blurHash?: string | null;
  bookFormat?: BookFormat;
  hasCover?: boolean;
  readings: Reading[];
  dateAdded: DartDateTime;
  dateModified: DartDateTime;
  uuid?: string | null;
  series?: string | null;
  seriesNumber?: number | null;
  progress?: readonly ProgressEntry[];
  quotes?: readonly Quote[];
  versions?: readonly OtherVersion[];
  genres?: readonly BookGenre[];
}

export class Book {
  id: number | null;
  title: string;
  subtitle: string | null;
  author: string;
  description: string | null;
  status: BookStatus;
  favourite: boolean;
  deleted: boolean;
  rating: number | null;
  pages: number | null;
  publisher: string | null;
  publicationYear: number | null;
  isbn: string | null;
  olid: string | null;
  tags: string | null;
  myReview: string | null;
  notes: string | null;
  blurHash: string | null;
  bookFormat: BookFormat;
  hasCover: boolean;
  readings: Reading[];
  dateAdded: DartDateTime;
  dateModified: DartDateTime;
  uuid: string | null;
  /** The series the book belongs to, and its number in it (up to two decimals). */
  series: string | null;
  seriesNumber: number | null;
  progress: readonly ProgressEntry[];
  quotes: readonly Quote[];
  /** What a merged library said differently. */
  versions: readonly OtherVersion[];
  genres: readonly BookGenre[];

  constructor(init: BookInit) {
    this.id = init.id ?? null;
    this.title = init.title;
    this.subtitle = init.subtitle ?? null;
    this.author = init.author;
    this.description = init.description ?? null;
    this.status = init.status;
    this.favourite = init.favourite ?? false;
    this.deleted = init.deleted ?? false;
    this.rating = init.rating ?? null;
    this.pages = init.pages ?? null;
    this.publisher = init.publisher ?? null;
    this.publicationYear = init.publicationYear ?? null;
    this.isbn = init.isbn ?? null;
    this.olid = init.olid ?? null;
    this.tags = init.tags ?? null;
    this.myReview = init.myReview ?? null;
    this.notes = init.notes ?? null;
    this.blurHash = init.blurHash ?? null;
    this.bookFormat = init.bookFormat ?? BookFormat.paperback;
    this.hasCover = init.hasCover ?? false;
    this.readings = init.readings;
    this.dateAdded = init.dateAdded;
    this.dateModified = init.dateModified;
    this.uuid = init.uuid ?? null;
    this.series = init.series ?? null;
    this.seriesNumber = init.seriesNumber ?? null;
    this.progress = init.progress ?? [];
    this.quotes = init.quotes ?? [];
    this.versions = init.versions ?? [];
    this.genres = init.genres ?? [];
  }

  static empty(
    status: BookStatus = BookStatus.read,
    bookFormat: BookFormat = BookFormat.paperback,
    clock: () => number = Date.now,
  ): Book {
    const now = DartDateTime.now(clock);
    return new Book({
      title: '',
      author: '',
      status,
      bookFormat,
      readings: [],
      dateAdded: now,
      dateModified: now,
    });
  }

  /**
   * Dart `Book.fromJSON`. Accepts a DB row or a backup entry. Throws where Dart throws
   * (invalid dates/readings), so callers can report the broken entry.
   */
  static fromJSON(json: Record<string, unknown>, clock: () => number = Date.now): Book {
    return new Book({
      id: intOrNull(json.id, 'id'),
      title: str(json.title, 'title'),
      subtitle: strOrNull(json.subtitle, 'subtitle'),
      author: str(json.author, 'author'),
      description: strOrNull(json.description, 'description'),
      status: parseBookStatus(json.status),
      rating: intOrNull(json.rating, 'rating'),
      favourite: json.favourite === 1,
      hasCover: json.has_cover === 1,
      deleted: json.deleted === 1,
      pages: intOrNull(json.pages, 'pages'),
      publisher: strOrNull(json.publisher, 'publisher'),
      publicationYear: intOrNull(json.publication_year, 'publication_year'),
      isbn: strOrNull(json.isbn, 'isbn'),
      olid: strOrNull(json.olid, 'olid'),
      tags: strOrNull(json.tags, 'tags'),
      myReview: strOrNull(json.my_review, 'my_review'),
      notes: strOrNull(json.notes, 'notes'),
      blurHash: strOrNull(json.blur_hash, 'blur_hash'),
      bookFormat: bookTypeToBookFormat(json.book_type),
      readings: sortReadings(parseReadingsFromJson(json)),
      dateAdded:
        json.date_added != null
          ? DartDateTime.parse(str(json.date_added, 'date_added'))
          : DartDateTime.now(clock),
      dateModified:
        json.date_modified != null
          ? DartDateTime.parse(str(json.date_modified, 'date_modified'))
          : DartDateTime.now(clock),
      uuid: strOrNull(json.uuid, 'uuid'),
      series: typeof json.bs_series === 'string' ? normalizeSeries(json.bs_series) : null,
      seriesNumber: seriesNumberOrNull(json.bs_series_number),
      progress: parseProgress(json.bs_progress),
      quotes: parseQuotes(json.bs_quotes),
      versions: parseVersions(json.bs_versions),
      genres: parseGenres(json.bs_genres),
    });
  }

  /** Dart `toJSON()` plus `uuid` when `includeUuid` (DB rows and Bookshelf backups). */
  toJSON(includeUuid = true): BookJSON {
    const json: BookJSON = {
      id: this.id,
      title: this.title,
      subtitle: this.subtitle,
      author: this.author,
      description: this.description,
      status: this.status,
      rating: this.rating,
      favourite: this.favourite ? 1 : 0,
      deleted: this.deleted ? 1 : 0,
      pages: this.pages,
      publisher: this.publisher,
      publication_year: this.publicationYear,
      isbn: this.isbn,
      olid: this.olid,
      tags: this.tags,
      my_review: this.myReview,
      notes: this.notes,
      blur_hash: this.blurHash,
      has_cover: this.hasCover ? 1 : 0,
      book_type: bookFormatToBookType(this.bookFormat),
      readings: this.readings.map((r) => r.toString()).join(';'),
      date_added: this.dateAdded.toIso8601String(),
      date_modified: this.dateModified.toIso8601String(),
    };
    if (includeUuid && this.uuid !== null) json.uuid = this.uuid;
    if (this.series !== null) json.bs_series = this.series;
    if (this.seriesNumber !== null) json.bs_series_number = this.seriesNumber;
    const progress = progressToString(this.progress);
    if (progress !== null) json.bs_progress = progress;
    const quotes = quotesToString(this.quotes);
    if (quotes !== null) json.bs_quotes = quotes;
    const versions = versionsToString(this.versions);
    if (versions !== null) json.bs_versions = versions;
    const genres = genresToString(this.genres);
    if (genres !== null) json.bs_genres = genres;
    return json;
  }

  /** `toJSON()` with every column of `EXTRA_COLUMNS`, null when empty: an update must clear them. */
  toRow(): Record<string, string | number | null> {
    const none = Object.fromEntries(EXTRA_COLUMNS.map((column) => [column, null]));
    return { ...none, ...this.toJSON() };
  }

  copyWith(changes: Partial<BookInit>): Book {
    return new Book({ ...this.toInit(), ...changes });
  }

  get tagList(): string[] {
    return this.tags ? this.tags.split(TAG_SEPARATOR) : [];
  }

  private toInit(): BookInit {
    return {
      id: this.id,
      title: this.title,
      author: this.author,
      status: this.status,
      subtitle: this.subtitle,
      description: this.description,
      favourite: this.favourite,
      deleted: this.deleted,
      rating: this.rating,
      pages: this.pages,
      publisher: this.publisher,
      publicationYear: this.publicationYear,
      isbn: this.isbn,
      olid: this.olid,
      tags: this.tags,
      myReview: this.myReview,
      notes: this.notes,
      blurHash: this.blurHash,
      bookFormat: this.bookFormat,
      hasCover: this.hasCover,
      readings: [...this.readings],
      dateAdded: this.dateAdded,
      dateModified: this.dateModified,
      uuid: this.uuid,
      series: this.series,
      seriesNumber: this.seriesNumber,
      progress: this.progress,
      quotes: this.quotes,
      versions: this.versions,
      genres: this.genres,
    };
  }
}

/** One line without spaces around it; null when nothing is left. */
export function normalizeSeries(text: string): string | null {
  return text.replace(/\s+/g, ' ').trim() || null;
}

/** From 0 to 9999.99, two decimals at most; anything else is no number. */
export function seriesNumberOrNull(v: unknown): number | null {
  if (typeof v !== 'number' || !(v >= 0 && v < 10000)) return null;
  return Math.round(v * 100) / 100;
}

function parseReadingsFromJson(json: Record<string, unknown>): Reading[] {
  if (json.readings != null) {
    return str(json.readings, 'readings')
      .split(';')
      .map((s) => Reading.fromString(s))
      .filter((r) => !r.isEmpty());
  }
  // Pre-v7 rows: single reading from start_date / finish_date.
  if (json.start_date != null || json.finish_date != null) {
    return [
      new Reading(
        json.start_date != null ? DartDateTime.parse(str(json.start_date, 'start_date')) : null,
        json.finish_date != null ? DartDateTime.parse(str(json.finish_date, 'finish_date')) : null,
      ),
    ];
  }
  return [];
}

/**
 * Dart `_sortReadings`: readings without a finish date first (newest start first), then
 * finished ones (newest finish first).
 *
 * Deviation: Dart throws when two compared readings both lack finish and start dates
 * (reading-time-only entries), which makes it drop the whole book on import. We keep the
 * book and sort such readings after the other unfinished ones.
 */
export function sortReadings(readings: Reading[]): Reading[] {
  return readings.sort((a, b) => {
    if (a.finishDate === null && b.finishDate !== null) return -1;
    if (a.finishDate !== null && b.finishDate === null) return 1;
    if (a.finishDate !== null && b.finishDate !== null) return b.finishDate.compareTo(a.finishDate);
    if (a.startDate === null || b.startDate === null) {
      if (a.startDate === b.startDate) return 0;
      return a.startDate === null ? 1 : -1;
    }
    return b.startDate.compareTo(a.startDate);
  });
}

function str(v: unknown, field: string): string {
  if (typeof v !== 'string') throw new Error(`Book: field "${field}" must be a string`);
  return v;
}

// Dart assigns json values to typed fields: null is fine, a wrong type throws. Do the same.
function strOrNull(v: unknown, field: string): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') throw new Error(`Book: field "${field}" must be a string or null`);
  return v;
}
function intOrNull(v: unknown, field: string): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return Number(v);
  if (!Number.isInteger(v)) throw new Error(`Book: field "${field}" must be an integer or null`);
  return v as number;
}

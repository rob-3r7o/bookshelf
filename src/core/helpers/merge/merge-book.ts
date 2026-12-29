// One book from two libraries (plans/sync/merge.md). Pure: no screen, no database. `mine` is the
// book of this library, `theirs` that of a backup or, later, of another device; `base` is the
// version both came from, when it is known.
//
// - What only one side has, the other gets. Lists are joined.
// - Two different values in one field: the one of the book changed last is shown, the other stays
//   with the book as its other version (model/other-version.ts).
// - The trash and the cover of `mine` stay.
// Merging the same `theirs` again changes nothing.
import { canonicalIsbn } from '../../../resources/open-library-ids';
import { Book, sortReadings, TAG_SEPARATOR, type BookInit } from '../../../model/book';
import type { DartDateTime } from '../../../model/dart-date-time';
import type { OtherVersion, VersionValues } from '../../../model/other-version';
import {
  coversAll,
  hasProgress,
  joinLists,
  joinProgress,
  plainText,
  QUOTES,
  READINGS,
  TAGS,
} from './join-lists';

type Row = Readonly<Record<string, string | number | null>>;

/** The fields with one value. The name is that of the (first) column. */
const FIELDS = [
  ['title'],
  ['subtitle'],
  ['author'],
  ['description'],
  ['status'],
  ['rating'],
  ['pages'],
  ['publisher'],
  ['publication_year'],
  ['isbn'],
  ['olid'],
  ['my_review'],
  ['notes'],
  ['book_type'],
  ['bs_series', 'bs_series_number'],
] as const;
type Field = (typeof FIELDS)[number];

export type MergedField =
  | Field[0]
  | 'tags'
  | 'readings'
  | 'bs_progress'
  | 'bs_quotes'
  | 'bs_versions'
  | 'favourite'
  | 'deleted'
  | 'date_added'
  | 'cover';

export interface MergedBook {
  /** With the id, the uuid and, unless `cover`, the cover of `mine`. */
  book: Book;
  /** The fields that `mine` gets something in. */
  gained: readonly MergedField[];
  /** The fields that had two different values: one is shown, the other kept. */
  twoVersions: readonly MergedField[];
  /** `mine` has no cover and takes that of `theirs`. */
  cover: boolean;
}

/** For a book whose file gives no date: it is older than any other. */
export const UNKNOWN_DATE_MS = 0;
export const isKnown = (date: DartDateTime): boolean => date.epochMs > UNKNOWN_DATE_MS;

/** What a column says, so that two ways to write it are equal; null when it says nothing. */
function said(column: string, value: string | number | null | undefined): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number')
    // No rating, pages or year is sometimes stored as 0; the status 0 is "finished".
    return value === 0 && column !== 'status' && column !== 'bs_series_number' ? null : value;
  const text = plainText(value);
  if (text === '') return null;
  return column === 'isbn' ? (canonicalIsbn(text) ?? text) : text;
}

const saidAll = (field: readonly string[], values: VersionValues): string | null => {
  const all = field.map((column) => said(column, values[column]));
  return all[0] === null ? null : JSON.stringify(all);
};

const fieldOf = (version: OtherVersion): Field | undefined =>
  FIELDS.find(([name]) => Object.hasOwn(version.values, name));

const versionKey = (version: OtherVersion) => {
  const field = fieldOf(version);
  return field ? `${field[0]}:${saidAll(field, version.values)}` : JSON.stringify(version.values);
};

const VERSIONS = {
  covers: (a: OtherVersion, b: OtherVersion) => versionKey(a) === versionKey(b),
  unite: () => null,
};

/** The rows are asked for again and again while books are compared. */
const rows = new WeakMap<Book, Row>();
function rowOf(book: Book): Row {
  let row = rows.get(book);
  if (!row) rows.set(book, (row = book.toRow()));
  return row;
}

/**
 * Whether `theirs` is the newer one. Starting, finishing and noting progress do not change
 * `date_modified`; with equal dates the side that has read further is the newer one.
 */
function isLater(theirs: Book, mine: Book): boolean {
  const order = theirs.dateModified.compareTo(mine.dateModified);
  return order !== 0 ? order > 0 : hasRead(theirs, mine) && !hasRead(mine, theirs);
}
const hasRead = (a: Book, b: Book) =>
  coversAll(READINGS, a.readings, b.readings) && hasProgress(a.progress, b.progress);

/** Null when `mine` already says everything that `theirs` says. */
export function mergeBook(mine: Book, theirs: Book, base?: Book): MergedBook | null {
  const own = rowOf(mine);
  const other = rowOf(theirs);
  const old = base && rowOf(base);
  const gained: MergedField[] = [];
  const twoVersions: MergedField[] = [];
  const taken: Record<string, string | number | null> = {};
  const losers: OtherVersion[] = [];
  const pick = (row: Row, field: Field) =>
    Object.fromEntries(field.map((column) => [column, row[column] ?? null]));

  for (const field of FIELDS) {
    const [name] = field;
    let theirValues = pick(other, field);
    if (name === 'bs_series' && !old && said(name, own[name]) === said(name, other[name])) {
      // The same series, with its number on one side only.
      const number = other.bs_series_number ?? own.bs_series_number ?? null;
      theirValues = { ...theirValues, bs_series_number: number };
    }
    const a = saidAll(field, own);
    const b = saidAll(field, theirValues);
    if (a === b) continue;
    if (old) {
      const o = saidAll(field, old);
      if (o === b) continue;
      if (o === a) {
        Object.assign(taken, theirValues);
        gained.push(name);
        continue;
      }
    }
    if (b === null) continue;
    if (a === null || (name === 'bs_series' && isNumberOnly(own, theirValues))) {
      Object.assign(taken, theirValues);
      gained.push(name);
      continue;
    }
    const theirsWin = isLater(theirs, mine);
    const loser = theirsWin ? mine : theirs;
    const version: OtherVersion = {
      values: theirsWin ? pick(own, field) : theirValues,
      changed: isKnown(loser.dateModified) ? loser.dateModified.toIso8601String() : '',
    };
    if (theirsWin) Object.assign(taken, theirValues);
    else if (mine.versions.some((v) => VERSIONS.covers(v, version))) continue; // merged before
    twoVersions.push(name);
    losers.push(version);
  }

  const lists: Partial<BookInit> = {};
  const ownTags = mine.tagList;
  const theirTags = theirs.tagList.filter((tag) => tag.trim() !== '');
  const tags = joinLists(TAGS, ownTags, theirTags, base?.tagList);
  if (tags !== ownTags) {
    lists.tags = tags.length > 0 ? tags.join(TAG_SEPARATOR) : null;
    gained.push('tags');
  }
  const readings = joinLists(READINGS, mine.readings, theirs.readings, base?.readings);
  if (readings !== mine.readings) {
    lists.readings = sortReadings([...readings]);
    gained.push('readings');
  }
  const progress = joinProgress(mine.progress, theirs.progress, base?.progress);
  if (progress !== mine.progress) {
    lists.progress = progress;
    gained.push('bs_progress');
  }
  const quotes = joinLists(QUOTES, mine.quotes, theirs.quotes, base?.quotes);
  if (quotes !== mine.quotes) {
    // In the order they were added, as always.
    lists.quotes = [...quotes].sort((a, b) => (a.added < b.added ? -1 : a.added > b.added ? 1 : 0));
    gained.push('bs_quotes');
  }

  const favourite = threeWay(mine.favourite, theirs.favourite, base?.favourite, true);
  if (favourite !== mine.favourite) {
    lists.favourite = favourite;
    gained.push('favourite');
  }
  const deleted = threeWay(mine.deleted, theirs.deleted, base?.deleted, mine.deleted);
  if (deleted !== mine.deleted) {
    lists.deleted = deleted;
    gained.push('deleted');
  }
  if (isKnown(theirs.dateAdded) && theirs.dateAdded.isBefore(mine.dateAdded)) {
    lists.dateAdded = theirs.dateAdded;
    gained.push('date_added');
  }
  const cover = !mine.hasCover && theirs.hasCover;
  if (cover) gained.push('cover');

  // What is shown now needs no other version, wherever it was one.
  const shown = { ...own, ...taken };
  const isShown = (version: OtherVersion) => {
    const field = fieldOf(version);
    return field !== undefined && saidAll(field, shown) === saidAll(field, version.values);
  };
  const versions = joinLists(
    VERSIONS,
    mine.versions,
    [...losers, ...theirs.versions].filter((version) => !isShown(version)),
    base?.versions,
  );
  if (versions !== mine.versions && !twoVersions.length) gained.push('bs_versions');

  if (gained.length + twoVersions.length === 0 && versions === mine.versions) return null;
  const merged = Book.fromJSON({ ...own, ...taken }).copyWith({
    ...lists,
    versions: versions.filter((version) => !isShown(version)),
    dateModified: theirs.dateModified.isAfter(mine.dateModified)
      ? theirs.dateModified
      : mine.dateModified,
    ...(cover ? { hasCover: true, blurHash: theirs.blurHash } : {}),
  });
  return { book: merged, gained, twoVersions, cover };
}

/** The series is the same and `mine` lacks the number. */
const isNumberOnly = (own: Row, theirs: VersionValues) =>
  said('bs_series', own.bs_series) === said('bs_series', theirs.bs_series) &&
  (own.bs_series_number ?? null) === null;

/** With a base, whoever changed it decides; without one, `joined` if either side has it. */
function threeWay(
  mine: boolean,
  theirs: boolean,
  base: boolean | undefined,
  joined: boolean,
): boolean {
  if (mine === theirs) return mine;
  if (base === undefined) return joined;
  return mine === base ? theirs : mine;
}

/** The book with this version shown; what it showed becomes the other version. */
export function showVersion(book: Book, version: OtherVersion, changed: DartDateTime): Book {
  const field = fieldOf(version);
  const at = book.versions.findIndex((v) => versionKey(v) === versionKey(version));
  if (!field || at < 0) return book;
  const row = book.toRow();
  const before = Object.fromEntries(field.map((column) => [column, row[column] ?? null]));
  const instead =
    saidAll(field, before) === null
      ? []
      : [{ values: before, changed: book.dateModified.toIso8601String() }];
  return Book.fromJSON({ ...row, ...version.values }).copyWith({
    versions: book.versions.flatMap((v, i) => (i === at ? instead : [v])),
    dateModified: changed,
  });
}

/** The book without this version. */
export const withoutVersion = (book: Book, version: OtherVersion): Book =>
  book.copyWith({
    versions: book.versions.filter((v) => versionKey(v) !== versionKey(version)),
  });

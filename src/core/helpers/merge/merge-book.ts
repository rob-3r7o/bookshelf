// One book from two libraries (plans/sync/merge.md). Pure: no screen, no database. `mine` is the
// book of this library, `theirs` that of a backup or, later, of another device; `base` is the
// version both came from, when it is known.
//
// - What only one side has, the other gets. Lists are joined.
// - Two different values in one field: the one of the book changed last is shown, the other stays
//   with the book as its other version (model/other-version.ts).
// - The trash and the cover of `mine` stay.
// Merging the same `theirs` again changes nothing.
// With `base`, field by field and entry by entry: a side that is as in `base` takes the other's
// value exactly, also when that is empty; and the content of the result does not depend on which
// side is `mine`. Without it that is so too, except for the trash, the spelling of a value that is
// the same, and which of two values of the same moment is shown: there `mine` stays.
import { canonicalIsbn } from '../../../resources/open-library-ids';
import { Book, sortReadings, TAG_SEPARATOR, type BookInit } from '../../../model/book';
import { sortedGenres } from '../../../model/book-genre';
import type { DartDateTime } from '../../../model/dart-date-time';
import type { OtherVersion, VersionValues } from '../../../model/other-version';
import type { Quote } from '../../../model/quote';
import type { Reading } from '../../../model/reading';
import {
  coversAll,
  GENRES,
  hasProgress,
  joinLists,
  joinProgress,
  plainText,
  QUOTES,
  READINGS,
  sameList,
  TAGS,
  versionsKind,
  type Kind,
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
/** All that a side can have changed; the dates have rules of their own. */
const CONTENT: readonly string[] = [
  ...FIELDS.flat(),
  'tags',
  'readings',
  'bs_progress',
  'bs_quotes',
  'bs_versions',
  'bs_genres',
  'favourite',
  'deleted',
];

export type MergedField =
  | Field[0]
  | 'tags'
  | 'readings'
  | 'bs_progress'
  | 'bs_quotes'
  | 'bs_versions'
  | 'bs_genres'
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

const VERSIONS = versionsKind(versionKey);

/** The rows are asked for again and again while books are compared. */
const rows = new WeakMap<Book, Row>();
function rowOf(book: Book): Row {
  let row = rows.get(book);
  if (!row) rows.set(book, (row = book.toRow()));
  return row;
}

/**
 * Above 0 when `theirs` is the newer one, below when `mine` is. Starting, finishing and noting
 * progress do not change `date_modified`; with equal dates the side that has read further is newer.
 */
function compareAge(theirs: Book, mine: Book): number {
  const order = theirs.dateModified.compareTo(mine.dateModified);
  return order !== 0 ? order : Number(hasRead(theirs, mine)) - Number(hasRead(mine, theirs));
}
const hasRead = (a: Book, b: Book) =>
  coversAll(READINGS, a.readings, b.readings) && hasProgress(a.progress, b.progress);

const pick = (row: Row, columns: readonly string[]): VersionValues =>
  Object.fromEntries(columns.map((column) => [column, row[column] ?? null]));

/** Null when `mine` already says everything that `theirs` says. */
export function mergeBook(mine: Book, theirs: Book, base?: Book): MergedBook | null {
  const own = rowOf(mine);
  const other = rowOf(theirs);
  const old = base && rowOf(base);
  const gained: MergedField[] = [];
  const twoVersions: MergedField[] = [];
  const taken: Record<string, string | number | null> = {};
  const losers: OtherVersion[] = [];
  /** As stored. Without a change on one side since `base`, the other's is the one. */
  const settled = (columns: readonly string[]): 'mine' | 'theirs' | null => {
    const [a, b, o] = [own, other, old].map((row) => row && JSON.stringify(pick(row, columns)));
    if (a === b || (o !== undefined && b === o)) return 'mine';
    return o !== undefined && a === o ? 'theirs' : null;
  };

  let age: number | null = null;
  for (const field of FIELDS) {
    const [name] = field;
    const [ownValues, theirValues] = [pick(own, field), pick(other, field)];
    const winner = settled(field) ?? choose();
    if (winner === 'mine') continue;
    Object.assign(taken, theirValues);
    if (!twoVersions.includes(name)) gained.push(name);

    function choose(): 'mine' | 'theirs' {
      const [a, b] = [saidAll(field, own), saidAll(field, other)];
      /** Always the same one of two that are equally good; without a base `mine` does. */
      const either = () =>
        old && JSON.stringify(theirValues) > JSON.stringify(ownValues) ? 'theirs' : 'mine';
      if (a === b) return either();
      if (old) {
        const o = saidAll(field, old);
        if (o === b) return 'mine';
        if (o === a) return 'theirs';
      }
      // Something counts more than nothing.
      if (b === null) return 'mine';
      if (a === null) return 'theirs';
      if (name === 'bs_series' && said(name, own[name]) === said(name, other[name])) {
        if ((other.bs_series_number ?? null) === null) return 'mine';
        if ((own.bs_series_number ?? null) === null) return 'theirs';
      }
      age ??= compareAge(theirs, mine);
      const later = age > 0 ? 'theirs' : age < 0 ? 'mine' : either();
      const [loser, values] = later === 'theirs' ? [mine, ownValues] : [theirs, theirValues];
      const version: OtherVersion = {
        values,
        changed: isKnown(loser.dateModified) ? loser.dateModified.toIso8601String() : '',
      };
      losers.push(version);
      const keptBefore = mine.versions.some((v) => versionKey(v) === versionKey(version));
      if (later === 'theirs' || !keptBefore) twoVersions.push(name);
      return later;
    }
  }

  /** The joined list, or null when that of `mine` stays. */
  function join<T>(
    column: 'tags' | 'readings' | 'bs_quotes' | 'bs_genres',
    kind: Kind<T>,
    lists: (book: Book) => readonly T[],
    sorted: (list: readonly T[]) => readonly T[] = (list) => list,
  ): readonly T[] | null {
    const winner = settled([column]);
    if (winner === 'mine') return null;
    if (winner === 'theirs') {
      gained.push(column);
      return lists(theirs);
    }
    const [before, others] = [lists(mine), lists(theirs)];
    const joined = joinLists(kind, before, others, base && lists(base));
    if (joined === before && !old) return null;
    const out = joined === others ? others : sorted(joined);
    if (sameList(kind, out, before)) return null;
    gained.push(column);
    return out;
  }
  const lists: Partial<BookInit> = {};
  const tags = join('tags', TAGS, ({ tagList }) => tagList.filter((tag) => tag.trim() !== ''));
  if (tags) lists.tags = tags.length > 0 ? tags.join(TAG_SEPARATOR) : null;
  const readings = join('readings', READINGS, (book) => book.readings, inOneOrder);
  if (readings) lists.readings = [...readings];
  const pages = Number((taken.pages === undefined ? own : taken).pages ?? 0) || null;
  const progress =
    settled(['bs_progress']) === 'mine'
      ? mine.progress
      : joinProgress(mine.progress, theirs.progress, base?.progress, pages);
  if (progress !== mine.progress) {
    lists.progress = progress;
    gained.push('bs_progress');
  }
  // In the order they were added, as always.
  const quotes = join('bs_quotes', QUOTES, (book) => book.quotes, inOrderAdded);
  if (quotes) lists.quotes = quotes;

  const genres = join('bs_genres', GENRES, (book) => book.genres, sortedGenres);
  if (genres) lists.genres = genres;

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
  // The earlier one that is known.
  if (
    isKnown(theirs.dateAdded) &&
    (!isKnown(mine.dateAdded) || theirs.dateAdded.isBefore(mine.dateAdded))
  ) {
    lists.dateAdded = theirs.dateAdded;
    gained.push('date_added');
  }
  const cover = !mine.hasCover && theirs.hasCover;
  if (cover) gained.push('cover');

  // First what each side did with the other versions that were there; then those of this merge,
  // whatever happened to an equal one before. A version that says what is shown is none.
  const hidden = (list: readonly OtherVersion[], shown: Row) =>
    list.filter((version) => {
      const field = fieldOf(version);
      return !field || saidAll(field, shown) !== saidAll(field, version.values);
    });
  const shown = { ...own, ...taken };
  const untouched = old ? settled(CONTENT) : null;
  const versions =
    untouched === 'mine'
      ? mine.versions
      : untouched === 'theirs'
        ? theirs.versions
        : hidden(
            joinLists(
              VERSIONS,
              joinLists(
                VERSIONS,
                hidden(mine.versions, own),
                hidden(theirs.versions, other),
                base && hidden(base.versions, rowOf(base)),
              ),
              losers,
            ),
            shown,
          );
  const versionsChanged = !sameList(
    VERSIONS,
    versions,
    old ? mine.versions : hidden(mine.versions, own),
  );
  if (versionsChanged && twoVersions.length === 0) gained.push('bs_versions');

  const changedLater = theirs.dateModified.isAfter(mine.dateModified);
  // The date alone is nothing that a reader's library lacks; two devices end with the same one.
  if (gained.length + twoVersions.length === 0 && !versionsChanged && !(old && changedLater))
    return null;
  const merged = Book.fromJSON({ ...own, ...taken }).copyWith({
    ...lists,
    versions,
    dateModified: changedLater ? theirs.dateModified : mine.dateModified,
    ...(cover ? { hasCover: true, blurHash: theirs.blurHash } : {}),
  });
  return { book: merged, gained, twoVersions, cover };
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Readings that the usual order leaves equal, always in the same order. */
const inOneOrder = (readings: readonly Reading[]) =>
  sortReadings([...readings].sort((a, b) => byText(b.toString(), a.toString())));
const inOrderAdded = (quotes: readonly Quote[]) =>
  [...quotes].sort((a, b) => byText(a.added, b.added) || byText(QUOTES.key(a), QUOTES.key(b)));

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

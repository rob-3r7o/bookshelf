// What a library says about its reader: a sign for each of its books, from -0.7 (less of this) to
// somewhat above 1 (more of this).
import { BookStatus } from '../../../core/constants/enums/book-status.ts';
import type { TitleLanguage } from '../../../model/discover/catalogue.ts';
import { splitAuthors, titleKey } from '../../../model/discover/text-key.ts';
import type { OwnBook, Reader } from '../contract.ts';
import type { Books } from './books.ts';
import { daysBetween } from './days.ts';
import { volumesIn } from './sets.ts';
import type { Tuning } from './tuning.ts';

export interface Sign {
  /** The number of the book in `Books`. */
  readonly id: number;
  /** The library's copy that says it; null for a book the reader is not interested in. */
  readonly own: OwnBook | null;
  readonly value: number;
}

/** Why a book is not suggested. */
export const OWN = 1;
export const TRASHED = 2;
export const HIDDEN = 4;
/** Perhaps the library has it under a title that the catalogue does not know. */
export const MAYBE_OWN = 8;

export interface Library {
  readonly reader: Reader;
  readonly signs: readonly Sign[];
  /** `OWN`, `TRASHED`, `HIDDEN` and `MAYBE_OWN` of every book, by its number; 0 for all others. */
  readonly taken: Uint8Array;
  /** The library's copy of a book, by its number; of several the one that is furthest read. */
  readonly copies: ReadonlyMap<number, OwnBook>;
  /** The numbers of a book of the library, by its id. */
  readonly numbers: ReadonlyMap<number, readonly number[]>;
  /** The volumes in a box set of the library, or the books in one of several, by its id. */
  readonly sets: ReadonlyMap<number, readonly number[]>;
  /** What a book of the library says on its own, by its id. */
  readonly values: ReadonlyMap<number, number>;
  /** Of every author: the sum of the signs, and whether the library has a book, or one begun. */
  readonly authorValue: Float32Array;
  readonly hasAuthor: Uint8Array;
  readonly begunAuthor: Uint8Array;
  /** The numbers of the authors of a book of the library, by its id. */
  readonly authors: ReadonlyMap<number, readonly number[]>;
}

export const isRated = (book: OwnBook): boolean => book.rating !== null && book.rating > 0;

/** `stars` between two whole numbers says something between what those say. */
function starsSay(stars: number, { stars: says }: Tuning): number {
  const place = Math.min(Math.max(stars - 2, 0), says.length - 1);
  const below = Math.min(Math.floor(place), says.length - 2);
  return says[below]! + (says[below + 1]! - says[below]!) * (place - below);
}

/** How a reader gives stars. */
export interface OwnScale {
  /** To be taken off their stars: a part of what they give more than others do. */
  offset: number;
  /** 1 when their stars tell books apart, towards 0 when all of them are the same. */
  worth: number;
}

/**
 * Four stars from somebody who gives nearly everything four stars say no more than that the book was
 * read. A few ratings do not tell yet how somebody gives stars.
 */
export function ownScaleOf(books: readonly OwnBook[], tuning: Tuning): OwnScale {
  const stars = books.filter(isRated).map(({ rating }) => rating! / 10);
  const sum = stars.reduce((all, each) => all + each, 0);
  const { usualStars, usualStarsWeight, usualSpread, usualSpreadWeight } = tuning;
  const average = (sum + usualStars * usualStarsWeight) / (stars.length + usualStarsWeight);
  const own = stars.length === 0 ? 0 : sum / stars.length;
  const spread =
    (stars.reduce((all, each) => all + (each - own) ** 2, 0) + usualSpread * usualSpreadWeight) /
    (stars.length + usualSpreadWeight);
  return {
    offset: (average - usualStars) * tuning.ownScale,
    worth: Math.min(1, Math.sqrt(spread) / tuning.fullSpread),
  };
}

export function signOf(
  book: OwnBook,
  { offset, worth }: OwnScale,
  today: string,
  tuning: Tuning,
): number {
  let value: number;
  if (book.favourite) value = tuning.stars.at(-1)!;
  else if (isRated(book))
    value = worth * starsSay(book.rating! / 10 - offset, tuning) + (1 - worth) * tuning.read;
  else if (book.status === BookStatus.read) value = tuning.read;
  else if (book.status === BookStatus.inProgress) value = tuning.reading;
  else if (book.status === BookStatus.forLater) value = tuning.later;
  else value = tuning.unfinished;
  if (book.status !== BookStatus.read || book.finished === null) return value;
  const age = Math.max(0, daysBetween(book.finished, today));
  return Number.isNaN(age) ? value : value * (1 + tuning.lately * 2 ** (-age / tuning.latelyDays));
}

/** Of several copies of a book, the one that is furthest read stands for it. */
const FURTHEST = [
  BookStatus.inProgress,
  BookStatus.read,
  BookStatus.unfinished,
  BookStatus.forLater,
];
const further = (a: OwnBook, b: OwnBook) =>
  FURTHEST.indexOf(a.status) - FURTHEST.indexOf(b.status) || a.id - b.id;

export function readLibrary(books: Books, reader: Reader, tuning: Tuning): Library {
  const taken = new Uint8Array(books.count);
  const numbers = new Map<number, readonly number[]>();
  const values = new Map<number, number>();
  const groups = new Map<number, OwnBook[]>();
  const sets = new Map<number, readonly number[]>();
  const scale = ownScaleOf(reader.books, tuning);
  /** With the entry that stands for all of the same book. */
  const mark = (id: number, why: number) => {
    taken[id]! |= why;
    if (id < books.known) taken[books.index.mainOf(id)]! |= why;
  };
  for (const own of reader.books) {
    const ids = books.find(own);
    numbers.set(own.id, ids);
    values.set(own.id, signOf(own, scale, reader.today, tuning));
    for (const id of ids) mark(id, OWN);
    const id = ids[0];
    if (id === undefined) continue;
    const group = groups.get(id);
    if (group === undefined) groups.set(id, [own]);
    else group.push(own);
  }
  for (const book of reader.trashed) for (const id of books.find(book)) mark(id, TRASHED);

  const signs: Sign[] = [];
  const copies = new Map<number, OwnBook>();
  for (const [id, group] of groups) {
    const copy = group.length === 1 ? group[0]! : [...group].sort(further)[0]!;
    for (const each of numbers.get(copy.id)!) copies.set(each, copy);
    copies.set(id, copy);
    // Stars say more than a list does; of several ratings, the average.
    const rated = group.filter((own) => own.favourite || isRated(own));
    const saying = rated.length > 0 ? rated : [copy];
    const value = saying.reduce((sum, own) => sum + values.get(own.id)!, 0) / saying.length;
    signs.push({ id, own: saying[0]!, value });
  }
  const authorsOf = authorsByName(books, groups);
  for (const own of reader.books) {
    const id = numbers.get(own.id)![0];
    const version = id === undefined ? null : books.versionAt(id);
    // Two books in one are both of them, and an illustrated edition is the book.
    const volumes = version?.whole ? version.of : volumesIn(books, own, id, authorsOf(own.author));
    if (volumes.length === 0) continue;
    sets.set(own.id, volumes);
    // The set speaks through its first volume, unless it is known itself or the library has that too.
    if (id === undefined && taken[volumes[0]!] === 0)
      signs.push({ id: volumes[0]!, own, value: values.get(own.id)! });
    for (const id of volumes) {
      mark(id, OWN);
      if (!copies.has(id)) copies.set(id, own);
    }
  }
  for (const hidden of reader.hidden) {
    const byKey = books.byKey(hidden.key);
    // A book of another country's chart is known by its name only.
    const ids = byKey >= 0 ? [byKey] : books.find({ ...hidden, olid: null });
    for (const id of ids) {
      if (taken[id] === 0) signs.push({ id, own: null, value: tuning.hidden });
      mark(id, HIDDEN);
    }
  }

  const authorValue = new Float32Array(books.people.count);
  const hasAuthor = new Uint8Array(books.people.count);
  const begunAuthor = new Uint8Array(books.people.count);
  const authors = new Map<number, readonly number[]>();
  for (const own of reader.books) {
    const found = authorsOf(own.author);
    authors.set(own.id, found);
    for (const author of found) {
      hasAuthor[author] = 1;
      if (own.status !== BookStatus.forLater) begunAuthor[author] = 1;
    }
  }
  // Without an author a title may be that of several books: none of them is suggested.
  for (const own of reader.books)
    if (own.author.trim() === '' && numbers.get(own.id)!.length === 0)
      for (const id of books.index.finder.called(titleKey(own.title))) taken[id]! |= MAYBE_OWN;
  markMaybeOwn(books, reader, taken, (own) =>
    numbers.get(own.id)!.length > 0 || sets.has(own.id) ? [] : authors.get(own.id)!,
  );
  for (const { id, value } of signs)
    for (const author of books.authorsAt(id)) authorValue[author]! += value;
  for (const own of reader.books)
    if (numbers.get(own.id)!.length === 0 && !sets.has(own.id))
      for (const author of authors.get(own.id)!) authorValue[author]! += values.get(own.id)!;
  return {
    reader,
    signs,
    taken,
    copies,
    numbers,
    sets,
    values,
    authorValue,
    hasAuthor,
    begunAuthor,
    authors,
  };
}

/**
 * The numbers of the authors the library names. A name that only a book tells, such as "Fëdor
 * Dostoevskij" next to the title of one the catalogue knows, is known for the others too.
 */
function authorsByName(
  books: Books,
  groups: ReadonlyMap<number, readonly OwnBook[]>,
): (author: string) => readonly number[] {
  const names = new Map<string, readonly number[]>();
  for (const [id, group] of groups)
    for (const { author } of group) {
      // Only a name that is not known itself, and only when it is clear whose it is: "Terry
      // Pratchett" next to "Good Omens" is not Neil Gaiman too, and no name at all is nobody.
      const authors = books.authorsAt(id);
      if (names.has(author) || books.people.find(author).length > 0) continue;
      if (splitAuthors(author).length === authors.length) names.set(author, authors);
    }
  return (author) => {
    let found = names.get(author);
    if (found === undefined) names.set(author, (found = books.people.find(author)));
    return found;
  };
}

/**
 * "Il piccolo principe" is not found when the catalogue has no Italian title of "The Little Prince".
 * So for every book of an author that is not found, the most read book of theirs without a title in
 * the app's language is not suggested: that is the one it is likely to be.
 */
function markMaybeOwn(
  books: Books,
  { books: owned, language }: Reader,
  taken: Uint8Array,
  authorsOfUnknown: (own: OwnBook) => readonly number[],
): void {
  const spoken = language.toLowerCase().split('-')[0]!;
  if (spoken === 'en') return;
  const unknown = new Map<number, number>();
  for (const own of owned)
    for (const author of authorsOfUnknown(own)) unknown.set(author, (unknown.get(author) ?? 0) + 1);
  if (unknown.size === 0) return;
  const titles = books.index.data.titles[spoken as TitleLanguage];
  // The most read come first.
  for (let id = 0; id < books.known; id++) {
    if (taken[id] !== 0 || titles?.[id] !== undefined) continue;
    for (const author of books.authorsAt(id)) {
      const left = unknown.get(author) ?? 0;
      if (left === 0) continue;
      unknown.set(author, left - 1);
      taken[id]! |= MAYBE_OWN;
      break;
    }
  }
}

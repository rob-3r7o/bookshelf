// What a library says about its reader: a sign for each of its books, from -0.7 (less of this) to
// somewhat above 1 (more of this).
import { BookStatus } from '../../../core/constants/enums/book-status.ts';
import type { OwnBook, Reader } from '../contract.ts';
import type { Books } from './books.ts';
import { daysBetween } from './days.ts';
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

export interface Library {
  readonly reader: Reader;
  readonly signs: readonly Sign[];
  /** `OWN`, `TRASHED` and `HIDDEN` of every book, by its number; 0 for all others. */
  readonly taken: Uint8Array;
  /** The library's copy of a book, by its number; of several the one that is furthest read. */
  readonly copies: ReadonlyMap<number, OwnBook>;
  /** The numbers of a book of the library, by its id. */
  readonly numbers: ReadonlyMap<number, readonly number[]>;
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

/**
 * Four stars from somebody who gives nearly everything four stars say no more than that the book was
 * read. So a part of the difference between the reader's average and the usual one is taken off;
 * a few ratings do not make an average yet.
 */
export function ownScaleOf(books: readonly OwnBook[], tuning: Tuning): number {
  let [sum, count] = [0, 0];
  for (const book of books)
    if (isRated(book)) {
      sum += book.rating! / 10;
      count++;
    }
  const { usualStars, usualStarsWeight, ownScale } = tuning;
  const average = (sum + usualStars * usualStarsWeight) / (count + usualStarsWeight);
  return (average - usualStars) * ownScale;
}

/** `offset` as `ownScaleOf` gives it. */
export function signOf(book: OwnBook, offset: number, today: string, tuning: Tuning): number {
  let value: number;
  if (book.favourite) value = tuning.stars.at(-1)!;
  else if (isRated(book)) value = starsSay(book.rating! / 10 - offset, tuning);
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
  const offset = ownScaleOf(reader.books, tuning);
  for (const own of reader.books) {
    const ids = books.find(own);
    numbers.set(own.id, ids);
    values.set(own.id, signOf(own, offset, reader.today, tuning));
    for (const id of ids) taken[id]! |= OWN;
    const id = ids[0];
    if (id === undefined) continue;
    const group = groups.get(id);
    if (group === undefined) groups.set(id, [own]);
    else group.push(own);
  }
  for (const book of reader.trashed) for (const id of books.find(book)) taken[id]! |= TRASHED;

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
  for (const hidden of reader.hidden) {
    const byKey = books.byKey(hidden.key);
    // A book of another country's chart is known by its name only.
    const ids = byKey >= 0 ? [byKey] : books.find({ ...hidden, olid: null });
    for (const id of ids) {
      if (taken[id] === 0) signs.push({ id, own: null, value: tuning.hidden });
      taken[id]! |= HIDDEN;
    }
  }

  const authorValue = new Float32Array(books.people.count);
  const hasAuthor = new Uint8Array(books.people.count);
  const begunAuthor = new Uint8Array(books.people.count);
  const authors = new Map<number, readonly number[]>();
  // Names that only a book the catalogue knows could tell: "Fëdor Dostoevskij" next to a title.
  const names = new Map<string, readonly number[]>();
  for (const [id, group] of groups)
    for (const own of group) names.set(own.author, books.authorsAt(id));
  for (const own of reader.books) {
    let found = names.get(own.author);
    if (found === undefined) names.set(own.author, (found = books.people.find(own.author)));
    authors.set(own.id, found);
    for (const author of found) {
      hasAuthor[author] = 1;
      if (own.status !== BookStatus.forLater) begunAuthor[author] = 1;
    }
  }
  for (const { id, value } of signs)
    for (const author of books.authorsAt(id)) authorValue[author]! += value;
  for (const own of reader.books)
    if (numbers.get(own.id)!.length === 0)
      for (const author of authors.get(own.id)!) authorValue[author]! += values.get(own.id)!;
  return {
    reader,
    signs,
    taken,
    copies,
    numbers,
    values,
    authorValue,
    hasAuthor,
    begunAuthor,
    authors,
  };
}

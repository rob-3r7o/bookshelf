// "Readers who liked this also liked": learned from the public ratings. No Dart counterpart.
import type { Ratings } from './goodbooks.ts';

/** From how many stars on a reader has liked a book. */
const LIKED = 4;
/** Pairs that few readers share count less: with this many, half. */
export const SHRINKAGE = 30;
/**
 * How far bestsellers are held back: everybody has read them, so they say little about taste. 0.5
 * is the plain cosine, with which a reader of crime novels gets Harry Potter.
 */
export const DAMPING = 0.7;

/** The books each reader liked and the readers who liked each book, as two lists of lists. */
export interface Likes {
  /** Books are numbered from 0 to `books` - 1. */
  books: number;
  /** How many readers liked each book. */
  count: Int32Array;
  /** The readers of a book: `readers` from `readersFrom[book]` to `readersFrom[book + 1]`. */
  readersFrom: Int32Array;
  readers: Int32Array;
  /** The books of a reader: `liked` from `likedFrom[reader]` to `likedFrom[reader + 1]`. */
  likedFrom: Int32Array;
  liked: Int32Array;
}

/** Places of the items of each group, from the group of every item. */
function grouped(group: Int32Array, item: Int32Array, groups: number, count: number) {
  const from = new Int32Array(groups + 1);
  for (let at = 0; at < count; at++) from[group[at]! + 1]!++;
  for (let at = 0; at < groups; at++) from[at + 1]! += from[at]!;
  const next = from.slice();
  const items = new Int32Array(count);
  for (let at = 0; at < count; at++) items[next[group[at]!]!++] = item[at]!;
  return { from, items };
}

/**
 * `placeOf` gives the place of a rated book in the catalogue, or -1 for one that is not in it.
 * Several rated books may have the same place: they are the same work.
 */
export function likesOf(
  ratings: Ratings,
  books: number,
  placeOf: (book: number) => number,
  leftOut: (reader: number) => boolean = () => false,
): Likes {
  const all = ratings.reader.length;
  const [reader, book] = [new Int32Array(all), new Int32Array(all)];
  let count = 0;
  let readers = 0;
  for (let at = 0; at < all; at++) {
    if (ratings.stars[at]! < LIKED) continue;
    const place = placeOf(ratings.book[at]!);
    const who = ratings.reader[at]!;
    if (place < 0 || leftOut(who)) continue;
    reader[count] = who;
    book[count++] = place;
    readers = Math.max(readers, who + 1);
  }
  const byReader = grouped(reader, book, readers, count);
  const byBook = grouped(book, reader, books, count);
  return {
    books,
    count: Int32Array.from({ length: books }, (_, at) => byBook.from[at + 1]! - byBook.from[at]!),
    readersFrom: byBook.from,
    readers: byBook.items,
    likedFrom: byReader.from,
    liked: byReader.items,
  };
}

/**
 * How much more the readers of `book` like every other book than all readers do: 0 for a book that
 * none of them has read. `into` is used again for every book.
 */
export function alsoLiked(
  likes: Likes,
  book: number,
  into: Float64Array,
  { shrinkage = SHRINKAGE, damping = DAMPING } = {},
): void {
  into.fill(0);
  const { readersFrom, readers, likedFrom, liked, count } = likes;
  for (let r = readersFrom[book]!; r < readersFrom[book + 1]!; r++) {
    const reader = readers[r]!;
    for (let at = likedFrom[reader]!; at < likedFrom[reader + 1]!; at++) into[liked[at]!]!++;
  }
  into[book] = 0;
  const own = count[book]!;
  for (let other = 0; other < into.length; other++) {
    const both = into[other]!;
    if (both > 0)
      into[other] = ((both / (both + shrinkage)) * both) / Math.pow(own * count[other]!, damping);
  }
}

/** The places with the highest scores, the highest first; none that has 0. */
export function strongest(scores: Float64Array, most: number): number[] {
  // The best so far, the weakest of them last.
  const best: number[] = [];
  let least = 0;
  for (let at = 0; at < scores.length; at++) {
    const score = scores[at]!;
    if (!(score > least)) continue;
    let to = best.length < most ? best.length : most - 1;
    while (to > 0 && scores[best[to - 1]!]! < score) {
      best[to] = best[to - 1]!;
      to--;
    }
    best[to] = at;
    if (best.length === most) least = scores[best[most - 1]!]!;
  }
  return best;
}

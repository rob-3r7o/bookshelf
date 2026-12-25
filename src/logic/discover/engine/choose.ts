// Chooses from the best books so that they are not all by one author or for one reason.
import type { Reason } from '../contract.ts';

/** The limits hold in every so many books. */
export const BLOCK = 20;
const PER_AUTHOR = 2;
const PER_REASON = 3;

export interface Choice {
  readonly id: number;
  readonly reason: Reason | null;
}

/** One of the true reasons for a book, with how much it weighs. */
export interface Ground {
  readonly reason: Reason;
  /** The same for the same reason: a book, a genre. */
  readonly key: string;
  readonly weight: number;
}

export interface ChooseOptions {
  count: number;
  authorsAt: (id: number) => readonly number[];
  /** The strongest first. */
  groundsFor: (id: number) => readonly Ground[];
  /** The genres of a book (bit mask) that must not become too many among those that are only popular. */
  mixedGenres?: (id: number) => number;
  /** Kinds of reasons that any number of books may have. */
  unlimited?: readonly Reason['kind'][];
}

/** Of the books that are only popular, so many in a block may share a genre. */
const PER_POPULAR_GENRE = 5;
/** The authors a reader likes have a shelf of their own: here others are to be found. */
const BY_LIKED_AUTHORS = 6;
/** Another reason stands for the strongest when it weighs almost as much. */
const ALMOST = 0.7;
/** So far down the list a book is looked for that keeps all limits; then some are given up. */
const REACH = 12 * BLOCK;

/**
 * How strict the limits are. When too few books are left, more for the same genre, or for no better
 * reason than that many read them, are better than none; then more popular ones of one genre.
 */
const ALL = 0;
const MORE_POPULAR = 1;
const ANY_GENRE = 2;

/** The numbers of the books that pass, the highest score first; of the same score the lowest number. */
export function* bestFirst(
  score: Float32Array,
  passes: (id: number) => boolean,
): Generator<number, void> {
  const heap: number[] = [];
  for (let id = 0; id < score.length; id++) if (score[id]! > 0 && passes(id)) heap.push(id);
  const before = (a: number, b: number) =>
    score[a]! > score[b]! || (score[a] === score[b] && a < b);
  const sink = (from: number) => {
    const id = heap[from]!;
    let at = from;
    for (;;) {
      let child = 2 * at + 1;
      if (child >= heap.length) break;
      if (child + 1 < heap.length && before(heap[child + 1]!, heap[child]!)) child++;
      if (!before(heap[child]!, id)) break;
      heap[at] = heap[child]!;
      at = child;
    }
    heap[at] = id;
  };
  for (let at = (heap.length >> 1) - 1; at >= 0; at--) sink(at);
  while (heap.length > 0) {
    const best = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      sink(0);
    }
    yield best;
  }
}

export function choose(ranked: Iterable<number>, options: ChooseOptions): Choice[] {
  const { count, authorsAt, groundsFor, mixedGenres, unlimited = [] } = options;
  const chosen: Choice[] = [];
  const stream = ranked[Symbol.iterator]();
  /** Those that a limit held back: they come first in the next block. */
  let waiting: number[] = [];
  while (chosen.length < count) {
    const authors = new Map<number, number>();
    const reasons = new Map<string, number>();
    const genres = new Map<number, number>();
    let byLikedAuthors = 0;
    const end = Math.min(count, chosen.length + BLOCK);
    const begin = chosen.length;

    const take = (id: number, limits: number): boolean => {
      const names = authorsAt(id);
      if (names.some((author) => (authors.get(author) ?? 0) >= PER_AUTHOR)) return false;
      const grounds = groundsFor(id);
      const isFree = ({ key, reason: { kind } }: Ground) => {
        if (unlimited.includes(kind)) return true;
        if (limits > ALL && (kind === 'popular' || kind === 'genre')) return true;
        if (kind === 'author' && byLikedAuthors >= BY_LIKED_AUTHORS) return false;
        return (reasons.get(key) ?? 0) < PER_REASON;
      };
      const ground = grounds.find(
        (each) => each.weight >= ALMOST * grounds[0]!.weight && isFree(each),
      );
      if (ground === undefined && (grounds.length > 0 || limits === ALL)) return false;
      const isOnlyPopular = ground === undefined || ground.reason.kind === 'popular';
      const mask = isOnlyPopular ? (mixedGenres?.(id) ?? 0) : 0;
      if (limits < ANY_GENRE)
        for (let bit = 0; bit < 32; bit++)
          if (mask & (1 << bit) && (genres.get(bit) ?? 0) >= PER_POPULAR_GENRE) return false;
      for (let bit = 0; bit < 32; bit++)
        if (mask & (1 << bit)) genres.set(bit, (genres.get(bit) ?? 0) + 1);
      for (const author of names) authors.set(author, (authors.get(author) ?? 0) + 1);
      if (ground !== undefined) reasons.set(ground.key, (reasons.get(ground.key) ?? 0) + 1);
      if (ground?.reason.kind === 'author') byLikedAuthors++;
      chosen.push({ id, reason: ground?.reason ?? null });
      return true;
    };
    /** Takes from those held back; the others go on waiting. */
    const takeWaiting = (limits: number) => {
      waiting = waiting.filter((id) => chosen.length >= end || !take(id, limits));
    };
    /** Takes from the list, as far as `reach` books further down. */
    const takeNext = (limits: number, reach: number) => {
      for (let looked = 0; looked < reach && chosen.length < end; looked++) {
        const next = stream.next();
        if (next.done) return;
        if (!take(next.value, limits)) waiting.push(next.value);
      }
    };

    takeWaiting(ALL);
    takeNext(ALL, REACH);
    takeWaiting(MORE_POPULAR);
    takeWaiting(ANY_GENRE);
    takeNext(ANY_GENRE, Infinity);
    if (chosen.length === begin) break;
  }
  return chosen;
}

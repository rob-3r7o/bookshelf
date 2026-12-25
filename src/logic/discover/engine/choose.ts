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
  /** Whether books for the same genre are limited too. */
  limitGenres?: boolean;
}

/** Of the books that are only popular, so many in a block may share a genre. */
const PER_POPULAR_GENRE = 5;
/** Another reason stands for the strongest when it weighs almost as much. */
const ALMOST = 0.7;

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
  const { count, authorsAt, groundsFor, mixedGenres, limitGenres = true } = options;
  const chosen: Choice[] = [];
  const stream = ranked[Symbol.iterator]();
  /** Those that a limit held back: they come first in the next block. */
  let waiting: number[] = [];
  while (chosen.length < count) {
    const authors = new Map<number, number>();
    const reasons = new Map<string, number>();
    const genres = new Map<number, number>();
    const end = Math.min(count, chosen.length + BLOCK);
    const begin = chosen.length;

    const take = (id: number, strict: boolean): boolean => {
      const names = authorsAt(id);
      if (names.some((author) => (authors.get(author) ?? 0) >= PER_AUTHOR)) return false;
      const grounds = groundsFor(id);
      const free = grounds.find(
        ({ key, reason, weight }) =>
          weight >= ALMOST * grounds[0]!.weight &&
          (reason.kind === 'popular' ||
            (reason.kind === 'genre' && !(strict && limitGenres)) ||
            (reasons.get(key) ?? 0) < PER_REASON),
      );
      if (free === undefined && grounds.length > 0) return false;
      const mask = free?.reason.kind === 'popular' ? (mixedGenres?.(id) ?? 0) : 0;
      if (strict)
        for (let bit = 0; bit < 32; bit++)
          if (mask & (1 << bit) && (genres.get(bit) ?? 0) >= PER_POPULAR_GENRE) return false;
      for (let bit = 0; bit < 32; bit++)
        if (mask & (1 << bit)) genres.set(bit, (genres.get(bit) ?? 0) + 1);
      for (const author of names) authors.set(author, (authors.get(author) ?? 0) + 1);
      if (free !== undefined) reasons.set(free.key, (reasons.get(free.key) ?? 0) + 1);
      chosen.push({ id, reason: free?.reason ?? null });
      return true;
    };

    const held: number[] = [];
    for (const id of waiting) if (chosen.length >= end || !take(id, true)) held.push(id);
    while (chosen.length < end) {
      const next = stream.next();
      if (next.done) break;
      if (!take(next.value, true)) held.push(next.value);
    }
    waiting = held;
    // Too few are left for all the limits: more for the same genre are better than none.
    if (chosen.length < end)
      waiting = waiting.filter((id) => chosen.length >= end || !take(id, false));
    if (chosen.length === begin) break;
  }
  return chosen;
}

// node scripts/discover/evaluate.ts <folder> [--readers 1200] [--sizes 3,10,50] [--tuning '{"daily":0}']
//
// How good the suggestions are, measured with readers who were left out of the learning: the real
// engine sees a few of the books a reader has rated and suggests 20; then it is counted how many of
// those the reader rated with 4 or 5 stars (hits) and with 1 or 2 (misses). Most of the books a
// reader would like were never rated, so the numbers only compare one way with another.
//
// The folder has `v1/books.json`, a catalogue learned without these readers, and `readers.json`:
// [{ "ratings": [[work, stars], …], "later": [work, …] }, …].
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BookStatus } from '../../src/core/constants/enums/book-status.ts';
import type { DiscoverFilters, OwnBook, Reader } from '../../src/logic/discover/contract.ts';
import { createEngine } from '../../src/logic/discover/engine.ts';
import { TUNING, type Tuning } from '../../src/logic/discover/engine/tuning.ts';
import { parseCatalogue } from '../../src/model/discover/catalogue.ts';
import { authorsOf } from '../../src/model/discover/finder.ts';

interface TestReader {
  ratings: [number, number][];
  later: number[];
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    readers: { type: 'string', default: '1200' },
    sizes: { type: 'string', default: '3,10,50' },
    tuning: { type: 'string', default: '{}' },
  },
});
const folder = positionals[0]!;
const bytes = readFileSync(`${folder}/v1/books.json`);
const catalogue = parseCatalogue(bytes.toString('utf8'))!;
const readers = JSON.parse(readFileSync(`${folder}/readers.json`, 'utf8')) as TestReader[];
const place = new Map(catalogue.work.map((work, at) => [work, at]));
const tuning: Tuning = { ...TUNING, ...(JSON.parse(values.tuning) as Partial<Tuning>) };

const engine = createEngine(tuning);
if (!engine.load({ kind: 'catalogue' }, new Uint8Array(bytes))) throw new Error('No catalogue');

const EVERYTHING: DiscoverFilters = { genres: [], length: null, years: null, newAuthors: false };
const SHOWN = 20;

/** The same numbers in every run. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function shuffled<T>(list: readonly T[], next: () => number): T[] {
  const all = [...list];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  return all;
}

const ownBook = (id: number, work: number, changes: Partial<OwnBook>): OwnBook => ({
  id,
  title: catalogue.title[place.get(work)!]!,
  author: authorsOf(catalogue, place.get(work)!),
  olid: `OL${work}W`,
  status: BookStatus.read,
  rating: null,
  favourite: false,
  pages: null,
  year: null,
  series: null,
  seriesNumber: null,
  finished: null,
  ...changes,
});

const readerOf = (books: OwnBook[]): Reader => ({
  books,
  trashed: [],
  hidden: [],
  language: 'en-US',
  today: '2026-12-25',
});

interface Count {
  readers: number;
  hits: number;
  misses: number;
  known: number;
  popular: number;
  books: Set<string>;
  reasons: Map<string, number>;
  ms: number;
}

const ways: Record<string, (seen: [number, number][], later: number[]) => OwnBook[]> = {
  'with stars': (seen) =>
    seen.map(([work, stars], i) => ownBook(i + 1, work, { rating: stars * 10 })),
  'read, without stars': (seen) => seen.map(([work], i) => ownBook(i + 1, work, {})),
  'only a list for later': (_, later) =>
    later.map((work, i) => ownBook(i + 1, work, { status: BookStatus.forLater })),
};

for (const size of values.sizes.split(',').map(Number)) {
  const counts = new Map<string, Count>();
  readers.slice(0, Number(values.readers)).forEach((reader, number) => {
    const next = random(number + 1);
    const ratings = reader.ratings.filter(([work]) => place.has(work));
    if (ratings.length < size + 30) return;
    const mixed = shuffled(ratings, next);
    const seen = mixed.slice(0, size);
    const hidden = new Map(mixed.slice(size).map(([work, stars]) => [`OL${work}W`, stars]));
    if (!seen.some(([, stars]) => stars >= 4)) return;
    const rated = new Set(ratings.map(([work]) => work));
    const later = shuffled(
      reader.later.filter((work) => place.has(work) && !rated.has(work)),
      next,
    ).slice(0, size);
    for (const [way, library] of Object.entries(ways)) {
      const own = library(seen, later);
      if (own.length < Math.min(3, size)) continue;
      const started = performance.now();
      engine.setReader(readerOf(own));
      const { books } = engine.shelf('foryou', EVERYTHING, SHOWN);
      const ms = performance.now() - started;
      let count = counts.get(way);
      if (count === undefined)
        counts.set(
          way,
          (count = {
            readers: 0,
            hits: 0,
            misses: 0,
            known: 0,
            popular: 0,
            books: new Set(),
            reasons: new Map(),
            ms: 0,
          }),
        );
      count.readers++;
      count.ms += ms;
      for (const book of books) {
        const stars = hidden.get(book.key);
        if (stars !== undefined) count.known++;
        if (stars !== undefined && stars >= 4) count.hits++;
        if (stars !== undefined && stars <= 2) count.misses++;
        count.popular += catalogue.readers[place.get(Number(book.key.slice(2, -1)))!]!;
        count.books.add(book.key);
        const kind = book.reason?.kind ?? 'none';
        count.reasons.set(kind, (count.reasons.get(kind) ?? 0) + 1);
      }
    }
  });
  console.log(`${size} books of each reader seen`);
  for (const [way, count] of counts) {
    const each = (n: number) => (n / count.readers).toFixed(2);
    const reasons = [...count.reasons].sort((a, b) => b[1] - a[1]);
    console.log(
      `  ${way.padEnd(22)} ${String(count.readers).padStart(5)} readers  hits ${each(count.hits)}  misses ${each(count.misses)}` +
        `  readers of a suggestion ${(count.popular / count.readers / SHOWN).toFixed(0)} of 99  different books ${count.books.size}` +
        `  ${each(count.ms)} ms  ${reasons.map(([kind, n]) => `${kind} ${each(n)}`).join(', ')}`,
    );
  }
}

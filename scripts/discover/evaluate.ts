// node scripts/discover/evaluate.ts <folder> [--readers 600] [--from 0] [--sizes 3,10,50] [--tuning '{"daily":0}']
//
// How good the suggestions are, measured with readers who were left out of the learning: the real
// engine sees a few of the books a reader has rated and suggests 20; then it is counted how many of
// those the reader rated with 4 or 5 stars (hits) and with 1 or 2 (misses). Hits "beyond" are those
// that are not among the 500 most read books: to find one of them is worth more. Most of the books a
// reader would like were never rated, so the numbers only compare one way with another:
//
// - "for you": the shelf as the page shows it. Its rules cost hits on purpose: a later volume of a
//   series would nearly always be one.
// - "next volumes": the first ten of that shelf.
// - "most read": the most read books under the same rules, whoever the reader is.
// - "score alone": the best 20 by their score with no rule but two of an author, as in
//   plans/recommendations.md.
//
// The folder has `v1/books.json`, a catalogue learned without these readers, and `readers.json`:
// [{ "ratings": [[work, stars], …], "later": [work, …] }, …]; `later` may be missing.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BookStatus } from '../../src/core/constants/enums/book-status.ts';
import type { DiscoverFilters, OwnBook, Reader } from '../../src/logic/discover/contract.ts';
import { createEngine } from '../../src/logic/discover/engine.ts';
import { indexCatalogue, joinBooks } from '../../src/logic/discover/engine/books.ts';
import { bestFirst } from '../../src/logic/discover/engine/choose.ts';
import { readLibrary } from '../../src/logic/discover/engine/library.ts';
import { tasteOf } from '../../src/logic/discover/engine/taste.ts';
import { TUNING, type Tuning } from '../../src/logic/discover/engine/tuning.ts';
import { parseCatalogue } from '../../src/model/discover/catalogue.ts';
import { authorsOf } from '../../src/model/discover/finder.ts';

interface TestReader {
  ratings: [number, number][];
  later?: number[];
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    readers: { type: 'string', default: '600' },
    /** To leave out the readers that the numbers were tuned with. */
    from: { type: 'string', default: '0' },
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
const books = joinBooks(indexCatalogue(catalogue, tuning.back), null);

const EVERYTHING: DiscoverFilters = { genres: [], length: null, years: null, newAuthors: false };
const SHOWN = 20;
/** The first books of the catalogue are the most read. */
const WELL_KNOWN = 500;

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

const readerOf = (own: OwnBook[]): Reader => ({
  books: own,
  trashed: [],
  hidden: [],
  language: 'en-US',
  today: '2026-12-25',
});

const placeOf = (key: string) => place.get(Number(key.slice(2, -1)))!;

/** The places of the best by their score alone, two of an author. */
function byScoreAlone(reader: Reader): number[] {
  const library = readLibrary(books, reader, tuning);
  const { score } = tasteOf(books, library, { ...tuning, daily: 0 });
  const authors = new Map<number, number>();
  const best: number[] = [];
  for (const id of bestFirst(score, (each) => library.taken[each] === 0)) {
    const author = books.authorsAt(id)[0]!;
    if ((authors.get(author) ?? 0) >= 2) continue;
    authors.set(author, (authors.get(author) ?? 0) + 1);
    if (best.push(id) === SHOWN) break;
  }
  return best;
}

class Count {
  hits = 0;
  beyond = 0;
  misses = 0;
  shown = 0;
  /** Sum of 0 to 99, how much each suggestion is read. */
  readers = 0;
  readonly different = new Set<number>();

  add(places: readonly number[], stars: ReadonlyMap<number, number>) {
    for (const at of places) {
      const given = stars.get(at);
      if (given !== undefined && given >= 4) {
        this.hits++;
        if (at >= WELL_KNOWN) this.beyond++;
      }
      if (given !== undefined && given <= 2) this.misses++;
      this.shown++;
      this.readers += catalogue.readers[at]!;
      this.different.add(at);
    }
  }
}

const ways: Record<string, (seen: [number, number][], later: number[]) => OwnBook[]> = {
  'with stars': (seen) =>
    seen.map(([work, stars], i) => ownBook(i + 1, work, { rating: stars * 10 })),
  'read, without stars': (seen) => seen.map(([work], i) => ownBook(i + 1, work, {})),
  'only a list for later': (_, later) =>
    later.map((work, i) => ownBook(i + 1, work, { status: BookStatus.forLater })),
};

for (const size of values.sizes.split(',').map(Number)) {
  const results = new Map<
    string,
    { readers: number; ms: number; counts: Map<string, Count>; reasons: Map<string, number> }
  >();
  const from = Number(values.from);
  readers.slice(from, from + Number(values.readers)).forEach((reader, i) => {
    const next = random(from + i + 1);
    const ratings = reader.ratings.filter(([work]) => place.has(work));
    if (ratings.length < size + 30) return;
    const mixed = shuffled(ratings, next);
    const seen = mixed.slice(0, size);
    if (!seen.some(([, stars]) => stars >= 4)) return;
    const hidden = new Map(mixed.slice(size).map(([work, stars]) => [place.get(work)!, stars]));
    const rated = new Set(ratings.map(([work]) => work));
    const later = shuffled(
      (reader.later ?? []).filter((work) => place.has(work) && !rated.has(work)),
      next,
    ).slice(0, size);
    for (const [way, library] of Object.entries(ways)) {
      const own = library(seen, later);
      if (own.length < Math.min(3, size)) continue;
      let result = results.get(way);
      if (result === undefined)
        results.set(way, (result = { readers: 0, ms: 0, counts: new Map(), reasons: new Map() }));
      const { counts, reasons } = result;
      const count = (name: string, places: readonly number[]) => {
        if (!counts.has(name)) counts.set(name, new Count());
        counts.get(name)!.add(places, hidden);
      };
      const started = performance.now();
      engine.setReader(readerOf(own));
      const forYou = engine.shelf('foryou', EVERYTHING, SHOWN).books;
      result.ms += performance.now() - started;
      result.readers++;
      for (const { reason } of forYou) {
        const kind = reason?.kind ?? 'none';
        reasons.set(kind, (reasons.get(kind) ?? 0) + 1);
      }
      const shelf = (id: 'series' | 'popular', limit: number) =>
        engine.shelf(id, EVERYTHING, limit).books.map(({ key }) => placeOf(key));
      count(
        'for you',
        forYou.map(({ key }) => placeOf(key)),
      );
      count('next volumes', shelf('series', 10));
      count('most read', shelf('popular', SHOWN));
      count('score alone', byScoreAlone(readerOf(own)));
    }
  });
  for (const [way, result] of results) {
    const each = (n: number) => (n / result.readers).toFixed(2);
    const reasons = [...result.reasons].sort((a, b) => b[1] - a[1]);
    console.log(
      `${size} books seen, ${way} (${result.readers} readers, ${each(result.ms)} ms each)\n` +
        `  reasons: ${reasons.map(([kind, n]) => `${kind} ${each(n)}`).join(', ')}`,
    );
    for (const [name, count] of result.counts)
      console.log(
        `  ${name.padEnd(13)} hits ${each(count.hits)}  beyond ${each(count.beyond)}  misses ${each(count.misses)}  of ${each(count.shown).padStart(5)}` +
          `  read by ${(count.readers / Math.max(1, count.shown)).toFixed(0)} of 99  ${count.different.size} different`,
      );
  }
}

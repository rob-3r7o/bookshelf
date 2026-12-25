// How well every book fits the reader, and why.
import { GENRES, type Genre } from '../../../model/discover/genres.ts';
import type { Books } from './books.ts';
import { chance, seedOf } from './days.ts';
import type { Library, Sign } from './library.ts';
import type { Tuning } from './tuning.ts';

/** What speaks for a book, compared with an average one: nearly every book is read by many. */
export interface Parts {
  linked: number;
  author: number;
  genre: number;
  readers: number;
}

export interface Taste {
  /** The score of every book today, by its number. */
  readonly score: Float32Array;
  partsOf(id: number): Parts;
  /** The signs that lead to a book, the strongest first, with what each adds to its score. */
  signsFor(id: number): { sign: Sign; adds: number }[];
  /** How much the reader likes each genre: 0 is as much as everybody. */
  readonly genres: Float32Array;
  /** 0 when nothing is known about the reader, towards 1 the more there is. */
  readonly certainty: number;
}

/** The average of the highest values, as the measure for all of them. */
function heightOf(values: Float32Array, count = 10): number {
  const best = new Float32Array(count);
  let filled = 0;
  for (const value of values) {
    if (value <= 0 || (filled === count && value <= best[count - 1]!)) continue;
    let at = filled < count ? filled++ : count - 1;
    for (; at > 0 && best[at - 1]! < value; at--) best[at] = best[at - 1]!;
    best[at] = value;
  }
  return filled === 0 ? 0 : best.reduce((sum, value) => sum + value, 0) / filled;
}

/**
 * How much more of a genre the reader has than the catalogue, as a logarithm: books of the usual
 * mix are added to theirs, so that a few books do not yet make a taste.
 */
function genresLiked(books: Books, signs: readonly Sign[], tuning: Tuning): Float32Array {
  const usual = new Float32Array(GENRES.length);
  let all = 0;
  for (let id = 0; id < books.known; id++) {
    const mask = books.genres[id]!;
    if (mask === 0) continue;
    all++;
    for (let bit = 0; bit < usual.length; bit++) if (mask & (1 << bit)) usual[bit]!++;
  }
  const liked = new Float32Array(GENRES.length);
  let sum = 0;
  for (const { id, value } of signs) {
    const mask = books.genres[id]!;
    if (mask === 0) continue;
    sum += Math.max(0, value);
    for (let bit = 0; bit < liked.length; bit++) if (mask & (1 << bit)) liked[bit]! += value;
  }
  return usual.map((count, bit) => {
    const share = (count + 1) / (all + 2);
    const own =
      (Math.max(0, liked[bit]!) + tuning.usualGenres * share) / (sum + tuning.usualGenres);
    return Math.log(own / share);
  });
}

/** Several volumes of a series say one thing, so each of them says less. */
function withSeriesAsOne(books: Books, signs: readonly Sign[], tuning: Tuning): Sign[] {
  const { seriesOf } = books.index;
  const counts = new Map<number, number>();
  const ofSign = ({ id }: Sign) => (id < books.known ? seriesOf[id]! : -1);
  for (const sign of signs) {
    const series = ofSign(sign);
    if (series >= 0) counts.set(series, (counts.get(series) ?? 0) + 1);
  }
  return signs.map((sign) => {
    const count = counts.get(ofSign(sign)) ?? 1;
    return count === 1 ? sign : { ...sign, value: sign.value / count ** tuning.sameSeries };
  });
}

export function tasteOf(books: Books, library: Library, tuning: Tuning): Taste {
  const { links } = books.index;
  const signs = withSeriesAsOne(books, library.signs, tuning);
  const linked = new Float32Array(books.count);
  let evidence = 0;
  for (const { id, value } of signs) {
    evidence += value > 0 ? value : -value * tuning.against;
    if (id >= books.known) continue;
    for (let slot = links.start[id]!; slot < links.start[id + 1]!; slot++)
      linked[links.to[slot]!]! += value * links.there[slot]!;
  }
  const certainty = evidence / (evidence + tuning.evidence);
  // A reader who has only said what they do not want: the links lead to more of that.
  const height = heightOf(linked) || heightOf(linked.map((value) => -value));
  const perLink = height === 0 ? 0 : (tuning.linked * certainty) / height;

  const genres = genresLiked(books, signs, tuning);
  const ofMask = new Map<number, number>();
  const genreOf = (id: number): number => {
    const mask = books.genres[id]!;
    let value = ofMask.get(mask);
    if (value === undefined) {
      let [sum, count] = [0, 0];
      for (let bit = 0; bit < genres.length; bit++)
        if (mask & (1 << bit)) {
          sum += genres[bit]!;
          count++;
        }
      value = count === 0 ? 0 : sum / count;
      ofMask.set(mask, value);
    }
    return value;
  };
  const authorOf = (id: number): number => {
    let value = 0;
    for (const author of books.authorsAt(id)) {
      const each = library.authorValue[author]!;
      if (Math.abs(each) > Math.abs(value)) value = each;
    }
    return Math.max(-1, Math.min(1.5, value));
  };
  const readersCount = tuning.readers * certainty + tuning.readersAlone * (1 - certainty);
  let usualReaders = 0;
  for (let id = 0; id < books.known; id++) usualReaders += books.readers[id]! / books.known;

  const partsOf = (id: number): Parts => ({
    linked: linked[id]! * perLink,
    author: authorOf(id) * tuning.author,
    genre: genreOf(id) * tuning.genre,
    readers: (books.readers[id]! - usualReaders) * readersCount,
  });
  const day = seedOf(library.reader.today);
  // The less is known, the closer the scores are, and the less it takes to move them.
  const daily = tuning.daily * (0.5 + 0.5 * certainty);
  const score = new Float32Array(books.count);
  for (let id = 0; id < books.count; id++) {
    const sum =
      linked[id]! * perLink +
      authorOf(id) * tuning.author +
      genreOf(id) * tuning.genre +
      books.readers[id]! * readersCount;
    // By the work, not by its place, which changes with every new catalogue.
    const seed = id < books.known ? books.index.data.work[id]! : id;
    score[id] = sum + Math.abs(sum) * daily * chance(day, seed);
  }

  const signAt = new Map(signs.map((sign) => [sign.id, sign]));
  return {
    score,
    partsOf,
    signsFor(id) {
      const found: { sign: Sign; adds: number }[] = [];
      if (id >= books.known) return found;
      for (let slot = links.start[id]!; slot < links.start[id + 1]!; slot++) {
        const sign = signAt.get(links.to[slot]!);
        if (sign !== undefined && sign.value > 0)
          found.push({ sign, adds: sign.value * links.back[slot]! * perLink });
      }
      return found.sort((a, b) => b.adds - a.adds || a.sign.id - b.sign.id);
    },
    genres,
    certainty,
  };
}

/** The genres the reader likes more than others do, the most liked first. */
export const favouriteGenres = ({ genres }: Taste): Genre[] =>
  GENRES.filter((_, bit) => genres[bit]! > 0.2).sort(
    (a, b) => genres[GENRES.indexOf(b)]! - genres[GENRES.indexOf(a)]!,
  );

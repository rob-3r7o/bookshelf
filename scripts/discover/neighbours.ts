// The lists of "also liked" for every book of the catalogue: from the ratings where there are any,
// else from what is said about the books. No Dart counterpart.
import { MAX_LIKE } from '../../src/model/discover/catalogue.ts';
import { titleKey } from '../../src/model/discover/text-key.ts';
import { alsoLiked, strongest, type Likes } from './also-liked.ts';
import { addAlike, type Vectors } from './content.ts';

/** What the lists have to know about a book; its place is its number in all of them. */
export interface Neighbour {
  title: string;
  /** The first author. */
  author: string;
  series: { name: string; number: number } | null;
}

export type Links = [place: number, strength: number][];

export interface NeighbourOptions {
  most?: number;
  /** Of one author at most so many. */
  ofAuthor?: number;
  /** How much the shelves of readers count besides the ratings; more where there are few. */
  shelves?: number;
  shelvesOfFew?: number;
  /** Unrated books in the list of a rated one, and in that of an unrated one. */
  newInKnown?: number;
  newInNew?: number;
}

/** With so many readers who liked it, half of a book's list may come from its shelves. */
const FEW = 60;
/** Books looked at for each place of a list, because volumes and authors take several. */
const WIDER = 6;
/** For a book without ratings: so many of the most similar ones say what its readers like. */
const NEAREST = 10;
/** What is only read from subjects is less sure than what thousands of readers did. */
const UNRATED = 0.85;

/** For every book its place among the volumes of its series. */
function volumesOf(books: readonly Neighbour[]) {
  const volumes = new Map<string, number[]>();
  const of = books.map(({ series }, at) => {
    if (series === null) return null;
    // Series of the same name by other authors are kept apart where the names are made.
    const list = volumes.get(series.name) ?? [];
    volumes.set(series.name, list);
    list.push(at);
    return list;
  });
  for (const list of volumes.values())
    list.sort((a, b) => books[a]!.series!.number - books[b]!.series!.number || a - b);
  return of;
}

/**
 * Of another series only its first volume, with the strength of the best one; of its own series
 * only the next: the app never suggests others, so they would waste places. A book of several
 * volumes and those volumes do not name each other.
 */
function chosen(
  books: readonly Neighbour[],
  volumes: readonly (number[] | null)[],
  own: number,
  ranked: Links,
  most: number,
  ofAuthor: number,
  mayAdd: (place: number) => boolean = () => true,
): Links {
  const list: Links = [];
  const seen = new Set<unknown>([own]);
  const authors = new Map<string, number>();
  const { series: ownSeries, title: ownTitle } = books[own]!;
  const ownKey = titleKey(ownTitle);
  for (const [found, strength] of ranked) {
    let place = found;
    const series = volumes[found]!;
    if (series !== null) {
      if (seen.has(series)) continue;
      seen.add(series);
      if (series === volumes[own]) {
        const next = series.find((at) => books[at]!.series!.number > ownSeries!.number);
        if (next === undefined) continue;
        place = next;
      } else place = series[0]!;
    }
    const { title, author, series: other } = books[place]!;
    if (seen.has(place)) continue;
    if (author === books[own]!.author) {
      if (other !== null && titleKey(other.name) === ownKey) continue;
      if (ownSeries !== null && titleKey(ownSeries.name) === titleKey(title)) continue;
    }
    if ((authors.get(author) ?? 0) >= ofAuthor || !mayAdd(place)) continue;
    seen.add(place);
    authors.set(author, (authors.get(author) ?? 0) + 1);
    list.push([place, strength]);
    if (list.length === most) break;
  }
  return list;
}

/**
 * `shelves` and `subjects` describe the same books as `books`. Rated are those that `likes` has
 * readers for. The strengths have one scale: 1 is a link stronger than nine of ten books' best.
 */
export function neighboursOf(
  books: readonly Neighbour[],
  likes: Likes,
  shelves: Vectors,
  subjects: Vectors,
  {
    most = MAX_LIKE,
    ofAuthor = 3,
    shelves: usual = 0.1,
    shelvesOfFew = 0.3,
    newInKnown = 3,
    newInNew = 6,
  }: NeighbourOptions = {},
): Links[] {
  const count = books.length;
  const volumes = volumesOf(books);
  const isRated = (at: number) => likes.count[at]! > 0;
  const scores = new Float64Array(count);
  const alike = new Float64Array(count);
  const wide = most * WIDER;
  const rank = (from: Float64Array, many: number): Links =>
    strongest(from, many).map((at) => [at, from[at]!]);

  const rated: Links[] = books.map((_, at) => {
    if (!isRated(at)) return [];
    alsoLiked(likes, at, scores);
    return rank(scores, wide);
  });
  const tops = rated.flatMap(([first]) => (first === undefined ? [] : [first[1]]));
  tops.sort((a, b) => a - b);
  const scale = tops[Math.floor(tops.length * 0.9)] ?? 1;
  for (const list of rated) for (const link of list) link[1] /= scale;

  const lists = books.map((_, own): Links => {
    if (isRated(own)) {
      const few = FEW / (FEW + likes.count[own]!);
      const factor = usual * (1 - few) + shelvesOfFew * few;
      scores.fill(0);
      addAlike(shelves, own, factor, scores);
      for (let at = 0; at < count; at++) if (!isRated(at)) scores[at] = 0;
      for (const [at, strength] of rated[own]!) scores[at]! += strength;
      scores[own] = 0;
      return chosen(books, volumes, own, rank(scores, wide), most, ofAuthor);
    }
    // What the readers of the most similar rated books like, and the similar books themselves.
    alike.fill(0);
    addAlike(subjects, own, 1, alike);
    alike[own] = 0;
    for (let at = 0; at < count; at++) scores[at] = isRated(at) ? alike[at]! : 0;
    const nearest = strongest(scores, NEAREST);
    const sum = nearest.reduce((all, at) => all + alike[at]! ** 2, 0);
    for (let at = 0; at < count; at++) scores[at] = alike[at]! * 0.5;
    for (const near of nearest) {
      const share = alike[near]! ** 2 / sum;
      scores[near]! += share * 0.6;
      for (const [at, strength] of rated[near]!) scores[at]! += share * strength;
    }
    for (let at = 0; at < count; at++) scores[at]! *= UNRATED;
    let others = 0;
    return chosen(books, volumes, own, rank(scores, wide), most, ofAuthor, (at) => {
      if (isRated(at)) return true;
      return others++ < newInNew;
    });
  });

  // A well-known book names the unrated ones that are closest to it, in the last places.
  const back: Links[] = books.map(() => []);
  lists.forEach((list, at) => {
    if (isRated(at)) return;
    const { series } = books[at]!;
    // Only what can be suggested to somebody who has read nothing else of it.
    if (series !== null && volumes[at]![0] !== at) return;
    for (const [to, strength] of list) if (isRated(to)) back[to]!.push([at, strength]);
  });
  back.forEach((list, at) => {
    if (list.length === 0) return;
    list.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const own = lists[at]!;
    const fresh = list.filter(([to]) => !own.some(([known]) => known === to)).slice(0, newInKnown);
    lists[at] = [...own.slice(0, most - fresh.length), ...fresh].sort((a, b) => b[1] - a[1]);
  });
  return lists;
}

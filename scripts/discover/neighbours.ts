// The lists of "also liked" for every book of the catalogue: from the ratings where there are any,
// else from what is said about the books. No Dart counterpart.
import { MAX_LIKE } from '../../src/model/discover/catalogue.ts';
import { genreMask } from '../../src/model/discover/genres.ts';
import { titleKey } from '../../src/model/discover/text-key.ts';
import { alsoLiked, strongest, type Likes } from './also-liked.ts';
import { addAlike, type Vectors } from './content.ts';

/** What the lists have to know about a book; its place is its number in all of them. */
export interface Neighbour {
  title: string;
  /** The first author. */
  author: string;
  /** How much it is read; any scale. */
  readers: number;
  /** `key` tells series of the same name apart. */
  series: { key: string; name: string; number: number } | null;
  /** Too little is known of it to say what is like it, apart from other books of its author. */
  vague?: boolean;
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
const FICTION = genreMask(['fiction']);
/** With less said about it a book seems to be close to any other of its genre. */
const LEAST_SAID = 4;
/**
 * For `vague`: "Fiction" and the name of the author say as little as nothing at all. A list made from
 * that is the same for hundreds of books.
 */
export const isVague = (genre: number, said: number, foreign: boolean): boolean =>
  genre === 0 ? foreign || said < LEAST_SAID : genre === FICTION && said < LEAST_SAID;

/** So many books that the readers of a rated one like come before the unrated ones. */
const SURE = 5;
/** What is only read from subjects is less sure than what thousands of readers did. */
const UNRATED = 0.85;

/** For every book its place among the volumes of its series. */
function volumesOf(books: readonly Neighbour[]) {
  const volumes = new Map<string, number[]>();
  const of = books.map(({ series }, at) => {
    if (series === null) return null;
    const list = volumes.get(series.key) ?? [];
    volumes.set(series.key, list);
    list.push(at);
    return list;
  });
  for (const list of volumes.values())
    list.sort((a, b) => books[a]!.series!.number - books[b]!.series!.number || a - b);
  return of;
}

/**
 * The volume to name of a series that the reader has not begun: the first, or the one that is found
 * here if more people read it than the first. "The Da Vinci Code" is the second with its hero.
 */
function wayInto(books: readonly Neighbour[], series: readonly number[], found: number): number {
  const first = series.find((at) => books[at]!.series!.number === 1);
  // Where the first is not among the books of the catalogue, hardly anybody begins with it.
  if (first === undefined)
    return series.reduce((most, at) => (books[at]!.readers > books[most]!.readers ? at : most));
  return books[found]!.readers > books[first]!.readers ? found : first;
}

/**
 * Of another series only the volume that people begin with, with the strength of the best one; of
 * its own series only the next: the app never suggests others, so they would waste places. A book
 * of several volumes and those volumes do not name each other.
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
      } else place = wayInto(books, series, found);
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

/** What the ratings say, before anything else is known about the books. */
export interface Liked {
  /** How many readers liked each book; 0 for those that the ratings do not know. */
  count: ArrayLike<number>;
  /** The books that its readers like too, the strongest first. */
  links: readonly Links[];
}

/** The strengths have one scale: 1 is a link stronger than nine of ten books' best. */
export function likedOf(likes: Likes): Liked {
  const scores = new Float64Array(likes.books);
  const links = Array.from({ length: likes.books }, (_, at): Links => {
    if (likes.count[at] === 0) return [];
    alsoLiked(likes, at, scores);
    return strongest(scores, MAX_LIKE * WIDER).map((to) => [to, scores[to]!]);
  });
  const tops = links.flatMap(([first]) => (first === undefined ? [] : [first[1]]));
  tops.sort((a, b) => a - b);
  const scale = tops[Math.floor(tops.length * 0.9)] ?? 1;
  for (const list of links) for (const link of list) link[1] /= scale;
  return { count: likes.count, links };
}

/**
 * `shelves` and `subjects` describe the same books as `books`. Rated are those that `liked` has
 * readers for: it may know fewer books than there are.
 */
export function neighboursOf(
  books: readonly Neighbour[],
  liked: Liked,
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
  const readersOf = (at: number) => liked.count[at] ?? 0;
  const isRated = (at: number) => readersOf(at) > 0;
  const scores = new Float64Array(count);
  const alike = new Float64Array(count);
  const wide = most * WIDER;
  const rank = (): Links => strongest(scores, wide).map((at) => [at, scores[at]!]);

  const lists = books.map((_, own): Links => {
    if (isRated(own)) {
      const few = FEW / (FEW + readersOf(own));
      const factor = usual * (1 - few) + shelvesOfFew * few;
      scores.fill(0);
      addAlike(shelves, own, factor, scores);
      for (let at = 0; at < count; at++) if (!isRated(at)) scores[at] = 0;
      for (const [at, strength] of liked.links[own]!) scores[at]! += strength;
      scores[own] = 0;
      return chosen(books, volumes, own, rank(), most, ofAuthor);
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
      for (const [at, strength] of liked.links[near]!) scores[at]! += share * strength;
    }
    for (let at = 0; at < count; at++) scores[at]! *= UNRATED;
    let others = 0;
    return chosen(books, volumes, own, rank(), most, ofAuthor, (at) => {
      if (books[own]!.vague && books[at]!.author !== books[own]!.author) return false;
      if (isRated(at)) return true;
      return others++ < newInNew;
    });
  });

  // A well-known book names the unrated ones that are closest to it. How close is only guessed, and
  // from their side: they stand behind what thousands of readers liked most, and those of another
  // author behind several of these.
  const back: Links[] = books.map(() => []);
  lists.forEach((list, at) => {
    if (isRated(at)) return;
    const { series, author } = books[at]!;
    const isVague = subjects.features[at]!.length < LEAST_SAID;
    // Only what can be suggested to somebody who has read nothing else of it.
    if (series !== null && wayInto(books, volumes[at]!, at) !== at) return;
    for (const [to, strength] of list)
      if (isRated(to) && (!isVague || books[to]!.author === author)) back[to]!.push([at, strength]);
  });
  back.forEach((list, at) => {
    if (list.length === 0) return;
    list.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const own = lists[at]!;
    const best = own[0]?.[1] ?? 1;
    const usual = own[Math.min(own.length, SURE) - 1]?.[1] ?? 1;
    const fresh = list
      .filter(([to]) => !own.some(([known]) => known === to))
      .slice(0, newInKnown)
      .map(([to, strength]): Links[number] => [
        to,
        Math.min(strength, books[to]!.author === books[at]!.author ? best : usual),
      ]);
    lists[at] = [...own.slice(0, most - fresh.length), ...fresh].sort((a, b) => b[1] - a[1]);
  });
  return lists;
}

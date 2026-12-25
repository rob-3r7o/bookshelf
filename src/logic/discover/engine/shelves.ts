// What is on each shelf, in order. Every shelf is worked out whole: the pages show its beginning.
import { BookStatus } from '../../../core/constants/enums/book-status.ts';
import { GENRES, genreMask } from '../../../model/discover/genres.ts';
import type { Trending } from '../../../model/discover/trending.ts';
import type { DiscoverFilters, OwnBook, ShelfId } from '../contract.ts';
import type { Books } from './books.ts';
import { bestFirst, choose, type Choice, type Ground } from './choose.ts';
import { daysBetween } from './days.ts';
import { chartYear, filterOf, fitsLength, fitsYears, newSince, yearOf } from './filters.ts';
import { OWN, type Library } from './library.ts';
import type { Series } from './series.ts';
import type { Taste } from './taste.ts';

/** Everything a shelf is made from. */
export interface World {
  readonly books: Books;
  readonly library: Library;
  readonly series: Series;
  readonly taste: Taste;
  readonly trending: Trending | null;
}

/** On a shelf that could go on without end. */
const LONGEST = 200;
/** What Apple's chart or Open Library's list said longer ago is not "climbing" or "this week". */
const LATELY_DAYS = 14;
/** The sum of signs from which an author is one the reader likes: one good rating, or two books read. */
const LIKED_AUTHOR = 0.55;
/** A book is called popular when so many read it. */
const MANY_READERS = 0.45;

/** A book of the library that neither the catalogue nor the chart knows: below 0. */
export const ownNumber = (own: OwnBook): number => -1 - own.id;

const isLately = (day: string | undefined, today: string): boolean =>
  day !== undefined && daysBetween(day, today) <= LATELY_DAYS;

/** The reasons for a book, by weight: "also liked", then its author, its genres, its readers. */
export function groundsFor(world: World, id: number): Ground[] {
  const { books, library, taste } = world;
  const parts = taste.partsOf(id);
  const grounds: Ground[] = [];
  const authors = books.authorsAt(id);
  const liked = authors.filter((author) => library.authorValue[author]! >= LIKED_AUTHOR);
  const byAuthor: Ground[] = liked.slice(0, 1).map((author) => ({
    reason: { kind: 'author', name: nameOfAuthor(world, id, author) },
    key: `author ${author}`,
    weight: parts.author,
  }));
  if (parts.linked > 0) {
    const signs = taste.signsFor(id);
    const strongest = signs[0]?.adds ?? 0;
    for (const { sign, adds } of signs.slice(0, 6)) {
      const own = sign.own!;
      // Given up, though with 3½ stars: neither liked nor read.
      if (own.status === BookStatus.unfinished && howOf(own) !== 'liked') continue;
      const weight = (parts.linked * adds) / strongest;
      // A book by the same author is no news: the author is the reason.
      if (liked.length > 0 && library.authors.get(own.id)!.some((a) => liked.includes(a))) {
        if (byAuthor[0]!.weight < weight) byAuthor[0] = { ...byAuthor[0]!, weight };
        continue;
      }
      grounds.push({
        reason: { kind: 'because', id: own.id, title: own.title, how: howOf(own) },
        key: `book ${own.id}`,
        weight,
      });
    }
  }
  grounds.push(...byAuthor);
  if (parts.genre > 0) {
    let best = -1;
    for (let bit = 0; bit < GENRES.length; bit++)
      if (books.genres[id]! & (1 << bit) && (best < 0 || taste.genres[bit]! > taste.genres[best]!))
        best = bit;
    if (best >= 0 && taste.genres[best]! > 0.2)
      grounds.push({
        reason: { kind: 'genre', genre: GENRES[best]! },
        key: `genre ${best}`,
        weight: parts.genre,
      });
  }
  const rank = books.chartAt(id)?.rank;
  if (books.readers[id]! >= MANY_READERS || rank !== undefined)
    // Below 0 for one that is read less than most: true all the same, and often the only reason.
    grounds.push({
      reason: { kind: 'popular' },
      key: 'popular',
      weight: Math.max(0, parts.readers),
    });
  return grounds.sort((a, b) => b.weight - a.weight);
}

function howOf(own: OwnBook): 'liked' | 'read' | 'reading' | 'later' {
  if (own.favourite || (own.rating ?? 0) >= 40) return 'liked';
  if (own.status === BookStatus.inProgress) return 'reading';
  return own.status === BookStatus.forLater ? 'later' : 'read';
}

/** Of an author with several names, the one on the book of the reader that says most. */
function nameOfAuthor({ books, library }: World, id: number, author: number): string {
  const { data, person } = books.index;
  if (author >= data.authors.length) return books.chartAt(id)!.author;
  if (!person.has(author)) return data.authors[author]!;
  let [name, most] = [author, 0];
  for (const sign of library.signs) {
    if (sign.value <= most || sign.id >= books.known) continue;
    if (!books.authorsAt(sign.id).includes(author)) continue;
    name = [data.author[sign.id]!].flat().find((each) => person.get(each) === author)!;
    most = sign.value;
  }
  return data.authors[name]!;
}

/**
 * Whether it is another version of a book that the reader has or refused: the graphic novel of one
 * they have read, the guide to a series.
 */
export const isVersionOfTaken = ({ books, library }: World, id: number): boolean =>
  books.versionAt(id)?.of.some((other) => library.taken[other] !== 0) ?? false;

/** Only what is about the reader: a book in a chart is popular anyway. */
const personal = (grounds: readonly Ground[]) =>
  grounds.find(({ reason, weight }) => reason.kind !== 'popular' && weight >= 0.25)?.reason ?? null;

export function shelfOf(world: World, shelf: ShelfId, filters: DiscoverFilters): Choice[] {
  const { books, library, series, taste, trending } = world;
  const { charts } = books;
  const { taken } = library;
  const { today } = library.reader;
  const passes = filterOf(books, library, filters);
  const nexts = new Set(series.next.map(({ id }) => id));
  // Of a work in volumes the first one is suggested, not all of them in one.
  const isMain = (id: number) =>
    id >= books.known || (books.index.mainOf(id) === id && !books.index.wholeOf.has(id));
  /** Neither the reader's nor refused, nor a volume that comes too early. */
  const isOpen = (id: number) =>
    taken[id] === 0 &&
    passes(id) &&
    // Who reads the graphic novels gets the next of them.
    (nexts.has(id) || (series.mayRead(id) && !isVersionOfTaken(world, id)));
  const grounds = (id: number) => groundsFor(world, id);
  const authorsAt = (id: number) => books.authorsAt(id);
  const wanted = genreMask(filters.genres);
  const mixedGenres = (id: number) => books.genres[id]! & ~wanted;
  /** The books of the chart at `places`, each once. */
  const ofChart = (places: Iterable<number>) =>
    [...new Set([...places].map((place) => books.ofChart[place]!))].filter(passes);

  switch (shelf) {
    case 'foryou':
      return choose(
        skipping(
          bestFirst(taste.score, (id) => isOpen(id) && !nexts.has(id)),
          isMain,
        ),
        { count: LONGEST, authorsAt, groundsFor: grounds, mixedGenres },
      );
    case 'series':
      return series.next
        .filter(({ id }) => passes(id))
        .map(({ id, name, number }) => ({ id, reason: { kind: 'series', name, number } }));
    case 'later':
      return laterShelf(world, filters);
    case 'authors':
      return authorsShelf(world, isOpen, isMain);
    case 'new': {
      const since = newSince(today);
      const isNew = (id: number) =>
        (id < books.known ? books.year[id]! : chartYear(books, id, today)) >= since;
      const score = taste.score.map((value, id) => {
        if (!isNew(id)) return 0;
        const rank = books.chartAt(id)?.rank;
        const sold = rank === undefined || id < books.known ? 0 : 0.25 * (1 - rank / 200);
        const year = id < books.known ? books.year[id]! : chartYear(books, id, today);
        return value + sold + (year >= yearOf(today) ? 0.05 : 0);
      });
      return choose(skipping(bestFirst(score, isOpen), isMain), {
        count: LONGEST,
        authorsAt,
        groundsFor: grounds,
        unlimited: ['genre', 'popular'],
      });
    }
    case 'climbing':
      if (charts === null || charts.known === 0 || !isLately(charts.updated, today)) return [];
      return ofChart(charts.climbing)
        .filter((id) => taken[id] === 0 && !isVersionOfTaken(world, id))
        .map((id) => ({ id, reason: personal(grounds(id)) }));
    case 'charts': {
      if (charts === null) return [];
      const own = filters.genres.length === 1 ? charts.charts[filters.genres[0]!] : undefined;
      const places = own ?? [
        ...charts.charts.all,
        ...inTurns(filters.genres.map((genre) => charts.charts[genre] ?? [])),
      ];
      // The reader's own books stay: a chart with holes is none.
      return ofChart(places)
        .filter((id) => taken[id] === 0 || (taken[id]! & OWN) !== 0)
        .map((id) => ({ id, reason: taken[id] === 0 ? personal(grounds(id)) : null }));
    }
    case 'trending':
      if (!isLately(trending?.updated, today)) return [];
      return (
        [...new Set(trending!.works.map((work) => books.index.finder.byWork(work)))]
          // Not another entry for a book of the library either.
          .filter((id) => id >= 0 && isOpen(id) && taken[books.index.mainOf(id)] === 0)
          .map((id) => ({ id, reason: personal(grounds(id)) }))
      );
    case 'popular':
      return choose(
        skipping(
          (function* () {
            for (let id = 0; id < books.known; id++) if (isOpen(id)) yield id;
          })(),
          isMain,
        ),
        {
          count: LONGEST,
          authorsAt,
          groundsFor: () => [{ reason: { kind: 'popular' }, key: 'popular', weight: 1 }],
          unlimited: ['popular'],
        },
      );
  }
}

function* skipping(ids: Iterable<number>, keep: (id: number) => boolean): Generator<number, void> {
  for (const id of ids) if (keep(id)) yield id;
}

/** The first of each list, then the second of each, and so on. */
function inTurns<T>(lists: readonly (readonly T[])[]): T[] {
  const all: T[] = [];
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let turn = 0; turn < longest; turn++)
    for (const list of lists) if (turn < list.length) all.push(list[turn]!);
  return all;
}

/** One book of every author in turn, so that one with many does not fill the shelf. */
function authorsShelf(
  world: World,
  isOpen: (id: number) => boolean,
  isMain: (id: number) => boolean,
): Choice[] {
  const { books, library, taste } = world;
  const byAuthor = new Map<number, number[]>();
  for (let id = 0; id < books.count; id++)
    for (const author of books.authorsAt(id))
      if (library.authorValue[author]! >= LIKED_AUTHOR && isOpen(id)) {
        const all = byAuthor.get(author);
        if (all === undefined) byAuthor.set(author, [id]);
        else all.push(id);
      }
  const authors = [...byAuthor.keys()].sort(
    (a, b) => library.authorValue[b]! - library.authorValue[a]! || a - b,
  );
  const lists = authors.map((author) =>
    byAuthor
      .get(author)!
      .sort((a, b) => taste.score[b]! - taste.score[a]! || a - b)
      .map(
        (id) =>
          ({ id, reason: { kind: 'author', name: nameOfAuthor(world, id, author) } }) as const,
      ),
  );
  const seen = new Set<number>();
  const shelf: Choice[] = [];
  for (const choice of inTurns(lists)) {
    if (seen.has(choice.id) || !isMain(choice.id)) continue;
    seen.add(choice.id);
    if (shelf.push(choice) === LONGEST) break;
  }
  return shelf;
}

/** All of the reader's list: what fits best first, what nothing is known about last. */
function laterShelf(world: World, filters: DiscoverFilters): Choice[] {
  const { books, library, series, taste } = world;
  const passes = filterOf(books, library, filters, library.begunAuthor);
  const nextOf = nextOnList(world);
  const known: { id: number; score: number; reason: Choice['reason'] }[] = [];
  const unknown: OwnBook[] = [];
  for (const own of library.reader.books) {
    if (own.status !== BookStatus.forLater) continue;
    const id = library.numbers.get(own.id)![0];
    if (id === undefined) {
      if (fitsAlone(own, filters, library)) unknown.push(own);
      continue;
    }
    // Another copy has been read or begun, or stands on the list already.
    if (library.copies.get(id)!.id !== own.id || !passes(id)) continue;
    const place = nextOf.get(own.id);
    const name = series.nameOf(id);
    if (place === 'next' && name !== null)
      known.push({ id, score: taste.score[id]! + 0.5, reason: { kind: 'series', ...name } });
    else
      known.push({
        id,
        score: taste.score[id]! - (place === 'after' ? 0.5 : 0),
        reason: groundsFor(world, id)[0]?.reason ?? null,
      });
  }
  known.sort((a, b) => b.score - a.score || a.id - b.id);
  const liking = (own: OwnBook) =>
    Math.max(0, ...library.authors.get(own.id)!.map((author) => library.authorValue[author]!));
  unknown.sort((a, b) => liking(b) - liking(a) || b.id - a.id);
  return [
    ...known.map(({ id, reason }) => ({ id, reason })),
    ...unknown.map((own) => ({ id: ownNumber(own), reason: null })),
  ];
}

/** Of the volumes on the list: the next of a series that was begun, and those that come later. */
function nextOnList({ books, library, series }: World): Map<number, 'next' | 'after'> {
  const places = new Map<number, 'next' | 'after'>();
  const { seriesOf, numberOf } = books.index;
  const waiting = new Map<number, OwnBook[]>();
  const at = (own: OwnBook) => library.numbers.get(own.id)![0]!;
  for (const own of library.reader.books) {
    const id = library.numbers.get(own.id)![0];
    if (own.status !== BookStatus.forLater || id === undefined || id >= books.known) continue;
    const of = seriesOf[id]!;
    if (of < 0) continue;
    waiting.set(of, [...(waiting.get(of) ?? []), own]);
  }
  for (const [, volumes] of waiting) {
    volumes.sort((a, b) => numberOf[at(a)]! - numberOf[at(b)]!);
    volumes.forEach((own, i) => {
      const id = at(own);
      const isNext = i === 0 && numberOf[id]! > 1 && series.mayRead(id);
      if (isNext && series.isBegun(id)) places.set(own.id, 'next');
      else if (i > 0 || !series.mayRead(id)) places.set(own.id, 'after');
    });
  }
  return places;
}

function fitsAlone(own: OwnBook, filters: DiscoverFilters, library: Library): boolean {
  const { genres, length, years, newAuthors } = filters;
  if (genres.length > 0 || !fitsLength(length, own.pages ?? 0)) return false;
  if (!fitsYears(years, own.year ?? 0, library.reader.today)) return false;
  return !newAuthors || !library.authors.get(own.id)!.some((a) => library.begunAuthor[a] === 1);
}

// The chart of the whole world: Apple has none, so it is made from those of all countries. Every
// country counts the same, whatever its size: high up is what is read in many of them. Pure.
import { CHARTS_FORMAT, type ChartBook, type Charts } from '../../src/model/discover/charts.ts';
import type { ChartCountry } from '../../src/model/discover/countries.ts';
import { GENRES } from '../../src/model/discover/genres.ts';
import { similarAuthors, titleKey } from '../../src/model/discover/text-key.ts';
import { ALL_BOOKS, GENRE_BOOKS } from './charts.ts';
import { daysFrom, HISTORY_DAYS, movementOf, type ChartDays } from './history.ts';

export interface CountryFile {
  charts: Charts & { country: ChartCountry };
  /** The places of the last weeks, today's included. */
  days: ChartDays;
}

/** One book of the world, with all its editions and translations that are known to be one. */
interface WorldBook {
  /** Where it is highest. */
  best: ChartBook;
  store: ChartCountry;
  genre: number;
  /** Apple's numbers. */
  ids: Set<string>;
}

/** The first place of a list of `length` counts most, the last one little; no place is nothing. */
const points = (place: number, length: number): number => length - place;

/** The most points first; with as many, what came first. */
const ranking = <T>(score: ReadonlyMap<T, number>, most: number): T[] =>
  [...score]
    .sort(([, a], [, b]) => b - a)
    .slice(0, most)
    .map(([book]) => book);

export function buildWorld(today: string, files: readonly CountryFile[]): Charts {
  const byWork = new Map<number, WorldBook>();
  const byId = new Map<string, WorldBook>();
  const byTitle = new Map<string, WorldBook[]>();
  const add = (book: ChartBook, store: ChartCountry): WorldBook => {
    const key = titleKey(book.title);
    const sameTitle = byTitle.get(key) ?? [];
    let found =
      (book.work === undefined ? undefined : byWork.get(book.work)) ??
      byId.get(book.id) ??
      (key === ''
        ? undefined
        : sameTitle.find(
            ({ best }) =>
              similarAuthors(best.author, book.author) &&
              (best.work === undefined || book.work === undefined || best.work === book.work),
          ));
    if (found === undefined) {
      found = { best: book, store, genre: 0, ids: new Set() };
    } else if ((book.rank ?? Infinity) < (found.best.rank ?? Infinity)) {
      found.best = { ...book, work: book.work ?? found.best.work };
      found.store = store;
    }
    if (!sameTitle.includes(found)) byTitle.set(key, [...sameTitle, found]);
    if (book.work !== undefined) byWork.set(book.work, found);
    byId.set(book.id, found);
    found.ids.add(book.id);
    found.genre |= book.genre;
    return found;
  };
  // First those whose work is known: they tell which of the others belong together.
  for (const { charts } of files)
    for (const book of charts.books) if (book.work !== undefined) add(book, charts.country);
  /** The book at every place of each country's file. */
  const placed = files.map(({ charts }) => charts.books.map((book) => add(book, charts.country)));

  const listOf = (name: 'all' | (typeof GENRES)[number], most: number): WorldBook[] => {
    const score = new Map<WorldBook, number>();
    files.forEach(({ charts }, at) => {
      const seen = new Set<WorldBook>();
      charts.charts[name]?.forEach((each, place) => {
        // Two translations in one country count once, with the better place.
        const book = placed[at]![each]!;
        if (seen.has(book)) return;
        seen.add(book);
        score.set(book, (score.get(book) ?? 0) + points(place, most));
      });
    });
    return ranking(score, most);
  };

  // Other editions that were in the charts: the history names them beside the one of the file.
  files.forEach(({ charts, days }) =>
    days[charts.updated]?.forEach((entry) => {
      const ids = entry.split('+');
      const book = ids.map((id) => byId.get(id)).find((each) => each !== undefined);
      if (book !== undefined)
        for (const id of ids)
          if (!byId.has(id)) {
            byId.set(id, book);
            book.ids.add(id);
          }
    }),
  );

  const chart = listOf('all', ALL_BOOKS);
  // The days before are put together in the same way, so nothing has to be kept for it.
  const past: Record<string, string[]> = {};
  const dates = new Set(files.flatMap(({ days }) => Object.keys(days)));
  for (const day of dates) {
    if (day >= today || daysFrom(day, today) >= HISTORY_DAYS) continue;
    // On a day without many of the countries the places would be others for that alone.
    if (files.filter(({ days }) => days[day] !== undefined).length * 4 < files.length * 3) continue;
    const score = new Map<string, number>();
    for (const { days } of files) {
      const seen = new Set<string>();
      days[day]?.forEach((entry, place) => {
        const [first = ''] = entry.split('+');
        const known = entry
          .split('+')
          .map((id) => byId.get(id))
          .find((each) => each !== undefined);
        const name = known === undefined ? first : [...known.ids].join('+');
        if (seen.has(name)) return;
        seen.add(name);
        score.set(name, (score.get(name) ?? 0) + points(place, ALL_BOOKS));
      });
    }
    past[day] = ranking(score, ALL_BOOKS);
  }
  const movement = movementOf(
    past,
    today,
    chart.map(({ ids }) => [...ids].join('+')),
  );

  // The place in the chart is also the place in the list of books.
  const books = [...chart];
  const places = new Map(books.map((book, at) => [book, at]));
  const placeOf = (book: WorldBook): number => {
    const at = places.get(book) ?? books.push(book) - 1;
    places.set(book, at);
    return at;
  };
  const charts: Charts['charts'] = { all: chart.map(placeOf) };
  for (const genre of GENRES) {
    const list = listOf(genre, GENRE_BOOKS);
    if (list.length > 0) charts[genre] = list.map(placeOf);
  }
  return {
    format: CHARTS_FORMAT,
    country: 'world',
    updated: today,
    known: movement.known,
    books: books.map(({ best, store, genre }, at): ChartBook => {
      const ranked = at < chart.length;
      return {
        ...best,
        genre,
        store,
        rank: ranked ? at + 1 : undefined,
        was: movement.was[at] ?? undefined,
        days: movement.days[at],
      };
    }),
    charts,
    climbing: movement.climbing,
  };
}

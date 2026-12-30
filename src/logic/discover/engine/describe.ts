// A book as the pages show it, put together from the catalogue, the chart and the library.
import { authorsOf } from '../../../model/discover/finder.ts';
import { TITLE_LANGUAGES, type TitleLanguage } from '../../../model/discover/catalogue.ts';
import type { ChartBook } from '../../../model/discover/charts.ts';
import { isChartCountry, type ChartCountry } from '../../../model/discover/countries.ts';
import { genresOf } from '../../../model/discover/genres.ts';
import type { ChartFacts, DiscoverBook, OwnBook, SuggestionCover } from '../contract.ts';
import { workNumber } from './books.ts';
import type { Choice } from './choose.ts';
import type { World } from './shelves.ts';

/** The languages that the books in a country's chart are in, English apart. */
const SPOKEN: Readonly<Partial<Record<ChartCountry, readonly string[]>>> = {
  ar: ['es'],
  at: ['de'],
  be: ['nl', 'fr'],
  bg: ['bg'],
  br: ['pt'],
  ca: ['fr'],
  ch: ['de', 'fr', 'it'],
  cl: ['es'],
  co: ['es'],
  cy: ['el'],
  cz: ['cs'],
  de: ['de'],
  dk: ['da'],
  ee: ['et'],
  es: ['es', 'ca', 'gl', 'eu'],
  fi: ['fi', 'sv'],
  fr: ['fr'],
  gr: ['el'],
  hu: ['hu'],
  it: ['it'],
  jp: ['ja'],
  lt: ['lt'],
  lu: ['fr', 'de'],
  lv: ['lv'],
  mx: ['es'],
  nl: ['nl'],
  no: ['nb', 'nn', 'no'],
  pl: ['pl'],
  pt: ['pt'],
  ro: ['ro'],
  se: ['sv'],
  si: ['sl'],
  sk: ['sk'],
};

export const languageOf = (tag: string): string => tag.toLowerCase().split('-')[0]!;

/** `known`: the days between this chart and the one it was compared with, 0 without one. */
const factsOf = (book: ChartBook, known: number): ChartFacts => ({
  id: book.id,
  rank: book.rank ?? null,
  was: book.was ?? null,
  // On the first day of the data every book has been there for one day, which says nothing.
  days: known === 0 ? null : (book.days ?? null),
  isbn: book.isbn ?? null,
  publisher: book.publisher ?? null,
  released: book.released ?? null,
  ...(book.store === undefined ? {} : { store: book.store }),
});

const coverOf = (number: number, chart: ChartBook | null): SuggestionCover | null => {
  if (number > 0) return { from: 'openlibrary', id: number };
  return chart?.cover === undefined ? null : { from: 'apple', path: chart.cover };
};

/** The library's own words for a book it has; else the title in the app's language. */
function titleOf({ books, library }: World, id: number, own: OwnBook | undefined): string {
  if (own !== undefined) return own.title;
  const chart = books.chartAt(id);
  if (id >= books.known) return chart!.title;
  const { data } = books.index;
  const language = languageOf(library.reader.language);
  const title = (TITLE_LANGUAGES as readonly string[]).includes(language)
    ? data.titles[language as TitleLanguage]?.[id]
    : undefined;
  if (title !== undefined) return title;
  const country = chart?.store ?? books.charts?.country ?? 'us';
  const spoken = isChartCountry(country) ? (SPOKEN[country] ?? []) : [];
  return chart !== null && spoken.includes(language) ? chart.title : data.title[id]!;
}

/** `own`: the copy that is meant, when the library has several. */
export function describe(
  world: World,
  { id, reason }: Choice,
  own = world.library.copies.get(id),
): DiscoverBook {
  const { books, library, series } = world;
  if (id < 0) return describeOwn(world, -1 - id);
  // A box set is not one of its volumes.
  const copy = own !== undefined && library.numbers.get(own.id)!.includes(id) ? own : undefined;
  const chart = books.chartAt(id);
  const isKnown = id < books.known;
  const { data } = books.index;
  const work = isKnown ? `OL${data.work[id]!}W` : null;
  return {
    key: work ?? chart!.id,
    title: titleOf(world, id, copy),
    author: copy?.author || (isKnown ? authorsOf(data, id) : chart!.author),
    year: (isKnown ? books.year[id]! : 0) || copy?.year || null,
    pages: copy?.pages || books.pages[id]! || null,
    genres: genresOf(books.genres[id]!),
    cover: coverOf(isKnown ? data.cover[id]! : 0, chart),
    series: series.nameOf(id),
    work,
    chart: chart === null ? null : factsOf(chart, books.charts!.known),
    own: own === undefined ? null : { id: own.id, status: own.status },
    reason,
  };
}

/** A book that only the library knows. */
function describeOwn({ library }: World, id: number): DiscoverBook {
  const own = library.reader.books.find((book) => book.id === id)!;
  const work = workNumber(own.olid);
  return {
    key: `own-${id}`,
    title: own.title,
    author: own.author,
    year: own.year,
    pages: own.pages,
    genres: [],
    cover: null,
    series:
      own.series !== null && own.seriesNumber !== null
        ? { name: own.series, number: own.seriesNumber }
        : null,
    work: work > 0 ? `OL${work}W` : null,
    chart: null,
    own: { id, status: own.status },
    reason: null,
  };
}

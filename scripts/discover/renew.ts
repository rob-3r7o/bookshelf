// Fetches the charts of all countries and the trending list, and renews the files in the folder of
// the data site. What cannot be had keeps its last file; what stays wrong is reported as a problem.
import { parseCatalogue } from '../../src/model/discover/catalogue.ts';
import { parseCharts, type Charts } from '../../src/model/discover/charts.ts';
import {
  CHART_COUNTRIES,
  GENRE_CHART_COUNTRIES,
  WORLD,
  type ChartCountry,
} from '../../src/model/discover/countries.ts';
import { finderOf } from '../../src/model/discover/finder.ts';
import { GENRES } from '../../src/model/discover/genres.ts';
import {
  parseTrending,
  TRENDING_FORMAT,
  type Trending,
} from '../../src/model/discover/trending.ts';
import { parseFeed, type FeedBook } from './apple-feed.ts';
import { GENRE_SOURCES, genresOfApple, NEEDED_CHARTS } from './apple-genres.ts';
import { buildCharts, type CountryFeeds } from './charts.ts';
import {
  daysFrom,
  HISTORY_FORMAT,
  lastDay,
  parseHistory,
  withToday,
  type ChartDays,
  type History,
} from './history.ts';
import type { Polite } from './http.ts';
import { CATALOGUE, chartsOf, HISTORY, readText, TRENDING, writeFile } from './site.ts';
import { fetchTrending } from './trending.ts';
import { buildWorld, type CountryFile } from './world.ts';

/** With fewer countries than this nothing is published: yesterday's data is better. */
export const LEAST_COUNTRIES = 30;
/** Every country has a chart of 100 books; so few are none. */
const LEAST_BOOKS = 30;
/** Asked for in the chart of a genre, to have 30 when erotica and doubles are out. */
const GENRE_LIMIT = 40;
/** Once this many days old, a file that could not be renewed is a problem. */
const TOO_OLD = 7;

const chartAddress = (country: ChartCountry, limit: number, genre?: string) =>
  `https://itunes.apple.com/${country}/rss/toppaidebooks/limit=${limit}/` +
  `${genre === undefined ? '' : `genre=${genre}/`}json`;

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function fetchChart(apple: Polite, address: string): Promise<FeedBook[]> {
  const json = await apple.json(address);
  if (json === null) return [];
  const books = parseFeed(json);
  if (books === null) throw new Error(`${address}: this is no feed`);
  return books;
}

/** The feeds by country, and why the other countries have none. */
async function fetchAll(apple: Polite) {
  const feeds = new Map<ChartCountry, CountryFeeds>();
  const failed = new Map<ChartCountry, string>();
  // The charts of all books come first, in case Apple has enough of us on the way.
  for (const country of CHART_COUNTRIES)
    try {
      const address = chartAddress(country, 100);
      const all = await fetchChart(apple, address);
      if (all.length < LEAST_BOOKS) throw new Error(`${address}: ${all.length} books only`);
      feeds.set(country, { all, genres: new Map() });
    } catch (error) {
      failed.set(country, reasonOf(error));
    }
  if (feeds.size < LEAST_COUNTRIES) return { feeds, failed };

  const withinOther = new Set(Object.values(GENRE_SOURCES).map(({ within }) => within));
  for (const country of GENRE_CHART_COUNTRIES) {
    const main = feeds.get(country);
    if (main === undefined) continue;
    const genres = new Map<string, readonly FeedBook[]>();
    const reasons: string[] = [];
    for (const genre of NEEDED_CHARTS)
      try {
        const limit = withinOther.has(genre) ? 100 : GENRE_LIMIT;
        genres.set(genre, await fetchChart(apple, chartAddress(country, limit, genre)));
      } catch (error) {
        reasons.push(reasonOf(error));
      }
    // One genre less for a day is no harm, half of them are: then yesterday's file is better.
    if (reasons.length * 2 > NEEDED_CHARTS.length) {
      feeds.delete(country);
      failed.set(country, `${reasons.length} genres failed: ${reasons[0]}`);
    } else feeds.set(country, { all: main.all, genres });
  }
  return { feeds, failed };
}

/** Whether today's chart is exactly the one of three days ago or longer. */
function standsStill(days: ChartDays, today: string, books: readonly string[]): boolean {
  const older = Object.keys(days)
    .filter((day) => daysFrom(day, today) >= 3)
    .sort()
    .at(-1);
  return older !== undefined && days[older]!.join() === books.join();
}

export interface Report {
  today: string;
  renewed: ChartCountry[];
  kept: { country: ChartCountry; updated: string | null; reason: string }[];
  /** The files of the renewed countries. */
  charts: Charts[];
  /** All of them as one. */
  world: Charts;
  trending: Trending | null;
  /** Good to know. */
  notes: string[];
  /** For somebody to look at, though the rest can be published. */
  problems: string[];
}

export interface Sources {
  apple: Polite;
  openLibrary: Polite;
}

/** Rejects, with the folder as it was, when there is not enough to publish. */
export async function renew(folder: string, today: string, sources: Sources): Promise<Report> {
  const history = readHistory(folder);
  const last = lastDay(history);
  if (last !== null && last > today)
    throw new Error(`The last charts are of ${last}, but today is ${today}: is the clock right?`);
  const workOf = readWorks(folder);
  const notes: string[] = [];
  const problems: string[] = [];

  const { feeds, failed } = await fetchAll(sources.apple);
  const files = new Map<ChartCountry, { text: string; charts: Charts; days: ChartDays }>();
  let still = 0;
  for (const [country, feed] of feeds) {
    const days = history.charts[country] ?? {};
    const { charts, history: books, notOfGenre } = buildCharts(country, today, feed, days, workOf);
    const text = JSON.stringify(charts);
    if (parseCharts(text) === null) {
      failed.set(country, 'the app would refuse the file');
      problems.push(`${country}: the app would refuse the file made from Apple's charts`);
      continue;
    }
    files.set(country, { text, charts, days: withToday(days, today, books) });
    if (standsStill(days, today, books)) still++;
    if (notOfGenre.length > 0)
      notes.push(`${country}: what came for ${notOfGenre.join(', ')} is not of that genre`);
  }
  if (files.size < LEAST_COUNTRIES)
    throw new Error(
      `Charts of ${files.size} countries only, at least ${LEAST_COUNTRIES} are needed:\n` +
        [...failed].map(([country, reason]) => `${country}: ${reason}`).join('\n'),
    );

  const charts = CHART_COUNTRIES.flatMap((country) => files.get(country)?.charts ?? []);
  for (const country of CHART_COUNTRIES) {
    const file = files.get(country);
    if (file === undefined) continue;
    writeFile(folder, chartsOf(country), file.text);
    history.charts[country] = file.days;
  }
  writeFile(folder, HISTORY, JSON.stringify(history));

  // A country that could not be renewed counts with its last chart, or a bad day would move the others.
  const world = buildWorld(
    today,
    CHART_COUNTRIES.flatMap((country): CountryFile[] => {
      const last =
        files.get(country)?.charts ?? parseCharts(readText(folder, chartsOf(country)) ?? '');
      return last === null || daysFrom(last.updated, today) >= TOO_OLD
        ? []
        : [{ charts: { ...last, country }, days: history.charts[country] ?? {} }];
    }),
  );
  const worldText = JSON.stringify(world);
  if (parseCharts(worldText) === null) problems.push('The app would refuse the chart of the world');
  else writeFile(folder, chartsOf(WORLD), worldText);

  const kept = [...failed].map(([country, reason]) => {
    const text = readText(folder, chartsOf(country));
    return {
      country,
      reason,
      updated: text === null ? null : (parseCharts(text)?.updated ?? null),
    };
  });
  for (const { country, updated } of kept)
    if (updated === null) problems.push(`${country}: there is no chart yet`);
    else if (daysFrom(updated, today) >= TOO_OLD)
      problems.push(`${country}: the chart is still that of ${updated}`);

  const trending = await renewTrending(folder, today, sources.openLibrary, notes, problems);
  if (still * 2 >= files.size)
    problems.push(`The charts of ${still} countries are the same as three days ago or longer`);
  lookAtBooks(charts, [...feeds.values()], notes, problems);
  return {
    today,
    renewed: CHART_COUNTRIES.filter((country) => files.has(country)),
    kept,
    charts,
    world,
    trending,
    notes,
    problems,
  };
}

function readHistory(folder: string): History {
  const text = readText(folder, HISTORY);
  if (text === null) return { format: HISTORY_FORMAT, charts: {} };
  const history = parseHistory(text);
  if (history === null) throw new Error(`${HISTORY} cannot be read`);
  return history;
}

/** Finds the Open Library work of a book, once there is a catalogue (catalogue.ts). */
function readWorks(folder: string): (title: string, author: string) => number | undefined {
  const text = readText(folder, CATALOGUE);
  if (text === null) return () => undefined;
  const catalogue = parseCatalogue(text);
  if (catalogue === null) throw new Error(`${CATALOGUE} cannot be read`);
  const finder = finderOf(catalogue);
  return (title, author) => catalogue.work[finder.byName(title, author)];
}

async function renewTrending(
  folder: string,
  today: string,
  openLibrary: Polite,
  notes: string[],
  problems: string[],
): Promise<Trending | null> {
  try {
    const works = await fetchTrending(openLibrary);
    const trending: Trending = { format: TRENDING_FORMAT, updated: today, works };
    writeFile(folder, TRENDING, JSON.stringify(trending));
    return trending;
  } catch (error) {
    notes.push(`No new trending list: ${reasonOf(error)}`);
    const trending = parseTrending(readText(folder, TRENDING) ?? '');
    if (trending === null) problems.push('There is no trending list yet');
    else if (daysFrom(trending.updated, today) >= TOO_OLD)
      problems.push(`The trending list is still that of ${trending.updated}`);
    return trending;
  }
}

/** Apple may change its feeds at any time: what the app would only show as gaps is noticed here. */
function lookAtBooks(
  charts: readonly Charts[],
  feeds: readonly CountryFeeds[],
  notes: string[],
  problems: string[],
): void {
  const books = charts.flatMap((file) => file.books);
  const withoutCover = books.filter(({ cover }) => cover === undefined).length;
  if (withoutCover * 5 > books.length)
    problems.push(`${withoutCover} of ${books.length} books have no cover`);

  const inFeeds = feeds.flatMap(({ all, genres }) => [...all, ...[...genres.values()].flat()]);
  const unknown = new Map<string, string>();
  const ofUnknown = inFeeds.filter(({ genre }) => genresOfApple(genre) === null);
  for (const { genre, genreName } of ofUnknown) unknown.set(genre, genreName);
  const list = [...unknown].map(([number, name]) => `${number || 'none'} (${name})`).join(', ');
  if (unknown.size > 0)
    (ofUnknown.length * 10 > inFeeds.length ? problems : notes).push(
      `Genres of Apple's that apple-genres.ts does not have: ${list}`,
    );

  const withGenres = charts.filter(({ country }) =>
    GENRE_CHART_COUNTRIES.some((each) => each === country),
  );
  const missing = GENRES.filter((genre) => withGenres.every(({ charts }) => !charts[genre]));
  if (withGenres.length > 0 && missing.length > 0)
    problems.push(`No country has a chart for ${missing.join(', ')}`);
}

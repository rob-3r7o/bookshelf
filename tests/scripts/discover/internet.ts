// The internet as the daily job sees it, made up: Apple, Open Library, and the data site, which
// behaves like Cloudflare Pages.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { onTestFinished } from 'vitest';
import { politeClient } from '../../../scripts/discover/http';
import { SITE } from '../../../scripts/discover/site';
import { CHART_COUNTRIES, type ChartCountry } from '../../../src/model/discover/countries';
import { entryOf, feedOf, type EntrySpec } from './feeds';

export const DAY_MS = 86_400_000;

/** An empty folder that is gone after the test. */
export function newFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'bookshelf-discover-'));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

/** Every file of the folder by its path. */
export const filesOf = (folder: string): Map<string, string> =>
  new Map(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((file): [string, string] => [
        file
          .slice(folder.length + 1)
          .split(sep)
          .join('/'),
        readFileSync(file, 'utf8'),
      ])
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );

export function fill(folder: string, files: Iterable<readonly [string, string]>): void {
  for (const [path, content] of files) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
}

/** Forty books that no other country has; `book` says which of them is on a place, both from 1. */
export const bestsellers = (country: ChartCountry, book = (place: number) => place): EntrySpec[] =>
  Array.from({ length: 40 }, (_, i) => ({
    id: (CHART_COUNTRIES.indexOf(country) + 1) * 1000 + book(i + 1),
    title: `Story ${book(i + 1)}`,
  }));

const booksOfGenre = (genre: string): EntrySpec[] =>
  [1, 2, 3].map((n) => ({
    id: 9_000_000_000 + Number(genre) * 10 + n,
    title: `Part ${n} of ${genre}`,
    genre,
  }));
/** The usual feeds of genres, which are the same in all countries and on all days. */
const genreFeeds = new Map<string, string>();

const CHART =
  /^https:\/\/itunes\.apple\.com\/(\w\w)\/rss\/toppaidebooks\/limit=(\d+)\/(?:genre=(\d+)\/)?json$/;

export const page = (status = 200) =>
  new Response('<!doctype html><title>Sorry</title>', { status });
const feedText = (books: readonly EntrySpec[]) => JSON.stringify(feedOf(books.map(entryOf)));
export const feedAnswer = (books: readonly EntrySpec[]) => new Response(feedText(books));

export function fakeInternet(start = '2026-12-25T04:17:00Z') {
  const web = {
    /** Time passes only when somebody waits. */
    clock: {
      time: Date.parse(start),
      now: () => web.clock.time,
      sleep: (ms: number) => {
        web.clock.time += ms;
        return Promise.resolve();
      },
    },
    asked: [] as string[],
    lines: [] as string[],
    /** The files of the data site by path; none before the first deployment. */
    site: new Map<string, string>(),
    /** The chart of all books of a country. */
    chart: (country: ChartCountry): EntrySpec[] => bestsellers(country),
    /** Another chart of a genre than the usual one. */
    genreChart: (() => undefined) as (country: string, genre: string) => EntrySpec[] | undefined,
    trending: Array.from({ length: 30 }, (_, i) => ({ key: `/works/OL${i + 101}W` })) as unknown[],
    /** What is answered instead of the usual, by a part of the address. */
    instead: new Map<string, () => Response>(),
    /** The headers that the site sends with a file. */
    siteHeaders: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'ETag',
      ETag: '"1f"',
    } as Record<string, string>,
    fetch: ((url: string, init?: RequestInit) => {
      web.asked.push(url);
      const instead = [...web.instead].find(([part]) => url.includes(part))?.[1];
      const answer = instead === undefined ? usual(url) : instead();
      return Promise.resolve(init?.method === 'HEAD' ? new Response(null, answer) : answer);
    }) as typeof fetch,
    log: (line: string) => {
      web.lines.push(line);
    },
    client: () => politeClient({ everyMs: 100, fetch: web.fetch, clock: web.clock, log: web.log }),
    sources: () => ({ apple: web.client(), openLibrary: web.client() }),
  };

  function usual(url: string): Response {
    const [, country, limit, genre] = CHART.exec(url) ?? [];
    if (country !== undefined && genre === undefined)
      return feedAnswer(web.chart(country as ChartCountry).slice(0, Number(limit)));
    if (country !== undefined && genre !== undefined) {
      const books = web.genreChart(country, genre);
      if (books !== undefined) return feedAnswer(books);
      if (!genreFeeds.has(genre)) genreFeeds.set(genre, feedText(booksOfGenre(genre)));
      return new Response(genreFeeds.get(genre));
    }
    if (url.startsWith('https://openlibrary.org/trending/weekly.json'))
      return new Response(JSON.stringify({ works: web.trending }));
    if (url.startsWith(`${SITE}/`)) return published(url.slice(SITE.length + 1));
    throw new Error(`Nobody may ask for ${url}`);
  }

  function published(path: string): Response {
    const headers = web.siteHeaders;
    const file = web.site.get(path || 'index.html');
    if (file !== undefined) return new Response(file, { headers });
    const notFound = web.site.get('404.html');
    const start = web.site.get('index.html');
    // Without a page for what is missing, Pages takes a site for an app: every address is its start.
    return notFound === undefined && start !== undefined
      ? new Response(start, { headers })
      : new Response(notFound ?? '', { status: 404, headers });
  }
  return web;
}

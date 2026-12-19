// Mocks openlibrary.org and covers.openlibrary.org for the editions screen (P3-6), from the
// committed fixtures in tests/fixtures/openlibrary/ and synthetic edition lists. The real network
// is never reached: pair it with `test.use({ serviceWorkers: 'block' })`, because in WebKit the
// app's service worker carries cross-origin requests past `page.route`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

const fixture = (name: string) =>
  JSON.parse(readFileSync(join('tests', 'fixtures', 'openlibrary', name), 'utf8')) as unknown;

// A 1x1 transparent PNG: what every cover request answers.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const CORS = { 'access-control-allow-origin': '*' };

export const LONG_EDITION_TITLE = 'Supercalifragilisticexpialidocious'.repeat(4);

/** The Hobbit (work fixture + Tolkien): 60 editions, every 3rd has a cover, #4 has no title/date. */
export const WORK_HOBBIT = 'OL27482W';
export const HOBBIT_TOTAL = 60;
/** Index of the edition without title, publish date and cover in `WORK_HOBBIT`. */
export const BARE_EDITION = 4;
/** The recorded one-page fixture `work-editions-synthetic.json` (3 readable editions). */
export const WORK_FOX = 'OL45804W';
/** A work whose 30 editions have no cover at all. */
export const WORK_NO_COVERS = 'OL99999001W';
export const NO_COVERS_TOTAL = 30;
/** A work Open Library does not know. */
export const WORK_UNKNOWN = 'OL99999002W';

export interface EditionsMock {
  /** Every request to `/works/<W>/editions.json`, in order. */
  editions: URL[];
  /** Every other openlibrary.org request path. */
  others: string[];
  /** Fail the next N editions requests with `offset=24` with a 500. */
  failSecondPage: number;
  /** Fail every editions request with a 500 until cleared. */
  failAll: boolean;
  /** Abort every request, like a dropped connection. */
  offline: boolean;
}

function editionEntry(work: string, n: number, longTitles: boolean) {
  const bare = work === WORK_HOBBIT && n === BARE_EDITION;
  const covered = work === WORK_HOBBIT && n % 3 === 0;
  const entry: Record<string, unknown> = {
    key: `/books/OL${8000000 + n}M`,
    type: { key: '/type/edition' },
    works: [{ key: `/works/${work}` }],
    isbn_13: [`978000000${String(1000 + n)}`.slice(0, 13)],
    revision: 1,
  };
  if (bare) return entry;
  entry.title = longTitles && n === 1 ? LONG_EDITION_TITLE : `Edition ${n} of the work`;
  entry.publish_date = `May ${1950 + (n % 60)}`;
  entry.publishers = [longTitles && n === 1 ? LONG_EDITION_TITLE : `Press ${n}`];
  entry.number_of_pages = 100 + n;
  if (covered) entry.covers = [8100000 + n, -1];
  return entry;
}

function editionsBody(work: string, url: URL, longTitles: boolean) {
  const offset = Number(url.searchParams.get('offset') ?? '0');
  const limit = Number(url.searchParams.get('limit') ?? '24');
  const total = work === WORK_HOBBIT ? HOBBIT_TOTAL : NO_COVERS_TOTAL;
  const count = Math.max(0, Math.min(limit, total - offset));
  return {
    links: { self: `/works/${work}/editions.json` },
    size: total,
    entries: Array.from({ length: count }, (_, i) => editionEntry(work, offset + i, longTitles)),
  };
}

export async function mockOpenLibraryEditions(
  page: Page,
  options: { longTitles?: boolean } = {},
): Promise<EditionsMock> {
  const longTitles = options.longTitles ?? false;
  const mock: EditionsMock = {
    editions: [],
    others: [],
    failSecondPage: 0,
    failAll: false,
    offline: false,
  };
  await page.route('https://covers.openlibrary.org/**', (route) =>
    mock.offline
      ? route.abort('internetdisconnected')
      : route.fulfill({ status: 200, contentType: 'image/png', headers: CORS, body: PNG }),
  );
  await page.route('https://openlibrary.org/**', (route) => {
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify(body),
      });
    if (mock.offline) return route.abort('internetdisconnected');
    const editions = /^\/works\/(OL\d+W)\/editions\.json$/.exec(url.pathname);
    if (editions) {
      const work = editions[1]!;
      mock.editions.push(url);
      if (mock.failAll) return json(500, {});
      if (url.searchParams.get('offset') === '24' && mock.failSecondPage > 0) {
        mock.failSecondPage--;
        return json(500, {});
      }
      if (work === WORK_FOX) {
        // The recorded shape: one page of 5 entries that says it has 12 (the rest are empty).
        return url.searchParams.get('offset') === '0'
          ? json(200, fixture('work-editions-synthetic.json'))
          : json(200, { links: {}, size: 12, entries: [] });
      }
      if (work === WORK_HOBBIT || work === WORK_NO_COVERS) {
        return json(200, editionsBody(work, url, longTitles));
      }
      return json(404, {});
    }
    mock.others.push(url.pathname);
    if (url.pathname === `/works/${WORK_HOBBIT}.json`)
      return json(200, fixture('work-hobbit.json'));
    if (url.pathname === `/works/${WORK_FOX}.json`) {
      return json(200, fixture('work-fantastic-mr-fox.json'));
    }
    if (url.pathname === '/authors/OL26320A.json') return json(200, fixture('author-tolkien.json'));
    return json(404, {});
  });
  return mock;
}

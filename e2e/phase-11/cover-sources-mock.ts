// Every host of the online cover search, made up: the three shops, Apple's search and pictures,
// Open Library's search and covers. The real network is never reached: any other host is refused.
// Every request that leaves the app's own origin is noted, with what went with it.
import type { BrowserContext, Page, Route } from '@playwright/test';
import { sampleCover } from '../helpers/library';

export const SHOP_HOSTS = [
  'm.media-amazon.com',
  'images.penguinrandomhouse.com',
  'imagessl3.casadellibro.com',
] as const;
export const SOURCE_HOSTS = [
  ...SHOP_HOSTS,
  'itunes.apple.com',
  'is1-ssl.mzstatic.com',
  'openlibrary.org',
  'covers.openlibrary.org',
] as const;

export interface Asked {
  url: string;
  host: string;
  referer: string | undefined;
  cookie: string | undefined;
}

export interface SourcesMock {
  /** Requests to other origins, in order. */
  asked: Asked[];
  /** Those of the given hosts answer 500. */
  failing: Set<string>;
  /** Books each search finds, per source. */
  count: number;
  /** A request whose address matches waits until `release()`. */
  hold: (match: RegExp) => () => void;
  /** The picture served for Apple's book `n` and Open Library's cover `100 + n`. */
  picture: (n: number) => Buffer;
}

const CORS = { 'access-control-allow-origin': '*' };

export async function mockCoverSources(page: Page): Promise<SourcesMock> {
  const held: { match: RegExp; open: Promise<void> }[] = [];
  const mock: SourcesMock = {
    asked: [],
    failing: new Set(),
    count: 4,
    hold(match) {
      let release = () => {};
      held.push({ match, open: new Promise<void>((resolve) => (release = resolve)) });
      return release;
    },
    picture: (n) => sampleCover(((n % 4) + 1) as 1 | 2 | 3 | 4),
  };

  const numbers = () => Array.from({ length: mock.count }, (_, i) => i + 1);
  const json = (route: Route, body: unknown) =>
    route.fulfill({ headers: CORS, json: body as object });
  const image = (route: Route, body: Buffer) =>
    route.fulfill({ headers: CORS, contentType: 'image/jpeg', body });

  await page.route(/^https:\/\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = await request.allHeaders().catch(() => request.headers());
    mock.asked.push({
      url: url.href,
      host: url.hostname,
      referer: headers['referer'],
      cookie: headers['cookie'],
    });
    for (const wait of held) if (wait.match.test(url.href)) await wait.open;
    // A request the app gave up meanwhile cannot be answered any more.
    const answer = async () => {
      if (mock.failing.has(url.hostname)) return route.fulfill({ status: 500, headers: CORS });
      switch (url.hostname) {
        case 'm.media-amazon.com':
          return image(route, mock.picture(1));
        case 'images.penguinrandomhouse.com':
          // The number that no book has: what Penguin shows for none.
          return url.pathname.endsWith('9789999999991')
            ? route.fulfill({ status: 404, headers: CORS })
            : image(route, mock.picture(2));
        case 'imagessl3.casadellibro.com':
          return route.fulfill({ status: 404, headers: CORS });
        case 'itunes.apple.com':
          return json(route, {
            results: numbers().map((n) => ({
              trackName: `Dune ${n}`,
              artistName: 'Frank Herbert',
              artworkUrl100: `https://is1-ssl.mzstatic.com/image/thumb/Publication/v4/ab/cd/ef/book${n}.jpg/100x100bb.jpg`,
            })),
          });
        case 'is1-ssl.mzstatic.com':
          return image(route, mock.picture(Number(/book(\d+)\.jpg/.exec(url.pathname)?.[1] ?? 0)));
        case 'openlibrary.org':
          return url.pathname === '/search.json'
            ? json(route, {
                docs: numbers().map((n) => ({
                  key: `/works/OL${n}W`,
                  title:
                    n === 1 ? 'Dune, the first book of a very long saga of the desert' : 'Dune',
                  author_name: ['Frank Herbert'],
                  cover_i: 100 + n,
                })),
              })
            : route.fulfill({ status: 404, headers: CORS });
        case 'covers.openlibrary.org':
          return image(route, mock.picture(Number(/id\/(\d+)-/.exec(url.pathname)?.[1] ?? 0)));
        default:
          return route.abort();
      }
    };
    await answer().catch(() => undefined);
  });
  return mock;
}

/** A cookie on every source, so that a request that would take one is seen to. */
export const putCookies = (context: BrowserContext) =>
  context.addCookies(
    SOURCE_HOSTS.map((host) => ({
      name: 'reader',
      value: 'me',
      domain: host,
      path: '/',
      secure: true,
      sameSite: 'None' as const,
    })),
  );

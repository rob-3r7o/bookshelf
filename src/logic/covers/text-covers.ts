// Covers found by words: Apple Books and Open Library (no Dart counterpart). Everything in their
// answers is checked: an id or a path that reaches an address is, and texts are cut.
import { appleCoverUrl, isCoverPath } from '../../model/discover/charts';
import { chartCountryFor, isChartCountry } from '../../model/discover/countries';
import { plainText } from '../../model/discover/text-key';
import {
  OPEN_LIBRARY_BASE_URL,
  OPEN_LIBRARY_COVERS_BASE_URL,
  type RequestOptions,
} from '../../resources/open-library-service';
import { olFailure, serviceOf, type OlDeps, type OlFailure } from '../open-library/types';
import { isRecord } from '../persist';
import type { TextHit } from './types';

export type TextAnswer = { kind: 'found'; hits: TextHit[] } | OlFailure;

const APPLE_SEARCH = 'https://itunes.apple.com';
export const TEXT_LIMIT = 24;
const MAX_TEXT = 300;

/** Apple's shop: Discover's country if one was chosen, else the browser's, as Discover does. */
export function coverCountry(chosen: string | null): string {
  return isChartCountry(chosen) ? chosen : chartCountryFor(globalThis.navigator?.languages ?? []);
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim().slice(0, MAX_TEXT) : '';

const listOf = (body: string, key: string): Record<string, unknown>[] => {
  const json: unknown = JSON.parse(body);
  const list = isRecord(json) ? json[key] : undefined;
  if (!Array.isArray(list)) throw new Error(`no list of ${key}`);
  return list.filter(isRecord);
};

/** `…mzstatic.com/image/thumb/<path>/100x100bb.jpg` → the path, when it is one of Apple's. */
function applePath(artwork: unknown): string | null {
  if (typeof artwork !== 'string') return null;
  const path = /^https:\/\/is\d(?:-ssl)?\.mzstatic\.com\/image\/thumb\/(.+)\/[^/]+$/.exec(
    artwork,
  )?.[1];
  return isCoverPath(path) ? path : null;
}

/** Chinese, Japanese and Thai are written without spaces: no word can be cut out of them. */
const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/u;

/**
 * Apple fills its answer with books that have nothing to do with the words: whether a book's title
 * or author has one of them, without case and accents. Short words say too little, and words that
 * are all short leave nothing to judge by.
 */
function namedBy(words: string): (title: string, author: string) => boolean {
  const searched = plainText(words)
    .split(' ')
    .filter((word) => word.length >= (UNSPACED.test(word) ? 2 : 3));
  if (searched.length === 0) return () => true;
  return (title, author) => {
    const names = [plainText(title), plainText(author)];
    const whole = new Set(names.flatMap((name) => name.split(' ')));
    const joined = names.map((name) => name.replaceAll(' ', ''));
    return searched.some((word) =>
      UNSPACED.test(word)
        ? // Either inside the other: the words may be typed as one.
          joined.some((name) => name.includes(word) || (name.length > 1 && word.includes(name)))
        : whole.has(word),
    );
  };
}

function appleHits(body: string, words: string): TextHit[] {
  const named = namedBy(words);
  const hits = new Map<string, TextHit>();
  for (const book of listOf(body, 'results')) {
    const path = applePath(book.artworkUrl100);
    const title = text(book.trackName);
    const author = text(book.artistName);
    if (path === null || title === '' || !named(title, author)) continue;
    hits.set(path, {
      kind: 'text',
      key: `apple:${path}`,
      source: 'apple',
      title,
      author,
      target: { apple: path },
      thumb: appleCoverUrl(path, 200, 300),
    });
  }
  return [...hits.values()].slice(0, TEXT_LIMIT);
}

function openLibraryHits(body: string): TextHit[] {
  const hits = new Map<number, TextHit>();
  for (const doc of listOf(body, 'docs')) {
    const id = doc.cover_i;
    const title = text(doc.title);
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || title === '') continue;
    const authors = Array.isArray(doc.author_name) ? doc.author_name.map(text) : [];
    hits.set(id, {
      kind: 'text',
      key: `openlibrary:${id}`,
      source: 'openlibrary',
      title,
      author: authors.filter(Boolean).join(', ').slice(0, MAX_TEXT),
      target: { coverId: id },
      thumb: `${OPEN_LIBRARY_COVERS_BASE_URL}/b/id/${id}-M.jpg`,
    });
  }
  return [...hits.values()].slice(0, TEXT_LIMIT);
}

async function search(
  url: string,
  origin: string,
  parse: (body: string) => TextHit[],
  deps: OlDeps,
): Promise<TextAnswer> {
  const options: RequestOptions = { quiet: true, ...(deps.signal ? { signal: deps.signal } : {}) };
  const response = await serviceOf(deps).tryJson(url, options, parse, origin);
  return response.ok ? { kind: 'found', hits: response.value } : olFailure(response.reason);
}

export function appleCovers(
  words: string,
  country: string,
  deps: OlDeps = {},
): Promise<TextAnswer> {
  const params = new URLSearchParams({
    term: words,
    country,
    media: 'ebook',
    limit: String(TEXT_LIMIT),
  });
  return search(
    `${APPLE_SEARCH}/search?${params.toString()}`,
    APPLE_SEARCH,
    (body) => appleHits(body, words),
    deps,
  );
}

export function openLibraryCovers(words: string, deps: OlDeps = {}): Promise<TextAnswer> {
  const params = new URLSearchParams({ q: words, limit: String(TEXT_LIMIT) });
  // The field list is a constant; its commas stay literal.
  return search(
    `${OPEN_LIBRARY_BASE_URL}/search.json?${params.toString()}&fields=key,title,author_name,cover_i`,
    OPEN_LIBRARY_BASE_URL,
    openLibraryHits,
    deps,
  );
}

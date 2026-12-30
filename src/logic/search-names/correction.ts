// When the results of a search in Open Library do not fit what was typed, and what Apple's shop, which
// forgives typing mistakes, would call it. (plans/search-upgrade.md) No Dart counterpart.
import { OLSearchType } from '../../core/constants/enums/ol-search-type';
import type { OLSearchResultDoc } from '../../model/ol-search-result';
import { serviceOf, type OlDeps } from '../open-library/types';
import { isRecord } from '../persist';
import type { Correction, NameScope } from './names-index';
import { align, corrected, stepsOf, wordsOf } from './spelling';

/** Null for a search that is no name: it is never corrected, and has no suggestions. */
export function scopeOf(type: OLSearchType): NameScope | null {
  if (type === OLSearchType.general) return 'all';
  if (type === OLSearchType.title) return 'title';
  return type === OLSearchType.author ? 'author' : null;
}

/** Quotes and the signs of Open Library's own search language: whoever types them means them. */
const MEANT = /["“”„«»:*?~^()[\]{}]/;
/** Written without spaces: there are no words to compare. */
const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/u;
const LOOKED_AT = 10;

/** Whether a text can have been misspelled. */
export const isSpellable = (text: string): boolean =>
  !MEANT.test(text) && !UNSPACED.test(text) && /\p{L}{2}/u.test(text);

/** None of the first results has all the words that were searched for. */
export function isPoor(
  docs: readonly OLSearchResultDoc[],
  text: string,
  scope: NameScope,
): boolean {
  const words = wordsOf(text);
  return !docs.slice(0, LOOKED_AT).some((doc) => {
    const title = scope === 'author' ? [] : [doc.title, doc.subtitle];
    const names = scope === 'title' ? [] : (doc.authorName ?? []);
    const has = new Set([...title, ...names].flatMap((name) => wordsOf(name ?? '')));
    return words.every((word) => has.has(word));
  });
}

const APPLE = 'https://itunes.apple.com';
const APPLE_LIMIT = 10;

/** Apple's first books: only how their names write the words that were typed is taken from them. */
export async function appleSpelling(
  text: string,
  scope: NameScope,
  country: string,
  deps: OlDeps = {},
): Promise<Correction | null> {
  const params = new URLSearchParams({
    term: text,
    country,
    media: 'ebook',
    limit: String(APPLE_LIMIT),
  });
  const parse = (body: string): string[] => {
    const json: unknown = JSON.parse(body);
    const books = isRecord(json) && Array.isArray(json.results) ? json.results : [];
    const field = (value: unknown) => (typeof value === 'string' ? value.slice(0, 300) : '');
    return books.filter(isRecord).flatMap((book) => {
      const [title, author] = [field(book.trackName), field(book.artistName)];
      if (scope === 'title') return [title];
      return scope === 'author' ? [author] : [title, author, `${title} ${author}`];
    });
  };
  const answer = await serviceOf(deps).tryJson(
    `${APPLE}/search?${params.toString()}`,
    { quiet: true, ...(deps.signal ? { signal: deps.signal } : {}) },
    parse,
    APPLE,
  );
  if (!answer.ok) return null;
  const words = wordsOf(text);
  let best: { name: string; found: NonNullable<ReturnType<typeof align>> } | null = null;
  for (const name of answer.value) {
    const found = align(words, wordsOf(name));
    if (!found) continue;
    // Somebody writes it like this: it is no mistake.
    if (found.changes.length === 0) return null;
    if (best === null || stepsOf(found) < stepsOf(best.found)) best = { name, found };
  }
  return best && { text: corrected(text, best.found, best.name), isSure: false };
}

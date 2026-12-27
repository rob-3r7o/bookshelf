// The state of one search dialog: which source is asked, what has come, in which order
// (plans/phase-11.md, decision 2). No React.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { canonicalIsbn } from '../../resources/open-library-ids';
import type { OpenLibraryService } from '../../resources/open-library-service';
import type { DecodeImage } from '../open-library/decode-image';
import type { OlFailure } from '../open-library/types';
import type { Digest } from './checked-cover';
import { shopCovers, shopsFor } from './shop-covers';
import { appleCovers, openLibraryCovers, type TextAnswer } from './text-covers';
import {
  SHOPS,
  TEXT_SOURCES,
  type CoverHit,
  type CoverSearchOptions,
  type CoverSearchState,
  type CoverSource,
  type Shop,
  type ShopHit,
  type SourceState,
  type TextHit,
  type TextSource,
} from './types';

export const MAX_QUERY = 256;

export interface CoverSearchDeps {
  fetch?: typeof fetch;
  decode?: DecodeImage;
  digest?: Digest;
  service?: OpenLibraryService;
}

const SOURCES: readonly CoverSource[] = [...SHOPS, ...TEXT_SOURCES];
const IDLE = Object.fromEntries(SOURCES.map((source) => [source, 'idle'])) as Record<
  CoverSource,
  SourceState
>;

export function createCoverSearchStore(
  options: CoverSearchOptions,
  deps: CoverSearchDeps = {},
): StoreApi<CoverSearchState> {
  const bookIsbn = canonicalIsbn(options.isbn);
  const sources = { ...IDLE };
  const failures: Partial<Record<CoverSource, OlFailure>> = {};
  let shopHits: Partial<Record<Shop, ShopHit>> = {};
  let textHits: Record<TextSource, TextHit[]> = { apple: [], openlibrary: [] };
  /** The number the shops are asked about; its covers stay while only the words change. */
  let shopIsbn: string | null = null;
  let shopAbort = new AbortController();
  let textAbort = new AbortController();
  let closed = false;

  return createStore<CoverSearchState>((set, get) => {
    /** By ISBN first, then Apple and Open Library in turn. */
    const inOrder = (): CoverHit[] => {
      const hits: CoverHit[] = SHOPS.flatMap((shop) => shopHits[shop] ?? []);
      const { apple, openlibrary } = textHits;
      for (let i = 0; i < Math.max(apple.length, openlibrary.length); i++)
        for (const hit of [apple[i], openlibrary[i]]) if (hit) hits.push(hit);
      return hits;
    };
    const failureOfAll = (): OlFailure | null => {
      const asked = SOURCES.filter((s) => !['idle', 'skipped'].includes(sources[s]));
      if (asked.length === 0 || !asked.every((s) => sources[s] === 'failed')) return null;
      const all = asked.map((s) => failures[s]!);
      // Offline only when every one of them could not be reached.
      return all.find((failure) => !failure.offline) ?? all[0]!;
    };
    const publish = () =>
      set({
        sources: { ...sources },
        hits: inOrder(),
        searching: SOURCES.some((s) => sources[s] === 'loading'),
        failure: failureOfAll(),
      });
    const failed = (source: CoverSource, failure: OlFailure) => {
      sources[source] = 'failed';
      failures[source] = failure;
    };

    const askShops = async (isbn: string, shops: readonly Shop[]) => {
      const { signal } = shopAbort;
      const answers = shopCovers(isbn, {
        signal,
        shops,
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        ...(deps.decode ? { decode: deps.decode } : {}),
        ...(deps.digest ? { digest: deps.digest } : {}),
      });
      for await (const { source, result } of answers) {
        if (signal.aborted) return;
        if (result.kind === 'error') failed(source, result);
        else {
          sources[source] = 'done';
          if (result.kind === 'found')
            shopHits[source] = {
              kind: 'shop',
              key: `${source}:${isbn}`,
              source,
              cover: result.cover,
            };
        }
        publish();
      }
    };

    const askText = async (source: TextSource, words: string) => {
      const { signal } = textAbort;
      const request = {
        signal,
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        ...(deps.service ? { service: deps.service } : {}),
      };
      const answer: TextAnswer =
        source === 'apple'
          ? await appleCovers(words, options.country, request)
          : await openLibraryCovers(words, request);
      if (signal.aborted) return;
      if (answer.kind === 'error') failed(source, answer);
      else {
        sources[source] = 'done';
        textHits[source] = answer.hits;
      }
      publish();
    };

    const search = (typed: string) => {
      if (closed) return;
      const words = typed.trim().slice(0, MAX_QUERY);
      const typedIsbn = canonicalIsbn(words);
      const isbn = typedIsbn ?? bookIsbn;

      textAbort.abort();
      textAbort = new AbortController();
      textHits = { apple: [], openlibrary: [] };

      let shops: Shop[];
      if (isbn !== shopIsbn) {
        shopAbort.abort();
        shopAbort = new AbortController();
        shopIsbn = isbn;
        shopHits = {};
        shops = shopsFor(isbn);
        for (const shop of SHOPS) sources[shop] = 'skipped';
      } else {
        // The same number: what has come stays, what is coming goes on, what failed is asked again.
        shops = SHOPS.filter((shop) => sources[shop] === 'failed');
        if (isbn === null) for (const shop of SHOPS) sources[shop] = 'skipped';
      }
      for (const shop of shops) sources[shop] = 'loading';
      const byWords = typedIsbn === null && words !== '';
      for (const source of TEXT_SOURCES) sources[source] = byWords ? 'loading' : 'skipped';

      set({ query: words });
      publish();
      if (isbn !== null && shops.length > 0) void askShops(isbn, shops);
      if (byWords) for (const source of TEXT_SOURCES) void askText(source, words);
    };

    return {
      query: null,
      sources: { ...IDLE },
      hits: [],
      searching: false,
      failure: null,
      search,
      retry() {
        const { query } = get();
        if (query !== null) search(query);
      },
      close() {
        closed = true;
        shopAbort.abort();
        textAbort.abort();
      },
    };
  });
}

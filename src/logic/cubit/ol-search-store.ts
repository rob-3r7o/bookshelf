// Open Library search state (plans/phase-3.md contract 6). Dart keeps the chip in the app-wide
// `OpenLibrarySearchBloc` (main.dart:128-142) and the results in the screen's PagingController
// (search_ol_screen.dart:140-184), which lives while the form is pushed on top. The web unmounts
// the page, so results are kept here per (query, type) for the session: Back from the form or the
// editions page shows them at once. Dart's stale-result timestamp becomes a request token plus an
// AbortController; a new search aborts the previous one.
//
// Term searches only (general, title, author): the ISBN chip opens the form through
// `lookupIsbn`, as `_searchByISBN` does, and never lists results.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { OLSearchType } from '../../core/constants/enums/ol-search-type';
import type { OLSearchResult, OLSearchResultDoc } from '../../model/ol-search-result';
import type { GetResultsParams, ServiceResult } from '../../resources/open-library-service';
import { olFailure, serviceOf, type OlFailure } from '../open-library/types';

/** Dart's PagedListView page (search_ol_screen.dart:140). */
export const OL_SEARCH_PAGE_SIZE = 10;
/** Searches kept for the session; the least recently used beyond this are dropped. */
export const OL_SEARCH_CACHE_SIZE = 20;

export type OlSearchStatus = 'idle' | 'loading' | 'loaded' | 'empty' | 'error';

export interface OlSearchEntry {
  query: string;
  type: OLSearchType;
  status: Exclude<OlSearchStatus, 'idle'>;
  docs: OLSearchResultDoc[];
  numFound: number | null;
  /** Offset of the next page; null when the list has ended. */
  nextOffset: number | null;
  loadingMore: boolean;
  /** First page failed (`status === 'error'`) or the last next page failed. */
  error: OlFailure | null;
}

export interface OlSearchState {
  /** Chip choice; kept for the session like Dart's app-wide bloc. Default general. */
  type: OLSearchType;
  /** The search on screen; null before the first one (Dart's `searchActivated` false). */
  current: OlSearchEntry | null;
  setType(type: OLSearchType): void;
  /**
   * Shows `(query, type)`: from the session cache when it loaded, else a new request. An empty
   * query clears the screen. The ISBN type is not a term search and is refused (returns false).
   */
  search(query: string, type?: OLSearchType): boolean;
  /** Next page of the current search (no-op when loading, ended, or after a failure: see retry). */
  loadMore(): void;
  /** Re-runs what failed: the first page, or the next page. */
  retry(): void;
  /** Aborts the current request (page unmount); the entry keeps what it loaded. */
  cancel(): void;
}

export type SearchFetch = (
  params: GetResultsParams,
  signal: AbortSignal,
) => Promise<ServiceResult<OLSearchResult>>;

export const defaultSearchFetch: SearchFetch = (params, signal) =>
  serviceOf(undefined).tryGetResults(params, { signal });

const keyOf = (query: string, type: OLSearchType) => `${type}\u0000${query}`;

export function createOlSearchStore(
  fetch: SearchFetch = defaultSearchFetch,
): StoreApi<OlSearchState> {
  const cache = new Map<string, OlSearchEntry>();
  let token = 0;
  let abort: AbortController | null = null;

  return createStore<OlSearchState>((set, get) => {
    const put = (entry: OlSearchEntry) => {
      const key = keyOf(entry.query, entry.type);
      cache.delete(key); // re-insert: most recently used last
      cache.set(key, entry);
      while (cache.size > OL_SEARCH_CACHE_SIZE) cache.delete(cache.keys().next().value!);
      if (get().current && keyOf(get().current!.query, get().current!.type) === key) {
        set({ current: entry });
      }
    };
    const begin = () => {
      abort?.abort();
      abort = new AbortController();
      return { mine: ++token, signal: abort.signal };
    };
    const fetchPage = async (entry: OlSearchEntry, offset: number) => {
      const { mine, signal } = begin();
      const res = await fetch(
        { query: entry.query, searchType: entry.type, offset, limit: OL_SEARCH_PAGE_SIZE },
        signal,
      ).catch(() => ({ ok: false, reason: 'network' }) as const);
      if (mine !== token) return; // superseded or cancelled
      abort = null;
      const key = keyOf(entry.query, entry.type);
      const latest = cache.get(key) ?? entry;
      if (!res.ok) {
        const error = olFailure(res.reason);
        put(
          offset === 0
            ? { ...latest, status: 'error', error, loadingMore: false }
            : { ...latest, error, loadingMore: false },
        );
        return;
      }
      const page = res.value;
      const docs = offset === 0 ? page.docs : [...latest.docs, ...page.docs];
      const numFound = page.numFound ?? latest.numFound;
      const end = offset + page.docs.length;
      // Ends at numFound (saves Dart's extra empty request) or at a short page.
      const more =
        page.docs.length > 0 &&
        (numFound !== null ? end < numFound : page.docs.length >= OL_SEARCH_PAGE_SIZE);
      put({
        ...latest,
        docs,
        numFound,
        status: docs.length === 0 ? 'empty' : 'loaded',
        nextOffset: more ? end : null,
        loadingMore: false,
        error: null,
      });
    };

    const nextPage = () => {
      const cur = get().current;
      if (!cur || cur.status !== 'loaded' || cur.loadingMore || cur.nextOffset === null) return;
      const next = { ...cur, loadingMore: true, error: null };
      set({ current: next });
      put(next);
      void fetchPage(next, cur.nextOffset);
    };

    return {
      type: OLSearchType.general,
      current: null,
      setType: (type) => set({ type }),
      search: (raw, type = get().type) => {
        if (type === OLSearchType.isbn || type === OLSearchType.openlibraryId) return false;
        const query = raw.trim();
        if (type !== get().type) set({ type });
        if (query.length === 0) {
          get().cancel();
          set({ current: null });
          return true;
        }
        const cur = get().current;
        // Already showing this search with a request running (an effect re-run): leave it be.
        if (cur && abort && keyOf(cur.query, cur.type) === keyOf(query, type)) return true;
        const cached = cache.get(keyOf(query, type));
        get().cancel(); // the previous search, if still running
        if (cached && (cached.status === 'loaded' || cached.status === 'empty')) {
          // A next page interrupted by leaving the page is no longer loading.
          const shown = cached.loadingMore ? { ...cached, loadingMore: false } : cached;
          set({ current: shown });
          put(shown);
          return true;
        }
        const entry: OlSearchEntry = {
          query,
          type,
          status: 'loading',
          docs: [],
          numFound: null,
          nextOffset: null,
          loadingMore: false,
          error: null,
        };
        set({ current: entry });
        put(entry);
        void fetchPage(entry, 0);
        return true;
      },
      loadMore: () => {
        const cur = get().current;
        // After a failure only Retry asks again (decision 5): a scroll observer must not.
        if (cur?.error) return;
        nextPage();
      },
      retry: () => {
        const cur = get().current;
        if (!cur) return;
        if (cur.status === 'error') {
          const entry = { ...cur, status: 'loading' as const, error: null };
          set({ current: entry });
          put(entry);
          void fetchPage(entry, 0);
        } else if (cur.error) {
          nextPage();
        }
      },
      cancel: () => {
        token++;
        abort?.abort();
        abort = null;
        const cur = get().current;
        // A first page that never arrived is forgotten, so the next visit asks again.
        if (cur?.status === 'loading') cache.delete(keyOf(cur.query, cur.type));
        else if (cur?.loadingMore) put({ ...cur, loadingMore: false });
      },
    };
  });
}

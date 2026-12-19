// Editions of a work (plans/phase-3.md decision 4, contract 6). Dart fetches one edition per page
// from the search doc's `edition_key` list and filters "only with covers" after each fetch, with a
// workaround loop that skips and repeats editions (search_ol_editions_screen.dart:42-54,
// inventory §4.2). Bookshelf pages `/works/<OL…W>/editions.json` instead, keeps the raw pages per
// work for the session (Back from the form shows them at once) and filters on the client: with the
// filter on it keeps fetching until enough cards show or the list ends. Open Library's order.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { OLEditionResult } from '../../model/ol-edition-result';
import { fetchEditions, type EditionsPageResult } from '../open-library/fetch-editions';
import { firstUsableCoverId } from '../open-library/map-book';
import { olFailure, type OlFailure } from '../open-library/types';

/** Editions per request (decision 4: 20-50 per request instead of one). */
export const OL_EDITIONS_PAGE_SIZE = 24;
/** Cards a load aims to add (Dart prefetched about 12 ahead, `invisibleItemsThreshold`). */
export const OL_EDITIONS_TARGET = 12;
/** Requests one load may make while the filter hides cards (then "Load more" continues). */
export const OL_EDITIONS_MAX_REQUESTS = 8;
/** Works kept for the session. */
export const OL_EDITIONS_CACHE_SIZE = 10;

export interface OlEditionsEntry {
  work: string;
  /** Every edition fetched so far, unfiltered. */
  editions: OLEditionResult[];
  /** Total from the server, when it said. */
  size: number | null;
  /** Next request offset; null when the list has ended. */
  nextOffset: number | null;
  /** `loading`: the first load runs (nothing shown yet). */
  status: 'loading' | 'loaded' | 'not-found' | 'error';
  loadingMore: boolean;
  /** The last load failed (first page when `status === 'error'`). */
  error: OlFailure | null;
}

export interface OlEditionsState {
  /** "Only editions with covers" switch; kept for the session. */
  onlyWithCovers: boolean;
  current: OlEditionsEntry | null;
  /** Shows `work`'s editions: from the session cache, else loads the first cards. */
  open(work: string): void;
  setOnlyWithCovers(v: boolean): void;
  /** Loads until about OL_EDITIONS_TARGET more cards show, or the list ends. */
  loadMore(): void;
  retry(): void;
  /** Aborts the running load (page unmount); what was loaded stays. */
  cancel(): void;
}

export type EditionsFetch = (
  work: string,
  offset: number,
  limit: number,
  signal: AbortSignal,
) => Promise<EditionsPageResult>;

export const defaultEditionsFetch: EditionsFetch = (work, offset, limit, signal) =>
  fetchEditions(work, offset, limit, { signal });

/** The cards shown for `entry` under the switch. */
export function visibleEditions(
  entry: OlEditionsEntry | null,
  onlyWithCovers: boolean,
): OLEditionResult[] {
  if (!entry) return [];
  return onlyWithCovers ? entry.editions.filter(hasCover) : entry.editions;
}

/** Use the same cover id that choosing the edition will prefill. */
export function hasCover(e: OLEditionResult): boolean {
  return firstUsableCoverId(e.covers) !== null;
}

export function createOlEditionsStore(
  fetch: EditionsFetch = defaultEditionsFetch,
): StoreApi<OlEditionsState> {
  const cache = new Map<string, OlEditionsEntry>();
  let token = 0;
  let abort: AbortController | null = null;

  return createStore<OlEditionsState>((set, get) => {
    const put = (entry: OlEditionsEntry) => {
      cache.delete(entry.work);
      cache.set(entry.work, entry);
      while (cache.size > OL_EDITIONS_CACHE_SIZE) cache.delete(cache.keys().next().value!);
      if (get().current?.work === entry.work) set({ current: entry });
    };

    /** Fetches pages until `target` more cards are visible (under the switch) or the list ends. */
    const load = async (start: OlEditionsEntry) => {
      abort?.abort();
      const controller = new AbortController();
      abort = controller;
      const mine = ++token;
      // Cards added by this load, counted under the switch as it is now (it may change meanwhile).
      const startCount = start.editions.length;
      const added = (e: OlEditionsEntry) => {
        const only = get().onlyWithCovers;
        const all = e.editions.slice(startCount);
        return only ? all.filter(hasCover).length : all.length;
      };
      let entry = start;
      for (let requests = 1; ; requests++) {
        const offset = entry.nextOffset ?? 0;
        const res = await fetch(entry.work, offset, OL_EDITIONS_PAGE_SIZE, controller.signal).catch(
          () => olFailure('network'),
        );
        if (mine !== token) return;
        if (res.kind !== 'page') {
          const first = entry.editions.length === 0 && entry.status !== 'loaded';
          entry = {
            ...entry,
            loadingMore: false,
            ...(res.kind === 'not-found'
              ? first
                ? { status: 'not-found', error: null }
                : { nextOffset: null, error: null }
              : first
                ? { status: 'error', error: res }
                : { error: res }),
          };
          break;
        }
        entry = {
          ...entry,
          editions: [...entry.editions, ...res.editions],
          size: res.size ?? entry.size,
          nextOffset: res.nextOffset,
          status: 'loaded',
          error: null,
        };
        put({ ...entry, loadingMore: true });
        if (res.nextOffset === null || added(entry) >= OL_EDITIONS_TARGET) break;
        if (requests >= OL_EDITIONS_MAX_REQUESTS) break;
      }
      abort = null;
      put({ ...entry, loadingMore: false });
    };

    const nextPage = () => {
      const cur = get().current;
      if (!cur || cur.status !== 'loaded' || cur.loadingMore || cur.nextOffset === null) return;
      const next = { ...cur, loadingMore: true, error: null };
      put(next);
      void load(next);
    };

    return {
      onlyWithCovers: false,
      current: null,
      open: (work) => {
        // Already showing this work with a load running (an effect re-run): leave it be.
        if (get().current?.work === work && abort) return;
        get().cancel();
        const cached = cache.get(work);
        if (cached && cached.status === 'loaded') {
          const shown = cached.loadingMore ? { ...cached, loadingMore: false } : cached;
          set({ current: shown });
          put(shown);
          return;
        }
        const entry: OlEditionsEntry = {
          work,
          editions: [],
          size: null,
          nextOffset: null,
          status: 'loading',
          loadingMore: true,
          error: null,
        };
        set({ current: entry });
        put(entry);
        void load(entry);
      },
      setOnlyWithCovers: (v) => {
        if (v === get().onlyWithCovers) return;
        set({ onlyWithCovers: v });
        const cur = get().current;
        // Turning the filter on may leave too few cards: fetch more if the list goes on.
        if (v && cur?.status === 'loaded' && !cur.loadingMore && cur.nextOffset !== null) {
          if (visibleEditions(cur, true).length < OL_EDITIONS_TARGET) get().loadMore();
        }
      },
      loadMore: () => {
        // After a failure only Retry asks again (decision 5): a scroll observer must not.
        if (get().current?.error) return;
        nextPage();
      },
      retry: () => {
        const cur = get().current;
        if (!cur) return;
        if (cur.status === 'error') {
          const entry = { ...cur, status: 'loading' as const, loadingMore: true, error: null };
          put(entry);
          void load(entry);
        } else if (cur.error) {
          nextPage();
        }
      },
      cancel: () => {
        token++;
        abort?.abort();
        abort = null;
        const cur = get().current;
        if (!cur) return;
        if (cur.status === 'loading') cache.delete(cur.work);
        else if (cur.loadingMore) put({ ...cur, loadingMore: false });
      },
    };
  });
}

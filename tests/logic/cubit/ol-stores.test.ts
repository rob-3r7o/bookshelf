// P3-5a: Open Library search and editions stores (plans/phase-3.md contract 6, decision 4).
import { describe, expect, it } from 'vitest';
import { OLSearchType } from '../../../src/core/constants/enums/ol-search-type';
import {
  createOlEditionsStore,
  hasCover,
  OL_EDITIONS_MAX_REQUESTS,
  OL_EDITIONS_PAGE_SIZE,
  OL_EDITIONS_TARGET,
  visibleEditions,
  type EditionsFetch,
} from '../../../src/logic/cubit/ol-editions-store';
import {
  createOlSearchStore,
  OL_SEARCH_CACHE_SIZE,
  OL_SEARCH_PAGE_SIZE,
  type SearchFetch,
} from '../../../src/logic/cubit/ol-search-store';
import type { EditionsPageResult } from '../../../src/logic/open-library/fetch-editions';
import { OLEditionResult } from '../../../src/model/ol-edition-result';
import { OLSearchResult, OLSearchResultDoc } from '../../../src/model/ol-search-result';
import type { GetResultsParams, ServiceResult } from '../../../src/resources/open-library-service';

const flush = () => new Promise((r) => setTimeout(r, 0));

/** A fetch whose calls are answered by hand. */
function manualSearch() {
  const calls: {
    params: GetResultsParams;
    signal: AbortSignal;
    resolve: (r: ServiceResult<OLSearchResult>) => void;
  }[] = [];
  const fetch: SearchFetch = (params, signal) =>
    new Promise((resolve) => calls.push({ params, signal, resolve }));
  return { fetch, calls };
}
const docs = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => new OLSearchResultDoc({ key: `/works/OL${from + i + 1}W` }));
const page = (n: number, numFound: number | null, from = 0): ServiceResult<OLSearchResult> => ({
  ok: true,
  value: new OLSearchResult({ docs: docs(n, from), numFound }),
});

describe('ol-search store', () => {
  it('searches, pages until numFound, and stops without an extra request', async () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    store.getState().search('  dune ');
    expect(store.getState().current).toMatchObject({ query: 'dune', status: 'loading' });
    expect(calls[0]!.params).toEqual({
      query: 'dune',
      searchType: OLSearchType.general,
      offset: 0,
      limit: OL_SEARCH_PAGE_SIZE,
    });
    calls[0]!.resolve(page(10, 15));
    await flush();
    expect(store.getState().current).toMatchObject({
      status: 'loaded',
      nextOffset: 10,
      numFound: 15,
    });
    store.getState().loadMore();
    expect(store.getState().current!.loadingMore).toBe(true);
    expect(calls[1]!.params.offset).toBe(10);
    calls[1]!.resolve(page(5, 15, 10));
    await flush();
    expect(store.getState().current).toMatchObject({ nextOffset: null, loadingMore: false });
    expect(store.getState().current!.docs).toHaveLength(15);
    store.getState().loadMore();
    expect(calls).toHaveLength(2);
  });

  it('without numFound a short page ends the list', async () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    store.getState().search('x');
    calls[0]!.resolve(page(3, null));
    await flush();
    expect(store.getState().current!.nextOffset).toBeNull();
  });

  it('no results is empty; an empty query clears the screen', async () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    store.getState().search('zzz');
    calls[0]!.resolve(page(0, 0));
    await flush();
    expect(store.getState().current!.status).toBe('empty');
    store.getState().search('   ');
    expect(store.getState().current).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('a new search aborts the previous one and ignores its late answer', async () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    store.getState().search('first');
    store.getState().search('second');
    expect(calls[0]!.signal.aborted).toBe(true);
    calls[1]!.resolve(page(2, 2));
    calls[0]!.resolve(page(7, 7));
    await flush();
    expect(store.getState().current).toMatchObject({ query: 'second', status: 'loaded' });
    expect(store.getState().current!.docs).toHaveLength(2);
    // The aborted search was never kept: going back to it asks again.
    store.getState().search('first');
    expect(calls).toHaveLength(3);
  });

  it('a search seen this session comes back from memory, by query and type', async () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    store.getState().search('dune');
    calls[0]!.resolve(page(10, 30));
    await flush();
    store.getState().search('dune', OLSearchType.title);
    expect(calls).toHaveLength(2); // another type is another search
    calls[1]!.resolve(page(1, 1));
    await flush();
    store.getState().search('dune', OLSearchType.general);
    expect(calls).toHaveLength(2);
    expect(store.getState().current).toMatchObject({ status: 'loaded', numFound: 30 });
    expect(store.getState().type).toBe(OLSearchType.general);
  });

  it('the cache keeps the most recent searches only', async () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    for (let i = 0; i <= OL_SEARCH_CACHE_SIZE; i++) {
      store.getState().search(`q${i}`);
      calls.at(-1)!.resolve(page(1, 1));
      await flush();
    }
    const before = calls.length;
    store.getState().search(`q${OL_SEARCH_CACHE_SIZE}`);
    expect(calls).toHaveLength(before);
    store.getState().search('q0');
    expect(calls).toHaveLength(before + 1);
  });

  it('errors: a failed first page shows the error and retries; a failed next page keeps the list', async () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    store.getState().search('dune');
    calls[0]!.resolve({ ok: false, reason: 'network' });
    await flush();
    expect(store.getState().current).toMatchObject({
      status: 'error',
      error: { reason: 'network', offline: true },
    });
    store.getState().retry();
    expect(store.getState().current!.status).toBe('loading');
    calls[1]!.resolve(page(10, 20));
    await flush();
    store.getState().loadMore();
    calls[2]!.resolve({ ok: false, reason: 'throttled' });
    await flush();
    expect(store.getState().current).toMatchObject({
      status: 'loaded',
      loadingMore: false,
      error: { reason: 'throttled', offline: false },
    });
    expect(store.getState().current!.docs).toHaveLength(10);
    store.getState().retry();
    expect(calls[3]!.params.offset).toBe(10);
  });

  it('a rejected fetch counts as a network failure', async () => {
    const store = createOlSearchStore(() => Promise.reject(new TypeError('Failed to fetch')));
    store.getState().search('dune');
    await flush();
    expect(store.getState().current!.status).toBe('error');
  });

  it('cancel (unmount) during a next page: the list stays and is not loading on return', async () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    store.getState().search('dune');
    calls[0]!.resolve(page(10, 20));
    await flush();
    store.getState().loadMore();
    store.getState().cancel();
    expect(calls[1]!.signal.aborted).toBe(true);
    calls[1]!.resolve(page(10, 20, 10));
    await flush();
    store.getState().search('dune');
    expect(store.getState().current).toMatchObject({ loadingMore: false, nextOffset: 10 });
    expect(store.getState().current!.docs).toHaveLength(10);
  });

  it('the ISBN and id types are not term searches', () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    expect(store.getState().search('9780441013593', OLSearchType.isbn)).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('the chip choice persists in the store', () => {
    const store = createOlSearchStore(manualSearch().fetch);
    store.getState().setType(OLSearchType.author);
    expect(store.getState().type).toBe(OLSearchType.author);
  });
});

const edition = (i: number, cover: boolean) =>
  new OLEditionResult({ key: `/books/OL${i}M`, covers: cover ? [i] : null });

/** Serves editions from a list; each call is answered when `next()` runs. */
function manualEditions(all: OLEditionResult[]) {
  const calls: { offset: number; signal: AbortSignal; answer: (r?: EditionsPageResult) => void }[] =
    [];
  const fetch: EditionsFetch = (_work, offset, limit, signal) =>
    new Promise((resolve) =>
      calls.push({
        offset,
        signal,
        answer: (r) => {
          const editions = all.slice(offset, offset + limit);
          const end = offset + editions.length;
          resolve(
            r ?? {
              kind: 'page',
              editions,
              size: all.length,
              received: editions.length,
              skipped: 0,
              nextOffset: end < all.length ? end : null,
            },
          );
        },
      }),
    );
  /** Answers calls as they come until none is pending. */
  const drain = async () => {
    for (let i = 0; i < 100; i++) {
      await flush();
      const pending = calls.filter((c) => !(c as { done?: boolean }).done);
      if (pending.length === 0) return;
      for (const c of pending) {
        (c as { done?: boolean }).done = true;
        c.answer();
      }
    }
  };
  return { fetch, calls, drain };
}

describe('ol-editions store', () => {
  it('loads the first page, then more pages on request, until the list ends', async () => {
    const all = Array.from({ length: 30 }, (_, i) => edition(i + 1, true));
    const m = manualEditions(all);
    const store = createOlEditionsStore(m.fetch);
    store.getState().open('OL1W');
    expect(store.getState().current).toMatchObject({ status: 'loading', loadingMore: true });
    await m.drain();
    expect(m.calls).toHaveLength(1);
    expect(store.getState().current).toMatchObject({
      status: 'loaded',
      nextOffset: OL_EDITIONS_PAGE_SIZE,
      size: 30,
      loadingMore: false,
    });
    store.getState().loadMore();
    await m.drain();
    expect(store.getState().current!.editions).toHaveLength(30);
    expect(store.getState().current!.nextOffset).toBeNull();
    store.getState().loadMore();
    expect(m.calls).toHaveLength(2);
  });

  it('with only covers it keeps fetching until enough cards show', async () => {
    // One edition in five has a cover: the target needs several pages.
    const all = Array.from({ length: 200 }, (_, i) => edition(i + 1, i % 5 === 0));
    const m = manualEditions(all);
    const store = createOlEditionsStore(m.fetch);
    store.getState().setOnlyWithCovers(true);
    store.getState().open('OL1W');
    await m.drain();
    const s = store.getState();
    const shown = visibleEditions(s.current, true);
    expect(shown.length).toBeGreaterThanOrEqual(OL_EDITIONS_TARGET);
    expect(shown.every(hasCover)).toBe(true);
    expect(m.calls.map((c) => c.offset)).toEqual([0, 24, 48]);
  });

  it('a load stops after the request cap even if the filter still hides everything', async () => {
    const all = Array.from({ length: 1000 }, (_, i) => edition(i + 1, false));
    const m = manualEditions(all);
    const store = createOlEditionsStore(m.fetch);
    store.getState().setOnlyWithCovers(true);
    store.getState().open('OL1W');
    await m.drain();
    expect(m.calls).toHaveLength(OL_EDITIONS_MAX_REQUESTS);
    expect(store.getState().current).toMatchObject({ loadingMore: false });
    expect(store.getState().current!.nextOffset).not.toBeNull();
  });

  it('turning the filter on fetches more when too few cards remain', async () => {
    const all = Array.from({ length: 100 }, (_, i) => edition(i + 1, i % 10 === 0));
    const m = manualEditions(all);
    const store = createOlEditionsStore(m.fetch);
    store.getState().open('OL1W');
    await m.drain();
    expect(m.calls).toHaveLength(1);
    store.getState().setOnlyWithCovers(true);
    await m.drain();
    expect(m.calls.length).toBeGreaterThan(1);
    // Turning it off again keeps everything and asks nothing.
    const n = m.calls.length;
    store.getState().setOnlyWithCovers(false);
    expect(m.calls).toHaveLength(n);
  });

  it('a work seen this session comes back from memory; another work aborts the running load', async () => {
    const all = Array.from({ length: 5 }, (_, i) => edition(i + 1, true));
    const m = manualEditions(all);
    const store = createOlEditionsStore(m.fetch);
    store.getState().open('OL1W');
    await m.drain();
    store.getState().open('OL2W');
    expect(m.calls).toHaveLength(2);
    store.getState().open('OL1W');
    expect(m.calls[1]!.signal.aborted).toBe(true);
    expect(m.calls).toHaveLength(2);
    expect(store.getState().current).toMatchObject({ work: 'OL1W', status: 'loaded' });
    // OL2W was never loaded: it is asked for again.
    store.getState().open('OL2W');
    expect(m.calls).toHaveLength(3);
  });

  it('not found and errors; retry', async () => {
    const m = manualEditions([edition(1, true)]);
    const store = createOlEditionsStore(m.fetch);
    store.getState().open('OL9W');
    m.calls[0]!.answer({ kind: 'not-found' });
    await flush();
    expect(store.getState().current!.status).toBe('not-found');
    store.getState().open('OL8W');
    m.calls[1]!.answer({ kind: 'error', reason: 'timeout', offline: false });
    await flush();
    expect(store.getState().current).toMatchObject({
      status: 'error',
      error: { reason: 'timeout' },
    });
    store.getState().retry();
    m.calls[2]!.answer();
    await flush();
    expect(store.getState().current).toMatchObject({ status: 'loaded', error: null });
  });

  it('a failed next page keeps the cards and can be retried', async () => {
    const all = Array.from({ length: 50 }, (_, i) => edition(i + 1, true));
    const m = manualEditions(all);
    const store = createOlEditionsStore(m.fetch);
    store.getState().open('OL1W');
    await m.drain();
    store.getState().loadMore();
    m.calls[1]!.answer({ kind: 'error', reason: 'network', offline: true });
    await flush();
    expect(store.getState().current).toMatchObject({
      status: 'loaded',
      loadingMore: false,
      error: { offline: true },
    });
    expect(store.getState().current!.editions).toHaveLength(OL_EDITIONS_PAGE_SIZE);
    store.getState().retry();
    expect(m.calls[2]!.offset).toBe(OL_EDITIONS_PAGE_SIZE);
  });

  it('hasCover: Open Library -1 and null are no cover', () => {
    expect(hasCover(new OLEditionResult({ covers: [-1] }))).toBe(false);
    expect(hasCover(new OLEditionResult({ covers: [null, 5] }))).toBe(true);
    expect(hasCover(new OLEditionResult({ covers: [-1, 77] }))).toBe(true);
    expect(hasCover(new OLEditionResult({ covers: [5] }))).toBe(true);
    expect(hasCover(new OLEditionResult({}))).toBe(false);
  });
});

describe('P3-5a review regressions', () => {
  it('search: after a failed next page, loadMore asks nothing; retry does', async () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    store.getState().search('dune');
    calls[0]!.resolve(page(10, 30));
    await flush();
    store.getState().loadMore();
    calls[1]!.resolve({ ok: false, reason: 'throttled' });
    await flush();
    store.getState().loadMore();
    expect(calls).toHaveLength(2);
    store.getState().retry();
    expect(calls).toHaveLength(3);
    expect(calls[2]!.params.offset).toBe(10);
  });

  it('search: the same search again while a page loads changes nothing', async () => {
    const { fetch, calls } = manualSearch();
    const store = createOlSearchStore(fetch);
    store.getState().search('dune');
    calls[0]!.resolve(page(10, 30));
    await flush();
    store.getState().loadMore();
    store.getState().search('dune');
    expect(calls[1]!.signal.aborted).toBe(false);
    expect(store.getState().current!.loadingMore).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('editions: after a failed next page, loadMore asks nothing; retry does', async () => {
    const all = Array.from({ length: 50 }, (_, i) => edition(i + 1, true));
    const m = manualEditions(all);
    const store = createOlEditionsStore(m.fetch);
    store.getState().open('OL1W');
    await m.drain();
    store.getState().loadMore();
    m.calls[1]!.answer({ kind: 'error', reason: 'throttled', offline: false });
    await flush();
    store.getState().loadMore();
    expect(m.calls).toHaveLength(2);
    store.getState().retry();
    expect(m.calls).toHaveLength(3);
  });

  it('editions: the filter turned on during a load counts under the new filter', async () => {
    // 24 without covers, then 24 with: the second page alone reaches the target.
    const all = [
      ...Array.from({ length: 24 }, (_, i) => edition(i + 1, false)),
      ...Array.from({ length: 24 }, (_, i) => edition(100 + i, true)),
      ...Array.from({ length: 24 }, (_, i) => edition(200 + i, true)),
    ];
    const m = manualEditions(all);
    const store = createOlEditionsStore(m.fetch);
    store.getState().open('OL1W');
    await m.drain();
    store.getState().loadMore();
    store.getState().setOnlyWithCovers(true);
    await m.drain();
    expect(m.calls.map((c) => c.offset)).toEqual([0, 24]);
    expect(visibleEditions(store.getState().current, true)).toHaveLength(24);
  });

  it('editions: opening the work being loaded changes nothing', async () => {
    const all = Array.from({ length: 50 }, (_, i) => edition(i + 1, true));
    const m = manualEditions(all);
    const store = createOlEditionsStore(m.fetch);
    store.getState().open('OL1W');
    await m.drain();
    store.getState().loadMore();
    store.getState().open('OL1W');
    expect(m.calls[1]!.signal.aborted).toBe(false);
    expect(store.getState().current!.loadingMore).toBe(true);
    expect(m.calls).toHaveLength(2);
  });

  it('editions: returning after an unmount during the first load asks again', () => {
    const m = manualEditions([edition(1, true)]);
    const store = createOlEditionsStore(m.fetch);
    store.getState().open('OL1W');
    store.getState().cancel();
    store.getState().open('OL1W');
    expect(m.calls).toHaveLength(2);
    expect(m.calls[0]!.signal.aborted).toBe(true);
  });
});

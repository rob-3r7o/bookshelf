// P3-6: the editions screen over the real route table with a fake page request and a fake work
// context: states, the "only with covers" empty state, choosing (URL of the form with and without
// the context, an edition missing title and publish date), paging, Retry, offline, focus.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditionsFetch } from '../../src/logic/cubit/ol-editions-store';
import type { EditionsPageResult } from '../../src/logic/open-library/fetch-editions';
import type { WorkContextResult } from '../../src/logic/open-library/work-context';
import { OLEditionResult, OLEditionType } from '../../src/model/ol-edition-result';

const loadWorkContextMock = vi.hoisted(() => vi.fn());
vi.mock('../../src/logic/open-library/work-context', () => ({
  loadWorkContext: loadWorkContextMock,
}));

import { appRoutes } from '../../src/ui/app-shell/app-routes';
import { createAppStores } from '../../src/ui/app-shell/app-stores';
import { renderRoutes } from './helpers/app-harness';
import { setViewportWidth } from './helpers/viewport';

const PAGE = 24;

interface EditionOptions {
  covers?: (number | null)[] | null;
  title?: string | null;
  publishDate?: string | null;
}

function makeEdition(i: number, options: EditionOptions = {}): OLEditionResult {
  const has = (key: keyof EditionOptions) => key in options;
  return new OLEditionResult({
    key: `/books/OL${i + 100}M`,
    title: has('title') ? options.title : `Edition ${i}`,
    subtitle: i === 0 ? 'The subtitle' : null,
    covers: has('covers') ? options.covers : i % 2 === 0 ? [5000 + i, -1] : null,
    publishers: [`Press ${i}`],
    publishDate: has('publishDate') ? options.publishDate : `May ${2000 + i}`,
    numberOfPages: 100 + i,
    isbn13: [`97800000000${String(i).padStart(2, '0')}`],
    works: [new OLEditionType({ key: '/works/OL1W' })],
  });
}

interface FakeEditions {
  calls: { work: string; offset: number; limit: number }[];
  fetch: EditionsFetch;
  respond: (fn: (offset: number, limit: number) => EditionsPageResult) => void;
}

function fakeEditions(total = 60, edition: (i: number) => OLEditionResult = makeEdition) {
  const calls: FakeEditions['calls'] = [];
  let respond = (offset: number, limit: number): EditionsPageResult => {
    const count = Math.max(0, Math.min(limit, total - offset));
    const editions = Array.from({ length: count }, (_, k) => edition(offset + k));
    const end = offset + count;
    return {
      kind: 'page',
      editions,
      size: total,
      received: count,
      skipped: 0,
      nextOffset: count > 0 && end < total ? end : null,
    };
  };
  const fake: FakeEditions = {
    calls,
    fetch: (work, offset, limit) => {
      calls.push({ work, offset, limit });
      return Promise.resolve(respond(offset, limit));
    },
    respond: (fn) => {
      respond = fn;
    },
  };
  return fake;
}

function setup(path: string, editions: FakeEditions = fakeEditions()) {
  const utils = renderRoutes(
    [path],
    appRoutes,
    (n) => n,
    (lib) =>
      createAppStores(lib, { storage: null, warn: () => undefined }, undefined, editions.fetch),
  );
  return { ...utils, editions };
}

const CARD = 'ol-edition';
const cards = () => screen.queryAllByTestId(CARD);
const loc = (router: { state: { location: { pathname: string; search: string } } }) => ({
  path: router.state.location.pathname,
  params: new URLSearchParams(router.state.location.search),
});
const withContext =
  '/add/work/OL1W/editions?title=Work%20Title&author=Ann%20Author&year=1999&status=for-later';

function setOnLine(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  });
}

let observers: { callback: IntersectionObserverCallback; el: Element | null }[] = [];
beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
  observers = [];
  loadWorkContextMock.mockReset();
  loadWorkContextMock.mockResolvedValue({ kind: 'not-found' } satisfies WorkContextResult);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly entry: { callback: IntersectionObserverCallback; el: Element | null };
      constructor(callback: IntersectionObserverCallback) {
        this.entry = { callback, el: null };
        observers.push(this.entry);
      }
      observe(el: Element) {
        this.entry.el = el;
      }
      disconnect() {
        observers = observers.filter((o) => o !== this.entry);
      }
      unobserve() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setOnLine(true);
  window.history.replaceState(null, '');
});

const scrollToEnd = () =>
  act(() => {
    for (const o of [...observers]) {
      o.callback(
        [{ isIntersecting: true, target: o.el! } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    }
  });

describe('states', () => {
  it('shows a spinner, then the first page of cards under the title "Choose edition"', async () => {
    const { editions } = setup(withContext);
    expect(await screen.findByTestId('ol-editions-loading')).toBeTruthy();
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    expect(screen.queryByTestId('ol-editions-loading')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Choose edition' })).toBeTruthy();
    expect(editions.calls).toEqual([{ work: 'OL1W', offset: 0, limit: PAGE }]);
    expect(screen.getByTestId('ol-editions-count').textContent).toBe('24 of 60 editions shown');
    expect(screen.getByTestId('route-ol-editions')).toBeTruthy();
  });

  it('draws a cover card with the image, publisher and date, and a coverless one with the title, pages and date', async () => {
    setup(withContext);
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    const [withCover, withoutCover] = cards();
    const img = withCover!.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('https://covers.openlibrary.org/b/id/5000-M.jpg');
    expect(within(withCover!).getByText('Press 0')).toBeTruthy();
    expect(within(withCover!).getByText('May 2000')).toBeTruthy();
    // The button is named by the title although the picture stands for it.
    expect(within(withCover!).getByText('Edition 0')).toBeTruthy();
    expect(withoutCover!.querySelector('img')).toBeNull();
    expect(within(withoutCover!).getByText('Edition 1')).toBeTruthy();
    expect(within(withoutCover!).getByText('101 pages')).toBeTruthy();
    expect(within(withoutCover!).getByText('May 2001')).toBeTruthy();
    expect(within(withoutCover!).getByText('Press 1')).toBeTruthy();
  });

  it('focuses the first card on entry', async () => {
    setup(withContext);
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    expect(document.activeElement).toBe(cards()[0]);
  });

  it('shows an error with Try again when the first page fails, then the cards', async () => {
    const editions = fakeEditions();
    editions.respond(() => ({ kind: 'error', reason: 'server', offline: false }));
    setup(withContext, editions);
    const banner = await screen.findByTestId('ol-editions-error');
    expect(banner.textContent).toContain('did not answer');
    await waitFor(() => expect(document.activeElement).toBe(banner));
    expect(cards()).toHaveLength(0);
    expect(screen.queryByTestId('ol-editions-empty')).toBeNull();
    const calls = editions.calls.length;
    editions.respond((offset, limit) => okPage(offset, limit));
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    expect(editions.calls.length).toBe(calls + 1);
    expect(screen.queryByTestId('ol-editions-error')).toBeNull();
  });

  it('says so when Open Library does not know the work or the id is malformed', async () => {
    const editions = fakeEditions();
    editions.respond(() => ({ kind: 'not-found' }));
    const first = setup(withContext, editions);
    expect(await screen.findByTestId('ol-editions-not-found')).toBeTruthy();
    expect(screen.getByText('Open Library does not know this book.')).toBeTruthy();
    first.unmount();

    const second = setup('/add/work/nonsense/editions');
    expect(await screen.findByTestId('ol-editions-not-found')).toBeTruthy();
    expect(second.editions.calls).toEqual([]);
  });

  it('shows an empty state for a work with no editions', async () => {
    setup(withContext, fakeEditions(0));
    expect(await screen.findByTestId('ol-editions-empty')).toBeTruthy();
    expect(screen.getByText('Open Library lists no editions of this book.')).toBeTruthy();
    expect(screen.queryByTestId('ol-editions-loading')).toBeNull();
  });
});

function okPage(offset: number, limit: number, total = 60): EditionsPageResult {
  const count = Math.max(0, Math.min(limit, total - offset));
  const end = offset + count;
  return {
    kind: 'page',
    editions: Array.from({ length: count }, (_, k) => makeEdition(offset + k)),
    size: total,
    received: count,
    skipped: 0,
    nextOffset: count > 0 && end < total ? end : null,
  };
}

describe('only with covers', () => {
  it('filters the cards and fetches on until enough show', async () => {
    // Only every 10th edition has a cover: the first page of 24 gives 3 cards.
    const editions = fakeEditions(120, (i) =>
      makeEdition(i, { covers: i % 10 === 0 ? [7000 + i] : null }),
    );
    setup(withContext, editions);
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fireEvent.click(screen.getByRole('switch', { name: 'Show only editions with covers' }));
    await waitFor(() => expect(cards().length).toBeGreaterThanOrEqual(12));
    for (const card of cards()) expect(card.querySelector('img')).not.toBeNull();
    expect(editions.calls.length).toBeGreaterThan(1);
    // Off again: everything that was fetched shows.
    fireEvent.click(screen.getByRole('switch', { name: 'Show only editions with covers' }));
    await waitFor(() => expect(cards().length).toBe(editions.calls.length * PAGE));
  });

  it('with no match in the whole list shows an empty state, never a spinner', async () => {
    const editions = fakeEditions(30, (i) => makeEdition(i, { covers: i % 2 ? null : [-1] }));
    setup(withContext, editions);
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fireEvent.click(screen.getByRole('switch', { name: 'Show only editions with covers' }));
    const empty = await screen.findByTestId('ol-editions-empty');
    expect(empty.textContent).toBe('No edition of this book has a cover.');
    expect(screen.queryByTestId('ol-editions-loading')).toBeNull();
    expect(screen.queryByTestId('ol-editions-load-more')).toBeNull();
    expect(cards()).toHaveLength(0);
    // The switch is still there to undo it; the cards come back.
    fireEvent.click(screen.getByRole('switch', { name: 'Show only editions with covers' }));
    await waitFor(() => expect(cards()).toHaveLength(30));
    expect(screen.queryByTestId('ol-editions-empty')).toBeNull();
  });

  it('uses the first usable cover for the image, filter, and chosen prefill', async () => {
    const editions = fakeEditions(2, (i) =>
      makeEdition(i, { covers: i === 0 ? [-1, 77] : [null, 78] }),
    );
    const { router } = setup(withContext, editions);
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(cards()[0]!.querySelector('img')?.getAttribute('src')).toContain('/77-M.jpg');
    expect(cards()[1]!.querySelector('img')?.getAttribute('src')).toContain('/78-M.jpg');
    fireEvent.click(screen.getByRole('switch', { name: 'Show only editions with covers' }));
    expect(cards()).toHaveLength(2);
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(loc(router).params.get('coverId')).toBe('77');
  });

  it('is kept for the session: the switch is on again when the screen is opened again', async () => {
    const { router } = setup(
      withContext,
      fakeEditions(60, (i) => makeEdition(i, { covers: [9 + i] })),
    );
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fireEvent.click(screen.getByRole('switch', { name: 'Show only editions with covers' }));
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    await act(() => router.navigate(-1));
    const sw = await screen.findByRole<HTMLInputElement>('switch', {
      name: 'Show only editions with covers',
    });
    expect(sw.checked).toBe(true);
  });
});

describe('choosing an edition', () => {
  it('opens the form with the mapped edition, the URL context, the status, the cover and the work', async () => {
    const { router } = setup(withContext);
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fireEvent.click(cards()[2]!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    const { params } = loc(router);
    expect(Object.fromEntries(params)).toEqual({
      status: 'for-later',
      title: 'Edition 2',
      author: 'Ann Author',
      pages: '102',
      isbn: '9780000000002',
      olid: 'OL102M',
      year: '2002', // the edition's own date
      publisher: 'Press 2',
      format: 'paperback',
      coverId: '5002',
      work: 'OL1W',
    });
    expect(loadWorkContextMock).not.toHaveBeenCalled();
  });

  it('falls back to the work title and year for an edition without title and publish date', async () => {
    const editions = fakeEditions(10, (i) =>
      makeEdition(i, { title: null, publishDate: null, covers: [] }),
    );
    const { router } = setup(withContext, editions);
    await waitFor(() => expect(cards()).toHaveLength(10));
    expect(within(cards()[0]!).getByText('Untitled edition')).toBeTruthy();
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    const { params } = loc(router);
    expect(params.get('title')).toBe('Work Title');
    expect(params.get('year')).toBe('1999');
    expect(params.get('author')).toBe('Ann Author');
    expect(params.has('coverId')).toBe(false);
    expect(params.get('work')).toBe('OL1W');
  });

  it('uses the default list when the URL has no status, and ignores an unknown one', async () => {
    const first = setup('/add/work/OL1W/editions?title=T');
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(first.router).path).toBe('/book/new'));
    expect(loc(first.router).params.get('status')).toBe('read');
    first.unmount();

    const second = setup('/add/work/OL1W/editions?title=T&status=bogus');
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(second.router).path).toBe('/book/new'));
    expect(loc(second.router).params.get('status')).toBe('read');
  });

  it('without the context in the URL fetches the work and uses its title, authors and year', async () => {
    loadWorkContextMock.mockResolvedValue({
      kind: 'found',
      context: { title: 'The Work', author: 'Ann Author, Bob Writer', year: 1937 },
    } satisfies WorkContextResult);
    const editions = fakeEditions(10, (i) => makeEdition(i, { title: null, publishDate: null }));
    const { router } = setup('/add/work/OL1W/editions?status=unfinished', editions);
    await waitFor(() => expect(cards()).toHaveLength(10));
    expect(loadWorkContextMock).toHaveBeenCalledTimes(1);
    expect(loadWorkContextMock.mock.calls[0]![0]).toBe('OL1W');
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    const { params } = loc(router);
    expect(params.get('title')).toBe('The Work');
    expect(params.get('author')).toBe('Ann Author, Bob Writer');
    expect(params.get('year')).toBe('1937');
    expect(params.get('status')).toBe('unfinished');
  });

  it.each(['entry', 'reload'])('recovers missing context on partial URL %s', async (visit) => {
    loadWorkContextMock.mockResolvedValue({
      kind: 'found',
      context: { title: 'Fetched title', author: 'Fetched author', year: 1937 },
    } satisfies WorkContextResult);
    const editions = fakeEditions(1, (i) => makeEdition(i, { title: null, publishDate: null }));
    const path = '/add/work/OL1W/editions?title=Supplied%20title&status=for-later';
    let active = setup(path, editions);
    await waitFor(() => expect(cards()).toHaveLength(1));
    if (visit === 'reload') {
      active.unmount();
      active = setup(path, editions);
      await waitFor(() => expect(cards()).toHaveLength(1));
    }
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(active.router).path).toBe('/book/new'));
    expect(loc(active.router).params.get('title')).toBe('Supplied title');
    expect(loc(active.router).params.get('author')).toBe('Fetched author');
    expect(loc(active.router).params.get('year')).toBe('1937');
  });

  it('waits for a context fetch that is still running, then goes on', async () => {
    let resolveContext!: (r: WorkContextResult) => void;
    loadWorkContextMock.mockReturnValue(new Promise((r) => (resolveContext = r)));
    const { router } = setup('/add/work/OL1W/editions');
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fireEvent.click(cards()[0]!);
    await act(() => Promise.resolve());
    expect(loc(router).path).toBe('/add/work/OL1W/editions');
    resolveContext({
      kind: 'found',
      context: { title: 'Late', author: 'Late Author', year: 2001 },
    });
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(loc(router).params.get('author')).toBe('Late Author');
  });

  it('never blocks: a failed or missing work context leaves the fields empty', async () => {
    loadWorkContextMock.mockResolvedValue({ kind: 'error', reason: 'network', offline: true });
    const editions = fakeEditions(10, (i) => makeEdition(i, { title: null, publishDate: null }));
    const { router } = setup('/add/work/OL1W/editions', editions);
    await waitFor(() => expect(cards()).toHaveLength(10));
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    const { params } = loc(router);
    expect(params.has('title')).toBe(false);
    expect(params.has('author')).toBe(false);
    expect(params.has('year')).toBe(false);
    expect(params.get('olid')).toBe('OL100M');
    expect(params.get('work')).toBe('OL1W');
  });

  it('a throwing context lookup does not block either', async () => {
    loadWorkContextMock.mockRejectedValue(new Error('boom'));
    const { router } = setup('/add/work/OL1W/editions');
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(loc(router).params.get('title')).toBe('Edition 0');
  });

  it('a double click opens the form once', async () => {
    const { router } = setup(withContext);
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fireEvent.click(cards()[0]!);
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    await act(() => router.navigate(-1));
    expect(loc(router).path).toBe('/add/work/OL1W/editions');
  });
});

describe('Load more', () => {
  it('keeps focus on a visible card when the final filtered page adds no cards', async () => {
    setup(
      withContext,
      fakeEditions(30, (i) => makeEdition(i, { covers: i < 24 ? [5000 + i] : null })),
    );
    await waitFor(() => expect(cards()).toHaveLength(24));
    fireEvent.click(screen.getByRole('switch', { name: 'Show only editions with covers' }));
    const button = screen.getByTestId('ol-editions-load-more');
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByTestId('ol-editions-load-more')).toBeNull());
    expect(cards()).toHaveLength(24);
    expect(document.activeElement).toBe(cards()[23]);
  });

  it('restores focus after Retry finishes on a final filtered page', async () => {
    const editions = fakeEditions(30, (i) =>
      makeEdition(i, { covers: i < 24 ? [5000 + i] : null }),
    );
    setup(withContext, editions);
    await waitFor(() => expect(cards()).toHaveLength(24));
    fireEvent.click(screen.getByRole('switch', { name: 'Show only editions with covers' }));
    editions.respond(() => ({ kind: 'error', reason: 'server', offline: false }));
    fireEvent.click(screen.getByTestId('ol-editions-load-more'));
    const banner = await screen.findByTestId('ol-editions-more-error');
    editions.respond(
      (offset, limit) =>
        ({
          ...okPage(offset, limit, 30),
          editions: Array.from({ length: 6 }, (_, i) => makeEdition(24 + i, { covers: null })),
        }) as EditionsPageResult,
    );
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByTestId('ol-editions-more-error')).toBeNull());
    expect(document.activeElement).toBe(cards()[23]);
  });
  it('has a visible button: it keeps the focus while there is more, the last page focuses its first card', async () => {
    const { editions } = setup(withContext, fakeEditions(60));
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    const button = screen.getByRole('button', { name: 'Load more' });
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(cards()).toHaveLength(48));
    expect(document.activeElement).toBe(screen.getByTestId('ol-editions-load-more'));
    expect(screen.getByTestId('ol-editions-count').textContent).toBe('48 of 60 editions shown');
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(cards()).toHaveLength(60));
    await waitFor(() => expect(document.activeElement).toBe(cards()[48]));
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(editions.calls.map((c) => c.offset)).toEqual([0, 24, 48]);
  });

  it('loads the next page when the end of the list comes near', async () => {
    const { editions } = setup(withContext, fakeEditions(60));
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    scrollToEnd();
    await waitFor(() => expect(cards()).toHaveLength(48));
    expect(editions.calls.map((c) => c.offset)).toEqual([0, 24]);
  });

  it('a failed next page keeps the cards, shows Try again, and nothing repeats by itself', async () => {
    const editions = fakeEditions(60);
    const { editions: fake } = setup(withContext, editions);
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fake.respond(() => ({ kind: 'error', reason: 'server', offline: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    const banner = await screen.findByTestId('ol-editions-more-error');
    expect(cards()).toHaveLength(PAGE);
    await waitFor(() => expect(document.activeElement).toBe(banner));
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    scrollToEnd(); // the observer is gone while a failure waits for Retry
    await act(() => Promise.resolve());
    expect(fake.calls).toHaveLength(2);
    fake.respond((offset, limit) => okPage(offset, limit));
    const retry = within(banner).getByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry);
    await waitFor(() => expect(cards()).toHaveLength(48));
    expect(screen.queryByTestId('ol-editions-more-error')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('ol-editions-load-more'));
    expect(fake.calls).toHaveLength(3);
  });
});

describe('offline', () => {
  it('shows a message instead of a spinner and requests nothing, then loads when back online', async () => {
    setOnLine(false);
    const { editions } = setup(withContext);
    const banner = await screen.findByTestId('ol-editions-offline');
    expect(banner.textContent).toContain('You are offline');
    expect(screen.queryByTestId('ol-editions-loading')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(banner));
    expect(editions.calls).toEqual([]);
    setOnLine(true);
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    expect(screen.queryByTestId('ol-editions-offline')).toBeNull();
    expect(editions.calls).toHaveLength(1);
  });

  it('holds the work context fetch back while offline and runs it once when back online', async () => {
    setOnLine(false);
    setup('/add/work/OL1W/editions', fakeEditions(10));
    await screen.findByTestId('ol-editions-offline');
    expect(loadWorkContextMock).not.toHaveBeenCalled();
    setOnLine(true);
    await waitFor(() => expect(cards()).toHaveLength(10));
    expect(loadWorkContextMock).toHaveBeenCalledTimes(1);
  });

  it('choosing still works when the device went offline after the cards were shown', async () => {
    const { router } = setup(withContext, fakeEditions(10));
    await waitFor(() => expect(cards()).toHaveLength(10));
    setOnLine(false);
    fireEvent.click(cards()[0]!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(loc(router).params.get('title')).toBe('Edition 0');
  });

  it('a failed request is the offline signal: the error says to check the connection', async () => {
    const editions = fakeEditions();
    editions.respond(() => ({ kind: 'error', reason: 'network', offline: true }));
    setup(withContext, editions);
    const banner = await screen.findByTestId('ol-editions-error');
    expect(banner.textContent).toContain('Could not reach Open Library');
  });
});

describe('Back', () => {
  it('shows the kept pages at once, with no new request', async () => {
    const { router, editions } = setup(withContext);
    await waitFor(() => expect(cards()).toHaveLength(PAGE));
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(cards()).toHaveLength(48));
    fireEvent.click(cards()[1]!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    await act(() => router.navigate(-1));
    await waitFor(() => expect(cards()).toHaveLength(48));
    expect(editions.calls).toHaveLength(2);
  });
});

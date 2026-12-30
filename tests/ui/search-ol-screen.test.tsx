// P3-5: the Open Library search screen over the real route table with a fake search request,
// a fake ISBN lookup and a fake scanner: URL <-> field, chips, ISBN path, paging, Retry, offline,
// the empty state, focus after a search, and Back keeping the results.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookFormat } from '../../src/core/constants/enums/book-format';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { OLSearchType } from '../../src/core/constants/enums/ol-search-type';
import type { SearchFetch } from '../../src/logic/cubit/ol-search-store';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Book } from '../../src/model/book';
import { OLSearchResult, OLSearchResultDoc } from '../../src/model/ol-search-result';
import type { GetResultsParams, ServiceResult } from '../../src/resources/open-library-service';
import type { LookupIsbnResult } from '../../src/logic/open-library/lookup-isbn';

const lookupIsbnMock = vi.hoisted(() => vi.fn());
vi.mock('../../src/logic/open-library/lookup-isbn', () => ({ lookupIsbn: lookupIsbnMock }));
// The real dialog needs a camera; this one hands over an ISBN on request.
vi.mock('../../src/ui/barcode-scanner-screen/scanner-dialog', () => ({
  ScannerDialog: ({
    open,
    onScanned,
    onClose,
  }: {
    open: boolean;
    onScanned: (isbn: string) => void;
    onClose: () => void;
  }) =>
    open ? (
      <div role="dialog" aria-label="Scanner">
        <button onClick={() => onScanned('9780306406157')}>fake scan</button>
        <button onClick={onClose}>fake close</button>
      </div>
    ) : null,
}));

import { createAppStores } from '../../src/ui/app-shell/app-stores';
import { appRoutes } from '../../src/ui/app-shell/app-routes';
import { renderRoutes } from './helpers/app-harness';
import { setViewportWidth } from './helpers/viewport';

const PAGE = 10;

function makeDoc(i: number, extra: Partial<OLSearchResultDoc> = {}): OLSearchResultDoc {
  return new OLSearchResultDoc({
    key: `/works/OL${i + 1}W`,
    title: `Book ${i}`,
    subtitle: i === 0 ? 'A subtitle' : null,
    authorName: ['Ann Author', 'Bob Writer'],
    editionKey: [`OL${i + 1}M`],
    coverEditionKey: `OL${i + 1}M`,
    firstPublishYear: 1990 + i,
    medianPages: 100 + i,
    ...extra,
  });
}

interface FakeSearch {
  calls: GetResultsParams[];
  fetch: SearchFetch;
  /** Replace what the next requests answer. */
  respond: (fn: (params: GetResultsParams) => ServiceResult<OLSearchResult>) => void;
}

function fakeSearch(total = 25): FakeSearch {
  const calls: GetResultsParams[] = [];
  let respond = (params: GetResultsParams): ServiceResult<OLSearchResult> => {
    const start = params.offset ?? 0;
    const docs = Array.from({ length: Math.max(0, Math.min(PAGE, total - start)) }, (_, k) =>
      makeDoc(start + k),
    );
    return { ok: true, value: new OLSearchResult({ numFound: total, docs }) };
  };
  return {
    calls,
    fetch: (params) => {
      calls.push(params);
      return Promise.resolve(respond(params));
    },
    respond: (fn) => {
      respond = fn;
    },
  };
}

function setup(path: string, search: FakeSearch = fakeSearch()) {
  const utils = renderRoutes(
    path ? [path] : [],
    appRoutes,
    (n) => n,
    (lib) => createAppStores(lib, { storage: null, warn: () => undefined }, search.fetch),
  );
  return { ...utils, search };
}

const field = () => screen.getByTestId<HTMLInputElement>('ol-search-input');
const radio = (name: string) => screen.getByRole('radio', { name });
const loc = (router: { state: { location: { pathname: string; search: string } } }) => ({
  path: router.state.location.pathname,
  params: new URLSearchParams(router.state.location.search),
});

function prefillBook(title: string): LookupIsbnResult {
  const now = DartDateTime.now(() => 0);
  return {
    kind: 'found',
    prefill: {
      book: new Book({
        title,
        author: 'Isbn Author',
        status: BookStatus.read,
        favourite: false,
        bookFormat: BookFormat.paperback,
        readings: [],
        isbn: '9780306406157',
        dateAdded: now,
        dateModified: now,
      }),
      coverId: 77,
      work: 'OL5W',
    },
  };
}

function setOnLine(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  });
}

// jsdom has no IntersectionObserver: a fake that tests can fire.
let observers: { callback: IntersectionObserverCallback; el: Element | null }[] = [];
beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
  observers = [];
  lookupIsbnMock.mockReset();
  // Apple, which is asked about results that do not fit: nothing leaves a test.
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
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

describe('URL and field', () => {
  it('searches what ?q= and ?type= say on entry and fills the field and the chip', async () => {
    const { search } = setup('/add/search?q=hobbit&type=title');
    expect(await screen.findByText('Book 0')).toBeTruthy();
    expect(search.calls).toEqual([
      { query: 'hobbit', searchType: OLSearchType.title, offset: 0, limit: PAGE },
    ]);
    expect(field().value).toBe('hobbit');
    expect(radio('Title').getAttribute('aria-checked')).toBe('true');
    expect(radio('General').getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('ol-count').textContent).toBe('25 results');
  });

  it('defaults to general, shows nothing without a query and does not request', async () => {
    const { search } = setup('/add/search');
    expect(await screen.findByTestId('route-ol-search')).toBeTruthy();
    expect(radio('General').getAttribute('aria-checked')).toBe('true');
    expect(search.calls).toEqual([]);
    expect(screen.queryByTestId('ol-result')).toBeNull();
    expect(document.activeElement).toBe(field()); // a fresh visit focuses the field
  });

  it('does not take focus on a visit that carries a query (no keyboard popping up on Back)', async () => {
    setup('/add/search?q=hobbit');
    await screen.findByText('Book 0');
    expect(document.activeElement).not.toBe(field());
  });

  it('reads an unknown type as general', async () => {
    const { search } = setup('/add/search?q=x&type=bogus');
    await screen.findByText('Book 0');
    expect(search.calls[0]!.searchType).toBe(OLSearchType.general);
  });

  it('Enter writes the search into the URL by replace and keeps ?status=', async () => {
    const { router, search } = setup('/add/search?status=for-later');
    await screen.findByTestId('route-ol-search');
    const depth = window.history.length;
    fireEvent.change(field(), { target: { value: '  dune  ' } });
    fireEvent.submit(field().closest('form')!);
    await screen.findByText('Book 0');
    const { path, params } = loc(router);
    expect(path).toBe('/add/search');
    expect(params.get('q')).toBe('dune');
    expect(params.get('type')).toBe('general');
    expect(params.get('status')).toBe('for-later');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(window.history.length).toBe(depth);
    expect(search.calls).toHaveLength(1);
  });

  it('ignores a whitespace-only search', async () => {
    const { search } = setup('/add/search');
    await screen.findByTestId('route-ol-search');
    fireEvent.change(field(), { target: { value: '   ' } });
    fireEvent.submit(field().closest('form')!);
    expect(search.calls).toEqual([]);
  });

  it('refills the field when another navigation lands on the page, not after its own write', async () => {
    const { router } = setup('/add/search?q=one');
    await screen.findByText('Book 0');
    fireEvent.change(field(), { target: { value: 'one and more' } });
    // A typed (unsubmitted) text survives our own writes...
    fireEvent.submit(field().closest('form')!);
    await screen.findByText('Book 0');
    expect(field().value).toBe('one and more');
    // ...but an outside navigation replaces it.
    await act(async () => {
      await router.navigate('/add/search?q=two');
    });
    await waitFor(() => expect(field().value).toBe('two'));
  });

  it('limits the field to 99 characters', async () => {
    setup('/add/search');
    await screen.findByTestId('route-ol-search');
    expect(field().maxLength).toBe(99);
    fireEvent.change(field(), { target: { value: 'x'.repeat(150) } });
    expect(field().value).toHaveLength(99);
  });
});

describe('chips', () => {
  it('re-run the search when the field is not empty', async () => {
    const { search, router } = setup('/add/search?q=le%20guin');
    await screen.findByText('Book 0');
    fireEvent.click(radio('Author'));
    await waitFor(() => expect(search.calls).toHaveLength(2));
    expect(search.calls[1]).toMatchObject({ query: 'le guin', searchType: OLSearchType.author });
    expect(loc(router).params.get('type')).toBe('author');
    expect(radio('Author').getAttribute('aria-checked')).toBe('true');
  });

  it('only change the choice (and the URL) when the field is empty', async () => {
    const { search, router } = setup('/add/search');
    await screen.findByTestId('route-ol-search');
    fireEvent.click(radio('Title'));
    expect(radio('Title').getAttribute('aria-checked')).toBe('true');
    expect(loc(router).params.get('type')).toBe('title');
    expect(search.calls).toEqual([]);
  });

  it('are a radio group with one tab stop; arrow keys move and select', async () => {
    setup('/add/search');
    await screen.findByTestId('route-ol-search');
    expect(screen.getByRole('radiogroup', { name: 'Search by' })).toBeTruthy();
    expect(radio('General').tabIndex).toBe(0);
    expect(radio('Title').tabIndex).toBe(-1);
    radio('General').focus();
    fireEvent.keyDown(radio('General'), { key: 'ArrowRight' });
    expect(radio('Title').getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(radio('Title'));
    fireEvent.keyDown(radio('Title'), { key: 'ArrowDown' });
    fireEvent.keyDown(radio('Author'), { key: 'ArrowRight' });
    expect(radio('ISBN').getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(radio('ISBN'), { key: 'ArrowRight' }); // wraps
    expect(radio('General').getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(radio('General'), { key: 'ArrowLeft' }); // wraps back
    expect(radio('ISBN').getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(radio('ISBN'), { key: 'Home' });
    expect(radio('General').getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(radio('General'), { key: 'End' });
    expect(radio('ISBN').getAttribute('aria-checked')).toBe('true');
  });

  it('keep the focus on the chip when a chip change searches', async () => {
    setup('/add/search?q=dune');
    await screen.findByText('Book 0');
    radio('General').focus();
    fireEvent.keyDown(radio('General'), { key: 'ArrowRight' });
    await screen.findByText('Book 0');
    expect(document.activeElement).toBe(radio('Title'));
  });
});

describe('result cards', () => {
  it('show cover, title, subtitle, authors, the figures and both buttons', async () => {
    setup('/add/search?q=x');
    const first = (await screen.findAllByTestId('ol-result'))[0]!;
    const card = within(first);
    expect(card.getByRole('heading', { name: 'Book 0' })).toBeTruthy();
    expect(card.getByText('A subtitle')).toBeTruthy();
    expect(card.getByText('Ann Author, Bob Writer')).toBeTruthy();
    expect(card.getByText('editions')).toBeTruthy();
    expect(card.getByText('100')).toBeTruthy();
    expect(card.getByText('1990')).toBeTruthy();
    expect(card.getByRole('button', { name: /Choose edition/ })).toBeTruthy();
    expect(card.getByRole('button', { name: /Add book/ })).toBeTruthy();
    const img = first.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('https://covers.openlibrary.org/b/olid/OL1M-M.jpg');
    expect(img.getAttribute('alt')).toBe('');
    fireEvent.error(img);
    expect(first.querySelector('img')).toBeNull();
    expect(card.getByText('No cover')).toBeTruthy();
  });

  it('hide Choose edition without edition keys and show the year without pages', async () => {
    const search = fakeSearch();
    search.respond(() => ({
      ok: true,
      value: new OLSearchResult({
        numFound: 1,
        docs: [makeDoc(5, { editionKey: null, medianPages: null, coverEditionKey: null })],
      }),
    }));
    setup('/add/search?q=x', search);
    const card = within((await screen.findAllByTestId('ol-result'))[0]!);
    expect(card.queryByRole('button', { name: /Choose edition/ })).toBeNull();
    expect(card.getByText('1995')).toBeTruthy(); // Dart hid the year unless pages existed
    expect(card.getByText('No cover')).toBeTruthy();
  });

  it('Add book opens the form with the mapped fields, the status and both downloads', async () => {
    const { router } = setup('/add/search?q=x&status=unfinished');
    const card = within((await screen.findAllByTestId('ol-result'))[1]!);
    fireEvent.click(card.getByRole('button', { name: /Add book/ }));
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    const { params } = loc(router);
    expect(params.get('title')).toBe('Book 1');
    expect(params.get('author')).toBe('Ann Author, Bob Writer');
    expect(params.get('status')).toBe('unfinished');
    expect(params.get('work')).toBe('OL2W');
    expect(params.get('olid')).toBe('OL2W');
    expect(params.get('year')).toBe('1991');
    expect(params.get('pages')).toBe('101');
    expect(router.state.historyAction).toBe('PUSH');
  });

  it('Choose edition opens the editions route with the card context', async () => {
    const { router } = setup('/add/search?q=x&status=for-later');
    const card = within((await screen.findAllByTestId('ol-result'))[0]!);
    fireEvent.click(card.getByRole('button', { name: /Choose edition/ }));
    await waitFor(() => expect(loc(router).path).toBe('/add/work/OL1W/editions'));
    const { params } = loc(router);
    expect(params.get('title')).toBe('Book 0');
    expect(params.get('author')).toBe('Ann Author, Bob Writer');
    expect(params.get('year')).toBe('1990');
    expect(params.get('status')).toBe('for-later');
    expect(await screen.findByTestId('route-ol-editions')).toBeTruthy();
  });

  it('falls back to the list the home screen shows when ?status= is missing or unknown', async () => {
    const { router } = setup('/add/search?q=x&status=nope');
    fireEvent.click(
      within((await screen.findAllByTestId('ol-result'))[0]!).getByRole('button', {
        name: /Add book/,
      }),
    );
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(loc(router).params.get('status')).toBe('read'); // the first list of the default order
  });
});

describe('paging', () => {
  it('Load more asks for the next page and appends it', async () => {
    const { search } = setup('/add/search?q=x');
    await screen.findByText('Book 0');
    expect(screen.getAllByTestId('ol-result')).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(screen.getAllByTestId('ol-result')).toHaveLength(20));
    expect(search.calls[1]).toMatchObject({ offset: 10 });
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(screen.getAllByTestId('ol-result')).toHaveLength(25));
    // The list ended at numFound: no button, no extra request.
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(search.calls).toHaveLength(3);
  });

  it('asks for the next page when the end of the list scrolls into view', async () => {
    const { search } = setup('/add/search?q=x');
    await screen.findByText('Book 0');
    scrollToEnd();
    await waitFor(() => expect(screen.getAllByTestId('ol-result')).toHaveLength(20));
    expect(search.calls).toHaveLength(2);
  });

  it('keeps focus on the button while more load, and moves it to the first new result at the end', async () => {
    setup('/add/search?q=x');
    await screen.findByText('Book 0');
    const button = screen.getByRole('button', { name: 'Load more' });
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(screen.getAllByTestId('ol-result')).toHaveLength(20));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Load more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(screen.getAllByTestId('ol-result')).toHaveLength(25));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Book 20' })),
    );
  });

  it('a failed next page keeps the results and offers Retry, never retrying by itself', async () => {
    const search = fakeSearch();
    const { search: s } = setup('/add/search?q=x', search);
    await screen.findByText('Book 0');
    search.respond(() => ({ ok: false, reason: 'server' }));
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    const banner = await screen.findByTestId('ol-more-error');
    expect(banner.textContent).toContain('did not answer as expected');
    expect(screen.getAllByTestId('ol-result')).toHaveLength(10);
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    // Scrolling does not ask again after a failure.
    scrollToEnd();
    await act(async () => {});
    expect(s.calls).toHaveLength(2);
    expect(document.activeElement).toBe(banner);

    search.respond((p) => ({
      ok: true,
      value: new OLSearchResult({
        numFound: 25,
        docs: Array.from({ length: 10 }, (_, k) => makeDoc((p.offset ?? 0) + k)),
      }),
    }));
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getAllByTestId('ol-result')).toHaveLength(20));
    expect(screen.queryByTestId('ol-more-error')).toBeNull();
    expect(s.calls[2]).toMatchObject({ offset: 10 });
  });
});

describe('first page failures', () => {
  it('shows an error with Retry (not "no results") and tells offline from other failures', async () => {
    const search = fakeSearch();
    search.respond(() => ({ ok: false, reason: 'network' }));
    setup('/add/search?q=x', search);
    const banner = await screen.findByTestId('ol-error');
    expect(banner.textContent).toContain('Could not reach Open Library');
    expect(screen.queryByTestId('ol-empty')).toBeNull();
    expect(search.calls).toHaveLength(1);
    // No automatic retry.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(search.calls).toHaveLength(1);

    search.respond(() => ({ ok: false, reason: 'throttled' }));
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.getByTestId('ol-error').textContent).toContain('busy right now'),
    );
    search.respond(() => ({ ok: false, reason: 'server' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.getByTestId('ol-error').textContent).toContain('did not answer'),
    );

    search.respond(() => ({
      ok: true,
      value: new OLSearchResult({ numFound: 1, docs: [makeDoc(0)] }),
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Book 0')).toBeTruthy();
    expect(screen.queryByTestId('ol-error')).toBeNull();
  });

  it('moves focus to the error, and Add book manually stays available', async () => {
    const search = fakeSearch();
    search.respond(() => ({ ok: false, reason: 'server' }));
    const { router } = setup('/add/search?q=x', search);
    await screen.findByTestId('ol-error');
    fireEvent.change(field(), { target: { value: 'dune' } });
    fireEvent.submit(field().closest('form')!);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('ol-error')));
    fireEvent.click(
      within(screen.getByTestId('ol-error')).getByRole('button', { name: 'Add book manually' }),
    );
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
  });
});

describe('offline', () => {
  it('says so instead of showing a spinner, requests nothing, and starts when back online', async () => {
    setOnLine(false);
    const { search } = setup('/add/search?q=dune');
    const banner = await screen.findByTestId('ol-offline');
    expect(banner.textContent).toContain('You are offline');
    expect(screen.queryByTestId('ol-loading')).toBeNull();
    expect(search.calls).toEqual([]);
    // A new search while offline is held back too.
    fireEvent.change(field(), { target: { value: 'other' } });
    fireEvent.submit(field().closest('form')!);
    await act(async () => {});
    expect(screen.getByTestId('ol-offline')).toBeTruthy();
    expect(search.calls).toEqual([]);

    setOnLine(true);
    expect(await screen.findByText('Book 0')).toBeTruthy();
    expect(search.calls).toHaveLength(1);
    expect(search.calls[0]!.query).toBe('other');
    expect(screen.queryByTestId('ol-offline')).toBeNull();
  });

  it('Try again while offline preserves the held search until the online event', async () => {
    setOnLine(false);
    const search = fakeSearch();
    setup('/add/search?q=dune', search);
    fireEvent.click(
      within(await screen.findByTestId('ol-offline')).getByRole('button', { name: 'Try again' }),
    );
    await act(async () => {});
    expect(search.calls).toEqual([]);
    expect(screen.getByTestId('ol-offline')).toBeTruthy();
    expect(screen.queryByTestId('ol-loading')).toBeNull();
    expect(screen.queryByTestId('ol-error')).toBeNull();
    setOnLine(true);
    expect(await screen.findByText('Book 0')).toBeTruthy();
    expect(search.calls).toHaveLength(1);
    expect(search.calls[0]!.query).toBe('dune');
  });

  it('keeps showing kept results while offline', async () => {
    const { router } = setup('/add/search?q=dune');
    await screen.findByText('Book 0');
    setOnLine(false);
    expect(screen.getByText('Book 0')).toBeTruthy();
    expect(screen.queryByTestId('ol-offline')).toBeNull();
    await act(async () => {
      await router.navigate('/add/search?q=dune&type=general');
    });
    expect(screen.getByText('Book 0')).toBeTruthy();
  });

  it('pre-empts the ISBN lookup too and offers the manual form', async () => {
    setOnLine(false);
    const { router } = setup('/add/search?q=9780306406157&type=isbn');
    const banner = await screen.findByTestId('ol-offline');
    expect(lookupIsbnMock).not.toHaveBeenCalled();
    fireEvent.click(within(banner).getByRole('button', { name: 'Add book manually' }));
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(loc(router).params.get('isbn')).toBe('9780306406157');
  });

  it('holds an explicit ISBN retry while offline and looks it up when online', async () => {
    setOnLine(false);
    lookupIsbnMock.mockResolvedValue(prefillBook('Recovered ISBN'));
    const { router } = setup('/add/search?q=9780306406157&type=isbn');
    fireEvent.click(
      within(await screen.findByTestId('ol-offline')).getByRole('button', { name: 'Try again' }),
    );
    await act(async () => {});
    expect(lookupIsbnMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('ol-offline')).toBeTruthy();
    setOnLine(true);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(lookupIsbnMock).toHaveBeenCalledTimes(1);
  });
});

describe('empty state', () => {
  async function emptyPage(path: string) {
    const search = fakeSearch();
    search.respond(() => ({ ok: true, value: new OLSearchResult({ numFound: 0, docs: [] }) }));
    const utils = setup(path, search);
    await screen.findByTestId('ol-empty');
    return utils;
  }

  it('says no results and offers the manual form with the status and the typed title', async () => {
    const { router } = await emptyPage('/add/search?q=zzz%20qqq&type=title&status=in-progress');
    expect(screen.getByText('No results found')).toBeTruthy();
    expect(screen.queryByText('0 results')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Click here to add the book manually' }));
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    const { params } = loc(router);
    expect(params.get('title')).toBe('zzz qqq');
    expect(params.get('status')).toBe('in-progress');
  });

  it('puts the text into author for the author chip and nothing for general', async () => {
    const { router } = await emptyPage('/add/search?q=nobody&type=author');
    fireEvent.click(screen.getByTestId('ol-add-manually'));
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(loc(router).params.get('author')).toBe('nobody');
    expect(loc(router).params.get('title')).toBeNull();
  });
});

describe('ISBN chip', () => {
  it('ignores Enter while the chip lookup is pending and keeps the prefilled navigation', async () => {
    let resolveLookup: (value: LookupIsbnResult) => void = () => undefined;
    lookupIsbnMock.mockReturnValue(
      new Promise((resolve) => {
        resolveLookup = resolve;
      }),
    );
    const { router } = setup('/add/search');
    await screen.findByTestId('route-ol-search');
    fireEvent.change(field(), { target: { value: '9780306406157' } });
    fireEvent.click(radio('ISBN'));
    expect(lookupIsbnMock).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(radio('ISBN'), { key: 'Enter' });
    fireEvent.submit(field().closest('form')!);
    expect(lookupIsbnMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveLookup(prefillBook('Chip result'));
      await Promise.resolve();
    });
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(loc(router).params.get('title')).toBe('Chip result');
  });

  it('a newer search prevents the old ISBN result from navigating', async () => {
    let resolveLookup: (value: LookupIsbnResult) => void = () => undefined;
    lookupIsbnMock.mockReturnValue(
      new Promise((resolve) => {
        resolveLookup = resolve;
      }),
    );
    const { router } = setup('/add/search');
    await screen.findByTestId('route-ol-search');
    fireEvent.change(field(), { target: { value: '9780306406157' } });
    fireEvent.click(radio('ISBN'));
    fireEvent.change(field(), { target: { value: 'new title' } });
    fireEvent.click(radio('Title'));
    await act(async () => {
      resolveLookup(prefillBook('Stale result'));
      await Promise.resolve();
    });
    expect(loc(router).path).toBe('/add/search');
    expect(loc(router).params.get('q')).toBe('new title');
  });

  it('finds the book and opens the form with the prefill, as a new history entry', async () => {
    lookupIsbnMock.mockResolvedValue(prefillBook('Found by ISBN'));
    const { router } = setup('/add/search?status=for-later');
    await screen.findByTestId('route-ol-search');
    fireEvent.click(radio('ISBN'));
    fireEvent.change(field(), { target: { value: '978-0-306-40615-7' } });
    fireEvent.submit(field().closest('form')!);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(lookupIsbnMock).toHaveBeenCalledTimes(1);
    expect(lookupIsbnMock.mock.calls[0]![0]).toBe('978-0-306-40615-7');
    expect(lookupIsbnMock.mock.calls[0]![1]).toMatchObject({ status: BookStatus.forLater });
    const { params } = loc(router);
    expect(params.get('title')).toBe('Found by ISBN');
    expect(params.get('isbn')).toBe('9780306406157');
    expect(params.get('coverId')).toBe('77');
    expect(params.get('work')).toBe('OL5W');
    expect(router.state.historyAction).toBe('PUSH');
    // Back returns to the search with the ISBN in the field and does not look it up again.
    await act(async () => {
      await router.navigate(-1);
    });
    expect(await screen.findByTestId('route-ol-search')).toBeTruthy();
    expect(field().value).toBe('978-0-306-40615-7');
    expect(radio('ISBN').getAttribute('aria-checked')).toBe('true');
    expect(lookupIsbnMock).toHaveBeenCalledTimes(1);
  });

  it('offers an explicit lookup for the URL ISBN without jumping to the form', async () => {
    lookupIsbnMock.mockResolvedValue(prefillBook('Found by ISBN'));
    const { router } = setup('/add/search?q=9780306406157&type=isbn');
    const ready = await screen.findByTestId('ol-isbn-ready');
    expect(ready.textContent).toContain('ISBN: 9780306406157');
    await act(async () => {});
    expect(lookupIsbnMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('ol-loading')).toBeNull();
    expect(loc(router).path).toBe('/add/search');
    const button = within(ready).getByRole('button', { name: 'Search' });
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(lookupIsbnMock).toHaveBeenCalledTimes(1);
    expect(lookupIsbnMock.mock.calls[0]![0]).toBe('9780306406157');
  });

  it('not found: the empty state with the manual form, ISBN prefilled; focus on it', async () => {
    lookupIsbnMock.mockResolvedValue({ kind: 'not-found' });
    const { router } = setup('/add/search');
    await screen.findByTestId('route-ol-search');
    fireEvent.click(radio('ISBN'));
    fireEvent.change(field(), { target: { value: '9780306406157' } });
    fireEvent.submit(field().closest('form')!);
    const empty = await screen.findByTestId('ol-empty');
    await waitFor(() => expect(document.activeElement).toBe(empty));
    fireEvent.click(screen.getByTestId('ol-add-manually'));
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(loc(router).params.get('isbn')).toBe('9780306406157');
  });

  it('error: an inline error with Retry that looks up again', async () => {
    lookupIsbnMock.mockResolvedValueOnce({ kind: 'error', reason: 'server', offline: false });
    const { router } = setup('/add/search?q=9780306406157&type=isbn');
    await screen.findByTestId('route-ol-search');
    fireEvent.submit(field().closest('form')!);
    const banner = await screen.findByTestId('ol-error');
    expect(banner.textContent).toContain('did not answer');
    await waitFor(() => expect(document.activeElement).toBe(banner));
    lookupIsbnMock.mockResolvedValueOnce(prefillBook('Second try'));
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(lookupIsbnMock).toHaveBeenCalledTimes(2);
  });

  it('error with a network failure says Open Library could not be reached', async () => {
    lookupIsbnMock.mockResolvedValue({ kind: 'error', reason: 'network', offline: true });
    setup('/add/search?q=9780306406157&type=isbn');
    await screen.findByTestId('route-ol-search');
    fireEvent.submit(field().closest('form')!);
    expect((await screen.findByTestId('ol-error')).textContent).toContain('Could not reach');
  });

  it.each([
    ['server', false, 'did not answer'],
    ['network', true, 'Could not reach'],
  ] as const)(
    'shows an incoming online %s scan failure immediately with Retry and manual add',
    async (reason, offline, message) => {
      expect(navigator.onLine).toBe(true);
      const { router } = setup('/add/search');
      await screen.findByTestId('route-ol-search');
      await act(() =>
        router.navigate('/add/search?q=9780306406157&type=isbn', {
          state: {
            bookshelfIsbnLookup: {
              query: '9780306406157',
              status: 'error',
              failure: { kind: 'error', reason, offline },
            },
          },
        }),
      );
      const banner = await screen.findByTestId('ol-error');
      expect(banner.textContent).toContain(message);
      expect(within(banner).getByRole('button', { name: 'Try again' })).toBeTruthy();
      expect(within(banner).getByRole('button', { name: 'Add book manually' })).toBeTruthy();
      expect(lookupIsbnMock).not.toHaveBeenCalled();
      lookupIsbnMock.mockResolvedValueOnce({ kind: 'not-found' });
      fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
      await screen.findByTestId('ol-empty');
      expect(lookupIsbnMock).toHaveBeenCalledTimes(1);
    },
  );

  it('shows the offline banner for an incoming scan failure while the browser is offline', async () => {
    setOnLine(false);
    const { router } = setup('/add/search');
    await screen.findByTestId('route-ol-search');
    await act(() =>
      router.navigate('/add/search?q=9780306406157&type=isbn', {
        state: {
          bookshelfIsbnLookup: {
            query: '9780306406157',
            status: 'error',
            failure: { kind: 'error', reason: 'network', offline: true },
          },
        },
      }),
    );
    const banner = await screen.findByTestId('ol-offline');
    expect(banner.textContent).toContain('You are offline');
    expect(within(banner).getByRole('button', { name: 'Add book manually' })).toBeTruthy();
    expect(field().value).toBe('9780306406157');
  });

  it('shows a spinner while the lookup runs and aborts it when the page closes', async () => {
    let signal: AbortSignal | undefined;
    lookupIsbnMock.mockImplementation(
      (_isbn: string, _d: unknown, deps: { signal: AbortSignal }) => {
        signal = deps.signal;
        return new Promise(() => undefined);
      },
    );
    const { unmount } = setup('/add/search?q=9780306406157&type=isbn');
    await screen.findByTestId('route-ol-search');
    fireEvent.submit(field().closest('form')!);
    expect(await screen.findByTestId('ol-loading')).toBeTruthy();
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});

describe('scanner button', () => {
  it('cleans a scanner marker reached after reload while the scanner is absent', async () => {
    const { router } = setup('/add/search?q=dune');
    await screen.findByText('Book 0');
    await act(() => router.navigate('/add/search?q=dune', { state: { bookshelfDialog: true } }));
    await waitFor(() => expect(router.state.location.state).toBeNull());
    expect(loc(router).path).toBe('/add/search');
    expect(screen.queryByRole('dialog', { name: 'Scanner' })).toBeNull();
  });

  it('opens the scanner and a scanned ISBN runs the ISBN lookup', async () => {
    lookupIsbnMock.mockResolvedValue(prefillBook('Scanned'));
    const { router } = setup('/add/search');
    await screen.findByTestId('route-ol-search');
    fireEvent.click(screen.getByRole('button', { name: 'Scan a barcode' }));
    fireEvent.click(await screen.findByRole('button', { name: 'fake scan' }));
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    expect(lookupIsbnMock.mock.calls[0]![0]).toBe('9780306406157');
    expect(loc(router).params.get('title')).toBe('Scanned');
  });

  it('a cancelled scan leaves the empty search screen', async () => {
    const { router } = setup('/add/search');
    await screen.findByTestId('route-ol-search');
    fireEvent.click(screen.getByRole('button', { name: 'Scan a barcode' }));
    fireEvent.click(await screen.findByRole('button', { name: 'fake close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(loc(router).path).toBe('/add/search');
    expect(lookupIsbnMock).not.toHaveBeenCalled();
  });
});

describe('focus after a search', () => {
  it('moves to the first result, not on entry', async () => {
    setup('/add/search');
    await screen.findByTestId('route-ol-search');
    fireEvent.change(field(), { target: { value: 'dune' } });
    fireEvent.submit(field().closest('form')!);
    await screen.findByText('Book 0');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Book 0' })),
    );
  });

  it('moves to the empty message when there is nothing', async () => {
    const search = fakeSearch();
    search.respond(() => ({ ok: true, value: new OLSearchResult({ numFound: 0, docs: [] }) }));
    setup('/add/search', search);
    await screen.findByTestId('route-ol-search');
    fireEvent.change(field(), { target: { value: 'zzz' } });
    fireEvent.submit(field().closest('form')!);
    const empty = await screen.findByTestId('ol-empty');
    await waitFor(() => expect(document.activeElement).toBe(empty));
  });
});

describe('kept results', () => {
  it('Back from the form shows the results at once, with no new request', async () => {
    const { router, search } = setup('/add/search?q=dune');
    const card = (await screen.findAllByTestId('ol-result'))[0]!;
    fireEvent.click(within(card).getByRole('button', { name: /Add book/ }));
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    // The router's address changes a moment before React has drawn the new page.
    await waitFor(() => expect(screen.queryAllByTestId('ol-result')).toHaveLength(0));
    await act(async () => {
      await router.navigate(-1);
    });
    expect(screen.getAllByTestId('ol-result')).toHaveLength(10);
    expect(screen.queryByTestId('ol-loading')).toBeNull();
    expect(field().value).toBe('dune');
    expect(search.calls).toHaveLength(1);
  });

  it('keeps the loaded pages too', async () => {
    const { router, search } = setup('/add/search?q=dune');
    await screen.findByText('Book 0');
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(screen.getAllByTestId('ol-result')).toHaveLength(20));
    fireEvent.click(
      within(screen.getAllByTestId('ol-result')[0]!).getByRole('button', { name: /Add book/ }),
    );
    await waitFor(() => expect(loc(router).path).toBe('/book/new'));
    await waitFor(() => expect(screen.queryAllByTestId('ol-result')).toHaveLength(0));
    await act(async () => {
      await router.navigate(-1);
    });
    expect(screen.getAllByTestId('ol-result')).toHaveLength(20);
    expect(search.calls).toHaveLength(2);
  });

  it('reserved characters travel literally in the query', async () => {
    const q = 'a&b #c ?d 100% e+f';
    const { search } = setup(`/add/search?q=${encodeURIComponent(q)}`);
    await screen.findByText('Book 0');
    expect(search.calls[0]!.query).toBe(q);
    expect(field().value).toBe(q);
  });
});

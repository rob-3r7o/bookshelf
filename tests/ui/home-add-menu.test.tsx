import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { BookFormat } from '../../src/core/constants/enums/book-format';
import { lookupIsbn } from '../../src/logic/open-library/lookup-isbn';
import type { LookupIsbnResult } from '../../src/logic/open-library/lookup-isbn';
import { AppShell } from '../../src/ui/app-shell/app-shell';
import { HomeScreen } from '../../src/ui/home-screen/home-screen';
import { renderRoutes } from './helpers/app-harness';
import { makeBook } from './helpers/books';
import { mockGetUserMedia, stubVideoEnvironment } from './helpers/scanner-fakes';
import { setViewportWidth } from './helpers/viewport';

vi.mock('../../src/logic/open-library/lookup-isbn', () => ({ lookupIsbn: vi.fn() }));
const lookup = vi.mocked(lookupIsbn);
const ISBN = '9780547928227';

function setup(list = 'for-later') {
  return renderRoutes(
    [`/?list=${list}`],
    [
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <HomeScreen /> },
          { path: '/book/new', element: <h1>New book destination</h1> },
          { path: '/add/search', element: <h1>Search destination</h1> },
          { path: '/statistics', element: <h1>Statistics destination</h1> },
        ],
      },
    ],
  );
}

const fab = () => screen.getByRole('button', { name: 'Add book' });
const menu = () => screen.getByRole('menu', { name: 'Add book' });

async function openScanner() {
  fireEvent.click(fab());
  const action = screen.getByRole('menuitem', { name: 'Scan a barcode' });
  action.focus();
  fireEvent.click(action);
  await screen.findByRole('dialog', { name: 'Scan a barcode' });
  // An exiting menu must not remain a connected focus-return target under the scanner.
  expect(action.isConnected).toBe(false);
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('manual-isbn')));
}

async function scan() {
  await openScanner();
  const field = screen.getByTestId('manual-isbn');
  fireEvent.change(field, { target: { value: ISBN } });
  fireEvent.submit(field.closest('form')!);
}

beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
  stubVideoEnvironment();
  mockGetUserMedia(() => Promise.reject(new DOMException('No camera', 'NotFoundError')));
  lookup.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('home add menu', () => {
  it.each([360, 599, 600, 1440])(
    'uses a sheet below 600 px and an anchored menu above (%i)',
    async (width) => {
      setViewportWidth(width);
      setup();
      const trigger = fab();
      trigger.focus();
      fireEvent.click(trigger);
      expect(menu()).toBeTruthy();
      expect(screen.queryByRole('dialog', { name: 'Add book' }) !== null).toBe(width < 600);
      expect(
        within(menu())
          .getAllByRole('menuitem')
          .map((item) => item.textContent),
      ).toEqual(['Add book manually', 'Search in Open Library', 'Scan a barcode']);
      const manual = screen.getByRole('menuitem', { name: 'Add book manually' });
      await waitFor(() => expect(document.activeElement).toBe(manual));
      fireEvent.keyDown(manual, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
      expect(document.activeElement).toBe(trigger);
    },
  );

  it.each([390, 1440])(
    'supports arrows and Enter and keeps the originating list (%i)',
    async (width) => {
      setViewportWidth(width);
      const { router } = setup('unfinished');
      fireEvent.click(fab());
      const items = within(menu()).getAllByRole('menuitem');
      await waitFor(() => expect(document.activeElement).toBe(items[0]));
      fireEvent.keyDown(items[0]!, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(items[1]);
      fireEvent.keyDown(items[1]!, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(items[2]);
      fireEvent.keyDown(items[2]!, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(items[1]);
      fireEvent.keyDown(items[1]!, { key: 'Enter' });
      await waitFor(() => expect(router.state.location.pathname).toBe('/add/search'));
      expect(router.state.location.search).toBe('?status=unfinished');
    },
  );

  it('manual menu action carries the active list', async () => {
    const { router } = setup('in-progress');
    fireEvent.click(fab());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add book manually' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/book/new'));
    expect(router.state.location.search).toBe('?status=in-progress');
  });

  it.each([
    ['n', '/book/new'],
    ['o', '/add/search'],
  ])('shortcut %s uses the active list', async (key, destination) => {
    const { router } = setup();
    fireEvent.keyDown(document.body, { key });
    await waitFor(() => expect(router.state.location.pathname).toBe(destination));
    expect(router.state.location.search).toBe('?status=for-later');
  });

  it('lists manual and Open Library shortcuts in help and blocks them in modals and fields', async () => {
    const { router } = setup();
    fireEvent.keyDown(document.body, { key: '?' });
    const help = screen.getByTestId('shortcut-help');
    expect(within(help).getByText('Add book manually')).toBeTruthy();
    expect(within(help).getByText('N')).toBeTruthy();
    expect(within(help).getByText('Search in Open Library')).toBeTruthy();
    expect(within(help).getByText('O')).toBeTruthy();
    fireEvent.keyDown(help, { key: 'o' });
    fireEvent.keyDown(help, { key: 'n' });
    expect(router.state.location.pathname).toBe('/');
    fireEvent.keyDown(within(help).getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('shortcut-help')).toBeNull());
    await openScanner();
    fireEvent.keyDown(screen.getByTestId('manual-isbn'), { key: 'n' });
    fireEvent.keyDown(screen.getByTestId('manual-isbn'), { key: 'o' });
    expect(router.state.location.pathname).toBe('/');
  });
});

describe('home scan', () => {
  it('opens the prefilled form, using current defaults and returning directly home on Back', async () => {
    const { router, stores } = setup();
    stores.defaultFormat.getState().setBookFormat(BookFormat.ebook);
    stores.defaultTags.getState().updateTag('Fantasy');
    lookup.mockResolvedValue({
      kind: 'found',
      prefill: {
        book: makeBook(1, {
          title: 'Scanned title',
          author: 'Scanned author',
          isbn: ISBN,
          status: BookStatus.forLater,
        }),
        coverId: 123,
        work: 'OL27482W',
      },
    });
    await scan();
    await waitFor(() => expect(router.state.location.pathname).toBe('/book/new'));
    const params = new URLSearchParams(router.state.location.search);
    expect(Object.fromEntries(params)).toMatchObject({
      title: 'Scanned title',
      author: 'Scanned author',
      isbn: ISBN,
      status: 'for-later',
      coverId: '123',
      work: 'OL27482W',
    });
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(lookup.mock.calls[0]?.[1]).toMatchObject({
      status: BookStatus.forLater,
      bookFormat: BookFormat.ebook,
      tags: ['Fantasy'],
    });
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.state).toBeNull();
  });

  it.each(['not-found', 'error', 'rejected'] as const)(
    'keeps the ISBN and list in search after %s',
    async (kind) => {
      const { router } = setup();
      if (kind === 'rejected') lookup.mockRejectedValue(new Error('Network failed'));
      else
        lookup.mockResolvedValue(
          kind === 'not-found' ? { kind } : { kind, reason: 'network', offline: true },
        );
      await scan();
      await waitFor(() => expect(router.state.location.pathname).toBe('/add/search'));
      expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({
        status: 'for-later',
        type: 'isbn',
        q: ISBN,
      });
      expect(router.state.location.state).toEqual({
        bookshelfIsbnLookup:
          kind === 'not-found'
            ? { query: ISBN, status: 'not-found' }
            : {
                query: ISBN,
                status: 'error',
                failure: { kind: 'error', reason: 'network', offline: true },
              },
      });
    },
  );

  it.each(['server', 'network'] as const)(
    'passes an online %s failure to search for immediate Retry and manual add',
    async (reason) => {
      expect(navigator.onLine).toBe(true);
      lookup.mockResolvedValue({ kind: 'error', reason, offline: reason === 'network' });
      const { router } = setup();
      await scan();
      await waitFor(() => expect(router.state.location.pathname).toBe('/add/search'));
      expect(router.state.location.state).toEqual({
        bookshelfIsbnLookup: {
          query: ISBN,
          status: 'error',
          failure: { kind: 'error', reason, offline: reason === 'network' },
        },
      });
    },
  );

  it.each([360, 1440])(
    'returns focus to the FAB after Escape and Back, including reopening (%i)',
    async (width) => {
      setViewportWidth(width);
      const { router } = setup();
      for (const close of ['Escape', 'Back']) {
        await openScanner();
        await waitFor(() => expect(router.state.location.state).toEqual({ bookshelfDialog: true }));
        if (close === 'Back') await act(() => router.navigate(-1));
        else fireEvent.keyDown(screen.getByTestId('manual-isbn'), { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        await waitFor(() => expect(router.state.location.state).toBeNull());
        expect(document.activeElement).toBe(fab());
        expect(lookup).not.toHaveBeenCalled();
      }
    },
  );

  it('does not leave a scanner blocker behind when selection navigation starts later', async () => {
    const { router, stores } = setup();
    const book = makeBook(1, { title: 'Selected after scanning', status: BookStatus.forLater });
    act(() =>
      stores.library.setState({
        status: 'ready',
        books: [book],
        lists: { ...stores.library.getState().lists, [BookStatus.forLater]: [book] },
      }),
    );
    await openScanner();
    fireEvent.keyDown(screen.getByTestId('manual-isbn'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(router.state.location.state).toBeNull());
    fireEvent.click(screen.getByRole('link', { name: 'Selected after scanning' }), {
      ctrlKey: true,
    });
    await waitFor(() => expect(router.state.location.state).toEqual({ bookshelfSelection: true }));
    await act(() => router.navigate('/statistics'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/statistics'));
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.state).toBeNull();
  });

  it('cleans a scanner marker reached after reload while the dialog is absent', async () => {
    const { router } = setup();
    await act(() => router.navigate('/?list=for-later', { state: { bookshelfDialog: true } }));
    await waitFor(() => expect(router.state.location.state).toBeNull());
    expect(router.state.location.pathname).toBe('/');
    expect(screen.queryByRole('dialog', { name: 'Scan a barcode' })).toBeNull();
  });

  it('cleans a scanner marker reached by Forward after dismissal', async () => {
    const { router } = setup();
    await openScanner();
    await waitFor(() => expect(router.state.location.state).toEqual({ bookshelfDialog: true }));
    fireEvent.keyDown(screen.getByTestId('manual-isbn'), { key: 'Escape' });
    await waitFor(() => expect(router.state.location.state).toBeNull());
    await act(() => router.navigate(1));
    await waitFor(() => expect(router.state.location.state).toBeNull());
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Scan a barcode' })).toBeNull(),
    );
  });

  it('aborts a pending lookup on departure and ignores its late answer', async () => {
    let finish!: (value: LookupIsbnResult) => void;
    lookup.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { router } = setup();
    await scan();
    await screen.findByRole('status', { name: 'Searching Open Library' });
    const signal = lookup.mock.calls[0]?.[2]?.signal;
    await act(() => router.navigate('/statistics'));
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      finish({ kind: 'not-found' });
      await Promise.resolve();
    });
    expect(router.state.location.pathname).toBe('/statistics');
  });

  it('lets Escape cancel a pending lookup without a late navigation', async () => {
    let finish!: (value: LookupIsbnResult) => void;
    lookup.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { router } = setup();
    await scan();
    await screen.findByRole('status', { name: 'Searching Open Library' });
    fireEvent.keyDown(screen.getByTestId('manual-isbn'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(router.state.location.state).toBeNull());
    expect(lookup.mock.calls[0]?.[2]?.signal?.aborted).toBe(true);
    await act(async () => {
      finish({ kind: 'not-found' });
      await Promise.resolve();
    });
    expect(router.state.location.pathname).toBe('/');
    expect(document.activeElement).toBe(fab());
    expect(screen.queryByRole('status', { name: 'Searching Open Library' })).toBeNull();
  });
});

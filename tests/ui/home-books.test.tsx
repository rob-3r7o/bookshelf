// P2-6: the home screen around the collection: active list, count, empty states, selection bar.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { SortType } from '../../src/core/constants/enums/sort-type';
import type { Book } from '../../src/model/book';
import { reconcileSelectionWithLibrary } from '../../src/ui/app-shell/app-stores';
import { renderRoutes } from './helpers/app-harness';
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
});
afterEach(cleanup);

function load(stores: ReturnType<typeof renderRoutes>['stores'], books: Book[]) {
  const lists = {
    [BookStatus.read]: [] as Book[],
    [BookStatus.inProgress]: [] as Book[],
    [BookStatus.forLater]: [] as Book[],
    [BookStatus.unfinished]: [] as Book[],
  };
  for (const b of books) lists[b.status].push(b);
  act(() => stores.library.setState({ status: 'ready', books, lists }));
}

describe('home lists', () => {
  const books = [
    makeBook(1, { title: 'Finished A', status: BookStatus.read }),
    makeBook(2, { title: 'Finished B', status: BookStatus.read, favourite: true }),
    makeBook(3, { title: 'Reading C', status: BookStatus.inProgress }),
  ];

  it('shows the active list sorted, with its count, and switches with the tabs', async () => {
    const { stores } = renderRoutes(['/']);
    load(stores, books);
    expect(await screen.findByText('Finished A')).toBeTruthy();
    expect(screen.queryByText('Reading C')).toBeNull();
    expect(screen.getByTestId('number-of-books').textContent).toBe('2');
    fireEvent.click(screen.getByRole('tab', { name: 'In progress' }));
    expect(await screen.findByText('Reading C')).toBeTruthy();
    expect(screen.queryByText('Finished A')).toBeNull();
    expect(screen.getByTestId('number-of-books').textContent).toBe('1');
  });

  it('keeps the total (for assistive technology and the e2e specs) as book-count', async () => {
    const { stores } = renderRoutes(['/']);
    load(stores, books);
    expect((await screen.findByTestId('book-count')).textContent).toBe('3 books');
  });

  it('shows "N (M)" when a filter hides books of the list', async () => {
    const { stores } = renderRoutes(['/']);
    stores.sort[BookStatus.read].getState().changeOnlyFavourite(true);
    load(stores, books);
    await screen.findByText('Finished B');
    expect(screen.queryByText('Finished A')).toBeNull();
    expect(screen.getByTestId('number-of-books').textContent).toBe('1(2)');
  });

  it('says the list is empty only when the list itself is empty', async () => {
    const { stores } = renderRoutes(['/?list=for-later']);
    load(stores, books);
    expect(await screen.findByTestId('list-empty')).toBeTruthy();
    expect(screen.getByText('This list is currently empty.')).toBeTruthy();
    expect(screen.queryByTestId('list-filtered-empty')).toBeNull();
  });

  it('offers to clear the filters when they leave nothing, and then shows the books', async () => {
    const { stores } = renderRoutes(['/']);
    const sort = stores.sort[BookStatus.read].getState();
    sort.changeOnlyFavourite(true);
    sort.changeTags('nonexistent');
    load(stores, books);
    expect(await screen.findByTestId('list-filtered-empty')).toBeTruthy();
    expect(screen.getByTestId('number-of-books').textContent).toBe('0(2)');
    fireEvent.click(
      within(screen.getByTestId('list-filtered-empty')).getByRole('button', {
        name: 'Clear filters',
      }),
    );
    expect(await screen.findByText('Finished A')).toBeTruthy();
    expect(screen.queryByTestId('list-filtered-empty')).toBeNull();
  });

  it('applies the list sort order from the sort store', async () => {
    const { stores } = renderRoutes(['/']);
    stores.sort[BookStatus.read].getState().changeSortType(SortType.byTitle);
    if (stores.sort[BookStatus.read].getState().state.isAsc)
      stores.sort[BookStatus.read].getState().toggleOrder(); // descending
    load(stores, books);
    await screen.findByText('Finished A');
    const titles = screen.getAllByTestId('book-card').map((c) => c.textContent);
    expect(titles[0]).toContain('Finished B');
    expect(titles[1]).toContain('Finished A');
  });
});

// Loaded when it is first opened: not a wait of the test that goes there.
beforeAll(() => import('../../src/ui/statistics-screen/statistics-screen'), 30_000);

describe('selection bar', () => {
  const books = [
    makeBook(1, { title: 'A', status: BookStatus.read }),
    makeBook(2, { title: 'B', status: BookStatus.read }),
    makeBook(3, { title: 'C', status: BookStatus.inProgress }),
  ];

  it('replaces the app bar, counts hidden selected books, and clears with the button or Esc', async () => {
    const { stores } = renderRoutes(['/']);
    load(stores, books);
    await screen.findByText('A');
    expect(screen.queryByTestId('selection-count')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A' }));
    expect(screen.getByTestId('selection-count').textContent).toBe('1 selected');
    // Another list: the selected book is no longer visible.
    fireEvent.click(screen.getByRole('tab', { name: 'In progress' }));
    expect((await screen.findByTestId('selection-count')).textContent).toBe(
      '1 selected (1 not visible)',
    );
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('selection-count')).toBeNull());
    expect([...stores.selected.getState().ids]).toEqual([]);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select C' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect([...stores.selected.getState().ids]).toEqual([]);
  });

  it('is cleared when leaving the books section', async () => {
    const { stores, router } = renderRoutes(['/']);
    load(stores, books);
    await screen.findByText('A');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A' }));
    await act(() => router.navigate('/statistics'));
    await waitFor(() => expect([...stores.selected.getState().ids]).toEqual([]));
  });

  it('drops selected books that disappear from the library', () => {
    const { stores } = renderRoutes(['/']);
    const stop = reconcileSelectionWithLibrary(stores);
    load(stores, books);
    stores.selected.getState().selectAll([1, 2, 3]);
    load(
      stores,
      books.filter((b) => b.id !== 2),
    );
    expect([...stores.selected.getState().ids].sort()).toEqual([1, 3]);
    stop();
  });
});

describe('browser Back while selecting', () => {
  const books = [
    makeBook(1, { title: 'A', status: BookStatus.read }),
    makeBook(2, { title: 'B', status: BookStatus.read }),
  ];

  async function setup() {
    const h = renderRoutes(['/statistics', '/']);
    load(h.stores, books);
    await screen.findByText('A');
    return h;
  }

  it('pops a marker entry when the selection starts; Back clears it and stays on home', async () => {
    const { router, stores } = await setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A' }));
    await waitFor(() => expect(router.state.location.state).toEqual({ bookshelfSelection: true }));
    expect(router.state.location.pathname).toBe('/');
    await act(() => router.navigate(-1));
    await waitFor(() => expect([...stores.selected.getState().ids]).toEqual([]));
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.state).toBeNull();
    expect(screen.queryByTestId('selection-count')).toBeNull();
    // Back again leaves home as usual.
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/statistics');
  });

  it.each([
    ['Esc', () => fireEvent.keyDown(document.body, { key: 'Escape' })],
    [
      'the X button',
      () => fireEvent.click(screen.getByRole('button', { name: 'Clear selection' })),
    ],
  ])('clearing with %s steps over the marker so history stays clean', async (_n, clear) => {
    const { router, stores } = await setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A' }));
    await waitFor(() => expect(router.state.location.state).not.toBeNull());
    clear();
    await waitFor(() => expect(router.state.location.state).toBeNull());
    expect([...stores.selected.getState().ids]).toEqual([]);
    // One Back goes straight to the previous page.
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/statistics');
  });

  it('does not push again for further selections, and keeps the marker across tab changes', async () => {
    const { router, stores } = await setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A' }));
    await waitFor(() => expect(router.state.location.state).not.toBeNull());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select B' }));
    fireEvent.click(screen.getByRole('tab', { name: 'In progress' }));
    await waitFor(() => expect(router.state.location.search).toBe('?list=in-progress'));
    expect(router.state.location.state).toEqual({ bookshelfSelection: true });
    expect([...stores.selected.getState().ids]).toEqual([1, 2]);
    await act(() => router.navigate(-1)); // one Back clears everything
    await waitFor(() => expect([...stores.selected.getState().ids]).toEqual([]));
    expect(router.state.location.pathname).toBe('/');
  });

  it('a navigation right after Esc is not undone by the pending pop of the marker', async () => {
    const { router } = await setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A' }));
    await waitFor(() => expect(router.state.location.state).not.toBeNull());
    fireEvent.keyDown(document.body, { key: 'Escape' });
    // Straight away, like Enter on a card: must end on the book, not be popped back.
    await act(() => router.navigate('/book/1'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/book/1'));
    await new Promise((r) => setTimeout(r, 50));
    expect(router.state.location.pathname).toBe('/book/1');
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.state).toBeNull();
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/statistics');
  });

  it('a navigation while the marker entry is still being pushed takes its place', async () => {
    const { router, stores } = await setup();
    // Select, Esc and open a book in one go: the marker push has been started, the router's
    // location has not caught up with it yet.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await act(() => router.navigate('/book/1'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/book/1'));
    await new Promise((r) => setTimeout(r, 50));
    expect(router.state.location.pathname).toBe('/book/1');
    expect([...stores.selected.getState().ids]).toEqual([]);
    // No marker entry is left between home and the book: Back, then Forward, then Back again.
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.state).toBeNull();
    await act(() => router.navigate(1));
    expect(router.state.location.pathname).toBe('/book/1');
    await act(() => router.navigate(-1));
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/statistics');
  });
});

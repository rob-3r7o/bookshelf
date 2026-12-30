// P2-6: cards per display / sort / rating type, selection, keyboard and virtualization.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DisplayType } from '../../src/core/constants/enums/display-type';
import { RatingType } from '../../src/core/constants/enums/rating-type';
import { SortType } from '../../src/core/constants/enums/sort-type';
import { AppStoresContext, type AppStores } from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import {
  BookCollection,
  type BookCollectionProps,
} from '../../src/ui/books-screen/book-collection';
import type { Book } from '../../src/model/book';
import { stubStores } from './helpers/app-harness';
import {
  BookFormat,
  BookStatus,
  DartDateTime,
  Reading,
  makeBook,
  makeBooks,
} from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(1000);
  window.scrollTo = () => undefined; // jsdom does not implement it; the virtualizer calls it
});
afterEach(cleanup);

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderCollection(
  props: BookCollectionProps,
  setup?: (stores: AppStores) => void,
  stores: AppStores = stubStores(),
) {
  setup?.(stores);
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <>
            <BookCollection {...props} />
            <Where />
          </>
        ),
      },
    ],
    { initialEntries: ['/'] },
  );
  render(
    <ShortcutsProvider isMac={false}>
      <AppStoresContext.Provider value={stores}>
        <RouterProvider router={router} />
      </AppStoresContext.Provider>
    </ShortcutsProvider>,
  );
  return { stores, router };
}

/** With other props later on. */
function renderChanging(first: BookCollectionProps) {
  let change: (next: BookCollectionProps) => void = () => undefined;
  function Changing() {
    const [props, setProps] = useState(first);
    change = setProps;
    return <BookCollection {...props} />;
  }
  const router = createMemoryRouter([{ path: '*', element: <Changing /> }]);
  render(
    <ShortcutsProvider isMac={false}>
      <AppStoresContext.Provider value={stubStores()}>
        <RouterProvider router={router} />
      </AppStoresContext.Provider>
    </ShortcutsProvider>,
  );
  return { rerender: (next: BookCollectionProps) => act(() => change(next)) };
}

const cards = () => screen.getAllByTestId('book-card');
const selectedIds = (s: AppStores) => [...s.selected.getState().ids].sort((a, b) => a - b);
const link = (title: string) => screen.getByRole('link', { name: title });

describe('list card content', () => {
  const book = makeBook(1, {
    title: 'The Long Walk',
    subtitle: 'A subtitle',
    author: 'Ann Author',
    publisher: 'Pub House',
    publicationYear: 1999,
    favourite: true,
    rating: 45,
    pages: 320,
    bookFormat: BookFormat.audiobook,
    tags: 'zeta|||||Álpha|||||beta',
  });

  it('shows title, subtitle, author, publisher and year, favourite, format and stars', () => {
    renderCollection({ books: [book] });
    const card = within(cards()[0]!);
    expect(card.getByText('The Long Walk')).toBeTruthy();
    expect(card.getByText('A subtitle')).toBeTruthy();
    expect(card.getByText('Ann Author')).toBeTruthy();
    expect(card.getByText('Pub House, 1999')).toBeTruthy();
    expect(card.getByTitle('Favourite')).toBeTruthy();
    expect(card.getByTitle('Audiobook')).toBeTruthy();
    expect(card.getByRole('img', { name: '4.5 out of 5' })).toBeTruthy();
  });

  it('has one link to the book, named by the title', () => {
    renderCollection({ books: [book] });
    expect(link('The Long Walk').getAttribute('href')).toBe('/book/1');
  });

  it('shows the rating as a number when the rating type says so', () => {
    renderCollection({ books: [book] }, (s) => s.ratingType.getState().change(RatingType.number));
    expect(screen.getByTestId('rating-number').textContent).toBe('4.5');
    expect(screen.queryByTestId('rating-stars')).toBeNull();
  });

  it('shows a rating only for finished books', () => {
    renderCollection({ books: [makeBook(1, { status: BookStatus.inProgress, rating: 40 })] });
    expect(screen.queryByRole('img', { name: /out of 5|Not rated/ })).toBeNull();
  });

  it('hides format and favourite icons per the display settings', () => {
    renderCollection({ books: [book] }, (s) => s.display.getState().setShowBookFormatOnList(false));
    expect(screen.queryByTitle('Audiobook')).toBeNull();
    expect(screen.getByTitle('Favourite')).toBeTruthy();
  });

  it('shows tag chips sorted by normalized text, linking to similar books, when enabled', () => {
    renderCollection({ books: [book] }, (s) => s.display.getState().setShowTagsOnList(true));
    const chips = within(cards()[0]!).getAllByRole('link', { name: /^(zeta|Álpha|beta)$/ });
    expect(chips.map((c) => c.textContent)).toEqual(['Álpha', 'beta', 'zeta']);
    expect(chips[0]!.getAttribute('href')).toBe('/similar/tag/%C3%81lpha');
  });

  it('does not show tags by default', () => {
    renderCollection({ books: [book] });
    expect(within(cards()[0]!).queryByText('beta')).toBeNull();
  });

  it('marks a selected tag chip on the similar-books screen (no link)', () => {
    renderCollection({ books: [book], selectedTag: 'beta' }, (s) =>
      s.display.getState().setShowTagsOnList(true),
    );
    expect(screen.queryByRole('link', { name: 'beta' })).toBeNull();
    expect(screen.getByText('beta')).toBeTruthy();
  });
});

describe('sort attribute on list cards', () => {
  const dated = makeBook(1, {
    status: BookStatus.read,
    pages: 320,
    publicationYear: 1984,
    readings: [
      new Reading(
        DartDateTime.parse('2026-03-01T00:00:00.000'),
        DartDateTime.parse('2026-03-09T00:00:00.000'),
      ),
    ],
  });
  const withSort = (type: SortType) => (s: AppStores) =>
    s.sort[BookStatus.read].getState().changeSortType(type);

  it.each([
    [SortType.byPages, '320 pages'],
    [SortType.byStartDate, 'March 1, 2026'],
    [SortType.byFinishDate, 'March 9, 2026'],
    [SortType.byDateAdded, 'January 1, 2026 10:05'],
    [SortType.byDateModified, 'January 1, 2026 10:05'],
    [SortType.byPublicationYear, 'Publication year'],
  ])('sort type %s shows %s', (type, text) => {
    renderCollection({ books: [dated] }, withSort(type));
    expect(within(cards()[0]!).getByText(text)).toBeTruthy();
  });

  it('shows the label for dates', () => {
    renderCollection({ books: [dated] }, withSort(SortType.byFinishDate));
    expect(within(cards()[0]!).getByText('Finished')).toBeTruthy();
  });

  it('shows nothing for title/author/rating sorts, when the value is missing, or when switched off', () => {
    renderCollection({ books: [makeBook(1)] }, withSort(SortType.byPages));
    expect(within(cards()[0]!).queryByText(/pages/)).toBeNull();
    cleanup();
    renderCollection({ books: [dated] }, withSort(SortType.byTitle));
    expect(within(cards()[0]!).queryByText(/pages|Publication year|Finished|Started/)).toBeNull();
    cleanup();
    renderCollection({ books: [dated] }, (s) => {
      withSort(SortType.byPages)(s);
      s.display.getState().setShowSortAttributesOnList(false);
    });
    expect(within(cards()[0]!).queryByText(/pages/)).toBeNull();
  });

  it("uses the sort state of the book's own list", () => {
    const reading = makeBook(1, { status: BookStatus.inProgress, pages: 99 });
    renderCollection({ books: [reading] }, (s) => {
      s.sort[BookStatus.inProgress].getState().changeSortType(SortType.byPages);
      s.sort[BookStatus.read].getState().changeSortType(SortType.byTitle);
    });
    expect(within(cards()[0]!).getByText('99 pages')).toBeTruthy();
  });

  it('compact cards have no sort attribute and no tags', () => {
    renderCollection({ books: [dated] }, (s) => {
      withSort(SortType.byPages)(s);
      s.display.getState().setDisplayType(DisplayType.compactList);
      s.display.getState().setShowTagsOnList(true);
    });
    expect(within(cards()[0]!).queryByText(/pages/)).toBeNull();
  });
});

describe('grid cards', () => {
  const plain = makeBook(1, { title: 'Plain', subtitle: 'Sub', author: 'Someone' });

  it('grid without a cover prints title, subtitle and author', () => {
    renderCollection({ books: [plain] }, (s) =>
      s.display.getState().setDisplayType(DisplayType.grid),
    );
    const card = within(cards()[0]!);
    expect(card.getByText('Plain')).toBeTruthy();
    expect(card.getByText('Sub')).toBeTruthy();
    expect(card.getByText('Someone')).toBeTruthy();
  });

  it('detailed grid puts the title over the cover or below it', () => {
    renderCollection({ books: [plain] }, (s) =>
      s.display.getState().setDisplayType(DisplayType.detailedGrid),
    );
    expect(within(cards()[0]!).getByText('Plain')).toBeTruthy();
    expect(within(cards()[0]!).queryByText('Someone')).toBeNull();
    cleanup();
    renderCollection({ books: [plain] }, (s) => {
      s.display.getState().setDisplayType(DisplayType.detailedGrid);
      s.display.getState().setShowTitleOverCover(false);
    });
    expect(within(cards()[0]!).getByText('Plain')).toBeTruthy();
    expect(within(cards()[0]!).getByText('Someone')).toBeTruthy();
  });

  it('uses gridSize columns on phones and fills the row on wider screens', () => {
    const columnsOf = () => {
      const row = cards()[0]!.closest('[data-index]') as HTMLElement;
      return getComputedStyle(row).gridTemplateColumns;
    };
    setViewportWidth(390);
    renderCollection({ books: makeBooks(20) }, (s) => {
      s.display.getState().setDisplayType(DisplayType.grid);
      s.display.getState().setGridSize(2);
    });
    expect(columnsOf()).toBe('repeat(2, minmax(0px, 1fr))');
    cleanup();
    setViewportWidth(1440);
    renderCollection({ books: makeBooks(20) }, (s) => {
      s.display.getState().setDisplayType(DisplayType.grid);
      s.display.getState().setGridSize(2);
    });
    // jsdom has no layout: the collection falls back to a 1024 px container (6 cards of 150 px+).
    expect(columnsOf()).toBe('repeat(6, minmax(0px, 1fr))');
  });
});

describe('covers', () => {
  it('reserves space only for books with a cover and loads it from the cache', async () => {
    const stores = stubStores();
    const requested: number[] = [];
    const listeners = new Map<number, (u: string | null) => void>();
    const covers: AppStores['covers'] = {
      request: (id) => {
        requested.push(id);
        return Promise.resolve('blob:cover-' + id);
      },
      peek: () => undefined,
      subscribe: (id, l) => {
        listeners.set(id, l);
        return () => listeners.delete(id);
      },
      start: () => () => undefined,
      dispose: () => undefined,
    };
    renderCollection({ books: [makeBook(1, { hasCover: true }), makeBook(2)] }, undefined, {
      ...stores,
      covers,
    });
    expect(screen.getAllByTestId('book-cover')).toHaveLength(1);
    await act(async () => {
      await Promise.resolve();
    });
    expect(requested).toEqual([1]);
    expect(screen.getByTestId('book-cover').querySelector('img')?.getAttribute('src')).toBe(
      'blob:cover-1',
    );
  });
});

describe('number of books and empty state', () => {
  it('shows N, and (M) only when filters hide books', () => {
    renderCollection({ books: makeBooks(3), totalCount: 3 });
    expect(screen.getByTestId('number-of-books').textContent).toBe('3');
    cleanup();
    renderCollection({ books: makeBooks(3), totalCount: 7 });
    expect(screen.getByTestId('number-of-books').textContent).toBe('3(7)');
  });

  it('hides the count when switched off and renders the empty slot without books', () => {
    renderCollection({ books: [], totalCount: 0, empty: <p>nothing here</p> }, (s) =>
      s.display.getState().setShowNumberOfBooks(false),
    );
    expect(screen.queryByTestId('number-of-books')).toBeNull();
    expect(screen.getByText('nothing here')).toBeTruthy();
  });
});

describe('selection (selectable collections)', () => {
  const books = makeBooks(6);

  it('opens the book on a plain click and does not select', () => {
    const { stores } = renderCollection({ books, selectable: true });
    fireEvent.click(link('Title 2'));
    expect(screen.getByTestId('where').textContent).toBe('/book/2');
    expect(selectedIds(stores)).toEqual([]);
  });

  it('toggles with Ctrl/Cmd+click and then with plain clicks while a selection exists', () => {
    const { stores } = renderCollection({ books, selectable: true });
    fireEvent.click(link('Title 2'), { ctrlKey: true });
    expect(selectedIds(stores)).toEqual([2]);
    expect(screen.getByTestId('where').textContent).toBe('/');
    fireEvent.click(link('Title 4')); // selection mode: toggles instead of opening
    expect(selectedIds(stores)).toEqual([2, 4]);
    fireEvent.click(link('Title 2'), { metaKey: true });
    expect(selectedIds(stores)).toEqual([4]);
    fireEvent.click(link('Title 4'));
    expect(selectedIds(stores)).toEqual([]);
    fireEvent.click(link('Title 5')); // empty again: opens
    expect(screen.getByTestId('where').textContent).toBe('/book/5');
  });

  it('after Select in the menu a plain press chooses, also when none is chosen, until it ends', () => {
    const { stores } = renderCollection({ books, selectable: true });
    act(() => stores.selected.getState().start());
    for (const expected of [[2], [], [2]]) {
      fireEvent.click(link('Title 2'));
      expect(selectedIds(stores)).toEqual(expected);
    }
    act(() => stores.selected.getState().deselectMany([2])); // what a bulk action does at its end
    fireEvent.click(link('Title 2'));
    expect(screen.getByTestId('where').textContent).toBe('/book/2');
  });

  it('selects a range in view order with Shift+click', () => {
    const { stores } = renderCollection({ books, selectable: true });
    fireEvent.click(link('Title 2'), { ctrlKey: true });
    fireEvent.click(link('Title 5'), { shiftKey: true });
    expect(selectedIds(stores)).toEqual([2, 3, 4, 5]);
    fireEvent.click(link('Title 1'), { shiftKey: true });
    expect(selectedIds(stores)).toEqual([1, 2, 3, 4, 5]);
  });

  it('has a checkbox per card only while books are chosen; it toggles, with Shift for ranges', () => {
    const { stores } = renderCollection({ books, selectable: true });
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    act(() => stores.selected.getState().start());
    expect(screen.getAllByRole('checkbox')).toHaveLength(6);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Title 3' }));
    expect(selectedIds(stores)).toEqual([3]);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Title 5' }), { shiftKey: true });
    expect(selectedIds(stores)).toEqual([3, 4, 5]);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select Title 4' }).checked).toBe(
      true,
    );
  });

  it('Space toggles the focused card and Ctrl+A selects the whole list', () => {
    const { stores } = renderCollection({ books, selectable: true });
    const first = link('Title 1');
    first.focus();
    fireEvent.keyDown(first, { key: ' ' });
    expect(selectedIds(stores)).toEqual([1]);
    fireEvent.keyDown(first, { key: ' ' });
    expect(selectedIds(stores)).toEqual([]);
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true });
    expect(selectedIds(stores)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('Ctrl+A in a text field is left to the browser', () => {
    const { stores } = renderCollection({ books, selectable: true });
    const input = document.createElement('input');
    document.body.append(input);
    fireEvent.keyDown(input, { key: 'a', ctrlKey: true });
    expect(selectedIds(stores)).toEqual([]);
    input.remove();
  });

  it('is off for non-selectable collections: no checkboxes, modifiers do not select', () => {
    const { stores } = renderCollection({ books });
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    fireEvent.click(link('Title 2'), { ctrlKey: true });
    fireEvent.keyDown(link('Title 2'), { key: ' ' });
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true });
    expect(selectedIds(stores)).toEqual([]);
  });

  it('marks selected cards', () => {
    renderCollection({ books, selectable: true });
    fireEvent.click(link('Title 3'), { ctrlKey: true });
    expect(cards().map((c) => c.getAttribute('data-selected'))).toEqual([
      'false',
      'false',
      'true',
      'false',
      'false',
      'false',
    ]);
  });
});

describe('keyboard navigation', () => {
  it('has one tab stop that follows focus; arrows, Home and End move it (list)', () => {
    renderCollection({ books: makeBooks(5), selectable: true });
    const stops = () =>
      screen
        .getAllByRole('link')
        .filter((l) => l.getAttribute('tabindex') === '0')
        .map((l) => l.getAttribute('aria-label'));
    expect(stops()).toEqual(['Title 1']);
    link('Title 1').focus();
    fireEvent.keyDown(link('Title 1'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(link('Title 2'));
    expect(stops()).toEqual(['Title 2']);
    fireEvent.keyDown(link('Title 2'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(link('Title 1'));
    fireEvent.keyDown(link('Title 1'), { key: 'ArrowUp' }); // stays at the start
    expect(document.activeElement).toBe(link('Title 1'));
    fireEvent.keyDown(link('Title 1'), { key: 'End' });
    expect(document.activeElement).toBe(link('Title 5'));
    fireEvent.keyDown(link('Title 5'), { key: 'Home' });
    expect(document.activeElement).toBe(link('Title 1'));
  });

  it('moves by columns with Up/Down and by one with Left/Right in a grid', () => {
    setViewportWidth(390);
    renderCollection({ books: makeBooks(9), selectable: true }, (s) => {
      s.display.getState().setDisplayType(DisplayType.grid);
      s.display.getState().setGridSize(3);
    });
    link('Title 1').focus();
    fireEvent.keyDown(link('Title 1'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(link('Title 2'));
    fireEvent.keyDown(link('Title 2'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(link('Title 5'));
    fireEvent.keyDown(link('Title 5'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(link('Title 4'));
    fireEvent.keyDown(link('Title 4'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(link('Title 1'));
  });

  it('Left goes forward and Right back in a right-to-left grid', () => {
    document.documentElement.dir = 'rtl';
    try {
      renderCollection({ books: makeBooks(3) }, (s) => {
        s.display.getState().setDisplayType(DisplayType.grid);
        s.display.getState().setGridSize(3);
      });
      link('Title 1').focus();
      fireEvent.keyDown(link('Title 1'), { key: 'ArrowLeft' });
      expect(document.activeElement).toBe(link('Title 2'));
      fireEvent.keyDown(link('Title 2'), { key: 'ArrowRight' });
      expect(document.activeElement).toBe(link('Title 1'));
    } finally {
      document.documentElement.removeAttribute('dir');
    }
  });

  it('Left/Right do nothing in a list', () => {
    renderCollection({ books: makeBooks(3) });
    link('Title 1').focus();
    fireEvent.keyDown(link('Title 1'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(link('Title 1'));
  });
});

describe('virtualization', () => {
  it('renders only the cards near the viewport for 3,000 books (list)', () => {
    renderCollection({ books: makeBooks(3000), totalCount: 3000, selectable: true });
    const n = cards().length;
    expect(n).toBeGreaterThan(3);
    expect(n).toBeLessThan(40);
    const list = screen.getByRole('list');
    expect(parseInt(list.style.height || getComputedStyle(list).height, 10)).toBeGreaterThan(
      3000 * 100,
    );
  });

  it('renders only a window of rows in every display type', () => {
    for (const type of [DisplayType.compactList, DisplayType.grid, DisplayType.detailedGrid]) {
      cleanup();
      renderCollection({ books: makeBooks(3000), selectable: true }, (s) =>
        s.display.getState().setDisplayType(type),
      );
      expect(cards().length, String(type)).toBeLessThan(120);
      expect(cards().length, String(type)).toBeGreaterThan(3);
    }
  });

  it('keeps a tab stop when the focused card has been virtualized away', () => {
    renderCollection({ books: makeBooks(3000), selectable: true });
    const first = link('Title 1');
    first.focus();
    // The tab stop is always on a rendered card.
    const stops = screen.getAllByRole('link').filter((l) => l.getAttribute('tabindex') === '0');
    expect(stops).toHaveLength(1);
  });
});

describe('virtualization keeps keyboard focus', () => {
  const scrollTo = (y: number) =>
    act(() => {
      Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
      window.dispatchEvent(new Event('scroll'));
    });
  afterEach(() => {
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('keeps the focused card mounted and focused when it is scrolled out of the window', () => {
    renderCollection({ books: makeBooks(3000), selectable: true });
    act(() => link('Title 1').focus());
    expect(document.activeElement).toBe(link('Title 1'));
    scrollTo(100_000);
    // The window moved far away: the first card would have been unmounted without the fix.
    expect(screen.queryByText('Title 2')).toBeNull();
    expect(document.activeElement).toBe(link('Title 1'));
    expect(link('Title 1').getAttribute('tabindex')).toBe('0');
  });

  it('keeps only the card that has focus now', () => {
    renderCollection({ books: makeBooks(3000), selectable: true });
    act(() => link('Title 1').focus());
    act(() => link('Title 2').focus());
    scrollTo(100_000);
    expect(screen.queryByText('Title 1')).toBeNull();
    expect(document.activeElement).toBe(link('Title 2'));
  });
});

describe('Ctrl+A in selection with filtered lists', () => {
  it('selects exactly the books of the (filtered) collection it was given', () => {
    const { stores } = renderCollection({ books: [makeBook(10), makeBook(12)], selectable: true });
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true });
    expect(selectedIds(stores)).toEqual([10, 12]);
  });
});

describe('sections', () => {
  const [one, two, three] = makeBooks(3) as [Book, Book, Book];
  const sections = [
    { key: 'g:fantasy', title: 'Fantasy', books: [one, two] },
    { key: 'g:horror', title: 'Horror', books: [two, three] },
  ];
  const all = { books: [one, two, three], totalCount: 3, sections, selectable: true };
  const heading = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
  const places = () =>
    [...document.querySelectorAll<HTMLElement>('[data-place]')].map((e) => e.dataset.place);

  it('show a book under each heading, with its count, and count each book once in all', () => {
    renderCollection(all);
    expect(cards().map((c) => c.getAttribute('data-book-id'))).toEqual(['1', '2', '2', '3']);
    expect(heading('Fantasy').textContent).toBe('Fantasy2');
    expect(heading('Fantasy').getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Horror 2' })).toBeTruthy();
    expect(screen.getByTestId('number-of-books').textContent).toBe('3');
    // Which of the two it is.
    expect(
      screen
        .getAllByRole('link', { name: 'Title 2' })
        .map((l) => l.getAttribute('aria-description')),
    ).toEqual(['Fantasy', 'Horror']);
  });

  it('are closed and opened by their heading; a closed one hides its cards only', () => {
    const toggled: string[] = [];
    renderCollection({
      ...all,
      closed: new Set(['g:fantasy']),
      onToggleSection: (key) => toggled.push(key),
    });
    expect(heading('Fantasy').getAttribute('aria-expanded')).toBe('false');
    expect(cards().map((c) => c.getAttribute('data-book-id'))).toEqual(['2', '3']);
    fireEvent.click(heading('Fantasy'));
    fireEvent.click(heading('Horror'));
    expect(toggled).toEqual(['g:fantasy', 'g:horror']);
  });

  it('choosing a book chooses it wherever it stands; Ctrl+A also takes closed sections', () => {
    const { stores } = renderCollection({ ...all, closed: new Set(['g:fantasy']) });
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true });
    expect(selectedIds(stores)).toEqual([1, 2, 3]);
    cleanup();
    const again = renderCollection(all).stores;
    fireEvent.click(screen.getAllByRole('link', { name: 'Title 2' })[1]!, { ctrlKey: true });
    expect(selectedIds(again)).toEqual([2]);
    expect(cards().map((c) => c.getAttribute('data-selected'))).toEqual([
      'false',
      'true',
      'true',
      'false',
    ]);
  });

  it('a range goes from place to place, over headings', () => {
    const { stores } = renderCollection(all);
    fireEvent.click(screen.getAllByRole('link', { name: 'Title 2' })[1]!, { ctrlKey: true });
    fireEvent.click(link('Title 3'), { shiftKey: true });
    expect(selectedIds(stores)).toEqual([2, 3]);
    fireEvent.click(link('Title 1'), { shiftKey: true });
    expect(selectedIds(stores)).toEqual([1, 2, 3]);
  });

  it('arrows go through headings and both cards of a book; there is one tab stop', () => {
    renderCollection(all);
    const [first] = document.querySelectorAll<HTMLElement>('[data-place]');
    act(() => first!.focus());
    const seen = [document.activeElement as HTMLElement];
    for (let i = 0; i < 5; i++) {
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
      seen.push(document.activeElement as HTMLElement);
    }
    expect(seen.map((e) => e.dataset.place)).toEqual(places());
    expect(document.querySelectorAll('[data-place][tabindex="0"]')).toHaveLength(1);
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(heading('Fantasy'));
    // The button's own keys are left to the browser.
    expect(fireEvent.keyDown(document.activeElement!, { key: ' ' })).toBe(true);
  });

  it('a section that is closed around the focus gives it to its heading', () => {
    const { rerender } = renderChanging(all);
    act(() => screen.getAllByRole('link', { name: 'Title 2' })[0]!.focus());
    rerender({ ...all, closed: new Set(['g:fantasy']) });
    expect(document.activeElement).toBe(heading('Fantasy'));
  });

  it('a card that is gone gives the focus to the nearest one in its section', () => {
    const { rerender } = renderChanging(all);
    act(() => screen.getAllByRole('link', { name: 'Title 2' })[0]!.focus());
    rerender({
      ...all,
      books: [one, three],
      sections: [
        { ...sections[0]!, books: [one] },
        { ...sections[1]!, books: [three] },
      ],
    });
    expect(document.activeElement).toBe(link('Title 1'));
  });

  it('the checkboxes of a book say in which section they are', () => {
    const { stores } = renderCollection(all);
    act(() => stores.selected.getState().start());
    expect(
      screen
        .getAllByRole('checkbox', { name: 'Select Title 2' })
        .map((box) => box.getAttribute('aria-description')),
    ).toEqual(['Fantasy', 'Horror']);
  });
});

describe('focus and ranges when the collection changes', () => {
  it('stays on the card when the number of columns changes', () => {
    const books = makeBooks(12);
    const stores = stubStores();
    stores.display.getState().setDisplayType(DisplayType.grid);
    setViewportWidth(390);
    act(() => stores.display.getState().setGridSize(4));
    renderCollection({ books }, undefined, stores);
    act(() => link('Title 7').focus());
    act(() => stores.display.getState().setGridSize(3));
    expect(document.activeElement).toBe(link('Title 7'));
  });

  it('is not taken back by a card that goes after the reader has left it', () => {
    const books = makeBooks(3);
    const { rerender } = renderChanging({ books });
    act(() => link('Title 2').focus());
    act(() => link('Title 2').blur());
    rerender({ books: [books[0]!, books[2]!] });
    expect(document.activeElement).toBe(document.body);
  });

  it('a range does not begin where an earlier selection did', () => {
    const { stores } = renderCollection({ books: makeBooks(6), selectable: true });
    fireEvent.click(link('Title 2'), { ctrlKey: true });
    act(() => stores.selected.getState().clear());
    fireEvent.click(link('Title 6'), { shiftKey: true });
    expect(selectedIds(stores)).toEqual([6]);
  });
});

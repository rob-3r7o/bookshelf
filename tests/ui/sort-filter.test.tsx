// P2-7: the sort/filter sheet and the Display screen.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BookFormat } from '../../src/core/constants/enums/book-format';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { DisplayType } from '../../src/core/constants/enums/display-type';
import { SortType } from '../../src/core/constants/enums/sort-type';
import { deriveAuthors, deriveFinishedYears, deriveTags } from '../../src/logic/cubit/book-cubit';
import type { Book } from '../../src/model/book';
import type { BookGenre } from '../../src/model/book-genre';
import { renderRoutes } from './helpers/app-harness';
import { DartDateTime, Reading, makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(1000); // dialog + toolbar button
  window.scrollTo = () => undefined;
});
afterEach(cleanup);

const finished = (year: number) =>
  new Reading(
    DartDateTime.parse(`${year}-01-01T00:00:00.000`),
    DartDateTime.parse(`${year}-02-01T00:00:00.000`),
  );

const books: Book[] = [
  makeBook(1, {
    title: 'Alpha',
    status: BookStatus.read,
    favourite: true,
    tags: 'sf|||||Café',
    readings: [finished(2024)],
    pages: 300,
  }),
  makeBook(2, {
    title: 'Beta',
    status: BookStatus.read,
    tags: 'sf',
    readings: [finished(2023)],
    bookFormat: BookFormat.ebook,
    pages: 100,
  }),
  makeBook(3, {
    title: 'Gamma',
    status: BookStatus.read,
    readings: [finished(2023)],
    bookFormat: BookFormat.audiobook,
    pages: 200,
  }),
  makeBook(4, { title: 'Delta', status: BookStatus.inProgress, tags: 'wip', favourite: true }),
];

function load(stores: ReturnType<typeof renderRoutes>['stores']) {
  const lists = {
    [BookStatus.read]: books.filter((b) => b.status === BookStatus.read),
    [BookStatus.inProgress]: books.filter((b) => b.status === BookStatus.inProgress),
    [BookStatus.forLater]: [] as Book[],
    [BookStatus.unfinished]: [] as Book[],
  };
  const read = lists[BookStatus.read];
  act(() =>
    stores.library.setState({
      status: 'ready',
      books,
      lists,
      tags: deriveTags(books),
      authors: deriveAuthors(books),
      finishedYears: deriveFinishedYears(read),
    }),
  );
}

async function setup(path = '/') {
  const h = renderRoutes([path]);
  // Predictable order for the assertions: title ascending in every list.
  for (const kind of [BookStatus.read, BookStatus.inProgress]) {
    h.stores.sort[kind].getState().changeSortType(SortType.byTitle);
    if (!h.stores.sort[kind].getState().state.isAsc) h.stores.sort[kind].getState().toggleOrder();
  }
  load(h.stores);
  await screen.findByTestId('book-collection');
  return h;
}

const titles = () =>
  screen.queryAllByTestId('book-card').map((c) => c.querySelector('h2')?.textContent);
const openSheet = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Sort / filter' }));
  return await screen.findByRole('dialog', { name: 'Sort / filter' });
};
const chipNames = (group: HTMLElement) =>
  within(group)
    .getAllByRole('button')
    .map((b) => b.textContent);
const pick = async (combobox: HTMLElement, option: string) => {
  fireEvent.mouseDown(combobox);
  fireEvent.click(within(await screen.findByRole('listbox')).getByRole('option', { name: option }));
};

describe('sort/filter sheet', () => {
  it('opens from the toolbar button, stays open while controls apply live, closes on Esc and returns focus', async () => {
    await setup();
    const button = screen.getByRole('button', { name: 'Sort / filter' });
    button.focus();
    const dialog = await openSheet();
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Only favourite' }));
    expect(titles()).toEqual(['Alpha']); // live, behind the open sheet
    expect(screen.getByRole('dialog', { name: 'Sort / filter' })).toBeTruthy();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(button);
  });

  it('sorts by the chosen type and direction, per list', async () => {
    const { stores } = await setup();
    const dialog = await openSheet();
    await pick(within(dialog).getByRole('combobox', { name: 'Sort by' }), 'Pages');
    expect(stores.sort[BookStatus.read].getState().state.sortType).toBe(SortType.byPages);
    expect(titles()).toEqual(['Beta', 'Gamma', 'Alpha']); // pages 100, 200, 300 ascending
    fireEvent.click(within(dialog).getByRole('button', { name: /Sort direction: Ascending/ }));
    expect(titles()).toEqual(['Alpha', 'Gamma', 'Beta']);
    expect(within(dialog).getByRole('button', { name: /Sort direction: Descending/ })).toBeTruthy();
    // The in-progress list has its own state.
    expect(stores.sort[BookStatus.inProgress].getState().state.sortType).toBe(SortType.byTitle);
  });

  it('offers the sort options of the current list', async () => {
    await setup('/?list=in-progress');
    const dialog = await openSheet();
    fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: 'Sort by' }));
    const options = within(await screen.findByRole('listbox'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual([
      'Title',
      'Author',
      'Pages',
      'Start date',
      'Publisher',
      'Publication year',
      'Date added',
      'Date modified',
    ]);
  });

  it('shows favourite and finish-year controls for the read list only', async () => {
    await setup();
    let dialog = await openSheet();
    expect(within(dialog).getByRole('switch', { name: 'Only favourite' })).toBeTruthy();
    expect(chipNames(within(dialog).getByTestId('year-chips'))).toEqual([
      'Select all',
      '2024',
      '2023',
    ]);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('tab', { name: 'In progress' }));
    dialog = await openSheet();
    expect(within(dialog).queryByRole('switch', { name: 'Only favourite' })).toBeNull();
    expect(within(dialog).queryByTestId('year-chips')).toBeNull();
  });

  it('filters by book format', async () => {
    await setup();
    const dialog = await openSheet();
    await pick(within(dialog).getByRole('combobox', { name: 'Filter by book format' }), 'E-books');
    expect(titles()).toEqual(['Beta']);
    await pick(
      within(dialog).getByRole('combobox', { name: 'Filter by book format' }),
      'All book formats',
    );
    expect(titles()).toEqual(['Alpha', 'Beta', 'Gamma']);
  });

  it('filters by finish years, with select-all as set equality', async () => {
    const { stores } = await setup();
    const dialog = await openSheet();
    const years = within(dialog).getByTestId('year-chips');
    fireEvent.click(within(years).getByRole('button', { name: '2024' }));
    expect(titles()).toEqual(['Alpha']);
    fireEvent.click(within(years).getByRole('button', { name: '2023' }));
    expect(titles()).toEqual(['Alpha', 'Beta', 'Gamma']);
    // Both selected, in click order 2024|2023 (not the library order): select-all is lit all the same.
    expect(
      within(years).getByRole('button', { name: 'Select all' }).getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(within(years).getByRole('button', { name: 'Select all' }));
    expect(stores.sort[BookStatus.read].getState().state.years).toBeNull();
    expect(
      within(years).getByRole('button', { name: 'Select all' }).getAttribute('aria-pressed'),
    ).toBe('false');
    fireEvent.click(within(years).getByRole('button', { name: 'Select all' }));
    expect(stores.sort[BookStatus.read].getState().state.years).toBe('2024|||||2023');
  });

  it('filters by tags (any, all, excluding) and keeps AND / exclude exclusive', async () => {
    const { stores } = await setup();
    const dialog = await openSheet();
    const tags = within(dialog).getByTestId('tag-chips');
    expect(chipNames(tags)).toEqual(['Select all', 'Café', 'sf', 'wip']); // all books, accent-insensitive order
    fireEvent.click(within(tags).getByRole('button', { name: 'sf' }));
    expect(titles()).toEqual(['Alpha', 'Beta']);
    fireEvent.click(within(tags).getByRole('button', { name: 'Café' }));
    expect(titles()).toEqual(['Alpha', 'Beta']); // any of the selected tags
    const all = within(dialog).getByRole('switch', { name: 'Only books with all selected tags' });
    const out = within(dialog).getByRole('switch', { name: 'Filter out selected tags' });
    fireEvent.click(all);
    expect(titles()).toEqual(['Alpha']);
    fireEvent.click(out);
    expect((all as HTMLInputElement).checked).toBe(false);
    expect((out as HTMLInputElement).checked).toBe(true);
    expect(titles()).toEqual(['Gamma']); // books without sf and Café (untagged ones are kept)
    fireEvent.click(all);
    expect((out as HTMLInputElement).checked).toBe(false);
    expect(stores.sort[BookStatus.read].getState().state.filterTagsAsAnd).toBe(true);
  });

  it('keeps a selected tag that no longer exists so it can be removed', async () => {
    const { stores } = await setup();
    stores.sort[BookStatus.read].getState().changeTags('gone');
    const dialog = await openSheet();
    const gone = within(within(dialog).getByTestId('tag-chips')).getByRole('button', {
      name: 'gone',
    });
    expect(gone.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(gone);
    expect(stores.sort[BookStatus.read].getState().state.tags).toBeNull();
  });

  it('hides the tag controls when there are no tags and none selected', async () => {
    const { stores } = renderRoutes(['/']);
    act(() => stores.library.setState({ status: 'ready' }));
    await screen.findByTestId('book-collection');
    const dialog = await openSheet();
    expect(within(dialog).queryByTestId('tag-chips')).toBeNull();
    expect(within(dialog).queryByRole('switch', { name: 'Filter out selected tags' })).toBeNull();
  });

  describe('genres', () => {
    const genres: Partial<Record<number, BookGenre[]>> = {
      1: ['g:fantasy', 'c:Epic'],
      2: ['g:fantasy'],
    };
    const withGenres = async () => {
      const h = await setup();
      const { lists } = h.stores.library.getState();
      const read = lists[BookStatus.read].map((b) => b.copyWith({ genres: genres[b.id!] ?? [] }));
      act(() =>
        h.stores.library.setState({
          books: [...read, ...lists[BookStatus.inProgress]],
          lists: { ...lists, [BookStatus.read]: read },
        }),
      );
      return h;
    };
    const headings = () => screen.queryAllByTestId('section-heading').map((h) => h.textContent);

    it('are offered once a book has one; the list is filtered by any of them', async () => {
      await setup();
      expect(within(await openSheet()).queryByTestId('genre-chips')).toBeNull();
      cleanup();
      const { stores } = await withGenres();
      const dialog = await openSheet();
      const chips = await within(dialog).findByTestId('genre-chips');
      expect(chipNames(chips)).toEqual(['Epic', 'Fantasy', 'No genre']);
      fireEvent.click(within(chips).getByRole('button', { name: 'Epic' }));
      expect(titles()).toEqual(['Alpha']);
      fireEvent.click(within(chips).getByRole('button', { name: 'No genre' }));
      expect(titles()).toEqual(['Alpha', 'Gamma']);
      expect(within(chips).getByRole('button', { name: 'Epic' }).ariaPressed).toBe('true');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Clear filters' }));
      expect(titles()).toEqual(['Alpha', 'Beta', 'Gamma']);
      expect(stores.sort[BookStatus.read].getState().state.genres).toEqual([]);
    });

    it('say so when chosen books are in a closed section', async () => {
      const { stores } = await withGenres();
      act(() => stores.sort[BookStatus.read].getState().changeGroupByGenre(true));
      act(() => stores.selected.getState().selectAll([1, 2, 3]));
      expect(screen.getByTestId('selection-count').textContent).toBe('3 selected');
      // Beta is only there; Alpha is under Epic too.
      fireEvent.click(screen.getByRole('button', { name: /^Fantasy/ }));
      expect(screen.getByTestId('selection-count').parentElement!.textContent).toContain('1');
      fireEvent.click(screen.getByTestId('bulk-delete'));
      expect(await screen.findByTestId('bulk-hidden-note')).toBeTruthy();
      cleanup();
      // It is remembered while the app is open: open again for the next test.
      await withGenres().then(({ stores: again }) =>
        act(() => again.sort[BookStatus.read].getState().changeGroupByGenre(true)),
      );
      fireEvent.click(screen.getByRole('button', { name: /^Fantasy/ }));
    });

    it('can be looked for when there are many', async () => {
      const { stores } = await withGenres();
      const many = Array.from({ length: 20 }, (_, i) => `c:Kind ${i}` as BookGenre);
      act(() =>
        stores.library.setState((s) => ({
          books: [...s.books, makeBook(9, { genres: many })],
        })),
      );
      const dialog = await openSheet();
      const chips = within(dialog).getByTestId('genre-chips');
      fireEvent.click(within(chips).getByRole('button', { name: 'Epic' }));
      fireEvent.change(within(dialog).getByRole('searchbox', { name: 'Search genres' }), {
        target: { value: 'fánt' },
      });
      // What is chosen stays.
      expect(chipNames(chips)).toEqual(['Epic', 'Fantasy']);
    });

    it('group the list: a book under each of its genres, those without one last', async () => {
      const { stores } = await withGenres();
      const dialog = await openSheet();
      fireEvent.click(await within(dialog).findByRole('switch', { name: 'Group by genre' }));
      await waitFor(() => expect(headings()).toEqual(['Epic1', 'Fantasy2', 'No genre1']));
      expect(titles()).toEqual(['Alpha', 'Alpha', 'Beta', 'Gamma']);
      // Its sections are its own; no filter is on.
      expect(stores.sort[BookStatus.inProgress].getState().state.groupByGenre).toBe(false);
      expect(screen.queryByTestId('filters-active')).toBeNull();

      fireEvent.click(screen.getAllByTestId('section-heading')[1]!);
      expect(titles()).toEqual(['Alpha', 'Gamma']);
      fireEvent.click(screen.getAllByTestId('section-heading')[1]!);

      fireEvent.click(within(dialog).getByRole('button', { name: 'Fantasy' }));
      expect(headings()).toEqual(['Fantasy2']);
      // Clearing the filters keeps the sections.
      fireEvent.click(within(dialog).getByRole('button', { name: 'Clear filters' }));
      expect(headings()).toHaveLength(3);
    });
  });

  it('shows an indicator while filters are active and clears them', async () => {
    const { stores } = await setup();
    expect(screen.queryByTestId('filters-active')).toBeNull();
    const dialog = await openSheet();
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Only favourite' }));
    const indicator = screen.getByTestId('filters-active');
    expect(indicator.textContent).toContain('Filters are active');
    fireEvent.click(within(indicator).getByRole('button', { name: 'Clear filters', hidden: true }));
    expect(screen.queryByTestId('filters-active')).toBeNull();
    expect(stores.sort[BookStatus.read].getState().state.onlyFavourite).toBe(false);
    expect(titles()).toEqual(['Alpha', 'Beta', 'Gamma']);
  });

  it('applies the title option "ignore leading articles" switch to the state', async () => {
    const { stores } = await setup();
    const dialog = await openSheet();
    fireEvent.click(within(dialog).getByRole('switch', { name: /Ignore leading articles/ }));
    expect(stores.sort[BookStatus.read].getState().state.ignoreArticles).toBe(true);
  });

  it('opens from the overflow menu on phones', async () => {
    setViewportWidth(390);
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Sort / filter' }));
    expect(await screen.findByRole('dialog', { name: 'Sort / filter' })).toBeTruthy();
  });

  it('is a side panel from 1200 px and the page stays usable', async () => {
    setViewportWidth(1440);
    await setup();
    const dialog = await openSheet();
    expect(dialog.getAttribute('aria-modal')).toBe('false');
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Only favourite' }));
    expect(titles()).toEqual(['Alpha']);
    // The list is still reachable (not aria-hidden).
    expect(screen.getAllByTestId('book-card')[0]!.closest('[aria-hidden="true"]')).toBeNull();
  });
});

describe('display screen', () => {
  it('is reachable from the overflow menu and switches the display type', async () => {
    const { router, stores } = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Display' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/display'));
    expect(await screen.findByRole('radio', { name: 'List' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Grid' }));
    expect(stores.display.getState().type).toBe(DisplayType.grid);
  });

  it('shows the options that belong to the chosen display', async () => {
    const { stores } = renderRoutes(['/display']);
    await screen.findByTestId('route-display');
    const switches = () =>
      screen.getAllByRole('switch').map((c) => c.closest('label')!.textContent);
    expect(switches()).toEqual([
      'Show number of books on top of the list',
      'Show book format',
      'Show sort attributes',
      'Show tags',
    ]);
    expect(screen.queryByRole('slider')).toBeNull();
    // Compact list: the cards ignore sort attributes and tags, so only the format stays.
    act(() => stores.display.getState().setDisplayType(DisplayType.compactList));
    expect(switches()).toEqual(['Show number of books on top of the list', 'Show book format']);
    // Grids: none of the list options.
    act(() => stores.display.getState().setDisplayType(DisplayType.grid));
    expect(switches()).toEqual(['Show number of books on top of the list']);
    expect(screen.getByRole('slider')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Show title over cover' })).toBeNull();
    act(() => stores.display.getState().setDisplayType(DisplayType.detailedGrid));
    expect(screen.getByRole('switch', { name: 'Show title over cover' })).toBeTruthy();
  });

  it('toggles apply at once', async () => {
    const { stores } = renderRoutes(['/display']);
    await screen.findByTestId('route-display');
    fireEvent.click(screen.getByRole('switch', { name: 'Show tags' }));
    expect(stores.display.getState().tagsOnList).toBe(true);
    fireEvent.click(screen.getByRole('switch', { name: 'Show book format' }));
    expect(stores.display.getState().bookFormatOnList).toBe(false);
    fireEvent.click(
      screen.getByRole('switch', { name: 'Show number of books on top of the list' }),
    );
    expect(stores.display.getState().showNumberOfBooks).toBe(false);
    fireEvent.click(screen.getByRole('switch', { name: 'Show sort attributes' }));
    expect(stores.display.getState().sortAttributesOnList).toBe(false);
  });

  it('sets the grid size from 2 to 4 with the keyboard', async () => {
    const { stores } = renderRoutes(['/display']);
    stores.display.getState().setDisplayType(DisplayType.grid);
    await screen.findByTestId('route-display');
    const slider = screen.getByRole('slider', { name: /Grid size/ });
    expect(slider.getAttribute('aria-valuemin')).toBe('2');
    expect(slider.getAttribute('aria-valuemax')).toBe('4');
    slider.focus();
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(stores.display.getState().gridSize).toBe(4);
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(stores.display.getState().gridSize).toBe(4);
    fireEvent.keyDown(slider, { key: 'Home' });
    expect(stores.display.getState().gridSize).toBe(2);
    expect(screen.getByTestId('grid-size-value').textContent).toBe('(2)');
  });
});

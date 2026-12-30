// The page /discover (plans/phase-10.md, P10-6): its shelves, the filters in the address, what can
// be done on a card, when the page takes over new answers, and what it says when there are none.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cardIn,
  FANTASY_READER,
  openDiscover,
  own,
  shelfTitles,
  shelvesOf,
  titlesIn,
} from './helpers/discover';
import { NO_FILTERS } from '../../src/logic/discover/filter-params';
import { testCharts } from '../helpers/discover-data';
import { BookStatus, makeBook } from './helpers/books';

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The last one is only in the chart of its genre. */
const CRIME_CHART = ['Night Train North', 'The Ninth Witness', 'A Quiet Alibi'];
const feed = () => screen.findByTestId('shelf-foryou');
const shelf = (id: string) => screen.getByTestId(`shelf-${id}`);
const button = (name: string | RegExp, el?: HTMLElement) =>
  (el ? within(el) : screen).getByRole('button', { name });
/** On a phone the sheet covers the page, which is not to be reached until it has gone. */
const closeSheet = async () => {
  fireEvent.click(button('Close', screen.getByTestId('discover-filters')));
  await waitFor(() => expect(screen.queryByTestId('discover-filters')).toBeNull());
};
const undo = () => screen.findByRole('button', { name: 'Undo' });
const inLibrary = async (repo: { getAllBooks(): Promise<{ title: string }[]> }) =>
  (await repo.getAllBooks()).map(({ title }) => title);

describe('the shelves', () => {
  it('come in the order of the engine, each with a heading, its source and its books', async () => {
    const { container, store } = await openDiscover('/discover');
    await feed();
    const { shelves } = await store.getState().feed(NO_FILTERS, 12);
    expect(shelves.length).toBeGreaterThan(4);
    expect(shelvesOf(container)).toEqual(shelves.map(({ id }) => id));
    for (const { id, books } of shelves)
      expect(shelfTitles(id)).toEqual(books.map(({ title }) => title));
    for (const [name, source] of [
      ['For you', 'From your books and ratings'],
      ['Next in your series', 'The next book of each series you have started'],
      ['Climbing the charts', 'Apple Books · Italy · December 25, 2026'],
      ['Bestsellers', 'Apple Books · Italy · December 25, 2026'],
    ] as const) {
      const region = screen.getByRole('region', { name });
      expect(within(region).getByRole('heading', { level: 2, name })).toBeTruthy();
      expect(within(region).getByText(source)).toBeTruthy();
      expect(within(region).getByRole('list', { name })).toBeTruthy();
    }
    expect(within(shelf('charts')).getAllByRole('listitem')).toHaveLength(6);
  });

  it('say why a book is there, and have one link for each', async () => {
    await openDiscover('/discover');
    const card = cardIn(await feed(), 'Thornwood');
    expect(within(card).getByTestId('reason').textContent).toBe('Because you liked The Salt Crown');
    expect(card.textContent).toContain('Edwin Marsh');
    expect(card.textContent).toContain('2019 · 380 pages · Fantasy, Young adult');
    expect(within(card).getAllByRole('link')).toHaveLength(1);
    expect(within(card).getByRole('link', { name: 'Thornwood' }).getAttribute('href')).toBe(
      '/discover/book/OL4W',
    );

    expect(cardIn(shelf('series'), 'The Glass Harbour').textContent).toContain(
      'Book 2 of The Salt Crown',
    );
    expect(cardIn(shelf('climbing'), 'Night Train North').textContent).toContain('No. 2 · up 39');
    expect(cardIn(shelf('charts'), 'One Pan, Every Day').textContent).toContain('No. 6 · down 2');
  });

  it('lead to the library for the books that are the reader’s own', async () => {
    await openDiscover('/discover', {
      books: [...FANTASY_READER, own(4, { status: BookStatus.forLater })],
    });
    await feed();
    const card = cardIn(shelf('later'), 'Thornwood');
    expect(within(card).getByRole('link').getAttribute('href')).toBe('/book/2');
    expect(within(card).queryByRole('button')).toBeNull();
    // One in the chart has the mark that leads to it, beside its page here.
    const charted = cardIn(shelf('charts'), 'The Salt Crown');
    expect(
      within(charted)
        .getByRole('link', { name: /In your library/ })
        .getAttribute('href'),
    ).toBe('/book/1');
  });

  it('are one stop of the Tab key each; the arrow keys go from book to book', async () => {
    await openDiscover('/discover');
    const list = within(await feed()).getByRole('list');
    const links = within(list).getAllByRole('link');
    const stops = () => links.flatMap((link, i) => (link.tabIndex === 0 ? [i] : []));
    expect(stops()).toEqual([0]);
    links[0]!.focus();
    fireEvent.keyDown(links[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(links[1]);
    expect(stops()).toEqual([1]);
    // The buttons of that book follow it.
    expect(button(/^For later/, cardIn(list, links[1]!.textContent)).tabIndex).toBe(0);
    fireEvent.keyDown(links[1]!, { key: 'End' });
    expect(document.activeElement).toBe(links.at(-1));
    fireEvent.keyDown(links.at(-1)!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(links.at(-1));
    fireEvent.keyDown(links.at(-1)!, { key: 'Home' });
    expect(document.activeElement).toBe(links[0]);
  });
});

describe('the filters', () => {
  it('are in the address, act at once, and can be taken away one by one', async () => {
    const { address } = await openDiscover('/discover?genre=crime&genre=nonsense');
    await screen.findByTestId('active-filters');
    await waitFor(() => expect(shelfTitles('charts')).toEqual(CRIME_CHART));
    expect(button('Filters: 1')).toBeTruthy();

    fireEvent.click(button('Filters: 1'));
    const sheet = await screen.findByTestId('discover-filters');
    expect(button('Crime and thrillers', sheet).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('251 to 500 pages', sheet));
    expect(address()).toBe('/discover?genre=crime&length=medium');
    await waitFor(() => expect(shelfTitles('charts')).toEqual(['The Ninth Witness']));

    await closeSheet();
    fireEvent.click(button('Remove filter: Crime and thrillers'));
    expect(address()).toBe('/discover?length=medium');
    fireEvent.click(button('Remove filter: 251 to 500 pages'));
    expect(address()).toBe('/discover');
    expect(screen.queryByTestId('active-filters')).toBeNull();
    // What had the focus is gone: it goes to the button that opens all of them.
    expect(document.activeElement).toBe(button('Filters'));
  });

  it('that are taken away leave the focus on the one after or before, not on nothing', async () => {
    await openDiscover('/discover?genre=crime,fantasy&length=medium');
    await screen.findByTestId('active-filters');
    const remove = (name: string) => {
      button(`Remove filter: ${name}`).focus();
      fireEvent.click(button(`Remove filter: ${name}`));
    };
    remove('Fantasy');
    expect(document.activeElement).toBe(button('Remove filter: Crime and thrillers'));
    // The last of two: "Clear filters", which stands after it, goes away too.
    remove('251 to 500 pages');
    expect(document.activeElement).toBe(button('Remove filter: Crime and thrillers'));
  });

  it('do not wait for a chart that does not come', async () => {
    await openDiscover('/discover', { files: { 'charts/it.json': new Promise(() => {}) } });
    await screen.findByTestId('shelf-foryou', {}, { timeout: 4000 });
    fireEvent.click(button('Filters'));
    fireEvent.click(await screen.findByRole('button', { name: 'Crime and thrillers' }));
    await waitFor(() => expect(shelfTitles('foryou')).not.toContain('Thornwood'), {
      timeout: 1500,
    });
  });

  it('take an exact year and an exact number of pages', async () => {
    const { address } = await openDiscover('/discover?years=old');
    await feed();
    fireEvent.click(button('Filters: 1'));
    const sheet = await screen.findByTestId('discover-filters');
    const year = within(sheet).getByRole<HTMLInputElement>('textbox', { name: 'Exact year' });
    const pages = within(sheet).getByRole<HTMLInputElement>('textbox', {
      name: 'Exact number of pages',
    });
    // Not with every digit: only when the typing has ended.
    fireEvent.change(year, { target: { value: '19' } });
    fireEvent.change(year, { target: { value: '1984x' } });
    expect(year.value).toBe('1984');
    expect(address()).toBe('/discover?years=old');
    await waitFor(() => expect(address()).toBe('/discover?years=1984'), { timeout: 1500 });
    await waitFor(() =>
      expect(button('Before 1950', sheet).getAttribute('aria-pressed')).toBe('false'),
    );
    fireEvent.change(pages, { target: { value: '320' } });
    fireEvent.keyDown(pages, { key: 'Enter' });
    expect(address()).toBe('/discover?length=320&years=1984');
    // A range takes the place of the number.
    fireEvent.click(button('Since 2000', sheet));
    expect(address()).toBe('/discover?length=320&years=recent');
    expect(year.value).toBe('');
    fireEvent.change(pages, { target: { value: '' } });
    fireEvent.blur(pages);
    expect(address()).toBe('/discover?years=recent');
    // What was being typed does not take back what was chosen meanwhile.
    fireEvent.change(year, { target: { value: '1984' } });
    fireEvent.click(button('Before 1950', sheet));
    await waitFor(() => expect(year.value).toBe(''));
    await act(() => new Promise((resolve) => setTimeout(resolve, 900)));
    expect(address()).toBe('/discover?years=old');
  });

  it('do not add steps to the history, and Back brings them back', async () => {
    const { address, go, router } = await openDiscover('/statistics');
    await go('/discover');
    await feed();
    fireEvent.click(button('Filters'));
    fireEvent.click(await screen.findByRole('button', { name: 'Crime and thrillers' }));
    expect(address()).toBe('/discover?genre=crime');
    await waitFor(() => expect(shelfTitles('charts')).toEqual(CRIME_CHART));
    await closeSheet();
    fireEvent.click(within(cardIn(shelf('charts'), 'The Ninth Witness')).getByRole('link'));
    await screen.findByTestId('suggested-book');
    await go(-1);
    expect(address()).toBe('/discover?genre=crime');
    // At once: nothing is asked again, nothing has to load.
    expect(shelfTitles('charts')).toEqual(CRIME_CHART);
    await go(-1);
    expect(router.state.location.pathname).toBe('/statistics');
  });

  it('that no book matches say which of them to give up', async () => {
    const { address } = await openDiscover('/discover?genre=crime&years=old&length=long');
    const nothing = await screen.findByTestId('discover-nothing');
    expect(nothing.textContent).toContain('No books match all of these filters.');
    // Without the genre there is no long book from before 1950 either.
    await within(nothing).findByRole('button', { name: 'Any length' });
    expect(
      within(nothing)
        .getAllByRole('button')
        .map((each) => each.textContent),
    ).toEqual(['Any length', 'Clear filters']);
    fireEvent.click(button('Any length', nothing));
    expect(address()).toBe('/discover?genre=crime&years=old');
    await waitFor(() => expect(screen.queryByTestId('discover-nothing')).toBeNull());
    expect(screen.getAllByText('Murder at Pier Nine').length).toBeGreaterThan(0);
  });
});

describe('a book of interest', () => {
  it('is saved at once: the button becomes a mark, the card stays, Undo takes it back', async () => {
    const { repo } = await openDiscover('/discover');
    const before = titlesIn(await feed());
    const later = () => button('For later: Thornwood', cardIn(shelf('foryou'), 'Thornwood'));
    later().focus();
    fireEvent.click(later());

    const mark = await within(cardIn(shelf('foryou'), 'Thornwood')).findByRole('link', {
      name: /In your library/,
    });
    expect(mark.getAttribute('href')).toBe('/book/2');
    expect(mark.textContent).toBe('In your library');
    expect(document.activeElement).toBe(mark);
    expect(screen.getByText(/^Saved for later/).textContent).toContain('Thornwood');
    expect(await inLibrary(repo)).toEqual(['The Salt Crown', 'Thornwood']);
    // The engine has another answer by now; the page keeps its own.
    expect(titlesIn(shelf('foryou'))).toEqual(before);
    expect(within(cardIn(shelf('foryou'), 'Thornwood')).queryByText('Not interested')).toBeNull();

    fireEvent.click(await undo());
    await waitFor(() => expect(later()).toBeTruthy());
    expect(await inLibrary(repo)).toEqual(['The Salt Crown']);
  });

  it('that is not of interest goes away, with the focus on the next one; Undo brings it back', async () => {
    const { stores } = await openDiscover('/discover');
    const before = titlesIn(await feed());
    const at = before.indexOf('Murder at Pier Nine');
    fireEvent.click(button(/^Not interested/, cardIn(shelf('foryou'), 'Murder at Pier Nine')));
    expect(titlesIn(shelf('foryou'))).toEqual(before.filter((title) => title !== before[at]));
    expect(document.activeElement?.textContent).toBe(before[at + 1]);
    expect(stores.discoverPrefs.getState().hidden.map(({ key }) => key)).toEqual(['OL11W']);

    const message = await undo();
    message.focus();
    fireEvent.click(message);
    expect(titlesIn(shelf('foryou'))).toEqual(before);
    expect(document.activeElement?.textContent).toBe('Murder at Pier Nine');
    expect(stores.discoverPrefs.getState().hidden).toEqual([]);
  });
});

describe('a book of the reader’s own', () => {
  it('that was of no interest before is among those that wait', async () => {
    const thornwood = { key: 'OL4W', title: 'Thornwood', author: 'Edwin Marsh' };
    await openDiscover('/discover', {
      books: [...FANTASY_READER, own(4, { status: BookStatus.forLater })],
      hidden: [thornwood],
    });
    await feed();
    expect(shelfTitles('later')).toEqual(['Thornwood']);
  });

  it('waits on the shelf no longer once it is begun or in the trash', async () => {
    const { repo } = await openDiscover('/discover', {
      books: [
        ...FANTASY_READER,
        own(4, { status: BookStatus.forLater }),
        own(5, { status: BookStatus.forLater }),
      ],
    });
    await feed();
    expect(shelfTitles('later')).toHaveLength(2);
    const [first, second] = (await repo.getAllBooks()).filter(
      ({ status }) => status === BookStatus.forLater,
    );
    await act(() => repo.updateBook(first!.copyWith({ status: BookStatus.inProgress })));
    await waitFor(() => expect(shelfTitles('later')).toEqual([second!.title]));
    await act(() => repo.updateBook(second!.copyWith({ deleted: true })));
    await waitFor(() => expect(screen.queryByTestId('shelf-later')).toBeNull());
  });
});

describe('what the page shows while somebody reads it', () => {
  it('stays, whatever changes in the library, until Discover is opened again', async () => {
    const { container, go, repo, store } = await openDiscover('/discover');
    const before = titlesIn(await feed());
    const version = store.getState().version;
    await act(async () => {
      await repo.insertBook(makeBook(0, own(21, { rating: 50 })).copyWith({ id: null }));
      await repo.insertBook(makeBook(0, own(22, { rating: 50 })).copyWith({ id: null }));
    });
    await waitFor(() => expect(store.getState().version).toBeGreaterThan(version));
    expect(titlesIn(shelf('foryou'))).toEqual(before);
    expect(container.textContent).not.toContain('Because you liked How Stars Are Counted');

    await go('/statistics');
    await go('/discover');
    await feed();
    await waitFor(() => expect(titlesIn(shelf('foryou'))).toContain('Small Machines'));
    expect(titlesIn(shelf('foryou'))).not.toContain('How Stars Are Counted');
  });

  it('gets the charts when they come late, below what is there', async () => {
    const { container, site, store } = await openDiscover('/discover', {
      files: { 'charts/it.json': undefined },
    });
    await feed();
    expect(store.getState().charts).toBe('failed');
    expect(shelvesOf(container)).not.toContain('charts');
    const before = titlesIn(shelf('foryou'));
    site.files['charts/it.json'] = testCharts('it');
    fireEvent.click(
      within(screen.getByTestId('charts-failed')).getByRole('button', { name: 'Try again' }),
    );
    await screen.findByTestId('shelf-charts');
    expect(shelvesOf(container).slice(-2)).toEqual(['climbing', 'charts']);
    expect(titlesIn(shelf('foryou'))).toEqual(before);
    expect(screen.queryByTestId('charts-failed')).toBeNull();
  });
});

describe('a page that was out of sight', () => {
  const look = (state: DocumentVisibilityState) => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
  };

  it.each([
    [2, true],
    [0.5, false],
  ])('for %s hours: renewed from its beginning is %s', async (hours, isRenewed) => {
    const { repo, store } = await openDiscover('/discover');
    const before = titlesIn(await feed());
    const row = within(shelf('foryou')).getByRole('list');
    row.scrollLeft = 300;
    fireEvent.scroll(row);
    const { version } = store.getState();
    const now = Date.now();
    look('hidden');
    // What is new comes while nobody looks, as in a tab of a computer.
    await act(async () => {
      await repo.insertBook(makeBook(0, own(21, { rating: 50 })).copyWith({ id: null }));
      await repo.insertBook(makeBook(0, own(22, { rating: 50 })).copyWith({ id: null }));
    });
    await waitFor(() => expect(store.getState().version).toBeGreaterThan(version));
    await act(() => new Promise((resolve) => setTimeout(resolve, 700)));
    vi.spyOn(Date, 'now').mockReturnValue(now + hours * 3600_000);
    look('visible');
    await act(() => new Promise((resolve) => setTimeout(resolve, 1300)));
    const after = titlesIn(shelf('foryou'));
    if (isRenewed) expect(after).not.toEqual(before);
    else expect(after).toEqual(before);
    expect(within(shelf('foryou')).getByRole('list').scrollLeft).toBe(isRenewed ? 0 : 300);
  });
});

describe('a page without its own books', () => {
  it('helps an empty library to begin, and does not speak of a taste', async () => {
    const { container } = await openDiscover('/discover', { books: [] });
    const start = await screen.findByTestId('discover-start');
    expect(within(start).getByRole('heading').textContent).toBe('Make these suggestions yours');
    expect(
      within(start)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/add/search', '/settings/backup']);
    expect(screen.getByRole('region', { name: 'Good ones to start with' })).toBe(shelf('foryou'));
    expect(screen.getByRole('region', { name: 'New books' })).toBe(shelf('new'));
    expect(container.textContent).not.toContain('to your taste');
    expect(within(shelf('foryou')).queryByTestId('reason')).toBeNull();
  });

  it('asks who has only unrated books to rate them', async () => {
    await openDiscover('/discover', {
      books: [{ title: 'A book nobody knows', author: 'N. N.', status: BookStatus.forLater }],
    });
    const start = await screen.findByTestId('discover-start');
    expect(within(start).getByRole('link', { name: 'Rate your books' })).toBeTruthy();
  });

  it('says that nothing could be loaded, and goes on by itself with the connection', async () => {
    const { site } = await openDiscover('/discover', { isDown: true });
    const message = await screen.findByTestId('discover-failed');
    expect(message.textContent).toContain('The suggestions could not be loaded.');
    // Said once: the message is a live region, and lies in no other.
    expect(message.parentElement!.closest('[role="alert"], [role="status"]')).toBeNull();
    expect(screen.queryAllByTestId('suggestion')).toHaveLength(0);
    // Trying again without a connection leaves the page as it was.
    fireEvent.click(button('Try again'));
    await screen.findByTestId('discover-failed');

    site.isDown = false;
    act(() => void window.dispatchEvent(new Event('online')));
    await feed();
    expect(screen.queryByTestId('discover-failed')).toBeNull();
  });

  it('has placeholders until the first answer, and says that it is looking', async () => {
    let answer = () => {};
    const wait = new Promise<void>((resolve) => (answer = resolve));
    await openDiscover('/discover', { wait });
    const waiting = await screen.findByTestId('discover-loading');
    expect(within(waiting).getByRole('status').textContent).toBe('Looking for books for you…');
    // Nothing of what stands in for the books is read.
    expect(within(waiting).queryAllByRole('listitem')).toHaveLength(0);
    answer();
    await feed();
    expect(screen.queryByTestId('discover-loading')).toBeNull();
  });

  it('says when a country has no charts, and lets choose another one', async () => {
    await openDiscover('/discover', { files: { 'charts/it.json': undefined } });
    await feed();
    const missing = await screen.findByTestId('charts-failed');
    expect(missing.textContent).toContain('Italy');
    fireEvent.click(button('Choose another country', missing));
    expect(await screen.findByTestId('discover-filters')).toBeTruthy();
  });
});

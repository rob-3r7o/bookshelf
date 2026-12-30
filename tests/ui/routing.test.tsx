// Contract 6 through the real route table (memory history): every route renders, similar values
// survive encoding, ?list= precedence, tab changes replace the query, Back falls back to home.
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { paths } from '../../src/ui/app-shell/routes';
import { renderRoutes } from './helpers/app-harness';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => setViewportWidth(1440));
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '');
});

// Loaded when it is first opened: not a wait of the first test that shows it.
beforeAll(() => import('../../src/ui/statistics-screen/statistics-screen'), 30_000);

describe('route table', () => {
  const cases: [string, string][] = [
    ['/', 'Books'],
    ['/book/12', 'book-not-found'], // stub database: no such book
    ['/book/12/edit', 'book-not-found'],
    ['/book/12/duplicate', 'book-not-found'],
    ['/book/new', 'book-form'],
    ['/search', 'route-search'],
    ['/add/search', 'route-ol-search'],
    ['/add/work/OL1W/editions', 'route-ol-editions'],
    ['/trash', 'route-trash'],
    ['/display', 'route-display'],
    ['/statistics', 'route-statistics'],
    ['/statistics/year/2026', 'route-year-summary'],
    ['/settings', 'route-settings'],
    ['/similar/tag/x', 'route-similar-tag'],
    ['/similar/author/x', 'route-similar-author'],
    ['/similar/publisher/x', 'route-similar-publisher'],
    ['/similar/genre/g%3Afantasy', 'route-similar-genre'],
    ['/nope/at/all', 'route-not-found'],
  ];
  it.each(cases)('renders %s', async (path, marker) => {
    renderRoutes([path]);
    if (path === '/') {
      expect(await screen.findByRole('tab', { name: /Finished/ })).toBeTruthy();
    } else {
      expect(await screen.findByTestId(marker)).toBeTruthy();
    }
  });

  it('puts /book/new on the new-book route, not on a book with id "new"', async () => {
    renderRoutes(['/book/new']);
    expect(await screen.findByTestId('book-form')).toBeTruthy();
    expect(screen.queryByTestId('book-not-found')).toBeNull();
  });

  it('opens the edit and duplicate screens for the id in the URL (here: no such book)', async () => {
    renderRoutes(['/book/42/edit']);
    expect(await screen.findByTestId('book-not-found')).toBeTruthy();
    cleanup();
    renderRoutes(['/book/42/duplicate']);
    expect(await screen.findByTestId('book-not-found')).toBeTruthy();
  });

  it('renders statistics and settings', async () => {
    renderRoutes(['/statistics']);
    expect(await screen.findByTestId('route-statistics')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Statistics' })).toBeTruthy();
    cleanup();
    renderRoutes(['/settings']);
    expect(await screen.findByTestId('route-settings')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();
  });
});

describe('similar-books values', () => {
  const values = [
    'plain',
    'with space',
    'a/b',
    '100%',
    '50% off',
    'what?',
    'C#',
    'a+b',
    '/ % ? # + and spaces',
    'ünïcödé 本',
    '%E0%A4%A',
    '..',
  ];
  it.each(values)('delivers %j unchanged to the screen', async (value) => {
    renderRoutes([paths.similar('tag', value)]);
    expect((await screen.findByTestId('route-param')).textContent).toBe(value);
  });
});

describe('?list=', () => {
  it('opens the named list even when another tab is stored', async () => {
    const { stores } = renderRoutes(['/?list=for-later']);
    const tab = await screen.findByRole('tab', { name: /For later/ });
    expect(tab.getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect(stores.tabIndex.getState().index).toBe(2));
  });

  it('uses the stored tab without a query, and ignores a bad query', async () => {
    renderRoutes(['/?list=bogus']);
    expect(
      (await screen.findByRole('tab', { name: /Finished/ })).getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('replaces the query when the tab changes, so Back does not walk through tabs', async () => {
    const { router, stores } = renderRoutes(['/']);
    fireEvent.click(await screen.findByRole('tab', { name: /In progress/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?list=in-progress'));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(stores.tabIndex.getState().index).toBe(1);
    expect(screen.getByRole('tab', { name: /In progress/ }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('follows a custom list order', async () => {
    const { stores } = renderRoutes(['/']);
    act(() => stores.listsOrder.getState().updateOrder(3, 0)); // unfinished first
    expect((await screen.findAllByRole('tab'))[0]!.textContent).toMatch(/Unfinished/);
    expect(stores.listsOrder.getState().order[0]).toBe(BookStatus.unfinished);
  });
});

describe('Back control', () => {
  it('goes home (replacing the entry) when the page was opened directly', async () => {
    window.history.replaceState({ idx: 0 }, '');
    const { router } = renderRoutes(['/similar/tag/x']);
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('steps back in the app history when there is one', async () => {
    const { router } = renderRoutes(['/', '/similar/tag/x']);
    window.history.replaceState({ idx: 1 }, '');
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.historyAction).toBe('POP');
  });
});

describe('navigation chrome by width', () => {
  const nav = () => screen.queryByRole('navigation', { name: 'Main navigation' });

  it('shows a bottom bar with three destinations on phones', async () => {
    setViewportWidth(390);
    renderRoutes(['/']);
    await screen.findByRole('tab', { name: /Finished/ });
    expect(screen.getByTestId('nav-bottom')).toBeTruthy();
    expect(screen.queryByTestId('nav-rail')).toBeNull();
    const labels = Array.from(nav()!.querySelectorAll('a')).map((a) => a.textContent);
    expect(labels).toEqual(['Books', 'Discover', 'Statistics']);
  });

  it('hides the bottom bar on other phone screens', async () => {
    setViewportWidth(390);
    renderRoutes(['/search']);
    await screen.findByTestId('route-search');
    expect(screen.queryByTestId('nav-bottom')).toBeNull();
  });

  it.each([390, 1440])(
    'marks Discover as the current section on all its pages (%i px)',
    async (width) => {
      setViewportWidth(width);
      const { router } = renderRoutes(['/discover']);
      const current = async () =>
        (await screen.findByRole('link', { name: 'Discover' })).getAttribute('aria-current');
      expect(await current()).toBe('page');
      await act(() => router.navigate(paths.discoverAbout));
      // Phones have the bottom bar on the first page of a section only.
      if (width < 600) expect(screen.queryByTestId('nav-bottom')).toBeNull();
      else expect(await current()).toBe('page');
    },
  );

  it('shows a rail with five destinations on tablets and a drawer on desktops', async () => {
    setViewportWidth(800);
    renderRoutes(['/']);
    await screen.findByRole('tab', { name: /Finished/ });
    expect(screen.getByTestId('nav-rail')).toBeTruthy();
    expect(Array.from(nav()!.querySelectorAll('a')).map((a) => a.textContent)).toEqual([
      'Books',
      'Discover',
      'Statistics',
      'Trash',
      'Settings',
    ]);
    cleanup();
    setViewportWidth(1440);
    renderRoutes(['/']);
    await screen.findByRole('tab', { name: /Finished/ });
    expect(screen.getByTestId('nav-drawer')).toBeTruthy();
    expect(screen.queryByTestId('nav-rail')).toBeNull();
    expect(screen.getByRole('link', { name: 'Books' }).getAttribute('aria-current')).toBe('page');
  });

  it('offers Trash, Display and Settings in the phone overflow menu', async () => {
    setViewportWidth(390);
    renderRoutes(['/']);
    fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
    const items = (await screen.findAllByRole('menuitem')).map((i) => i.textContent);
    expect(items).toEqual(['Sort / filter', 'Series', 'Quotes', 'Trash', 'Display', 'Settings']);
  });
});

describe('global shortcuts', () => {
  it('"/" opens search and "n" a new book; "?" opens the help', async () => {
    const { router } = renderRoutes(['/']);
    await screen.findByRole('tab', { name: /Finished/ });
    fireEvent.keyDown(document.body, { key: '/' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/search'));
    fireEvent.keyDown(document.body, { key: 'n' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/book/new'));
    fireEvent.keyDown(document.body, { key: '?', shiftKey: true });
    expect(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).toBeTruthy();
  });

  // Search and add are of the library; Back returns to the suggestions as they were filtered.
  it.each([
    ['/', '/search'],
    ['n', '/book/new'],
  ])('"%s" works on a Discover page, and Back returns to it', async (key, to) => {
    const { router } = renderRoutes(['/discover?genre=fantasy']);
    await screen.findByRole('heading', { level: 1 });
    fireEvent.keyDown(document.body, { key });
    await waitFor(() => expect(router.state.location.pathname).toBe(to));
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname + router.state.location.search).toBe(
      '/discover?genre=fantasy',
    );
  });
});

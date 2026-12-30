// P2-11: Search, Trash and Similar books over a real in-memory library. Every list is checked
// again after an edit, a delete and a restore, not only on first render.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { DisplayType } from '../../src/core/constants/enums/display-type';
import type { BookInit } from '../../src/model/book';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { appRoutes } from '../../src/ui/app-shell/app-routes';
import { paths } from '../../src/ui/app-shell/routes';
import { SEARCH_DEBOUNCE_MS } from '../../src/ui/search-page/search-page';
import { searchBooks } from '../../src/ui/search-page/search-books';
import { memoryLibrary } from '../helpers/library';
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
});
afterEach(cleanup);

async function setup(books: Partial<BookInit>[], path: string) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  for (const extra of books) await repo.insertBook(makeBook(0, { ...extra, id: null }));
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  const stopLibrary = stores.library.getState().start();
  const stopCovers = stores.covers.start();
  // The real route table (inside the shell), so routes, titles and links are the shipped ones.
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  const utils = render(
    <SnackbarProvider>
      <ShortcutsProvider isMac={false}>
        <AppLibraryContext.Provider value={lib}>
          <AppStoresContext.Provider value={stores}>
            <RouterProvider router={router} />
          </AppStoresContext.Provider>
        </AppLibraryContext.Provider>
      </ShortcutsProvider>
    </SnackbarProvider>,
  );
  return {
    lib,
    repo,
    stores,
    router,
    unmount: () => {
      stopLibrary();
      stopCovers();
      utils.unmount();
    },
  };
}

const titles = () =>
  screen.queryAllByTestId('book-card').map((c) => c.getAttribute('data-book-id'));
const cardTitles = () =>
  screen
    .queryAllByRole('link')
    .filter((l) => l.hasAttribute('data-book-link'))
    .map((l) => l.getAttribute('aria-label'));
/** Ctrl+click on a link; jsdom cannot navigate, so the default action is cancelled. */
function ctrlClick(el: Element) {
  const cancel = (e: Event) => e.preventDefault();
  document.addEventListener('click', cancel);
  fireEvent.click(el, { ctrlKey: true });
  document.removeEventListener('click', cancel);
}
const type = (text: string) =>
  fireEvent.change(screen.getByTestId('search-input'), { target: { value: text } });

describe('searchBooks (pure)', () => {
  const books = [
    makeBook(1, { title: 'Dune', author: 'Frank Herbert', subtitle: 'Épopée' }),
    makeBook(2, { title: 'Emma', author: 'Jane Austen', tags: 'dune', publisher: 'Dune Press' }),
    makeBook(3, { title: 'Other', author: 'Zed', description: 'dune dune', isbn: '9780000000002' }),
  ];
  it('matches title, subtitle and author, ignoring case and accents', () => {
    expect(searchBooks(books, 'DUNE').map((b) => b.id)).toEqual([1]);
    expect(searchBooks(books, 'epopee').map((b) => b.id)).toEqual([1]);
    expect(searchBooks(books, 'herbert').map((b) => b.id)).toEqual([1]);
    expect(searchBooks(books, 'aust').map((b) => b.id)).toEqual([2]);
  });
  it('does not search tags, publisher, description or ISBN', () => {
    expect(searchBooks(books, 'dune press')).toEqual([]);
    expect(searchBooks(books, '9780000000002')).toEqual([]);
  });
  it('finds nothing for an empty query or one that normalizes to empty', () => {
    expect(searchBooks(books, '')).toEqual([]);
    expect(searchBooks(books, '   ')).toEqual([]);
    expect(searchBooks(books, '!!!')).toEqual([]);
  });

  it('finds books of a genre by its name, after those that say it themselves', () => {
    const some = [
      makeBook(1, { title: 'One', genres: ['g:scifi'] }),
      makeBook(2, { title: 'A history of science fiction', genres: ['g:history'] }),
      makeBook(3, { title: 'Three', genres: ['c:Café tales'] }),
    ];
    expect(searchBooks(some, 'Science fict').map((b) => b.id)).toEqual([2, 1]);
    expect(searchBooks(some, 'cafe').map((b) => b.id)).toEqual([3]);
    expect(searchBooks(some, 'scifi')).toEqual([]);
  });
});

describe('search page', () => {
  it('starts empty, finds books while typing and says when nothing matches', async () => {
    const { stores } = await setup([{ title: 'Dune' }, { title: 'Emma' }], '/search');
    await waitFor(() => expect(stores.library.getState().status).toBe('ready'));
    const input = screen.getByTestId<HTMLInputElement>('search-input');
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(input.maxLength).toBe(99);
    expect(titles()).toEqual([]);
    type('dun');
    await waitFor(() => expect(cardTitles()).toEqual(['Dune']));
    expect(screen.getByTestId('search-status').textContent).toBe('1 books');
    type('zzz');
    await waitFor(() =>
      expect(screen.getByTestId('search-status').textContent).toBe('No books found.'),
    );
    expect(titles()).toEqual([]);
    type('!!!');
    await waitFor(() => expect(screen.getByTestId('search-status').textContent).toBe(''));
    expect(titles()).toEqual([]);
  });

  it('shows list cards whatever the display type, and they cannot be selected', async () => {
    const { stores } = await setup([{ title: 'Dune' }], '/search');
    stores.display.getState().setDisplayType(DisplayType.detailedGrid);
    type('dune');
    await waitFor(() => expect(cardTitles()).toEqual(['Dune']));
    expect(screen.queryByRole('checkbox')).toBeNull();
    ctrlClick(screen.getAllByRole('link', { name: 'Dune' })[0]!);
    expect(stores.selected.getState().ids.size).toBe(0);
  });

  it('follows edits, deletes and restores of the library', async () => {
    const { repo } = await setup([{ title: 'Dune' }, { title: 'Dune Messiah' }], '/search');
    type('dune');
    await waitFor(() => expect(cardTitles()).toEqual(['Dune', 'Dune Messiah']));
    // edit: rename one so it no longer matches
    await repo.updateBook((await repo.getBook(2))!.copyWith({ title: 'Children' }));
    await waitFor(() => expect(cardTitles()).toEqual(['Dune']));
    // edit: a new title that matches
    await repo.updateBook((await repo.getBook(2))!.copyWith({ title: 'Children of Dune' }));
    await waitFor(() => expect(cardTitles()).toEqual(['Dune', 'Children of Dune']));
    // delete
    await repo.bulkSetDeleted(new Set([1]), true);
    await waitFor(() => expect(cardTitles()).toEqual(['Children of Dune']));
    // restore
    await repo.bulkSetDeleted(new Set([1]), false);
    await waitFor(() => expect(cardTitles()).toEqual(['Dune', 'Children of Dune']));
  });

  it('keeps the query in the URL (Back from a book returns to it) but opens empty', async () => {
    const { router } = await setup([{ title: 'Dune' }], '/search');
    type('dune');
    await waitFor(() => expect(router.state.location.search).toBe('?q=dune'));
    cleanup();
    // A fresh visit to /search is empty.
    await setup([{ title: 'Dune' }], '/search');
    expect(screen.getByTestId<HTMLInputElement>('search-input').value).toBe('');
    cleanup();
    await setup([{ title: 'Dune' }], '/search?q=dun');
    expect(screen.getByTestId<HTMLInputElement>('search-input').value).toBe('dun');
    await waitFor(() => expect(cardTitles()).toEqual(['Dune']));
  });

  it('follows navigation between two search URLs while the page stays mounted', async () => {
    const { router } = await setup([{ title: 'Dune' }, { title: 'Emma' }], '/search?q=dune');
    const input = screen.getByTestId<HTMLInputElement>('search-input');
    await waitFor(() => expect(cardTitles()).toEqual(['Dune']));
    // Every location the router passes through: a transient write of the old query shows here
    // even when the final URL is right.
    const seen: string[] = [];
    const unsubscribe = router.subscribe((state) => seen.push(state.location.search));
    await act(async () => {
      await router.navigate('/search?q=emma');
    });
    await waitFor(() => expect(input.value).toBe('emma'));
    await waitFor(() => expect(cardTitles()).toEqual(['Emma']));
    // The old query is not written back over the new URL.
    await new Promise((r) => setTimeout(r, 300));
    expect(router.state.location.search).toBe('?q=emma');
    expect(seen.filter((q) => q === '?q=dune')).toEqual([]);
    unsubscribe();
    // Back and Forward (history entries of the same route) update the field too.
    await act(async () => {
      await router.navigate(-1);
    });
    await waitFor(() => expect(input.value).toBe('dune'));
    await waitFor(() => expect(cardTitles()).toEqual(['Dune']));
    await act(async () => {
      await router.navigate('/search');
    });
    await waitFor(() => expect(input.value).toBe(''));
    await waitFor(() => expect(titles()).toEqual([]));
    // Typing still updates the URL afterwards.
    type('emma');
    await waitFor(() => expect(router.state.location.search).toBe('?q=emma'));
    await waitFor(() => expect(cardTitles()).toEqual(['Emma']));
  });

  it('a debounce settling in the same commit as a navigation does not overwrite the new URL', async () => {
    const { router } = await setup([{ title: 'Dune' }, { title: 'Emma' }], '/search?q=dune');
    const input = screen.getByTestId<HTMLInputElement>('search-input');
    await waitFor(() => expect(cardTitles()).toEqual(['Dune']));
    const seen: string[] = [];
    const unsubscribe = router.subscribe((state) => seen.push(state.location.search));
    type('pending');
    // Inside one act: the debounce fires (setQuery('pending') queued) and the navigation lands;
    // React applies both in one commit.
    await act(async () => {
      await new Promise((r) => setTimeout(r, SEARCH_DEBOUNCE_MS + 50));
      await router.navigate('/search?q=emma');
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(router.state.location.search).toBe('?q=emma');
    expect(input.value).toBe('emma');
    expect(seen.filter((q) => q === '?q=pending')).toEqual([]);
    await waitFor(() => expect(cardTitles()).toEqual(['Emma']));
    unsubscribe();
  });

  it("an outside navigation that supersedes the page's own replace is applied", async () => {
    const { router } = await setup([{ title: 'Pending' }, { title: 'Emma' }], '/search');
    const input = screen.getByTestId<HTMLInputElement>('search-input');
    // The moment the router publishes the page's ?q=pending replace (before React renders it),
    // an outside navigation lands.
    let fired = false;
    const unsubscribe = router.subscribe((state) => {
      if (!fired && state.location.search === '?q=pending') {
        fired = true;
        void router.navigate('/search?q=emma');
      }
    });
    type('pending');
    await waitFor(() => expect(fired).toBe(true));
    await new Promise((r) => setTimeout(r, 300));
    expect(router.state.location.search).toBe('?q=emma');
    expect(input.value).toBe('emma');
    await waitFor(() => expect(cardTitles()).toEqual(['Emma']));
    unsubscribe();
  });

  it("an outside navigation to the same query as the page's own replace is still applied", async () => {
    const { router } = await setup([{ title: 'Pending' }, { title: 'Newer' }], '/search');
    const input = screen.getByTestId<HTMLInputElement>('search-input');
    // When the page's ?q=pending replace is published, the user has typed on, and an outside
    // navigation to the same ?q=pending lands before React renders the replace.
    let fired = false;
    const unsubscribe = router.subscribe((state) => {
      if (!fired && state.location.search === '?q=pending') {
        fired = true;
        // After the current React work, before the transition carrying the replace renders.
        queueMicrotask(() => {
          type('newer');
          void router.navigate('/search?q=pending');
        });
      }
    });
    type('pending');
    await waitFor(() => expect(fired).toBe(true));
    await new Promise((r) => setTimeout(r, 400));
    // The outside navigation wins: field and URL agree on it, the unsettled typing is replaced.
    expect(router.state.location.search).toBe('?q=pending');
    expect(input.value).toBe('pending');
    unsubscribe();
  });

  it('entries written by an earlier visit are outside navigations for a new visit', async () => {
    const { router } = await setup([{ title: 'Old' }, { title: 'Pending' }], '/search');
    type('old');
    await waitFor(() => expect(router.state.location.search).toBe('?q=old'));
    await act(async () => {
      await router.navigate('/');
    });
    await act(async () => {
      await router.navigate('/search'); // a new SearchPage mount
    });
    type('pending');
    await waitFor(() => expect(router.state.location.search).toBe('?q=pending'));
    await act(async () => {
      await router.navigate(-2); // back to the entry the first visit wrote
    });
    const input = screen.getByTestId<HTMLInputElement>('search-input');
    await waitFor(() => expect(input.value).toBe('old'));
    await new Promise((r) => setTimeout(r, 300));
    expect(router.state.location.search).toBe('?q=old');
  });

  it('Back to another entry with the same query replaces unsettled typing', async () => {
    const { router } = await setup([{ title: 'Dune' }], '/search?q=dune');
    const input = screen.getByTestId<HTMLInputElement>('search-input');
    await act(async () => {
      await router.navigate('/search?q=dune'); // a second history entry, same query
    });
    type('pending');
    await act(async () => {
      await router.navigate(-1); // before the debounce settles
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(input.value).toBe('dune');
    expect(router.state.location.search).toBe('?q=dune');
    await waitFor(() => expect(cardTitles()).toEqual(['Dune']));
  });

  it('clears with the button and with Esc, keeping the focus in the field', async () => {
    await setup([{ title: 'Dune' }], '/search');
    type('dune');
    await waitFor(() => expect(cardTitles()).toEqual(['Dune']));
    fireEvent.click(screen.getByRole('button', { name: 'Clear field' }));
    expect(screen.getByTestId<HTMLInputElement>('search-input').value).toBe('');
    expect(document.activeElement).toBe(screen.getByTestId('search-input'));
    await waitFor(() => expect(titles()).toEqual([]));
    type('dune');
    fireEvent.keyDown(screen.getByTestId('search-input'), { key: 'Escape' });
    expect(screen.getByTestId<HTMLInputElement>('search-input').value).toBe('');
  });
});

describe('failed refresh', () => {
  const failReads = (lib: Awaited<ReturnType<typeof setup>>['lib']) =>
    vi.spyOn(lib.db, 'select').mockRejectedValue(new Error('disk trouble'));

  it('trash: shows the failure next to the cards it still has, and recovers', async () => {
    const { lib, repo } = await setup(
      [
        { title: 'Gone', deleted: true },
        { title: 'Also gone', deleted: true },
      ],
      '/trash',
    );
    await waitFor(() => expect(cardTitles().sort()).toEqual(['Also gone', 'Gone']));
    expect(screen.queryByTestId('trash-error')).toBeNull();
    const spy = failReads(lib);
    // A change elsewhere triggers a refresh that fails.
    await repo.bulkSetDeleted(new Set([1]), false); // the write works, the re-read fails
    await screen.findByTestId('trash-error');
    expect(screen.getByTestId('trash-error').textContent).toBe('Could not load the deleted books.');
    expect(cardTitles().length).toBeGreaterThan(0); // the old cards stay, flagged as possibly stale
    // The next refresh that works replaces the cards and clears the message.
    spy.mockRestore();
    lib.events.emit({ kind: 'books' });
    await waitFor(() => expect(screen.queryByTestId('trash-error')).toBeNull());
    expect(cardTitles()).toEqual(['Also gone']);
  });

  it('similar books: shows the failure next to the cards it still has, and recovers', async () => {
    const { lib, repo } = await setup(
      [
        { title: 'One', tags: 't' },
        { title: 'Two', tags: 't' },
      ],
      '/similar/tag/t',
    );
    await waitFor(() => expect(cardTitles().sort()).toEqual(['One', 'Two']));
    const spy = failReads(lib);
    lib.events.emit({ kind: 'books' }); // a change elsewhere; the re-read fails
    await screen.findByTestId('similar-error');
    expect(screen.getByTestId('similar-error').textContent).toBe('Could not load these books.');
    expect(cardTitles().sort()).toEqual(['One', 'Two']);
    spy.mockRestore();
    await repo.updateBook((await repo.getBook(2))!.copyWith({ tags: 'other' }));
    await waitFor(() => expect(screen.queryByTestId('similar-error')).toBeNull());
    expect(cardTitles()).toEqual(['One']);
  });
});

describe('trash screen', () => {
  it('lists deleted books of any status, and an empty state', async () => {
    const { repo } = await setup([{ title: 'Gone', deleted: true }, { title: 'Here' }], '/trash');
    await waitFor(() => expect(cardTitles()).toEqual(['Gone']));
    await repo.bulkSetDeleted(new Set([1]), false);
    await screen.findByTestId('trash-empty');
    expect(screen.getByText("You don't have any deleted books")).toBeTruthy();
  });

  it.each([DisplayType.list, DisplayType.compactList, DisplayType.grid, DisplayType.detailedGrid])(
    'renders in display type %s (Dart showed nothing in grid and compact modes)',
    async (displayType) => {
      const { stores } = await setup([{ title: 'Gone', deleted: true }], '/trash');
      stores.display.getState().setDisplayType(displayType);
      await waitFor(() => expect(cardTitles()).toEqual(['Gone']));
    },
  );

  it('follows delete, restore and permanent delete; cards are not selectable', async () => {
    const { repo, stores } = await setup([{ title: 'A' }, { title: 'B', deleted: true }], '/trash');
    await waitFor(() => expect(cardTitles()).toEqual(['B']));
    expect(screen.queryByRole('checkbox')).toBeNull();
    ctrlClick(screen.getAllByRole('link', { name: 'B' })[0]!);
    expect(stores.selected.getState().ids.size).toBe(0);
    await repo.bulkSetDeleted(new Set([1]), true); // delete
    await waitFor(() => expect(cardTitles().sort()).toEqual(['A', 'B']));
    await repo.bulkSetDeleted(new Set([2]), false); // restore
    await waitFor(() => expect(cardTitles()).toEqual(['A']));
    await repo.deleteBooksAndCovers(new Set([1])); // permanent delete
    await screen.findByTestId('trash-empty');
  });

  it('a card opens the book', async () => {
    const { router } = await setup([{ title: 'Gone', deleted: true }], '/trash');
    await waitFor(() => expect(cardTitles()).toEqual(['Gone']));
    fireEvent.click(screen.getAllByRole('link', { name: 'Gone' })[0]!);
    await waitFor(() => expect(router.state.location.pathname).toBe('/book/1'));
  });
});

describe('similar books', () => {
  const heading = () => screen.getByRole('heading', { level: 1 });

  it('tags compare exactly: case and accents matter', async () => {
    await setup(
      [
        { title: 'Exact', tags: 'Café' },
        { title: 'Lower', tags: 'café' },
        { title: 'Plain', tags: 'cafe' },
        { title: 'Combining', tags: 'Café' }, // decomposed é is a different string
        { title: 'Other', tags: 'tea|||||Café' },
        { title: 'None' },
      ],
      `/similar/tag/${encodeURIComponent('Café')}`,
    );
    await waitFor(() => expect(cardTitles().sort()).toEqual(['Exact', 'Other']));
    expect(screen.getByTestId('route-param').textContent).toBe('Café');
    expect(heading().textContent).toBe('Café');
  });

  it('a book listing the same tag twice is shown once', async () => {
    const { repo } = await setup(
      [
        { title: 'Twice', tags: 'x|||||x' },
        { title: 'Once', tags: 'x' },
      ],
      '/similar/tag/x',
    );
    await waitFor(() => expect(cardTitles().sort()).toEqual(['Once', 'Twice']));
    // The repository itself returns the doubled book twice (parity with Dart).
    expect((await repo.getBooksWithSameTag('x')).map((b) => b.title).sort()).toEqual([
      'Once',
      'Twice',
      'Twice',
    ]);
  });

  it('authors and publishers compare after normalizing case, accents and punctuation', async () => {
    await setup(
      [
        { title: 'A1', author: 'José Saramago' },
        { title: 'A2', author: 'jose  SARAMAGO!' },
        { title: 'A3', author: 'Jose Saramago Jr' },
      ],
      `/similar/author/${encodeURIComponent('Jose Saramago')}`,
    );
    await waitFor(() => expect(cardTitles().sort()).toEqual(['A1', 'A2']));
    expect(heading().textContent).toBe('Author: Jose Saramago');
    cleanup();
    await setup(
      [
        { title: 'P1', publisher: 'Éditions du Seuil' },
        { title: 'P2', publisher: 'editions DU seuil' },
        { title: 'P3', publisher: 'Seuil' },
        { title: 'P4' },
      ],
      `/similar/publisher/${encodeURIComponent('Editions du Seuil')}`,
    );
    await waitFor(() => expect(cardTitles().sort()).toEqual(['P1', 'P2']));
    expect(heading().textContent).toBe('Publisher: Editions du Seuil');
  });

  it('orders by publication year ascending, ignoring the home sort', async () => {
    const { stores } = await setup(
      [
        { title: 'Y2000', tags: 't', publicationYear: 2000 },
        { title: 'Y1990', tags: 't', publicationYear: 1990 },
        { title: 'Y2010', tags: 't', publicationYear: 2010 },
      ],
      '/similar/tag/t',
    );
    stores.sort[0].getState().changeOnlyFavourite(true); // a home filter must not apply
    await waitFor(() => expect(cardTitles()).toEqual(['Y1990', 'Y2000', 'Y2010']));
  });

  it('shows books of every status and none that are deleted', async () => {
    await setup(
      [
        { title: 'Read', tags: 't', status: 0 },
        { title: 'Later', tags: 't', status: 2 },
        { title: 'Trashed', tags: 't', deleted: true },
      ],
      '/similar/tag/t',
    );
    await waitFor(() => expect(cardTitles().sort()).toEqual(['Later', 'Read']));
  });

  it('follows edits, deletes and restores', async () => {
    const { repo } = await setup(
      [
        { title: 'One', tags: 't' },
        { title: 'Two', tags: 't' },
      ],
      '/similar/tag/t',
    );
    await waitFor(() => expect(cardTitles().sort()).toEqual(['One', 'Two']));
    await repo.updateBook((await repo.getBook(2))!.copyWith({ tags: 'other' })); // edit away
    await waitFor(() => expect(cardTitles()).toEqual(['One']));
    await repo.updateBook((await repo.getBook(2))!.copyWith({ tags: 't|||||other' })); // edit back
    await waitFor(() => expect(cardTitles().sort()).toEqual(['One', 'Two']));
    await repo.bulkSetDeleted(new Set([1]), true);
    await waitFor(() => expect(cardTitles()).toEqual(['Two']));
    await repo.bulkSetDeleted(new Set([1]), false);
    await waitFor(() => expect(cardTitles().sort()).toEqual(['One', 'Two']));
    await repo.deleteBooksAndCovers(new Set([1, 2]));
    await screen.findByTestId('similar-empty');
  });

  it('is not selectable and marks the current tag on the cards', async () => {
    const { stores } = await setup([{ title: 'One', tags: 't|||||u' }], '/similar/tag/t');
    stores.display.getState().setShowTagsOnList(true);
    await waitFor(() => expect(cardTitles()).toEqual(['One']));
    expect(screen.queryByRole('checkbox')).toBeNull();
    ctrlClick(screen.getAllByRole('link', { name: 'One' })[0]!);
    expect(stores.selected.getState().ids.size).toBe(0);
    const card = screen.getByTestId('book-card');
    // The current tag is a plain filled chip; the other tag links to its own similar-books page.
    expect(within(card).queryByRole('link', { name: 't' })).toBeNull();
    expect(within(card).getByText('t')).toBeTruthy();
    expect(within(card).getByRole('link', { name: 'u' }).getAttribute('href')).toBe(
      '/similar/tag/u',
    );
  });

  it('keeps unusual values intact (/ % ? # + and spaces)', async () => {
    const value = '/ % ? # + and spaces';
    await setup([{ title: 'Odd', tags: value }], `/similar/tag/${encodeURIComponent(value)}`);
    await waitFor(() => expect(cardTitles()).toEqual(['Odd']));
    expect(screen.getByTestId('route-param').textContent).toBe(value);
  });
});

describe('the books of a genre', () => {
  const books: Partial<BookInit>[] = [
    {
      title: 'Late',
      publicationYear: 2020,
      genres: ['c:Space opera'],
      status: BookStatus.forLater,
    },
    { title: 'Undated', genres: ['c:space-opera', 'g:scifi'] },
    {
      title: 'Early',
      publicationYear: 1950,
      genres: ['c:SPACE OPERA'],
      status: BookStatus.unfinished,
    },
    { title: 'In the trash', genres: ['c:Space opera'], deleted: true },
    { title: 'Other', genres: ['g:fantasy'] },
  ];

  it('are those of any status and spelling, the oldest first, under its name', async () => {
    const { unmount } = await setup(books, paths.similar('genre', 'c:Space opera'));
    await waitFor(() => expect(cardTitles()).toEqual(['Undated', 'Early', 'Late']));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Genre: Space opera');
    unmount();
    await setup(books, paths.similar('genre', 'g:scifi'));
    await waitFor(() => expect(cardTitles()).toEqual(['Undated']));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Genre: Science fiction');
  });

  it('are those of the very name, also with a "%2F" or a "/" in it', async () => {
    const some: Partial<BookInit>[] = [
      { title: 'Sign', genres: ['c:Art%2FFilm'] },
      { title: 'Slash', genres: ['c:Art/Film'] },
    ];
    const { unmount } = await setup(some, paths.similar('genre', 'c:Art%2FFilm'));
    await waitFor(() => expect(cardTitles()).toEqual(['Sign']));
    unmount();
    await setup(some, paths.similar('genre', 'c:Art/Film'));
    await waitFor(() => expect(cardTitles()).toEqual(['Slash']));
  });

  it('are none for an address that names no genre', async () => {
    await setup(books, '/similar/genre/fantasy');
    expect(await screen.findByTestId('similar-empty')).toBeTruthy();
  });
});

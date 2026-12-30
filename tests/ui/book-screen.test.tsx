// P2-9: the book screen over a real in-memory library (readings text, "Read N times", menu,
// quick rating, favourite, delete/restore, not found).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, BookInit } from '../../src/model/book';
import { RatingType } from '../../src/core/constants/enums/rating-type';
import { isEditing } from '../../src/logic/open-editors';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { BookScreen } from '../../src/ui/book-screen/book-screen';
import { memoryLibrary } from '../helpers/library';
import { BookStatus, DartDateTime, Reading, makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
});
afterEach(cleanup);

const d = (iso: string) => DartDateTime.parse(iso);

async function setup(
  books: Partial<BookInit>[],
  { path = '/book/1', ratingType }: { path?: string; ratingType?: RatingType } = {},
) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  for (const extra of books) await repo.insertBook(makeBook(0, { ...extra, id: null }));
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  if (ratingType !== undefined) stores.ratingType.getState().change(ratingType);
  const router = createMemoryRouter(
    [
      { path: '/', element: <p data-testid="home">home</p> },
      { path: '/book/:id', element: <BookScreen /> },
      { path: '/book/:id/edit', element: <p data-testid="edit-page">edit</p> },
      { path: '/book/:id/duplicate', element: <p data-testid="duplicate-page">duplicate</p> },
      { path: '/similar/:kind/:value', element: <p data-testid="similar-page">similar</p> },
      { path: '/discover/book/:key', element: <p data-testid="similar-books-page">discover</p> },
    ],
    { initialEntries: ['/', path], initialIndex: 1 },
  );
  render(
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
  return { lib, repo, router, stores };
}

const book = (repo: Repository, id = 1): Promise<Book> => repo.getBook(id).then((b) => b!);

const ratingField = (dialog: HTMLElement) =>
  within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Rating out of 5' });
/** Types a rating in the "Finish" dialog; Enter counts it. */
function rate(dialog: HTMLElement, text: string) {
  act(() => ratingField(dialog).focus());
  fireEvent.change(ratingField(dialog), { target: { value: text } });
  fireEvent.keyDown(ratingField(dialog), { key: 'Enter' });
}

async function openMenu() {
  fireEvent.click(await screen.findByTestId('book-menu-button'));
  return screen.findByRole('menu');
}

describe('readings and counts', () => {
  const readings = [
    new Reading(d('2026-01-01T00:00:00.000'), d('2026-01-09T00:00:00.000')),
    new Reading(null, d('2025-05-02T00:00:00.000')),
    new Reading(d('2025-02-03T00:00:00.000'), null),
    new Reading(),
  ];

  it('shows Dart text per reading and counts finished readings for "Read N times"', async () => {
    await setup([{ title: 'Dune', status: BookStatus.read, readings }]);
    await screen.findByRole('heading', { level: 1, name: 'Dune' });
    // Stored order: unfinished readings first, then the others (book.ts sortReadings).
    expect(screen.getAllByTestId('reading').map((e) => e.textContent)).toEqual([
      'Started February 3, 2025',
      'January 1, 2026 - January 9, 2026 (9 days)',
      'Finished May 2, 2025',
    ]);
    // Two finished readings among four: "Read 2 times" (Dart printed 4).
    expect(screen.getByTestId('read-x-times').textContent).toBe('Read 2 times');
  });

  it('shows no "Read N times" for a single finished reading', async () => {
    await setup([{ status: BookStatus.read, readings: readings.slice(0, 1) }]);
    await screen.findByTestId('book-status-detail');
    expect(screen.queryByTestId('read-x-times')).toBeNull();
  });

  it('shows a custom reading time instead of the day count', async () => {
    const { ReadingTime } = await import('../../src/model/reading-time');
    await setup([
      {
        status: BookStatus.read,
        readings: [
          new Reading(
            d('2026-01-01T00:00:00.000'),
            d('2026-01-09T00:00:00.000'),
            ReadingTime.toMilliSeconds(0, 2, 30),
          ),
        ],
      },
    ]);
    expect((await screen.findByTestId('reading')).textContent).toBe(
      'January 1, 2026 - January 9, 2026 (2 hours 30 minutes)',
    );
  });
});

describe('rating and favourite', () => {
  it('shows stars by default and a number for the number rating type', async () => {
    await setup([{ status: BookStatus.read, rating: 35 }]);
    expect(await screen.findByTestId('rating-stars')).toBeTruthy();
    expect(screen.getByRole('img', { name: '3.5 out of 5' })).toBeTruthy();
    cleanup();
    await setup([{ status: BookStatus.read, rating: 40 }], { ratingType: RatingType.number });
    expect((await screen.findByTestId('rating-number')).textContent).toBe('4.0');
  });

  it('toggles the favourite through the stored row', async () => {
    const { repo } = await setup([{ status: BookStatus.read, favourite: false }]);
    const toggle = await screen.findByRole('button', { name: 'Favourite' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    await waitFor(async () => expect((await book(repo)).favourite).toBe(true));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Favourite' }).getAttribute('aria-pressed')).toBe(
        'true',
      ),
    );
  });

  it('hides rating and favourite for books that are not finished', async () => {
    await setup([{ status: BookStatus.forLater }]);
    await screen.findByTestId('status-box');
    expect(screen.queryByText('Your rating')).toBeNull();
  });
});

describe('start and finish', () => {
  it('Start puts the book in progress with a start date of today', async () => {
    const { repo } = await setup([{ status: BookStatus.forLater }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
    await waitFor(async () => expect((await book(repo)).status).toBe(BookStatus.inProgress));
    const stored = await book(repo);
    expect(stored.readings[0]!.startDate).not.toBeNull();
    expect(await screen.findByRole('button', { name: 'Finish' })).toBeTruthy();
  });

  it('Finish with a rating saves it; Skip keeps the previous rating', async () => {
    const { repo } = await setup([
      {
        status: BookStatus.inProgress,
        rating: 20,
        readings: [new Reading(d('2026-01-01T00:00:00.000'))],
      },
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Finish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rate this book' });
    rate(dialog, '4.5');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect((await book(repo)).status).toBe(BookStatus.read));
    expect((await book(repo)).rating).toBe(45);
    expect((await book(repo)).readings[0]!.finishDate).not.toBeNull();
  });

  it('Skip finishes without touching the rating', async () => {
    const { repo } = await setup([
      {
        status: BookStatus.inProgress,
        rating: 20,
        readings: [new Reading(d('2026-01-01T00:00:00.000'))],
      },
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Finish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rate this book' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Skip' }));
    await waitFor(async () => expect((await book(repo)).status).toBe(BookStatus.read));
    expect((await book(repo)).rating).toBe(20);
  });

  async function finishing(rating: number | null) {
    const context = await setup([
      {
        status: BookStatus.inProgress,
        rating,
        readings: [new Reading(d('2026-01-01T00:00:00.000'))],
      },
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Finish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rate this book' });
    const press = (name: string) => fireEvent.click(within(dialog).getByRole('button', { name }));
    return { ...context, dialog, press };
  }
  const finished = (repo: Repository) =>
    waitFor(async () => expect((await book(repo)).status).toBe(BookStatus.read));

  it('starts with no choice and says what Skip keeps', async () => {
    const { repo, dialog, press } = await finishing(40);
    expect(dialog.textContent).toContain('Previous rating: 4.0. Skip keeps this rating.');
    expect(ratingField(dialog).value).toBe('');
    press('Save');
    await finished(repo);
    expect((await book(repo)).rating).toBe(40);
  });

  it('says nothing of a previous rating when there is none; a tenth is stored as it is', async () => {
    const { repo, dialog, press } = await finishing(null);
    expect(dialog.textContent).not.toContain('Previous rating');
    rate(dialog, '3,7');
    press('Save');
    await finished(repo);
    expect((await book(repo)).rating).toBe(37);
    expect(await screen.findByRole('img', { name: '3.7 out of 5' })).toBeTruthy();
  });

  it('counts as open until the rating is saved, though it closes at once', async () => {
    const { lib, repo, press } = await finishing(null);
    expect(isEditing()).toBe(true);
    let goOn: () => void = () => undefined;
    const batch = lib.db.batch.bind(lib.db);
    vi.spyOn(lib.db, 'batch').mockImplementationOnce(async (statements) => {
      await new Promise<void>((resolve) => (goOn = resolve));
      return batch(statements);
    });
    press('Skip');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(isEditing()).toBe(true);
    goOn();
    await finished(repo);
    await waitFor(() => expect(isEditing()).toBe(false));
  });

  it('Reset takes back the choice made here, not the rating of the book', async () => {
    const { repo, dialog, press } = await finishing(40);
    rate(dialog, '2');
    press('Reset rating choice');
    expect(ratingField(dialog).value).toBe('');
    press('Save');
    await finished(repo);
    expect((await book(repo)).rating).toBe(40);
  });

  it('Save is refused while the typed rating is wrong; Skip still finishes', async () => {
    const { repo, dialog, press } = await finishing(40);
    rate(dialog, '37');
    press('Save');
    expect(document.activeElement).toBe(ratingField(dialog));
    expect(screen.getByRole('dialog', { name: 'Rate this book' })).toBeTruthy();
    expect((await book(repo)).status).toBe(BookStatus.inProgress);
    press('Skip');
    await finished(repo);
    expect((await book(repo)).rating).toBe(40);
  });

  it('Esc in the number field takes back the typing and leaves the dialog open', async () => {
    const { dialog } = await finishing(null);
    act(() => ratingField(dialog).focus());
    fireEvent.change(ratingField(dialog), { target: { value: '9' } });
    fireEvent.keyDown(ratingField(dialog), { key: 'Escape' });
    expect(ratingField(dialog).value).toBe('');
    expect(screen.getByRole('dialog', { name: 'Rate this book' })).toBeTruthy();
  });

  it('closing the dialog with Esc cancels: the book stays in progress', async () => {
    const { repo } = await setup([{ status: BookStatus.inProgress }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Finish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rate this book' });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Rate this book' })).toBeNull(),
    );
    expect((await book(repo)).status).toBe(BookStatus.inProgress);
  });
});

describe('menu', () => {
  it('has Duplicate, Similar books, Delete for a normal book', async () => {
    await setup([{}]);
    const menu = await openMenu();
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((e) => e.textContent),
    ).toEqual(['Duplicate book', 'Similar books', 'Delete book']);
  });

  it('has Duplicate, Restore, Delete permanently for a deleted book', async () => {
    await setup([{ deleted: true }]);
    const menu = await openMenu();
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((e) => e.textContent),
    ).toEqual(['Duplicate book', 'Restore book', 'Delete book permanently']);
  });

  it('Edit is a button beside the menu, Duplicate is in it; both are links to their routes', async () => {
    const { router } = await setup([{}]);
    const pencil = await screen.findByRole('link', { name: 'Edit book' });
    expect(pencil.getAttribute('href')).toBe('/book/1/edit');
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Duplicate book' }));
    await screen.findByTestId('duplicate-page');
    expect(router.state.location.pathname).toBe('/book/1/duplicate');
  });

  it('Similar books is a link to Discover’s page of this book, and Back returns here', async () => {
    const { router } = await setup([{}, {}], { path: '/book/2' });
    const menu = await openMenu();
    const item = within(menu).getByRole('menuitem', { name: 'Similar books' });
    expect(item.getAttribute('href')).toBe('/discover/book/own-2');
    fireEvent.click(item);
    await screen.findByTestId('similar-books-page');
    expect(router.state.location.pathname).toBe('/discover/book/own-2');
    await act(() => router.navigate(-1));
    await screen.findByTestId('book-menu-button');
    expect(router.state.location.pathname).toBe('/book/2');
  });

  it('Delete asks first, soft-deletes and goes back', async () => {
    const { repo } = await setup([{}]);
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Delete book' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this book?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'No' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await book(repo)).deleted).toBe(false);

    const menu2 = await openMenu();
    fireEvent.click(within(menu2).getByRole('menuitem', { name: 'Delete book' }));
    const dialog2 = await screen.findByRole('dialog', { name: 'Delete this book?' });
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Yes' }));
    await screen.findByTestId('home');
    expect((await book(repo)).deleted).toBe(true);
  });

  it('Restore keeps the screen and turns the menu back to the normal one', async () => {
    const { repo } = await setup([{ deleted: true }]);
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Restore book' }));
    const dialog = await screen.findByRole('dialog', { name: 'Restore this book?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }));
    await waitFor(async () => expect((await book(repo)).deleted).toBe(false));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const menu2 = await openMenu();
    expect(
      within(menu2)
        .getAllByRole('menuitem')
        .map((e) => e.textContent),
    ).toContain('Delete book');
    expect(screen.queryByTestId('home')).toBeNull();
  });

  it('Delete permanently removes the row, never shows not-found, and goes back', async () => {
    const { repo } = await setup([{ deleted: true }]);
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Delete book permanently' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this book permanently?' });
    // "No" has the focus: a stray Enter does not delete.
    expect(document.activeElement?.textContent).toBe('No');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }));
    await screen.findByTestId('home');
    expect(screen.queryByTestId('book-not-found')).toBeNull();
    expect(await repo.getBook(1)).toBeNull();
  });
});

describe('stale confirmations', () => {
  it('closes the permanent-delete question when a library event restores the book', async () => {
    const { repo } = await setup([{ deleted: true }]);
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Delete book permanently' }));
    await screen.findByRole('dialog', { name: 'Delete this book permanently?' });
    await repo.bulkSetDeleted(new Set([1]), false); // e.g. another tab restores it
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await book(repo)).deleted).toBe(false);
    expect(screen.queryByTestId('home')).toBeNull();
  });

  it('"Yes" never deletes a book that is no longer in the trash (revalidated at write time)', async () => {
    const { lib, repo } = await setup([{ deleted: true }]);
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Delete book permanently' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this book permanently?' });
    // The row is restored without any event reaching the screen: it still shows the trash state.
    lib.sql.select('UPDATE booksTable SET deleted = 0 WHERE id = 1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(await repo.getBook(1)).not.toBeNull();
    expect(screen.queryByTestId('home')).toBeNull();
    expect(screen.queryByTestId('book-not-found')).toBeNull();
    // The screen is usable again (not stuck in the leaving state).
    expect(screen.getByTestId('book-menu-button')).toBeTruthy();
  });

  it('the guarded delete reports restored / missing / deleted', async () => {
    const { repo } = await setup([{ deleted: true }, {}]);
    const { deleteBookPermanentlyIfStillDeleted } =
      await import('../../src/logic/actions/book-actions');
    expect(await deleteBookPermanentlyIfStillDeleted(repo, 2)).toBe('restored');
    expect(await repo.getBook(2)).not.toBeNull();
    expect(await deleteBookPermanentlyIfStillDeleted(repo, 1)).toBe('deleted');
    expect(await repo.getBook(1)).toBeNull();
    expect(await deleteBookPermanentlyIfStillDeleted(repo, 1)).toBe('missing');
  });

  it('closes the rating dialog when an event moves the book out of in progress', async () => {
    const { repo } = await setup([{ status: BookStatus.inProgress }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Finish' }));
    await screen.findByRole('dialog', { name: 'Rate this book' });
    await repo.updateBook((await book(repo)).copyWith({ status: BookStatus.unfinished }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await book(repo)).status).toBe(BookStatus.unfinished);
    expect(await screen.findByRole('button', { name: 'Start' })).toBeTruthy();
  });

  it('Save in the rating dialog cannot overwrite a newer status (revalidated at write time)', async () => {
    const { lib, repo } = await setup([
      {
        status: BookStatus.inProgress,
        rating: 20,
        readings: [new Reading(d('2026-01-01T00:00:00.000'))],
      },
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Finish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rate this book' });
    rate(dialog, '4.5');
    // Changed behind the screen's back (no event yet): the dialog is still open.
    lib.sql.select('UPDATE booksTable SET status = 3, rating = 10 WHERE id = 1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    const stored = await book(repo);
    expect([stored.status, stored.rating]).toEqual([BookStatus.unfinished, 10]);
    expect(stored.readings[0]!.finishDate).toBeNull();
  });

  it('Start and Finish do nothing for a book in another status', async () => {
    const { startReading, finishReading } = await import('../../src/logic/actions/book-actions');
    const { repo } = await setup([{ status: BookStatus.read }, { status: BookStatus.inProgress }]);
    expect(await finishReading(repo, 1, 30, Date.now)).toBe(false);
    expect(await startReading(repo, 1, Date.now)).toBe(false);
    expect((await book(repo, 1)).status).toBe(BookStatus.read);
    expect(await startReading(repo, 2, Date.now)).toBe(false);
    expect((await book(repo, 2)).status).toBe(BookStatus.inProgress);
  });
});

describe('not found', () => {
  it.each(['/book/abc', '/book/0', '/book/1.5', '/book/-1', '/book/99999999999999999999'])(
    'shows the not-found state for %s',
    async (path) => {
      await setup([{}], { path });
      expect(await screen.findByTestId('book-not-found')).toBeTruthy();
      expect(screen.getByText('This book does not exist (it may have been deleted).')).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Back to your books' }).getAttribute('href')).toBe(
        '/',
      );
    },
  );

  it('shows it for a missing id', async () => {
    await setup([{}], { path: '/book/42' });
    expect(await screen.findByTestId('book-not-found')).toBeTruthy();
  });
});

describe('details', () => {
  it('links author, publisher and sorted tags to the similar-books routes (encoded)', async () => {
    await setup([
      {
        author: 'A/B & C?',
        publisher: '100% Press',
        tags: 'zebra|||||Éclair|||||apple|||||a b',
      },
    ]);
    expect((await screen.findByTestId('author-link')).getAttribute('href')).toBe(
      '/similar/author/A%2FB%20%26%20C%3F',
    );
    expect(screen.getByRole('link', { name: '100% Press' }).getAttribute('href')).toBe(
      '/similar/publisher/100%25%20Press',
    );
    // Dart: lower case, diacritics removed, code unit order.
    expect(screen.getAllByTestId('tag-chip').map((e) => e.textContent)).toEqual([
      'a b',
      'apple',
      'Éclair',
      'zebra',
    ]);
    expect(screen.getByRole('link', { name: 'a b' }).getAttribute('href')).toBe(
      '/similar/tag/a%20b',
    );
  });

  it('links the genres, by name, to the books of each; without any there is no row', async () => {
    await setup([{ genres: ['c:A/B & C?', 'g:scifi', 'g:crime'] }]);
    const chips = await screen.findAllByTestId('genre-chip');
    expect(chips.map((chip) => [chip.textContent, chip.getAttribute('href')])).toEqual([
      ['A/B & C?', '/similar/genre/c%3AA%2FB%20%26%20C%3F'],
      ['Crime and thrillers', '/similar/genre/g%3Acrime'],
      ['Science fiction', '/similar/genre/g%3Ascifi'],
    ]);
    expect(within(screen.getByRole('list', { name: 'Genres' })).getAllByRole('link')).toEqual(
      chips,
    );
    cleanup();
    await setup([{ tags: 'one' }]);
    await screen.findByTestId('tag-chip');
    expect(screen.queryByRole('list', { name: 'Genres' })).toBeNull();
  });

  it('shows optional details only when present and "Modified on" with padded minutes', async () => {
    await setup([
      {
        pages: 321,
        isbn: '9780000000002',
        publicationYear: 1999,
        olid: 'OL1M',
        dateAdded: d('2026-03-04T09:05:00.000'),
        dateModified: d('2026-03-05T10:07:00.000'),
      },
    ]);
    const card = await screen.findByTestId('details-card');
    expect(
      within(card)
        .getAllByTestId('book-detail')
        .map((e) => e.textContent),
    ).toEqual([
      'Book formatPaperback',
      'Publication year1999',
      'Pages321',
      'ISBN9780000000002',
      'Open Library IDOL1M',
    ]);
    expect(screen.getByTestId('date-added').textContent).toBe('March 4, 2026 9:05');
    expect(screen.getByTestId('date-modified').textContent).toBe('March 5, 2026 10:07');
  });

  it('hides "Modified on" when it equals "Added on"', async () => {
    await setup([{}]);
    await screen.findByTestId('date-added');
    expect(screen.queryByTestId('date-modified')).toBeNull();
  });
});

describe('long texts', () => {
  const lines = Array.from({ length: 30 }, (_, i) => `Line ${i + 1}`).join('\n');

  function fakeLayout(overflowing: boolean) {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(overflowing ? 400 : 100);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100);
  }
  afterEach(() => vi.restoreAllMocks());

  it('collapses a text that does not fit in 10 lines and opens the full text in a sheet', async () => {
    fakeLayout(true);
    await setup([{ description: lines }]);
    const text = await screen.findByTestId('long-text');
    await waitFor(() => expect(text.getAttribute('data-collapsed')).toBe('true'));
    fireEvent.click(screen.getByRole('button', { name: 'Show full text' }));
    const sheet = await screen.findByRole('dialog', { name: 'Description' });
    expect(within(sheet).getByTestId('long-text-full').textContent).toBe(lines);
    fireEvent.keyDown(sheet, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('shows a short text as it is, without a button', async () => {
    fakeLayout(false);
    await setup([{ description: 'Short', myReview: 'Mine', notes: 'Notes!' }]);
    await screen.findByText('Short');
    expect(screen.getByText('Mine')).toBeTruthy();
    expect(screen.getByText('Notes!')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show full text' })).toBeNull();
  });
});

// The genres in the book form (plans/genres.md), over a real in-memory library: choosing, typing,
// removing, what is no genre, and what is typed when the form is saved.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BookInit } from '../../src/model/book';
import type { BookGenre } from '../../src/model/book-genre';
import { Repository } from '../../src/resources/repository';
import { EditBookScreen, NewBookScreen } from '../../src/ui/add-book-screen/add-book-screen';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { memoryLibrary } from '../helpers/library';
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
});
afterEach(cleanup);

function BookPage() {
  return <p data-testid="book-page">{useParams().id}</p>;
}

async function setup(books: Partial<BookInit>[], path: string) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  for (const extra of books) await repo.insertBook(makeBook(0, { ...extra, id: null }));
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  await stores.library.getState().load();
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>home</p> },
      { path: '/book/new', element: <NewBookScreen /> },
      { path: '/book/:id', element: <BookPage /> },
      { path: '/book/:id/edit', element: <EditBookScreen /> },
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
  await screen.findByTestId('book-form');
  return { repo, router };
}

const field = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Enter genres' });
const type = (value: string) => {
  field().focus();
  fireEvent.change(field(), { target: { value } });
};
const enter = () => fireEvent.keyDown(field(), { key: 'Enter' });
const options = () => screen.queryAllByRole('option').map((option) => option.textContent);
const chips = () => screen.queryAllByTestId('genre-chip').map((chip) => chip.textContent);
const chip = (name: string) => screen.getByRole('button', { name: `Remove genre: ${name}` });
const message = () => screen.queryByTestId('genres-message')?.textContent;
const save = () => fireEvent.click(screen.getByTestId('save-button'));
const NEW = '/book/new?title=T&author=A';

describe('choosing', () => {
  it('offers the listed genres and those of the books, by name, without the chosen ones', async () => {
    const { repo } = await setup(
      [
        { genres: ['g:fantasy', 'c:Dark academia'] },
        { genres: ['c:dark-academia'] },
        { genres: ['c:Thrown away'], deleted: true },
      ],
      '/book/1/edit',
    );
    expect(chips()).toEqual(['Dark academia', 'Fantasy']);
    fireEvent.mouseDown(field());
    field().focus();
    await waitFor(() => expect(options()).toHaveLength(20));
    expect(options().slice(0, 3)).toEqual([
      'Biographies',
      'Business and money',
      "Children's books",
    ]);

    type('hist');
    expect(options()).toEqual(['Historical fiction', 'History', 'Add “hist”']);
    fireEvent.click(screen.getByRole('option', { name: 'History' }));
    expect(chips()).toEqual(['Dark academia', 'Fantasy', 'History']);
    expect(field().value).toBe('');
    save();
    await waitFor(async () =>
      expect((await repo.getBook(1))!.genres).toEqual([
        'c:Dark academia',
        'g:fantasy',
        'g:history',
      ]),
    );
  });

  it('adds a new one from the list, with Enter and with the button, in the spelling known', async () => {
    await setup([{ genres: ['c:Space opera'] }], NEW);
    type('Magical realism');
    expect(options()).toEqual(['Add “Magical realism”']);
    fireEvent.click(screen.getByRole('option'));
    type('SPACE-opera');
    expect(options()).toEqual(['Space opera']);
    enter();
    type(' Ciencia ficción ');
    fireEvent.click(screen.getByRole('button', { name: 'Add genre' }));
    expect(chips()).toEqual(['Magical realism', 'Science fiction', 'Space opera']);
    // There already: nothing is added, and nothing is wrong.
    type('sci-fi');
    enter();
    expect(chips()).toHaveLength(3);
    expect(message()).toBeUndefined();
  });

  it('with the arrow keys, and removes with the keyboard without losing the place', async () => {
    await setup([], NEW);
    type('horr');
    fireEvent.keyDown(field(), { key: 'ArrowDown' });
    enter();
    type('poetry');
    enter();
    expect(chips()).toEqual(['Horror', 'Poetry and plays']);
    chip('Horror').focus();
    fireEvent.keyDown(chip('Horror'), { key: 'Delete' });
    fireEvent.keyUp(chip('Horror'), { key: 'Delete' });
    expect(chips()).toEqual(['Poetry and plays']);
    expect(document.activeElement).toBe(chip('Poetry and plays'));
    fireEvent.click(chip('Poetry and plays'), { detail: 0 });
    expect(chips()).toEqual([]);
    expect(document.activeElement).toBe(field());
  });
});

describe('what cannot be added', () => {
  it('stays as typed with a message that belongs to the field, also when saving', async () => {
    const { repo } = await setup([], NEW);
    type('x'.repeat(65));
    expect(options()).toEqual([]);
    enter();
    expect(message()).toBe('The name of a genre can have up to 64 characters.');
    expect(field().value).toHaveLength(65);
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(field().getAttribute('aria-describedby')).toBe(screen.getByTestId('genres-message').id);
    type('a@@@@@b');
    expect(message()).toBeUndefined();
    screen.getByTestId('save-button').focus();
    save();
    expect(message()).toBe('This cannot be the name of a genre.');
    expect(document.activeElement).toBe(field());
    expect(await repo.getAllBooks()).toEqual([]);
    type('Fables');
    save();
    await screen.findByTestId('book-page');
    expect((await repo.getBook(1))!.genres).toEqual(['c:Fables']);
  });

  it('is a genre too many', async () => {
    const genres = Array.from({ length: 20 }, (_, i): BookGenre => `c:Number ${i}`);
    await setup([{ genres }], '/book/1/edit');
    type('poetry');
    fireEvent.click(screen.getByRole('option', { name: 'Poetry and plays' }));
    expect(message()).toBe('A book can have up to 20 genres.');
    expect(chips()).toHaveLength(20);
    fireEvent.click(chip('Number 3'), { detail: 1 });
    expect(message()).toBeUndefined();
    enter();
    expect(chips()).toContain('Poetry and plays');
  });
});

describe('suggestions', () => {
  it.each([
    ['', 'Suggested by Open Library. You can change them.'],
    ['&from=discover', 'Suggested by Discover. You can change them.'],
  ])('say where they are from until something is changed (%j)', async (more, hint) => {
    const { repo, router } = await setup([], `${NEW}&genres=crime,horror${more}`);
    expect(chips()).toEqual(['Crime and thrillers', 'Horror']);
    expect(within(screen.getByTestId('book-form')).getByText(hint)).toBeTruthy();
    fireEvent.click(chip('Horror'), { detail: 1 });
    expect(message()).toBeUndefined();
    save();
    await screen.findByTestId('book-page');
    expect((await repo.getBook(1))!.genres).toEqual(['g:crime']);
    expect(router.state.location.pathname).toBe('/book/1');
  });
});

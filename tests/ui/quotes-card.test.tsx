// P9-4: where the focus goes on the quotes card (the rest is in e2e/phase-9/quotes.spec.ts).
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const quote = (n: number) => ({
  text: `Quote ${n}`,
  page: n,
  added: `2026-01-0${n}T00:00:00.000Z`,
});

it('after a delete it goes to "Add quote", after an undo to the quote, back at its place', async () => {
  // A slow phone draws the closed dialog later than the next frame.
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((frame) => {
    frame(0);
    return 0;
  });
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  await repo.insertBook(makeBook(0, { id: null, quotes: [quote(1), quote(2), quote(3)] }));
  const router = createMemoryRouter([{ path: '/book/:id', element: <BookScreen /> }], {
    initialEntries: ['/book/1'],
  });
  render(
    <SnackbarProvider>
      <ShortcutsProvider isMac={false}>
        <AppLibraryContext.Provider value={lib}>
          <AppStoresContext.Provider
            value={createAppStores(lib, { storage: null, warn: () => undefined })}
          >
            <RouterProvider router={router} />
          </AppStoresContext.Provider>
        </AppLibraryContext.Provider>
      </ShortcutsProvider>
    </SnackbarProvider>,
  );
  const edit = (n: number) =>
    within(screen.getByText(`Quote ${n}`).closest('li')!).getByRole('button', {
      name: 'Edit quote',
    });

  await screen.findByText('Quote 2');
  edit(2).focus();
  fireEvent.click(edit(2));
  const remove = await screen.findByRole('button', { name: 'Delete quote' });
  expect(isEditing()).toBe(true);
  // The book is read again while the dialog is open: its cover arrives, for example.
  const book = (await repo.getBook(1))!;
  await repo.updateBook(book.copyWith({ favourite: true }));
  await waitFor(() =>
    expect(screen.getByTestId('favourite-toggle').getAttribute('aria-pressed')).toBe('true'),
  );
  remove.focus();
  fireEvent.click(remove);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('add-quote')));
  expect(isEditing()).toBe(false);

  const undo = await screen.findByRole('button', { name: 'Undo' });
  undo.focus();
  fireEvent.click(undo);
  await screen.findByText('Quote 2');
  await waitFor(() => expect(document.activeElement).toBe(edit(2)));
  expect(screen.getAllByTestId('quote-text').map((el) => el.textContent)).toEqual([
    'Quote 1',
    'Quote 2',
    'Quote 3',
  ]);
});

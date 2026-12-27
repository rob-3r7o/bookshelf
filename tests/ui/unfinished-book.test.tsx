// The unfinished book on the form's page: when it is written, what ends it, and how another one is
// continued (plans/phase-11.md decision 8). The real storage and restarts: e2e/phase-11.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { UnfinishedBook } from '../../src/ui/app-shell/unfinished-book';
import { EditBookScreen, NewBookScreen } from '../../src/ui/add-book-screen/add-book-screen';
import { useFlushDraft } from '../../src/ui/add-book-screen/use-kept-form';
import { MemoryFormStorage } from '../helpers/form-storage';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

vi.mock('../../src/ui/add-book-screen/widgets/cover-view-edit', () => ({
  CoverViewEdit: () => <button onClick={useFlushDraft()}>to another site</button>,
}));

let lib: TestLibrary;
let storage: MemoryFormStorage;
beforeEach(async () => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
  lib = await memoryLibrary();
  storage = new MemoryFormStorage();
  await new Repository(lib).insertBook(makeBook(0, { id: null, title: 'On the shelf' }));
});
afterEach(cleanup);

/** The app starts: nothing but the storage and the books is left of the time before. */
async function start(path: string) {
  cleanup();
  const memory = { storage: null, warn: () => undefined };
  const stores = createAppStores(lib, memory, undefined, undefined, storage);
  await stores.library.getState().load();
  const router = createMemoryRouter(
    [
      { path: '/', element: <UnfinishedBook /> },
      { path: '/book/new', element: <NewBookScreen /> },
      { path: '/book/:id', Component: () => <p data-testid="book-page">{useParams().id}</p> },
      { path: '/book/:id/edit', element: <EditBookScreen /> },
    ],
    { initialEntries: [...new Set(['/', path])] },
  );
  stores.unfinished.getState().start();
  render(
    <StrictMode>
      <SnackbarProvider>
        <ShortcutsProvider isMac={false}>
          <AppLibraryContext.Provider value={lib}>
            <AppStoresContext.Provider value={stores}>
              <RouterProvider router={router} />
            </AppStoresContext.Provider>
          </AppLibraryContext.Provider>
        </ShortcutsProvider>
      </SnackbarProvider>
    </StrictMode>,
  );
  return router;
}
const title = () => screen.findByLabelText<HTMLInputElement>('Enter the title');
const type = async (text: string) => fireEvent.change(await title(), { target: { value: text } });
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const banner = () => screen.queryByTestId('unfinished-book');
const leave = () => click('to another site');
const isStored = (text: string) =>
  waitFor(() => expect(storage.form?.book.title).toBe(text), { timeout: 500 });

describe('an open form', () => {
  it('is written at once when the page is hidden or another site is opened', async () => {
    await start('/book/new');
    await type('Hidden');
    expect(storage.stored).toBeNull();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    fireEvent(document, new Event('visibilitychange'));
    await isStored('Hidden');
    vi.restoreAllMocks();
    await type('Left');
    await leave();
    await isStored('Left');
  });

  it('leaves nothing behind when it is saved or discarded', async () => {
    const router = await start('/book/new');
    await type('Discarded');
    await leave();
    await isStored('Discarded');
    await act(() => router.navigate('/'));
    await click('Discard');
    await waitFor(() => expect(storage.stored).toBeNull());

    await start('/book/1/edit');
    await type('Saved');
    await leave();
    await isStored('Saved');
    fireEvent.click(screen.getByTestId('save-button'));
    await waitFor(() => expect(storage.stored).toBeNull());
    expect((await new Repository(lib).getBook(1))!.title).toBe('Saved');
  });

  it('stays when the question before leaving is answered with "Keep editing"', async () => {
    const router = await start('/book/new');
    await type('Kept');
    await leave();
    await act(() => router.navigate('/'));
    await click('Keep editing');
    await isStored('Kept');
  });
});

describe('at the next start', () => {
  const before = async (path = '/book/new') => {
    await start(path);
    await type('Before');
    await leave();
    await isStored('Before');
  };

  it('Continue opens the form once: Forward after discarding it opens an empty one', async () => {
    await before();
    const router = await start('/');
    await click('Continue');
    await waitFor(async () => expect((await title()).value).toBe('Before'));
    expect(document.activeElement).toBe(await title());
    await act(() => router.navigate(-1));
    await click('Discard');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await waitFor(() => expect(storage.stored).toBeNull());
    expect(banner()).toBeNull();
    await act(() => router.navigate(1));
    expect((await title()).value).toBe('');
  });

  it('the form at the same address offers it, and a clean one gives way without a question', async () => {
    await before('/book/1/edit');
    const router = await start('/book/1/edit');
    expect((await title()).value).toBe('On the shelf');
    await click('Continue');
    await waitFor(async () => expect((await title()).value).toBe('Before'));
    expect(router.state.location.pathname).toBe('/book/1/edit');
    expect(banner()).toBeNull();
  });

  it('is offered as well where the book is not found any more', async () => {
    await before('/book/1/edit');
    await new Repository(lib).deleteBook(1);
    await start('/book/1/edit');
    await screen.findByTestId('book-not-found');
    await click('Continue');
    await screen.findByText(/This book has been deleted/);
    expect((await title()).value).toBe('Before');
  });

  it('Discard says so and moves the focus to the form', async () => {
    await before();
    await start('/book/new');
    await click('Discard');
    expect(banner()).toBeNull();
    expect(document.activeElement).toBe(await title());
    await waitFor(() => expect(storage.stored).toBeNull());
    await click('Undo');
    expect(banner()).not.toBeNull();
    await isStored('Before');
  });
});

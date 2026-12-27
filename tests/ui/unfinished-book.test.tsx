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
import { EditBookScreen, NewBookScreen } from '../../src/ui/add-book-screen/add-book-screen';
import { HomeScreen } from '../../src/ui/home-screen/home-screen';
import { MemoryFormStorage } from '../helpers/form-storage';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

vi.mock('../../src/ui/add-book-screen/widgets/cover-view-edit', () => ({
  CoverViewEdit: ({ onLeaving }: { onLeaving: () => void }) => (
    <button onClick={onLeaving}>to another site</button>
  ),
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
async function start(path: string, { waits = true } = {}) {
  cleanup();
  const memory = { storage: null, warn: () => undefined };
  const stores = createAppStores(lib, memory, undefined, undefined, storage);
  await stores.library.getState().load();
  const router = createMemoryRouter(
    [
      { path: '/', element: <HomeScreen /> },
      { path: '/book/new', element: <NewBookScreen /> },
      { path: '/book/:id', Component: () => <p data-testid="book-page">{useParams().id}</p> },
      { path: '/book/:id/edit', element: <EditBookScreen /> },
    ],
    { initialEntries: [...new Set(['/', path])] },
  );
  stores.unfinished.getState().start();
  // As a rule the answer is there before the first page is drawn.
  if (waits) await stores.unfinished.getState().looked;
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
    await screen.findByTestId('book-count');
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

  describe('when the storage is slow', () => {
    /** Holds the answer back until it is let go. */
    function slowly() {
      const read = storage.read;
      let answer!: () => void;
      const held = new Promise<void>((resolve) => (answer = resolve));
      storage.read = () => held.then(read);
      return answer;
    }
    const message = () => screen.findByText(/^You didn't finish entering a book\. /);

    it('the books are there without it, and a late offer is a message that moves nothing', async () => {
      await before();
      const answer = slowly();
      await start('/', { waits: false });
      await screen.findByTestId('book-count');
      expect(screen.queryByRole('alert')).toBeNull();
      await act(async () => {
        answer();
        await Promise.resolve();
      });
      expect((await message()).textContent).toContain('Not saved yet: Before');
      expect(banner()).toBeNull();

      await click('Discard');
      await waitFor(() => expect(storage.stored).toBeNull());
      await click('Undo');
      await message();
      await isStored('Before');
      expect(banner()).toBeNull();
      await click('Continue');
      await waitFor(async () => expect((await title()).value).toBe('Before'));
      await waitFor(() => expect(screen.queryByText(/didn't finish/)).toBeNull());
    });

    it('so is the form, and it asks before what was typed gives way', async () => {
      await before();
      const answer = slowly();
      const router = await start('/book/new', { waits: false });
      await type('After');
      answer();
      await message();
      await click('Continue');
      await click('Keep editing');
      expect((await title()).value).toBe('After');
      expect(banner()).not.toBeNull(); // still a way to continue

      // The message goes with its page; the next one has the banner from the start.
      await act(() => router.navigate('/'));
      await click('Discard');
      await screen.findByTestId('unfinished-book');
      await waitFor(() => expect(screen.queryByText(/entering a book\. /)).toBeNull());
    });
  });
});

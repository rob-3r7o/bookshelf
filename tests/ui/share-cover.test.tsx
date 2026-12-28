// "Which book is this cover for?" on its page and over an open window, and what becomes of an
// unfinished book there (plans/phase-11.md decision 9). The service worker, real storage, real windows
// and the real crop editor: e2e/phase-11/share-picture.spec.ts.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createThemeBloc } from '../../src/logic/bloc/theme-bloc/theme-bloc';
import { offerPicture } from '../../src/logic/shared-cover/hand-over';
import type { BookInit } from '../../src/model/book';
import { Repository } from '../../src/resources/repository';
import { asked, inTempStore } from '../../src/resources/temp-store';
import { appRoutes } from '../../src/ui/app-shell/app-routes';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { DatabaseGate } from '../../src/ui/app-shell/database-gate';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { ThemeStoreContext } from '../../src/ui/theme-context';
import { MemoryFormStorage } from '../helpers/form-storage';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { MemoryIndexedDB } from '../helpers/memory-idb';
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

// Loaded first, so that no test waits for a cold import.
await import('../../src/ui/add-book-screen/add-book-screen');
await import('../../src/ui/add-book-screen/crop-dialog');
await import('../../src/ui/share-cover-screen/share-cover-dialog');
await import('../../src/ui/share-cover-screen/share-cover-screen');
await import('../../src/ui/share-cover-screen/shared-elsewhere');
await import('../../src/ui/app-shell/shared-pictures');

// jsdom cannot draw: the editor's canvas side and the blurhash are doubles.
const crop = vi.hoisted(() => ({
  decodeImage: vi.fn(),
  renderPreviewUrl: vi.fn(),
  renderCropToJpeg: vi.fn(),
}));
vi.mock('../../src/ui/add-book-screen/crop-render', () => crop);
vi.mock('../../src/core/helpers/blur-hash-encode', () => ({
  encodeBlurHash: () => Promise.resolve('LKO2?U%2Tw=w]~RBVZRi};RPxuwH'),
}));
const database = vi.hoisted(() => ({ openDatabase: vi.fn() }));
vi.mock('../../src/database/open-database', () => database);

const JPEG = new Uint8Array([9, 8, 7]);
let idb: MemoryIndexedDB;
let lib: TestLibrary;
let storage: MemoryFormStorage;
beforeEach(async () => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
  URL.createObjectURL = () => 'blob:test';
  URL.revokeObjectURL = () => undefined;
  idb = new MemoryIndexedDB();
  vi.stubGlobal('indexedDB', idb);
  crop.decodeImage.mockImplementation(() =>
    Promise.resolve({ source: {}, width: 400, height: 600, close: () => undefined }),
  );
  crop.renderPreviewUrl.mockResolvedValue('blob:preview');
  crop.renderCropToJpeg.mockResolvedValue(JPEG);
  lib = await memoryLibrary();
  storage = new MemoryFormStorage();
});
afterEach(async () => {
  cleanup();
  // Another version closes the connection that temp-store.ts keeps.
  const opening = indexedDB.open('bookshelf-temp', 99);
  await new Promise((resolve) => (opening.onsuccess = resolve));
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const share = (token: string, receivedAt = Date.now()) =>
  inTempStore('shared', 'readwrite', (store) =>
    asked(store.put({ token, receivedAt, blob: new Blob([token], { type: 'image/png' }) })),
  );
const kept = () =>
  (idb.records('bookshelf-temp', 'shared') as { token: string }[]).map(({ token }) => token);

const add = async (...books: Partial<BookInit>[]) => {
  const repo = new Repository(lib);
  for (const book of books) {
    const id = await repo.insertBook(makeBook(0, { ...book, id: null, hasCover: false }));
    if (book.hasCover) await repo.saveCovers(new Map([[id, { bytes: JPEG, blurHash: null }]]));
  }
};

/** The app starts with this address; what was stored before is still there. */
async function start(path: string) {
  cleanup();
  const memory = { storage: null, warn: () => undefined };
  const stores = createAppStores(lib, memory, undefined, undefined, storage);
  stores.welcome.getState().dismiss();
  stores.library.getState().start();
  await stores.library.getState().load();
  stores.unfinished.getState().start();
  const router = createMemoryRouter(appRoutes, { initialEntries: ['/', path], initialIndex: 1 });
  render(
    <StrictMode>
      <SnackbarProvider>
        <ShortcutsProvider isMac={false}>
          <AppLibraryContext.Provider value={lib}>
            <AppStoresContext.Provider value={stores}>
              <ThemeStoreContext.Provider value={createThemeBloc(memory)}>
                <RouterProvider router={router} />
              </ThemeStoreContext.Provider>
            </AppStoresContext.Provider>
          </AppLibraryContext.Provider>
        </ShortcutsProvider>
      </SnackbarProvider>
    </StrictMode>,
  );
  return { router, stores };
}
const choice = () => screen.findByTestId('share-cover-choice');
const click = async (testId: string) => fireEvent.click(await screen.findByTestId(testId));
const title = () => screen.findByLabelText<HTMLInputElement>('Enter the title');
const type = async (text: string) => fireEvent.change(await title(), { target: { value: text } });
const picture = async () => {
  await screen.findByTestId('crop-dialog');
  return (crop.decodeImage.mock.lastCall![0] as Blob).text();
};
const apply = async () => {
  const button = await screen.findByTestId('crop-apply');
  await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'));
  fireEvent.click(button);
  await screen.findByTestId('cover-image');
};
const rows = (testId: string) =>
  within(screen.getByTestId('share-cover-choice'))
    .queryAllByTestId(testId)
    .map((row) => row.textContent);
const isStored = (text: string) =>
  waitFor(() => expect(storage.form?.book.title).toBe(text), { timeout: 3000 });

/** An app that was closed with this new book half entered. */
async function closedWith(text: string) {
  await start('/book/new');
  await type(text);
  await isStored(text);
}

describe('the page', () => {
  it('names the unfinished book first, then books without a cover, the search, a new book', async () => {
    await add({ title: 'Older' }, { title: 'With one', hasCover: true }, { title: 'Newer' });
    await closedWith('Half a Title');
    await share('a');
    await start('/add/share-cover?token=a');
    const page = await choice();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Shared picture');
    expect(within(page).getByRole('heading', { level: 2 }).textContent).toBe(
      'Which book is this cover for?',
    );
    const order = ['share-cover-unfinished', 'share-cover-book', 'share-cover-search'];
    const places = [...order, 'share-cover-new'].map((id) => within(page).getAllByTestId(id)[0]!);
    for (const [i, place] of places.slice(1).entries())
      expect(
        places[i]!.compareDocumentPosition(place) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    expect(rows('share-cover-unfinished')[0]).toContain('Half a Title');
    const [first, second, ...others] = rows('share-cover-book');
    expect([first, second].map((row) => row?.replace(/Author.*/, ''))).toEqual(['Newer', 'Older']);
    expect(others).toEqual([]);
    // The message about the unfinished book would say the same again.
    expect(screen.queryByText("You didn't finish entering a book")).toBeNull();
  });

  it('goes on with the unfinished book: its text and the picture', async () => {
    await closedWith('Half a Title');
    await share('a');
    const { router } = await start('/add/share-cover?token=a');
    await click('share-cover-unfinished');
    expect(await picture()).toBe('a');
    expect(router.state.location.pathname).toBe('/book/new');
    await apply();
    expect((await title()).value).toBe('Half a Title');
    await waitFor(() => expect(kept()).toEqual([]));
    await waitFor(() => expect(storage.form?.cover.kind).toBe('set'), { timeout: 3000 });
    // Nothing is asked again after a reload, and Back does not lead to the share.
    expect(router.state.location.state).not.toHaveProperty('sharedCover');
    expect(router.state.location.state).toHaveProperty('continued');
    fireEvent.click(screen.getByTestId('cancel-button'));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('finds any book, also one with a cover, and opens its form', async () => {
    await add({ title: 'Paper Harbour', hasCover: true }, { title: 'The Slow Kettle' });
    await share('a');
    const { router } = await start('/add/share-cover?token=a');
    await choice();
    fireEvent.change(screen.getByTestId('share-cover-search'), { target: { value: 'harb' } });
    expect((await screen.findByText('1 books')).getAttribute('role')).toBe('status');
    fireEvent.click(await screen.findByText('Paper Harbour'));
    expect(await picture()).toBe('a');
    expect(router.state.location.pathname).toBe('/book/1/edit');
    // Refused in the editor: gone, and the form is as it was.
    fireEvent.click(
      within(screen.getByTestId('crop-dialog')).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => expect(kept()).toEqual([]));
    await waitFor(() => expect(router.state.location.state).not.toHaveProperty('sharedCover'));
    expect(screen.queryByTestId('unsaved-title')).toBeNull();
    expect((await title()).value).toBe('Paper Harbour');
  });

  it('shows five books at first, and the focus goes to the sixth', async () => {
    await add(...Array.from({ length: 8 }, (_, i) => ({ title: `Book ${i}` })));
    await share('a');
    await start('/add/share-cover?token=a');
    await choice();
    expect(rows('share-cover-book')).toHaveLength(5);
    await click('share-cover-more');
    expect(rows('share-cover-book')).toHaveLength(8);
    expect(document.activeElement).toBe(screen.getAllByTestId('share-cover-book')[5]);
    expect(screen.queryByTestId('share-cover-more')).toBeNull();
  });

  it('forgets the picture on Cancel', async () => {
    await share('a');
    const { router } = await start('/add/share-cover?token=a');
    await click('share-cover-cancel');
    await waitFor(() => expect(kept()).toEqual([]));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it.each([
    ['token=other', /not here any more/],
    ['', /not here any more/],
    ['error=size', /15 MB/],
    ['error=storage', /could not keep this picture/],
    ['error=missed', /did not arrive/],
  ])('says in plain words why there is nothing: ?%s', async (query, text) => {
    await share('a');
    await start(`/add/share-cover?${query}`);
    expect((await screen.findByTestId('share-cover-problem')).textContent).toMatch(text);
    expect(screen.queryByTestId('shared-picture')).toBeNull();
    expect(kept()).toEqual(['a']);
  });

  it('is where a share ends that no service worker took; words go on to the search', async () => {
    const { router } = await start('/add/search#shared');
    expect((await screen.findByTestId('share-cover-problem')).textContent).toMatch(/not arrive/);
    await act(() => router.navigate('/add/search?title=A%20Garden#shared'));
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    expect(router.state.location.pathname).toBe('/add/search');
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('A Garden');
  });
});

describe('an unfinished book, when the picture is for another one', () => {
  it('is kept beside that one: the next start offers both, the newest first, then the other', async () => {
    await add({ title: 'The Slow Kettle' });
    await closedWith('Half a Title');
    await share('a');
    await start('/add/share-cover?token=a');
    await click('share-cover-book');
    await picture();
    await apply();
    await type('The Slow Kettle, second edition');
    await isStored('The Slow Kettle, second edition');
    expect(storage.titles).toEqual(['Half a Title', 'The Slow Kettle, second edition']);
    await waitFor(() => expect(kept()).toEqual([]));

    await share('b');
    await start('/add/share-cover?token=b');
    await choice();
    expect(rows('share-cover-unfinished').map((row) => row.split('The book')[0])).toEqual([
      'The Slow Kettle, second edition',
      'Half a Title',
    ]);
    await start('/');
    await screen.findByText(/Not saved yet: The Slow Kettle, second edition/);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await screen.findByTestId('cover-image');
    expect((await title()).value).toBe('The Slow Kettle, second edition');
    expect((await screen.findByTestId('unfinished-book')).textContent).toContain('Half a Title');
    fireEvent.click(screen.getByTestId('save-button'));
    await waitFor(() => expect(storage.titles).toEqual(['Half a Title']));
  });
});

describe('the picture is deleted', () => {
  async function applied() {
    await add({ title: 'The Slow Kettle' });
    await share('a');
    const { router } = await start('/add/share-cover?token=a');
    await click('share-cover-book');
    await picture();
    await apply();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    return router;
  }

  it('once the form is on the disk with it, not before', async () => {
    let write!: () => void;
    storage.beforeWrite = () => new Promise<void>((resolve) => (write = resolve));
    const router = await applied();
    expect(storage.all).toEqual([]);
    expect(kept()).toEqual(['a']);
    expect(router.state.location.state).toHaveProperty('sharedCover', 'a'); // for a reload
    write();
    await waitFor(() => expect(kept()).toEqual([]));
    expect(storage.form?.cover.kind).toBe('set');
    expect(router.state.location.state).not.toHaveProperty('sharedCover');
  });

  it('or when the book was saved, if the form could not be kept', async () => {
    vi.spyOn(console, 'warn').mockReturnValue();
    storage.beforeWrite = () => {
      throw new Error('full');
    };
    await applied();
    expect(kept()).toEqual(['a']);
    fireEvent.click(screen.getByTestId('save-button'));
    await waitFor(() => expect(kept()).toEqual([]));
    expect((await new Repository(lib).getBook(1))!.hasCover).toBe(true);
  });
});

describe('a picture shared while this window has the library', () => {
  const offered = async (token: string) => {
    await share(token);
    let taken: boolean | undefined;
    await act(async () => void (taken = await offerPicture(token)));
    return taken;
  };
  const dialog = () => screen.findByTestId('share-cover-dialog');

  it('is taken over; the form that is open keeps its text and gets the picture', async () => {
    await add({ title: 'The Slow Kettle' });
    const { router } = await start('/book/new');
    await type('Typed before');
    expect(await offered('a')).toBe(true);
    const question = await dialog();
    await choice();
    expect(rows('share-cover-open-form')[0]).toContain('Typed before');
    expect(within(question).queryByTestId('share-cover-new')).toBeNull();
    await click('share-cover-open-form');
    expect(await picture()).toBe('a');
    await waitFor(() => expect(screen.queryByTestId('share-cover-dialog')).toBeNull());
    await apply();
    expect((await title()).value).toBe('Typed before');
    expect(router.state.location.pathname).toBe('/book/new');
    await waitFor(() => expect(kept()).toEqual([]));
  });

  it('for another book asks before the open form is left, and comes back to the question', async () => {
    await add({ title: 'The Slow Kettle' });
    const { router } = await start('/book/new');
    await type('Typed before');
    await offered('a');
    await dialog();
    await click('share-cover-book');
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByText('Discard changes?')).toBeNull());
    expect((await title()).value).toBe('Typed before');
    await click('share-cover-book');
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(await picture()).toBe('a');
    expect(router.state.location.pathname).toBe('/book/1/edit');
    expect((await title()).value).toBe('The Slow Kettle');
    await waitFor(() => expect(screen.queryByTestId('share-cover-dialog')).toBeNull());
  });

  it('a form that was continued is still the same form afterwards', async () => {
    await closedWith('Half a Title');
    await start('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await type('Half a Title, and more');
    await offered('a');
    await dialog();
    await click('share-cover-open-form');
    await picture();
    await apply();
    expect((await title()).value).toBe('Half a Title, and more');
  });

  it('two of them: the newest first, then the one before; Escape refuses one', async () => {
    await start('/statistics');
    await offered('a');
    await offered('b');
    await offered('b'); // tried again in the other window
    const question = await dialog();
    await choice();
    fireEvent.keyDown(question, { key: 'Escape' });
    await waitFor(() => expect(kept()).toEqual(['a']));
    await choice();
    await click('share-cover-cancel');
    await waitFor(() => expect(screen.queryByTestId('share-cover-dialog')).toBeNull());
    expect(kept()).toEqual([]);
  });
});

describe('a second picture, while the first is being cropped', () => {
  const isOpen = (id: string) => screen.queryByTestId(id) !== null;
  /** The editor's Apply takes as long as it takes. */
  function slowApply() {
    let finish!: () => void;
    crop.renderCropToJpeg.mockReturnValue(new Promise((resolve) => (finish = () => resolve(JPEG))));
    return () => act(async () => void (await Promise.resolve(finish())));
  }
  async function cropping() {
    await start('/statistics');
    await share('a');
    await act(async () => void (await offerPicture('a')));
    await click('share-cover-new');
    expect(await picture()).toBe('a');
    await share('b');
    await act(async () => void (await offerPicture('b')));
  }

  it('is asked about when that one was refused, and stays when it is', async () => {
    await cropping();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(isOpen('share-cover-dialog')).toBe(false);
    expect(await picture()).toBe('a');
    fireEvent.click(
      within(screen.getByTestId('crop-dialog')).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => expect(kept()).toEqual(['b']));
    await click('share-cover-open-form');
    expect(await picture()).toBe('b');
  });

  it('is asked about when Apply has ended, and does not go with the first', async () => {
    const finish = slowApply();
    await cropping();
    const button = await screen.findByTestId('crop-apply');
    await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'));
    fireEvent.click(button);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(isOpen('share-cover-dialog')).toBe(false);
    await finish();
    await screen.findByTestId('cover-image');
    await waitFor(() => expect(kept()).toEqual(['b']));
    await click('share-cover-open-form');
    expect(await picture()).toBe('b');
  });

  it('that has come to the same form already waits there, and only the first one ends', async () => {
    const finish = slowApply();
    await share('a');
    const { router } = await start('/add/share-cover?token=a');
    await click('share-cover-new');
    expect(await picture()).toBe('a');
    const button = await screen.findByTestId('crop-apply');
    await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'));
    fireEvent.click(button);
    await share('b');
    await act(() => router.navigate('/book/new', { replace: true, state: { sharedCover: 'b' } }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(await picture()).toBe('a');
    await finish();
    await waitFor(async () => expect(await picture()).toBe('b'));
    await waitFor(() => expect(kept()).toEqual(['b']));
    expect(storage.form?.cover.kind).toBe('set');
    expect(router.state.location.state).toEqual({ sharedCover: 'b' });
  });
});

describe('the window that has no library', () => {
  const gate = async (path: string) => {
    const { DbInUseError } = await import('../../src/database/db-client');
    database.openDatabase.mockRejectedValue(new DbInUseError());
    window.history.replaceState(null, '', path);
    render(<DatabaseGate>the app</DatabaseGate>);
  };
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('says where to go on once the other one has the picture', async () => {
    await share('a');
    await start('/statistics');
    await gate('/add/share-cover?token=a');
    expect((await screen.findByTestId('shared-elsewhere')).textContent).toMatch(/other window/);
    expect(screen.queryByText('the app')).toBeNull();
    // Both windows are in this one document, and the question hides what is behind it.
    fireEvent.click(screen.getByText('Try again'));
    await waitFor(() => expect(screen.queryByTestId('shared-elsewhere')).toBeNull());
    await screen.findByTestId('shared-elsewhere');
    expect(database.openDatabase).toHaveBeenCalledTimes(2);
  });

  it('says what it always does when nobody answers, and what went wrong in any case', async () => {
    await gate('/add/share-cover?token=a');
    expect(await screen.findByTestId('db-in-use', undefined, { timeout: 2000 })).toBeTruthy();
    cleanup();
    await gate('/add/share-cover?error=size');
    expect((await screen.findByTestId('share-cover-problem')).textContent).toMatch(/too big/);
  });
});

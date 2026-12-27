// P11-2: "Search online for the cover" in the book form: the notice before anything is asked, the
// search field, the grid with what it says about failures, choosing (the form downloads and shows
// it), "Paste cover", a pasted or dropped picture and the web search link. Real in-memory library
// and book form; the search store, the cover jobs and the clipboard are made up here (their own
// tests are tests/logic/covers/).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { CoverJobAnswer } from '../../src/logic/covers/cover-job';
import {
  SHOPS,
  TEXT_SOURCES,
  type ClipboardCover,
  type CoverHit,
  type CoverSearchOptions,
  type CoverSearchState,
  type CoverSource,
  type SourceState,
} from '../../src/logic/covers/types';
import { Repository } from '../../src/resources/repository';
import { EditBookScreen, NewBookScreen } from '../../src/ui/add-book-screen/add-book-screen';
import CoverSearchDialog from '../../src/ui/add-book-screen/cover-search-dialog';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
  type AppStores,
} from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { memoryLibrary } from '../helpers/library';
import { setViewportWidth } from './helpers/viewport';

const made = vi.hoisted(() => ({
  create: vi.fn(),
  job: vi.fn(),
  clipboard: vi.fn(),
}));
vi.mock('../../src/logic/covers/cover-search-store', () => ({
  createCoverSearchStore: made.create,
}));
vi.mock('../../src/logic/covers/cover-job', () => ({ coverJobFor: made.job }));
vi.mock('../../src/logic/covers/clipboard-cover', () => ({ readClipboardCover: made.clipboard }));
const crop = vi.hoisted(() => ({
  decodeImage: vi.fn(),
  renderPreviewUrl: vi.fn(),
  renderCropToJpeg: vi.fn(),
}));
vi.mock('../../src/ui/add-book-screen/crop-render', () => crop);
vi.mock('../../src/core/helpers/blur-hash-encode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/core/helpers/blur-hash-encode')>()),
  encodeBlurHash: () => Promise.resolve('LKO2?U%2Tw=w]~RBVZRi};RPxuwH'),
}));
vi.mock('../../src/logic/open-library/prepare-cover', () => ({
  prepareDownloadedCover: (cover: { bytes: Uint8Array }) =>
    Promise.resolve({ bytes: cover.bytes, blurHash: 'L6PZfSi_.AyE_3t7t7R**0o#DgR4' }),
}));

interface Made {
  options: CoverSearchOptions;
  store: StoreApi<CoverSearchState>;
  searches: string[];
  retries: number;
  closed: boolean;
}
let stores: Made[] = [];
/** The store of the dialog that is open. */
const current = () => stores.at(-1)!;

const allSources = (state: SourceState): Record<CoverSource, SourceState> =>
  Object.fromEntries([...SHOPS, ...TEXT_SOURCES].map((s) => [s, state])) as Record<
    CoverSource,
    SourceState
  >;

function makeStore(options: CoverSearchOptions): StoreApi<CoverSearchState> {
  const record: Made = {
    options,
    searches: [],
    retries: 0,
    closed: false,
    store: createStore<CoverSearchState>((set) => ({
      query: null,
      sources: allSources('idle'),
      hits: [],
      searching: false,
      failure: null,
      search: (words) => {
        record.searches.push(words);
        set({ query: words, sources: allSources('loading'), searching: true, failure: null });
      },
      retry: () => {
        record.retries++;
        set({ sources: allSources('loading'), searching: true, failure: null });
      },
      close: () => {
        record.closed = true;
      },
    })),
  };
  stores.push(record);
  return record.store;
}

const shopHit = (source: 'amazon' | 'penguin' = 'amazon'): CoverHit => ({
  kind: 'shop',
  key: source,
  source,
  cover: { bytes: new Uint8Array([1, 2, 3]), contentType: 'image/jpeg', width: 300, height: 450 },
});
const textHit = (n: number, source: 'apple' | 'openlibrary' = 'apple'): CoverHit => ({
  kind: 'text',
  key: `${source}-${n}`,
  source,
  title: `Title ${n}`,
  author: `Author ${n}`,
  target: { coverId: n },
  thumb: `https://covers.openlibrary.org/b/id/${n}-M.jpg`,
});

/** The answers arrive: `failed` sources failed, the others are done. */
function answer(hits: CoverHit[], failed: CoverSource[] = [], done = true) {
  const sources = allSources(done ? 'done' : 'loading');
  for (const source of failed) sources[source] = 'failed';
  act(() => {
    current().store.setState({
      hits,
      sources,
      searching: !done,
      failure:
        done && hits.length === 0 && failed.length === Object.keys(sources).length
          ? { kind: 'error', reason: 'network', offline: false }
          : null,
    });
  });
}

let onLine = true;
beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
  localStorage.clear();
  stores = [];
  made.create.mockReset();
  made.create.mockImplementation(makeStore);
  made.job.mockReset();
  made.clipboard.mockReset();
  let n = 0;
  URL.createObjectURL = () => `blob:test-${n++}`;
  URL.revokeObjectURL = () => undefined;
  onLine = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => onLine);
  crop.decodeImage.mockReset();
  crop.decodeImage.mockResolvedValue({
    source: {},
    width: 400,
    height: 600,
    close: () => undefined,
  });
  crop.renderPreviewUrl.mockReset();
  crop.renderPreviewUrl.mockResolvedValue('blob:preview');
  crop.renderCropToJpeg.mockReset();
  crop.renderCropToJpeg.mockResolvedValue(new Uint8Array([9, 8, 7]));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function BookPage() {
  return <p data-testid="book-page">{useParams().id}</p>;
}

async function appStores() {
  const lib = await memoryLibrary();
  const app: AppStores = createAppStores(lib, { warn: () => undefined });
  app.library.getState().start();
  await app.library.getState().load();
  return { lib, app, repo: new Repository(lib) };
}

async function setup() {
  const { lib, app, repo } = await appStores();
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>home</p> },
      { path: '/book/new', element: <NewBookScreen /> },
      { path: '/book/:id', element: <BookPage /> },
      { path: '/book/:id/edit', element: <EditBookScreen /> },
    ],
    { initialEntries: ['/', '/book/new'], initialIndex: 1 },
  );
  render(
    <SnackbarProvider>
      <ShortcutsProvider isMac={false}>
        <AppLibraryContext.Provider value={lib}>
          <AppStoresContext.Provider value={app}>
            <RouterProvider router={router} />
          </AppStoresContext.Provider>
        </AppLibraryContext.Provider>
      </ShortcutsProvider>
    </SnackbarProvider>,
  );
  await screen.findByTestId('book-form');
  return { repo, app };
}

const typeBook = (title = 'Dune', author = 'Herbert') => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Enter the title' }), {
    target: { value: title },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Enter the author' }), {
    target: { value: author },
  });
};
const openSearch = async (button: 'cover-add' | 'cover-change' = 'cover-add') => {
  screen.getByTestId(button).focus();
  fireEvent.click(screen.getByTestId(button));
  fireEvent.click(await screen.findByTestId('cover-option-search'));
  return screen.findByRole('dialog', { name: 'Search online for the cover' });
};
const agree = (name = "I'm okay with that") =>
  fireEvent.click(screen.getByRole('button', { name }));
/** Past the notice, with the first search under way. */
async function openAndAgree() {
  const dialog = await openSearch();
  agree();
  await waitFor(() => expect(current().searches).toHaveLength(1));
  return dialog;
}
const field = () =>
  screen.getByRole<HTMLInputElement>('searchbox', { name: 'Title, author or ISBN' });
const cards = () => screen.queryAllByTestId('cover-hit');
const status = () => screen.getByTestId('cover-search-status').textContent;
const gone = () => waitFor(() => expect(screen.queryByTestId('cover-search')).toBeNull());
const found = (bytes: number[]): CoverJobAnswer => ({
  kind: 'found',
  cover: { bytes: new Uint8Array(bytes), contentType: 'image/jpeg', width: 400, height: 600 },
});
const picture = () => new File([new Uint8Array([1, 2])], 'c.png', { type: 'image/png' });
const fileData = (file: File) => ({ files: [file], types: ['Files'] });

describe('the notice', () => {
  it('asks nothing before the reader has agreed, and "Take me back" leaves', async () => {
    await setup();
    typeBook();
    await openSearch();
    const notice = screen.getByTestId('cover-search-notice');
    for (const name of ['Amazon', 'Apple', 'Penguin Random House', 'Casa del Libro']) {
      expect(notice.textContent).toContain(name);
    }
    expect(notice.textContent).toContain('IP address');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByTestId('cover-search-web')).toBeNull();
    expect(current().searches).toEqual([]);
    agree('Take me back');
    await gone();
    expect(current().searches).toEqual([]);
    expect(document.activeElement).toBe(screen.getByTestId('cover-add'));
  });

  it('"I\'m okay with that" searches at once and asks again the next time', async () => {
    await setup();
    typeBook();
    await openAndAgree();
    expect(current().searches).toEqual(['Dune Herbert']);
    fireEvent.click(screen.getByTestId('cover-search-close'));
    await gone();
    expect(current().closed).toBe(true);
    await openSearch();
    expect(screen.getByTestId('cover-search-notice')).toBeTruthy();
  });

  it('"don\'t show this again" is remembered on the device', async () => {
    await setup();
    typeBook();
    await openSearch();
    agree("I'm okay with that and don't show this again");
    await waitFor(() => expect(current().searches).toHaveLength(1));
    fireEvent.click(screen.getByTestId('cover-search-close'));
    await gone();
    cleanup();
    await setup(); // as after a new start
    typeBook();
    await openSearch();
    expect(screen.queryByTestId('cover-search-notice')).toBeNull();
    await waitFor(() => expect(current().searches).toEqual(['Dune Herbert']));
  });

  it('a picture pasted or dropped on it does nothing', async () => {
    await setup();
    const dialog = await openSearch();
    fireEvent.paste(dialog, { clipboardData: fileData(picture()) });
    expect(fireEvent.drop(dialog, { dataTransfer: fileData(picture()) })).toBe(false);
    expect(screen.queryByTestId('crop-dialog')).toBeNull();
    expect(screen.getByTestId('cover-search')).toBeTruthy();
  });
});

describe('the search', () => {
  it("is for the book's ISBN, title and author, and only on submit", async () => {
    await setup();
    typeBook();
    fireEvent.change(screen.getByTestId('field-isbn').querySelector('input')!, {
      target: { value: '9780441172719' },
    });
    await openAndAgree();
    expect(current().options).toMatchObject({ isbn: '9780441172719' });
    expect(field().value).toBe('Dune Herbert');
    expect(field().maxLength).toBe(256);
    for (const value of ['D', 'Du', 'Dune Messiah'])
      fireEvent.change(field(), { target: { value } });
    expect(current().searches).toEqual(['Dune Herbert']);
    fireEvent.submit(field());
    fireEvent.change(field(), { target: { value: '  Emma  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(current().searches).toEqual(['Dune Herbert', 'Dune Messiah', 'Emma']);
  });

  it('says it is searching, then once how many covers it found, each with where from', async () => {
    await setup();
    typeBook();
    await openAndAgree();
    expect(status()).toBe('Searching for covers');
    answer([shopHit()], [], false);
    expect(cards()).toHaveLength(1);
    expect(status()).toBe('Searching for covers');
    answer([shopHit(), textHit(1), textHit(2, 'openlibrary')]);
    expect(status()).toBe('Covers found: 3');
    expect(cards().map((c) => c.textContent)).toEqual([
      'AmazonSame ISBN',
      'Apple BooksTitle 1Author 1',
      'Open LibraryTitle 2Author 2',
    ]);
    const thumb = cards()[1]!.querySelector('img')!;
    expect(thumb.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(thumb.getAttribute('crossorigin')).toBe('anonymous');
  });

  it('names quietly the sources that did not answer', async () => {
    await setup();
    typeBook();
    await openAndAgree();
    answer([textHit(1)], ['amazon', 'openlibrary']);
    expect(screen.getByTestId('cover-search-silent').textContent).toBe(
      'No answer from: Amazon, Open Library.',
    );
    expect(screen.queryByTestId('cover-search-error')).toBeNull();
  });

  it('shows an error with Retry only when every source failed', async () => {
    await setup();
    typeBook();
    await openAndAgree();
    answer([], [...SHOPS, ...TEXT_SOURCES]);
    const banner = screen.getByTestId('cover-search-error');
    expect(screen.queryByTestId('cover-search-empty')).toBeNull();
    expect(screen.queryByTestId('cover-search-silent')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(banner));
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    expect(current().retries).toBe(1);
    expect(screen.getByTestId('cover-search-web')).toBeTruthy();
  });

  it('says when there is nothing, and what to type when there was nothing to ask', async () => {
    await setup();
    await openSearch();
    agree();
    await waitFor(() => expect(current().searches).toEqual(['']));
    act(() => {
      current().store.setState({ sources: allSources('skipped'), searching: false });
    });
    expect(screen.getByTestId('cover-search-empty').textContent).toBe(
      'Type a title, an author or an ISBN, then press “Search”.',
    );
    fireEvent.change(field(), { target: { value: 'zzz' } });
    fireEvent.submit(field());
    answer([]);
    expect(screen.getByTestId('cover-search-empty').textContent).toBe(
      'No covers found. Try other words, or search the web below.',
    );
    expect(status()).toBe('Covers found: 0');
  });

  it('offline: says so and asks nothing, "Paste cover" stays, and searches once back', async () => {
    await setup();
    typeBook();
    onLine = false;
    await openSearch();
    agree();
    const banner = await screen.findByTestId('cover-search-offline');
    await waitFor(() => expect(document.activeElement).toBe(banner));
    fireEvent.submit(field());
    expect(current().searches).toEqual([]);
    expect(screen.getByTestId('cover-search-paste')).toBeTruthy();
    onLine = true;
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(current().searches).toEqual(['Dune Herbert']));
    expect(screen.queryByTestId('cover-search-offline')).toBeNull();
  });

  it('is full screen below 600 px and a dialog above', async () => {
    setViewportWidth(390);
    await setup();
    await openSearch();
    const full = () =>
      screen.getByTestId('cover-search').querySelector('.MuiDialog-paperFullScreen');
    expect(full()).not.toBeNull();
    cleanup();
    setViewportWidth(1440);
    await setup();
    await openSearch();
    expect(full()).toBeNull();
  });
});

describe('more covers', () => {
  const many = () => [
    shopHit(),
    ...Array.from({ length: 30 }, (_, i) => textHit(i + 1)),
    shopHit('penguin'),
  ];
  const more = () => screen.queryByRole('button', { name: 'Show more covers' });

  it("shows the shops' and 12 by words, then all, the focus on the first new one", async () => {
    await setup();
    typeBook();
    await openAndAgree();
    answer(many());
    // A shop's cover that came late is after the cards by words, and is shown all the same.
    expect(cards()).toHaveLength(14);
    expect(cards().at(-1)!.textContent).toContain('Penguin');
    expect(status()).toBe('Covers found: 32');
    fireEvent.click(more()!);
    expect(cards()).toHaveLength(32);
    expect(more()).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(cards()[13]));
    expect(cards()[13]!.textContent).toContain('Title 13');
  });

  it('a new search starts with 12 again', async () => {
    await setup();
    typeBook();
    await openAndAgree();
    answer(many());
    fireEvent.click(more()!);
    fireEvent.submit(field());
    answer(many());
    expect(cards()).toHaveLength(14);
    expect(more()).not.toBeNull();
  });
});

describe('choosing', () => {
  it('closes, downloads through the form, shows the cover and saves it', async () => {
    let finish: (v: CoverJobAnswer) => void = () => undefined;
    made.job.mockReturnValue(() => new Promise((resolve) => (finish = resolve)));
    const { repo } = await setup();
    typeBook();
    await openAndAgree();
    answer([textHit(1)]);
    await waitFor(() => expect(document.activeElement).toBe(cards()[0]));
    fireEvent.click(cards()[0]!);
    await gone();
    expect(current().closed).toBe(true);
    expect(made.job).toHaveBeenCalledWith(textHit(1));
    expect(await screen.findByTestId('cover-downloading')).toBeTruthy();
    await act(() => {
      finish(found([5, 5, 5]));
      return Promise.resolve();
    });
    expect(await screen.findByTestId('cover-image')).toBeTruthy();
    expect(screen.queryByTestId('crop-dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('cover-change')));
    fireEvent.click(screen.getByTestId('save-button'));
    await screen.findByTestId('book-page');
    expect(await repo.readCover(1)).toEqual(new Uint8Array([5, 5, 5]));
  });

  it('A then B: B stays, also when A arrives last', async () => {
    const finish: ((v: CoverJobAnswer) => void)[] = [];
    made.job.mockImplementation(
      () => () => new Promise<CoverJobAnswer>((resolve) => finish.push(resolve)),
    );
    const { repo } = await setup();
    typeBook();
    await openAndAgree();
    answer([textHit(1), textHit(2)]);
    fireEvent.click(cards()[0]!);
    await gone();
    await openSearch();
    agree();
    await waitFor(() => expect(current().searches).toHaveLength(1));
    answer([textHit(1), textHit(2)]);
    fireEvent.click(cards()[1]!);
    await gone();
    await act(() => {
      finish[1]!(found([2, 2]));
      return Promise.resolve();
    });
    await act(() => {
      finish[0]!(found([1, 1]));
      return Promise.resolve();
    });
    fireEvent.click(screen.getByTestId('save-button'));
    await screen.findByTestId('book-page');
    expect(await repo.readCover(1)).toEqual(new Uint8Array([2, 2]));
  });

  it.each([
    [
      'openlibrary',
      { kind: 'not-found' },
      'Cover not found in Open Library',
      textHit(1, 'openlibrary'),
    ],
    [
      'apple',
      { kind: 'not-found' },
      'This picture cannot be used as a cover. Please choose another one.',
      textHit(1),
    ],
    [
      'apple',
      { kind: 'failed', offline: false, reason: 'server' },
      'The cover could not be downloaded. Check your internet connection and try again.',
      textHit(1),
    ],
  ] as const)('a failed choice from %s says so (%o)', async (_source, result, message, hit) => {
    made.job.mockReturnValue(() => Promise.resolve(result));
    await setup();
    typeBook();
    await openAndAgree();
    answer([hit]);
    fireEvent.click(cards()[0]!);
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByTestId('cover-add')).toBeTruthy();
  });
});

describe('pictures from the reader', () => {
  const cropReady = () =>
    waitFor(() =>
      expect(screen.getByTestId('crop-apply').getAttribute('aria-disabled')).toBe('false'),
    );

  it('"Paste cover" opens the crop editor on the picture, the dialog closed', async () => {
    made.clipboard.mockResolvedValue({ kind: 'image', blob: picture() });
    await setup();
    await openAndAgree();
    fireEvent.click(screen.getByTestId('cover-search-paste'));
    // Called in the click itself, before anything is awaited.
    expect(made.clipboard).toHaveBeenCalledOnce();
    await gone();
    await cropReady();
    fireEvent.click(screen.getByTestId('crop-apply'));
    expect(await screen.findByTestId('cover-image')).toBeTruthy();
    expect(made.job).not.toHaveBeenCalled();
  });

  it.each([
    ['empty', 'There is no picture to paste. Copy a picture first, then press “Paste cover”.'],
    [
      'refused',
      'The browser did not let Bookshelf see what you copied. Press “Paste cover” again and allow it.',
    ],
    [
      'unsupported',
      'This browser cannot paste with this button. Save the picture on your device, then choose “Load cover from your device” in the cover options. On a computer, you can press Ctrl+V here.',
    ],
    [
      'address',
      'You copied a web address, and that website does not let Bookshelf take the picture. Copy the picture itself, not its address.',
    ],
  ] as const)('a paste that is %s has its own message', async (why, message) => {
    made.clipboard.mockResolvedValue({ kind: 'none', why });
    await setup();
    await openAndAgree();
    fireEvent.click(screen.getByTestId('cover-search-paste'));
    const problem = await screen.findByTestId('cover-search-paste-problem');
    expect(problem.textContent).toBe(message);
    expect(screen.getByTestId('cover-search')).toBeTruthy();
  });

  it('a clipboard read that answers after the dialog closed is dropped', async () => {
    let finish: (v: ClipboardCover) => void = () => undefined;
    made.clipboard.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await setup();
    await openAndAgree();
    fireEvent.click(screen.getByTestId('cover-search-paste'));
    const [{ signal }] = made.clipboard.mock.calls[0] as [{ signal: AbortSignal }];
    fireEvent.click(screen.getByTestId('cover-search-close'));
    await gone();
    expect(signal.aborted).toBe(true);
    await act(() => {
      finish({ kind: 'image', blob: picture() });
      return Promise.resolve();
    });
    expect(screen.queryByTestId('crop-dialog')).toBeNull();
    expect(screen.getByTestId('cover-add')).toBeTruthy();
  });

  it('Ctrl+V of a picture and a dropped file open the crop editor; text goes into the field', async () => {
    await setup();
    await openAndAgree();
    const text = { files: [], types: ['text/plain'] };
    expect(fireEvent.paste(field(), { clipboardData: text })).toBe(true); // not prevented
    expect(screen.getByTestId('cover-search')).toBeTruthy();
    fireEvent.paste(field(), { clipboardData: fileData(picture()) });
    await gone();
    await cropReady();
    fireEvent.click(screen.getByTestId('crop-cancel'));
    await waitFor(() => expect(screen.queryByTestId('crop-dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('cover-add')));

    await openSearch();
    agree();
    await waitFor(() => expect(screen.getByTestId('cover-search-web')).toBeTruthy());
    fireEvent.drop(screen.getByTestId('cover-search-web'), { dataTransfer: fileData(picture()) });
    await gone();
    await cropReady();
    // One editor only: the cover section under the dialog did not take the drop too.
    expect(screen.getAllByTestId('crop-dialog')).toHaveLength(1);
  });
});

describe('search the web', () => {
  it('is a link to the chosen engine with the words of the field and "book cover"', async () => {
    await setup();
    typeBook();
    await openAndAgree();
    const link = () => screen.getByTestId<HTMLAnchorElement>('cover-search-link');
    expect(link().tagName).toBe('A');
    expect(link().target).toBe('_blank');
    expect(link().rel).toBe('noopener noreferrer');
    expect(link().href).toContain('duckduckgo.com');
    expect(new URL(link().href).searchParams.get('q')).toBe('Dune Herbert book cover');
    expect(link().textContent).toBe('Search with DuckDuckGo (opens in a new tab)');

    fireEvent.change(field(), { target: { value: 'Emma' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Search engine' }), {
      target: { value: 'bing' },
    });
    expect(link().href).toContain('bing.com');
    expect(new URL(link().href).searchParams.get('q')).toBe('Emma book cover');
    fireEvent.click(screen.getByTestId('cover-search-close'));
    await gone();
    await openSearch();
    agree();
    await waitFor(() => expect(screen.getByTestId('cover-search-link')).toBeTruthy());
    expect(link().textContent).toContain('Search with Bing');
  });

  it('tells the form that the reader is leaving', async () => {
    const { app, lib } = await appStores();
    app.coverSearchPrefs.getState().setNoticeSeen(true);
    const onLeaving = vi.fn();
    render(
      <AppLibraryContext.Provider value={lib}>
        <AppStoresContext.Provider value={app}>
          <CoverSearchDialog
            isbn={null}
            title="Dune"
            author=""
            onClose={() => undefined}
            onChoose={() => undefined}
            onPicture={() => undefined}
            onLeaving={onLeaving}
          />
        </AppStoresContext.Provider>
      </AppLibraryContext.Provider>,
    );
    const link = await screen.findByTestId('cover-search-link');
    link.addEventListener('click', (event) => event.preventDefault()); // jsdom cannot open it
    fireEvent.click(link);
    expect(onLeaving).toHaveBeenCalledOnce();
  });
});

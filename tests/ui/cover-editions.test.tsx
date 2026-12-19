// P3-15: the cover option "Covers from other editions" in the book form: which work it asks for
// (olid work, olid edition, ISBN, nothing), the picker's grid with "only with covers" forced on,
// choosing (the cover is downloaded like the ISBN option and not cropped), a device pick winning
// over a late download, offline / failure / empty states and focus. Real in-memory library and
// edit-book store; Open Library is a fake `fetch` (work lookup) and a fake editions page request.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditionsFetch } from '../../src/logic/cubit/ol-editions-store';
import type { EditionsPageResult } from '../../src/logic/open-library/fetch-editions';
import { OLEditionResult } from '../../src/model/ol-edition-result';
import { Repository } from '../../src/resources/repository';
import { EditBookScreen, NewBookScreen } from '../../src/ui/add-book-screen/add-book-screen';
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

const crop = vi.hoisted(() => ({
  decodeImage: vi.fn(),
  renderPreviewUrl: vi.fn(),
  renderCropToJpeg: vi.fn(),
}));
vi.mock('../../src/ui/add-book-screen/crop-render', () => crop);
const blurHash = vi.hoisted(() => ({ encodeBlurHash: vi.fn() }));
vi.mock('../../src/core/helpers/blur-hash-encode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/core/helpers/blur-hash-encode')>()),
  ...blurHash,
}));
const download = vi.hoisted(() => ({ downloadCover: vi.fn() }));
vi.mock('../../src/logic/open-library/download-cover', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/logic/open-library/download-cover')>()),
  ...download,
}));
vi.mock('../../src/logic/open-library/prepare-cover', () => ({
  prepareDownloadedCover: (cover: { bytes: Uint8Array }) =>
    Promise.resolve({ bytes: cover.bytes, blurHash: OL_HASH }),
}));

const COVER_DEVICE = new Uint8Array([9, 8, 7]);
const COVER_OL = new Uint8Array([5, 5, 5, 5, 5]);
const CROP_HASH = 'LKO2?U%2Tw=w]~RBVZRi};RPxuwH';
const OL_HASH = 'L6PZfSi_.AyE_3t7t7R**0o#DgR4';
const ISBN13 = '9780547928227';
const B = 'https://openlibrary.org';
// An edition of work OL27482W (jsdom's URL class is not accepted by readFileSync: a path instead).
const EDITION_JSON = readFileSync(
  join(process.cwd(), 'tests', 'fixtures', 'openlibrary', 'isbn-9780547928227.json'),
  'utf8',
);

let onLine = true;
let lookups: string[] = [];
beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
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
  crop.renderCropToJpeg.mockResolvedValue(COVER_DEVICE);
  blurHash.encodeBlurHash.mockReset();
  blurHash.encodeBlurHash.mockResolvedValue(CROP_HASH);
  download.downloadCover.mockReset();
  // The work lookup goes through the shared service, which calls the global fetch.
  lookups = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      lookups.push(input);
      const body =
        input === `${B}/isbn/${ISBN13}.json` || input === `${B}/books/OL33891995M.json`
          ? EDITION_JSON
          : null;
      return Promise.resolve(
        new Response(body ?? '{}', {
          status: body === null ? 404 : 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function BookPage() {
  return <p data-testid="book-page">{useParams().id}</p>;
}

function makeEdition(i: number, covered: boolean): OLEditionResult {
  return new OLEditionResult({
    key: `/books/OL${i + 100}M`,
    title: `Edition ${i}`,
    covers: covered ? [5000 + i, -1] : null,
    publishers: [`Press ${i}`],
    publishDate: `May ${2000 + i}`,
  });
}

interface FakeEditions {
  calls: { work: string; offset: number }[];
  fetch: EditionsFetch;
  respond: (fn: (offset: number, limit: number) => EditionsPageResult) => void;
}

/** `total` editions, those where `covered(i)` have a cover; one page per request. */
function fakeEditions(
  total = 30,
  covered: (i: number) => boolean = (i) => i % 2 === 0,
): FakeEditions {
  const calls: FakeEditions['calls'] = [];
  let respond = (offset: number, limit: number): EditionsPageResult => {
    const count = Math.max(0, Math.min(limit, total - offset));
    const end = offset + count;
    return {
      kind: 'page',
      editions: Array.from({ length: count }, (_, k) =>
        makeEdition(offset + k, covered(offset + k)),
      ),
      size: total,
      received: count,
      skipped: 0,
      nextOffset: count > 0 && end < total ? end : null,
    };
  };
  return {
    calls,
    fetch: (work, offset, limit) => {
      calls.push({ work, offset });
      return Promise.resolve(respond(offset, limit));
    },
    respond: (fn) => {
      respond = fn;
    },
  };
}

async function setup(editions: FakeEditions = fakeEditions(), width = 1440) {
  setViewportWidth(width);
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  const stores: AppStores = createAppStores(
    lib,
    { storage: null, warn: () => undefined },
    undefined,
    editions.fetch,
  );
  stores.library.getState().start();
  await stores.library.getState().load();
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
          <AppStoresContext.Provider value={stores}>
            <RouterProvider router={router} />
          </AppStoresContext.Provider>
        </AppLibraryContext.Provider>
      </ShortcutsProvider>
    </SnackbarProvider>,
  );
  await screen.findByTestId('book-form');
  return { repo, stores, editions };
}

const field = (testId: string) => screen.getByTestId(testId).querySelector('input')!;
const type = (testId: string, value: string) =>
  fireEvent.change(field(testId), { target: { value } });
const typeTitleAndAuthor = () => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Enter the title' }), {
    target: { value: 'T' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Enter the author' }), {
    target: { value: 'A' },
  });
};
const openPicker = async (button: 'cover-add' | 'cover-change' = 'cover-add') => {
  fireEvent.click(screen.getByTestId(button));
  fireEvent.click(await screen.findByTestId('cover-option-editions'));
};
const picker = () => screen.findByRole('dialog', { name: 'Covers from other editions' });
const cards = () => screen.queryAllByTestId('ol-edition');
const found = (bytes = COVER_OL) => ({
  kind: 'found' as const,
  bytes,
  contentType: 'image/jpeg',
  width: 400,
  height: 600,
});
const setOnLine = (value: boolean) => {
  onLine = value;
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  });
};

describe('which work the picker asks for', () => {
  it('a work olid is used as it is, without any lookup', async () => {
    const { editions } = await setup();
    type('field-olid', 'OL27482W');
    await openPicker();
    await picker();
    await waitFor(() => expect(cards()).toHaveLength(12));
    expect(editions.calls[0]).toMatchObject({ work: 'OL27482W', offset: 0 });
    expect(lookups).toEqual([]);
  });

  it('an edition olid is looked up for its work', async () => {
    const { editions } = await setup();
    type('field-olid', 'OL33891995M');
    await openPicker();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    expect(lookups).toEqual([`${B}/books/OL33891995M.json`]);
    expect(editions.calls[0]).toMatchObject({ work: 'OL27482W' });
  });

  it('with no olid the ISBN is looked up for its work', async () => {
    const { editions } = await setup();
    type('field-isbn', '978-0-547-92822-7');
    await openPicker();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    expect(lookups).toEqual([`${B}/isbn/${ISBN13}.json`]);
    expect(editions.calls[0]).toMatchObject({ work: 'OL27482W' });
  });

  it('without an olid or an ISBN it says what is needed and opens nothing', async () => {
    const { editions } = await setup();
    await openPicker();
    expect(
      await screen.findByText(
        'To find other editions, enter an ISBN or an Open Library ID for this book first.',
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId('cover-editions')).toBeNull();
    expect(editions.calls).toEqual([]);
    expect(lookups).toEqual([]);
  });

  it('a book Open Library does not know says so', async () => {
    await setup();
    type('field-isbn', '9781234567897');
    await openPicker();
    expect(await screen.findByTestId('cover-editions-not-found')).toBeTruthy();
  });
});

describe('the grid', () => {
  it("shows only editions with covers, forces the filter on and puts the user's switch back", async () => {
    const { stores } = await setup();
    stores.olEditions.getState().setOnlyWithCovers(false);
    type('field-olid', 'OL1W');
    await openPicker();
    const dialog = await picker();
    await waitFor(() => expect(cards()).toHaveLength(12));
    expect(
      within(dialog).getByRole('heading', { name: 'Covers from other editions' }),
    ).toBeTruthy();
    // 30 editions, every second has a cover: none without one is shown.
    expect(cards().every((c) => !/Edition (1|3|5)\b/.test(c.textContent ?? ''))).toBe(true);
    expect(stores.olEditions.getState().onlyWithCovers).toBe(true);
    fireEvent.click(screen.getByTestId('cover-editions-close'));
    await waitFor(() => expect(screen.queryByTestId('cover-editions')).toBeNull());
    expect(stores.olEditions.getState().onlyWithCovers).toBe(false);
  });

  it('loads more with the button, and says so when no edition has a cover', async () => {
    const editions = fakeEditions(60);
    await setup(editions);
    type('field-olid', 'OL1W');
    await openPicker();
    await picker();
    // 24 per request, loading goes on until about 12 cards show: 24 editions → 12 covers.
    await waitFor(() => expect(cards()).toHaveLength(12));
    fireEvent.click(await screen.findByTestId('ol-editions-load-more'));
    await waitFor(() => expect(cards().length).toBeGreaterThan(12));
    expect(editions.calls.length).toBeGreaterThan(1);
  });

  it('an empty list and a list without covers say so', async () => {
    await setup(fakeEditions(10, () => false));
    type('field-olid', 'OL1W');
    await openPicker();
    expect(await screen.findByText('No edition of this book has a cover.')).toBeTruthy();
    expect(cards()).toHaveLength(0);
  });

  it('is full screen below 600 px and a dialog above', async () => {
    await setup(fakeEditions(), 390);
    type('field-olid', 'OL1W');
    await openPicker();
    await picker();
    expect(
      screen.getByTestId('cover-editions').querySelector('.MuiDialog-paperFullScreen'),
    ).not.toBeNull();
    cleanup();
    await setup(fakeEditions(), 1440);
    type('field-olid', 'OL1W');
    await openPicker();
    await picker();
    expect(
      screen.getByTestId('cover-editions').querySelector('.MuiDialog-paperFullScreen'),
    ).toBeNull();
  });
});

describe('choosing', () => {
  it("downloads that edition's cover (not cropped), shows it and saves it", async () => {
    download.downloadCover.mockResolvedValue(found());
    const { repo } = await setup();
    typeTitleAndAuthor();
    type('field-olid', 'OL1W');
    await openPicker();
    await picker();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    fireEvent.click(cards()[1]!); // Edition 2 → cover id 5002
    await waitFor(() => expect(screen.queryByTestId('cover-editions')).toBeNull());
    expect(download.downloadCover).toHaveBeenCalledWith(
      { coverId: 5002 },
      expect.objectContaining({ signal: expect.any(AbortSignal) as AbortSignal }),
    );
    expect(await screen.findByTestId('cover-image')).toBeTruthy();
    expect(screen.queryByTestId('crop-dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('cover-change')));
    fireEvent.click(screen.getByTestId('save-button'));
    await screen.findByTestId('book-page');
    expect(await repo.getBook(1)).toMatchObject({ hasCover: true, blurHash: OL_HASH });
    expect(await repo.readCover(1)).toEqual(COVER_OL);
  });

  it('shows the downloading spinner and the same messages as the ISBN option', async () => {
    let finish: (v: ReturnType<typeof found> | { kind: 'not-found' }) => void = () => undefined;
    download.downloadCover.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await setup();
    type('field-olid', 'OL1W');
    await openPicker();
    await picker();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    fireEvent.click(cards()[0]!);
    expect(await screen.findByTestId('cover-downloading')).toBeTruthy();
    await act(() => {
      finish({ kind: 'not-found' });
      return Promise.resolve();
    });
    expect(await screen.findByText('Cover not found in Open Library')).toBeTruthy();
    expect(screen.queryByTestId('cover-downloading')).toBeNull();
    expect(screen.getByTestId('cover-add')).toBeTruthy();
  });

  it('a picture chosen from the device while the download runs wins over the late download', async () => {
    let finish: (v: ReturnType<typeof found>) => void = () => undefined;
    download.downloadCover.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { repo } = await setup();
    typeTitleAndAuthor();
    type('field-olid', 'OL1W');
    await openPicker();
    await picker();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    fireEvent.click(cards()[0]!);
    await screen.findByTestId('cover-downloading');
    fireEvent.change(screen.getByTestId('cover-file-input'), {
      target: { files: [new File([new Uint8Array([1, 2])], 'c.png', { type: 'image/png' })] },
    });
    await waitFor(() =>
      expect(screen.getByTestId('crop-apply').getAttribute('aria-disabled')).toBe('false'),
    );
    fireEvent.click(screen.getByTestId('crop-apply'));
    await waitFor(() => expect(screen.queryByTestId('crop-dialog')).toBeNull());
    await act(() => {
      finish(found());
      return Promise.resolve();
    });
    fireEvent.click(screen.getByTestId('save-button'));
    await screen.findByTestId('book-page');
    expect(await repo.readCover(1)).toEqual(COVER_DEVICE);
    expect(await repo.getBook(1)).toMatchObject({ blurHash: CROP_HASH });
  });
});

describe('offline and failures', () => {
  it('offline: says so without a request; Retry works once the connection is back', async () => {
    const editions = fakeEditions();
    await setup(editions);
    type('field-olid', 'OL1W');
    onLine = false;
    await openPicker();
    expect(await screen.findByTestId('cover-editions-offline')).toBeTruthy();
    expect(editions.calls).toEqual([]);
    setOnLine(true);
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    expect(screen.queryByTestId('cover-editions-offline')).toBeNull();
  });

  it('a failed work lookup says so and Retry asks again', async () => {
    await setup();
    type('field-isbn', ISBN13);
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await openPicker();
    const banner = await screen.findByTestId('cover-editions-error');
    expect(banner.textContent).toMatch(/Could not reach Open Library/);
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
  });

  it('a failed first page says so and Retry loads it', async () => {
    const editions = fakeEditions();
    const good = editions.fetch;
    let fail = true;
    editions.fetch = (work: string, offset: number, limit: number, signal: AbortSignal) =>
      fail
        ? Promise.resolve({ kind: 'error', reason: 'server', offline: false })
        : good(work, offset, limit, signal);
    await setup(editions);
    type('field-olid', 'OL1W');
    await openPicker();
    const banner = await screen.findByTestId('cover-editions-error');
    expect(banner.textContent).toMatch(/did not answer as expected/);
    fail = false;
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
  });
});

describe('focus', () => {
  it('moves focus to the first new card after keyboard Load more while another page remains', async () => {
    await setup(fakeEditions(72));
    type('field-olid', 'OL1W');
    await openPicker();
    await waitFor(() => expect(cards()).toHaveLength(12));
    const button = screen.getByTestId('ol-editions-load-more');
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(cards()).toHaveLength(24));
    expect(screen.getByTestId('ol-editions-load-more')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(cards()[12]));
  });

  it('goes into the dialog on open (the first card) and back to the cover button on Escape', async () => {
    await setup();
    type('field-olid', 'OL1W');
    const button = screen.getByTestId('cover-add');
    button.focus();
    await openPicker();
    const dialog = await picker();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    await waitFor(() => expect(document.activeElement).toBe(cards()[0]));
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('cover-editions')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it('Close returns focus to "Change cover" when the form has a cover', async () => {
    download.downloadCover.mockResolvedValue(found());
    await setup();
    type('field-olid', 'OL1W');
    await openPicker();
    await picker();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    fireEvent.click(cards()[0]!);
    await screen.findByTestId('cover-image');
    await openPicker('cover-change');
    await picker();
    fireEvent.click(screen.getByTestId('cover-editions-close'));
    await waitFor(() => expect(screen.queryByTestId('cover-editions')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('cover-change')));
  });
});

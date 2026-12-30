// P3-7: `/book/new` opened from Open Library (plans/phase-3.md decisions 6 and 8, contract 4) over a
// real in-memory library and the real edit-book store: the prefill from the URL, the cover and
// description downloads (doubles: no network, no canvas), the clean prefill, the "cover still
// downloading" dialog and the plain form staying as it was.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../src/core/i18n/en';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { NewBookScreen } from '../../src/ui/add-book-screen/add-book-screen';
import { memoryLibrary } from '../helpers/library';
import { setViewportWidth } from './helpers/viewport';

vi.mock('../../src/ui/barcode-scanner-screen/scanner-dialog', () => ({
  ScannerDialog: ({
    open,
    onScanned,
    onClose,
    returnFocusTo,
  }: {
    open: boolean;
    onScanned: (isbn: string) => void;
    onClose: () => void;
    returnFocusTo: () => HTMLElement | null;
  }) =>
    open ? (
      <div role="dialog" aria-label="Scanner">
        <button
          onClick={() => {
            onScanned('9780306406157');
            queueMicrotask(() => returnFocusTo()?.focus());
          }}
        >
          fake scan
        </button>
        <button
          onClick={() => {
            onClose();
            queueMicrotask(() => returnFocusTo()?.focus());
          }}
        >
          fake close
        </button>
      </div>
    ) : null,
}));

const download = vi.hoisted(() => ({ downloadCover: vi.fn() }));
vi.mock('../../src/logic/open-library/download-cover', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/logic/open-library/download-cover')>()),
  ...download,
}));
const description = vi.hoisted(() => ({ fetchDescription: vi.fn() }));
vi.mock('../../src/logic/open-library/fetch-description', () => ({
  ...description,
  fetchWorkDetails: async (...of: unknown[]) => ({
    description: (await description.fetchDescription(...of)) as unknown,
    subjects: [],
  }),
}));
// The stored form of a downloaded cover needs a canvas; the double keeps the bytes.
vi.mock('../../src/logic/open-library/prepare-cover', () => ({
  prepareDownloadedCover: (cover: { bytes: Uint8Array }) =>
    Promise.resolve({ bytes: cover.bytes, blurHash: 'L6PZfSi_.AyE_3t7t7R**0o#DgR4' }),
}));

const COVER = new Uint8Array([5, 5, 5, 5, 5]);
const found = () => ({
  kind: 'found',
  bytes: COVER,
  contentType: 'image/jpeg',
  width: 9,
  height: 9,
});
const DESCRIPTION = 'A desert planet and the spice that matters.';

const TITLE = t('enter_title');
const AUTHOR = t('enter_author');
const DESC = t('enter_description');

/** The mapped book of a work with a cover and a description to fetch (decision 6). */
const FROM_WORK =
  '/book/new?status=for-later&title=Dune&author=Frank%20Herbert&isbn=9780441172719' +
  '&olid=OL893415W&pages=412&year=1965&publisher=Ace&format=hardcover&coverId=123&work=OL893415W';

beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
  let n = 0;
  URL.createObjectURL = () => `blob:test-${n++}`;
  URL.revokeObjectURL = () => undefined;
  download.downloadCover.mockReset();
  download.downloadCover.mockResolvedValue({ kind: 'not-found' });
  description.fetchDescription.mockReset();
  description.fetchDescription.mockResolvedValue({ kind: 'none' });
});
afterEach(cleanup);

function BookPage() {
  return <p data-testid="book-page">{useParams().id}</p>;
}

async function setup(path: string, { strict = false }: { strict?: boolean } = {}) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  stores.library.getState().start();
  await stores.library.getState().load();
  const router = createMemoryRouter(
    [
      { path: '/', element: <p data-testid="home">home</p> },
      { path: '/book/new', element: <NewBookScreen /> },
      { path: '/book/:id', element: <BookPage /> },
    ],
    { initialEntries: ['/', path], initialIndex: 1 },
  );
  const tree = (
    <SnackbarProvider>
      <ShortcutsProvider isMac={false}>
        <AppLibraryContext.Provider value={lib}>
          <AppStoresContext.Provider value={stores}>
            <RouterProvider router={router} />
          </AppStoresContext.Provider>
        </AppLibraryContext.Provider>
      </ShortcutsProvider>
    </SnackbarProvider>
  );
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  await screen.findByTestId('book-form');
  return { repo, router };
}

/** Answers a held request inside `act`, so the screen settles before the next line. */
const reply = (answer: (value: unknown) => void, value: unknown) =>
  act(async () => {
    answer(value);
    await Promise.resolve();
  });
const field = (label: string) =>
  screen.getAllByLabelText(label).find((e) => e.matches('input, textarea')) as HTMLInputElement;
const save = () => fireEvent.click(screen.getByTestId('save-button'));
const discardDialog = () => screen.queryByRole('dialog', { name: 'Discard changes?' });
const coverDialog = () => screen.findByTestId('pending-cover-dialog');

describe('prefill from the URL', () => {
  it('shows every mapped field and starts the cover and description downloads', async () => {
    await setup(FROM_WORK);
    expect(field(TITLE).value).toBe('Dune');
    expect(field(AUTHOR).value).toBe('Frank Herbert');
    expect(field(t('isbn')).value).toBe('9780441172719');
    expect(field(t('open_library_ID')).value).toBe('OL893415W');
    expect(field(t('enter_pages')).value).toBe('412');
    expect(field(t('enter_publication_year')).value).toBe('1965');
    expect(field(t('enter_publisher')).value).toBe('Ace');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'For later' }).checked).toBe(true);
    expect(screen.getByRole('combobox', { name: 'Book format' }).textContent).toBe('Hardcover');
    await waitFor(() => expect(download.downloadCover).toHaveBeenCalledTimes(1));
    expect(download.downloadCover.mock.calls[0]![0]).toEqual({ coverId: 123 });
    expect(description.fetchDescription).toHaveBeenCalledTimes(1);
    expect(description.fetchDescription.mock.calls[0]![0]).toBe('OL893415W');
  });

  it('ignores what is invalid and keeps the rest (the URL is untrusted)', async () => {
    await setup('/book/new?title=Dune&pages=abc&format=scroll&status=nope&coverId=-3&work=x');
    expect(field(TITLE).value).toBe('Dune');
    expect(field(t('enter_pages')).value).toBe('');
    expect(download.downloadCover).not.toHaveBeenCalled();
    expect(description.fetchDescription).not.toHaveBeenCalled();
  });

  it('survives StrictMode replaying the effect: the cover and the description still arrive', async () => {
    download.downloadCover.mockResolvedValue(found());
    description.fetchDescription.mockResolvedValue({ kind: 'found', description: DESCRIPTION });
    await setup(FROM_WORK, { strict: true });
    await screen.findByTestId('cover-image');
    await waitFor(() => expect(field(DESC).value).toBe(DESCRIPTION));
    // The replay aborts the first request and starts the same one again, never a third.
    expect(download.downloadCover.mock.calls.length).toBeLessThanOrEqual(2);
    expect(description.fetchDescription.mock.calls.length).toBeLessThanOrEqual(2);
  });
});

describe('prefill of a suggestion (phase 10)', () => {
  const PATH = 'Publication/v4/aa/bb/cc/9004/cover.jpg';
  const FROM_CHART =
    '/book/new?status=read&title=Paper%20Boats&author=Lucia%20Ferri&format=ebook&from=discover' +
    `&series=Boats&number=2&image=${encodeURIComponent(PATH)}&apple=9004`;

  afterEach(() => vi.unstubAllGlobals());

  it("downloads Apple's picture and description, and keeps the series", async () => {
    const lookups: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      lookups.push(url);
      return Promise.resolve(
        new Response('{"resultCount":1,"results":[{"description":"<b>A story</b> of boats."}]}'),
      );
    });
    download.downloadCover.mockResolvedValue(found());
    const { repo } = await setup(FROM_CHART);
    expect(field(TITLE).value).toBe('Paper Boats');
    expect(field(t('bookshelf_series')).value).toBe('Boats');
    expect(field(t('bookshelf_series_number')).value).toBe('2');
    await screen.findByTestId('cover-image');
    expect(download.downloadCover.mock.calls[0]![0]).toEqual({ apple: PATH });
    await waitFor(() => expect(field(DESC).value).toBe('A story of boats.'));
    // The country is the browser's, since none is chosen.
    expect(lookups).toEqual(['https://itunes.apple.com/lookup?id=9004&country=us']);
    save();
    await screen.findByTestId('book-page');
    expect(await repo.getBook(1)).toMatchObject({
      series: 'Boats',
      seriesNumber: 2,
      description: 'A story of boats.',
      hasCover: true,
      status: BookStatus.read,
    });
  });

  it('takes a work’s description as plain text, as its page showed it', async () => {
    description.fetchDescription.mockResolvedValue({
      kind: 'found',
      description: 'Spice.\n\n---\n\nAlso contained in:\n\n- [X](https://example.org)',
    });
    await setup(`${FROM_WORK}&from=discover`);
    await waitFor(() => expect(field(DESC).value).toBe('Spice.'));
  });

  it('a form that was not made by Discover ignores the extra names', async () => {
    await setup(`/book/new?title=Dune&author=x&series=S&image=${encodeURIComponent(PATH)}&apple=1`);
    expect(screen.queryByTestId('field-series-number')).toBeNull();
    expect(field(t('bookshelf_series')).value).toBe('');
    expect(download.downloadCover).not.toHaveBeenCalled();
    expect(description.fetchDescription).not.toHaveBeenCalled();
  });
});

describe('clean prefill (decision 8)', () => {
  it('stays clean after the cover and the description arrived: leaving does not ask', async () => {
    download.downloadCover.mockResolvedValue(found());
    description.fetchDescription.mockResolvedValue({ kind: 'found', description: DESCRIPTION });
    const { router } = await setup(FROM_WORK);
    await screen.findByTestId('cover-image');
    await waitFor(() => expect(field(DESC).value).toBe(DESCRIPTION));
    await act(() => router.navigate(-1));
    expect(discardDialog()).toBeNull();
    await screen.findByTestId('home');
  });

  it('a user edit makes it dirty: leaving asks', async () => {
    const { router } = await setup(FROM_WORK);
    fireEvent.change(field(TITLE), { target: { value: 'Dune Messiah' } });
    await act(() => router.navigate(-1));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/book/new');
  });

  it('a typed description is never replaced by the downloaded one', async () => {
    let answer: (value: unknown) => void = () => undefined;
    description.fetchDescription.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await setup(FROM_WORK);
    expect(field(DESC).value).toBe('');
    fireEvent.change(field(DESC), { target: { value: 'mine' } });
    answer({ kind: 'found', description: DESCRIPTION });
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(field(DESC).value).toBe('mine');
  });

  it('the description that arrives later fills the empty field', async () => {
    let answer: (value: unknown) => void = () => undefined;
    description.fetchDescription.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { repo } = await setup(FROM_WORK);
    expect(field(DESC).value).toBe('');
    await reply(answer, { kind: 'found', description: DESCRIPTION });
    await waitFor(() => expect(field(DESC).value).toBe(DESCRIPTION));
    save();
    await screen.findByTestId('book-page');
    expect((await repo.getBook(1))?.description).toBe(DESCRIPTION);
  });
});

describe('cover download', () => {
  it('shows a spinner, then the cover, and saves it with its hash', async () => {
    let answer: (value: unknown) => void = () => undefined;
    download.downloadCover.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { repo } = await setup(FROM_WORK);
    expect(await screen.findByTestId('cover-downloading')).toBeTruthy();
    await reply(answer, found());
    await screen.findByTestId('cover-image');
    expect(screen.queryByTestId('cover-downloading')).toBeNull();
    save();
    await screen.findByTestId('book-page');
    expect(await repo.getBook(1)).toMatchObject({
      title: 'Dune',
      hasCover: true,
      blurHash: 'L6PZfSi_.AyE_3t7t7R**0o#DgR4',
    });
    expect(await repo.readCover(1)).toEqual(COVER);
  });

  it('a failed download tells so without blocking the form or the save', async () => {
    download.downloadCover.mockResolvedValue({ kind: 'error', reason: 'network', offline: true });
    const { repo } = await setup(FROM_WORK);
    expect(await screen.findByText(t('bookshelf_form_cover_failed'))).toBeTruthy();
    expect(screen.queryByTestId('cover-downloading')).toBeNull();
    save();
    await screen.findByTestId('book-page');
    expect(await repo.getBook(1)).toMatchObject({ title: 'Dune', hasCover: false });
  });

  it('a cover Open Library does not have is not an error', async () => {
    await setup(FROM_WORK);
    await waitFor(() => expect(screen.queryByTestId('cover-downloading')).toBeNull());
    expect(screen.queryByText(t('bookshelf_form_cover_failed'))).toBeNull();
  });
});

describe('save while the cover downloads (contract 4)', () => {
  let answer: (value: unknown) => void;
  beforeEach(() => {
    download.downloadCover.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  });

  it('asks; "Wait for downloading to finish" saves with the cover once it arrived', async () => {
    const { repo } = await setup(FROM_WORK);
    await screen.findByTestId('cover-downloading');
    save();
    const dialog = await coverDialog();
    expect(within(dialog).getByText(t('cover_still_downloaded'))).toBeTruthy();
    // The safe choice has the focus.
    const wait = within(dialog).getByRole('button', { name: t('wait_for_downloading_to_finish') });
    expect(document.activeElement).toBe(wait);
    fireEvent.click(wait);
    await waitFor(() => expect(screen.queryByTestId('pending-cover-dialog')).toBeNull());
    // Nothing is saved while it downloads; the form is locked.
    expect(await repo.getBook(1)).toBeNull();
    expect(screen.getByTestId('book-form').getAttribute('aria-busy')).toBe('true');
    await reply(answer, found());
    await screen.findByTestId('book-page');
    expect(await repo.getBook(1)).toMatchObject({ hasCover: true });
    expect(await repo.readCover(1)).toEqual(COVER);
  });

  it('"Save without the cover" saves now and drops the late download', async () => {
    const { repo } = await setup(FROM_WORK);
    await screen.findByTestId('cover-downloading');
    save();
    const dialog = await coverDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: t('save_without_cover') }));
    await screen.findByTestId('book-page');
    await reply(answer, found());
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(await repo.getBook(1)).toMatchObject({ title: 'Dune', hasCover: false });
    expect(await repo.readCover(1)).toBeNull();
  });

  it('Escape keeps editing: nothing is saved and the download goes on', async () => {
    const { repo } = await setup(FROM_WORK);
    await screen.findByTestId('cover-downloading');
    screen.getByTestId('save-button').focus(); // a real click focuses the button
    save();
    await coverDialog();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('pending-cover-dialog')).toBeNull());
    expect(screen.getByTestId('cover-downloading')).toBeTruthy();
    expect(await repo.getBook(1)).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('save-button'));
    await reply(answer, found());
    await screen.findByTestId('cover-image');
    save();
    await screen.findByTestId('book-page');
    expect(await repo.getBook(1)).toMatchObject({ hasCover: true });
  });

  it('"Wait" ends with a save without the cover when the download fails', async () => {
    const { repo } = await setup(FROM_WORK);
    await screen.findByTestId('cover-downloading');
    save();
    fireEvent.click(
      within(await coverDialog()).getByRole('button', {
        name: t('wait_for_downloading_to_finish'),
      }),
    );
    await reply(answer, { kind: 'error', reason: 'server', offline: false });
    await screen.findByTestId('book-page');
    expect(await repo.getBook(1)).toMatchObject({ title: 'Dune', hasCover: false });
  });
});

describe('the plain form', () => {
  it('is unchanged: empty, title focused, no download, no message', async () => {
    const { repo } = await setup('/book/new');
    expect(field(TITLE).value).toBe('');
    expect(field(AUTHOR).value).toBe('');
    expect(document.activeElement).toBe(field(TITLE));
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Finished' }).checked).toBe(true);
    expect(screen.queryByTestId('cover-downloading')).toBeNull();
    expect(download.downloadCover).not.toHaveBeenCalled();
    expect(description.fetchDescription).not.toHaveBeenCalled();
    fireEvent.change(field(TITLE), { target: { value: 'Dune' } });
    fireEvent.change(field(AUTHOR), { target: { value: 'Frank Herbert' } });
    save();
    await screen.findByTestId('book-page');
    expect(await repo.getBook(1)).toMatchObject({ title: 'Dune', hasCover: false });
    expect(screen.queryByTestId('pending-cover-dialog')).toBeNull();
  });

  it('a manual add from the search ("no results") prefills only the text, nothing downloads', async () => {
    await setup('/book/new?status=in-progress&title=Some%20title');
    expect(field(TITLE).value).toBe('Some title');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'In progress' }).checked).toBe(true);
    expect(download.downloadCover).not.toHaveBeenCalled();
    expect(description.fetchDescription).not.toHaveBeenCalled();
  });
});

describe('ISBN scan in the form', () => {
  it('fills only ISBN and returns focus to the scan button', async () => {
    await setup('/book/new');
    const button = screen.getByRole('button', { name: t('add_scan') });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole('button', { name: 'fake scan' }));
    await waitFor(() => expect(field(t('isbn')).value).toBe('9780306406157'));
    expect(field(TITLE).value).toBe('');
    expect(field(AUTHOR).value).toBe('');
    expect(download.downloadCover).not.toHaveBeenCalled();
    expect(description.fetchDescription).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it('disables the scan button while a save waits for the cover', async () => {
    download.downloadCover.mockReturnValue(new Promise(() => undefined));
    await setup(FROM_WORK);
    save();
    fireEvent.click(
      within(await coverDialog()).getByRole('button', {
        name: t('wait_for_downloading_to_finish'),
      }),
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t('add_scan') }).hasAttribute('disabled')).toBe(
        true,
      ),
    );
  });
});

describe('query replacement while mounted', () => {
  it('remounts the form and aborts the old cover and description requests', async () => {
    let coverSignal: AbortSignal | undefined;
    let descriptionSignal: AbortSignal | undefined;
    download.downloadCover.mockImplementation((_target: unknown, deps: { signal: AbortSignal }) => {
      coverSignal = deps.signal;
      return new Promise(() => undefined);
    });
    description.fetchDescription.mockImplementation(
      (_work: unknown, deps: { signal: AbortSignal }) => {
        descriptionSignal = deps.signal;
        return new Promise(() => undefined);
      },
    );
    const { router } = await setup(FROM_WORK);
    await waitFor(() => expect(coverSignal && descriptionSignal).toBeTruthy());
    const oldTitle = field(TITLE);
    await act(() => router.navigate('/book/new?title=Replacement'));
    await waitFor(() => expect(field(TITLE).value).toBe('Replacement'));
    expect(field(TITLE)).not.toBe(oldTitle);
    expect(coverSignal?.aborted).toBe(true);
    expect(descriptionSignal?.aborted).toBe(true);
  });
});

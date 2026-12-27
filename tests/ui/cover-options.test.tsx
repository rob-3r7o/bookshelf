// P3-9: the cover options (menu / bottom sheet), the crop editor and the Open Library cover by
// ISBN in the book form, over a real in-memory library and the real edit-book store. jsdom cannot
// decode or draw images, so the canvas side of the editor, the blurhash and the network are
// doubles; the arithmetic is tested on its own in crop-math.test.ts.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, BookInit } from '../../src/model/book';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { EditBookScreen, NewBookScreen } from '../../src/ui/add-book-screen/add-book-screen';
import { memoryLibrary } from '../helpers/library';
import { makeBook } from './helpers/books';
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
// The stored form of a downloaded cover needs a canvas; the double keeps the bytes.
vi.mock('../../src/logic/open-library/prepare-cover', () => ({
  prepareDownloadedCover: (cover: { bytes: Uint8Array }) =>
    Promise.resolve({ bytes: cover.bytes, blurHash: OL_HASH }),
}));

const COVER_A = new Uint8Array([1, 2, 3, 4]); // the stored cover of a book
const COVER_DEVICE = new Uint8Array([9, 8, 7]); // what the crop editor produces
const COVER_OL = new Uint8Array([5, 5, 5, 5, 5]); // what Open Library returns
const OLD_HASH = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';
const CROP_HASH = 'LKO2?U%2Tw=w]~RBVZRi};RPxuwH';
const OL_HASH = 'L6PZfSi_.AyE_3t7t7R**0o#DgR4';

let onLine = true;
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
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function BookPage() {
  return <p data-testid="book-page">{useParams().id}</p>;
}

async function setup(
  books: Partial<BookInit>[],
  { path = '/book/new', covers = {} }: { path?: string; covers?: Record<number, Uint8Array> } = {},
) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  for (const extra of books) await repo.insertBook(makeBook(0, { ...extra, id: null }));
  for (const [id, bytes] of Object.entries(covers)) {
    const hash = (await repo.getBook(Number(id)))?.blurHash ?? null;
    await repo.saveCovers(new Map([[Number(id), { bytes, blurHash: hash }]]));
  }
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  stores.library.getState().start();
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
  return { repo };
}

const stored = (repo: Repository, id = 1): Promise<Book> => repo.getBook(id).then((b) => b!);
const save = () => fireEvent.click(screen.getByTestId('save-button'));
const isbnField = () => screen.getByTestId('field-isbn').querySelector('input')!;
const typeIsbn = (value: string) => fireEvent.change(isbnField(), { target: { value } });
const typeTitleAndAuthor = () => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Enter the title' }), {
    target: { value: 'T' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Enter the author' }), {
    target: { value: 'A' },
  });
};
const openOptions = async (testId: 'cover-add' | 'cover-change') => {
  fireEvent.click(screen.getByTestId(testId));
  await screen.findByTestId('cover-options');
};
const pick = async (
  testId: 'cover-option-device' | 'cover-option-open-library' | 'cover-option-edit',
) => fireEvent.click(await screen.findByTestId(testId));
const pickFile = () =>
  fireEvent.change(screen.getByTestId('cover-file-input'), {
    target: { files: [new File([COVER_A], 'cover.png', { type: 'image/png' })] },
  });
const waitReady = () =>
  waitFor(() =>
    expect(screen.getByTestId('crop-apply').getAttribute('aria-disabled')).toBe('false'),
  );
const apply = async () => {
  await waitReady();
  fireEvent.click(screen.getByTestId('crop-apply'));
  await waitFor(() => expect(screen.queryByTestId('crop-dialog')).toBeNull());
};
const blobBytes = (blob: Blob) =>
  new Promise<number[]>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(Array.from(new Uint8Array(reader.result as ArrayBuffer)));
    reader.readAsArrayBuffer(blob);
  });

const found = (bytes = COVER_OL) => ({
  kind: 'found' as const,
  bytes,
  contentType: 'image/jpeg',
  width: 400,
  height: 600,
});

describe('the options: a menu on wide screens, a bottom sheet on phones', () => {
  it('opens an anchored menu from 600 px with the four always-available items', async () => {
    setViewportWidth(1440);
    await setup([]);
    await openOptions('cover-add');
    const menu = screen.getByRole('menu', { name: 'Cover options' });
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual([
      'Load cover from your device',
      "Get cover from Open Library by book's ISBN",
      'Search online for the cover',
      'Covers from other editions',
    ]);
  });

  it('opens a bottom sheet below 600 px', async () => {
    setViewportWidth(390);
    await setup([]);
    await openOptions('cover-add');
    const sheet = screen.getByRole('dialog', { name: 'Cover options' });
    expect(within(sheet).getAllByRole('menuitem')).toHaveLength(4);
    expect(screen.getByTestId('cover-options').className).toContain('MuiDrawer-root');
    // From the breakpoint on it is an anchored Menu again.
    cleanup();
    setViewportWidth(600);
    await setup([]);
    await openOptions('cover-add');
    expect(screen.getByRole('menu', { name: 'Cover options' })).toBeTruthy();
    expect(screen.getByTestId('cover-options').className).not.toContain('MuiDrawer-root');
  });

  it('offers "Edit current cover" only when there is a cover', async () => {
    await setup([{ title: 'Covered', blurHash: OLD_HASH }], {
      path: '/book/1/edit',
      covers: { 1: COVER_A },
    });
    await openOptions('cover-change');
    expect(screen.getByRole('menuitem', { name: 'Edit current cover' })).toBeTruthy();
    expect(screen.getByTestId('cover-remove')).toBeTruthy(); // Remove stays a separate button
  });

  it('closes with Escape and gives the focus back to the button (keyboard)', async () => {
    await setup([]);
    const button = screen.getByTestId('cover-add');
    button.focus();
    fireEvent.click(button);
    const menu = await screen.findByRole('menu', { name: 'Cover options' });
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    // Arrow keys move through the items.
    const items = within(menu).getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1]!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(button);
  });
});

describe('Load from device', () => {
  it('opens the file picker; the chosen picture goes to the crop editor and is not a cover yet', async () => {
    await setup([]);
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
    await openOptions('cover-add');
    await pick('cover-option-device');
    expect(click).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    pickFile();
    expect(await screen.findByRole('dialog', { name: 'Edit cover' })).toBeTruthy();
    expect(screen.getByTestId('cover-add')).toBeTruthy(); // nothing applied yet
    expect(crop.renderCropToJpeg).not.toHaveBeenCalled();
  });

  it('Apply sets the cropped bytes and their blurhash; Save stores both', async () => {
    const { repo } = await setup([]);
    typeTitleAndAuthor();
    pickFile();
    await apply();
    expect(await screen.findByTestId('cover-image')).toBeTruthy();
    expect(blurHash.encodeBlurHash).toHaveBeenCalledWith(COVER_DEVICE);
    save();
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ hasCover: true, blurHash: CROP_HASH });
    expect(await repo.readCover(1)).toEqual(COVER_DEVICE);
  });

  it('Cancel leaves the draft unchanged (cover, blurhash, no unsaved changes)', async () => {
    const { repo } = await setup([{ title: 'Covered', blurHash: OLD_HASH }], {
      path: '/book/1/edit',
      covers: { 1: COVER_A },
    });
    expect(await screen.findByTestId('cover-image')).toBeTruthy();
    pickFile();
    await waitReady();
    fireEvent.click(screen.getByTestId('crop-cancel'));
    await waitFor(() => expect(screen.queryByTestId('crop-dialog')).toBeNull());
    expect(crop.renderCropToJpeg).not.toHaveBeenCalled();
    expect(screen.getByTestId('cover-image')).toBeTruthy();
    // Leaving needs no "Discard changes?" and saving keeps the stored cover and its hash.
    save();
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ hasCover: true, blurHash: OLD_HASH });
    expect(await repo.readCover(1)).toEqual(COVER_A);
  });

  it('Escape in the editor cancels too, and an unreadable picture says so', async () => {
    await setup([]);
    pickFile();
    await waitReady();
    fireEvent.keyDown(screen.getByTestId('crop-dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('crop-dialog')).toBeNull());
    expect(screen.getByTestId('cover-add')).toBeTruthy();

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    crop.decodeImage.mockRejectedValueOnce(new Error('not an image'));
    pickFile();
    expect(await screen.findByText(/could not be used as a cover/)).toBeTruthy();
    expect(screen.queryByTestId('crop-dialog')).toBeNull();
  });

  it('an image dropped on the cover or pasted into the section opens the editor', async () => {
    await setup([]);
    const file = new File([COVER_A], 'dropped.png', { type: 'image/png' });
    fireEvent.drop(screen.getByTestId('cover-edit'), { dataTransfer: { files: [file] } });
    expect(await screen.findByTestId('crop-dialog')).toBeTruthy();
    fireEvent.click(screen.getByTestId('crop-cancel'));
    await waitFor(() => expect(screen.queryByTestId('crop-dialog')).toBeNull());
    fireEvent.paste(screen.getByTestId('cover-edit'), { clipboardData: { files: [file] } });
    expect(await screen.findByTestId('crop-dialog')).toBeTruthy();
    // A file that is not an image is ignored.
    fireEvent.click(screen.getByTestId('crop-cancel'));
    await waitFor(() => expect(screen.queryByTestId('crop-dialog')).toBeNull());
    const text = new File(['x'], 'a.txt', { type: 'text/plain' });
    fireEvent.drop(screen.getByTestId('cover-edit'), { dataTransfer: { files: [text] } });
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(screen.queryByTestId('crop-dialog')).toBeNull();
  });
});

describe('the crop editor', () => {
  it('shows the presets and rotate buttons; Free is selected and the whole picture is the crop', async () => {
    await setup([]);
    pickFile();
    await waitReady();
    for (const [id, name] of [
      ['free', 'Free'],
      ['1:1', '1:1'],
      ['2:3', '2:3'],
      ['3:4', '3:4'],
      ['original', 'Original'],
    ] as const)
      expect(screen.getByTestId(`crop-preset-${id}`).textContent).toBe(name);
    expect(screen.getByTestId('crop-preset-free').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Rotate left' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rotate right' })).toBeTruthy();
    // The crop area and its handles are reachable by keyboard and named.
    expect(screen.getByLabelText(/Crop area/)).toBeTruthy();
    expect(screen.getByLabelText('Resize from the top left corner')).toBeTruthy();
    await apply();
    expect(crop.renderCropToJpeg).toHaveBeenCalledWith(
      expect.objectContaining({ width: 400, height: 600 }),
      0,
      { x: 0, y: 0, width: 400, height: 600 },
    );
  });

  it('a preset crops the biggest centred selection of that shape', async () => {
    await setup([]);
    pickFile();
    await waitReady();
    fireEvent.click(screen.getByTestId('crop-preset-1:1'));
    expect(screen.getByTestId('crop-preset-1:1').getAttribute('aria-pressed')).toBe('true');
    await apply();
    expect(crop.renderCropToJpeg).toHaveBeenCalledWith(expect.anything(), 0, {
      x: 0,
      y: 100,
      width: 400,
      height: 400,
    });
  });

  it('rotates the picture by quarter turns; the output follows the rotated picture', async () => {
    await setup([]);
    pickFile();
    await waitReady();
    fireEvent.click(screen.getByRole('button', { name: 'Rotate right' }));
    await waitFor(() =>
      expect(crop.renderPreviewUrl).toHaveBeenLastCalledWith(expect.anything(), 90),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Rotate left' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rotate left' }));
    await waitFor(() =>
      expect(crop.renderPreviewUrl).toHaveBeenLastCalledWith(expect.anything(), 270),
    );
    await waitReady();
    await apply();
    // 270° of a 400 × 600 picture is 600 × 400.
    expect(crop.renderCropToJpeg).toHaveBeenCalledWith(expect.anything(), 270, {
      x: 0,
      y: 0,
      width: 600,
      height: 400,
    });
  });

  it('blocks Apply until the rotated preview arrives and transforms consecutive rotations', async () => {
    let finish90!: (url: string) => void;
    let finish180!: (url: string) => void;
    crop.renderPreviewUrl.mockImplementation((_image: unknown, angle: number) => {
      if (angle === 90) return new Promise((resolve) => (finish90 = resolve));
      if (angle === 180) return new Promise((resolve) => (finish180 = resolve));
      return Promise.resolve('blob:initial');
    });
    await setup([]);
    pickFile();
    await waitReady();
    fireEvent.click(screen.getByTestId('crop-preset-1:1'));
    fireEvent.click(screen.getByTestId('crop-preset-free'));
    fireEvent.click(screen.getByTestId('crop-rotate-right'));
    expect(screen.getByTestId('crop-apply').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('crop-apply'));
    expect(crop.renderCropToJpeg).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('crop-rotate-right'));
    expect(screen.getByTestId('crop-apply').getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      finish90('blob:stale');
      await Promise.resolve();
    });
    expect(screen.getByTestId('crop-apply').getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      finish180('blob:180');
      await Promise.resolve();
    });
    await apply();
    expect(crop.renderCropToJpeg).toHaveBeenCalledWith(expect.anything(), 180, {
      x: 0,
      y: 100,
      width: 400,
      height: 400,
    });
  });

  it('ignores a preset change while the rotated preview is pending', async () => {
    let finishPreview!: (url: string) => void;
    await setup([]);
    pickFile();
    await waitReady();
    crop.renderPreviewUrl.mockReturnValueOnce(
      new Promise<string>((resolve) => (finishPreview = resolve)),
    );
    fireEvent.click(screen.getByTestId('crop-rotate-right'));
    const square = screen.getByTestId('crop-preset-1:1');
    expect(square.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(square);
    expect(square.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('crop-preset-free').getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      finishPreview('blob:rotated');
      await Promise.resolve();
    });
    await apply();
    expect(crop.renderCropToJpeg).toHaveBeenCalledWith(expect.anything(), 90, {
      x: 0,
      y: 0,
      width: 600,
      height: 400,
    });
  });

  it('Enter applies (not when it is meant for a button)', async () => {
    await setup([]);
    pickFile();
    await waitReady();
    fireEvent.keyDown(screen.getByTestId('crop-preset-free'), { key: 'Enter' });
    expect(crop.renderCropToJpeg).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText(/Crop area/), { key: 'Enter' });
    await waitFor(() => expect(screen.queryByTestId('crop-dialog')).toBeNull());
    expect(crop.renderCropToJpeg).toHaveBeenCalledTimes(1);
  });
});

describe('Edit current cover', () => {
  it('claims the cover job before reading the current cover and keeps it on Cancel', async () => {
    let finish: (value: unknown) => void = () => undefined;
    let signal: AbortSignal | undefined;
    download.downloadCover.mockImplementation((_target, deps: { signal: AbortSignal }) => {
      signal = deps.signal;
      return new Promise((resolve) => (finish = resolve));
    });
    const { repo } = await setup(
      [{ title: 'Covered', blurHash: OLD_HASH, isbn: '9780547928227' }],
      {
        path: '/book/1/edit',
        covers: { 1: COVER_A },
      },
    );
    await openOptions('cover-change');
    await pick('cover-option-open-library');
    await screen.findByTestId('cover-downloading');
    await openOptions('cover-change');
    await pick('cover-option-edit');
    await screen.findByTestId('crop-dialog');
    expect(signal?.aborted).toBe(true);
    finish(found());
    await act(() => new Promise((r) => setTimeout(r, 0)));
    fireEvent.click(screen.getByTestId('crop-cancel'));
    expect(await blobBytes(crop.decodeImage.mock.calls[0]![0] as Blob)).toEqual(
      Array.from(COVER_A),
    );
    expect(await repo.readCover(1)).toEqual(COVER_A);
  });
  it('opens the editor on the stored bytes of an existing book; Apply replaces the cover', async () => {
    const { repo } = await setup([{ title: 'Covered', blurHash: OLD_HASH }], {
      path: '/book/1/edit',
      covers: { 1: COVER_A },
    });
    await openOptions('cover-change');
    await pick('cover-option-edit');
    await screen.findByTestId('crop-dialog');
    expect(crop.decodeImage).toHaveBeenCalledTimes(1);
    expect(await blobBytes(crop.decodeImage.mock.calls[0]![0] as Blob)).toEqual(
      Array.from(COVER_A),
    );
    await apply();
    save();
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ hasCover: true, blurHash: CROP_HASH });
    expect(await repo.readCover(1)).toEqual(COVER_DEVICE);
  });

  it('uses the picture chosen in this form when there is one, not the stored cover', async () => {
    await setup([{ title: 'Covered', blurHash: OLD_HASH }], {
      path: '/book/1/edit',
      covers: { 1: COVER_A },
    });
    pickFile();
    await apply();
    await openOptions('cover-change');
    await pick('cover-option-edit');
    await screen.findByTestId('crop-dialog');
    expect(await blobBytes(crop.decodeImage.mock.calls[1]![0] as Blob)).toEqual(
      Array.from(COVER_DEVICE),
    );
  });
});

describe('Get cover from Open Library', () => {
  const fromOl = async (testId: 'cover-add' | 'cover-change' = 'cover-add') => {
    await openOptions(testId);
    await pick('cover-option-open-library');
  };

  it('an empty ISBN says so and sends no request', async () => {
    await setup([]);
    await fromOl();
    expect(await screen.findByText('ISBN cannot be empty')).toBeTruthy();
    expect(download.downloadCover).not.toHaveBeenCalled();
    typeIsbn('   ');
    await fromOl();
    expect(download.downloadCover).not.toHaveBeenCalled();
  });

  it('downloads by the draft ISBN, stores the bytes as received and the downloaded hash', async () => {
    download.downloadCover.mockResolvedValue(found());
    const { repo } = await setup([]);
    typeTitleAndAuthor();
    typeIsbn('978-0-547-92822-7');
    await fromOl();
    expect(await screen.findByTestId('cover-image')).toBeTruthy();
    expect(download.downloadCover).toHaveBeenCalledTimes(1);
    const [target, deps] = download.downloadCover.mock.calls[0] as [
      { isbn: string },
      { signal: unknown },
    ];
    expect(target).toEqual({ isbn: '978-0-547-92822-7' });
    expect(deps.signal).toBeInstanceOf(AbortSignal);
    // No crop editor for an Open Library cover (Dart).
    expect(screen.queryByTestId('crop-dialog')).toBeNull();
    save();
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ hasCover: true, blurHash: OL_HASH });
    expect(await repo.readCover(1)).toEqual(COVER_OL);
  });

  it('not found: the Open Library message, the cover stays as it was', async () => {
    download.downloadCover.mockResolvedValue({ kind: 'not-found' });
    await setup([{ title: 'Covered', blurHash: OLD_HASH }], {
      path: '/book/1/edit',
      covers: { 1: COVER_A },
    });
    typeIsbn('9780547928227');
    await fromOl('cover-change');
    expect(await screen.findByText('Cover not found in Open Library')).toBeTruthy();
    expect(screen.getByTestId('cover-image')).toBeTruthy();
    expect(screen.queryByTestId('cover-downloading')).toBeNull();
  });

  it('offline: says so without a request', async () => {
    await setup([]);
    typeIsbn('9780547928227');
    onLine = false;
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    await fromOl();
    expect(
      await screen.findByText('You are offline. Open Library needs an internet connection.'),
    ).toBeTruthy();
    expect(download.downloadCover).not.toHaveBeenCalled();
  });

  it('a failed request: its own message for network, busy and other errors', async () => {
    await setup([]);
    typeIsbn('9780547928227');
    download.downloadCover.mockResolvedValueOnce({
      kind: 'error',
      reason: 'network',
      offline: true,
    });
    await fromOl();
    expect(await screen.findByText(/Could not reach Open Library/)).toBeTruthy();
    download.downloadCover.mockResolvedValueOnce({
      kind: 'error',
      reason: 'throttled',
      offline: false,
    });
    await fromOl();
    expect(await screen.findByText(/Open Library is busy/)).toBeTruthy();
    download.downloadCover.mockResolvedValueOnce({
      kind: 'error',
      reason: 'server',
      offline: false,
    });
    await fromOl();
    expect(await screen.findByText(/did not answer as expected/)).toBeTruthy();
    expect(screen.getByTestId('cover-add')).toBeTruthy();
  });

  it('shows a spinner on the cover while it downloads', async () => {
    let finish: (value: unknown) => void = () => undefined;
    download.downloadCover.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await setup([]);
    typeIsbn('9780547928227');
    await fromOl();
    expect(await screen.findByTestId('cover-downloading')).toBeTruthy();
    finish(found());
    await screen.findByTestId('cover-image');
    expect(screen.queryByTestId('cover-downloading')).toBeNull();
  });
});

describe('supersession (contract 4)', () => {
  it('a picture chosen and cropped while a download runs wins; the late result is ignored', async () => {
    let finish: (value: unknown) => void = () => undefined;
    let signal: AbortSignal | undefined;
    download.downloadCover.mockImplementation((_target, deps: { signal: AbortSignal }) => {
      signal = deps.signal;
      return new Promise((resolve) => (finish = resolve));
    });
    const { repo } = await setup([]);
    typeTitleAndAuthor();
    typeIsbn('9780547928227');
    await openOptions('cover-add');
    await pick('cover-option-open-library');
    await screen.findByTestId('cover-downloading');
    // Meanwhile the user picks a file and applies the crop.
    pickFile();
    await apply();
    await waitFor(() => expect(screen.queryByTestId('cover-downloading')).toBeNull());
    expect(signal?.aborted).toBe(true);
    // The download answers late: nothing changes.
    finish(found());
    await act(() => new Promise((r) => setTimeout(r, 30)));
    save();
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ hasCover: true, blurHash: CROP_HASH });
    expect(await repo.readCover(1)).toEqual(COVER_DEVICE);
  });

  it('opening a crop claims the initial prefill download; cancel keeps the prior cover', async () => {
    let finish: (value: unknown) => void = () => undefined;
    let signal: AbortSignal | undefined;
    download.downloadCover.mockImplementation((_target, deps: { signal: AbortSignal }) => {
      signal = deps.signal;
      return new Promise((resolve) => (finish = resolve));
    });
    await setup([], { path: '/book/new?title=T&author=A&coverId=12' });
    await screen.findByTestId('cover-downloading');
    pickFile();
    await waitReady();
    expect(signal?.aborted).toBe(true);
    fireEvent.click(screen.getByTestId('crop-cancel'));
    await waitFor(() => expect(screen.queryByTestId('crop-dialog')).toBeNull());
    expect(screen.queryByTestId('cover-downloading')).toBeNull();
    finish(found());
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(screen.queryByTestId('cover-image')).toBeNull();
  });

  it('two requests: the latest one wins', async () => {
    const answers: ((value: unknown) => void)[] = [];
    download.downloadCover.mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    const { repo } = await setup([]);
    typeTitleAndAuthor();
    typeIsbn('9780547928227');
    await openOptions('cover-add');
    await pick('cover-option-open-library');
    await waitFor(() => expect(answers).toHaveLength(1));
    typeIsbn('9780140328721');
    await openOptions('cover-add');
    await pick('cover-option-open-library');
    await waitFor(() => expect(answers).toHaveLength(2));
    const second = new Uint8Array([7, 7, 7, 7]);
    answers[1]!(found(second));
    await screen.findByTestId('cover-image');
    answers[0]!(found(COVER_OL)); // the first, late
    await act(() => new Promise((r) => setTimeout(r, 30)));
    save();
    await screen.findByTestId('book-page');
    expect(await repo.readCover(1)).toEqual(second);
  });
});

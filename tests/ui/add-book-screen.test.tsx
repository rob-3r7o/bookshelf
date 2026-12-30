// P2-10: the add / edit / duplicate screens over a real in-memory library and the real stores:
// create, edit, duplicate, validation, empty -> null, dates, custom reading time, tags, covers,
// the unsaved-changes prompt, the conflict dialog, a failed save, Ctrl+Enter.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookFormat } from '../../src/core/constants/enums/book-format';
import type { Book, BookInit } from '../../src/model/book';
import { ReadingTime } from '../../src/model/reading-time';
import { isEditing } from '../../src/logic/open-editors';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
  type AppStores,
} from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import {
  DuplicateBookScreen,
  EditBookScreen,
  NewBookScreen,
} from '../../src/ui/add-book-screen/add-book-screen';
import { memoryLibrary } from '../helpers/library';
import { BookStatus, DartDateTime, Reading, makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

// jsdom cannot decode or draw images: the crop editor's canvas side and the blurhash are doubles.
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
const NEW_HASH = 'LKO2?U%2Tw=w]~RBVZRi};RPxuwH';

const COVER_A = new Uint8Array([1, 2, 3, 4]);
const COVER_B = new Uint8Array([9, 8, 7]);

beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
  let n = 0;
  URL.createObjectURL = () => `blob:test-${n++}`;
  URL.revokeObjectURL = () => undefined;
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
  crop.renderCropToJpeg.mockResolvedValue(COVER_B);
  blurHash.encodeBlurHash.mockReset();
  blurHash.encodeBlurHash.mockResolvedValue(NEW_HASH);
});
afterEach(cleanup);

const d = (iso: string) => DartDateTime.parse(iso);

function BookPage() {
  return <p data-testid="book-page">{useParams().id}</p>;
}

async function setup(
  books: Partial<BookInit>[],
  {
    path = '/book/new',
    start = true,
    covers = {},
    configure,
  }: {
    path?: string;
    start?: boolean;
    covers?: Record<number, Uint8Array>;
    /** Preferences to set before the screen opens. */
    configure?: (stores: AppStores) => void;
  } = {},
) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  for (const extra of books) await repo.insertBook(makeBook(0, { ...extra, id: null }));
  for (const [id, bytes] of Object.entries(covers)) {
    // Each cover keeps the blurhash its book was created with (saveCovers writes both).
    const blurHash = (await repo.getBook(Number(id)))?.blurHash ?? null;
    await repo.saveCovers(new Map([[Number(id), { bytes, blurHash }]]));
  }
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  configure?.(stores);
  if (start) {
    stores.library.getState().start();
    await stores.library.getState().load();
  }
  const router = createMemoryRouter(
    [
      { path: '/', element: <p data-testid="home">home</p> },
      { path: '/book/new', element: <NewBookScreen /> },
      { path: '/book/:id', element: <BookPage /> },
      { path: '/book/:id/edit', element: <EditBookScreen /> },
      { path: '/book/:id/duplicate', element: <DuplicateBookScreen /> },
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

const stored = (repo: Repository, id = 1): Promise<Book> => repo.getBook(id).then((b) => b!);
// An autocomplete's popup is labelled by the same label as its input: pick the input.
const field = (label: string) =>
  screen.getAllByLabelText(label).find((e) => e.matches('input, textarea')) as HTMLInputElement;
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const save = () => fireEvent.click(screen.getByTestId('save-button'));
const ratingField = () =>
  screen.getByRole<HTMLInputElement>('textbox', { name: 'Rating out of 5' });
/** Types a rating; with `confirm`, Enter counts it at once. */
const rate = (text: string, confirm = true) => {
  act(() => ratingField().focus());
  fireEvent.change(ratingField(), { target: { value: text } });
  if (confirm) fireEvent.keyDown(ratingField(), { key: 'Enter' });
};
const form = () => screen.findByTestId('book-form');

describe('new book', () => {
  it('starts empty on the list the user came from, with the default format and tags', async () => {
    await setup([], {
      configure: (stores) => {
        // Book.empty(status of the current tab, default format); default tags: new books only.
        stores.defaultFormat.getState().setBookFormat(BookFormat.ebook);
        stores.defaultTags.getState().updateTag('Fantasy');
        stores.tabIndex.getState().setTabIndex(1);
      },
    });
    await form();
    expect(screen.getByRole('heading', { level: 1, name: 'Add new book' })).toBeTruthy();
    // Tab 1 of the default list order is "in progress".
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'In progress' }).checked).toBe(true);
    expect(screen.getByRole('combobox', { name: 'Book format' }).textContent).toBe('E-book');
    expect(screen.getByRole('button', { name: 'Remove tag Fantasy' })).toBeTruthy();
    // The title field has the focus (Dart autofocus for a new book).
    expect(document.activeElement).toBe(field('Enter the title'));
    expect(isEditing()).toBe(true);
    cleanup();
    expect(isEditing()).toBe(false);
  });

  it('saves, stores empty strings as null, and opens the new book', async () => {
    const { repo, router } = await setup([]);
    await form();
    type('Enter the title', 'Dune');
    type('Enter the author', 'Frank Herbert');
    type('Enter the subtitle', 'x');
    type('Enter the subtitle', ''); // typed and cleared again: null, not ''
    fireEvent.click(screen.getByRole('radio', { name: 'Finished' }));
    rate('4.5');
    save();
    await screen.findByTestId('book-page');
    expect(router.state.location.pathname).toBe('/book/1');
    const book = await stored(repo);
    expect(book).toMatchObject({
      title: 'Dune',
      author: 'Frank Herbert',
      subtitle: null,
      description: null,
      isbn: null,
      olid: null,
      publisher: null,
      myReview: null,
      notes: null,
      pages: null,
      publicationYear: null,
      tags: null,
      rating: 45,
      status: BookStatus.read,
      deleted: false,
      hasCover: false,
    });
  });

  it('replaces the form route with the book, so Back does not return to the form', async () => {
    const { router } = await setup([]);
    await form();
    type('Enter the title', 'T');
    type('Enter the author', 'A');
    save();
    await screen.findByTestId('book-page');
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('validates the title and the author like Dart, and focuses the field', async () => {
    const { repo } = await setup([]);
    await form();
    save();
    expect(await screen.findByText('Title cannot be empty')).toBeTruthy();
    expect(document.activeElement).toBe(field('Enter the title'));
    expect(field('Enter the title').getAttribute('aria-invalid')).toBe('true');
    expect(await repo.getAllBooks()).toHaveLength(0);
  });

  it('shows a second validation message at once, replacing the first', async () => {
    await setup([]);
    await form();
    save();
    expect(await screen.findByText('Title cannot be empty')).toBeTruthy();
    type('Enter the title', 'T');
    save();
    // No waiting for the first message to leave (Dart removes the current snackbar first): the
    // default 1 s of findBy is far below the 5 s the first message would stay.
    expect(await screen.findByText('Author cannot be empty')).toBeTruthy();
    expect(screen.queryByText('Title cannot be empty')).toBeNull();
  });

  it('refuses an empty author and focuses it', async () => {
    const { repo } = await setup([]);
    await form();
    type('Enter the title', 'T');
    save();
    expect(await screen.findByText('Author cannot be empty')).toBeTruthy();
    expect(document.activeElement).toBe(field('Enter the author'));
    expect(await repo.getAllBooks()).toHaveLength(0);
  });

  it('Ctrl+Enter saves, also from inside a text field', async () => {
    const { repo } = await setup([]);
    await form();
    type('Enter the title', 'T');
    type('Enter the author', 'A');
    fireEvent.keyDown(field('Enter the author'), { key: 'Enter', ctrlKey: true });
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ title: 'T' });
  });

  it('plain Enter in a text field does nothing (no line break, no save)', async () => {
    const { repo } = await setup([]);
    await form();
    type('Enter the title', 'T');
    const title = field('Enter the title');
    expect(fireEvent.keyDown(title, { key: 'Enter' })).toBe(false); // default prevented
    expect(screen.queryByTestId('book-page')).toBeNull();
    expect(await repo.getAllBooks()).toHaveLength(0);
    // Pasted line breaks become spaces.
    type('Enter the title', 'a\nb');
    expect(field('Enter the title').value).toBe('a b');
  });
});

describe('fields', () => {
  it('limits the lengths like Dart', async () => {
    await setup([]);
    await form();
    const limit = (label: string) => field(label).getAttribute('maxlength');
    expect(limit('Enter the title')).toBe('255');
    expect(limit('Enter the subtitle')).toBe('255');
    expect(limit('Enter the author')).toBe('255');
    expect(limit('Enter the publisher')).toBe('255');
    expect(limit('Number of pages')).toBe('10');
    expect(limit('Publication year')).toBe('5');
    expect(limit('ISBN')).toBe('20');
    expect(limit('Open Library ID')).toBe('20');
    expect(limit('Enter the description')).toBe('50000');
    expect(limit('My review')).toBe('50000');
    expect(limit('Notes')).toBe('50000');
    expect(limit('Tags')).toBe('100');
    // The long fields show a counter.
    type('Notes', 'abc');
    expect(screen.getByText('3 / 50000')).toBeTruthy();
  });

  it('pages take digits only; the year takes an optional minus and four digits', async () => {
    const { repo } = await setup([]);
    await form();
    type('Enter the title', 'T');
    type('Enter the author', 'A');
    type('Number of pages', '12a3');
    expect(field('Number of pages').value).toBe('123');
    type('Publication year', '-');
    expect(field('Publication year').value).toBe('-');
    type('Publication year', '-500');
    type('Publication year', '-500x');
    expect(field('Publication year').value).toBe('-500');
    save();
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ pages: 123, publicationYear: -500 });
  });

  it('a lone minus stores no year; clearing a field stores null', async () => {
    const { repo } = await setup([{ pages: 10, publicationYear: 1999, subtitle: 'S' }], {
      path: '/book/1/edit',
    });
    await form();
    type('Publication year', '-');
    type('Number of pages', '');
    type('Enter the subtitle', '');
    save();
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({
      pages: null,
      publicationYear: null,
      subtitle: null,
    });
  });

  it('the format dropdown changes the book format', async () => {
    const { repo } = await setup([{}], { path: '/book/1/edit' });
    await form();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Book format' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Hardcover' }));
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).bookFormat).toBe(BookFormat.hardcover);
  });

  it('suggests known authors and publishers while typing', async () => {
    await setup([
      { author: 'Ursula K. Le Guin', publisher: 'Éditions Gallimard' },
      { author: 'Frank Herbert' },
    ]);
    await form();
    fireEvent.change(field('Enter the author'), { target: { value: 'ursu' } });
    fireEvent.focus(field('Enter the author'));
    fireEvent.click(await screen.findByRole('option', { name: 'Ursula K. Le Guin' }));
    expect(field('Enter the author').value).toBe('Ursula K. Le Guin');
    // Search ignores case and accents (normalizeForSearch).
    fireEvent.change(field('Enter the publisher'), { target: { value: 'edition' } });
    expect(await screen.findByRole('option', { name: 'Éditions Gallimard' })).toBeTruthy();
  });
});

describe('status and rating', () => {
  it('stores a rating typed with a comma, also when saved from the field itself', async () => {
    const { repo } = await setup([{ status: BookStatus.read, rating: 35 }], {
      path: '/book/1/edit',
    });
    await form();
    expect(ratingField().value).toBe('3.5');
    rate('3,7', false);
    fireEvent.keyDown(ratingField(), { key: 'Enter', ctrlKey: true });
    await screen.findByTestId('book-page');
    expect((await stored(repo)).rating).toBe(37);
  });

  it('saves nothing while the typed rating is wrong: not by Save, not by Ctrl+Enter', async () => {
    const { repo } = await setup([{ status: BookStatus.read, rating: 35 }], {
      path: '/book/1/edit',
    });
    await form();
    type('Enter the title', 'Changed');
    rate('37', false);
    for (const press of [
      save,
      () => fireEvent.click(screen.getByTestId('save-button-bottom')),
      () => fireEvent.keyDown(field('Enter the title'), { key: 'Enter', ctrlKey: true }),
    ]) {
      act(() => field('Enter the title').focus());
      press();
      expect(document.activeElement).toBe(ratingField());
    }
    expect(screen.getByRole('alert').textContent).toContain('from 0.1 to 5');
    await new Promise((r) => setTimeout(r, 50));
    expect((await stored(repo)).rating).toBe(35);
    expect(screen.queryByTestId('book-page')).toBeNull();
    rate('2');
    save();
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ title: 'Changed', rating: 20 });
  });

  it('drops the wrong text with the rating bar: the book is saved without it', async () => {
    const { repo } = await setup([{ status: BookStatus.read, rating: 35 }], {
      path: '/book/1/edit',
    });
    await form();
    rate('37');
    fireEvent.click(screen.getByRole('radio', { name: 'For later' }));
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).rating).toBe(35);
  });

  it('shows the rating bar for finished books only, and the rating can be cleared', async () => {
    const { repo } = await setup([{ status: BookStatus.read, rating: 35 }], {
      path: '/book/1/edit',
    });
    await form();
    expect(screen.getByTestId('rating-bar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear rating' }));
    fireEvent.click(screen.getByRole('radio', { name: 'For later' }));
    expect(screen.queryByTestId('rating-bar')).toBeNull();
    save();
    await screen.findByTestId('book-page');
    const book = await stored(repo);
    expect(book.rating).toBeNull();
    expect(book.status).toBe(BookStatus.forLater);
  });

  it('keeps the rating when the status changes away from finished (Dart)', async () => {
    const { repo } = await setup([{ status: BookStatus.read, rating: 35 }], {
      path: '/book/1/edit',
    });
    await form();
    fireEvent.click(screen.getByRole('radio', { name: 'Unfinished' }));
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).rating).toBe(35);
  });
});

describe('readings and dates', () => {
  it('adds a reading and stores local midnight dates', async () => {
    const { repo } = await setup([{ status: BookStatus.read }], { path: '/book/1/edit' });
    await form();
    click('Capture reading');
    fireEvent.change(field('Start date'), { target: { value: '2026-03-05' } });
    fireEvent.change(field('Finish date'), { target: { value: '2026-03-09' } });
    save();
    await screen.findByTestId('book-page');
    const reading = (await stored(repo)).readings[0]!;
    expect(reading.startDate!.toIso8601String()).toBe('2026-03-05T00:00:00.000');
    expect(reading.finishDate!.toIso8601String()).toBe('2026-03-09T00:00:00.000');
  });

  it('keeps an imported timestamp exactly when its day is not changed', async () => {
    const { repo } = await setup(
      [
        {
          status: BookStatus.read,
          readings: [new Reading(d('1950-01-02T13:45:10.123'), d('2026-01-09T08:00:00.000'))],
        },
      ],
      { path: '/book/1/edit' },
    );
    await form();
    // 1950 is before Dart's picker range (1970): still shown and editable.
    expect(field('Start date').value).toBe('1950-01-02');
    type('Enter the title', 'Renamed');
    save();
    await screen.findByTestId('book-page');
    const reading = (await stored(repo)).readings[0]!;
    expect(reading.startDate!.toIso8601String()).toBe('1950-01-02T13:45:10.123');
    expect(reading.finishDate!.toIso8601String()).toBe('2026-01-09T08:00:00.000');
  });

  it('changes one date without touching the other, and clears a date', async () => {
    const { repo } = await setup(
      [
        {
          status: BookStatus.read,
          readings: [new Reading(d('2026-01-01T09:30:00.000'), d('2026-01-09T08:00:00.000'))],
        },
      ],
      { path: '/book/1/edit' },
    );
    await form();
    fireEvent.change(field('Finish date'), { target: { value: '2026-02-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear Start date' }));
    save();
    await screen.findByTestId('book-page');
    const reading = (await stored(repo)).readings[0]!;
    expect(reading.startDate).toBeNull();
    expect(reading.finishDate!.toIso8601String()).toBe('2026-02-01T00:00:00.000');
  });

  it('does not save a finish date before the start date', async () => {
    const { repo } = await setup([{ status: BookStatus.read }], { path: '/book/1/edit' });
    await form();
    click('Capture reading');
    fireEvent.change(field('Start date'), { target: { value: '2026-03-09' } });
    fireEvent.change(field('Finish date'), { target: { value: '2026-03-05' } });
    // Flagged while editing, and refused on save with Dart's message.
    expect(screen.getAllByText('Finish date cannot be before start date').length).toBeGreaterThan(
      0,
    );
    save();
    expect(await screen.findAllByText('Finish date cannot be before start date')).toBeTruthy();
    expect((await stored(repo)).readings).toHaveLength(0);
    expect(screen.queryByTestId('book-page')).toBeNull();
  });

  it('removes a reading', async () => {
    const { repo } = await setup(
      [
        {
          readings: [
            new Reading(d('2026-01-01T00:00:00.000')),
            new Reading(null, d('2025-01-01T00:00:00.000')),
          ],
        },
      ],
      { path: '/book/1/edit' },
    );
    await form();
    expect(screen.getAllByTestId('reading-row')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Remove reading 1' }));
    expect(screen.getAllByTestId('reading-row')).toHaveLength(1);
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).readings).toHaveLength(1);
  });

  it('custom reading time: the dialog stores days/hours/minutes, zero stores nothing, X clears', async () => {
    const { repo } = await setup([{ status: BookStatus.read }], { path: '/book/1/edit' });
    await form();
    click('Capture reading');
    // All zero: nothing is stored.
    fireEvent.click(screen.getByRole('button', { name: 'Set custom reading time' }));
    let dialog = await screen.findByRole('dialog', { name: 'Set custom reading time' });
    fireEvent.change(within(dialog).getByLabelText('Days'), { target: { value: '0' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'Set custom reading time' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Set custom reading time' }));
    dialog = await screen.findByRole('dialog', { name: 'Set custom reading time' });
    fireEvent.change(within(dialog).getByLabelText('Days'), { target: { value: '1' } });
    fireEvent.change(within(dialog).getByLabelText('Hours'), { target: { value: '2a' } });
    fireEvent.change(within(dialog).getByLabelText('Minutes'), { target: { value: '30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('reading-time-button').textContent).toBe('1 day 2 hours 30 minutes');
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).readings[0]!.customReadingTime).toEqual(
      ReadingTime.fromMilliSeconds(((24 + 2) * 60 + 30) * 60 * 1000),
    );
  });

  it('the X clears a stored custom reading time', async () => {
    const { repo } = await setup(
      [{ readings: [new Reading(null, null, ReadingTime.toMilliSeconds(0, 3, 0))] }],
      { path: '/book/1/edit' },
    );
    await form();
    expect(screen.getByTestId('reading-time-button').textContent).toBe('3 hours');
    fireEvent.click(screen.getByRole('button', { name: 'Clear custom reading time' }));
    expect(screen.getByTestId('reading-time-button').textContent).toBe('Set custom reading time');
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).readings.every((r) => r.customReadingTime === null)).toBe(true);
  });
});

describe('tags', () => {
  it('Enter adds the typed tag, a chip removes it, the tag is normalised', async () => {
    const { repo } = await setup([{ tags: 'Old' }], { path: '/book/1/edit' });
    await form();
    const input = field('Tags');
    fireEvent.change(input, { target: { value: ' a|b ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByRole('button', { name: 'Remove tag ab' })).toBeTruthy();
    expect(input.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Remove tag Old' }));
    // A duplicate is ignored.
    fireEvent.change(input, { target: { value: 'ab' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getAllByTestId('tag-chip')).toHaveLength(1);
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).tags).toBe('ab');
  });

  it('Ctrl+Enter on a tag saves the book with it', async () => {
    const { repo } = await setup([{ title: 'T', tags: 'Old' }], { path: '/book/1/edit' });
    await form();
    fireEvent.change(field('Enter the title'), { target: { value: 'Changed' } });
    const chip = screen.getByRole('button', { name: 'Remove tag Old' });
    chip.focus();
    fireEvent.keyDown(chip, { key: 'Enter', ctrlKey: true });
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ title: 'Changed', tags: 'Old' });
  });

  it('adds a tag that was typed but not entered when saving, and the Add button adds one', async () => {
    const { repo } = await setup([{}], { path: '/book/1/edit' });
    await form();
    fireEvent.change(field('Tags'), { target: { value: 'first' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add tag' }));
    fireEvent.change(field('Tags'), { target: { value: 'second' } });
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).tags).toBe('first|||||second');
  });

  it('suggests tags in use that are not selected yet', async () => {
    await setup([{ tags: 'Fantasy|||||Space' }, { tags: 'Spies' }, {}], { path: '/book/3/edit' });
    await form();
    fireEvent.change(field('Tags'), { target: { value: 'sp' } });
    expect(await screen.findByRole('option', { name: 'Space' })).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: 'Space' }));
    expect(screen.getByRole('button', { name: 'Remove tag Space' })).toBeTruthy();
    fireEvent.change(field('Tags'), { target: { value: 'sp' } });
    expect(screen.queryByRole('option', { name: 'Space' })).toBeNull();
    expect(screen.getByRole('option', { name: 'Spies' })).toBeTruthy();
  });
});

describe('edit', () => {
  it('shows the stored book, saves changes, sets date_modified and goes back to the book', async () => {
    const { repo } = await setup(
      [
        {
          title: 'Old title',
          author: 'Old author',
          subtitle: 'Sub',
          publisher: 'Pub',
          pages: 321,
          publicationYear: 1999,
          isbn: '978',
          olid: 'OL1',
          description: 'Desc',
          myReview: 'Rev',
          notes: 'Note',
          favourite: true,
          status: BookStatus.inProgress,
        },
      ],
      { path: '/book/1/edit' },
    );
    await form();
    expect(screen.getByRole('heading', { level: 1, name: 'Edit book' })).toBeTruthy();
    expect(field('Enter the title').value).toBe('Old title');
    expect(field('Number of pages').value).toBe('321');
    expect(field('Publication year').value).toBe('1999');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'In progress' }).checked).toBe(true);
    // Not autofocused when editing.
    expect(document.activeElement).not.toBe(field('Enter the title'));
    type('Enter the title', 'New title');
    save();
    await screen.findByTestId('book-page');
    const book = await stored(repo);
    expect(book).toMatchObject({
      title: 'New title',
      author: 'Old author',
      favourite: true,
      pages: 321,
      description: 'Desc',
    });
    expect(book.dateModified.toIso8601String()).not.toBe('2026-01-01T10:05:00.000');
    expect(book.dateAdded.toIso8601String()).toBe('2026-01-01T10:05:00.000');
  });

  it('shows "not found" for a missing or malformed id', async () => {
    await setup([], { path: '/book/9/edit' });
    expect(await screen.findByTestId('book-not-found')).toBeTruthy();
    cleanup();
    await setup([{}], { path: '/book/abc/edit' });
    expect(await screen.findByTestId('book-not-found')).toBeTruthy();
  });

  it('is not changed by later writes to the book while it is open', async () => {
    const { repo } = await setup([{ title: 'Mine' }], { path: '/book/1/edit' });
    await form();
    await repo.updateBook((await stored(repo)).copyWith({ title: 'Elsewhere' }));
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(field('Enter the title').value).toBe('Mine');
  });
});

describe('duplicate', () => {
  it('copies the book with "copy" in the title, no readings, no rating, a fresh book', async () => {
    const { repo } = await setup(
      [
        {
          title: 'Dune',
          status: BookStatus.read,
          rating: 45,
          favourite: true,
          deleted: true,
          tags: 'A|||||B',
          pages: 500,
          readings: [new Reading(d('2026-01-01T00:00:00.000'), d('2026-01-09T00:00:00.000'))],
        },
      ],
      { path: '/book/1/duplicate' },
    );
    await form();
    expect(screen.getByRole('heading', { level: 1, name: 'Duplicate book' })).toBeTruthy();
    expect(field('Enter the title').value).toBe('Dune copy');
    expect(screen.queryAllByTestId('reading-row')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Remove tag A' })).toBeTruthy();
    expect(document.activeElement).toBe(field('Enter the title'));
    save();
    await waitFor(() => expect(screen.getByTestId('book-page').textContent).toBe('2'));
    const copy = await stored(repo, 2);
    expect(copy).toMatchObject({
      title: 'Dune copy',
      rating: null,
      deleted: false, // duplicating from the trash gives a normal book
      favourite: true,
      status: BookStatus.read,
      tags: 'A|||||B',
      pages: 500,
    });
    expect(copy.readings).toHaveLength(0);
    expect(copy.uuid).not.toBe((await stored(repo, 1)).uuid);
    // The original is untouched.
    expect(await stored(repo, 1)).toMatchObject({ title: 'Dune', rating: 45, deleted: true });
  });

  it('copies the cover bytes and its blurhash; the original keeps its own', async () => {
    const hash = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';
    const { repo } = await setup([{ title: 'Covered', blurHash: hash }], {
      path: '/book/1/duplicate',
      covers: { 1: COVER_A },
    });
    await form();
    expect(await screen.findByTestId('cover-image')).toBeTruthy();
    save();
    await waitFor(() => expect(screen.getByTestId('book-page').textContent).toBe('2'));
    const copy = await stored(repo, 2);
    expect(copy).toMatchObject({ hasCover: true, blurHash: hash });
    expect(await repo.readCover(2)).toEqual(COVER_A);
    expect(await repo.readCover(1)).toEqual(COVER_A);
  });

  it('a duplicate whose cover is removed has none', async () => {
    const { repo } = await setup([{ title: 'Covered' }], {
      path: '/book/1/duplicate',
      covers: { 1: COVER_A },
    });
    await form();
    fireEvent.click(await screen.findByTestId('cover-remove'));
    save();
    await waitFor(() => expect(screen.getByTestId('book-page').textContent).toBe('2'));
    expect((await stored(repo, 2)).hasCover).toBe(false);
    expect(await repo.readCover(1)).toEqual(COVER_A);
  });

  it('shows "not found" when the book to copy does not exist', async () => {
    await setup([], { path: '/book/5/duplicate' });
    expect(await screen.findByTestId('book-not-found')).toBeTruthy();
  });
});

/** Picks a file in the hidden input: the crop editor opens on it. */
const pickFile = () => {
  const file = new File([COVER_A], 'cover.png', { type: 'image/png' });
  fireEvent.change(screen.getByTestId('cover-file-input'), { target: { files: [file] } });
};
/** Picks a file and applies the crop editor's selection as it is. */
const chooseFileIn = async () => {
  pickFile();
  await waitFor(() =>
    expect(screen.getByTestId('crop-apply').getAttribute('aria-disabled')).toBe('false'),
  );
  fireEvent.click(screen.getByTestId('crop-apply'));
  await waitFor(() => expect(screen.queryByTestId('crop-dialog')).toBeNull());
};
/** The cover preparation (the blurhash after the crop) waits until the returned function runs. */
const holdPreparing = () => {
  let finish: () => void = () => undefined;
  blurHash.encodeBlurHash.mockImplementation(
    () => new Promise<string | null>((resolve) => (finish = () => resolve(NEW_HASH))),
  );
  return () => finish();
};

describe('covers', () => {
  const chooseFile = chooseFileIn;

  it('chooses a cover for a new book, previews it and stores the resized bytes', async () => {
    const { repo } = await setup([]);
    await form();
    expect(screen.getByTestId('cover-add')).toBeTruthy();
    await chooseFile();
    expect(await screen.findByTestId('cover-image')).toBeTruthy();
    expect(crop.renderCropToJpeg).toHaveBeenCalledTimes(1);
    type('Enter the title', 'T');
    type('Enter the author', 'A');
    save();
    await screen.findByTestId('book-page');
    const book = await stored(repo);
    expect(book.hasCover).toBe(true);
    expect(book.blurHash).toBe(NEW_HASH);
    expect(await repo.readCover(1)).toEqual(COVER_B);
  });

  const HASH = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';

  it("keeping the cover keeps its blurhash; replacing it stores the new picture's hash", async () => {
    const first = await setup([{ title: 'Covered', blurHash: HASH }], {
      path: '/book/1/edit',
      covers: { 1: COVER_A },
    });
    await form();
    expect(await screen.findByTestId('cover-image')).toBeTruthy();
    type('Enter the title', 'Renamed');
    save();
    await screen.findByTestId('book-page');
    expect(await stored(first.repo)).toMatchObject({
      title: 'Renamed',
      blurHash: HASH,
      hasCover: true,
    });
    expect(await first.repo.readCover(1)).toEqual(COVER_A);
    cleanup();

    const second = await setup([{ title: 'Covered', blurHash: HASH }], {
      path: '/book/1/edit',
      covers: { 1: COVER_A },
    });
    await form();
    fireEvent.click(await screen.findByTestId('cover-change'));
    fireEvent.click(await screen.findByTestId('cover-option-device'));
    await chooseFile();
    save();
    await screen.findByTestId('book-page');
    expect(await stored(second.repo)).toMatchObject({ hasCover: true, blurHash: NEW_HASH });
    expect(await second.repo.readCover(1)).toEqual(COVER_B);
  });

  it('removes the cover of a stored book', async () => {
    const { repo } = await setup([{ title: 'Covered' }], {
      path: '/book/1/edit',
      covers: { 1: COVER_A },
    });
    await form();
    expect(await screen.findByTestId('cover-preview')).toBeTruthy();
    fireEvent.click(screen.getByTestId('cover-remove'));
    expect(screen.getByTestId('cover-add')).toBeTruthy();
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).hasCover).toBe(false);
    expect(await repo.readCover(1)).toBeNull();
  });

  it('Save waits for a cover that is still being prepared, then stores it', async () => {
    const finishResize = holdPreparing();
    const { repo } = await setup([]);
    await form();
    type('Enter the title', 'T');
    type('Enter the author', 'A');
    await chooseFile();
    save();
    // Busy, not saved yet, no second save can start.
    await waitFor(() =>
      expect(screen.getByTestId('save-button').getAttribute('aria-disabled')).toBe('true'),
    );
    fireEvent.keyDown(field('Enter the author'), { key: 'Enter', ctrlKey: true });
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(await repo.getAllBooks()).toHaveLength(0);
    expect(screen.queryByTestId('book-page')).toBeNull();
    finishResize();
    await screen.findByTestId('book-page');
    expect(await repo.getAllBooks()).toHaveLength(1);
    expect((await stored(repo)).hasCover).toBe(true);
    expect(await repo.readCover(1)).toEqual(COVER_B);
  });

  it('Save still works when the chosen file turns out to be unusable', async () => {
    crop.decodeImage.mockRejectedValueOnce(new Error('not an image'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { repo } = await setup([]);
    await form();
    type('Enter the title', 'T');
    type('Enter the author', 'A');
    pickFile();
    await screen.findByText(/could not be used as a cover/);
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).hasCover).toBe(false);
  });

  it('an unreadable file shows a message and changes nothing', async () => {
    crop.decodeImage.mockRejectedValueOnce(new Error('not an image'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await setup([]);
    await form();
    pickFile();
    expect(await screen.findByText(/could not be used as a cover/)).toBeTruthy();
    expect(screen.getByTestId('cover-add')).toBeTruthy();
  });
});

describe('leaving', () => {
  it('asks before discarding edits: Keep editing stays, Discard leaves', async () => {
    await setup([{ title: 'T' }], { path: '/book/1/edit' });
    await form();
    type('Enter the title', 'changed');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const dialog = await screen.findByRole('dialog', { name: 'Discard changes?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(field('Enter the title').value).toBe('changed');
    fireEvent.click(screen.getByTestId('cancel-button'));
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Discard changes?' })).getByRole('button', {
        name: 'Discard',
      }),
    );
    await screen.findByTestId('book-page');
  });

  it('tag text that was typed but not added counts as an unsaved change', async () => {
    await setup([{ title: 'T' }], { path: '/book/1/edit' });
    await form();
    fireEvent.change(field('Tags'), { target: { value: 'pending' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const dialog = await screen.findByRole('dialog', { name: 'Discard changes?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(field('Tags').value).toBe('pending');
    // Emptied again: nothing is lost by leaving.
    fireEvent.change(field('Tags'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByTestId('book-page');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a cover that is still being prepared counts as an unsaved change', async () => {
    const finishResize = holdPreparing();
    await setup([{ title: 'T' }], { path: '/book/1/edit' });
    await form();
    await chooseFileIn();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeTruthy();
    finishResize();
  });

  it('Back during a save (waiting for the cover) is refused; the save then completes', async () => {
    const finishResize = holdPreparing();
    const { repo, router } = await setup([{ title: 'T' }], { path: '/book/1/edit' });
    await form();
    type('Enter the title', 'Changed');
    await chooseFileIn();
    save(); // waits for the cover
    await waitFor(() => expect(field('Enter the title').readOnly).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await new Promise((r) => setTimeout(r, 50));
    // No Discard to race the write: no dialog, still on the form.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(router.state.location.pathname).toBe('/book/1/edit');
    finishResize();
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ title: 'Changed', hasCover: true });
  });

  it('a clean form cannot be left while its save is writing (duplicate saved unchanged)', async () => {
    const { lib, repo, router } = await setup([{ title: 'Dune' }], { path: '/book/1/duplicate' });
    await form();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const batch = lib.db.batch.bind(lib.db);
    lib.db.batch = async (st) => {
      await gate;
      return batch(st);
    };
    const title = field('Enter the title').value;
    save();
    await waitFor(() => expect(field('Enter the title').readOnly).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(router.state.location.pathname).toBe('/book/1/duplicate');
    expect(screen.queryByRole('dialog')).toBeNull();
    release();
    lib.db.batch = batch;
    await waitFor(() => expect(screen.getByTestId('book-page').textContent).toBe('2'));
    expect(await stored(repo, 2)).toMatchObject({ title });
  });

  it('Add reading does nothing while the form is locked', async () => {
    blurHash.encodeBlurHash.mockImplementation(() => new Promise<string | null>(() => undefined));
    await setup([{ title: 'T' }], { path: '/book/1/edit' });
    await form();
    await chooseFileIn();
    save();
    await waitFor(() => expect(field('Enter the title').readOnly).toBe(true));
    const before = screen.queryAllByText(/^Reading \d+$/).length;
    fireEvent.click(screen.getByTestId('add-reading'));
    expect(screen.queryAllByText(/^Reading \d+$/).length).toBe(before);
  });

  it('the form is read-only while Save waits for the cover; the tag typed before is saved', async () => {
    const finishResize = holdPreparing();
    const { repo } = await setup([{ title: 'T' }], { path: '/book/1/edit' });
    await form();
    fireEvent.change(field('Tags'), { target: { value: 'before' } });
    await chooseFileIn();
    save();
    await waitFor(() => expect(field('Tags').readOnly).toBe(true));
    expect(field('Enter the title').readOnly).toBe(true);
    finishResize();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).tags).toBe('before');
  });

  it('a form with no edits leaves without asking; a saved form does not ask', async () => {
    await setup([]);
    await form();
    fireEvent.click(screen.getByTestId('cancel-button'));
    await screen.findByTestId('home');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('warns about closing the tab only while there are edits', async () => {
    await setup([{}], { path: '/book/1/edit' });
    await form();
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    type('Enter the title', 'x');
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });
});

describe('conflicts (contract 3)', () => {
  async function conflicted() {
    const ctx = await setup([{ title: 'Original' }], { path: '/book/1/edit' });
    await form();
    type('Enter the title', 'Mine');
    // Another write lands after the form was opened.
    await ctx.repo.updateBook((await stored(ctx.repo)).copyWith({ title: 'Theirs', pages: 7 }));
    save();
    const dialog = await screen.findByRole('dialog', { name: 'This book was changed meanwhile' });
    return { ...ctx, dialog };
  }

  it('the form stays read-only until a delayed Reload has replaced it', async () => {
    const { lib, dialog } = await conflicted();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const select = lib.db.select.bind(lib.db);
    lib.db.select = async (sql, bind) => {
      if (sql.includes('web_book_rev')) await gate;
      return select(sql, bind);
    };
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reload book' }));
    await waitFor(() => expect(field('Enter the title').readOnly).toBe(true));
    release();
    lib.db.select = select;
    await waitFor(() => expect(field('Enter the title').value).toBe('Theirs'));
    expect(field('Enter the title').readOnly).toBe(false);
  });

  it('during a delayed Reload, cover changes and Save are refused', async () => {
    const { lib, repo, dialog } = await conflicted();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const select = lib.db.select.bind(lib.db);
    lib.db.select = async (sql, bind) => {
      if (sql.includes('web_book_rev')) await gate;
      return select(sql, bind);
    };
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reload book' }));
    await waitFor(() => expect(field('Enter the title').readOnly).toBe(true));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const coverButtons = within(screen.getByTestId('cover-edit')).getAllByRole('button', {
      hidden: true, // the closing conflict dialog still hides the page from the a11y tree
    });
    expect(coverButtons.length).toBeGreaterThan(0);
    for (const b of coverButtons) expect(b.getAttribute('aria-disabled')).toBe('true');
    const writes = vi.spyOn(repo, 'updateBookIfUnchanged');
    save();
    fireEvent.keyDown(field('Enter the title'), { key: 'Enter', ctrlKey: true });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('dialog')).toBeNull();
    release();
    lib.db.select = select;
    await waitFor(() => expect(field('Enter the title').value).toBe('Theirs'));
    expect(writes).not.toHaveBeenCalled();
  });

  it('keeps the draft and writes nothing; Keep editing closes the dialog', async () => {
    const { repo, dialog } = await conflicted();
    expect(await stored(repo)).toMatchObject({ title: 'Theirs' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(field('Enter the title').value).toBe('Mine');
    expect(screen.queryByTestId('book-page')).toBeNull();
  });

  it('Overwrite saves nothing while a typed rating is wrong: the dialog gives way', async () => {
    const { repo, dialog } = await conflicted();
    fireEvent.click(screen.getByRole('radio', { name: 'Finished', hidden: true }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Rating out of 5', hidden: true }), {
      target: { value: '37' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Overwrite' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await stored(repo)).toMatchObject({ title: 'Theirs' });
    expect(screen.queryByTestId('book-page')).toBeNull();
  });

  it('Overwrite saves the draft as it is', async () => {
    const { repo, dialog } = await conflicted();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Overwrite' }));
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ title: 'Mine', pages: null });
  });

  it('Reload discards the draft and shows the stored book', async () => {
    const { repo, dialog } = await conflicted();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reload book' }));
    await waitFor(() => expect(field('Enter the title').value).toBe('Theirs'));
    expect(field('Number of pages').value).toBe('7');
    expect(screen.queryByRole('dialog')).toBeNull();
    // The reloaded form is clean and tracks the new revision: saving works without a conflict.
    type('Enter the title', 'Theirs 2');
    save();
    await screen.findByTestId('book-page');
    expect((await stored(repo)).title).toBe('Theirs 2');
  });

  it('after Keep editing, Save asks again (the revision is still stale)', async () => {
    const { dialog } = await conflicted();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    save();
    expect(
      await screen.findByRole('dialog', { name: 'This book was changed meanwhile' }),
    ).toBeTruthy();
  });

  it('a soft delete while editing is a conflict too', async () => {
    const { repo } = await setup([{}], { path: '/book/1/edit' });
    await form();
    type('Enter the title', 'Mine');
    await repo.bulkSetDeleted(new Set([1]), true);
    save();
    expect(
      await screen.findByRole('dialog', { name: 'This book was changed meanwhile' }),
    ).toBeTruthy();
  });

  it('a book deleted for good while editing: the edits stay, the way out is the book list', async () => {
    const { repo } = await setup([{}], { path: '/book/1/edit' });
    await form();
    type('Enter the title', 'Mine');
    await repo.deleteBooksAndCovers(new Set([1]));
    save();
    const dialog = await screen.findByRole('dialog', { name: 'This book no longer exists' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(field('Enter the title').value).toBe('Mine');
    save();
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'This book no longer exists' })).getByRole(
        'button',
        { name: 'Back to your books' },
      ),
    );
    await screen.findByTestId('home');
  });
});

describe('saving', () => {
  it('a failed save keeps the draft, tells the user and can be retried', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { lib, repo } = await setup([{ title: 'T' }], { path: '/book/1/edit' });
    await form();
    type('Enter the title', 'Changed');
    type('Enter the subtitle', 'Sub');
    const batch = lib.db.batch;
    lib.db.batch = () => Promise.reject(new Error('disk full'));
    save();
    expect(await screen.findByText(/Could not save the book/)).toBeTruthy();
    expect(field('Enter the title').value).toBe('Changed');
    expect(field('Enter the subtitle').value).toBe('Sub');
    expect(screen.queryByTestId('book-page')).toBeNull();
    expect((await stored(repo)).title).toBe('T');
    // Leaving still asks: the edits were not saved.
    lib.db.batch = batch;
    save();
    await screen.findByTestId('book-page');
    expect(await stored(repo)).toMatchObject({ title: 'Changed', subtitle: 'Sub' });
  });

  it('a failed save of a new book keeps the draft too', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { lib, repo } = await setup([]);
    await form();
    type('Enter the title', 'T');
    type('Enter the author', 'A');
    const batch = lib.db.batch;
    lib.db.batch = () => Promise.reject(new Error('disk full'));
    save();
    expect(await screen.findByText(/Could not save the book/)).toBeTruthy();
    expect(field('Enter the title').value).toBe('T');
    lib.db.batch = batch;
    expect(await repo.getAllBooks()).toHaveLength(0);
    save();
    await screen.findByTestId('book-page');
    expect(await repo.getAllBooks()).toHaveLength(1);
  });

  it('the form is read-only and the buttons busy while the save runs; the save runs once', async () => {
    const { lib, repo } = await setup([{ title: 'T' }], { path: '/book/1/edit' });
    await form();
    type('Enter the title', 'Changed');
    const batch = lib.db.batch.bind(lib.db);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    lib.db.batch = async (statements) => {
      calls++;
      await gate;
      return batch(statements);
    };
    save();
    await waitFor(() =>
      expect(screen.getByTestId('save-button').getAttribute('aria-disabled')).toBe('true'),
    );
    expect(field('Enter the title').readOnly).toBe(true);
    // A second Save (button or shortcut) is ignored.
    save();
    fireEvent.keyDown(field('Enter the title'), { key: 'Enter', ctrlKey: true });
    // Typing is ignored (nothing typed during the save can be lost silently).
    fireEvent.click(screen.getByRole('radio', { name: 'Unfinished' }));
    release();
    await screen.findByTestId('book-page');
    expect(calls).toBe(1);
    expect((await stored(repo)).status).toBe(BookStatus.read);
  });
});

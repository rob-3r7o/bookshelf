// P9-2: noting where the reader is, on the book screen and on the cards.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isEditing } from '../../src/logic/open-editors';
import type { BookInit } from '../../src/model/book';
import { parseProgress, progressToString } from '../../src/model/progress-entry';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { BookScreen } from '../../src/ui/book-screen/book-screen';
import { ProgressLine } from '../../src/ui/common/progress-line';
import { memoryLibrary } from '../helpers/library';
import { BookStatus, DartDateTime, Reading, makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
});
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('dir');
});

async function setup(init: Partial<BookInit>) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  await repo.insertBook(
    makeBook(0, { id: null, status: BookStatus.inProgress, pages: 300, ...init }),
  );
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
  await screen.findByTestId('book-status-detail');
  return repo;
}

const stored = async (repo: Repository) => progressToString((await repo.getBook(1))!.progress);
const openDialog = async () => {
  fireEvent.click(screen.getByTestId('update-progress'));
  return screen.findByRole('dialog', { name: 'Reading progress' });
};
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('the book screen', () => {
  it('notes a page and shows it with the percentage', async () => {
    const repo = await setup({});
    expect(screen.getByTestId('update-progress').textContent).toBe('Add progress');
    await openDialog();
    type('Current page', '120');
    save();
    expect((await screen.findByTestId('progress-line')).textContent).toBe('Page 120 of 300 · 40%');
    expect(await stored(repo)).toMatch(/^\d{4}-\d\d-\d\d\|120$/);
    expect(screen.getByTestId('update-progress').textContent).toBe('Update progress');
    expect(
      screen.getByRole('progressbar', { name: 'Reading progress' }).getAttribute('aria-valuetext'),
    ).toBe('Page 120 of 300 · 40%');
  });

  it('refuses what is not a page of the book, and writes nothing', async () => {
    const repo = await setup({});
    await openDialog();
    for (const wrong of ['', '301', '-1', '12.5', 'abc']) {
      type('Current page', wrong);
      screen.getByRole('button', { name: 'Save' }).focus();
      save();
      expect(screen.getByLabelText('Current page').getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(screen.getByLabelText('Current page'));
    }
    expect(screen.getByText('Enter a whole number from 0 to 300.')).toBeTruthy();
    expect(await stored(repo)).toBeNull();
  });

  it('changes between pages and percentage and keeps the place', async () => {
    const repo = await setup({ progress: parseProgress('2026-01-01|150') });
    await openDialog();
    expect(screen.getByLabelText<HTMLInputElement>('Current page').value).toBe('150');
    fireEvent.click(screen.getByRole('button', { name: 'Percent' }));
    expect(screen.getByLabelText<HTMLInputElement>('Percentage read').value).toBe('50');
    type('Percentage read', '60');
    save();
    await waitFor(async () => expect(await stored(repo)).toMatch(/^2026-01-01\|150;.*\|60%$/));
  });

  it('asks for a percentage when the pages are not known', async () => {
    await setup({ pages: null });
    await openDialog();
    expect(screen.getByLabelText('Percentage read')).toBeTruthy();
  });

  it('what came from another device meanwhile is said, and replaced only by a second Save', async () => {
    const today = new Date().toLocaleDateString('sv');
    const repo = await setup({});
    await openDialog();
    expect(isEditing()).toBe(true);
    type('Current page', '80');
    const arrives = async (progress: string) =>
      repo.updateBook((await repo.getBook(1))!.copyWith({ progress: parseProgress(progress) }));
    await arrives(`${today}|120`);
    await screen.findByTestId('progress-line');
    save();
    const said = await screen.findByRole('alert');
    expect(said.textContent).toBe(
      'Meanwhile your progress has changed to Page 120 of 300 · 40%. Press Save again to note yours.',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Current page').value).toBe('80');
    expect(await stored(repo)).toBe(`${today}|120`);
    // Another one after that is asked about again.
    await arrives(`${today}|45%`);
    await waitFor(() => expect(screen.getByTestId('progress-line').textContent).toBe('45%'));
    save();
    await waitFor(() => expect(said.textContent).toContain('45%'));
    expect(await stored(repo)).toBe(`${today}|45%`);
    save();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await stored(repo)).toBe(`${today}|80`);
    expect(isEditing()).toBe(false);
  });

  it('a book that is not in progress any more: says that it was not saved, and keeps the text', async () => {
    const repo = await setup({});
    await openDialog();
    type('Current page', '80');
    await repo.updateBook((await repo.getBook(1))!.copyWith({ status: BookStatus.unfinished }));
    await waitFor(() => expect(screen.queryByTestId('update-progress')).toBeNull());
    save();
    expect(await screen.findByText('Could not save the change. Please try again.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Current page').value).toBe('80');
    expect(await stored(repo)).toBeNull();
    expect((await repo.getBook(1))!.status).toBe(BookStatus.unfinished);
  });

  it('goes on to finishing the book at its last page', async () => {
    const repo = await setup({});
    await openDialog();
    type('Current page', '300');
    save();
    await screen.findByRole('dialog', { name: 'Rate this book' });
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(async () => expect((await repo.getBook(1))!.status).toBe(BookStatus.read));
    // Nothing of it is shown for a finished book.
    await waitFor(() => expect(screen.queryByTestId('reading-progress')).toBeNull());
  });

  it('tells when the book will probably be finished', async () => {
    const day = (ago: number) => {
      const d = new Date();
      d.setDate(d.getDate() - ago);
      return DartDateTime.local(d.getFullYear(), d.getMonth() + 1, d.getDate());
    };
    const iso = day(0).toIso8601String().slice(0, 10);
    const book = {
      readings: [new Reading(day(4), null)],
      progress: parseProgress(`${iso}|150`),
    };
    await setup(book);
    expect(screen.getByTestId('progress-estimate').textContent).toMatch(
      /^At this pace you will finish on .+ \d+, \d{4}\.$/,
    );
    cleanup();
    // An Arabic date in the English sentence stays in one piece.
    document.documentElement.dir = 'rtl';
    await setup(book);
    expect(screen.getByTestId('progress-estimate').textContent).toMatch(
      /finish on \u2068.+ \d+, \d{4}\u2069\.$/,
    );
  });

  it('is only for books in progress', async () => {
    await setup({ status: BookStatus.forLater, progress: parseProgress('2026-01-01|150') });
    expect(screen.queryByTestId('reading-progress')).toBeNull();
  });
});

describe('ProgressLine', () => {
  const line = (init: Partial<BookInit>) => {
    render(<ProgressLine book={makeBook(1, init)} small />);
    return screen.queryByTestId('progress-line')?.textContent;
  };
  it('shows nothing without progress', () => expect(line({})).toBeUndefined());
  it.each([null, 0])('shows the page alone when the pages are not known (%s)', (pages) => {
    expect(line({ pages, progress: parseProgress('2026-01-01|40') })).toBe('Page 40');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
  it('shows the percentage alone when that was given', () =>
    expect(line({ progress: parseProgress('2026-01-01|40%') })).toBe('40%'));
});

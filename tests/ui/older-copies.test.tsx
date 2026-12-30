// @vitest-environment jsdom
// "Books from earlier copies" (plans/sync/older-copies.md): what the dialog shows and hands on. What is
// read and written is played here; tests/logic/sync/older-copies.test.ts has the real thing, and
// e2e/phase-13/older-copies.spec.ts both together.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CopyList, MissingBook, OlderCopies } from '../../src/logic/sync/older-copies';
import { Book } from '../../src/model/book';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
  type AppStores,
} from '../../src/ui/app-shell/app-stores';
import { OlderCopiesDialog } from '../../src/ui/settings-screen/older-copies-dialog';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { book, uuid } from '../core/merge/books';

const played = vi.hoisted(() => ({
  made: vi.fn(),
  list: vi.fn<OlderCopies['list']>(),
  open: vi.fn<OlderCopies['open']>(),
  add: vi.fn<OlderCopies['add']>(),
}));
vi.mock('../../src/logic/sync/older-copies', () => ({
  OlderCopies: class {
    constructor(...args: unknown[]) {
      played.made(...args.slice(1));
    }
    list = played.list;
    open = played.open;
    add = played.add;
  },
}));

const copyOf = (number: number) => ({
  number,
  generation: 0,
  schema: 9,
  at: Date.UTC(2026, 11, number, 12),
  size: 1,
});
const LIST: CopyList = { kind: 'ok', copies: [copyOf(3), copyOf(2)], isBehind: false };
const missing = (n: number, isDouble = false, status = 0): MissingBook => ({
  book: book({
    uuid: uuid(n),
    title: `Book ${n}`,
    author: 'Ann',
    status: status as Book['status'],
  }),
  isDouble,
});

let lib: TestLibrary;
let stores: AppStores;
const onClose = vi.fn();
const onSignIn = vi.fn();
beforeEach(async () => {
  lib = await memoryLibrary();
  stores = createAppStores(lib, { storage: null, warn: () => undefined });
  played.list.mockResolvedValue(LIST);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const page = () => (
  <AppLibraryContext.Provider value={lib}>
    <AppStoresContext.Provider value={stores}>
      <OlderCopiesDialog
        canSyncCovers={false}
        open
        link="l"
        accountId="a1"
        onClose={onClose}
        onClosed={() => undefined}
        onSignIn={onSignIn}
      />
    </AppStoresContext.Provider>
  </AppLibraryContext.Provider>
);
async function show(whole = <MemoryRouter>{page()}</MemoryRouter>) {
  render(whole);
  await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
  return screen.getByRole('dialog', { name: 'Books from earlier copies' });
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) =>
  act(async () => {
    const element = button(name);
    element.focus();
    fireEvent.click(element);
    await Promise.resolve();
  });
const copies = () => screen.getAllByRole('button', { name: /^Copy of / });
const openFirst = () =>
  act(async () => {
    fireEvent.click(copies()[0]!);
    await Promise.resolve();
  });
const said = () => screen.getByRole('status').textContent;
const box = (name: string | RegExp) => screen.getByRole<HTMLInputElement>('checkbox', { name });

it('from the copies to the books, and to what was added', async () => {
  const books = [missing(1), missing(2, true, 2), missing(3)];
  played.open.mockResolvedValue({ kind: 'ok', missing: books });
  const dialog = await show();
  expect(played.made).toHaveBeenCalledWith('l', 'a1');
  expect(copies()).toHaveLength(2);
  expect(document.activeElement?.textContent).toMatch(/nothing that is here is changed/);
  await openFirst();
  expect(played.open.mock.calls[0]![0]).toEqual(copyOf(3));
  expect(document.activeElement?.textContent).toMatch(/^Copy of /);
  expect(dialog.textContent).toContain('Books in it that are not here: 3');
  await waitFor(() => expect(said()).toBe('Books in it that are not here: 3'));
  expect(dialog.textContent).toContain('the trash has its own “Restore book”');
  expect(within(dialog).getByRole('link', { name: 'Trash' }).getAttribute('href')).toBe('/trash');

  // Nothing is ticked at the start.
  for (const one of screen.getAllByRole<HTMLInputElement>('checkbox'))
    expect(one.checked).toBe(false);
  expect(box(/^Book 1, Ann Finished$/)).toBeTruthy();
  expect(box(/^Book 2, Ann For later Maybe a double/)).toBeTruthy();
  const add = button('Add to my library: 0');
  expect(add.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(add);
  expect(played.add).not.toHaveBeenCalled();
  fireEvent.click(box('Select all'));
  expect(button('Add to my library: 3')).toBeTruthy();
  fireEvent.click(box(/^Book 2/));
  expect(box('Select all').dataset.indeterminate).toBe('true');

  let end!: (value: Awaited<ReturnType<OlderCopies['add']>>) => void;
  played.add.mockReturnValue(new Promise((resolve) => (end = resolve)));
  await press('Add to my library: 2');
  // A library job: syncing by itself waits for it.
  expect(stores.jobs.getState().job).toEqual({ kind: 'add-books' });
  expect(played.add).toHaveBeenCalledWith([books[0]!.book, books[2]!.book]);
  // Twice, or left, or changed: not while it is written.
  await press('Add to my library: 2');
  fireEvent.click(box('Select all'));
  await press('Close');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(played.add).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => {
    end({ kind: 'added', books: [books[0]!.book.copyWith({ id: 71 })], leftOut: 1 });
    await Promise.resolve();
  });
  expect(document.activeElement?.textContent).toBe('Books added: 1');
  expect(dialog.textContent).toContain('already in the library: 1');
  // To its own page: on the shelves a tab or a filter could hide it.
  expect(screen.getByRole('link', { name: 'Book 1, Ann' }).getAttribute('href')).toBe('/book/71');
  await press('Other copies');
  expect(copies()).toHaveLength(2);
  await press('Close');
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('a long list is drawn in parts, and all of it can be ticked', async () => {
  const books = Array.from({ length: 120 }, (_, i) => missing(i + 1));
  played.open.mockResolvedValue({ kind: 'ok', missing: books });
  await show();
  await openFirst();
  expect(screen.getAllByRole('listitem')).toHaveLength(50);
  fireEvent.click(box('Select all'));
  expect(button('Add to my library: 120')).toBeTruthy();
  await press('Show more (70)');
  expect(document.activeElement).toBe(screen.getAllByRole('listitem')[50]);
  await press('Show more (20)');
  expect(screen.getAllByRole('listitem')).toHaveLength(120);
  expect(document.activeElement).toBe(screen.getAllByRole('listitem')[100]);
});

it('says when there is no copy, nothing is missing, or something newer is online', async () => {
  played.list.mockResolvedValue({ kind: 'ok', copies: [], isBehind: true });
  const dialog = await show();
  const newer = /^Nothing earlier can be shown yet: .* Press “Sync now”, then look again\.$/;
  expect(within(dialog).getAllByText(newer).length).toBeGreaterThan(0);
  expect(dialog.textContent).not.toContain('There are no earlier copies online yet.');
  await waitFor(() => expect(said()).toMatch(newer));
  cleanup();
  played.list.mockResolvedValue({ kind: 'ok', copies: [], isBehind: false });
  await show();
  await waitFor(() => expect(said()).toBe('There are no earlier copies online yet.'));
  cleanup();
  played.list.mockResolvedValue({ ...LIST, isBehind: true });
  await show();
  expect(copies()).toHaveLength(2);
  await waitFor(() => expect(said()).toContain('“Sync now” brings it'));
  cleanup();
  played.list.mockResolvedValue(LIST);
  played.open.mockResolvedValue({ kind: 'ok', missing: [] });
  const other = await show();
  await openFirst();
  expect(other.textContent).toContain('Books in it that are not here: 0');
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull();
});

it.each([
  ['another-account', /synced with another account/],
  ['unavailable', /cannot be reached right now/],
  ['too-many', /try again tomorrow/],
  ['damaged', /cannot be read\. Choose another one/],
  ['newer', /newer version of Bookshelf/],
  ['outdated', /has changed meanwhile, so nothing was done/],
] as const)('a copy that cannot be opened: %s', async (kind, text) => {
  played.open.mockResolvedValue({ kind });
  await show();
  await openFirst();
  expect(screen.getByRole('note').textContent).toMatch(text);
  // It stands above the list, which can be long: the focus brings it into view, and reads it.
  expect(document.activeElement).toBe(screen.getByRole('note'));
  expect(copies()).toHaveLength(2);
  played.open.mockResolvedValue({ kind: 'ok', missing: [missing(1)] });
  await openFirst();
  expect(screen.queryByRole('note')).toBeNull();
});

it('a copy that is gone meanwhile: the list is read again, and says so', async () => {
  played.open.mockResolvedValue({ kind: 'pruned' });
  await show();
  played.list.mockResolvedValue({ ...LIST, copies: [copyOf(2)] });
  await openFirst();
  await waitFor(() => expect(copies()).toHaveLength(1));
  expect(screen.getByRole('note').textContent).toMatch(/not online any more/);
  expect(document.activeElement).toBe(screen.getByRole('note'));
  // Nor can the list be read again: another message, and a new element, so that it is read out.
  let end!: (answer: { kind: 'unavailable' }) => void;
  played.list.mockReturnValue(new Promise((resolve) => (end = resolve)));
  await openFirst();
  const first = await screen.findByText(/not online any more/);
  await act(async () => {
    end({ kind: 'unavailable' });
    await Promise.resolve();
  });
  const second = screen.getByRole('note');
  expect(second.textContent).toMatch(/cannot be reached right now/);
  expect(second.contains(first)).toBe(false);
  expect(document.activeElement).toBe(second);
  expect(copies()).toHaveLength(1);
});

it('the list was not read: again, or signing in again', async () => {
  played.list.mockResolvedValueOnce({ kind: 'unavailable' });
  await show();
  await press('Try again');
  await waitFor(() => expect(copies()).toHaveLength(2));
  expect(screen.queryByRole('note')).toBeNull();
  expect(document.activeElement?.textContent).toMatch(/nothing that is here is changed/);
  cleanup();
  played.list.mockResolvedValueOnce({ kind: 'signed-out' });
  await show();
  await press('Sign in again');
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onSignIn).toHaveBeenCalledTimes(1);
});

it('the list is not read again and again, each time for another reason: the focus stays', async () => {
  played.list.mockResolvedValueOnce({ kind: 'unavailable' });
  await show();
  const again = button('Try again');
  played.list.mockResolvedValueOnce({ kind: 'too-many' });
  await press('Try again');
  await waitFor(() => expect(screen.getByRole('note').textContent).toMatch(/try again tomorrow/));
  expect(document.activeElement).toBe(again);
  await waitFor(() => expect(said()).toMatch(/try again tomorrow/));
  // Now the button goes too: the reader has to sign in.
  played.list.mockResolvedValueOnce({ kind: 'signed-out' });
  await press('Try again');
  await waitFor(() => expect(button('Sign in again')).toBeTruthy());
  expect(document.activeElement).toBe(screen.getByRole('note'));
});

it('not added: says why, and what was ticked stays', async () => {
  played.open.mockResolvedValue({ kind: 'ok', missing: [missing(1)] });
  await show();
  await openFirst();
  fireEvent.click(box(/^Book 1/));
  played.add.mockResolvedValueOnce({ kind: 'too-big' });
  await press('Add to my library: 1');
  expect(screen.getByRole('note').textContent).toMatch(
    /too big to be synced, so nothing was added/,
  );
  // It stands above the list, which can be long: the focus brings it into view.
  expect(document.activeElement).toBe(screen.getByRole('note'));
  expect(box(/^Book 1/).checked).toBe(true);
  played.add.mockResolvedValueOnce({ kind: 'unknown-size' });
  await press('Add to my library: 1');
  expect(screen.getByRole('note').textContent).toMatch(/not known whether these books still fit/);
  expect(document.activeElement).toBe(screen.getByRole('note'));
  played.add.mockRejectedValueOnce(new Error('boom'));
  await press('Add to my library: 1');
  await waitFor(() =>
    expect(screen.getByRole('note').textContent).toMatch(/Something went wrong\. Try again/),
  );
  expect(document.activeElement).toBe(screen.getByRole('note'));
  expect(box(/^Book 1/).checked).toBe(true);
  expect(stores.jobs.getState().job).toBeNull();
});

it('while the books are written the page cannot be left, by a link or by Back', async () => {
  played.open.mockResolvedValue({ kind: 'ok', missing: [missing(1)] });
  const router = createMemoryRouter(
    [
      { path: '/', element: page() },
      { path: '*', element: <p>elsewhere</p> },
    ],
    { initialEntries: ['/before', '/'], initialIndex: 1 },
  );
  await show(<RouterProvider router={router} />);
  await openFirst();
  fireEvent.click(box(/^Book 1/));
  let end!: (value: Awaited<ReturnType<OlderCopies['add']>>) => void;
  played.add.mockReturnValue(new Promise((resolve) => (end = resolve)));
  await press('Add to my library: 1');
  expect(screen.queryByRole('link')).toBeNull();
  await act(() => router.navigate(-1));
  await act(() => router.navigate('/trash'));
  expect(router.state.location.pathname).toBe('/');
  await act(async () => {
    end({ kind: 'added', books: [missing(1).book.copyWith({ id: 5 })], leftOut: 0 });
    await Promise.resolve();
  });
  expect(document.activeElement?.textContent).toBe('Books added: 1');
  await act(() => router.navigate(-1));
  expect(router.state.location.pathname).toBe('/before');
});

it('many added books: drawn in parts, each with a link of its own', async () => {
  const books = Array.from({ length: 60 }, (_, i) => missing(i + 1));
  played.open.mockResolvedValue({ kind: 'ok', missing: books });
  await show();
  await openFirst();
  fireEvent.click(box('Select all'));
  const added = books.map(({ book: one }, i) => one.copyWith({ id: i + 100 }));
  played.add.mockResolvedValue({ kind: 'added', books: added, leftOut: 0 });
  await press('Add to my library: 60');
  expect(screen.getAllByRole('link')).toHaveLength(50);
  await press('Show more (10)');
  expect(document.activeElement).toBe(screen.getAllByRole('listitem')[50]);
  expect(screen.getAllByRole('link').at(-1)!.getAttribute('href')).toBe('/book/159');
});

it('waits for another job', async () => {
  played.open.mockResolvedValue({ kind: 'ok', missing: [missing(1)] });
  const dialog = await show();
  await openFirst();
  fireEvent.click(box(/^Book 1/));
  act(() => stores.jobs.setState({ job: { kind: 'csv-import' } }));
  expect(dialog.textContent).toContain('Importing. Keep this page open.');
  await press('Add to my library: 1');
  expect(played.add).not.toHaveBeenCalled();
});

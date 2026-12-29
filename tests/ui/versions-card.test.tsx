// The other versions of a book (plans/sync/merge.md) on its page: use, delete, undo and the focus.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { OtherVersion } from '../../src/model/other-version';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { BookScreen } from '../../src/ui/book-screen/book-screen';
import { memoryLibrary } from '../helpers/library';
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

await import('../../src/ui/book-screen/versions-card');

beforeEach(() => {
  setViewportWidth(1440);
  window.scrollTo = () => undefined;
});
afterEach(cleanup);

const changed = '2026-01-02T10:00:00.000';
const VERSIONS: OtherVersion[] = [
  { values: { notes: 'the other note' }, changed },
  { values: { status: 2 }, changed: '' },
  { values: { bs_series: 'Dune', bs_series_number: 1.5 }, changed },
];

async function open(versions: OtherVersion[]) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  await repo.insertBook(makeBook(0, { id: null, notes: 'the shown note', versions }));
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
  await screen.findByTestId('book-screen');
  return async () => (await repo.getBook(1))!;
}
const texts = () => screen.getAllByTestId('version').map((v) => v.textContent);
const press = (index: number, name: string) =>
  fireEvent.click(within(screen.getAllByTestId('version')[index]!).getByRole('button', { name }));

it('names the field, says what it was and when', async () => {
  await open(VERSIONS);
  const card = await screen.findByRole('region', { name: 'Other versions' });
  expect(
    within(card)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent),
  ).toEqual(['Notes', 'Status', 'Series']);
  expect(texts()[0]).toMatch(/^Notesfrom a book changed on .*2026.*the other note/);
  expect(texts()[1]).toMatch(/^StatusFor later/);
  expect(texts()[2]).toContain('Dune #1.5');
});

it('shows a version instead, and keeps the one it showed', async () => {
  const stored = await open(VERSIONS.slice(0, 1));
  await screen.findByTestId('versions-card');
  press(0, 'Use this version');
  await waitFor(() => expect(texts()[0]).toContain('the shown note'));
  expect((await stored()).notes).toBe('the other note');
  expect(await screen.findByText('Version changed')).toBeTruthy();
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Other versions' })),
  );
});

it('deletes a version, with undo; after the last one the focus goes to the status', async () => {
  const stored = await open(VERSIONS.slice(0, 2));
  await screen.findByTestId('versions-card');
  press(0, 'Delete this version');
  await waitFor(() => expect(texts()).toHaveLength(1));
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(texts()).toHaveLength(2));
  expect((await stored()).versions).toEqual(VERSIONS.slice(0, 2));
  press(0, 'Delete this version');
  await waitFor(() => expect(texts()).toHaveLength(1));
  press(0, 'Delete this version');
  await waitFor(() => expect(screen.queryByTestId('versions-card')).toBeNull());
  expect(document.activeElement).toBe(screen.getByTestId('status-box'));
  expect((await stored()).notes).toBe('the shown note');
});

it('is not there for a book without one', async () => {
  await open([]);
  expect(screen.queryByTestId('versions-card')).toBeNull();
});

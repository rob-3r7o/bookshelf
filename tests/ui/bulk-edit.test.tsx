// P2-8: bulk edit of the selection (real in-memory database): dialogs, validation, hidden
// selected books, delete confirmation and the Delete key.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BookFormat } from '../../src/core/constants/enums/book-format';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { appRoutes } from '../../src/ui/app-shell/app-routes';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { memoryLibrary } from '../helpers/library';
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(1000);
  window.scrollTo = () => undefined;
});
afterEach(cleanup);

async function setup(path = '/') {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  const input = [
    makeBook(0, { title: 'Alpha', author: 'Old A', status: BookStatus.read, publisher: 'Old P' }),
    makeBook(0, { title: 'Beta', author: 'Old B', status: BookStatus.read }),
    makeBook(0, { title: 'Gamma', author: 'Old C', status: BookStatus.read }),
    makeBook(0, { title: 'Delta', author: 'Old D', status: BookStatus.inProgress }),
  ].map((b) => Object.assign(b, { id: null }));
  const ids = await repo.insertBooks(input);
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  const stop = stores.library.getState().start();
  await stores.library.getState().load();
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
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
  await screen.findByTestId('book-collection');
  return { lib, repo, stores, ids, router, stop };
}

const select = (title: string) =>
  fireEvent.click(screen.getByRole('checkbox', { name: `Select ${title}` }));
const stored = async (repo: Repository, title: string) =>
  (await repo.getAllNotDeletedBooks()).find((b) => b.title === title);

describe('bulk edit', () => {
  it('changes the publisher of the selected books and clears the selection', async () => {
    const { repo, stores } = await setup();
    select('Alpha');
    select('Beta');
    fireEvent.click(screen.getByRole('button', { name: 'Change books publisher' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change books publisher' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Enter the publisher' }), {
      target: { value: '  New House ' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Updated successfully!')).toBeTruthy();
    expect((await stored(repo, 'Alpha'))?.publisher).toBe('New House');
    expect((await stored(repo, 'Beta'))?.publisher).toBe('New House');
    expect((await stored(repo, 'Gamma'))?.publisher).toBeNull();
    expect([...stores.selected.getState().ids]).toEqual([]);
  });

  it('changes the author', async () => {
    const { repo } = await setup();
    select('Gamma');
    fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change books author' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Enter the author' }), {
      target: { value: 'New Author' },
    });
    fireEvent.submit(dialog.querySelector('form')!);
    await screen.findByText('Updated successfully!');
    expect((await stored(repo, 'Gamma'))?.author).toBe('New Author');
    expect((await stored(repo, 'Alpha'))?.author).toBe('Old A');
  });

  it.each([
    ['Change books author', 'Enter the author', 'Author cannot be empty'],
    ['Change books publisher', 'Enter the publisher', 'Publisher cannot be empty'],
  ])(
    '%s with empty or blank text shows a message and writes nothing',
    async (button, field, message) => {
      const { repo, stores } = await setup();
      select('Alpha');
      fireEvent.click(screen.getByRole('button', { name: button }));
      const dialog = await screen.findByRole('dialog', { name: button });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(within(dialog).getByText(message)).toBeTruthy();
      fireEvent.change(within(dialog).getByRole('textbox', { name: field }), {
        target: { value: '   ' },
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(within(dialog).getByText(message)).toBeTruthy();
      expect((await stored(repo, 'Alpha'))?.author).toBe('Old A');
      expect((await stored(repo, 'Alpha'))?.publisher).toBe('Old P');
      expect([...stores.selected.getState().ids]).toHaveLength(1); // selection kept
      expect(screen.queryByText('Updated successfully!')).toBeNull();
      // Typing clears the message.
      fireEvent.change(within(dialog).getByRole('textbox', { name: field }), {
        target: { value: 'x' },
      });
      expect(within(dialog).queryByText(message)).toBeNull();
    },
  );

  it('changes the format', async () => {
    const { repo } = await setup();
    select('Alpha');
    select('Beta');
    fireEvent.click(screen.getByRole('button', { name: 'Change books format' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change books format' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Audiobook' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByText('Updated successfully!');
    expect((await stored(repo, 'Alpha'))?.bookFormat).toBe(BookFormat.audiobook);
    expect((await stored(repo, 'Beta'))?.bookFormat).toBe(BookFormat.audiobook);
    expect((await stored(repo, 'Gamma'))?.bookFormat).toBe(BookFormat.paperback);
  });

  it('soft deletes after confirming; No keeps everything', async () => {
    const { repo, stores } = await setup();
    select('Alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Delete books' }));
    let dialog = await screen.findByRole('dialog', { name: 'Delete selected books?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'No' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await repo.getAllNotDeletedBooks()).map((b) => b.title)).toContain('Alpha');
    expect([...stores.selected.getState().ids]).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Delete books' }));
    dialog = await screen.findByRole('dialog', { name: 'Delete selected books?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }));
    await screen.findByText('Updated successfully!');
    expect((await repo.getAllNotDeletedBooks()).map((b) => b.title)).not.toContain('Alpha');
    expect((await repo.getDeletedBooks()).map((b) => b.title)).toEqual(['Alpha']);
    expect([...stores.selected.getState().ids]).toEqual([]);
  });

  it('the Delete key opens the confirmation', async () => {
    await setup();
    fireEvent.keyDown(document.body, { key: 'Delete' });
    expect(screen.queryByRole('dialog')).toBeNull(); // nothing selected
    select('Beta');
    fireEvent.keyDown(document.body, { key: 'Delete' });
    expect(await screen.findByRole('dialog', { name: 'Delete selected books?' })).toBeTruthy();
  });

  it('applies to selected books that are not visible, and says so', async () => {
    const { repo, stores } = await setup();
    select('Alpha');
    fireEvent.click(screen.getByRole('tab', { name: 'In progress' }));
    select('Delta');
    await waitFor(() =>
      expect(screen.getByTestId('selection-count').textContent).toBe('2 selected (1 not visible)'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change books author' });
    expect(within(dialog).getByTestId('bulk-hidden-note').textContent).toContain(
      '1 selected books',
    );
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Enter the author' }), {
      target: { value: 'Everyone' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByText('Updated successfully!');
    expect((await stored(repo, 'Alpha'))?.author).toBe('Everyone'); // hidden one changed too
    expect((await stored(repo, 'Delta'))?.author).toBe('Everyone');
    expect((await stored(repo, 'Beta'))?.author).toBe('Old B');
    expect([...stores.selected.getState().ids]).toEqual([]);
  });

  it('shows no note when everything selected is visible', async () => {
    await setup();
    select('Alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Delete books' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete selected books?' });
    expect(within(dialog).queryByTestId('bulk-hidden-note')).toBeNull();
  });

  it('reports a failed write and keeps the selection', async () => {
    const { lib, stores } = await setup();
    select('Alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change books author' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Enter the author' }), {
      target: { value: 'X' },
    });
    const failing = new Error('disk full');
    lib.db.batch = () => Promise.reject(failing);
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      await Promise.resolve();
    });
    expect(await screen.findByText('Could not update books details')).toBeTruthy();
    expect([...stores.selected.getState().ids]).toHaveLength(1);
  });

  it('uses a speed dial instead of toolbar buttons on phones', async () => {
    setViewportWidth(390);
    await setup();
    select('Alpha');
    expect(screen.getByTestId('bulk-speed-dial')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Add book' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Selected' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete books' }));
    expect(await screen.findByRole('dialog', { name: 'Delete selected books?' })).toBeTruthy();
  });
});

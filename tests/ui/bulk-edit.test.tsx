// P2-8: bulk edit of the selection (real in-memory database): dialogs, validation, hidden
// selected books, delete confirmation and the Delete key.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BookFormat } from '../../src/core/constants/enums/book-format';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import type { Library } from '../../src/core/helpers/backup/backup-general';
import type { BookGenre } from '../../src/model/book-genre';
import { isEditing } from '../../src/logic/open-editors';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
  reconcileSelectionWithLibrary,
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
  Element.prototype.scrollIntoView = () => undefined; // jsdom has none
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
  reconcileSelectionWithLibrary(stores); // as the app's provider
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
  fireEvent.click(screen.getByRole('link', { name: title }), { ctrlKey: true });
const stored = async (repo: Repository, title: string) =>
  (await repo.getAllNotDeletedBooks()).find((b) => b.title === title);

const focused = () => document.activeElement;
const link = (title: string) => screen.getByRole('link', { name: new RegExp(title) });

describe('the focus after a selection', () => {
  const finish = async (dialog: HTMLElement, button: string) => {
    fireEvent.click(within(dialog).getByRole('button', { name: button }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  };

  it('goes to the book it was on, also when its author has changed', async () => {
    await setup();
    link('Beta').focus();
    fireEvent.keyDown(link('Beta'), { key: ' ' });
    const button = screen.getByRole('button', { name: 'Change books author' });
    button.focus();
    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'New' } });
    await finish(dialog, 'Save');
    await waitFor(() => expect(focused()).toBe(link('Beta')));
  });

  it('goes back to the button when nothing was done', async () => {
    await setup();
    select('Beta');
    const button = screen.getByRole('button', { name: 'Change books author' });
    button.focus();
    fireEvent.click(button);
    await finish(await screen.findByRole('dialog'), 'Cancel');
    expect(focused()).toBe(button);
  });

  it('goes to another book after a delete, and to the tab when none is left', async () => {
    await setup();
    link('Beta').focus();
    fireEvent.keyDown(link('Beta'), { key: ' ' });
    fireEvent.keyDown(link('Beta'), { key: 'Delete' });
    await finish(await screen.findByRole('dialog'), 'Yes');
    await waitFor(() => expect(focused()?.hasAttribute('data-book-link')).toBe(true));
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'Delete' });
    await finish(await screen.findByRole('dialog'), 'Yes');
    await waitFor(() => expect(focused()).toBe(screen.getByRole('tab', { name: /Finished/ })));
  });

  it('goes to a book when the button that ends the selection is gone', async () => {
    await setup();
    select('Gamma');
    const clear = screen.getByRole('button', { name: 'Clear selection' });
    clear.focus();
    fireEvent.click(clear);
    await waitFor(() => expect(focused()?.hasAttribute('data-book-link')).toBe(true));
  });
});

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

  it.each(['Change books author', 'Change books format', 'Delete books'])(
    'nothing is synced under it: %s',
    async (name) => {
      await setup();
      select('Alpha');
      expect(isEditing()).toBe(false);
      fireEvent.click(screen.getByRole('button', { name }));
      const dialog = await screen.findByRole('dialog');
      expect(isEditing()).toBe(true);
      fireEvent.keyDown(dialog, { key: 'Escape' });
      await waitFor(() => expect(isEditing()).toBe(false));
    },
  );

  it('nothing is synced before it is written, also when the page is left', async () => {
    const { lib, repo } = await setup();
    select('Alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Delete books' }));
    const dialog = await screen.findByRole('dialog');
    const batch = lib.db.batch.bind(lib.db);
    let goOn: () => void = () => undefined;
    lib.db.batch = async (statements) => {
      await new Promise<void>((resolve) => (goOn = resolve));
      return batch(statements);
    };
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }));
    cleanup();
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(isEditing()).toBe(true);
    goOn();
    await waitFor(() => expect(isEditing()).toBe(false));
    expect(await stored(repo, 'Alpha')).toBeUndefined(); // in the trash
  });

  describe('syncing has written while the dialog was opened', () => {
    /** Straight into the database, as an exchange that was under way: nothing on the screen tells. */
    const arrives = (lib: Library, sql: string, bind: (string | number)[]) =>
      lib.db.batch([{ sql: `${sql} WHERE title = ?`, bind }]);

    const save = async (dialog: HTMLElement) => {
      const button = within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Save' });
      await waitFor(() => expect(button.disabled).toBe(false), { timeout: 3000 });
      fireEvent.click(button);
    };

    it.each([
      ['Change books author', 'author', 'From afar'],
      ['Change books publisher', 'publisher', 'From afar'],
      ['Change series', 'bs_series', 'From afar'],
      ['Change books format', 'book_type', 'ebook'],
    ])(
      '%s: nothing is written, what was typed stays, and it is said',
      async (name, column, value) => {
        const { lib, repo, stores } = await setup();
        select('Alpha');
        select('Beta');
        fireEvent.click(screen.getByRole('button', { name }));
        const dialog = await screen.findByRole('dialog');
        await arrives(lib, `UPDATE booksTable SET ${column} = ?`, [value, 'Alpha']);
        const before = await lib.db.select('SELECT * FROM booksTable');
        const field = within(dialog).queryByRole<HTMLInputElement>('textbox');
        if (field) fireEvent.change(field, { target: { value: 'Mine' } });
        else fireEvent.click(within(dialog).getByRole('radio', { name: /Audio/ }));
        await save(dialog);
        const note = await within(dialog).findByText(/^Meanwhile 1 of these books/);
        expect(note.textContent).toContain('Alpha');
        expect(note.textContent).not.toContain('Beta');
        expect(await lib.db.select('SELECT * FROM booksTable')).toEqual(before);
        expect([...stores.selected.getState().ids]).toHaveLength(2);
        if (field) expect(field.value).toBe('Mine');
        expect(isEditing()).toBe(true);
        // Once more: the reader knows of it now.
        await save(dialog);
        await screen.findByText('Updated successfully!');
        const after = await lib.db.select('SELECT * FROM booksTable');
        expect(after[0]![column]).toBe(field ? 'Mine' : 'audiobook');
        expect(after[1]![column]).toBe(after[0]![column]);
        expect(await stored(repo, 'Gamma')).toBeDefined();
      },
    );

    it('the second click of a double click does not agree to it', async () => {
      const { lib, repo } = await setup();
      select('Alpha');
      fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
      const dialog = await screen.findByRole('dialog');
      await arrives(lib, 'UPDATE booksTable SET author = ?', ['From afar', 'Alpha']);
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Mine' } });
      await save(dialog);
      await within(dialog).findByText(/^Meanwhile/);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      fireEvent.submit(dialog.querySelector('form')!);
      await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
      expect((await stored(repo, 'Alpha'))?.author).toBe('From afar');
    });

    it('changed again after it was said: said again', async () => {
      const { lib, repo } = await setup();
      select('Alpha');
      fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Mine' } });
      for (const author of ['One', 'Two']) {
        await arrives(lib, 'UPDATE booksTable SET author = ?', [author, 'Alpha']);
        await save(dialog);
        await within(dialog).findByText(/^Meanwhile/);
        expect((await stored(repo, 'Alpha'))?.author).toBe(author);
      }
    });

    it('a book that is gone or in the trash is named, and the others are changed the next time', async () => {
      const { lib, repo } = await setup();
      for (const title of ['Alpha', 'Beta', 'Gamma']) select(title);
      fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
      const dialog = await screen.findByRole('dialog');
      await arrives(lib, 'DELETE FROM booksTable', ['Alpha']);
      await arrives(lib, 'UPDATE booksTable SET deleted = 1', ['Beta']);
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Mine' } });
      await save(dialog);
      const note = await within(dialog).findByText(/^Meanwhile 2 of these books/);
      expect(note.textContent).toMatch(/Alpha.*Beta/);
      expect((await stored(repo, 'Gamma'))?.author).toBe('Old C');
      await save(dialog);
      await screen.findByText('Updated successfully!');
      expect((await stored(repo, 'Gamma'))?.author).toBe('Mine');
      expect((await repo.getDeletedBooks())[0]?.author).toBe('Old B');
    });

    /** As the app hears of it: the list is read again, and the selection forgets what is gone. */
    const goes = async (
      title: string,
      { lib, repo, stores }: Awaited<ReturnType<typeof setup>>,
    ) => {
      const { id } = (await stored(repo, title))!;
      await arrives(lib, 'DELETE FROM booksTable', [title]);
      act(() => lib.events.emit({ kind: 'books' }));
      await waitFor(() => expect(stores.selected.getState().ids.has(id!)).toBe(false));
    };

    it.each([
      ['Change books author', { author: 'Mine' }],
      ['Change genres', { genres: ['c:Mine'] }],
    ])(
      '%s: the list knows already that one is gone: named all the same',
      async (name, expected) => {
        const app = await setup();
        select('Alpha');
        select('Beta');
        fireEvent.click(screen.getByRole('button', { name }));
        const dialog = await screen.findByRole('dialog');
        const field = await within(dialog).findByRole<HTMLInputElement>(
          'author' in expected ? 'textbox' : 'combobox',
        );
        fireEvent.change(field, { target: { value: 'Mine' } });
        await goes('Alpha', app);
        await save(dialog);
        const note = await within(dialog).findByText(/^Meanwhile 1 of these books/);
        expect(note.textContent).toContain('Alpha');
        expect(await stored(app.repo, 'Beta')).toMatchObject({ author: 'Old B', genres: [] });
        await save(dialog);
        await screen.findByText('Updated successfully!');
        expect(await stored(app.repo, 'Beta')).toMatchObject(expected);
      },
    );

    it.each([
      ['one of two', ['Alpha', 'Beta'], /^Meanwhile 1 of these books/],
      ['the only one', ['Alpha'], /^None of these books is in the library/],
    ])('a genre to take away, and %s that has it is gone: named', async (_what, titles, text) => {
      const app = await setup();
      await act(() =>
        app.repo.bulkUpdateBookGenres(new Set([app.ids[0]!]), ['g:horror', 'g:crime'], 'add'),
      );
      titles.forEach(select);
      fireEvent.click(screen.getByRole('button', { name: 'Change genres' }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(await within(dialog).findByRole('radio', { name: /Remove/ }));
      const chip = () => within(dialog).getByRole('button', { name: 'Horror' });
      fireEvent.click(chip());
      await goes('Alpha', app);
      expect(chip().getAttribute('aria-pressed')).toBe('true');
      await save(dialog);
      const note = await within(dialog).findByText(text);
      expect(note.textContent).toContain('Alpha');
      expect(within(dialog).queryByText('Choose at least one genre.')).toBeNull();
      expect(chip().getAttribute('aria-pressed')).toBe('true');
      if (titles.length === 1) return;
      // The one that is left does not have it: so it shall be.
      await save(dialog);
      await screen.findByText('Updated successfully!');
      expect((await stored(app.repo, 'Beta'))?.genres).toEqual([]);
    });

    it('the only one is gone: said each time, and what was typed stays', async () => {
      const app = await setup();
      select('Alpha');
      fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
      const dialog = await screen.findByRole('dialog');
      const field = within(dialog).getByRole<HTMLInputElement>('textbox');
      fireEvent.change(field, { target: { value: 'Mine' } });
      await goes('Alpha', app);
      for (let i = 0; i < 2; i++) {
        await save(dialog);
        const note = await within(dialog).findByText(/^None of these books is in the library/);
        expect(note.textContent).toContain('Alpha');
      }
      await waitFor(
        () =>
          expect(
            within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled,
          ).toBe(false),
        { timeout: 3000 },
      );
      expect(field.value).toBe('Mine');
      expect(screen.queryByText('Updated successfully!')).toBeNull();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('and the page was left before it was known: said too', async () => {
      const { lib, repo, router } = await setup();
      select('Alpha');
      fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
      const dialog = await screen.findByRole('dialog');
      await arrives(lib, 'UPDATE booksTable SET author = ?', ['From afar', 'Alpha']);
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Mine' } });
      const read = lib.db.select.bind(lib.db);
      let goOn: () => void = () => undefined;
      const left = new Promise<void>((resolve) => (goOn = resolve));
      lib.db.select = async (...what) => {
        await left;
        return read(...what);
      };
      await save(dialog);
      await act(() => router.navigate('/settings'));
      await waitFor(() => expect(screen.queryByTestId('book-collection')).toBeNull());
      goOn();
      expect(await screen.findByText('Could not update books details')).toBeTruthy();
      expect((await stored(repo, 'Alpha'))?.author).toBe('From afar');
    });

    it('other fields that have changed do not matter, and stay', async () => {
      const { lib, repo } = await setup();
      select('Alpha');
      fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
      const dialog = await screen.findByRole('dialog');
      await arrives(lib, 'UPDATE booksTable SET notes = ?', ['From afar', 'Alpha']);
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Mine' } });
      await save(dialog);
      await screen.findByText('Updated successfully!');
      expect(await stored(repo, 'Alpha')).toMatchObject({ author: 'Mine', notes: 'From afar' });
    });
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
      within(dialog).getByRole('button', { name: 'Save' }).focus();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(within(dialog).getByText(message)).toBeTruthy();
      expect(document.activeElement).toBe(within(dialog).getByRole('textbox', { name: field }));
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

  describe('genres', () => {
    const open = async () => {
      fireEvent.click(screen.getByTestId('bulk-genres'));
      return screen.findByRole('dialog', { name: 'Change genres' });
    };
    const save = (dialog: HTMLElement) =>
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    const genresOf = async (repo: Repository) =>
      Object.fromEntries(
        (await repo.getAllNotDeletedBooks()).map(({ title, genres }) => [title, genres]),
      );

    it('are added to all selected books, a typed one too', async () => {
      const { repo, ids, stores } = await setup();
      await act(() => repo.bulkUpdateBookGenres(new Set([ids[0]!]), ['g:horror'], 'add'));
      select('Alpha');
      select('Beta');
      const dialog = await open();
      save(dialog);
      expect(within(dialog).getByText('Choose at least one genre.')).toBeTruthy();
      // Typed and not added yet: saving takes it.
      fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'Zines' } });
      save(dialog);
      await waitFor(() => expect(stores.selected.getState().ids.size).toBe(0));
      expect(await genresOf(repo)).toEqual({
        Alpha: ['c:Zines', 'g:horror'],
        Beta: ['c:Zines'],
        Gamma: [],
        Delta: [],
      });
    });

    it('are taken away, chosen among those the selected books have', async () => {
      const { repo, ids, stores } = await setup();
      await act(() => repo.bulkUpdateBookGenres(new Set(ids), ['g:horror', 'c:Zines'], 'add'));
      await act(() => repo.bulkUpdateBookGenres(new Set([ids[2]!]), ['g:poetry'], 'add'));
      select('Alpha');
      select('Beta');
      const dialog = await open();
      fireEvent.click(within(dialog).getByRole('radio', { name: /Remove/ }));
      const chips = within(dialog).getByTestId('bulk-genre-chips');
      expect(
        within(chips)
          .getAllByRole('button')
          .map((chip) => chip.textContent),
      ).toEqual(['Horror', 'Zines']);
      fireEvent.click(within(chips).getByRole('button', { name: 'Horror' }));
      save(dialog);
      await waitFor(() => expect(stores.selected.getState().ids.size).toBe(0));
      expect(await genresOf(repo)).toMatchObject({
        Alpha: ['c:Zines'],
        Beta: ['c:Zines'],
        Gamma: ['c:Zines', 'g:horror', 'g:poetry'],
      });
    });

    it('are not added when a book would have more than twenty', async () => {
      const { repo, ids, stores } = await setup();
      const many = Array.from({ length: 20 }, (_, i): BookGenre => `c:Kind ${i}`);
      await act(() => repo.bulkUpdateBookGenres(new Set([ids[1]!]), many, 'add'));
      const before = await genresOf(repo);
      select('Alpha');
      select('Beta');
      const dialog = await open();
      const input = within(dialog).getByRole('combobox');
      fireEvent.change(input, { target: { value: 'Zines' } });
      // Enter adds the word and does not save.
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
      expect(within(dialog).getByTestId('genre-chip').textContent).toBe('Zines');
      save(dialog);
      expect(await screen.findByText('A book can have up to 20 genres.')).toBeTruthy();
      expect(await genresOf(repo)).toEqual(before);
      expect(stores.selected.getState().ids.size).toBe(2);
    });

    it('cannot be taken away when there are none', async () => {
      await setup();
      select('Alpha');
      const dialog = await open();
      expect(within(dialog).getByRole<HTMLInputElement>('radio', { name: /Remove/ }).disabled).toBe(
        true,
      );
    });
  });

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

  it('reports a failed write, keeps the selection and the dialog with what was typed, and retries', async () => {
    const { lib, repo, stores } = await setup();
    select('Alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change books author' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Enter the author' }), {
      target: { value: 'X' },
    });
    const realBatch = lib.db.batch.bind(lib.db);
    lib.db.batch = () => Promise.reject(new Error('disk full'));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      await Promise.resolve();
    });
    expect(await screen.findByText('Could not update books details')).toBeTruthy();
    expect([...stores.selected.getState().ids]).toHaveLength(1);
    // The dialog is still there with the typed value; Save is usable again.
    const field = within(
      screen.getByRole('dialog', { name: 'Change books author' }),
    ).getByRole<HTMLInputElement>('textbox', { name: 'Enter the author' });
    expect(field.value).toBe('X');
    await waitFor(() =>
      expect(
        within(screen.getByRole('dialog')).getByRole<HTMLButtonElement>('button', { name: 'Save' })
          .disabled,
      ).toBe(false),
    );
    lib.db.batch = realBatch;
    // The snackbar queue shows one message at a time: dismiss the failure first.
    const failure = screen.getByText('Could not update books details').closest('.MuiSnackbar-root');
    fireEvent.click(
      within(failure as HTMLElement).getByRole('button', { name: 'Close', hidden: true }),
    );
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));
    await screen.findByText('Updated successfully!');
    expect((await stored(repo, 'Alpha'))?.author).toBe('X');
    expect([...stores.selected.getState().ids]).toEqual([]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('cannot be dismissed while the write runs, and only the written ids leave the selection', async () => {
    const { lib, repo, stores, ids } = await setup();
    select('Alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Change books author' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change books author' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Enter the author' }), {
      target: { value: 'Locked' },
    });
    const realBatch = lib.db.batch.bind(lib.db);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    lib.db.batch = async (...args: Parameters<typeof realBatch>) => {
      await gate;
      return realBatch(...args);
    };
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(
        within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Cancel' }).disabled,
      ).toBe(true),
    );
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('dialog', { name: 'Change books author' })).toBeTruthy();
    // Meanwhile the selection changes (another id gets selected).
    act(() => stores.selected.getState().select(ids[1]!));
    await act(async () => {
      release();
      await gate;
    });
    await screen.findByText('Updated successfully!');
    expect((await stored(repo, 'Alpha'))?.author).toBe('Locked');
    expect([...stores.selected.getState().ids]).toEqual([ids[1]]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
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

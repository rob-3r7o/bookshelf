// @vitest-environment jsdom
// Undoing the last CSV import in the settings: the report's button, the entry below the imports,
// the question and what comes after it.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Repository } from '../../src/resources/repository';
import { AppLibraryContext, AppStoresContext } from '../../src/ui/app-shell/app-stores';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { SettingsBackupScreen } from '../../src/ui/settings-screen/settings-backup-screen';
import { memoryLibrary } from '../helpers/library';
import { stubStores } from './helpers/app-harness';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const at = DartDateTime.parse('2026-01-01T00:00:00.000');
const book = (title: string) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: at,
    dateModified: at,
  });

/** The backup settings over a library with one own book. */
async function setup() {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  await repo.insertBook(book('Mine'));
  const stores = stubStores(lib);
  const show = () =>
    render(
      <SnackbarProvider>
        <MemoryRouter>
          <AppLibraryContext.Provider value={lib}>
            <AppStoresContext.Provider value={stores}>
              <SettingsBackupScreen />
            </AppStoresContext.Provider>
          </AppLibraryContext.Provider>
        </MemoryRouter>
      </SnackbarProvider>,
    );
  const importBooks = (...titles: string[]) =>
    act(async () => {
      await stores.jobs
        .getState()
        .importBooks(titles.map(book), { skipPresent: false, skipped: [] });
    });
  const titles = async () => (await repo.getAllBooks()).map((b) => b.title);
  return { lib, repo, stores, show, importBooks, titles };
}

const UNDO = /^Undo last import/;
const undo = () => screen.findByRole('button', { name: UNDO });
const noUndo = () => waitFor(() => expect(screen.queryByRole('button', { name: UNDO })).toBeNull());
const question = () => screen.findByRole('dialog', { name: 'Are you sure?' });
const confirm = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Delete books' });
const importTile = () => screen.getByRole('button', { name: 'Import Openreads CSV' });
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
/** Changes to the library are followed with a pause between the reads. */
const LATER = { timeout: 3000 };
const works = (button: HTMLElement) =>
  waitFor(() => expect(button.getAttribute('aria-disabled')).toBeNull(), LATER);

describe('undoing an import from its report', () => {
  it('asks first, with the focus on Cancel; then reports what it removed', async () => {
    const { show, importBooks, titles } = await setup();
    show();
    await importBooks('One', 'Two', 'Three');
    const report = screen.getByTestId('import-report');
    const button = await within(report).findByRole('button', { name: 'Undo last import' });
    expect(screen.getAllByRole('button', { name: UNDO })).toEqual([button]); // no entry beside it
    await works(button);
    fireEvent.click(button);
    const text = (await question()).textContent;
    expect(text).toContain('Books that will be deleted for good: 3');
    expect(text).not.toContain('Books that stay');
    expect(text).toContain('You can import the file again at any time.');
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    fireEvent.click(cancel);
    await closed();
    expect(await titles()).toHaveLength(4);
    expect(document.activeElement).toBe(button);

    fireEvent.click(button);
    await question();
    fireEvent.click(confirm());
    expect((await screen.findByTestId('undo-report')).textContent).toBe(
      'Import undoneBooks deleted for good: 3',
    );
    expect(await titles()).toEqual(['Mine']);
    await closed();
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Import undone'));
    await noUndo();
    expect(document.activeElement).toBe(importTile());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('undo-report')).toBeNull();
  });

  it('has its button from the first moment, which works once the library was read', async () => {
    const { show, importBooks } = await setup();
    show();
    // The first look at the library is over; the next one comes after a pause.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    await importBooks('One');
    const report = screen.getByTestId('import-report');
    const button = within(report).getByRole('button', { name: UNDO });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    await works(button);
    fireEvent.click(button);
    await question();
  });

  it('is not offered for an import that added nothing: the entry stays for the one before', async () => {
    const { show, importBooks, stores } = await setup();
    show();
    await importBooks('One');
    await act(async () => {
      await stores.jobs.getState().importBooks([book('One')], { skipPresent: true, skipped: [] });
    });
    const report = screen.getByTestId('import-report');
    expect(report.textContent).toContain('Books added: 0');
    expect((await undo()).textContent).toContain('Books: 1');
    expect(within(report).queryByRole('button', { name: UNDO })).toBeNull();
  });
});

describe('undoing an import from the entry', () => {
  it('is there after coming back, with date and number, and follows the library', async () => {
    const { show, importBooks, stores, repo, titles } = await setup();
    vi.setSystemTime(new Date(2026, 5, 7, 8, 9));
    await importBooks('One', 'Two', 'Three');
    stores.jobs.getState().dismissReport();
    show();
    const entry = await undo();
    expect(entry.textContent).toContain('June 7, 2026 8:09');
    expect(entry.textContent).toContain('Books: 3');
    expect(entry.getAttribute('aria-haspopup')).toBe('dialog');

    await act(() => repo.bulkUpdateBookAuthor(new Set([2]), 'B'));
    await waitFor(() => expect(entry.textContent).toContain('Books: 2'), LATER);
    fireEvent.click(entry);
    const dialog = await question();
    expect(dialog.textContent).toContain('imported on June 7, 2026 8:09?');
    expect(dialog.textContent).toContain('Books that will be deleted for good: 2');
    expect(dialog.textContent).toContain('Books that stay because they were changed since: 1');
    // Also while the question is open.
    await act(() => repo.deleteBooks(new Set([3])));
    await waitFor(
      () => expect(dialog.textContent).toContain('Books that will be deleted for good: 1'),
      LATER,
    );
    fireEvent.click(confirm());
    expect((await screen.findByTestId('undo-report')).textContent).toBe(
      'Import undoneBooks deleted for good: 1Books that stay because they were changed since: 1',
    );
    expect(await titles()).toEqual(['Mine', 'One']);
    await noUndo();
  });

  it('goes away with what it is about: a restore, all books changed, a damaged record', async () => {
    const { show, importBooks, stores, repo, lib } = await setup();
    show();
    await noUndo();
    await importBooks('One');
    act(() => stores.jobs.getState().dismissReport());
    fireEvent.click(await undo());
    await question();
    await act(() => repo.removeAllBooks());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), LATER);
    await noUndo();
    expect(document.activeElement).toBe(importTile());

    await importBooks('Two');
    act(() => stores.jobs.getState().dismissReport());
    await undo();
    const [two] = await repo.getAllBooks();
    await act(() => repo.bulkUpdateBookAuthor(new Set([two!.id!]), 'B'));
    await waitFor(() => expect(screen.queryByRole('button', { name: UNDO })).toBeNull(), LATER);

    await importBooks('Three');
    act(() => stores.jobs.getState().dismissReport());
    await undo();
    lib.sql.exec("UPDATE web_meta SET value = 'damaged' WHERE key = 'last_import'");
    act(() => lib.events.emit({ kind: 'books' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: UNDO })).toBeNull(), LATER);
  }, 15_000); // three imports, and each time the pause between two looks at the library

  it('a question about one import never becomes a question about the next', async () => {
    const { show, importBooks, stores, repo } = await setup();
    show();
    await importBooks('One');
    act(() => stores.jobs.getState().dismissReport());
    fireEvent.click(await undo());
    await question();
    await act(async () => {
      await repo.importAdditionalBooks([book('Two'), book('Three')]);
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), LATER);
    expect((await undo()).textContent).toContain('Books: 2');
  });

  it('waits for a running job, before and after the question', async () => {
    const { show, importBooks, stores } = await setup();
    show();
    await importBooks('One');
    act(() => stores.jobs.getState().dismissReport());
    const entry = await undo();
    const undoImport = vi.spyOn(stores.jobs.getState(), 'undoImport');
    act(() => stores.jobs.setState({ job: { kind: 'backup' } }));
    expect(entry.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(entry);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => stores.jobs.setState({ job: null }));
    fireEvent.click(entry);
    const dialog = await question();
    act(() => stores.jobs.setState({ job: { kind: 'backup' } }));
    expect(confirm().disabled).toBe(true);
    expect(within(dialog).getByRole('status').textContent).toBe('Creating the backup…');
    fireEvent.click(confirm());
    act(() => stores.jobs.setState({ job: null }));
    expect(undoImport).not.toHaveBeenCalled();
    // A double click is one answer.
    const button = confirm();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(undoImport).toHaveBeenCalledOnce();
    await screen.findByTestId('undo-report');
  });

  it('says that it is running, and when it failed; the import can still be undone', async () => {
    const { show, importBooks, stores, lib, titles } = await setup();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    show();
    await importBooks('One');
    act(() => stores.jobs.getState().dismissReport());
    fireEvent.click(await undo());
    await question();
    let fail!: (e: Error) => void;
    const batch = vi
      .spyOn(lib.db, 'batch')
      .mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    fireEvent.click(confirm());
    expect(screen.getByTestId('job-progress').textContent).toContain('Undoing the import…');
    await waitFor(() => expect(batch).toHaveBeenCalled());
    await act(async () => {
      fail(new Error('no space'));
      await Promise.resolve();
    });
    expect((await screen.findByTestId('csv-error')).textContent).toContain('Something went wrong');
    expect(await titles()).toEqual(['Mine', 'One']);
    await closed();
    fireEvent.click(await undo());
    await question();
    fireEvent.click(confirm());
    await screen.findByTestId('undo-report');
    expect(await titles()).toEqual(['Mine']);
  });

  it('a library that cannot be read offers nothing, and the page works', async () => {
    const { show, importBooks, stores, lib } = await setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await importBooks('One');
    stores.jobs.getState().dismissReport();
    vi.spyOn(lib.db, 'select').mockRejectedValue(new Error('closed'));
    show();
    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith('Last import not read', expect.any(Error)),
    );
    expect(screen.queryByRole('button', { name: UNDO })).toBeNull();
    expect(importTile()).toBeDefined();
  });
});

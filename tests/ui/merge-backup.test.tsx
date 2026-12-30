// Merging from the backup screen: from the picked file to the report (plans/sync/merge.md). The
// rules are in tests/core/merge, the writing in tests/core/backup-merge.test.ts.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { isEditing } from '../../src/logic/open-editors';
import { Repository } from '../../src/resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
} from '../../src/ui/app-shell/app-stores';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { SettingsBackupScreen } from '../../src/ui/settings-screen/settings-backup-screen';
import { memoryLibrary } from '../helpers/library';
import { bookEntry, makeBackup } from '../helpers/synthetic-backup';

await import('../../src/core/helpers/backup/backup-merge');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const LATER = '2026-06-01T00:00:00.000';
const plain = (id: number, over: Record<string, unknown> = {}) =>
  bookEntry(id, {
    status: 0,
    rating: null,
    tags: null,
    readings: '',
    pages: null,
    deleted: 0,
    favourite: 0,
    book_type: 'paperback',
    publication_year: null,
    ...over,
  });
const goal = (books: number) => JSON.stringify({ year: 2026, books, pages: null });

type Covers = Record<number, Uint8Array>;
async function show(library: Record<string, unknown>[], challenges?: string, covers: Covers = {}) {
  const lib = await memoryLibrary();
  await restoreBackup(
    lib,
    makeBackup({ books: library, covers, ...(challenges ? { challenges } : {}) }),
    {
      skipSafetyCopy: true,
    },
  );
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  render(
    <MemoryRouter>
      <SnackbarProvider>
        <AppLibraryContext.Provider value={lib}>
          <AppStoresContext.Provider value={stores}>
            <SettingsBackupScreen />
          </AppStoresContext.Provider>
        </AppLibraryContext.Provider>
      </SnackbarProvider>
    </MemoryRouter>,
  );
  return { lib, stores, repo: new Repository(lib) };
}

async function pick(books: Record<string, unknown>[], challenges?: string, covers: Covers = {}) {
  const file = new File(
    [makeBackup({ books, covers, ...(challenges ? { challenges } : {}) }) as BlobPart],
    'mine.backup',
  );
  fireEvent.change(screen.getByTestId('restore-input'), { target: { files: [file] } });
  const question = await screen.findByRole('dialog', { name: 'Are you sure?' });
  fireEvent.click(within(question).getByRole('button', { name: 'Merge' }));
  const dialog = await screen.findByRole('dialog', { name: 'Merge backup' });
  await within(dialog).findByText('mine.backup');
  return dialog;
}
const confirm = (dialog: HTMLElement) =>
  fireEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));

describe('merging a picked backup', () => {
  it('says first what will change, then does it and links the books with two versions', async () => {
    const isbn = '9780306406157';
    const { repo } = await show([
      plain(1, { isbn, notes: 'here' }),
      plain(2, { title: 'Second', isbn: '9780140328721' }),
    ]);
    const dialog = await pick([
      plain(1, { isbn, notes: 'there', tags: 'sea', date_modified: LATER }),
      plain(2, { title: 'Second', isbn: '9780140328721' }),
      plain(3),
      plain(4, { deleted: 1 }),
    ]);
    for (const text of [
      'New books: 2',
      'Of these, already in the trash in the backup: 1',
      'Books that get something added: 1',
      'Book 1, Autrice Ñ (Tags)',
      'Books that differ from the backup: 1',
      'Book 1, Autrice Ñ (Notes)',
      'Books with nothing to add: 1',
      'Your library as it is now is saved as the safety copy first.',
    ])
      expect(within(dialog).getByText(text), text).toBeTruthy();
    expect(within(dialog).queryByTestId('merge-questions')).toBeNull();
    expect((await repo.getAllBooks()).map((b) => b.notes)).toEqual(['here', null]);

    expect(isEditing()).toBe(true);
    confirm(dialog);
    const report = await screen.findByTestId('merge-report');
    expect(report.textContent).toContain('New books: 2');
    expect(report.textContent).toContain('Books with other versions: 1');
    expect((await within(report).findByRole('link', { name: 'Book 1' })).getAttribute('href')).toBe(
      '/book/1',
    );
    expect((await repo.getAllBooks()).map((b) => b.notes)).toEqual(['there', null, null, null]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Restore backup/ }));
    expect(isEditing()).toBe(false);
  });

  it('asks about books alike by title and author; one answer for all, each book once', async () => {
    const { repo } = await show([plain(1, { notes: 'a' }), plain(2, { notes: 'b' })]);
    const dialog = await pick([
      plain(1, { tags: 'x' }),
      plain(1, { id: 7, tags: 'y' }),
      plain(2, { tags: 'z' }),
    ]);
    const questions = within(dialog).getByTestId('merge-questions');
    const groups = () => within(questions).getAllByRole('radiogroup', { name: /^Book/ });
    const chosen = () =>
      groups().map((g) =>
        within(g)
          .getAllByRole<HTMLInputElement>('radio')
          .findIndex((r) => r.checked),
      );
    expect(groups()).toHaveLength(3);
    expect(chosen()).toEqual([0, 1, 0]); // the second is a copy too many
    expect(within(dialog).getByText('New books: 1')).toBeTruthy();

    // The other one instead: the first becomes a separate book, and that is said.
    fireEvent.click(within(groups()[1]!).getAllByRole('radio')[0]!);
    expect(chosen()).toEqual([1, 0, 0]);
    await within(dialog).findByText('Now a separate book: Book 1, Autrice Ñ');

    fireEvent.click(within(questions).getByRole('button', { name: 'Separate books' }));
    expect(chosen()).toEqual([1, 1, 1]);
    expect(within(dialog).getByText('New books: 3')).toBeTruthy();
    fireEvent.click(within(questions).getByRole('button', { name: 'As suggested' }));
    expect(chosen()).toEqual([0, 1, 0]);
    confirm(dialog);
    await screen.findByTestId('merge-report');
    expect((await repo.getAllBooks()).map((b) => [b.title, b.tags, b.notes])).toEqual([
      ['Book 1', 'x', 'a'],
      ['Book 2', 'z', 'b'],
      ['Book 1', 'y', null],
    ]);
  });

  it('shows many questions a part at a time', async () => {
    const many = Array.from({ length: 45 }, (_, i) => i + 1);
    await show(many.map((id) => plain(id)));
    const dialog = await pick(many.map((id) => plain(id, { notes: 'x' })));
    const count = () => within(dialog).getAllByRole('radiogroup').length;
    expect(count()).toBe(20);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show more (25)' }));
    expect(count()).toBe(40);
  });

  it('two different goals: mine stay unless the others are chosen', async () => {
    const { lib } = await show([plain(1)], goal(10));
    const dialog = await pick([plain(1)], goal(12));
    const button = within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Merge' });
    expect(button.disabled).toBe(true); // nothing to do yet
    fireEvent.click(
      within(dialog).getByRole('radio', { name: 'Take those of the backup: 2026 (12 books)' }),
    );
    expect(button.disabled).toBe(false);
    confirm(dialog);
    await screen.findByTestId('merge-report');
    expect(await lib.challenges.load()).toBe(goal(12));
  });

  it('has nothing to do for a backup of the same library', async () => {
    await show([plain(1)]);
    const dialog = await pick([plain(1)]);
    expect(dialog.textContent).toContain('Your library already has everything');
    expect(within(dialog).queryByRole('button', { name: 'Merge' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

it('a choice of goals says what will be stored', async () => {
  const stored = JSON.stringify({ year: 2026, books: 12, pages: 500 });
  const { lib } = await show([plain(1)], JSON.stringify({ year: 2026, books: 10, pages: 500 }));
  const dialog = await pick([plain(1)], goal(12));
  fireEvent.click(
    within(dialog).getByRole('radio', {
      name: 'Take those of the backup: 2026 (12 books, 500 pages)',
    }),
  );
  confirm(dialog);
  await screen.findByTestId('merge-report');
  expect(await lib.challenges.load()).toBe(stored);
});

describe('copies that look alike', () => {
  const twins = [
    plain(1, { title: 'Twin', notes: 'lent to Anna', tags: 'shelf' }),
    plain(1, {
      id: 2,
      title: 'Twin',
      readings: '2026-01-03T00:00:00.000|2026-01-09T00:00:00.000|',
    }),
    plain(1, { id: 3, title: 'Twin' }),
    plain(1, { id: 4, title: 'Twin' }),
  ];
  it('are told apart by what they hold, and at last by their number', async () => {
    await show(twins);
    const dialog = await pick([plain(1, { title: 'Twin', rating: 40, notes: 'from there' })]);
    const names = within(dialog)
      .getAllByRole<HTMLInputElement>('radio')
      .map((radio) => radio.closest('label')!.textContent);
    expect(new Set(names).size).toBe(5);
    const name = (n: number) => names.find((text) => text.includes(`#${n}`))!;
    expect(name(1)).toMatch(/Tags: shelf.*Notes: lent to Anna/);
    expect(name(2)).toMatch(/Readings: .*3.*2026.*9.*2026/);
    expect(name(3)).not.toContain('Notes');
    // The backup's book says the same things, to be compared.
    expect(within(dialog).getByText(/^In the backup: .*Notes: from there/)).toBeTruthy();
  });

  it('two of them in the backup: each question shows what its copy holds', async () => {
    await show([plain(1, { title: 'Twin' })]);
    const dialog = await pick([
      plain(1, { title: 'Twin', notes: 'first copy' }),
      plain(1, { id: 8, title: 'Twin', notes: 'second copy' }),
    ]);
    const about = within(dialog)
      .getAllByText(/^In the backup: /)
      .map((text) => text.textContent);
    expect(about).toHaveLength(2);
    expect(about[0]).toMatch(/Notes: first copy.*#1/);
    expect(about[1]).toMatch(/Notes: second copy.*#8/);
  });

  it('need no more than usual when they differ anyway', async () => {
    await show([twins[0]!, plain(1, { id: 2, title: 'Twin', book_type: 'ebook' })]);
    const dialog = await pick([plain(1, { title: 'Twin', notes: 'from there' })]);
    expect(dialog.textContent).not.toContain('#');
    expect(dialog.textContent).not.toContain('lent to Anna');
  });
});

it('a book that is in the trash here is named also when there is nothing to do', async () => {
  await show([plain(1, { deleted: 1 })]);
  const dialog = await pick([plain(1)]);
  expect(dialog.textContent).toMatch(/trash.*Book 1/);
  expect(dialog.textContent).not.toContain('already has everything');
  expect(within(dialog).queryByRole('button', { name: 'Merge' })).toBeNull();
});

describe('different covers', () => {
  const jpeg = (n: number) => Uint8Array.from([0xff, 0xd8, 0xff, n, 0xff, 0xd9]);
  const TEXT = 'Covers of the backup that differ and are not taken over: 1';

  it('are told in the preview and in the report', async () => {
    await show([plain(1, { has_cover: 1 })], undefined, { 1: jpeg(1) });
    const dialog = await pick([plain(1, { has_cover: 1 }), plain(2)], undefined, { 1: jpeg(2) });
    expect(within(dialog).getByText(TEXT)).toBeTruthy();
    confirm(dialog);
    expect((await screen.findByTestId('merge-report')).textContent).toContain(TEXT);
  });

  it('are told also when there is nothing to do', async () => {
    await show([plain(1, { has_cover: 1 })], undefined, { 1: jpeg(1) });
    const dialog = await pick([plain(1, { has_cover: 1 })], undefined, { 1: jpeg(2) });
    expect(within(dialog).getByText(TEXT)).toBeTruthy();
    expect(dialog.textContent).not.toContain('already has everything');
    expect(within(dialog).queryByRole('button', { name: 'Merge' })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy();
  });
});

describe('when it goes wrong', () => {
  it('a file that is no backup is told on the page', async () => {
    await show([plain(1)]);
    fireEvent.change(screen.getByTestId('restore-input'), {
      target: { files: [new File(['no'], 'x.backup')] },
    });
    const question = await screen.findByRole('dialog', { name: 'Are you sure?' });
    fireEvent.click(within(question).getByRole('button', { name: 'Merge' }));
    expect((await screen.findByTestId('job-error')).textContent).toContain('not a valid');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('without a safety copy it asks again before it goes on without', async () => {
    const { lib, repo } = await show([plain(1)]);
    lib.safetyCopies.beforeWrite = () => {
      throw new Error('simulated');
    };
    confirm(await pick([plain(2)]));
    const error = await screen.findByTestId('job-error');
    expect(error.textContent).toContain('so nothing was merged');
    expect(await repo.getAllBooks()).toHaveLength(1);
    fireEvent.click(await within(error).findByRole('button', { name: 'Merge without a copy' }));
    const dialog = await screen.findByRole('dialog', { name: 'Merge backup' });
    expect(dialog.textContent).toContain('You will not be able to get your current library back.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Merge without a copy' }));
    await screen.findByTestId('merge-report');
    expect(await repo.getAllBooks()).toHaveLength(2);
  });

  it('a change made meanwhile stops it, and a running job holds it', async () => {
    const { stores, repo } = await show([plain(1)]);
    const dialog = await pick([plain(2)]);
    act(() => stores.jobs.setState({ job: { kind: 'csv-import' } }));
    expect(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Merge' }).disabled).toBe(
      true,
    );
    act(() => stores.jobs.setState({ job: null }));
    await act(async () => {
      await repo.bulkSetDeleted(new Set([1]), true);
    });
    confirm(dialog);
    expect((await screen.findByTestId('job-error')).textContent).toContain(
      'Your library was changed while you were looking at the preview',
    );
    expect(await repo.getAllBooks()).toHaveLength(1);
  });
});

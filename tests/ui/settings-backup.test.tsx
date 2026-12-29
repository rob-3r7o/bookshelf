// @vitest-environment jsdom
// P5A-8: every backup error code has a translated text, and the ready file's Download and Share.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackupError, type BackupErrorCode } from '../../src/core/helpers/backup/backup-general';
import { UnreadableEntriesError } from '../../src/core/helpers/backup/backup-import';
import { en } from '../../src/core/i18n/en';
import type { ReadyFile } from '../../src/logic/library-job-store';
import { AppLibraryContext } from '../../src/ui/app-shell/app-stores';
import { backupErrorText, unreadableEntryTexts } from '../../src/ui/settings-screen/backup-errors';
import { BackupReady } from '../../src/ui/settings-screen/backup-result';
import { stubLibrary } from './helpers/app-harness';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A `Record`, so that a new code does not compile until it has a row. */
const TEXTS: Record<BackupErrorCode, string> = {
  'not-a-zip': en.backup_not_valid,
  'too-large': en.bookshelf_error_too_large,
  'zip-failed': en.bookshelf_error_zip_failed,
  'file-unreadable': en.bookshelf_error_file_unreadable,
  'info-missing': en.backup_not_valid,
  'version-unsupported': en.bookshelf_error_version_unsupported.replace('{}', '7'),
  'books-missing': en.bookshelf_error_books_missing,
  'books-unreadable': en.bookshelf_error_books_unreadable,
  'entries-unreadable': en.bookshelf_error_entries_unreadable.replace('{}', '7'),
  'challenges-damaged': en.bookshelf_error_challenges_damaged,
  'separator-in-book': en.bookshelf_error_separator_in_book.replace(/\{\}/, '7'),
  'v3-unsupported': en.bookshelf_error_v3_unsupported,
  'safety-copy-failed': en.bookshelf_error_safety_copy_failed,
  'storage-full': en.bookshelf_error_storage_full,
  'write-failed': en.bookshelf_error_write_failed,
  'result-unknown': en.bookshelf_error_result_unknown,
  'library-changed': en.bookshelf_error_generic,
};

describe('backup error texts', () => {
  it.each(Object.entries(TEXTS))('%s', (code, text) => {
    const error = new BackupError(code as BackupErrorCode, 'English for logs', [7]);
    expect(backupErrorText(error)).toBe(text);
  });

  it('has a generic text for anything else', () => {
    expect(backupErrorText(new Error('secret'))).toBe(en.bookshelf_error_generic);
  });

  it('lists unreadable entries by position, without their reasons', () => {
    const error = new UnreadableEntriesError([
      { index: 0, code: 'unreadable', reason: 'secret' },
      { index: 4, code: 'duplicate-id', reason: 'secret' },
    ]);
    expect(unreadableEntryTexts(error)).toEqual([
      'Book 1: could not be read.',
      'Book 5: has the same ID as another book.',
    ]);
  });
});

describe('the ready backup file', () => {
  const file: ReadyFile = {
    kind: 'backup',
    name: 'a.backup',
    data: new File([new Uint8Array([1, 2, 3])], 'a.backup'),
    backup: { revision: 1, at: 1 },
  };

  function ready(share: () => Promise<void>, canShare = true) {
    vi.stubGlobal('navigator', { share: vi.fn(share), canShare: () => canShare });
    const onSaved = vi.fn();
    render(
      <AppLibraryContext.Provider value={stubLibrary()}>
        <BackupReady
          report={{
            status: 'done',
            kind: 'backup',
            name: file.name,
            report: { books: 1, covers: 0, missingCovers: [], revision: 1 },
          }}
          file={file}
          outdated={false}
          onSaved={onSaved}
          onCreateAgain={vi.fn()}
          onClose={vi.fn()}
        />
      </AppLibraryContext.Provider>,
    );
    return onSaved;
  }
  const click = () => fireEvent.click(screen.getByRole('button', { name: 'Share' }));
  const settled = () => new Promise((resolve) => setTimeout(resolve));

  it('counts a resolved share as saved', async () => {
    const onSaved = ready(() => Promise.resolve());
    click();
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(file));
  });

  it('says nothing about a cancelled share, and does not count it', async () => {
    const onSaved = ready(() => Promise.reject(new DOMException('no', 'AbortError')));
    click();
    await settled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('a second tap while the share panel is open is not a failure', async () => {
    const onSaved = ready(() => Promise.reject(new DOMException('busy', 'InvalidStateError')));
    click();
    await settled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('counts a started download as saved', async () => {
    const onSaved = ready(() => Promise.resolve());
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(file));
  });

  it('offers Download when the share is refused', async () => {
    const onSaved = ready(() => Promise.reject(new DOMException('no', 'NotAllowedError')));
    click();
    expect((await screen.findByRole('alert')).textContent).toBe(en.bookshelf_share_failed);
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });

  it('has no Share button when the file cannot be shared', () => {
    ready(() => Promise.resolve(), false);
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
  });
});

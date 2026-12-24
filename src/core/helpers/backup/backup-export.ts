// Port of lib/core/helpers/backup/backup_export.dart (`prepareTemporaryBackup`,
// `_writeTempBackupFile`). Produces the zip bytes; saving/sharing is up to the UI.
import { coverSnapshot } from '../../../resources/covers';
import { contentRevision } from '../../../resources/content-revision';
import { strToU8 } from 'fflate';
import { Book } from '../../../model/book';
import {
  BACKUP_VERSION,
  BOOKS_FILE,
  BOOK_SEPARATOR,
  BackupError,
  CHALLENGES_FILE,
  INFO_FILE,
  LEGACY_BOOK_SEPARATOR,
  SETTINGS_FILE,
  withLibraryLock,
  type Library,
} from './backup-general';
import { backupErrorOfZip, zipArchive, type ZipOptions } from './zip';
import type { ZipEntry } from './zip-core';

export interface ExportReport {
  books: number;
  covers: number;
  /** Book ids with has_cover = 1 but no cover file: exported with has_cover = 0. */
  missingCovers: number[];
  /** The library's content revision this backup holds (contract 10). */
  revision: number;
}

/** Aborting `signal` rejects with its reason and releases the library lock. */
export function createBackup(
  lib: Library,
  opts: ZipOptions = {},
): Promise<{ bytes: Uint8Array; report: ExportReport }> {
  return withLibraryLock(() => createBackupUnlocked(lib, opts));
}

/** For callers already holding the library lock. */
export async function createBackupUnlocked(
  lib: Library,
  opts: ZipOptions = {},
): Promise<{ bytes: Uint8Array; report: ExportReport }> {
  const rows = await lib.db.select('SELECT * FROM booksTable ORDER BY id');
  const books = rows.map((r) => Book.fromJSON(r));
  const { generation, files: coverFileOf } = await coverSnapshot(lib.db);

  const broken = books.filter((b) => JSON.stringify(b.toJSON()).includes(BOOK_SEPARATOR));
  if (broken.length > 0) {
    throw new BackupError(
      'separator-in-book',
      `These books contain "${BOOK_SEPARATOR}", which the backup format cannot store: ` +
        broken.map((b) => `"${b.title}" (id ${b.id})`).join(', '),
      [broken.map((b) => b.title).join(', ')],
    );
  }

  const files: Record<string, ZipEntry> = {};
  const entries: string[] = [];
  const report: ExportReport = {
    books: books.length,
    covers: 0,
    missingCovers: [],
    revision: await contentRevision(lib.db),
  };

  for (const book of books) {
    opts.signal?.throwIfAborted();
    let out = book;
    if (book.hasCover && book.id !== null) {
      const file = coverFileOf.get(book.id);
      const cover = file === undefined ? null : await lib.covers.readFile(generation, file);
      if (cover) {
        files[`${book.id}.jpg`] = { bytes: cover, store: true };
        report.covers++;
      } else {
        // Openreads would export has_cover = 1 and then drop this book on restore.
        out = book.copyWith({ hasCover: false });
        report.missingCovers.push(book.id);
      }
    }
    // Openreads splits at the old separator inside a text too, and two tags in braces make it:
    // with one character escaped the JSON says the same.
    entries.push(JSON.stringify(out.toJSON()).replaceAll(LEGACY_BOOK_SEPARATOR, '}\\u007c||||{'));
  }

  const text = (s: string): ZipEntry => ({ bytes: strToU8(s), store: false });
  files[BOOKS_FILE] = text(entries.join(BOOK_SEPARATOR));
  const challenges = await lib.challenges.load();
  if (challenges !== null) files[CHALLENGES_FILE] = text(challenges);
  if (lib.settings)
    files[SETTINGS_FILE] = text(JSON.stringify({ version: 1, settings: lib.settings.toJson() }));
  files[INFO_FILE] = text(`App version: ${lib.appVersion}\nBackup version: ${BACKUP_VERSION}`);

  try {
    return { bytes: await zipArchive(files, opts), report };
  } catch (e) {
    throw backupErrorOfZip(e);
  }
}

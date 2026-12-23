// Port of lib/core/helpers/backup/backup_export.dart (`prepareTemporaryBackup`,
// `_writeTempBackupFile`). Produces the zip bytes; saving/sharing is up to the UI.
import { coverSnapshot } from '../../../resources/covers';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { Book } from '../../../model/book';
import {
  BACKUP_VERSION,
  BOOKS_FILE,
  BOOK_SEPARATOR,
  BackupError,
  CHALLENGES_FILE,
  INFO_FILE,
  withLibraryLock,
  type Library,
} from './backup-general';

export interface ExportReport {
  books: number;
  covers: number;
  /** Book ids with has_cover = 1 but no cover file: exported with has_cover = 0. */
  missingCovers: number[];
}

export function createBackup(lib: Library): Promise<{ bytes: Uint8Array; report: ExportReport }> {
  return withLibraryLock(() => createBackupUnlocked(lib));
}

/** For callers already holding the library lock. */
export async function createBackupUnlocked(
  lib: Library,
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

  const files: Zippable = {};
  const entries: string[] = [];
  const report: ExportReport = { books: books.length, covers: 0, missingCovers: [] };

  for (const book of books) {
    let out = book;
    if (book.hasCover && book.id !== null) {
      const file = coverFileOf.get(book.id);
      const cover = file === undefined ? null : await lib.covers.readFile(generation, file);
      if (cover) {
        files[`${book.id}.jpg`] = [cover, { level: 0 }]; // JPEGs don't compress
        report.covers++;
      } else {
        // Openreads would export has_cover = 1 and then drop this book on restore.
        out = book.copyWith({ hasCover: false });
        report.missingCovers.push(book.id);
      }
    }
    entries.push(JSON.stringify(out.toJSON()));
  }

  files[BOOKS_FILE] = strToU8(entries.join(BOOK_SEPARATOR));
  const challenges = await lib.challenges.load();
  if (challenges !== null) files[CHALLENGES_FILE] = strToU8(challenges);
  files[INFO_FILE] = strToU8(`App version: ${lib.appVersion}\nBackup version: ${BACKUP_VERSION}`);

  return { bytes: zipSync(files, { level: 6 }), report };
}

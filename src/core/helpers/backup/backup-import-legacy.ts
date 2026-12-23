// Port of the legacy (Android-only) restore paths of lib/core/helpers/backup/backup_import.dart:
// `_restoreBackupVersion4` / `_restoreChallengeTargetsV4` (P1-2a) and v3 (P1-2b).
// Both feed the same validated, all-or-nothing staged restore as v5 (`applyParsedBackup`);
// Dart's per-book "skip and show a snackbar" becomes Phase 0's whole-file refusal.
import { unzipSync, strFromU8 } from 'fflate';
import { BOOKS_FILE, BackupError, type Library } from './backup-general';
import {
  parseBookEntries,
  parseChallengesFile,
  UnreadableEntriesError,
  type ParsedBackup,
} from './backup-import';
import { dartIntTryParse } from '../csv/dart-number';
import {
  bookFromBackupV3FromJson,
  bookFromBookFromBackupV3,
} from '../../../model/book-from-backup-v3';
import { yearFromBackupV3FromJson } from '../../../model/year-from-backup-v3';
import { YearlyChallenge } from '../../../model/yearly-challenge';

function unzip(bytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes);
  } catch {
    throw new BackupError('not-a-zip', 'This file is not a valid backup (not a zip archive).');
  }
}

/**
 * Dart `Uint8List.fromList(json['cover'].cast<int>())`: a list of integers, each truncated to its
 * low 8 bits like Uint8List does (300 → 44, -1 → 255). A non-integer element throws, like the cast.
 */
function embeddedCover(value: unknown): Uint8Array | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) throw new Error('cover is not a list of bytes');
  const out = new Uint8Array(value.length);
  value.forEach((v, i) => {
    if (typeof v !== 'number' || !Number.isInteger(v)) {
      throw new Error(`cover byte ${i} is not an integer`);
    }
    out[i] = v & 0xff;
  });
  return out;
}

/**
 * v4: `books.backup` entries (`@@@@@`, or the first v2 backups' `|||||`), each possibly carrying
 * its cover as a `cover` byte list; `challenges.backup` replaces the challenges, its absence
 * clears them. No info.txt check (Android picks v4 by file name). Ids are kept as in the file.
 */
export function parseBackupV4(bytes: Uint8Array): ParsedBackup {
  const files = unzip(bytes);
  const booksBytes = files[BOOKS_FILE];
  if (!booksBytes) throw new BackupError('books-missing', 'This backup has no books.backup file.');
  // Dart: a non-null `cover` makes hasCover true; has_cover in the JSON is otherwise kept, but a
  // flag without bytes would point at no file, so we store has_cover = 0 then (contract 3).
  const parsed = parseBookEntries(strFromU8(booksBytes), (_book, json) => {
    const cover = embeddedCover(json.cover);
    return cover && cover.length > 0 ? cover : null;
  });
  parsed.challenges = parseChallengesFile(files);
  return parsed;
}

/**
 * v3 (Openreads 1.x): a zip with `books.sql` (SQLite, table `Book`) and optionally `years.sql`
 * (table `Year`). Books are converted with `Book.fromBookFromBackupV3` and inserted as new books
 * (ids allocated at restore, like Dart's inserts). Challenges: no years.sql → keep the current
 * ones (Dart returns early); an empty `Year` table → clear; otherwise replace.
 * Deviation: Dart computes a blurhash for each cover here; we store null and Phase 3 backfills it.
 */
export async function parseBackupV3(
  lib: Library,
  bytes: Uint8Array,
  clock: () => number = Date.now,
): Promise<ParsedBackup> {
  const files = unzip(bytes);
  const booksSql = files['books.sql'];
  if (!booksSql) throw new BackupError('books-missing', 'This backup has no books.sql file.');
  const read = lib.db.readDetachedDatabase?.bind(lib.db);
  if (!read)
    throw new BackupError('v3-unsupported', 'This browser cannot read Openreads 1.x backups.');

  let bookRows: Record<string, unknown>[];
  try {
    [bookRows = []] = await read(booksSql, ['SELECT * FROM Book']);
  } catch {
    throw new BackupError('books-unreadable', "This backup's books.sql can't be read.");
  }

  const parsed: ParsedBackup = {
    books: [],
    covers: new Map(),
    coversWithoutId: new Map(),
    challenges: null,
    keepChallenges: false,
    skipped: [],
    coversMissing: [],
    uuidsRegenerated: 0,
  };
  bookRows.forEach((row, index) => {
    try {
      const old = bookFromBackupV3FromJson(row);
      const book = bookFromBookFromBackupV3(old, null, clock);
      const cover = old.bookCoverImg;
      if (cover && cover.length > 0) {
        book.hasCover = true;
        parsed.coversWithoutId.set(book, cover);
      }
      parsed.books.push(book);
    } catch (e) {
      parsed.skipped.push({ index, reason: e instanceof Error ? e.message : String(e) });
    }
  });
  if (parsed.skipped.length > 0) throw new UnreadableEntriesError(parsed.skipped);

  const yearsSql = files['years.sql'];
  if (!yearsSql) {
    parsed.keepChallenges = true;
    return parsed;
  }
  let yearRows: Record<string, unknown>[];
  try {
    [yearRows = []] = await read(yearsSql, ['SELECT * FROM Year']);
  } catch {
    throw new BackupError('challenges-damaged', "This backup's years.sql can't be read.");
  }
  parsed.challenges = challengesFromYears(yearRows);
  return parsed;
}

/** `_restoreChallengeTargetsFromBackup3`'s string building. Null = clear. */
function challengesFromYears(rows: Record<string, unknown>[]): string | null {
  if (rows.length === 0) return null;
  const entries: string[] = [];
  try {
    for (const row of rows) {
      const y = yearFromBackupV3FromJson(row);
      if (y.year === null) {
        // Dart skips a null year only while nothing was added yet; later it calls int.parse(null!).
        if (entries.length === 0) continue;
        throw new Error('a challenge year is missing');
      }
      const year = dartIntTryParse(y.year);
      if (year === null) throw new Error(`challenge year "${y.year}" is not a number`);
      entries.push(
        JSON.stringify(new YearlyChallenge(year, y.yearChallengeBooks, y.yearChallengePages)),
      );
    }
  } catch (e) {
    throw new BackupError(
      'challenges-damaged',
      `The reading challenges in this backup are damaged: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  // Dart would store an empty string when every year was null; that means no challenges.
  return entries.length === 0 ? null : entries.join('|||||');
}

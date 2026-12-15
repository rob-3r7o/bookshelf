// Port of the legacy (Android-only) restore paths of lib/core/helpers/backup/backup_import.dart:
// `_restoreBackupVersion4` / `_restoreChallengeTargetsV4` (P1-2a) and v3 (P1-2b).
// Both feed the same validated, all-or-nothing staged restore as v5 (`applyParsedBackup`);
// Dart's per-book "skip and show a snackbar" becomes Phase 0's whole-file refusal.
import { unzipSync, strFromU8 } from 'fflate';
import { BOOKS_FILE, BackupError, type Library } from './backup-general';
import { parseBookEntries, parseChallengesFile, type ParsedBackup } from './backup-import';

function unzip(bytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes);
  } catch {
    throw new BackupError('This file is not a valid backup (not a zip archive).');
  }
}

/** Dart `Uint8List.fromList(json['cover'].cast<int>())`: a list of byte values. */
function embeddedCover(value: unknown): Uint8Array | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) throw new Error('cover is not a list of bytes');
  const out = new Uint8Array(value.length);
  value.forEach((v, i) => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 255) {
      throw new Error(`cover byte ${i} is not a byte value`);
    }
    out[i] = v;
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
  if (!booksBytes) throw new BackupError('This backup has no books.backup file.');
  // Dart: a non-null `cover` makes hasCover true; has_cover in the JSON is otherwise kept, but a
  // flag without bytes would point at no file, so we store has_cover = 0 then (contract 3).
  const parsed = parseBookEntries(strFromU8(booksBytes), (_book, json) => {
    const cover = embeddedCover(json.cover);
    return cover && cover.length > 0 ? cover : null;
  });
  parsed.challenges = parseChallengesFile(files);
  return parsed;
}

/** v3 (zip with SQLite files): implemented in P1-2b. */
export function parseBackupV3(lib: Library, bytes: Uint8Array): Promise<ParsedBackup> {
  void lib;
  void bytes;
  return Promise.reject(new BackupError('Openreads 1.x backups (v3) are not supported yet.'));
}

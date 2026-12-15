// Port of the v5 path of lib/core/helpers/backup/backup_import.dart, made safe:
// Openreads deletes all books first and then parses entries one by one. Here the whole archive
// is parsed and validated first, covers are written to a new generation, and only then are the
// books, the covers pointer and (after commit) the challenges replaced. A failure before the
// swap leaves the previous library exactly as it was.
import { coverFileName } from '../../../resources/cover-store';
import { collectCoverGarbage } from '../../../resources/covers';
import { strFromU8, unzipSync } from 'fflate';
import { insertBookStatement } from '../../../database/database-controler';
import { Book } from '../../../model/book';
import {
  parseChallenges,
  saveChallengesStatement,
} from '../../../logic/bloc/challenge-bloc/challenge-storage';
import { newGenerationName } from '../../../resources/cover-store';
import type { SqlStatement } from '../../../database/sql-db';
import { createBackupUnlocked } from './backup-export';
import {
  BACKUP_VERSION,
  BOOKS_FILE,
  BOOK_SEPARATOR,
  BackupError,
  CHALLENGES_FILE,
  INFO_FILE,
  LEGACY_BOOK_SEPARATOR,
  currentCoverGeneration,
  parseInfoVersion,
  setCoverGenerationStatement,
  withLibraryLock,
  type Library,
} from './backup-general';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SkippedEntry {
  /** 0-based position in books.backup. */
  index: number;
  reason: string;
}

export interface ParsedBackup {
  books: Book[];
  covers: Map<number, Uint8Array>;
  /** Raw challenges string, or null when the backup has none (restore then clears them). */
  challenges: string | null;
  skipped: SkippedEntry[];
  /** Ids with has_cover = 1 but no `<id>.jpg` in the archive: restored with has_cover = 0. */
  coversMissing: number[];
  /** Duplicate or malformed uuids dropped (the database generates new ones). */
  uuidsRegenerated: number;
}

export interface RestoreReport {
  books: number;
  covers: number;
  skipped: SkippedEntry[];
  coversMissing: number[];
  uuidsRegenerated: number;
  challenges: 'restored' | 'cleared';
}

/**
 * A copy of the current library is saved before anything is replaced (contract 7). Skipping it
 * must be explicit, e.g. when the user chose to continue although the current library can't be
 * exported.
 */
export type RestoreOptions =
  { saveSafetyCopy: (bytes: Uint8Array) => Promise<void> } | { skipSafetyCopy: true };

/** Thrown when entries of books.backup can't be read; nothing is restored in that case. */
export class UnreadableEntriesError extends BackupError {
  constructor(readonly skipped: SkippedEntry[]) {
    super(
      `${skipped.length} book(s) in this backup can't be read, so nothing was restored: ` +
        skipped
          .slice(0, 5)
          .map((s) => `#${s.index + 1}: ${s.reason}`)
          .join('; ') +
        (skipped.length > 5 ? '; …' : ''),
    );
    this.name = 'UnreadableEntriesError';
  }
}

/** Parse and validate a v5 archive without touching any storage. Throws `BackupError`. */
export function parseBackup(bytes: Uint8Array): ParsedBackup {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new BackupError('This file is not a valid backup (not a zip archive).');
  }

  const infoBytes = files[INFO_FILE];
  const version = parseInfoVersion(infoBytes ? strFromU8(infoBytes) : undefined);
  if (version !== BACKUP_VERSION) {
    throw new BackupError(
      version === null
        ? 'This file is not a valid backup (info.txt missing or unreadable).'
        : `Backup version ${version} is not supported (expected ${BACKUP_VERSION}).`,
    );
  }

  const booksBytes = files[BOOKS_FILE];
  if (!booksBytes) throw new BackupError('This backup has no books.backup file.');
  const text = strFromU8(booksBytes).replaceAll(LEGACY_BOOK_SEPARATOR, `}${BOOK_SEPARATOR}{`);

  const parsed: ParsedBackup = {
    books: [],
    covers: new Map(),
    challenges: null,
    skipped: [],
    coversMissing: [],
    uuidsRegenerated: 0,
  };

  const ids = new Set<number>();
  const uuids = new Set<string>();
  const entries = text === '' ? [] : text.split(BOOK_SEPARATOR);
  entries.forEach((entry, index) => {
    let book: Book;
    try {
      const json: unknown = JSON.parse(entry);
      if (typeof json !== 'object' || json === null || Array.isArray(json)) {
        throw new Error('not a JSON object');
      }
      book = Book.fromJSON(json as Record<string, unknown>);
    } catch (e) {
      parsed.skipped.push({ index, reason: e instanceof Error ? e.message : String(e) });
      return;
    }
    if (book.id !== null) {
      if (ids.has(book.id)) {
        parsed.skipped.push({ index, reason: `duplicate id ${book.id}` });
        return;
      }
      ids.add(book.id);
    }
    if (book.uuid !== null) {
      const key = book.uuid.toLowerCase();
      if (!UUID.test(book.uuid) || uuids.has(key)) {
        book.uuid = null;
        parsed.uuidsRegenerated++;
      } else {
        uuids.add(key);
      }
    }
    if (book.hasCover) {
      const cover = book.id !== null ? files[`${book.id}.jpg`] : undefined;
      if (cover && cover.length > 0) {
        parsed.covers.set(book.id as number, cover);
      } else {
        book.hasCover = false;
        if (book.id !== null) parsed.coversMissing.push(book.id);
      }
    }
    parsed.books.push(book);
  });

  // Contract 7: validate everything first. A partly unreadable backup replaces nothing.
  if (parsed.skipped.length > 0) throw new UnreadableEntriesError(parsed.skipped);

  const challengesBytes = files[CHALLENGES_FILE];
  if (challengesBytes) {
    const raw = strFromU8(challengesBytes);
    try {
      parseChallenges(raw);
    } catch {
      throw new BackupError('The reading challenges in this backup are damaged.');
    }
    parsed.challenges = raw;
  }

  return parsed;
}

/** Replace the whole library with the backup's content. All or nothing. */
export async function restoreBackup(
  lib: Library,
  bytes: Uint8Array,
  opts: RestoreOptions,
): Promise<RestoreReport> {
  const parsed = parseBackup(bytes);

  const report = await withLibraryLock(async (): Promise<RestoreReport> => {
    if ('saveSafetyCopy' in opts) {
      const { bytes: current } = await createBackupUnlocked(lib);
      await opts.saveSafetyCopy(current);
    }

    const oldGeneration = await currentCoverGeneration(lib.db);
    const generation = newGenerationName(lib.now?.());
    try {
      for (const [id, cover] of parsed.covers) {
        await lib.covers.writeFile(generation, coverFileName(id), cover);
      }

      // Books, the covers pointer and the challenges change in one transaction.
      const statements: SqlStatement[] = [
        { sql: 'DELETE FROM booksTable' },
        { sql: 'DELETE FROM web_covers' },
      ];
      for (const book of parsed.books) statements.push(insertBookStatement(book));
      // Copy-on-write pointer: each restored cover is `<id>.jpg` in the new generation.
      for (const book of parsed.books) {
        if (book.hasCover && book.id !== null && parsed.covers.has(book.id)) {
          statements.push({
            sql: 'INSERT INTO web_covers (book_id, file) VALUES (?, ?)',
            bind: [book.id, coverFileName(book.id)],
          });
        }
      }
      statements.push(setCoverGenerationStatement(generation));
      statements.push(saveChallengesStatement(parsed.challenges));
      await lib.db.batch(statements);
    } catch (e) {
      await lib.covers.removeGeneration(generation).catch(() => undefined);
      throw e;
    }

    // Committed: from here on the restore has succeeded. Leftover files are harmless and are
    // removed again at the next startup, so a cleanup failure is only logged.
    await removeOtherCoverGenerations(lib, generation, oldGeneration).catch((e: unknown) =>
      console.warn('Cover cleanup after restore failed; will retry at startup', e),
    );

    return {
      books: parsed.books.length,
      covers: parsed.covers.size,
      skipped: parsed.skipped,
      coversMissing: parsed.coversMissing,
      uuidsRegenerated: parsed.uuidsRegenerated,
      challenges: parsed.challenges === null ? 'cleared' : 'restored',
    };
  });
  lib.events.emit({ kind: 'all' });
  return report;
}

/**
 * Remove cover generations that aren't current (leftovers of a restore interrupted by a closed
 * tab, a crash or a full disk) and unreferenced files in the current one (copy-on-write
 * leftovers). Run at startup.
 */
export function cleanupCoverGenerations(lib: Library): Promise<void> {
  return withLibraryLock(async () => {
    await removeOtherCoverGenerations(lib, await currentCoverGeneration(lib.db));
    await collectCoverGarbage(lib);
  });
}

/** Caller holds the library lock. */
async function removeOtherCoverGenerations(
  lib: Library,
  current: string,
  ...alsoRemove: string[]
): Promise<void> {
  const all = new Set([...(await lib.covers.listGenerations()), ...alsoRemove]);
  all.delete(current);
  for (const g of all) await lib.covers.removeGeneration(g).catch(() => undefined);
}

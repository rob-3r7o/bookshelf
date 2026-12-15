// Port of the v5 path of lib/core/helpers/backup/backup_import.dart, made safe:
// Openreads deletes all books first and then parses entries one by one. Here the whole archive
// is parsed and validated first, covers are written to a new generation, and only then are the
// books, the covers pointer and (after commit) the challenges replaced. A failure before the
// swap leaves the previous library exactly as it was.
import { coverFileName } from '../../../resources/cover-store';
import { collectCoverGarbage, reconcileCoverMappings } from '../../../resources/covers';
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
  /** Covers of books without an id (legacy backups); their ids are allocated at restore. */
  coversWithoutId: Map<Book, Uint8Array>;
  /** Raw challenges string, or null when the backup has none (restore then clears them). */
  challenges: string | null;
  /** v3 without years.sql: Dart leaves the current challenges untouched. */
  keepChallenges: boolean;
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
  challenges: 'restored' | 'cleared' | 'kept';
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

/**
 * The book entries of a `books.backup` text (v4 and v5), validated as a whole: any unreadable
 * entry throws `UnreadableEntriesError` (contract 7). `coverOf` returns the entry's cover bytes,
 * `null` for no cover, or `'missing'` when the entry claims a cover the archive lacks; it may
 * throw to mark the entry unreadable.
 */
export function parseBookEntries(
  text: string,
  coverOf: (book: Book, json: Record<string, unknown>) => Uint8Array | null | 'missing',
): ParsedBackup {
  const normalized = text.replaceAll(LEGACY_BOOK_SEPARATOR, `}${BOOK_SEPARATOR}{`);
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
  const ids = new Set<number>();
  const uuids = new Set<string>();
  const entries = normalized === '' ? [] : normalized.split(BOOK_SEPARATOR);
  entries.forEach((entry, index) => {
    let book: Book;
    let cover: Uint8Array | null | 'missing';
    try {
      const json: unknown = JSON.parse(entry);
      if (typeof json !== 'object' || json === null || Array.isArray(json)) {
        throw new Error('not a JSON object');
      }
      book = Book.fromJSON(json as Record<string, unknown>);
      cover = coverOf(book, json as Record<string, unknown>);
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
    book.hasCover = cover instanceof Uint8Array;
    if (cover instanceof Uint8Array) {
      if (book.id !== null) parsed.covers.set(book.id, cover);
      else parsed.coversWithoutId.set(book, cover);
    } else if (cover === 'missing' && book.id !== null) {
      parsed.coversMissing.push(book.id);
    }
    parsed.books.push(book);
  });
  // Contract 7: validate everything first. A partly unreadable backup replaces nothing.
  if (parsed.skipped.length > 0) throw new UnreadableEntriesError(parsed.skipped);
  return parsed;
}

/** Read and validate `challenges.backup` (absent → null). */
export function parseChallengesFile(files: Record<string, Uint8Array>): string | null {
  const bytes = files[CHALLENGES_FILE];
  if (!bytes) return null;
  const raw = strFromU8(bytes);
  // An empty file means no challenges (contract 10: clear), not damage.
  if (raw === '') return null;
  try {
    parseChallenges(raw);
  } catch {
    throw new BackupError('The reading challenges in this backup are damaged.');
  }
  return raw;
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

  const parsed = parseBookEntries(strFromU8(booksBytes), (book) => {
    if (!book.hasCover) return null;
    const cover = book.id !== null ? files[coverFileName(book.id)] : undefined;
    return cover && cover.length > 0 ? cover : 'missing';
  });

  parsed.challenges = parseChallengesFile(files);
  return parsed;
}

/** Replace the whole library with a v5 backup's content. All or nothing. */
export async function restoreBackup(
  lib: Library,
  bytes: Uint8Array,
  opts: RestoreOptions,
): Promise<RestoreReport> {
  // async: parse errors reject the promise rather than throw synchronously.
  return applyParsedBackup(lib, parseBackup(bytes), opts);
}

/**
 * Restore a backup file the way Openreads on Android picks the format: a name containing
 * `Openreads-4-` is v4, `openreads_3_` is v3, anything else must be v5 (info.txt).
 */
export async function restoreBackupFile(
  lib: Library,
  file: { name: string; bytes: Uint8Array },
  opts: RestoreOptions,
): Promise<RestoreReport> {
  const legacy = await import('./backup-import-legacy');
  if (file.name.includes('Openreads-4-')) {
    return applyParsedBackup(lib, legacy.parseBackupV4(file.bytes), opts);
  }
  if (file.name.includes('openreads_3_')) {
    return applyParsedBackup(lib, await legacy.parseBackupV3(lib, file.bytes, lib.now), opts);
  }
  return restoreBackup(lib, file.bytes, opts);
}

/**
 * Ids for books without one, as Dart's inserts after `removeAllBooks` would get them: SQLite's
 * AUTOINCREMENT continues from max(sqlite_sequence, every id inserted so far), in order.
 */
async function allocateMissingIds(lib: Library, parsed: ParsedBackup): Promise<void> {
  if (!parsed.books.some((b) => b.id === null)) return;
  const row = (await lib.db.select("SELECT seq FROM sqlite_sequence WHERE name = 'booksTable'"))[0];
  let seq = Number(row?.seq ?? 0);
  for (const book of parsed.books) {
    if (book.id !== null) {
      seq = Math.max(seq, book.id);
    } else {
      book.id = ++seq;
      const cover = parsed.coversWithoutId.get(book);
      if (cover) parsed.covers.set(book.id, cover);
    }
  }
  parsed.coversWithoutId.clear();
}

/** Replace the whole library with parsed backup content (any version). All or nothing. */
export async function applyParsedBackup(
  lib: Library,
  parsed: ParsedBackup,
  opts: RestoreOptions,
): Promise<RestoreReport> {
  const report = await withLibraryLock(async (): Promise<RestoreReport> => {
    if ('saveSafetyCopy' in opts) {
      const { bytes: current } = await createBackupUnlocked(lib);
      await opts.saveSafetyCopy(current);
    }

    await allocateMissingIds(lib, parsed);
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
      if (!parsed.keepChallenges) statements.push(saveChallengesStatement(parsed.challenges));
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
      challenges: parsed.keepChallenges
        ? 'kept'
        : parsed.challenges === null
          ? 'cleared'
          : 'restored',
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
    await reconcileCoverMappings(lib);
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

// Port of the v5 path of lib/core/helpers/backup/backup_import.dart, made safe:
// Openreads deletes all books first and then parses entries one by one. Here the whole archive
// is parsed and validated first, covers are written to a new generation, and only then are the
// books, the covers pointer and (after commit) the challenges replaced. A failure before the
// swap leaves the previous library exactly as it was.
import { strFromU8, unzipSync } from 'fflate';
import { Book } from '../../../model/book';
import { parseChallenges } from '../../../logic/bloc/challenge-bloc/challenge-storage';
import { newGenerationName } from '../../../resources/cover-store';
import type { SqlStatement } from '../../../database/sql-db';
import { createBackup } from './backup-export';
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

export interface RestoreOptions {
  /**
   * Called with a backup of the current library before anything is replaced. If it throws,
   * the restore is aborted. Omit only when the current library is known to be empty or broken.
   */
  saveSafetyCopy?: (bytes: Uint8Array) => Promise<void>;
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

  if (entries.length > 0 && parsed.books.length === 0) {
    throw new BackupError('No book in this backup could be read.');
  }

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

/** Replace the whole library with the backup's content. */
export async function restoreBackup(
  lib: Library,
  bytes: Uint8Array,
  opts: RestoreOptions = {},
): Promise<RestoreReport> {
  const parsed = parseBackup(bytes);

  if (opts.saveSafetyCopy) {
    const { bytes: current } = await createBackup(lib);
    await opts.saveSafetyCopy(current);
  }

  const oldGeneration = await currentCoverGeneration(lib.db);
  const generation = newGenerationName(lib.now?.());
  try {
    for (const [id, cover] of parsed.covers) await lib.covers.write(generation, id, cover);

    const statements: SqlStatement[] = [{ sql: 'DELETE FROM booksTable' }];
    for (const book of parsed.books) statements.push(insertStatement(book));
    statements.push(setCoverGenerationStatement(generation));
    await lib.db.batch(statements);
  } catch (e) {
    await lib.covers.removeGeneration(generation).catch(() => undefined);
    throw e;
  }

  // Committed. From here on failures can't corrupt the library.
  lib.challenges.save(parsed.challenges);
  await cleanupCoverGenerations(lib, generation, oldGeneration);

  return {
    books: parsed.books.length,
    covers: parsed.covers.size,
    skipped: parsed.skipped,
    coversMissing: parsed.coversMissing,
    uuidsRegenerated: parsed.uuidsRegenerated,
    challenges: parsed.challenges === null ? 'cleared' : 'restored',
  };
}

/** Remove every cover generation except the current one (also leftovers of aborted restores). */
export async function cleanupCoverGenerations(
  lib: Library,
  current: string,
  ...alsoRemove: string[]
): Promise<void> {
  const all = new Set([...(await lib.covers.listGenerations()), ...alsoRemove]);
  all.delete(current);
  for (const g of all) await lib.covers.removeGeneration(g).catch(() => undefined);
}

function insertStatement(book: Book): SqlStatement {
  const json = book.toJSON();
  const entries = Object.entries(json).filter(([k, v]) => !(k === 'id' && v === null));
  return {
    sql:
      `INSERT INTO booksTable (${entries.map(([k]) => k).join(', ')}) ` +
      `VALUES (${entries.map(() => '?').join(', ')})`,
    bind: entries.map(([, v]) => v as string | number | null),
  };
}

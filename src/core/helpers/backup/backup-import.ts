// Port of lib/core/helpers/backup/backup_import.dart, the v5 restore, made safe:
// Openreads deletes all books first and then parses entries one by one. Here the whole archive
// is parsed and validated first, covers are written to a new generation, and only then are the
// books, the covers pointer and (after commit) the challenges replaced. A failure before the
// swap leaves the previous library exactly as it was.
import { coverFileName } from '../../../resources/cover-store';
import { strFromU8 } from 'fflate';
import { removeOtherCoverGenerations } from '../../../resources/storage-cleanup';
import { insertBookStatement } from '../../../database/database-controler';
import { forgetLastImport } from '../../../database/last-import';
import { restoredStatement } from '../../../database/sync-row';
import { Book } from '../../../model/book';
import {
  parseChallenges,
  saveChallengesStatement,
} from '../../../logic/bloc/challenge-bloc/challenge-storage';
import { newGenerationName } from '../../../resources/cover-store';
import {
  newSafetyCopyName,
  removeOldSafetyCopies,
  setSafetyCopyStatement,
} from '../../../resources/safety-copy';
import { contentRevision } from '../../../resources/content-revision';
import { clearRestoreMarker, markRestoreRunning } from '../../../resources/restore-marker';
import type { SqlStatement } from '../../../database/sql-db';
import { hasDamagedGenres } from '../../../model/book-genre';
import { isRecord } from '../../../logic/persist';
import { runAtOnce, runInSlices } from '../in-slices';
import { createBackupUnlocked } from './backup-export';
import { backupErrorOfZip, unzipArchive } from './zip';
import { ARCHIVE_LIMITS, unzipWithin, type ArchiveLimits, type ZipFiles } from './zip-core';
import {
  BACKUP_VERSION,
  BOOKS_FILE,
  BOOK_SEPARATOR,
  BackupError,
  CHALLENGES_FILE,
  INFO_FILE,
  SETTINGS_FILE,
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
  /** For a translated message; `reason` is English, for logs and the dev tool. */
  code: 'unreadable' | 'duplicate-id';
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
  /** The app's settings by store, or null: not in backups of Openreads or older ones of ours. */
  settings: Readonly<Record<string, unknown>> | null;
  skipped: SkippedEntry[];
  /** Ids with has_cover = 1 but no `<id>.jpg` in the archive: restored with has_cover = 0. */
  coversMissing: number[];
  /** Duplicate or malformed uuids dropped (the database generates new ones). */
  uuidsRegenerated: number;
  /** Books that had a genre which could not be read, and is left out. */
  genresDamaged: number;
}

export interface RestoreReport {
  books: number;
  covers: number;
  skipped: SkippedEntry[];
  coversMissing: number[];
  uuidsRegenerated: number;
  /** Books that had a genre which could not be read, and is left out. */
  genresDamaged: number;
  challenges: 'restored' | 'cleared' | 'kept';
  /** The backup's settings replaced the app's. */
  settings: boolean;
  /** The library's content revision right after the restore; null if it could not be read. */
  revision: number | null;
}

/**
 * A copy of the current library is saved before anything is replaced (contract 7). Skipping it
 * must be explicit: after `SafetyCopyError`, when the user chose to continue without one.
 */
export interface RestoreOptions {
  skipSafetyCopy?: boolean;
}

/** The current library could not be exported or its copy not saved. Nothing was replaced. */
export class SafetyCopyError extends BackupError {
  constructor(cause: unknown) {
    super(
      'safety-copy-failed',
      `The copy of the current library could not be saved: ${cause instanceof Error ? cause.message : String(cause)}`,
      [],
      { cause },
    );
    this.name = 'SafetyCopyError';
  }
}

/** Thrown when entries of books.backup can't be read; nothing is restored in that case. */
export class UnreadableEntriesError extends BackupError {
  constructor(readonly skipped: SkippedEntry[]) {
    super(
      'entries-unreadable',
      `${skipped.length} book(s) in this backup can't be read, so nothing was restored: ` +
        skipped
          .slice(0, 5)
          .map((s) => `#${s.index + 1}: ${s.reason}`)
          .join('; ') +
        (skipped.length > 5 ? '; …' : ''),
      [skipped.length],
    );
    this.name = 'UnreadableEntriesError';
  }
}

export function unreadableEntry(index: number, e: unknown): SkippedEntry {
  return { index, code: 'unreadable', reason: e instanceof Error ? e.message : String(e) };
}

/**
 * The entries of a books.backup file, still encoded, to be decoded one at a time: a v4 file holds the covers as number
 * lists and can be larger than the longest string a browser allows. The first v2 backups' `|||||`
 * separates entries only between braces, and not inside a text: two tags can be `{a}|||||{b}`.
 */
export function* splitBookEntries(bytes: Uint8Array): Generator<Uint8Array> {
  const AT = 0x40;
  const BAR = 0x7c;
  const isRun = (at: number, byte: number) => {
    for (let i = 0; i < BOOK_SEPARATOR.length; i++) if (bytes[at + i] !== byte) return false;
    return true;
  };
  // The byte order mark is dropped at the start of the file only, as when decoding it whole.
  let start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  if (start === bytes.length) return;
  /** Whether `at` is between the quotation marks of a JSON string. */
  const inText = (at: number) => {
    let inside = false;
    for (let i = start; i < at; i++) {
      if (bytes[i] === 0x5c) i++;
      else if (bytes[i] === 0x22) inside = !inside;
    }
    return inside;
  };
  for (let i = start; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte !== AT && byte !== BAR) continue;
    const between = byte === BAR && i > start && bytes[i - 1] === 0x7d && bytes[i + 5] === 0x7b;
    if (!isRun(i, byte) || (byte === BAR && (!between || inText(i)))) continue;
    yield bytes.subarray(start, i);
    start = i + BOOK_SEPARATOR.length;
    i = start - 1;
  }
  yield bytes.subarray(start);
}

/**
 * The book entries of a `books.backup` file (v4 and v5), validated as a whole: any unreadable
 * entry throws `UnreadableEntriesError` (contract 7). `coverOf` returns the entry's cover bytes,
 * `null` for no cover, or `'missing'` when the entry claims a cover the archive lacks; it may
 * throw to mark the entry unreadable. `clock`: the date of a book that has none. Yields between
 * entries (see in-slices.ts).
 */
export function* parseBookEntries(
  bytes: Uint8Array,
  coverOf: (book: Book, json: Record<string, unknown>) => Uint8Array | null | 'missing',
  clock?: () => number,
): Generator<void, ParsedBackup> {
  const parsed: ParsedBackup = {
    books: [],
    covers: new Map(),
    coversWithoutId: new Map(),
    challenges: null,
    keepChallenges: false,
    settings: null,
    skipped: [],
    coversMissing: [],
    uuidsRegenerated: 0,
    genresDamaged: 0,
  };
  const ids = new Set<number>();
  const uuids = new Set<string>();
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
  let index = -1;
  for (const entry of splitBookEntries(bytes)) {
    index++;
    yield;
    let book: Book;
    let raw: unknown;
    let cover: Uint8Array | null | 'missing';
    try {
      const json: unknown = JSON.parse(decoder.decode(entry));
      if (typeof json !== 'object' || json === null || Array.isArray(json)) {
        throw new Error('not a JSON object');
      }
      book = Book.fromJSON(json as Record<string, unknown>, clock);
      raw = (json as Record<string, unknown>).bs_genres;
      cover = coverOf(book, json as Record<string, unknown>);
    } catch (e) {
      parsed.skipped.push(unreadableEntry(index, e));
      continue;
    }
    if (book.id !== null) {
      if (ids.has(book.id)) {
        parsed.skipped.push({ index, code: 'duplicate-id', reason: `duplicate id ${book.id}` });
        continue;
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
    if (hasDamagedGenres(raw)) parsed.genresDamaged++;
    parsed.books.push(book);
  }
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
    throw new BackupError(
      'challenges-damaged',
      'The reading challenges in this backup are damaged.',
    );
  }
  return raw;
}

/** The settings file (absent → null). Damaged ones are left out: the books matter more. */
function parseSettingsFile(files: ZipFiles): Readonly<Record<string, unknown>> | null {
  const bytes = files[SETTINGS_FILE];
  if (!bytes) return null;
  try {
    const json: unknown = JSON.parse(strFromU8(bytes));
    if (isRecord(json) && isRecord(json.settings)) return json.settings;
  } catch {
    // below
  }
  console.warn('The settings in this backup are damaged');
  return null;
}

/** Parse and validate the files of a v5 archive. Throws `BackupError`. */
function* parseBackupFiles(files: ZipFiles, clock?: () => number): Generator<void, ParsedBackup> {
  const infoBytes = files[INFO_FILE];
  const version = parseInfoVersion(infoBytes ? strFromU8(infoBytes) : undefined);
  if (version !== BACKUP_VERSION) {
    throw new BackupError(
      version === null ? 'info-missing' : 'version-unsupported',
      version === null
        ? 'This file is not a valid backup (info.txt missing or unreadable).'
        : `Backup version ${version} is not supported (expected ${BACKUP_VERSION}).`,
      version === null ? [] : [version],
    );
  }

  const booksBytes = files[BOOKS_FILE];
  if (!booksBytes) throw new BackupError('books-missing', 'This backup has no books.backup file.');

  const parsed = yield* parseBookEntries(
    booksBytes,
    (book) => {
      if (!book.hasCover) return null;
      const cover = book.id !== null ? files[coverFileName(book.id)] : undefined;
      return cover && cover.length > 0 ? cover : 'missing';
    },
    clock,
  );

  parsed.challenges = parseChallengesFile(files);
  parsed.settings = parseSettingsFile(files);
  return parsed;
}

/** Parse a v5 archive at once, on this thread, without touching any storage (Node, tests). */
export function parseBackup(bytes: Uint8Array): ParsedBackup {
  let files: ZipFiles;
  try {
    files = unzipWithin(bytes, ARCHIVE_LIMITS);
  } catch (e) {
    throw backupErrorOfZip(e);
  }
  return runAtOnce(parseBackupFiles(files));
}

/** v3 and v4 keep the covers inside their one big entry, so only the total limits it. */
const LEGACY_LIMITS: Partial<ArchiveLimits> = { textBytes: ARCHIVE_LIMITS.totalBytes };

async function unzipBackup(
  source: Uint8Array | Blob,
  limits?: Partial<ArchiveLimits>,
): Promise<ZipFiles> {
  try {
    return await unzipArchive(source, limits);
  } catch (e) {
    throw backupErrorOfZip(e);
  }
}

/** Replace the whole library with a v5 backup's content. All or nothing. */
export function restoreBackup(
  lib: Library,
  source: Uint8Array | Blob,
  opts: RestoreOptions = {},
): Promise<RestoreReport> {
  return restoreParsed(
    lib,
    async () => runInSlices(parseBackupFiles(await unzipBackup(source))),
    opts,
  );
}

/** A picked backup file. Best passed as the `Blob` it is: only the zip worker then reads it into memory. */
export interface BackupFile {
  name: string;
  bytes: Uint8Array | Blob;
}

/**
 * Reads a backup file the way Openreads on Android picks the format: a name containing
 * `Openreads-4-` is v4, `openreads_3_` is v3, anything else must be v5 (info.txt). `clock`: the date
 * of the books that have none.
 */
export async function readBackupFile(
  lib: Library,
  { name, bytes }: BackupFile,
  clock?: () => number,
): Promise<ParsedBackup> {
  const v4 = name.includes('Openreads-4-');
  if (!v4 && !name.includes('openreads_3_'))
    return runInSlices(parseBackupFiles(await unzipBackup(bytes), clock));
  const legacy = await import('./backup-import-legacy');
  const files = await unzipBackup(bytes, LEGACY_LIMITS);
  return v4
    ? runInSlices(legacy.parseBackupV4Files(files, clock))
    : legacy.parseBackupV3Files(lib, files, clock ?? lib.now);
}

/** Replace the whole library with a backup file's content, of any format. */
export const restoreBackupFile = (
  lib: Library,
  file: BackupFile,
  opts: RestoreOptions = {},
): Promise<RestoreReport> => restoreParsed(lib, () => readBackupFile(lib, file), opts);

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

/**
 * Replace the whole library with what `parse` returns (any version). All or nothing. The lock and
 * the marker cover the parsing too: expanding a large archive is when a page is likeliest killed.
 */
async function restoreParsed(
  lib: Library,
  parse: () => Promise<ParsedBackup>,
  opts: RestoreOptions,
): Promise<RestoreReport> {
  const report = await withLibraryLock(async () => {
    const generation = newGenerationName(lib.now?.());
    await markRestoreRunning(lib.db, generation);
    try {
      const done = await replaceLibrary(lib, await parse(), generation, opts);
      await clearRestoreMarker(lib.db, generation);
      return done;
    } catch (e) {
      // With an unknown result the marker stays: the next start can tell.
      if (!(e instanceof BackupError && e.code === 'result-unknown'))
        await clearRestoreMarker(lib.db, generation);
      throw e;
    }
  });
  lib.events.emit({ kind: 'all' });
  return report;
}

/** Less room than this after a failed write: the disk is full. */
const FULL_BELOW_BYTES = 20 * 1024 ** 2;

/** The library is unchanged: why the new one could not be written. */
export async function notRestored(e: unknown): Promise<BackupError> {
  if (e instanceof BackupError) return e;
  const message = e instanceof Error ? e.message : String(e);
  let full =
    (e instanceof Error && e.name === 'QuotaExceededError') || message.includes('SQLITE_FULL');
  if (!full && message.includes('SQLITE_IOERR')) {
    // SQLite's browser storage reports every failed write like this, a full disk too.
    const storage = (globalThis.navigator as Navigator | undefined)?.storage;
    const room = await storage?.estimate?.().catch(() => undefined);
    full =
      room?.quota !== undefined &&
      room.usage !== undefined &&
      room.quota - room.usage < FULL_BELOW_BYTES;
  }
  return new BackupError(full ? 'storage-full' : 'write-failed', message, [], { cause: e });
}

/** Caller holds the library lock. */
async function replaceLibrary(
  lib: Library,
  parsed: ParsedBackup,
  generation: string,
  opts: RestoreOptions,
): Promise<RestoreReport> {
  await allocateMissingIds(lib, parsed);
  const oldGeneration = await currentCoverGeneration(lib.db);
  const copyName = opts.skipSafetyCopy ? null : newSafetyCopyName(lib.now?.());
  /** Undo our own file writes; anything left is removed at the next startup. */
  const discard = async () => {
    await lib.covers.removeGeneration(generation).catch(() => undefined);
    if (copyName !== null) await lib.safetyCopies.remove(copyName).catch(() => undefined);
  };

  if (copyName !== null) {
    try {
      const { bytes: current } = await createBackupUnlocked(lib);
      await lib.safetyCopies.write(copyName, current);
    } catch (e) {
      await discard();
      throw new SafetyCopyError(e);
    }
  }
  // Books, the covers pointer, the challenges and the safety copy pointer change in one transaction.
  const statements: SqlStatement[] = [
    { sql: 'DELETE FROM booksTable' },
    { sql: 'DELETE FROM web_covers' },
    forgetLastImport,
    restoredStatement,
  ];
  try {
    for (const [id, cover] of parsed.covers) {
      await lib.covers.writeFile(generation, coverFileName(id), cover);
    }
    for (const book of parsed.books) statements.push(insertBookStatement(book));
  } catch (e) {
    // First: with our files deleted, a full disk would no longer look full.
    const error = await notRestored(e);
    await discard();
    throw error;
  }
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
  if (copyName !== null) statements.push(setSafetyCopyStatement(copyName));
  if (!parsed.keepChallenges) statements.push(saveChallengesStatement(parsed.challenges));
  try {
    await lib.db.batch(statements);
  } catch (e) {
    // A rejected call does not prove that nothing was committed: the worker can die after the
    // commit, before its reply. Delete only what the database says it does not use.
    const now = await currentCoverGeneration(lib.db).catch(() => null);
    if (now === null) {
      throw new BackupError(
        'result-unknown',
        `The database stopped during the restore: ${e instanceof Error ? e.message : String(e)}`,
        [],
        { cause: e },
      );
    }
    if (now !== generation) {
      // First: with our files deleted, a full disk would no longer look full.
      const error = await notRestored(e);
      await discard();
      throw error;
    }
  }

  // Committed: from here on the restore has succeeded. Leftover files are harmless and are
  // removed again at the next startup, so a cleanup failure is only logged.
  await removeOtherCoverGenerations(lib, generation, oldGeneration).catch((e: unknown) =>
    console.warn('Cover cleanup after restore failed; will retry at startup', e),
  );
  await removeOldSafetyCopies(lib).catch((e: unknown) =>
    console.warn('Safety copy cleanup failed; will retry at startup', e),
  );

  return {
    books: parsed.books.length,
    covers: parsed.covers.size,
    skipped: parsed.skipped,
    coversMissing: parsed.coversMissing,
    uuidsRegenerated: parsed.uuidsRegenerated,
    genresDamaged: parsed.genresDamaged,
    challenges: parsed.keepChallenges
      ? 'kept'
      : parsed.challenges === null
        ? 'cleared'
        : 'restored',
    // After the commit: a restore that fails leaves the settings alone too.
    settings: parsed.settings !== null && (lib.settings?.replace(parsed.settings) ?? 0) > 0,
    // Never fails a restore that has committed.
    revision: await contentRevision(lib.db).catch(() => null),
  };
}

// Undoing the last CSV import (src/database/last-import.ts): which of its books are still as they
// were imported, and removing those for good. Not part of the first load. No Dart counterpart.
import { withLibraryLock, type AsyncDb, type Library } from '../core/helpers/backup/backup-general';
import {
  currentFingerprintSql,
  forgetLastImport,
  LAST_IMPORT_KEY,
  LAST_IMPORT_VERSION,
} from '../database/last-import';
import { isRecord } from '../logic/persist';
import { collectCoverGarbageQuietly } from './covers';

/** An import can be undone for 30 days. */
export const UNDO_IMPORT_MS = 30 * 24 * 60 * 60_000;

export interface UndoableImport {
  /** Which import: the id of its first book. SQLite gives no id twice. */
  id: number;
  /** When it was made (`Date.now()`). */
  at: number;
  /** How many of its books are as they were imported: undoing it removes them. */
  unchanged: number;
  /** How many were changed since: they stay. */
  changed: number;
}

interface ImportedBook {
  id: number;
  uuid: string;
  fingerprint: string;
}

/** Null for a record that is of another version or not valid in every part. */
function parseRecord(text: unknown): { at: number; books: ImportedBook[] } | null {
  try {
    const record: unknown = JSON.parse(String(text));
    if (!isRecord(record) || record.version !== LAST_IMPORT_VERSION) return null;
    if (!Number.isSafeInteger(record.at) || !Array.isArray(record.books)) return null;
    const books = record.books.map((entry: unknown): ImportedBook => {
      const [id, uuid, fingerprint] = entry as unknown[];
      if (!Number.isSafeInteger(id) || typeof uuid !== 'string' || typeof fingerprint !== 'string')
        throw new Error('Not a book');
      return { id: id as number, uuid, fingerprint };
    });
    if (books.length === 0 || new Set(books.map((b) => b.id)).size < books.length) return null;
    return { at: record.at as number, books };
  } catch {
    return null;
  }
}

/** The last import and its books as they are now. Caller holds the library lock. */
async function lastImport(db: AsyncDb) {
  const [meta] = await db.select('SELECT value FROM web_meta WHERE key = ?', [LAST_IMPORT_KEY]);
  const record = meta ? parseRecord(meta.value) : null;
  // To both sides: a clock that was wrong must not offer it for years.
  if (record === null || Math.abs(Date.now() - record.at) > UNDO_IMPORT_MS) return null;
  const rows = await db.select(
    `SELECT id, uuid, ${await currentFingerprintSql(db)} AS fingerprint FROM booksTable ` +
      'WHERE id IN (SELECT value FROM json_each(?))',
    [JSON.stringify(record.books.map((b) => b.id))], // one value: no variable limit
  );
  const now = new Map(rows.map((row) => [Number(row.id), row]));
  const unchanged: number[] = [];
  let changed = 0;
  for (const { id, uuid, fingerprint } of record.books) {
    const row = now.get(id);
    if (row?.uuid !== uuid) continue; // deleted for good, or another book by now
    if (row.fingerprint === fingerprint) unchanged.push(id);
    else changed++;
  }
  return { id: record.books[0]!.id, at: record.at, unchanged, changed };
}

/** The import that can be undone; null when there is none, or none of its books would go. */
export async function undoableImport(db: AsyncDb): Promise<UndoableImport | null> {
  // The lock: a restore in between would be compared with the record from before it.
  const last = await withLibraryLock(() => lastImport(db), { mode: 'shared' });
  if (last === null || last.unchanged.length === 0) return null;
  return { ...last, unchanged: last.unchanged.length };
}

/**
 * Removes the unchanged books of the import `id`, from the library or the trash, with their covers.
 * Which ones is decided here, under the lock, not by what the user was shown.
 */
export async function undoImport(
  lib: Pick<Library, 'db' | 'covers' | 'events'>,
  id: number,
): Promise<{ removed: number; kept: number }> {
  const { unchanged, changed } = await withLibraryLock(async () => {
    const last = await lastImport(lib.db);
    if (last?.id !== id) throw new Error('This import can no longer be undone');
    await lib.db.batch([
      {
        sql: 'DELETE FROM booksTable WHERE id IN (SELECT value FROM json_each(?))',
        bind: [JSON.stringify(last.unchanged)],
      },
      forgetLastImport,
    ]);
    await collectCoverGarbageQuietly(lib);
    return last;
  });
  lib.events.emit({ kind: 'books', ids: unchanged, undone: true });
  return { removed: unchanged.length, kept: changed };
}

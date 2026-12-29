// What the last CSV import added, so that it can be undone (src/resources/undo-import.ts, which
// reads it). It is written in the import's own transaction: there is never one without the other.
// No Dart counterpart.
import type { AsyncDb } from '../core/helpers/backup/backup-general';
import { fingerprintSql } from './book-fingerprint';
import type { SqlStatement } from './sql-db';

export const LAST_IMPORT_KEY = 'last_import';
export const LAST_IMPORT_VERSION = 1;

/** For whatever replaces the library, in the same transaction: there is nothing left to undo. */
export const forgetLastImport: SqlStatement = {
  sql: 'DELETE FROM web_meta WHERE key = ?',
  bind: [LAST_IMPORT_KEY],
};

/**
 * For a merge, in its transaction: the books that it found in the backup too are no longer only
 * the import's, so undoing the import must not delete them.
 */
export const keepFromUndo = (ids: readonly number[]): SqlStatement => ({
  sql:
    "UPDATE web_meta SET value = json_set(value, '$.books', json((SELECT json_group_array(json(b.value)) " +
    "FROM json_each(web_meta.value, '$.books') b " +
    "WHERE json_extract(b.value, '$[0]') NOT IN (SELECT value FROM json_each(?))))) " +
    'WHERE key = ? AND json_valid(value)',
  bind: [JSON.stringify(ids), LAST_IMPORT_KEY],
});

/** SQL for the fingerprint of a row of booksTable. */
export async function currentFingerprintSql(db: Pick<AsyncDb, 'select'>): Promise<string> {
  const columns = await db.select('PRAGMA table_info(booksTable)');
  return fingerprintSql(columns.map((c) => String(c.name)));
}

/**
 * To run last in the transaction that adds the books of an import: the id, uuid and fingerprint of
 * each. Caller holds the library lock. SQLite gives a new book a higher id than any other has, so
 * a book that was there before is never taken for an imported one.
 */
export async function rememberImport(db: Pick<AsyncDb, 'select'>): Promise<SqlStatement> {
  const [before] = await db.select('SELECT coalesce(max(id), 0) AS id FROM booksTable');
  return {
    sql:
      "INSERT INTO web_meta (key, value) SELECT ?, json_object('version', ?, 'at', ?, 'books', " +
      `json_group_array(json_array(id, uuid, ${await currentFingerprintSql(db)}))) ` +
      'FROM booksTable WHERE id > ? ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    bind: [LAST_IMPORT_KEY, LAST_IMPORT_VERSION, Date.now(), Number(before!.id)],
  };
}

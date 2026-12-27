// Receipts for saved book forms: written in the transaction that saves the book, so that the next
// start knows for certain that a snapshot in `bookshelf-temp` (form-storage.ts) was saved, whatever
// the page still managed to do about it. In `web_meta`, which is in no backup and no export. No Dart
// counterpart.
import type { AsyncDb } from '../core/helpers/backup/backup-general';
import type { SqlStatement } from '../database/sql-db';

const PREFIX = 'saved_form:';
/** Longer than a snapshot is offered (`FORM_LIFETIME_MS`). */
const KEPT_MS = 2 * 24 * 60 * 60 * 1000;

/** To run with the save of the form; removes those that no snapshot can need any more. */
export const savedFormReceipt = (token: string): SqlStatement[] => [
  {
    sql: 'DELETE FROM web_meta WHERE key GLOB ? AND CAST(value AS INTEGER) < ?',
    bind: [`${PREFIX}*`, Date.now() - KEPT_MS],
  },
  {
    sql: 'INSERT OR REPLACE INTO web_meta (key, value) VALUES (?, ?)',
    bind: [PREFIX + token, String(Date.now())],
  },
];

export const wasFormSaved = async (db: AsyncDb, token: string): Promise<boolean> =>
  (await db.select('SELECT 1 FROM web_meta WHERE key = ?', [PREFIX + token])).length > 0;

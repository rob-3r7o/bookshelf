// Copy-on-write covers (plans/phase-1.md, contract 3). No Dart equivalent: Openreads overwrites
// `<documents>/<id>.jpg` in place (book_cubit.dart `_saveCoverToStorage`), which can leave a
// book pointing at a half-written or missing file if the app dies mid-save.
//
// - A cover file is written under a new name before the transaction that references it.
// - `web_covers` is the only pointer: has_cover = 1 <=> a row exists <=> its file exists.
// - Files no row names are garbage, collected under the library lock.
import {
  currentCoverGeneration,
  type AsyncDb,
  type Library,
} from '../core/helpers/backup/backup-general';
import type { SqlStatement } from '../database/sql-db';
import { DEFAULT_COVER_GENERATION } from './cover-store';

/**
 * Generation and every book's cover file in one query (a consistent pair, contract 3). Used by
 * export and the safety copy.
 */
export async function coverSnapshot(
  db: AsyncDb,
): Promise<{ generation: string; files: Map<number, string> }> {
  const rows = await db.select(
    "SELECT (SELECT value FROM web_meta WHERE key = 'covers_generation') AS gen, " +
      'c.book_id, c.file FROM (SELECT 1) LEFT JOIN web_covers c',
  );
  const gen = rows[0]?.gen;
  const files = new Map<number, string>();
  for (const r of rows) if (r.book_id !== null) files.set(Number(r.book_id), String(r.file));
  return { generation: typeof gen === 'string' ? gen : DEFAULT_COVER_GENERATION, files };
}

/** Map book id → cover file name in the current generation. */
export async function coverFiles(db: AsyncDb): Promise<Map<number, string>> {
  const rows = await db.select('SELECT book_id, file FROM web_covers');
  return new Map(rows.map((r) => [Number(r.book_id), String(r.file)]));
}

/**
 * Cover bytes of a committed cover, or null. Generation and file name come from one query (a
 * consistent pair). Callers outside an exclusive operation must hold the lock in shared mode
 * (`Repository.readCover` does), so GC or a restore can't remove the file mid-read.
 */
export async function readCoverOf(
  lib: Pick<Library, 'db' | 'covers'>,
  bookId: number,
): Promise<Uint8Array | null> {
  const row = (
    await lib.db.select(
      "SELECT c.file, (SELECT value FROM web_meta WHERE key = 'covers_generation') AS gen " +
        'FROM web_covers c WHERE c.book_id = ?',
      [bookId],
    )
  )[0];
  if (!row) return null;
  const generation = typeof row.gen === 'string' ? row.gen : DEFAULT_COVER_GENERATION;
  return lib.covers.readFile(generation, String(row.file));
}

/** Point `bookId` (or the row just inserted, with `lastInsert`) at `file`, and set has_cover. */
export function setCoverStatements(bookId: number | 'lastInsert', file: string): SqlStatement[] {
  const id = bookId === 'lastInsert' ? 'last_insert_rowid()' : '?';
  const idBind = bookId === 'lastInsert' ? [] : [bookId];
  return [
    // With 'lastInsert', last_insert_rowid() is the new book's id in the first statement; after it,
    // it is web_covers' rowid, which is book_id (INTEGER PRIMARY KEY) — the same value — so the
    // UPDATE below still targets the new book.
    {
      sql: `INSERT INTO web_covers (book_id, file) SELECT ${id}, ? WHERE EXISTS (SELECT 1 FROM booksTable WHERE id = ${id}) ON CONFLICT(book_id) DO UPDATE SET file = excluded.file`,
      bind: [...idBind, file, ...idBind],
    },
    {
      sql: `UPDATE booksTable SET has_cover = 1 WHERE id = ${id} AND EXISTS (SELECT 1 FROM web_covers WHERE book_id = ${id})`,
      bind: [...idBind, ...idBind],
    },
  ];
}

/** Remove a book's cover: has_cover = 0, blur_hash = NULL, mapping deleted. */
export function removeCoverStatements(bookId: number): SqlStatement[] {
  return [
    { sql: 'DELETE FROM web_covers WHERE book_id = ?', bind: [bookId] },
    { sql: 'UPDATE booksTable SET has_cover = 0, blur_hash = NULL WHERE id = ?', bind: [bookId] },
  ];
}

/**
 * What the reader did with the cover in the form, for covers online (web migration 11), in the same
 * transaction: only a picture that somebody chose may take the place of the one online, and one that
 * was taken away here does not come back by itself. Until the next exchange it is a change of the book
 * too (`unsent`, src/logic/sync/exchange.ts). `set`: after the statements that set it; `remove`:
 * before those that remove it, as there has to be one to take away.
 */
export const readersCoverStatement = (bookId: number, did: 'set' | 'remove'): SqlStatement =>
  did === 'set'
    ? {
        sql:
          'INSERT INTO web_cover_sync (book_id, chosen, unsent) SELECT book_id, token, token ' +
          'FROM (SELECT book_id, ' +
          `coalesce((SELECT value FROM web_meta WHERE key = 'covers_generation'), '${DEFAULT_COVER_GENERATION}') || '/' || file AS token ` +
          'FROM web_covers WHERE book_id = ?) WHERE true ON CONFLICT(book_id) ' +
          'DO UPDATE SET chosen = excluded.chosen, unsent = excluded.unsent',
        bind: [bookId],
      }
    : {
        sql:
          'INSERT INTO web_cover_sync (book_id, removed) SELECT book_id, 1 FROM web_covers ' +
          'WHERE book_id = ? ON CONFLICT(book_id) DO UPDATE SET removed = 1, chosen = NULL, unsent = NULL',
        bind: [bookId],
      };

/**
 * Remove files of the current generation that no `web_covers` row names. Caller holds the
 * library lock. Only unreferenced files are touched, so a committed cover can never be removed.
 */
export async function collectCoverGarbage(lib: Pick<Library, 'db' | 'covers'>): Promise<number> {
  const generation = await currentCoverGeneration(lib.db);
  const referenced = new Set((await coverFiles(lib.db)).values());
  let removed = 0;
  for (const name of await lib.covers.listFiles(generation)) {
    if (!referenced.has(name)) {
      await lib.covers.removeFile(generation, name);
      removed++;
    }
  }
  return removed;
}

/**
 * Startup repair (caller holds the lock): a mapping whose file is missing — possible in databases
 * from before web migration 3, where has_cover could be 1 without a file — becomes "no cover", so
 * has_cover = 1 <=> mapping <=> file holds afterwards. Returns the repaired book ids.
 */
export async function reconcileCoverMappings(
  lib: Pick<Library, 'db' | 'covers'>,
): Promise<number[]> {
  const generation = await currentCoverGeneration(lib.db);
  const present = new Set(await lib.covers.listFiles(generation));
  const broken = [...(await coverFiles(lib.db))].filter(([, file]) => !present.has(file));
  if (broken.length === 0) return [];
  await lib.db.batch(broken.flatMap(([id]) => removeCoverStatements(id)));
  return broken.map(([id]) => id);
}

/** Best-effort GC after a committed operation: failures are logged, never rethrown. */
export async function collectCoverGarbageQuietly(
  lib: Pick<Library, 'db' | 'covers'>,
): Promise<void> {
  await collectCoverGarbage(lib).catch((e: unknown) =>
    console.warn('Cover garbage collection failed; will retry later', e),
  );
}

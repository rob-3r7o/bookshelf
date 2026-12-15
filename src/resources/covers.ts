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

/** Map book id → cover file name in the current generation. */
export async function coverFiles(db: AsyncDb): Promise<Map<number, string>> {
  const rows = await db.select('SELECT book_id, file FROM web_covers');
  return new Map(rows.map((r) => [Number(r.book_id), String(r.file)]));
}

/** Cover bytes of a committed cover, or null. Unlocked: may race GC right after a replace. */
export async function readCoverOf(
  lib: Pick<Library, 'db' | 'covers'>,
  bookId: number,
): Promise<Uint8Array | null> {
  const row = (await lib.db.select('SELECT file FROM web_covers WHERE book_id = ?', [bookId]))[0];
  if (!row) return null;
  return lib.covers.readFile(await currentCoverGeneration(lib.db), String(row.file));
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

/** Best-effort GC after a committed operation: failures are logged, never rethrown. */
export async function collectCoverGarbageQuietly(
  lib: Pick<Library, 'db' | 'covers'>,
): Promise<void> {
  await collectCoverGarbage(lib).catch((e: unknown) =>
    console.warn('Cover garbage collection failed; will retry later', e),
  );
}

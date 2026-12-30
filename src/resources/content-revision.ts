// The content revision (plans/phase-5a.md contract 10): a number that grows with every change to
// the books, their covers or the reading goals, in the same transaction as the change (triggers of
// web migration 6). The backup reminder compares it with the revision of the last backup, so it is
// also right after a crash or a reload. Computed blurhashes do not count. No Dart equivalent.
import type { AsyncDb } from '../core/helpers/backup/backup-general';

export async function contentRevision(db: AsyncDb): Promise<number> {
  const row = (await db.select("SELECT value FROM web_meta WHERE key = 'content_revision'"))[0];
  return Number(row?.value ?? 0);
}

/** The same for what is in the copy online: a cover, which is not in it, does not count (migration 11). */
export async function copyRevision(db: AsyncDb): Promise<number> {
  const row = (await db.select("SELECT value FROM web_meta WHERE key = 'copy_revision'"))[0];
  return Number(row?.value ?? 0);
}

/** Names this database, made with it (web migration 6): revisions of another one mean nothing here. */
export async function libraryId(db: AsyncDb): Promise<string> {
  const row = (await db.select("SELECT value FROM web_meta WHERE key = 'library_id'"))[0];
  return typeof row?.value === 'string' ? row.value : '';
}

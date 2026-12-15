import type { DbClient } from '../database/db-client';
import { ChallengeStorage } from '../logic/bloc/challenge-bloc/challenge-storage';
import { OpfsCoverStore, type CoverStore } from '../resources/cover-store';
import { readCoverOf } from '../resources/covers';

export async function libraryFingerprint(
  db: DbClient,
  coverStore: CoverStore = new OpfsCoverStore(),
): Promise<string> {
  const books = await db.select('SELECT * FROM booksTable ORDER BY id');
  const challenges = (await new ChallengeStorage(db).load()) ?? '';
  const hashes: string[] = [];
  for (const row of books) {
    if (row.has_cover !== 1 || typeof row.id !== 'number') continue;
    const bytes = await readCoverOf({ db, covers: coverStore }, row.id);
    if (bytes) hashes.push(`${row.id}:${await sha256(bytes)}`);
  }
  return sha256(new TextEncoder().encode(JSON.stringify(books) + challenges + hashes.join('')));
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

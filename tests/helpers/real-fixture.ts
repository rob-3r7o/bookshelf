// Access to the owner's real Openreads export in test_data/ (git-ignored, absent in CI).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';

export const TEST_DATA_DIR = resolve(import.meta.dirname, '../../test_data');

export function realBackupPath(): string | null {
  if (!existsSync(TEST_DATA_DIR)) return null;
  const name = readdirSync(TEST_DATA_DIR).find((f) => /\.backup(\.zip)?$/.test(f));
  return name ? join(TEST_DATA_DIR, name) : null;
}

export const hasRealBackup = realBackupPath() !== null;

export function readRealBackup(): Uint8Array {
  const p = realBackupPath();
  if (!p) throw new Error('No real backup in test_data/');
  return new Uint8Array(readFileSync(p));
}

/** Raw `books.backup` text of the real backup. */
export function realBooksBackupText(): string {
  const files = unzipSync(readRealBackup(), { filter: (f) => f.name === 'books.backup' });
  const entry = files['books.backup'];
  if (!entry) throw new Error('books.backup missing');
  return strFromU8(entry);
}

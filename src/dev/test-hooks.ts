// Handles for Playwright tests, exposed on window only in dev-tools builds.
import { createBackup } from '../core/helpers/backup/backup-export';
import { currentCoverGeneration, type Library } from '../core/helpers/backup/backup-general';
import {
  restoreBackup,
  restoreBackupFile,
  type RestoreReport,
} from '../core/helpers/backup/backup-import';
import type { DbClient } from '../database/db-client';
import { ChallengeStorage } from '../logic/bloc/challenge-bloc/challenge-storage';
import type { CoverStore } from '../resources/cover-store';
import { readCoverOf } from '../resources/covers';
import { browserLibrary } from '../resources/library';

export interface BookshelfTestHooks {
  db: DbClient;
  challenges: ChallengeStorage;
  library: Library;
  /** Restore from base64 without a safety copy. */
  restoreBase64(b64: string): Promise<RestoreReport>;
  /** Restore a named file (routing by name, like the dev screen) without a safety copy. */
  restoreFileBase64(name: string, b64: string): Promise<RestoreReport>;
  /**
   * Start a restore that stalls forever after writing `afterCovers` covers, before its commit.
   * Resolves once the stall is reached, so a test can kill the page mid-restore.
   */
  startStalledRestore(b64: string, afterCovers: number): Promise<void>;
  exportBase64(): Promise<string>;
  /** Consistency check: every book with has_cover = 1 has a file in the current generation. */
  checkCovers(): Promise<{ generation: string; generations: string[]; missing: number[] }>;
}

declare global {
  interface Window {
    __bookshelf?: BookshelfTestHooks;
  }
}

const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function installTestHooks(db: DbClient): void {
  const library = browserLibrary(db);
  window.__bookshelf = {
    db,
    challenges: library.challenges,
    library,
    restoreBase64: (b64) => restoreBackup(library, fromB64(b64), { skipSafetyCopy: true }),
    restoreFileBase64: (name, b64) =>
      restoreBackupFile(library, { name, bytes: fromB64(b64) }, { skipSafetyCopy: true }),
    startStalledRestore(b64, afterCovers) {
      return new Promise<void>((stalled) => {
        let written = 0;
        const covers: CoverStore = {
          removeFile: (g, name) => library.covers.removeFile(g, name),
          listFiles: (g) => library.covers.listFiles(g),
          listGenerations: () => library.covers.listGenerations(),
          readFile: (g, name) => library.covers.readFile(g, name),
          removeGeneration: (g) => library.covers.removeGeneration(g),
          async writeFile(g, name, bytes) {
            await library.covers.writeFile(g, name, bytes);
            if (++written >= afterCovers) {
              stalled();
              await new Promise(() => undefined); // never resumes
            }
          },
        };
        void restoreBackup({ ...library, covers }, fromB64(b64), { skipSafetyCopy: true });
      });
    },
    exportBase64: async () => toB64((await createBackup(library)).bytes),
    async checkCovers() {
      const generation = await currentCoverGeneration(db);
      const rows = await db.select('SELECT id FROM booksTable WHERE has_cover = 1');
      const missing: number[] = [];
      for (const r of rows) {
        if (!(await readCoverOf(library, Number(r.id)))) missing.push(Number(r.id));
      }
      return { generation, generations: await library.covers.listGenerations(), missing };
    },
  };
}

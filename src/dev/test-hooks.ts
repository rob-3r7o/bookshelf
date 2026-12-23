// Handles for Playwright tests, exposed on window only in dev-tools builds.
import { createBackup } from '../core/helpers/backup/backup-export';
import { encodeBlurHash } from '../core/helpers/blur-hash-encode';
import { currentCoverGeneration, type Library } from '../core/helpers/backup/backup-general';
import {
  restoreBackup,
  restoreBackupFile,
  type RestoreReport,
} from '../core/helpers/backup/backup-import';
import type { DbClient } from '../database/db-client';
import { ChallengeStorage } from '../logic/bloc/challenge-bloc/challenge-storage';
import type { CoverStore } from '../resources/cover-store';
import { newCoverFileName } from '../resources/cover-store';
import { coverFiles, readCoverOf } from '../resources/covers';
import { Repository } from '../resources/repository';
import { browserLibrary } from '../resources/library';

export interface BookshelfTestHooks {
  db: DbClient;
  challenges: ChallengeStorage;
  library: Library;
  /** Restore from base64 without a safety copy. */
  restoreBase64(b64: string): Promise<RestoreReport>;
  /** Restore a named file (routing by name, like the dev screen) without a safety copy. */
  restoreFileBase64(name: string, b64: string): Promise<RestoreReport>;
  /** Same from raw bytes (large backups: no base64 copy of the whole file). */
  restoreFileBytes(name: string, bytes: Uint8Array | Blob): Promise<RestoreReport>;
  /**
   * Start a restore (with a safety copy) that stalls forever after writing `afterCovers` covers, before its commit.
   * Resolves once the stall is reached, so a test can kill the page mid-restore.
   */
  startStalledRestore(b64: string, afterCovers: number): Promise<void>;
  exportBase64(): Promise<string>;
  /** Build a backup and drop it (timing). */
  exportOnly(): Promise<number>;
  /** Files in the current cover generation and the web_covers mapping (book id → file). */
  coverState(): Promise<{ files: string[]; mapping: Record<number, string> }>;
  /** Crash simulation: an unreferenced cover file, as if the tab died before the commit. */
  stageOrphanCover(b64: string): Promise<void>;
  /** Crash simulation: replace a cover but skip garbage collection, as if the tab died after the commit. */
  replaceCoverWithoutGc(bookId: number, b64: string): Promise<void>;
  /** The committed cover of a book, base64 (null without cover). */
  readCoverBase64(bookId: number): Promise<string | null>;
  /** Consistency check: every book with has_cover = 1 has a file in the current generation. */
  checkCovers(): Promise<{ generation: string; generations: string[]; missing: number[] }>;
  /** `encodeBlurHash` of a base64 image (null when it can't be decoded). */
  encodeBlurHashBase64(b64: string): Promise<string | null>;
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
    restoreFileBytes: (name, bytes) =>
      restoreBackupFile(library, { name, bytes }, { skipSafetyCopy: true }),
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
        void restoreBackup({ ...library, covers }, fromB64(b64));
      });
    },
    async coverState() {
      const generation = await currentCoverGeneration(db);
      const files = (await library.covers.listFiles(generation)).sort();
      const mapping = Object.fromEntries(await coverFiles(db));
      return { files, mapping };
    },
    async stageOrphanCover(b64) {
      await library.covers.writeFile(
        await currentCoverGeneration(db),
        newCoverFileName(),
        fromB64(b64),
      );
    },
    async replaceCoverWithoutGc(bookId, b64) {
      const removeFile = library.covers.removeFile.bind(library.covers);
      library.covers.removeFile = () => Promise.reject(new Error('simulated crash before GC'));
      try {
        const repo = new Repository(library);
        const book = await repo.getBook(bookId);
        if (!book) throw new Error(`no book ${bookId}`);
        await repo.updateBookWithCover(book, { kind: 'set', bytes: fromB64(b64) });
      } finally {
        library.covers.removeFile = removeFile;
      }
    },
    async readCoverBase64(bookId) {
      const bytes = await new Repository(library).readCover(bookId);
      return bytes ? toB64(bytes) : null;
    },
    encodeBlurHashBase64: (b64) => encodeBlurHash(fromB64(b64)),
    exportOnly: async () => (await createBackup(library)).bytes.length,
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

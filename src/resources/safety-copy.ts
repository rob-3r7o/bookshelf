// Copies of the library taken right before a restore replaces it (plans/phase-5a.md contract 7).
// Each copy is a new file; `web_meta.safety_copy` names the current one and changes in the restore's
// own transaction. So until a restore has committed, the previous copy stays the current one.
// Copies made before this scheme are one file, `last-before-restore.backup`, with no pointer.
import { withLibraryLock, type AsyncDb, type Library } from '../core/helpers/backup/backup-general';
import type { SqlStatement } from '../database/sql-db';
import { OPFS_ROOT } from '../database/storage-names';

export const LEGACY_SAFETY_COPY = 'last-before-restore.backup';
const DIRECTORY = 'safety';
const META_KEY = 'safety_copy';

export interface SafetyCopy {
  bytes: Uint8Array;
  modified: Date;
}

export interface SafetyCopyFile {
  blob: Blob;
  modified: Date;
}

export interface SafetyCopyStore {
  write(name: string, bytes: Uint8Array): Promise<void>;
  read(name: string): Promise<SafetyCopy | null>;
  /** Like `read`, without loading the bytes: a copy can be as large as the library. */
  open(name: string): Promise<SafetyCopyFile | null>;
  /** Does nothing if there is no such file. */
  remove(name: string): Promise<void>;
  list(): Promise<string[]>;
}

export function newSafetyCopyName(now: number = Date.now()): string {
  return `s${now.toString(36)}${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)}.backup`;
}

export function setSafetyCopyStatement(name: string): SqlStatement {
  return {
    sql:
      'INSERT INTO web_meta (key, value) VALUES (?, ?) ' +
      'ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    bind: [META_KEY, name],
  };
}

async function currentName(db: AsyncDb): Promise<string> {
  const row = (await db.select('SELECT value FROM web_meta WHERE key = ?', [META_KEY]))[0];
  return typeof row?.value === 'string' ? row.value : LEGACY_SAFETY_COPY;
}

type SafetyLibrary = Pick<Library, 'db' | 'safetyCopies'>;

/** The library as it was before the last restore that took a copy; null if there is none. */
export function loadSafetyCopy(lib: SafetyLibrary): Promise<SafetyCopy | null> {
  // The lock: a restore finishing between the two reads would delete the file.
  return withLibraryLock(async () => lib.safetyCopies.read(await currentName(lib.db)), {
    mode: 'shared',
  });
}

/** The same, for the screen: its date, and the file to download. */
export function openSafetyCopy(lib: SafetyLibrary): Promise<SafetyCopyFile | null> {
  return withLibraryLock(async () => lib.safetyCopies.open(await currentName(lib.db)), {
    mode: 'shared',
  });
}

/** Remove every copy but the current one. Caller holds the library lock. */
export async function removeOldSafetyCopies(lib: SafetyLibrary): Promise<void> {
  const current = await currentName(lib.db);
  for (const name of await lib.safetyCopies.list())
    if (name !== current)
      await lib.safetyCopies
        .remove(name)
        .catch((e: unknown) => console.warn('Old safety copy not removed', e));
}

const isNotFound = (e: unknown) => e instanceof DOMException && e.name === 'NotFoundError';

/** OPFS: `bookshelf/safety/<name>`; the legacy file is directly in `bookshelf/`. */
export class OpfsSafetyCopyStore implements SafetyCopyStore {
  private async dirOf(name: string): Promise<FileSystemDirectoryHandle> {
    const root = await navigator.storage.getDirectory();
    const app = await root.getDirectoryHandle(OPFS_ROOT, { create: true });
    return name === LEGACY_SAFETY_COPY ? app : app.getDirectoryHandle(DIRECTORY, { create: true });
  }

  async write(name: string, bytes: Uint8Array): Promise<void> {
    const handle = await (await this.dirOf(name)).getFileHandle(name, { create: true });
    // A part of a buffer is copied first: WebKit would write all of it (cover-store.ts). Not a whole one,
    // which can be 200 MB.
    const own = bytes.byteLength < bytes.buffer.byteLength ? bytes.slice() : bytes;
    const w = await handle.createWritable();
    try {
      await w.write(own as Uint8Array<ArrayBuffer>);
      await w.close();
    } catch (e) {
      await w.abort().catch(() => undefined);
      throw e;
    }
  }

  async open(name: string): Promise<SafetyCopyFile | null> {
    try {
      const file = await (await (await this.dirOf(name)).getFileHandle(name)).getFile();
      return { blob: file, modified: new Date(file.lastModified) };
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  }

  async read(name: string): Promise<SafetyCopy | null> {
    const file = await this.open(name);
    if (!file) return null;
    return { bytes: new Uint8Array(await file.blob.arrayBuffer()), modified: file.modified };
  }

  async remove(name: string): Promise<void> {
    await (await this.dirOf(name)).removeEntry(name).catch((e: unknown) => {
      if (!isNotFound(e)) throw e;
    });
  }

  async list(): Promise<string[]> {
    const names: string[] = [];
    for await (const [name, handle] of (await this.dirOf('')).entries())
      if (handle.kind === 'file') names.push(name);
    for await (const name of (await this.dirOf(LEGACY_SAFETY_COPY)).keys())
      if (name === LEGACY_SAFETY_COPY) names.push(name);
    return names;
  }
}

/** For tests. */
export class MemorySafetyCopyStore implements SafetyCopyStore {
  readonly files = new Map<string, SafetyCopy>();
  /** Called before each write; may throw or wait. */
  beforeWrite: ((bytes: Uint8Array) => unknown) | null = null;

  async write(name: string, bytes: Uint8Array): Promise<void> {
    await this.beforeWrite?.(bytes);
    this.files.set(name, { bytes: bytes.slice(), modified: new Date() });
  }
  read(name: string) {
    return Promise.resolve(this.files.get(name) ?? null);
  }
  open(name: string) {
    const copy = this.files.get(name);
    return Promise.resolve(
      copy
        ? { blob: new Blob([copy.bytes as Uint8Array<ArrayBuffer>]), modified: copy.modified }
        : null,
    );
  }
  remove(name: string) {
    this.files.delete(name);
    return Promise.resolve();
  }
  list() {
    return Promise.resolve([...this.files.keys()]);
  }
}

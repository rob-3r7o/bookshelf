// Cover image files. Covers are grouped in "generations" (directories); the database records the
// current one (web_meta.covers_generation), so a restore can write a whole new set of covers and
// switch to it in the same transaction that replaces the books. Within a generation, the
// `web_covers` table says which file is each book's cover (copy-on-write, see covers.ts): restore
// writes `<id>.jpg` like Openreads, later edits write new uniquely named files.
import { OPFS_ROOT } from '../database/storage-names';

export interface CoverStore {
  readFile(generation: string, name: string): Promise<Uint8Array | null>;
  writeFile(generation: string, name: string, bytes: Uint8Array): Promise<void>;
  removeFile(generation: string, name: string): Promise<void>;
  listFiles(generation: string): Promise<string[]>;
  listGenerations(): Promise<string[]>;
  removeGeneration(generation: string): Promise<void>;
}

/** Openreads' cover file name (`<id>.jpg`), used in backups and by restore. */
export const coverFileName = (bookId: number) => `${bookId}.jpg`;

/** A new, never-used file name for a copy-on-write cover. */
export function newCoverFileName(): string {
  const r = crypto.getRandomValues(new Uint32Array(2));
  return `c-${Date.now().toString(36)}-${r[0]!.toString(36)}${r[1]!.toString(36)}.jpg`;
}

export const DEFAULT_COVER_GENERATION = 'g0';

export function newGenerationName(now: number = Date.now()): string {
  return `g${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** OPFS: `bookshelf/covers/<generation>/<id>.jpg`. */
export class OpfsCoverStore implements CoverStore {
  private async coversDir(): Promise<FileSystemDirectoryHandle> {
    const root = await navigator.storage.getDirectory();
    const app = await root.getDirectoryHandle(OPFS_ROOT, { create: true });
    return app.getDirectoryHandle('covers', { create: true });
  }

  private async genDir(generation: string, create: boolean) {
    const dir = await this.coversDir();
    try {
      return await dir.getDirectoryHandle(generation, { create });
    } catch (e) {
      if (!create && isNotFound(e)) return null;
      throw e;
    }
  }

  async readFile(generation: string, name: string): Promise<Uint8Array | null> {
    const dir = await this.genDir(generation, false);
    if (!dir) return null;
    try {
      const file = await (await dir.getFileHandle(name)).getFile();
      return new Uint8Array(await file.arrayBuffer());
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  }

  async writeFile(generation: string, name: string, bytes: Uint8Array): Promise<void> {
    const dir = await this.genDir(generation, true);
    if (!dir) throw new Error('unreachable');
    const handle = await dir.getFileHandle(name, { create: true });
    // WebKit writes the whole buffer that a view is of: a fetched cover would be all that came with it.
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

  async removeFile(generation: string, name: string): Promise<void> {
    const dir = await this.genDir(generation, false);
    await dir?.removeEntry(name).catch((e: unknown) => {
      if (!isNotFound(e)) throw e;
    });
  }

  async listFiles(generation: string): Promise<string[]> {
    const dir = await this.genDir(generation, false);
    const names: string[] = [];
    if (dir)
      for await (const [name, handle] of dir.entries())
        if (handle.kind === 'file') names.push(name);
    return names;
  }

  async listGenerations(): Promise<string[]> {
    const dir = await this.coversDir();
    const names: string[] = [];
    for await (const [name, handle] of dir.entries())
      if (handle.kind === 'directory') names.push(name);
    return names;
  }

  async removeGeneration(generation: string): Promise<void> {
    const dir = await this.coversDir();
    await dir.removeEntry(generation, { recursive: true }).catch((e: unknown) => {
      if (!isNotFound(e)) throw e;
    });
  }
}

/** For tests and as a reference implementation. */
export class MemoryCoverStore implements CoverStore {
  readonly files = new Map<string, Map<string, Uint8Array>>();
  /** Set to make the next writes fail (e.g. simulate QuotaExceededError). */
  failWritesAfter: number | null = null;
  private writes = 0;

  readFile(g: string, name: string) {
    return Promise.resolve(this.files.get(g)?.get(name)?.slice() ?? null);
  }
  writeFile(g: string, name: string, bytes: Uint8Array) {
    this.writes++;
    if (this.failWritesAfter !== null && this.writes > this.failWritesAfter) {
      return Promise.reject(new DOMException('Quota exceeded', 'QuotaExceededError'));
    }
    let gen = this.files.get(g);
    if (!gen) this.files.set(g, (gen = new Map<string, Uint8Array>()));
    gen.set(name, bytes.slice());
    return Promise.resolve();
  }
  removeFile(g: string, name: string) {
    this.files.get(g)?.delete(name);
    return Promise.resolve();
  }
  listFiles(g: string) {
    return Promise.resolve([...(this.files.get(g)?.keys() ?? [])]);
  }
  listGenerations() {
    return Promise.resolve([...this.files.keys()]);
  }
  removeGeneration(g: string) {
    this.files.delete(g);
    return Promise.resolve();
  }
}

function isNotFound(e: unknown): boolean {
  return (
    e instanceof DOMException && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError')
  );
}

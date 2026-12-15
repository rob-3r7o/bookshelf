// Cover images, one JPEG per book id, like `<documents>/<id>.jpg` in Openreads.
// Covers are grouped in "generations" (directories). The database records the current one
// (web_meta.covers_generation), so a restore can write a whole new set of covers and switch
// to it in the same transaction that replaces the books.
import { OPFS_ROOT } from '../database/storage-names';

export interface CoverStore {
  read(generation: string, bookId: number): Promise<Uint8Array | null>;
  write(generation: string, bookId: number, bytes: Uint8Array): Promise<void>;
  remove(generation: string, bookId: number): Promise<void>;
  listGenerations(): Promise<string[]>;
  removeGeneration(generation: string): Promise<void>;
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

  async read(generation: string, bookId: number): Promise<Uint8Array | null> {
    const dir = await this.genDir(generation, false);
    if (!dir) return null;
    try {
      const file = await (await dir.getFileHandle(`${bookId}.jpg`)).getFile();
      return new Uint8Array(await file.arrayBuffer());
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  }

  async write(generation: string, bookId: number, bytes: Uint8Array): Promise<void> {
    const dir = await this.genDir(generation, true);
    if (!dir) throw new Error('unreachable');
    const handle = await dir.getFileHandle(`${bookId}.jpg`, { create: true });
    const w = await handle.createWritable();
    try {
      await w.write(bytes as Uint8Array<ArrayBuffer>);
      await w.close();
    } catch (e) {
      await w.abort().catch(() => undefined);
      throw e;
    }
  }

  async remove(generation: string, bookId: number): Promise<void> {
    const dir = await this.genDir(generation, false);
    await dir?.removeEntry(`${bookId}.jpg`).catch((e: unknown) => {
      if (!isNotFound(e)) throw e;
    });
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
  readonly files = new Map<string, Map<number, Uint8Array>>();
  /** Set to make the next writes fail (e.g. simulate QuotaExceededError). */
  failWritesAfter: number | null = null;
  private writes = 0;

  read(g: string, id: number) {
    return Promise.resolve(this.files.get(g)?.get(id) ?? null);
  }
  write(g: string, id: number, bytes: Uint8Array) {
    this.writes++;
    if (this.failWritesAfter !== null && this.writes > this.failWritesAfter) {
      return Promise.reject(new DOMException('Quota exceeded', 'QuotaExceededError'));
    }
    let gen = this.files.get(g);
    if (!gen) this.files.set(g, (gen = new Map<number, Uint8Array>()));
    gen.set(id, bytes.slice());
    return Promise.resolve();
  }
  remove(g: string, id: number) {
    this.files.get(g)?.delete(id);
    return Promise.resolve();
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

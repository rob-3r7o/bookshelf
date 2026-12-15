// Copy of the library taken right before a restore replaces it (plans: contract 7).
// One file, overwritten each time: `bookshelf/last-before-restore.backup` in OPFS.
import { OPFS_ROOT } from '../database/storage-names';

export const SAFETY_COPY_FILE = 'last-before-restore.backup';

async function appDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(OPFS_ROOT, { create: true });
}

export async function saveSafetyCopy(bytes: Uint8Array): Promise<void> {
  const handle = await (await appDir()).getFileHandle(SAFETY_COPY_FILE, { create: true });
  const w = await handle.createWritable();
  try {
    await w.write(bytes as Uint8Array<ArrayBuffer>);
    await w.close();
  } catch (e) {
    await w.abort().catch(() => undefined);
    throw e;
  }
}

export async function loadSafetyCopy(): Promise<{ bytes: Uint8Array; modified: Date } | null> {
  try {
    const file = await (await (await appDir()).getFileHandle(SAFETY_COPY_FILE)).getFile();
    return {
      bytes: new Uint8Array(await file.arrayBuffer()),
      modified: new Date(file.lastModified),
    };
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotFoundError') return null;
    throw e;
  }
}

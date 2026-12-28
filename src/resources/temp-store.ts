// `bookshelf-temp`: a small IndexedDB database of its own for what has to outlive the page for a
// while but is not part of the library: it is never in a backup and may be thrown away at any time.
//
// Layout, version 1. A plain script (the share handler of the service worker) can use it as well:
// open the same name and version, and make the stores that are missing.
//   forms    keys given by hand: 'form:<token>' is an unfinished book form (`FormRecord` in
//            form-storage.ts), 'cover:<token>' the bytes of its new cover: { token, key,
//            bytes: Uint8Array }; 'form' and 'cover' if written before there could be several
//   shared   keyPath 'token'. Reserved for pictures shared by other apps:
//            { token: string, receivedAt: number, blob: Blob }
export const TEMP_DB = 'bookshelf-temp';
export const TEMP_VERSION = 1;
export type TempStoreName = 'forms' | 'shared';

let connection: Promise<IDBDatabase> | null = null;
const forget = () => (connection = null);

function open(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(TEMP_DB, TEMP_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      const has = (name: TempStoreName) => db.objectStoreNames.contains(name);
      if (!has('forms')) db.createObjectStore('forms');
      if (!has('shared')) db.createObjectStore('shared', { keyPath: 'token' });
    };
    request.onerror = () => reject(request.error!);
    request.onsuccess = () => {
      const db = request.result;
      // A newer version of the app in another window must not have to wait for this one.
      db.onversionchange = () => {
        forget();
        db.close();
      };
      db.onclose = forget; // the browser deleted the data
      resolve(db);
    };
  });
  return connection;
}

/** A request as a promise, for use inside `inTempStore`. */
export const asked = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error!);
  });

/**
 * Runs `work` in one transaction and resolves once it is committed: all of it or nothing is
 * written. `work` may only wait for requests of the store. Rejects without storage (private
 * windows), when it is full, or when a newer version of the app has changed the layout.
 */
export async function inTempStore<T>(
  name: TempStoreName,
  mode: 'readonly' | 'readwrite',
  work: (store: IDBObjectStore) => Promise<T>,
): Promise<T> {
  try {
    const transaction = (await open()).transaction(name, mode);
    const committed = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('Nothing was written'));
    });
    committed.catch(() => undefined); // reported below, or by `work`
    try {
      const result = await work(transaction.objectStore(name));
      await committed;
      return result;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        // It has ended by itself.
      }
      throw error;
    }
  } catch (error) {
    forget(); // a connection can be dead for good (seen in Safari): the next try opens a new one
    throw error;
  }
}

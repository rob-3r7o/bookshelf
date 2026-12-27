// The pictures that other apps shared with Bookshelf (plans/phase-11.md decision 9), from the moment the
// service worker stores them (service-worker/share-target.js) until a form has taken them. Each has a
// token, which is in the address of the page: without it there is no way to a picture.
import { asked, inTempStore } from './temp-store';

export interface SharedPicture {
  token: string;
  receivedAt: number;
  blob: Blob;
}

/** What nobody has used by then is deleted, at the next start or the next reading. */
export const SHARED_LIFETIME_MS = 60 * 60 * 1000;

async function deleteOld(store: IDBObjectStore, now: number): Promise<SharedPicture[]> {
  const all = (await asked(store.getAll())) as SharedPicture[];
  // A clock that was put right can make it seem to be from the future.
  const isFresh = ({ receivedAt }: SharedPicture) =>
    Math.abs(now - receivedAt) < SHARED_LIFETIME_MS;
  for (const picture of all) if (!isFresh(picture)) store.delete(picture.token);
  return all.filter(isFresh);
}

export const deleteOldPictures = (now = Date.now()): Promise<void> =>
  inTempStore('shared', 'readwrite', async (store) => void (await deleteOld(store, now)));

/** The picture with this token; null when there is none (any more). */
export const readPicture = (token: string, now = Date.now()): Promise<Blob | null> =>
  inTempStore('shared', 'readwrite', async (store) => {
    const found = (await deleteOld(store, now)).find((picture) => picture.token === token);
    return found?.blob ?? null;
  });

/** Used, or not wanted. If it cannot be deleted now, its time will come. */
export function deletePicture(token: string): void {
  inTempStore('shared', 'readwrite', (store) => asked(store.delete(token))).catch(
    (error: unknown) => console.warn('The shared picture was not deleted', error),
  );
}

// Ask the browser not to evict our data (Safari deletes unused site data otherwise).
// The outcome is shown on the storage status screen; the iOS persistence test records it.
export type PersistResult = 'unsupported' | 'granted' | 'denied';

export const PERSIST_RESULT_KEY = 'bookshelf:persist-result';

export async function requestPersistentStorage(
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = navigator.storage,
  record: (r: PersistResult) => void = (r) => localStorage.setItem(PERSIST_RESULT_KEY, r),
): Promise<PersistResult> {
  let result: PersistResult;
  if (!storage || typeof storage.persist !== 'function') {
    result = 'unsupported';
  } else {
    try {
      result = (await storage.persisted()) || (await storage.persist()) ? 'granted' : 'denied';
    } catch {
      result = 'denied';
    }
  }
  record(result);
  return result;
}

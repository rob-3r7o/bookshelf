// The dot in the menu while the covers ask the reader which picture shall count. The covers' store is
// loaded for who has switched them on only, so the app's frame hears of it from here. No Dart equivalent.
import type { StoreApi } from 'zustand/vanilla';
import type { Library } from '../../core/helpers/backup/backup-general';
import type { LibraryJobState } from '../../logic/library-job-store';
import type { CoversStoreState } from '../../logic/sync/covers/covers-store';
import { areCoversOn } from '../../logic/sync/sync-state';
import type { SyncStoreState } from '../../logic/sync/sync-store';
import { setCoversAsk } from './use-auto-sync';

const followed = new WeakSet<object>();
/** For as long as the store lives, which is as long as the app does. */
export function followCoversQuestion(covers: StoreApi<CoversStoreState>): void {
  if (followed.has(covers)) return;
  followed.add(covers);
  const tell = ({ status }: CoversStoreState) => {
    // Undefined: not read yet.
    if (status !== undefined) setCoversAsk(status?.pairs.length ? status.shown.account : null);
  };
  covers.subscribe(tell);
  tell(covers.getState());
}

/** Once an exchange has said that there are covers, and they are on here. Returns the way to stop. */
export function watchCoversQuestion(
  lib: Library,
  sync: StoreApi<SyncStoreState>,
  jobs: Pick<StoreApi<LibraryJobState>, 'getState' | 'subscribe'>,
): () => void {
  let isDone = false;
  let isLooking = false;
  const look = () => {
    if (isDone || isLooking || !sync.getState().covers?.possible) return;
    isLooking = true;
    void (async () => {
      if (!(await areCoversOn(lib.db))) return;
      const { coversStoreOf } = await import('../../logic/sync/covers/covers-store');
      if (isDone) return;
      isDone = true;
      followCoversQuestion(coversStoreOf(lib, sync, jobs));
    })()
      .catch((error: unknown) => console.warn('Covers online: not watched', error))
      .finally(() => (isLooking = false));
  };
  const stop = sync.subscribe(look);
  look();
  return () => {
    isDone = true;
    stop();
  };
}

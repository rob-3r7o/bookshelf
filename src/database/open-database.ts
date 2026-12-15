// App-wide database handle. Opened once per page; `retry` after DbInUseError.
import { cleanupCoverGenerations } from '../core/helpers/backup/backup-import';
import { browserLibrary } from '../resources/library';
import { DbClient } from './db-client';
import { requestPersistentStorage } from './storage-persistence';

let opening: Promise<DbClient> | null = null;

export function openDatabase(): Promise<DbClient> {
  opening ??= DbClient.open().then((client) => {
    void requestPersistentStorage();
    // Covers left behind by a restore that was interrupted (tab closed, crash, disk full).
    void cleanupCoverGenerations(browserLibrary(client)).catch((e: unknown) =>
      console.warn('Cover cleanup failed', e),
    );
    return client;
  });
  opening.catch(() => {
    opening = null;
  });
  return opening;
}

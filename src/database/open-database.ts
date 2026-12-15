// App-wide database handle. Opened once per page; `retry` after DbInUseError.
import { DbClient } from './db-client';
import { requestPersistentStorage } from './storage-persistence';

let opening: Promise<DbClient> | null = null;

export function openDatabase(): Promise<DbClient> {
  opening ??= DbClient.open().then((client) => {
    void requestPersistentStorage();
    return client;
  });
  opening.catch(() => {
    opening = null;
  });
  return opening;
}

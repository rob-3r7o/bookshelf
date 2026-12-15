// The app's Library: database + cover files + challenge storage, as used by backup code.
import type { Library } from '../core/helpers/backup/backup-general';
import type { DbClient } from '../database/db-client';
import { ChallengeStorage } from '../logic/bloc/challenge-bloc/challenge-storage';
import { OpfsCoverStore } from './cover-store';

export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? '0.1.0';

export function browserLibrary(db: DbClient): Library {
  return {
    db,
    covers: new OpfsCoverStore(),
    challenges: new ChallengeStorage(db),
    appVersion: `${APP_VERSION} (Bookshelf)`,
  };
}

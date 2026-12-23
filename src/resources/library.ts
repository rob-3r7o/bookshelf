// The app's Library: database + cover files + challenge storage, as used by backup code.
import type { Library } from '../core/helpers/backup/backup-general';
import type { DbClient } from '../database/db-client';
import { ChallengeStorage } from '../logic/bloc/challenge-bloc/challenge-storage';
import { SettingsBackup } from '../logic/persist';
import { OpfsCoverStore } from './cover-store';
import { OpfsSafetyCopyStore } from './safety-copy';
import { LibraryEvents } from './library-events';

export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? '0.1.0';

const libraries = new WeakMap<DbClient, Library>();

/** The Library of an open database: one per DbClient, so every user shares one event source. */
export function browserLibrary(db: DbClient): Library {
  let lib = libraries.get(db);
  if (!lib) {
    const events = new LibraryEvents();
    lib = {
      db,
      covers: new OpfsCoverStore(),
      safetyCopies: new OpfsSafetyCopyStore(),
      challenges: new ChallengeStorage(db, events),
      events,
      settings: new SettingsBackup(),
      appVersion: `${APP_VERSION} (Bookshelf)`,
    };
    libraries.set(db, lib);
  }
  return lib;
}

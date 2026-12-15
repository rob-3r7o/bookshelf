// Handles for Playwright tests, exposed on window only in dev-tools builds.
import type { DbClient } from '../database/db-client';
import { ChallengeStorage } from '../logic/bloc/challenge-bloc/challenge-storage';

export interface BookshelfTestHooks {
  db: DbClient;
  challenges: ChallengeStorage;
}

declare global {
  interface Window {
    __bookshelf?: BookshelfTestHooks;
  }
}

export function installTestHooks(db: DbClient): void {
  window.__bookshelf = { db, challenges: new ChallengeStorage(localStorage) };
}

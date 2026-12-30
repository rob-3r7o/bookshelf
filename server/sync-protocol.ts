// What the Pages Function (server/sync-api.ts) asks the Durable Object `Library`: one for each
// account, with whole copies of a library that only the devices can read (plans/sync/protocol.md).

import type { Health } from './protocol.ts';

export interface Head {
  /** 0: there is no copy yet. Only ever grows. */
  number: number;
  /** Grows when a reader puts a library in the place of the one online. */
  generation: number;
  /** Of the app that wrote it. */
  schema: number;
}

export interface Save {
  device: string;
  /** Grows with each save of this device; the same save sent again has the same. */
  seq: number;
  op: string;
  kind: 'save' | 'replace';
  /** The head this save was made from. */
  number: number;
  generation: number;
  schema: number;
  /** Nobody pressed anything: the app syncs by itself. */
  auto?: boolean;
}

export type Saved =
  | ({ result: 'saved' } & Head)
  /** Something else is the head now: this save was not taken and never will be. */
  | ({ result: 'moved' } & Head)
  /** The app is older than the one that wrote the head. */
  | ({ result: 'older-app' } & Head)
  | { result: 'unknown-device' | 'too-many' | 'closed' };

export interface CopyInfo extends Head {
  at: number;
  size: number;
}

export interface LibraryApi {
  /** Answers when the database behind it can be read. */
  health(): Promise<Health>;
  /**
   * Makes a device: from now on its last save is remembered. Its name is the server's, new each time,
   * so that a request from before it was retired can never count again.
   */
  join(): Promise<(Head & { device: string }) | 'too-many' | 'closed'>;
  head(device: string): Promise<(Head & { known: boolean }) | 'closed'>;
  copies(): Promise<CopyInfo[] | 'closed'>;
  copy(number: number): Promise<(CopyInfo & { bytes: ArrayBuffer }) | 'none' | 'closed'>;
  save(save: Save, bytes: ArrayBuffer): Promise<Saved>;
  /** The account is being deleted: everything goes, and nothing is ever taken again. */
  close(): Promise<void>;
}

export const MAX_COPY_BYTES = 5 * 1024 * 1024;
/** Of the copies; the database itself needs a little more. 200 accounts share 5 GB. */
export const MAX_LIBRARY_BYTES = 18 * 1024 * 1024;
export const MAX_DEVICES = 30;
/**
 * The free plan (100,000 requests to objects and 100,000 written rows a day) is shared by everybody:
 * an account gone wild stops at these, until midnight (UTC). Each question of the app is two requests
 * to objects: whose session it is, and the library. A sync that finds nothing asks once (head: 2);
 * a copy to fetch and one to save are one more each: up to 6, and a save writes five or six rows.
 *
 * By itself a device asks at most 40 times a day, whatever for: looking, sending, trying again, joining
 * (ASKS_A_DAY, src/logic/sync/auto-sync.ts). For 200 accounts with four devices each that is never more
 * than 200 x 4 x 40 x 2 = 64,000 requests. The 36,000 that are left, 180 for each account, are for
 * "Sync now" (2 to 6) and the account page (1 or 2 each time it is seen), which nothing else limits.
 * A day on which each device is seen twelve times comes to about 31,000. Written rows: 200 x 50 saves x 6
 * are 60,000.
 */
export const MAX_SAVES_PER_DAY = 50;
/** When so many of them are used up, the rest is kept for who presses "Sync now". */
export const MAX_SAVES_BEFORE_AUTO_STOPS = 40;
export const MAX_JOINS_PER_DAY = 10;
export const NEWEST_KEPT = 3;
export const DAYS_KEPT = 7;

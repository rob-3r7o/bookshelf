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
 * The most that one account with four devices comes to in a day:
 *   50 saves, each after somebody else's                        50 x 6     = 300
 *   10 looks of each device without a change of its own
 *   (LOOKS_A_DAY, src/logic/sync/auto-sync.ts), all with a copy  4 x 10 x 4 = 160
 *   one save of each device that is refused after the 40th       4 x 6      =  24
 * With all of 200 accounts at 484 that is 96,800 requests, and 60,000 rows for the saves. An ordinary
 * day (three devices, 10 saves that the two others fetch, 30 looks) is 40 + 40 + 60 = 140, or 28,000.
 * On top, and not limited: "Sync now" (2 to 6) and the account page (1 or 2 each time it is seen).
 */
export const MAX_SAVES_PER_DAY = 50;
/** When so many of them are used up, the rest is kept for who presses "Sync now". */
export const MAX_SAVES_BEFORE_AUTO_STOPS = 40;
export const MAX_JOINS_PER_DAY = 10;
export const NEWEST_KEPT = 3;
export const DAYS_KEPT = 7;

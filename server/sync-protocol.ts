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
 * an account gone wild stops at these, until midnight (UTC). A sync that saves asks the site twice
 * or three times (head, copy, save), which is up to six requests to objects, and writes five or six rows: if every
 * one of 200 accounts went to the limit, 60,000 requests and 60,000 rows.
 */
export const MAX_SAVES_PER_DAY = 50;
/** When so many of them are used up, the rest is kept for who presses "Sync now". */
export const MAX_SAVES_BEFORE_AUTO_STOPS = 40;
export const MAX_JOINS_PER_DAY = 10;
export const NEWEST_KEPT = 3;
export const DAYS_KEPT = 7;

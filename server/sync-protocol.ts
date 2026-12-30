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

/**
 * Sending covers, the rule: a bundle is compared only when `listRev` is exactly the `coversRev` of
 * now; else the answer is `old-list`, nothing has changed, and the device reads the list anew. Each
 * bundle that was compared raises `coversRev`, also when none of its covers was taken. Those that were
 * refused because the requests of the day were used up (`limit`) raise it together, once, at midnight.
 *
 * So a bundle made from a list that was really read can never take effect later, when it was refused or
 * its answer got lost: the device reads the list, and finds its digest there or not. (One that guesses a
 * `coversRev` before any list has said it could; the app never does.) And the `coversRev` of an answer `ok` is
 * one that the device has seen completely: the list it had, and what the answer says of its own
 * covers. It goes on with that number in the next bundle. The `coversRev` of `head`, `old-list` and
 * `fetch` is not: when it is another than the device's own, there is something to read.
 */
export interface CoversPut {
  /** Has joined; as for the copies. */
  device: string;
  epoch: number;
  listRev: number;
}

export type CoversTaken =
  | ({ result: 'ok'; room: CoversRoom; covers: CoverOutcome[] } & CoversHead)
  | ({ result: 'old-list' } & CoversHead)
  /** A picture is not the one its digest names: damaged on the way. */
  | { result: 'digest' }
  /** Join again, then look at everything anew. */
  | { result: 'unknown-device' }
  | CoversRefused;

export type CoversCleared =
  { result: 'ok'; epoch: number } | { result: 'unknown-device' } | CoversRefused;

/** A cover without its picture. */
export interface CoverRow {
  /** The book's, which is the same on every device. */
  uuid: string;
  /** Of all covers of the account; grows with each one that is taken. */
  rev: number;
  /** SHA-256 of the picture, base64url. */
  digest: string;
  size: number;
}

export interface CoversHead {
  /** From 1. Grows when the reader deletes the covers online: what was asked before counts no more. */
  epoch: number;
  /** Only ever grows, also through deleting and by bundles of which nothing was taken. */
  coversRev: number;
}

/** What is used of `MAX_COVERS_BYTES` and `MAX_COVERS`. */
export interface CoversRoom {
  bytes: number;
  count: number;
}

/** What became of one cover that was sent, with the row that is online now (null: none). */
export interface CoverOutcome {
  uuid: string;
  /**
   * `moved`: not the row it was to replace. `full`: no room; what another cover of the same bundle
   * frees is there for the next one. `limit`: enough covers for today.
   */
  result: 'taken' | 'moved' | 'full' | 'limit';
  online: Omit<CoverRow, 'uuid'> | null;
}

export type CoversRefused =
  | ({ result: 'old-epoch' } & CoversHead)
  /** Until midnight (UTC). */
  | { result: 'limit'; what: 'lists' | 'requests' | 'clears' }
  | { result: 'closed' };

export interface LibraryApi {
  /** Answers when the database behind it can be read. */
  health(): Promise<Health>;
  /**
   * Makes a device: from now on its last save is remembered. Its name is the server's, new each time,
   * so that a request from before it was retired can never count again.
   */
  join(): Promise<(Head & { device: string }) | 'too-many' | 'closed'>;
  head(device: string): Promise<(Head & CoversHead & { known: boolean }) | 'closed'>;
  copies(): Promise<CopyInfo[] | 'closed'>;
  copy(number: number): Promise<(CopyInfo & { bytes: ArrayBuffer }) | 'none' | 'closed'>;
  save(save: Save, bytes: ArrayBuffer): Promise<Saved>;
  covers(
    epoch: number,
  ): Promise<({ result: 'ok'; room: CoversRoom; covers: CoverRow[] } & CoversHead) | CoversRefused>;
  /** As many of these as go into one bundle (server/cover-bundle.ts), in this order. */
  fetchCovers(
    epoch: number,
    uuids: string[],
  ): Promise<({ result: 'ok'; bundle: ArrayBuffer } & CoversHead) | CoversRefused>;
  putCovers(put: CoversPut, bundle: ArrayBuffer): Promise<CoversTaken>;
  /** `id`: of this one press of the button; asked again with it, nothing more is deleted. */
  clearCovers(device: string, epoch: number, id: string): Promise<CoversCleared>;
  /** The account is being deleted: everything goes, and nothing is ever taken again. */
  close(): Promise<void>;
}

export const MAX_COPY_BYTES = 5 * 1024 * 1024;
/**
 * Of the copies; the database itself needs a little more. All accounts share 5 GB: 200 with 12 MB of
 * copies and 40 with 60 MB of covers are 4.8 GB. One from the time when this was 18 MiB may
 * be larger: accepted, there were only a handful of accounts.
 */
export const MAX_LIBRARY_BYTES = 12_000_000;
export const MAX_DEVICES = 30;
/**
 * The free plan (100,000 requests to objects and 100,000 written rows a day) is shared by everybody:
 * an account gone wild stops at these, until midnight (UTC). Each question of the app is two requests
 * to objects: whose session it is, and the library. A sync that finds nothing asks once (head: 2);
 * a copy to fetch and one to save are one more each: up to 6, and a save writes four rows.
 *
 * By itself a device asks at most 40 times a day, whatever for: looking, sending, trying again, joining
 * (ASKS_A_DAY, src/logic/sync/auto-sync.ts). For 200 accounts with four devices each that is never more
 * than 200 x 4 x 40 x 2 = 64,000 requests. The 36,000 that are left, 180 for each account, are for
 * "Sync now" (2 to 6) and the account page (1 or 2 each time it is seen), which nothing else limits.
 * A day on which each device is seen twelve times comes to about 31,000. What
 * all of the worst day writes is added up in tests/server/limits.test.ts.
 *
 * Saves: a device by itself comes to 19 a day at most, and needs over fourteen hours of steady changes for
 * them. Each is two requests, the next attempt begins only while three are left of its 40, and after a
 * save it waits 2.5 minutes for each request of the day so far.
 */
export const MAX_SAVES_PER_DAY = 40;
/** When so many of them are used up, the rest is kept for who presses "Sync now". */
export const MAX_SAVES_BEFORE_AUTO_STOPS = 32;
export const MAX_JOINS_PER_DAY = 10;
export const NEWEST_KEPT = 3;
export const DAYS_KEPT = 7;

/** The first so many accounts ever made may keep their covers online; the others sync their books. */
export const MAX_COVER_ACCOUNTS = 40;
export const MAX_COVERS = 2000;
export const MAX_COVERS_BYTES = 60_000_000;
/** What a cover takes up beside its picture: the database gives out its room in pages of 4 KB. */
export const COVER_ROW_BYTES = 4096;
export const MAX_COVER_BYTES = 1_000_000;
export const MAX_BUNDLE_COVERS = 40;
export const MAX_BUNDLE_PICTURE_BYTES = 3_000_000;
export const MAX_BUNDLE_HEAD_BYTES = 8192;
/**
 * A day and account; what is refused counts as well. The sums are in tests/server/limits.test.ts:
 * whatever these accounts do, the books of all the others go on syncing.
 */
/** Two devices that send at once make each other read it again. */
export const MAX_COVER_LISTS_PER_DAY = 40;
export const MAX_COVER_REQUESTS_PER_DAY = 150;
export const MAX_COVERS_SENT_PER_DAY = 500;
/** On its own: who has used up the rest must still be able to delete. That gives none of it back. */
export const MAX_COVER_CLEARS_PER_DAY = 5;

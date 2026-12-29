// What the Pages Function (server/sync-api.ts) asks the Durable Object `Library`: one for each
// account, with whole copies of a library that only the devices can read (plans/sync/protocol.md).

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
  /** From now on the device's last save is remembered. */
  join(device: string): Promise<Head | 'closed'>;
  head(device: string): Promise<(Head & { known: boolean }) | 'closed'>;
  copies(): Promise<CopyInfo[] | 'closed'>;
  copy(number: number): Promise<(CopyInfo & { bytes: ArrayBuffer }) | 'none' | 'closed'>;
  save(save: Save, bytes: ArrayBuffer): Promise<Saved>;
  /** The account is being deleted: everything goes, and nothing is ever taken again. */
  close(): Promise<void>;
}

export const MAX_COPY_BYTES = 5 * 1024 * 1024;
export const MAX_LIBRARY_BYTES = 20 * 1024 * 1024;
export const MAX_DEVICES = 30;
/** The free plan is shared by everybody: a device gone wild stops at this, until midnight (UTC). */
export const MAX_SAVES_PER_DAY = 500;
export const NEWEST_KEPT = 3;
export const DAYS_KEPT = 7;

// "Sync automatically" on this device (plans/sync/automatic.md): what the reader has agreed to, and
// what must outlive a reload. In the first script, so little else is; when it runs is in
// auto-sync.ts. No Dart counterpart.
import { readRecord } from '../persist';

/**
 * Not released yet: only in builds made to try it. Without it nobody can agree to it, and nothing runs
 * by itself. The texts of the privacy page and of the start change with it.
 */
export const AUTO_SYNC_READY = import.meta.env.VITE_AUTO_SYNC === '1';

export interface AutoSync {
  /** The start of syncing that the reader agreed to; another one inherits nothing. */
  readonly link: string;
  readonly account: string;
  /** The switch is off. What follows stays for when it is on again. */
  readonly off?: boolean | undefined;
  /** What the last exchange asked: nothing runs by itself until the reader has seen to it. */
  readonly attention?: string | undefined;
  /** With 'newer': the schema of the app that was too old. A later one tries again. */
  readonly schema?: number | undefined;
  /** No attempt before this time (ms). */
  readonly next?: number | undefined;
  /** Attempts in a row that did not get through. */
  readonly fails?: number | undefined;
  /** The day (UTC) on which this device asked for a new name by itself. */
  readonly joined?: number;
  /** When the attempt began of which it is not known yet how it ended. After a reload it has failed. */
  readonly open?: number | undefined;
  /** How many questions this device has asked the server by itself on that day (UTC). */
  readonly asked?: { readonly day: number; readonly count: number };
}

/** Who is signed in (logic/account/account-device.ts, which is not in the first script). */
export const ACCOUNT_KEY = 'bookshelf:account:v1';
export const AUTO_SYNC_KEY = 'bookshelf:autosync:v1';
const listeners = new Set<() => void>();

/**
 * Null: only by hand. Read anew each time, and nothing of it is remembered: what another tab has
 * written, above all that it is switched off, always counts.
 */
export function readAutoSync(): AutoSync | null {
  if (!AUTO_SYNC_READY) return null;
  const kept = readRecord(AUTO_SYNC_KEY);
  return kept?.link && kept.account ? (kept as unknown as AutoSync) : null;
}

/**
 * False when the browser refuses: then what was kept before still counts. Always the same length, with
 * blanks behind it: how an attempt ended finds room where its beginning did, also in a full storage.
 */
export function keepAutoSync(auto: AutoSync | null): boolean {
  if (auto && !AUTO_SYNC_READY) return false;
  try {
    if (auto) localStorage.setItem(AUTO_SYNC_KEY, JSON.stringify(auto).padEnd(400));
    else localStorage.removeItem(AUTO_SYNC_KEY);
  } catch {
    return false;
  }
  tellAutoSync();
  return true;
}

/** Also for who asks whose it is: somebody was signed in or out (account-device.ts). */
export const tellAutoSync = () => listeners.forEach((listener) => listener());

export function watchAutoSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

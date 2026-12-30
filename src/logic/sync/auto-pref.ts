// "Sync automatically" on this device (plans/sync/automatic.md): what the reader has agreed to, and
// what must outlive a reload. In the first script, so little else is; when it runs is in
// auto-sync.ts. No Dart counterpart.
import { isRecord } from '../persist';

export interface AutoSync {
  /** The start of syncing that the reader agreed to; another one inherits nothing. */
  readonly link: string;
  readonly account: string;
  /** What the last exchange asked: nothing runs by itself until the reader has seen to it. */
  readonly attention?: string | undefined;
  /** With 'newer': the schema of the app that was too old. A later one tries again. */
  readonly schema?: number | undefined;
  /** No attempt before this time (ms). */
  readonly next?: number;
  /** Attempts in a row that did not get through. */
  readonly fails?: number;
  /** The day (UTC) on which this device asked for a new name by itself. */
  readonly joined?: number;
}

export const AUTO_SYNC_KEY = 'bookshelf:autosync:v1';
const listeners = new Set<() => void>();

/** Null: only by hand. Read anew each time: another tab may have had the library before. */
export function readAutoSync(): AutoSync | null {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(AUTO_SYNC_KEY) ?? 'null');
    return isRecord(kept) && kept.link && kept.account ? (kept as unknown as AutoSync) : null;
  } catch {
    return null;
  }
}

/** False when the browser refuses to keep it: then nothing runs by itself. */
export function keepAutoSync(auto: AutoSync | null): boolean {
  try {
    if (auto) localStorage.setItem(AUTO_SYNC_KEY, JSON.stringify(auto));
    else localStorage.removeItem(AUTO_SYNC_KEY);
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

export function watchAutoSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

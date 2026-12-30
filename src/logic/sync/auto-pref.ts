// "Sync automatically" on this device (plans/sync/automatic.md): what the reader has agreed to, and
// what must outlive a reload. In the first script, so little else is; when it runs is in
// auto-sync.ts. No Dart counterpart.
import { isRecord } from '../persist';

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
  /** How often it has looked on that day (UTC) without a change here, and not again before `next`. */
  readonly looks?: {
    readonly day: number;
    readonly count: number;
    readonly wait: number;
    readonly next: number;
  };
}

export const AUTO_SYNC_KEY = 'bookshelf:autosync:v1';
const listeners = new Set<() => void>();
/** What the browser refused to keep counts as long as the page is open. */
let unkept: AutoSync | null | undefined;

/** Null: only by hand. Read anew each time: another tab may have had the library before. */
export function readAutoSync(): AutoSync | null {
  if (!AUTO_SYNC_READY) return null;
  if (unkept !== undefined) return unkept;
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(AUTO_SYNC_KEY) ?? 'null');
    return isRecord(kept) && kept.link && kept.account ? (kept as unknown as AutoSync) : null;
  } catch {
    return null;
  }
}

/**
 * False when the browser refuses to keep it: then nothing runs by itself. Always the same length, with
 * blanks behind it: what comes of a run finds room where its beginning did, also in a full storage.
 */
export function keepAutoSync(auto: AutoSync | null): boolean {
  if (auto && !AUTO_SYNC_READY) return false;
  try {
    if (auto) localStorage.setItem(AUTO_SYNC_KEY, JSON.stringify(auto).padEnd(400));
    else localStorage.removeItem(AUTO_SYNC_KEY);
    unkept = undefined;
  } catch {
    unkept = auto;
  }
  listeners.forEach((listener) => listener());
  return unkept === undefined;
}

export function watchAutoSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// What the device keeps about the account: who is signed in, and a sign-in that is under way. None
// of it is the library's, and it is not part of a backup.
import { isRecord } from '../persist';
import { PENDING_KEY, PENDING_MS } from './pending-sign-in';

export { PENDING_KEY, PENDING_MS };

export interface KeptAccount {
  accountId: string;
  /** Null when the server's short-lived note of it was gone before the app read it. */
  email: string | null;
}

export interface PendingSignIn {
  /** The word that the server's page with the code shows too. */
  mark: string;
  at: number;
}

export const ACCOUNT_KEY = 'bookshelf:account:v1';
/** The server's note of who has just signed in (server/api.ts). */
export const WHO_COOKIE = '__Host-bookshelf-who';

// Storage that refuses (blocked, full) leaves the page working until it is closed.
function read(key: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

function write(key: string, value: object | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Kept in memory only, by the page.
  }
}

export function readKept(): KeptAccount | null {
  const { accountId, email } = read(ACCOUNT_KEY) ?? {};
  if (typeof accountId !== 'string') return null;
  return { accountId, email: typeof email === 'string' ? email : null };
}

const listeners = new Set<(account: KeptAccount | null) => void>();
/** Whenever this page signs somebody in or out; of other tabs the browser tells (`storage`). */
export function watchAccount(listener: (account: KeptAccount | null) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function keepAccount(account: KeptAccount | null) {
  write(ACCOUNT_KEY, account);
  listeners.forEach((listener) => listener(account));
}

export function readPending(now = Date.now()): PendingSignIn | null {
  const { mark, at } = read(PENDING_KEY) ?? {};
  if (typeof mark !== 'string' || typeof at !== 'number' || now - at >= PENDING_MS) return null;
  return { mark, at };
}

export const keepPending = (pending: PendingSignIn) => write(PENDING_KEY, pending);

/**
 * Removes the stored sign-in only while it is the one named: the storage is shared, and another tab
 * may have begun a newer one. The note of a return from Google names it by its mark alone.
 */
export function dropPending({ mark, at }: { mark: string; at?: number }) {
  const stored = read(PENDING_KEY);
  if (stored?.mark === mark && (at === undefined || stored.at === at)) write(PENDING_KEY, null);
}

/**
 * Who the server says has just signed in in this browser, as
 * `<account number>.<mark of the sign-in>.<address>`; only the address has dots of its own.
 */
export function readWho(): { accountId: string; mark: string; email: string } | null {
  const found = document.cookie.split('; ').find((part) => part.startsWith(`${WHO_COOKIE}=`));
  const [accountId, mark, ...address] = found?.slice(WHO_COOKIE.length + 1).split('.') ?? [];
  if (!accountId || !mark || address.length === 0) return null;
  try {
    const email = decodeURIComponent(address.join('.'));
    return email === '' ? null : { accountId, mark, email };
  } catch {
    return null;
  }
}

export function forgetWho() {
  document.cookie = `${WHO_COOKIE}=; Path=/; Secure; SameSite=Strict; Max-Age=0`;
}

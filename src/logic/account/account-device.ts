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

export const keepAccount = (account: KeptAccount | null) => write(ACCOUNT_KEY, account);

export function readPending(now = Date.now()): PendingSignIn | null {
  const { mark, at } = read(PENDING_KEY) ?? {};
  if (typeof mark !== 'string' || typeof at !== 'number' || now - at >= PENDING_MS) return null;
  return { mark, at };
}

export const keepPending = (pending: PendingSignIn | null) => write(PENDING_KEY, pending);

/**
 * Who the server says has just signed in in this browser, as
 * `<account number>.<mark of the sign-in>.<address>`; only the address has dots of its own.
 */
export function readWho(): { accountId: string; email: string } | null {
  const found = document.cookie.split('; ').find((part) => part.startsWith(`${WHO_COOKIE}=`));
  const [accountId, , ...address] = found?.slice(WHO_COOKIE.length + 1).split('.') ?? [];
  if (!accountId || address.length === 0) return null;
  try {
    const email = decodeURIComponent(address.join('.'));
    return email === '' ? null : { accountId, email };
  } catch {
    return null;
  }
}

export function forgetWho() {
  document.cookie = `${WHO_COOKIE}=; Path=/; Secure; SameSite=Strict; Max-Age=0`;
}

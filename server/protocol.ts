// What the Pages Function (server/api.ts) asks the Durable Object `Directory` (sync-worker).

export interface NewAttempt {
  stateHash: string;
  secretHash: string;
  nonce: string;
  verifier: string;
  /** The same short word pair on both screens, so the reader sees that they belong together. */
  mark: string;
}

export interface ClaimedAttempt {
  secretHash: string;
  nonce: string;
  verifier: string;
  mark: string;
}

export interface Person {
  /** Google's number for the account; an email address can change hands, this cannot. */
  sub: string;
  email: string;
}

export type Redeemed =
  | { result: 'ok'; email: string; accountId: string }
  | { result: 'wrong'; left: number }
  | { result: 'over' };

export interface DirectoryApi {
  startAttempt(attempt: NewAttempt, address: string): Promise<'ok' | 'too-many'>;
  /** Once only: a second return with the same state finds nothing. */
  claimAttempt(stateHash: string): Promise<ClaimedAttempt | null>;
  signIn(person: Person, tokenHash: string): Promise<{ accountId: string } | 'full'>;
  /** The return came in another browser: the sign-in waits for its code. */
  waitForCode(stateHash: string, person: Person, codeHash: string): Promise<void>;
  redeemCode(secretHash: string, codeHash: string, tokenHash: string): Promise<Redeemed | 'full'>;
  session(tokenHash: string): Promise<{ accountId: string; renewed: boolean } | null>;
  signOut(tokenHash: string, everywhere: boolean): Promise<void>;
}

export const ATTEMPT_MS = 10 * 60_000;
export const CODE_MS = 2 * 60_000;
export const CODE_TRIES = 5;
export const SESSION_MS = 400 * 86_400_000;
/** A session in use gets its 400 days anew, but is not written at every request. */
export const RENEW_AFTER_MS = 7 * 86_400_000;
export const MAX_ACCOUNTS = 200;
export const MAX_WAITING_ATTEMPTS = 500;
export const MAX_ATTEMPTS_PER_ADDRESS = 20;

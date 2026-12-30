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
  /** Sealed with a key the Directory does not have (server/seal.ts); only there while a code waits. */
  sealedEmail: string;
}

export type Redeemed =
  | { result: 'ok'; sealedEmail: string }
  | { result: 'wrong'; left: number }
  | { result: 'over' }
  /** Another tab has begun a newer sign-in, which this code does not belong to. */
  | { result: 'displaced' };

/** Which object answered, and the version of the project it was deployed with. */
export interface Health {
  role: string;
  revision: string;
}

/**
 * `signed-out`: there was no such session, so nothing happened, to other devices neither.
 * `another-account`: the session is another's than the reader was shown; nothing happened.
 */
export type SignedOut = 'done' | 'signed-out' | 'another-account';

export interface DirectoryApi {
  /** Answers when the database behind it can be read. */
  health(): Promise<Health>;
  startAttempt(attempt: NewAttempt, addressHash: string): Promise<'ok' | 'too-many'>;
  /** Once only: a second return with the same state finds nothing. */
  claimAttempt(stateHash: string): Promise<ClaimedAttempt | null>;
  /** `room`: how many accounts there may be. Who has one gets in whatever it says. */
  signIn(sub: string, tokenHash: string, room: number): Promise<{ accountId: string } | 'full'>;
  /** The return came in another browser: the sign-in waits for its code. */
  /** False: too late, the attempt has run out meanwhile. */
  waitForCode(stateHash: string, person: Person, codeHash: string): Promise<boolean>;
  /**
   * The right code signs nobody in yet: the app first shows whose account it is, and confirms with
   * the handle that came with this very answer (another tab may have begun another sign-in).
   */
  redeemCode(
    secretHash: string,
    mark: string,
    codeHash: string,
    handleHash: string,
  ): Promise<Redeemed>;
  confirm(
    secretHash: string,
    handleHash: string,
    tokenHash: string,
    room: number,
  ): Promise<{ accountId: string } | 'full' | 'over'>;
  /** `covers`: whether the account may keep covers online. */
  session(
    tokenHash: string,
  ): Promise<{ accountId: string; renewed: boolean; covers: boolean } | null>;
  signOut(tokenHash: string, accountId: string, everywhere: boolean): Promise<SignedOut>;
  /** Only soon after signing in: an open device alone is not enough to delete everything. */
  /** `accountId`: the one the reader was shown; another tab may have signed in somebody else. */
  deleteAccount(
    tokenHash: string,
    accountId: string,
  ): Promise<'deleted' | 'signed-out' | 'sign-in-again' | 'another-account'>;
}

export const ATTEMPT_MS = 10 * 60_000;
export const CODE_MS = 2 * 60_000;
export const CODE_TRIES = 5;
export const SESSION_MS = 400 * 86_400_000;
/** A session in use gets its 400 days anew, but is not written at every request. */
export const RENEW_AFTER_MS = 7 * 86_400_000;
export const DELETE_WITHIN_MS = 10 * 60_000;
export const MAX_ACCOUNTS = 200;
/** Of one account; the oldest goes when there are more. A browser that signs in anew leaves one behind. */
export const MAX_SESSIONS = 100;
export const MAX_WAITING_ATTEMPTS = 500;
export const MAX_ATTEMPTS_PER_ADDRESS = 20;

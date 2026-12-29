// The rules of the Durable Object `Directory`, on any SQLite (tests/server runs them on Node's).
import {
  ATTEMPT_MS,
  CODE_MS,
  CODE_TRIES,
  MAX_ACCOUNTS,
  MAX_ATTEMPTS_PER_ADDRESS,
  MAX_WAITING_ATTEMPTS,
  RENEW_AFTER_MS,
  SESSION_MS,
  type ClaimedAttempt,
  type NewAttempt,
  type Person,
  type Redeemed,
} from '../server/protocol.ts';

type Value = string | number | null;
export type Sql = (query: string, ...values: Value[]) => Record<string, unknown>[];

/** Every method runs without an `await`, so nothing comes between its reads and its writes. */
export class DirectoryCore {
  /** Attempts per network address: in memory only, no address is ever stored. */
  private readonly recent = new Map<string, number[]>();
  private readonly sql: Sql;
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(
    sql: Sql,
    now: () => number = Date.now,
    newId: () => string = () => crypto.randomUUID(),
  ) {
    this.sql = sql;
    this.now = now;
    this.newId = newId;
    sql(`CREATE TABLE IF NOT EXISTS attempts (
      state_hash TEXT PRIMARY KEY, secret_hash TEXT NOT NULL UNIQUE, nonce TEXT NOT NULL,
      verifier TEXT NOT NULL, mark TEXT NOT NULL, claimed INTEGER NOT NULL DEFAULT 0,
      expires INTEGER NOT NULL, sub TEXT, email TEXT, code_hash TEXT,
      failures INTEGER NOT NULL DEFAULT 0)`);
    sql(`CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)`);
    sql(`CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, created INTEGER NOT NULL,
      expires INTEGER NOT NULL)`);
    sql('CREATE INDEX IF NOT EXISTS sessions_account ON sessions (account_id)');
  }

  startAttempt(attempt: NewAttempt, address: string): 'ok' | 'too-many' {
    const now = this.now();
    this.sweep();
    for (const [key, times] of this.recent)
      if (times.every((time) => time <= now - ATTEMPT_MS)) this.recent.delete(key);
    const times = (this.recent.get(address) ?? []).filter((time) => time > now - ATTEMPT_MS);
    const waiting = Number(this.sql('SELECT COUNT(*) AS n FROM attempts')[0]?.n);
    if (times.length >= MAX_ATTEMPTS_PER_ADDRESS || waiting >= MAX_WAITING_ATTEMPTS)
      return 'too-many';
    this.recent.set(address, [...times, now]);
    this.sql(
      `INSERT INTO attempts (state_hash, secret_hash, nonce, verifier, mark, expires)
       VALUES (?, ?, ?, ?, ?, ?)`,
      attempt.stateHash,
      attempt.secretHash,
      attempt.nonce,
      attempt.verifier,
      attempt.mark,
      now + ATTEMPT_MS,
    );
    return 'ok';
  }

  claimAttempt(stateHash: string): ClaimedAttempt | null {
    this.sweep();
    const row = this.sql(
      `UPDATE attempts SET claimed = 1 WHERE state_hash = ? AND claimed = 0
       RETURNING secret_hash, nonce, verifier, mark`,
      stateHash,
    )[0];
    if (!row) return null;
    return {
      secretHash: String(row.secret_hash),
      nonce: String(row.nonce),
      verifier: String(row.verifier),
      mark: String(row.mark),
    };
  }

  signIn(person: Person, tokenHash: string): { accountId: string } | 'full' {
    const now = this.now();
    this.sweep();
    let id = this.sql('SELECT id FROM accounts WHERE google_sub = ?', person.sub)[0]?.id;
    if (id === undefined) {
      if (Number(this.sql('SELECT COUNT(*) AS n FROM accounts')[0]?.n) >= MAX_ACCOUNTS)
        return 'full';
      id = this.newId();
      this.sql(
        'INSERT INTO accounts (id, google_sub, created) VALUES (?, ?, ?)',
        String(id),
        person.sub,
        now,
      );
    }
    this.sql(
      'INSERT INTO sessions (token_hash, account_id, created, expires) VALUES (?, ?, ?, ?)',
      tokenHash,
      String(id),
      now,
      now + SESSION_MS,
    );
    return { accountId: String(id) };
  }

  waitForCode(stateHash: string, person: Person, codeHash: string): void {
    this.sql(
      `UPDATE attempts SET sub = ?, email = ?, code_hash = ?, expires = ?
       WHERE state_hash = ? AND claimed = 1 AND code_hash IS NULL`,
      person.sub,
      person.email,
      codeHash,
      this.now() + CODE_MS,
      stateHash,
    );
  }

  redeemCode(secretHash: string, codeHash: string, tokenHash: string): Redeemed | 'full' {
    this.sweep();
    const row = this.sql(
      'SELECT sub, email, code_hash, failures FROM attempts WHERE secret_hash = ?',
      secretHash,
    )[0];
    if (!row) return { result: 'over' };
    // A try before the return from Google counts too: nobody has a reason to make one.
    if (row.code_hash === null || row.code_hash !== codeHash) {
      const failures = Number(row.failures) + 1;
      if (failures >= CODE_TRIES) {
        this.sql('DELETE FROM attempts WHERE secret_hash = ?', secretHash);
        return { result: 'over' };
      }
      this.sql('UPDATE attempts SET failures = ? WHERE secret_hash = ?', failures, secretHash);
      return { result: 'wrong', left: CODE_TRIES - failures };
    }
    this.sql('DELETE FROM attempts WHERE secret_hash = ?', secretHash);
    const person = { sub: String(row.sub), email: String(row.email) };
    const signedIn = this.signIn(person, tokenHash);
    if (signedIn === 'full') return 'full';
    return { result: 'ok', email: person.email, accountId: signedIn.accountId };
  }

  session(tokenHash: string): { accountId: string; renewed: boolean } | null {
    const now = this.now();
    const row = this.sql(
      'SELECT account_id, expires FROM sessions WHERE token_hash = ? AND expires > ?',
      tokenHash,
      now,
    )[0];
    if (!row) return null;
    const renewed = Number(row.expires) < now + SESSION_MS - RENEW_AFTER_MS;
    if (renewed)
      this.sql('UPDATE sessions SET expires = ? WHERE token_hash = ?', now + SESSION_MS, tokenHash);
    return { accountId: String(row.account_id), renewed };
  }

  signOut(tokenHash: string, everywhere: boolean): void {
    if (everywhere)
      this.sql(
        `DELETE FROM sessions WHERE account_id =
           (SELECT account_id FROM sessions WHERE token_hash = ? AND expires > ?)`,
        tokenHash,
        this.now(),
      );
    this.sql('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
  }

  /** What has run out goes, the email address of an unfinished sign-in with it. */
  sweep(): void {
    this.sql('DELETE FROM attempts WHERE expires <= ?', this.now());
    this.sql('DELETE FROM sessions WHERE expires <= ?', this.now());
  }

  /** When the next attempt runs out; null without any. */
  nextSweep(): number | null {
    const next = this.sql('SELECT MIN(expires) AS next FROM attempts')[0]?.next;
    return typeof next === 'number' ? next : null;
  }
}

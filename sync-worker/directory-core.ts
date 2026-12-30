// The rules of the Durable Object `Directory`, on any SQLite (tests/server runs them on Node's).
import {
  ATTEMPT_MS,
  CODE_MS,
  CODE_TRIES,
  DELETE_WITHIN_MS,
  MAX_ATTEMPTS_PER_ADDRESS,
  MAX_SESSIONS,
  MAX_WAITING_ATTEMPTS,
  RENEW_AFTER_MS,
  SESSION_MS,
  type ClaimedAttempt,
  type Health,
  type NewAttempt,
  type Person,
  type Redeemed,
  type SignedOut,
} from '../server/protocol.ts';
import { MAX_COVER_ACCOUNTS } from '../server/sync-protocol.ts';
import { REVISION } from '../server/revision.ts';
import type { Sql } from './sql.ts';

/** Every method runs without an `await`, so nothing comes between its reads and its writes. */
export class DirectoryCore {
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
      expires INTEGER NOT NULL, sub TEXT, sealed_email TEXT, code_hash TEXT,
      handle_hash TEXT,
      failures INTEGER NOT NULL DEFAULT 0)`);
    // Sign-ins started per network address, of which only a keyed hash gets here.
    sql('CREATE TABLE IF NOT EXISTS starts (address_hash TEXT NOT NULL, expires INTEGER NOT NULL)');
    sql('CREATE INDEX IF NOT EXISTS starts_address ON starts (address_hash)');
    sql(`CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)`);
    sql(`CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, created INTEGER NOT NULL,
      expires INTEGER NOT NULL)`);
    sql('CREATE INDEX IF NOT EXISTS sessions_account ON sessions (account_id)');
    // Accounts whose library online still has to be emptied.
    sql(
      'CREATE TABLE IF NOT EXISTS deletions (account_id TEXT PRIMARY KEY, next INTEGER NOT NULL)',
    );
    this.numberAccounts();
    // Strangers may knock as often as they like: nothing they cause reads a whole table.
    for (const table of ['attempts', 'starts', 'sessions'])
      sql(`CREATE INDEX IF NOT EXISTS ${table}_expires ON ${table} (expires)`);
  }

  /**
   * Each account has a number for good, the first one 1: the first ones may keep covers online. The
   * last one given is written down, so that a deleted account's never comes back. Accounts from before
   * get theirs by age; with the index this start reads none that has one.
   */
  private numberAccounts(): void {
    if (this.sql("SELECT 1 FROM pragma_table_info('accounts') WHERE name = 'ordinal'").length === 0)
      this.sql('ALTER TABLE accounts ADD COLUMN ordinal INTEGER');
    this.sql('CREATE UNIQUE INDEX IF NOT EXISTS accounts_ordinal ON accounts (ordinal)');
    this.sql('CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL)');
    for (const { id } of this.sql(
      'SELECT id FROM accounts WHERE ordinal IS NULL ORDER BY created, rowid',
    ))
      this.sql('UPDATE accounts SET ordinal = ? WHERE id = ?', this.nextOrdinal(), String(id));
  }

  private nextOrdinal(): number {
    return Number(
      this.sql(
        `INSERT INTO counters (name, value) VALUES ('accounts', 1)
         ON CONFLICT (name) DO UPDATE SET value = value + 1 RETURNING value`,
      )[0]?.value,
    );
  }

  health(): Health {
    this.sql('SELECT COUNT(*) AS n FROM accounts');
    return { role: 'directory', revision: REVISION };
  }

  startAttempt(attempt: NewAttempt, addressHash: string): 'ok' | 'too-many' {
    const now = this.now();
    const starts = this.sql(
      'SELECT COUNT(*) AS n FROM starts WHERE address_hash = ? AND expires > ?',
      addressHash,
      now,
    )[0]?.n;
    if (Number(starts) >= MAX_ATTEMPTS_PER_ADDRESS) return 'too-many';
    const waiting = this.sql('SELECT COUNT(*) AS n FROM attempts WHERE expires > ?', now)[0]?.n;
    if (Number(waiting) >= MAX_WAITING_ATTEMPTS) return 'too-many';
    this.sql(
      'INSERT INTO starts (address_hash, expires) VALUES (?, ?)',
      addressHash,
      now + ATTEMPT_MS,
    );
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
    const row = this.sql(
      `UPDATE attempts SET claimed = 1 WHERE state_hash = ? AND claimed = 0 AND expires > ?
       RETURNING secret_hash, nonce, verifier, mark`,
      stateHash,
      this.now(),
    )[0];
    if (!row) return null;
    return {
      secretHash: String(row.secret_hash),
      nonce: String(row.nonce),
      verifier: String(row.verifier),
      mark: String(row.mark),
    };
  }

  signIn(sub: string, tokenHash: string, room: number): { accountId: string } | 'full' {
    const now = this.now();
    let id = this.sql('SELECT id FROM accounts WHERE google_sub = ?', sub)[0]?.id;
    if (id === undefined) {
      // A deleted account takes up its place until its library is empty.
      const taken = this.sql(
        'SELECT (SELECT COUNT(*) FROM accounts) + (SELECT COUNT(*) FROM deletions) AS n',
      )[0]?.n;
      if (Number(taken) >= room) return 'full';
      id = this.newId();
      this.sql(
        'INSERT INTO accounts (id, google_sub, created, ordinal) VALUES (?, ?, ?, ?)',
        String(id),
        sub,
        now,
        this.nextOrdinal(),
      );
    }
    this.sql(
      'INSERT INTO sessions (token_hash, account_id, created, expires) VALUES (?, ?, ?, ?)',
      tokenHash,
      String(id),
      now,
      now + SESSION_MS,
    );
    this.sql(
      `DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions
       WHERE account_id = ? ORDER BY created DESC, rowid DESC LIMIT -1 OFFSET ?)`,
      String(id),
      MAX_SESSIONS,
    );
    return { accountId: String(id) };
  }

  waitForCode(stateHash: string, person: Person, codeHash: string): boolean {
    const kept = this.sql(
      `UPDATE attempts SET sub = ?, sealed_email = ?, code_hash = ?, expires = ?
       WHERE state_hash = ? AND claimed = 1 AND code_hash IS NULL AND expires > ?
       RETURNING state_hash`,
      person.sub,
      person.sealedEmail,
      codeHash,
      this.now() + CODE_MS,
      stateHash,
      this.now(),
    );
    return kept.length === 1;
  }

  redeemCode(secretHash: string, mark: string, codeHash: string, handleHash: string): Redeemed {
    const row = this.sql(
      'SELECT mark, sealed_email, code_hash, handle_hash, failures FROM attempts WHERE secret_hash = ? AND expires > ?',
      secretHash,
      this.now(),
    )[0];
    if (!row) return { result: 'over' };
    if (row.mark !== mark) return { result: 'displaced' };
    // Typed already; the app waits for the yes.
    if (row.handle_hash !== null) return { result: 'over' };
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
    this.sql(
      'UPDATE attempts SET handle_hash = ?, expires = ? WHERE secret_hash = ?',
      handleHash,
      this.now() + CODE_MS,
      secretHash,
    );
    return { result: 'ok', sealedEmail: String(row.sealed_email) };
  }

  confirm(
    secretHash: string,
    handleHash: string,
    tokenHash: string,
    room: number,
  ): { accountId: string } | 'full' | 'over' {
    const row = this.sql(
      'DELETE FROM attempts WHERE secret_hash = ? AND handle_hash = ? AND expires > ? RETURNING sub',
      secretHash,
      handleHash,
      this.now(),
    )[0];
    return row ? this.signIn(String(row.sub), tokenHash, room) : 'over';
  }

  session(tokenHash: string): { accountId: string; renewed: boolean; covers: boolean } | null {
    const now = this.now();
    const row = this.sql(
      `SELECT account_id, expires, ordinal FROM sessions LEFT JOIN accounts ON id = account_id
       WHERE token_hash = ? AND expires > ?`,
      tokenHash,
      now,
    )[0];
    if (!row) return null;
    const renewed = Number(row.expires) < now + SESSION_MS - RENEW_AFTER_MS;
    if (renewed)
      this.sql('UPDATE sessions SET expires = ? WHERE token_hash = ?', now + SESSION_MS, tokenHash);
    const covers = typeof row.ordinal === 'number' && row.ordinal <= MAX_COVER_ACCOUNTS;
    return { accountId: String(row.account_id), renewed, covers };
  }

  signOut(tokenHash: string, accountId: string, everywhere: boolean): SignedOut {
    const row = this.sql(
      'SELECT account_id FROM sessions WHERE token_hash = ? AND expires > ?',
      tokenHash,
      this.now(),
    )[0];
    if (!row) return 'signed-out';
    if (row.account_id !== accountId) return 'another-account';
    if (everywhere) this.sql('DELETE FROM sessions WHERE account_id = ?', accountId);
    else this.sql('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
    return 'done';
  }

  /** Who signs in again later gets a new number: nothing of the old account can come back to it. */
  deleteAccount(
    tokenHash: string,
    accountId: string,
  ): 'deleted' | 'signed-out' | 'sign-in-again' | 'another-account' {
    const now = this.now();
    const row = this.sql(
      'SELECT account_id, created FROM sessions WHERE token_hash = ? AND expires > ?',
      tokenHash,
      now,
    )[0];
    if (!row) return 'signed-out';
    if (row.account_id !== accountId) return 'another-account';
    if (Number(row.created) < now - DELETE_WITHIN_MS) return 'sign-in-again';
    // In the same transaction: whatever happens now, the library will be emptied.
    this.sql('INSERT INTO deletions (account_id, next) VALUES (?, ?)', accountId, now);
    this.sql('DELETE FROM sessions WHERE account_id = ?', String(row.account_id));
    this.sql('DELETE FROM accounts WHERE id = ?', String(row.account_id));
    return 'deleted';
  }

  /** The libraries to empty now. */
  dueDeletions(): string[] {
    return this.sql('SELECT account_id FROM deletions WHERE next <= ? LIMIT 20', this.now()).map(
      (row) => String(row.account_id),
    );
  }

  deletionDone(accountId: string): void {
    this.sql('DELETE FROM deletions WHERE account_id = ?', accountId);
  }

  /** It did not work: again in an hour, as often as it takes. */
  deletionFailed(accountId: string): void {
    this.sql(
      'UPDATE deletions SET next = ? WHERE account_id = ?',
      this.now() + 3_600_000,
      accountId,
    );
  }

  /** What has run out goes, the email address of an unfinished sign-in with it. */
  sweep(): void {
    this.sql('DELETE FROM attempts WHERE expires <= ?', this.now());
    this.sql('DELETE FROM starts WHERE expires <= ?', this.now());
    this.sql('DELETE FROM sessions WHERE expires <= ?', this.now());
  }

  /** When there is something to do next; null without anything. */
  nextSweep(): number | null {
    const next = this.sql(
      `SELECT MIN(next) AS next FROM (SELECT MIN(expires) AS next FROM attempts
       UNION ALL SELECT MIN(expires) FROM starts UNION ALL SELECT MIN(next) FROM deletions)`,
    )[0]?.next;
    return typeof next === 'number' ? next : null;
  }
}

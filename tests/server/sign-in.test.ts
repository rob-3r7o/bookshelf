// Whole sign-ins: server/api.ts with the rules of the Directory on a real SQLite and a Google of
// our own that signs its tokens.
import type { DatabaseSync } from 'node:sqlite';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { answer, newCode, type Env } from '../../server/api';
import {
  ATTEMPT_MS,
  CODE_MS,
  MAX_ACCOUNTS,
  MAX_ATTEMPTS_PER_ADDRESS,
  MAX_SESSIONS,
  SESSION_MS,
} from '../../server/protocol';
import { DirectoryCore } from '../../sync-worker/directory-core';
import { nodeSql } from './node-sql';

const SITE = 'https://books.example';
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let otherKeys: typeof keys;
let now: number;
let db: DatabaseSync;
let directory: DirectoryCore;
/** What the other object says of itself. */
let library: { role: string; revision: string };
let env: Env;
/** What Google says about whoever signs in; `null` takes a claim away. */
let claims: Record<string, unknown>;
let signWith: typeof keys;
let lastExchange: URLSearchParams | null;
let duringExchange: () => unknown;

beforeAll(async () => {
  keys = await generateKeyPair('RS256');
  otherKeys = await generateKeyPair('RS256');
});

beforeEach(() => {
  now = Date.now();
  const made = nodeSql();
  db = made.db;
  library = { role: 'library', revision: 'local' };
  directory = new DirectoryCore(made.sql, () => now);
  env = {
    DIRECTORY: { getByName: () => directory },
    LIBRARY: { getByName: () => ({ health: () => library }) },
    SITE_ORIGIN: SITE,
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    SIGN_IN: 'everyone',
  };
  claims = { sub: '1001', email: 'ann@example.com', email_verified: true };
  signWith = keys;
  lastExchange = null;
  duringExchange = () => undefined;
});

/** A browser with its cookies. */
class Browser {
  readonly jar = new Map<string, string>();
  /** Of the last sign-in begun here, as the page has it. */
  mark = '';
  private readonly until = new Map<string, number>();

  async send(path: string, init: RequestInit & { origin?: string | null } = {}) {
    const headers = new Headers(init.headers);
    for (const [name, end] of this.until) if (end <= now) this.jar.delete(name);
    if (this.jar.size)
      headers.set('Cookie', [...this.jar].map(([name, value]) => `${name}=${value}`).join('; '));
    if (init.method === 'POST') {
      if (init.origin !== null) headers.set('Origin', init.origin ?? SITE);
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    }
    const response = await answer(
      new Request(path.startsWith('http') ? path : SITE + path, { ...init, headers }),
      env,
      google,
    );
    for (const line of response.headers.getSetCookie()) {
      expect(line).toMatch(/^__Host-/);
      expect(line).toContain('; Path=/; Secure;');
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (/Max-Age=0$/.test(line)) this.jar.delete(name);
      else {
        this.jar.set(name, value);
        this.until.set(name, now + Number(/Max-Age=(\d+)/.exec(line)?.[1]) * 1000);
      }
    }
    return response;
  }

  post(path: string, body: unknown = {}) {
    return this.send(path, { method: 'POST', body: JSON.stringify(body) });
  }

  async start() {
    const response = await this.post('/api/auth/start');
    expect(response.status).toBe(200);
    const { url, mark } = (await response.json()) as { url: string; mark: string };
    this.mark = mark;
    const asked = new URL(url).searchParams;
    claims.nonce ??= asked.get('nonce');
    return { asked, mark, back: `/api/auth/google/callback?state=${asked.get('state')}&code=c` };
  }

  typeCode(code: string, mark = this.mark) {
    return this.post('/api/auth/code', { code, mark });
  }

  async account() {
    const response = await this.send('/api/auth/session');
    return ((await response.json()) as { accountId: string | null }).accountId;
  }
}

const google: typeof fetch = async (input, init) => {
  const address = input instanceof Request ? input.url : String(input);
  if (address === 'https://www.googleapis.com/oauth2/v3/certs')
    return Response.json({ keys: [{ ...(await exportJWK(keys.publicKey)), alg: 'RS256' }] });
  expect(address).toBe('https://oauth2.googleapis.com/token');
  duringExchange();
  lastExchange = new URLSearchParams(init?.body as URLSearchParams);
  const said = { iss: 'https://accounts.google.com', aud: 'client', ...claims };
  const issued = Math.floor(Date.now() / 1000);
  const token = new SignJWT({ iat: issued, exp: issued + 3600, ...said })
    .setProtectedHeader({ alg: 'RS256' })
    .sign(signWith.privateKey);
  return Response.json({ id_token: await token, access_token: 'thrown away' });
};

const codeOn = (page: string) => (/class="code">([\d ]+)</.exec(page)?.[1] ?? '').trim();

describe('in one browser', () => {
  test('signs in, stays signed in, signs out', async () => {
    const browser = new Browser();
    const { asked, back } = await browser.start();
    expect(asked.get('redirect_uri')).toBe(`${SITE}/api/auth/google/callback`);
    expect(asked.get('scope')).toBe('openid email');
    const response = await browser.send(back);
    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe('/settings/account');
    expect(browser.jar.get('__Host-bookshelf-who')).toBe(
      `${await browser.account()}.${browser.mark}.ann%40example.com`,
    );
    expect(browser.jar.has('__Host-bookshelf-attempt')).toBe(false);
    expect(await browser.account()).toMatch(/^[0-9a-f-]{36}$/);

    // PKCE: what Google was shown first is the hash of what it gets now.
    const verifier = new TextEncoder().encode(lastExchange?.get('code_verifier') ?? '');
    const digest = Buffer.from(await crypto.subtle.digest('SHA-256', verifier));
    expect(asked.get('code_challenge')).toBe(digest.toString('base64url'));

    const accountId = await browser.account();
    // Another tab has signed in somebody else since the page was shown.
    for (const everywhere of [true, false]) {
      const wrong = await browser.post('/api/auth/sign-out', { accountId: 'x', everywhere });
      expect(wrong.status).toBe(409);
    }
    expect(await browser.account()).toBe(accountId);
    await browser.post('/api/auth/sign-out', { accountId });
    expect(await browser.account()).toBeNull();
  });

  test('the same person gets the same account whatever the address, another one another', async () => {
    const accounts: (string | null)[] = [];
    for (const [sub, email] of [
      ['1001', 'ann@example.com'],
      ['1001', 'bob@example.com'],
      ['1002', 'ann@example.com'],
    ]) {
      claims = { sub, email, email_verified: true };
      const browser = new Browser();
      await browser.send((await browser.start()).back);
      accounts.push(await browser.account());
    }
    expect(accounts[0]).not.toBeNull();
    expect(accounts[1]).toBe(accounts[0]);
    expect(accounts[2]).not.toBe(accounts[0]);
    expect(accounts[2]).not.toBeNull();
  });

  test('sign out everywhere ends the other devices of this account only', async () => {
    const [one, two, other] = [new Browser(), new Browser(), new Browser()];
    for (const browser of [one, two]) {
      claims = { sub: '1001', email: 'ann@example.com', email_verified: true };
      await browser.send((await browser.start()).back);
    }
    claims = { sub: '1002', email: 'bob@example.com', email_verified: true };
    await other.send((await other.start()).back);
    await one.post('/api/auth/sign-out', { accountId: await one.account(), everywhere: true });
    expect(await two.account()).toBeNull();
    expect(await other.account()).not.toBeNull();
  });

  test('sign out everywhere says so when it could not: the session is gone or was ended elsewhere', async () => {
    const [one, two] = [new Browser(), new Browser()];
    for (const browser of [one, two]) {
      claims.nonce = undefined;
      await browser.send((await browser.start()).back);
    }
    const accountId = await one.account();
    const token = one.jar.get('__Host-bookshelf-session')!;
    await one.post('/api/auth/sign-out', { accountId });
    for (const cookie of [null, token]) {
      if (cookie !== null) one.jar.set('__Host-bookshelf-session', cookie);
      const answer = await one.post('/api/auth/sign-out', { accountId, everywhere: true });
      expect(answer.status).toBe(401);
    }
    expect(await two.account()).toBe(accountId);
    // Only here it is as good as done.
    expect((await one.post('/api/auth/sign-out', { accountId })).status).toBe(200);
  });

  test('an account has only so many sessions: the oldest goes', async () => {
    const [first, second] = [new Browser(), new Browser()];
    await first.send((await first.start()).back);
    now += 1000;
    claims.nonce = undefined;
    await second.send((await second.start()).back);
    for (let i = 0; i < MAX_SESSIONS - 1; i++) directory.signIn('1001', `token-${i}`, 200);
    expect(await first.account()).toBeNull();
    expect(await second.account()).not.toBeNull();
  });

  test('deleting the account: soon after signing in, on every device, and for good', async () => {
    const [one, two] = [new Browser(), new Browser()];
    const signIn = async (browser: Browser) => {
      claims = { sub: '1001', email: 'ann@example.com', email_verified: true };
      await browser.send((await browser.start()).back);
    };
    expect((await one.post('/api/auth/delete-account', { accountId: 'x' })).status).toBe(401);
    await signIn(two);
    const before = await two.account();
    const mine = { accountId: before };
    // Another tab has signed in somebody else since the question was shown.
    expect((await two.post('/api/auth/delete-account', { accountId: 'x' })).status).toBe(409);
    expect((await two.post('/api/auth/delete-account')).status).toBe(400);
    expect(await two.account()).toBe(before);
    now += 11 * 60_000;
    expect((await two.post('/api/auth/delete-account', mine)).status).toBe(403);
    expect(await two.account()).toBe(before);
    await signIn(one);
    expect(await one.account()).toBe(before);
    expect((await one.post('/api/auth/delete-account', mine)).status).toBe(200);
    expect(await one.account()).toBeNull();
    expect(await two.account()).toBeNull();
    expect(db.prepare('SELECT * FROM accounts').all()).toEqual([]);
    await signIn(one);
    expect(await one.account()).not.toBe(before);
  });

  test('a session lasts 400 days from its last use', async () => {
    const browser = new Browser();
    await browser.send((await browser.start()).back);
    now += 300 * 86_400_000;
    expect(await browser.account()).not.toBeNull();
    now += 300 * 86_400_000;
    expect(await browser.account()).not.toBeNull();
    now += SESSION_MS + 1;
    expect(await browser.account()).toBeNull();
  });
});

describe('the return opens in another browser (installed iPhone app)', () => {
  const both = async () => {
    const [app, safari] = [new Browser(), new Browser()];
    const { back, mark } = await app.start();
    const response = await safari.send(back);
    const page = await response.text();
    return { app, safari, page, mark, code: codeOn(page) };
  };

  test('nobody is signed in until the code is typed where it began', async () => {
    const { app, safari, page, mark, code } = await both();
    expect(JSON.stringify(db.prepare('SELECT * FROM attempts').all())).not.toContain('ann@');
    expect(code).toMatch(/^\d{4} \d{4}$/);
    expect(page).toContain(mark);
    expect(page).toContain('ann@example.com');
    expect(await safari.account()).toBeNull();
    expect(await app.account()).toBeNull();
    expect((await new Browser().typeCode(code)).status).toBe(410);
    expect((await app.post('/api/auth/confirm', { handle: 'x' })).status).toBe(410);
    const right = await app.typeCode(code);
    const { email, handle } = (await right.json()) as { email: string; handle: string };
    expect(email).toBe('ann@example.com');
    // Not before the reader has seen whose account it is and said yes.
    expect(await app.account()).toBeNull();
    expect((await app.post('/api/auth/confirm')).status).toBe(410);
    expect((await app.post('/api/auth/confirm', { handle })).status).toBe(200);
    expect(await app.account()).not.toBeNull();
    expect(await safari.account()).toBeNull();
  });

  test('a code works once, and for two minutes', async () => {
    const first = await both();
    const attempt = new Map(first.app.jar);
    await first.app.typeCode(first.code);
    const again = new Browser();
    for (const [name, value] of attempt) again.jar.set(name, value);
    expect((await again.typeCode(first.code, first.app.mark)).status).toBe(410);

    claims = { sub: '1001', email: 'ann@example.com', email_verified: true };
    const second = await both();
    now += CODE_MS + 1;
    expect((await second.app.typeCode(second.code)).status).toBe(410);
    directory.sweep();
    expect(db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  });

  test('a return at the last moment leaves the whole two minutes', async () => {
    const [app, safari] = [new Browser(), new Browser()];
    const { back } = await app.start();
    now += ATTEMPT_MS - 1000;
    const code = codeOn(await (await safari.send(back)).text());
    now += CODE_MS - 1000;
    const { handle } = (await (await app.typeCode(code)).json()) as {
      handle: string;
    };
    now += CODE_MS - 1000;
    expect((await app.post('/api/auth/confirm', { handle })).status).toBe(200);
  });

  test('Google answers only after the attempt has run out: no code that cannot work', async () => {
    const [app, safari] = [new Browser(), new Browser()];
    const { back } = await app.start();
    duringExchange = () => (now += ATTEMPT_MS + 1);
    const response = await safari.send(back);
    expect(response.status).toBe(410);
    expect(codeOn(await response.text())).toBe('');
  });

  test('two tabs: the code of the first does not cost the second a try', async () => {
    const [app, safari] = [new Browser(), new Browser()];
    const first = await app.start();
    const code = codeOn(await (await safari.send(first.back)).text());
    claims.nonce = undefined;
    const second = await app.start();
    for (let i = 0; i < 6; i++) expect((await app.typeCode(code, first.mark)).status).toBe(409);
    const right = codeOn(await (await safari.send(second.back)).text());
    const typed = await app.typeCode(right);
    expect(typed.status).toBe(200);
    // Nor does it end the second, which waits for the yes now.
    expect((await app.typeCode(code, first.mark)).status).toBe(409);
    const { handle } = (await typed.json()) as { handle: string };
    expect((await app.post('/api/auth/confirm', { handle })).status).toBe(200);
  });

  test('two tabs: "yes" to Ann never signs in Bob', async () => {
    const safari = new Browser();
    const app = new Browser();
    const typed = async (sub: string, email: string) => {
      claims = { sub, email, email_verified: true };
      const { back } = await app.start();
      const code = codeOn(await (await safari.send(back)).text());
      return (await (await app.typeCode(code)).json()) as { handle: string };
    };
    const ann = await typed('1001', 'ann@example.com');
    const bob = await typed('1002', 'bob@example.com');
    expect((await app.post('/api/auth/confirm', ann)).status).toBe(410);
    expect(await app.account()).toBeNull();
    expect((await app.post('/api/auth/confirm', bob)).status).toBe(200);
  });

  test('five wrong codes end it; a typing slip does not count', async () => {
    const { app, code } = await both();
    const attempt = app.jar.get('__Host-bookshelf-attempt') ?? '';
    const wrong = String((Number(code.replace(' ', '')) + 1) % 1e8).padStart(8, '0');
    expect((await app.typeCode('123')).status).toBe(400);
    for (const left of [4, 3, 2, 1]) {
      const response = await app.typeCode(wrong);
      expect(await response.json()).toEqual({ error: 'wrong', left });
    }
    expect((await app.typeCode(wrong)).status).toBe(410);
    app.jar.set('__Host-bookshelf-attempt', attempt);
    expect((await app.typeCode(code)).status).toBe(410);
  });
});

describe('what must not work', () => {
  const refused = async (browser: Browser, back: string, status: number) => {
    const response = await browser.send(back);
    expect(response.status).toBe(status);
    expect(await browser.account()).toBeNull();
    expect(db.prepare('SELECT * FROM accounts').all()).toEqual([]);
  };

  test('a return with a state nobody has, one used before, or one that ran out', async () => {
    const browser = new Browser();
    await refused(browser, '/api/auth/google/callback?state=x&code=c', 410);
    const { back } = await browser.start();
    now += ATTEMPT_MS + 1;
    await refused(browser, back, 410);
    claims.nonce = undefined;
    const next = await browser.start();
    expect((await browser.send(next.back)).status).toBe(303);
    expect((await new Browser().send(next.back)).status).toBe(410);
  });

  test("somebody else's sign-in address in a browser with one of its own", async () => {
    const [attacker, victim] = [new Browser(), new Browser()];
    const { back } = await attacker.start();
    await victim.start();
    await refused(victim, back, 410);
  });

  test('an address that Google did not confirm', async () => {
    const browser = new Browser();
    claims.email_verified = false;
    await refused(browser, (await browser.start()).back, 502);
  });

  test('closed: no new accounts, but who has one gets in', async () => {
    const browser = new Browser();
    await browser.send((await browser.start()).back);
    const before = await browser.account();
    env.SIGN_IN = 'closed';
    claims.nonce = undefined;
    const again = new Browser();
    await again.send((await again.start()).back);
    expect(await again.account()).toBe(before);
    claims = { sub: '1002', email: 'bob@example.com', email_verified: true };
    const other = new Browser();
    expect((await other.send((await other.start()).back)).status).toBe(507);
    expect(await other.account()).toBeNull();
  });

  test.each([
    ['for another app', { aud: 'other' }],
    ['from somebody else', { iss: 'https://evil.example' }],
    ['of another sign-in', { nonce: 'other' }],
    ['that ran out', { exp: 1000 }],
    ['given to another app', { azp: 'other' }],
  ])('an ID token %s', async (_what, wrong) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const browser = new Browser();
    const { back } = await browser.start();
    claims = { ...claims, ...wrong };
    await refused(browser, back, 502);
    expect(log.mock.calls.flat().join(' ')).not.toMatch(/state=|code=|ann@/);
  });

  test('an ID token with a wrong signature', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    signWith = otherKeys;
    const browser = new Browser();
    await refused(browser, (await browser.start()).back, 502);
  });

  test('requests from other sites, other formats, other addresses', async () => {
    const browser = new Browser();
    for (const origin of ['https://evil.example', 'null', null])
      expect(
        (await browser.send('/api/auth/start', { method: 'POST', body: '{}', origin })).status,
      ).toBe(403);
    const form = { 'Content-Type': 'application/x-www-form-urlencoded' };
    expect(
      (await browser.send('/api/auth/start', { method: 'POST', body: 'a=b', headers: form }))
        .status,
    ).toBe(415);
    expect((await browser.post('/api/auth/start', { a: 'x'.repeat(2000) })).status).toBe(400);
    expect((await browser.post('/api/auth/start', { a: 'é'.repeat(600) })).status).toBe(400);
    expect((await browser.send('/api/auth/start')).status).toBe(404);
    expect((await browser.send('https://abc.books.example/api/auth/session')).status).toBe(404);
    env = { ...env, GOOGLE_CLIENT_SECRET: undefined };
    expect((await browser.send('/api/auth/session')).status).toBe(404);
  });

  test('sign-ins without end, and more accounts than there is room for', async () => {
    const browser = new Browser();
    for (let i = 0; i < MAX_ATTEMPTS_PER_ADDRESS; i++) await browser.start();
    expect((await browser.post('/api/auth/start')).status).toBe(429);
    // Cloudflare puts the Directory to sleep and wakes a new one: the count is still there.
    directory = new DirectoryCore(nodeSql(db).sql, () => now);
    expect((await browser.post('/api/auth/start')).status).toBe(429);
    now += ATTEMPT_MS + 1;
    for (let i = 0; i < MAX_ACCOUNTS; i++)
      expect(directory.signIn(`s${i}`, `t${i}`, MAX_ACCOUNTS)).not.toBe('full');
    claims.nonce = undefined;
    expect((await browser.send((await browser.start()).back)).status).toBe(507);
    // Who has an account still gets in.
    expect(directory.signIn('s1', 'more', MAX_ACCOUNTS)).not.toBe('full');
  });
});

test('the server keeps no name and no address of an account, and no token as it is', async () => {
  const browser = new Browser();
  await browser.send((await browser.start()).back);
  const kept = ['accounts', 'sessions', 'attempts'].map((t) =>
    db.prepare(`SELECT * FROM ${t}`).all(),
  );
  expect(JSON.stringify(kept)).not.toContain('ann@');
  for (const value of browser.jar.values()) expect(JSON.stringify(kept)).not.toContain(value);
});

test('what is refused writes nothing and reads no whole table', async () => {
  const browser = new Browser();
  for (let i = 0; i < MAX_ATTEMPTS_PER_ADDRESS; i++) await browser.start();
  const changes = () => db.prepare('SELECT total_changes() AS n').get()!.n;
  const before = changes();
  expect((await browser.post('/api/auth/start')).status).toBe(429);
  expect((await browser.send('/api/auth/google/callback?state=unknown&code=x')).status).toBe(410);
  expect(changes()).toBe(before);
  for (const query of [
    "UPDATE attempts SET claimed = 1 WHERE state_hash = 'x' AND claimed = 0 AND expires > 1",
    "SELECT COUNT(*) FROM starts WHERE address_hash = 'x' AND expires > 1",
    "SELECT account_id FROM sessions WHERE token_hash = 'x' AND expires > 1",
    'DELETE FROM sessions WHERE expires <= 1',
  ]) {
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${query}`).all();
    expect(JSON.stringify(plan), query).not.toContain('SCAN');
  }
});

test('says that it is well only when the database answers', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const response = await new Browser().send('/api/health');
  expect(await response.json()).toEqual({ ok: true, revision: 'local' });
  // The Worker behind it is still an older one.
  vi.spyOn(directory, 'health').mockReturnValueOnce({ role: 'directory', revision: 'older' });
  const older = await new Browser().send('/api/health');
  expect(await older.json()).toEqual({ ok: false, revision: 'local' });
  // Both names lead to the same object.
  library.role = 'directory';
  expect(await (await new Browser().send('/api/health')).json()).toMatchObject({ ok: false });
  db.exec('DROP TABLE accounts');
  expect((await new Browser().send('/api/health')).status).toBe(503);
  log.mockRestore();
});

test('codes have eight digits, and numbers beyond the last full round are drawn again', () => {
  const drawn = [4_294_967_295, 4_200_000_000, 42];
  expect(newCode(() => drawn.shift() ?? 0)).toBe('00000042');
});

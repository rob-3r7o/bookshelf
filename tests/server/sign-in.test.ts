// Whole sign-ins: server/api.ts with the rules of the Directory on a real SQLite and a Google of
// our own that signs its tokens.
import { DatabaseSync } from 'node:sqlite';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { answer, mayEnter, newCode, type Env } from '../../server/api';
import {
  ATTEMPT_MS,
  CODE_MS,
  MAX_ACCOUNTS,
  MAX_ATTEMPTS_PER_ADDRESS,
  SESSION_MS,
} from '../../server/protocol';
import { DirectoryCore } from '../../sync-worker/directory-core';

const SITE = 'https://books.example';
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let otherKeys: typeof keys;
let now: number;
let db: DatabaseSync;
let directory: DirectoryCore;
let env: Env;
/** What Google says about whoever signs in; `null` takes a claim away. */
let claims: Record<string, unknown>;
let signWith: typeof keys;
let lastExchange: URLSearchParams | null;

beforeAll(async () => {
  keys = await generateKeyPair('RS256');
  otherKeys = await generateKeyPair('RS256');
});

beforeEach(() => {
  now = Date.now();
  db = new DatabaseSync(':memory:');
  directory = new DirectoryCore(
    (query, ...values) => db.prepare(query).all(...values),
    () => now,
  );
  env = {
    DIRECTORY: { getByName: () => directory },
    SITE_ORIGIN: SITE,
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    SIGN_IN: 'listed',
    ALLOWED_EMAILS: 'ann@example.com, Bob@example.com',
  };
  claims = { sub: '1001', email: 'ann@example.com', email_verified: true };
  signWith = keys;
  lastExchange = null;
});

/** A browser with its cookies. */
class Browser {
  readonly jar = new Map<string, string>();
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
    const asked = new URL(url).searchParams;
    claims.nonce ??= asked.get('nonce');
    return { asked, mark, back: `/api/auth/google/callback?state=${asked.get('state')}&code=c` };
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
    expect(browser.jar.get('__Host-bookshelf-who')).toBe('ann%40example.com');
    expect(browser.jar.has('__Host-bookshelf-attempt')).toBe(false);
    expect(await browser.account()).toMatch(/^[0-9a-f-]{36}$/);

    // PKCE: what Google was shown first is the hash of what it gets now.
    const verifier = new TextEncoder().encode(lastExchange?.get('code_verifier') ?? '');
    const digest = Buffer.from(await crypto.subtle.digest('SHA-256', verifier));
    expect(asked.get('code_challenge')).toBe(digest.toString('base64url'));

    await browser.post('/api/auth/sign-out');
    expect(await browser.account()).toBeNull();
  });

  test('the same person gets the same account; one account for each listed address', async () => {
    const accounts: (string | null)[] = [];
    for (const [sub, email] of [
      ['1001', 'ann@example.com'],
      ['1001', 'bob@example.com'],
      ['1002', 'ann@example.com'],
      ['1003', 'ann@example.com'],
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
    // Two are listed and two are there: a third Google account does not get in with a listed address.
    expect(accounts[3]).toBeNull();
  });

  test('sign out everywhere ends the other devices of this account only', async () => {
    const [one, two, other] = [new Browser(), new Browser(), new Browser()];
    for (const browser of [one, two]) {
      claims = { sub: '1001', email: 'ann@example.com', email_verified: true };
      await browser.send((await browser.start()).back);
    }
    claims = { sub: '1002', email: 'bob@example.com', email_verified: true };
    await other.send((await other.start()).back);
    await one.post('/api/auth/sign-out', { everywhere: true });
    expect(await two.account()).toBeNull();
    expect(await other.account()).not.toBeNull();
  });

  test('deleting the account: soon after signing in, on every device, and for good', async () => {
    const [one, two] = [new Browser(), new Browser()];
    const signIn = async (browser: Browser) => {
      claims = { sub: '1001', email: 'ann@example.com', email_verified: true };
      await browser.send((await browser.start()).back);
    };
    expect((await one.post('/api/auth/delete-account')).status).toBe(401);
    await signIn(two);
    const before = await two.account();
    now += 11 * 60_000;
    expect((await two.post('/api/auth/delete-account')).status).toBe(403);
    expect(await two.account()).toBe(before);
    await signIn(one);
    expect(await one.account()).toBe(before);
    expect((await one.post('/api/auth/delete-account')).status).toBe(200);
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
    const attempt = app.jar.get('__Host-bookshelf-attempt') ?? '';
    expect(JSON.stringify(db.prepare('SELECT * FROM attempts').all())).not.toContain('ann@');
    expect(code).toMatch(/^\d{4} \d{4}$/);
    expect(page).toContain(mark);
    expect(page).toContain('ann@example.com');
    expect(await safari.account()).toBeNull();
    expect(await app.account()).toBeNull();
    expect((await new Browser().post('/api/auth/code', { code })).status).toBe(410);
    expect((await app.post('/api/auth/confirm')).status).toBe(410);
    app.jar.set('__Host-bookshelf-attempt', attempt);
    const right = await app.post('/api/auth/code', { code });
    expect(await right.json()).toEqual({ email: 'ann@example.com' });
    // Not before the reader has seen whose account it is and said yes.
    expect(await app.account()).toBeNull();
    expect((await app.post('/api/auth/confirm')).status).toBe(200);
    expect(await app.account()).not.toBeNull();
    expect(await safari.account()).toBeNull();
  });

  test('a code works once, and for two minutes', async () => {
    const first = await both();
    const attempt = new Map(first.app.jar);
    await first.app.post('/api/auth/code', { code: first.code });
    const again = new Browser();
    for (const [name, value] of attempt) again.jar.set(name, value);
    expect((await again.post('/api/auth/code', { code: first.code })).status).toBe(410);

    claims = { sub: '1001', email: 'ann@example.com', email_verified: true };
    const second = await both();
    now += CODE_MS + 1;
    expect((await second.app.post('/api/auth/code', { code: second.code })).status).toBe(410);
    expect(db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  });

  test('a return at the last moment leaves the whole two minutes', async () => {
    const [app, safari] = [new Browser(), new Browser()];
    const { back } = await app.start();
    now += ATTEMPT_MS - 1000;
    const code = codeOn(await (await safari.send(back)).text());
    now += CODE_MS - 1000;
    expect((await app.post('/api/auth/code', { code })).status).toBe(200);
    now += CODE_MS - 1000;
    expect((await app.post('/api/auth/confirm')).status).toBe(200);
  });

  test('five wrong codes end it; a typing slip does not count', async () => {
    const { app, code } = await both();
    const attempt = app.jar.get('__Host-bookshelf-attempt') ?? '';
    const wrong = String((Number(code.replace(' ', '')) + 1) % 1e8).padStart(8, '0');
    expect((await app.post('/api/auth/code', { code: '123' })).status).toBe(400);
    for (const left of [4, 3, 2, 1]) {
      const response = await app.post('/api/auth/code', { code: wrong });
      expect(await response.json()).toEqual({ error: 'wrong', left });
    }
    expect((await app.post('/api/auth/code', { code: wrong })).status).toBe(410);
    app.jar.set('__Host-bookshelf-attempt', attempt);
    expect((await app.post('/api/auth/code', { code })).status).toBe(410);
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

  test('people who are not listed, and addresses Google did not confirm', async () => {
    const browser = new Browser();
    claims.email = 'eve@example.com';
    await refused(browser, (await browser.start()).back, 403);
    claims = { sub: '1001', email: 'ann@example.com', email_verified: false };
    await refused(browser, (await browser.start()).back, 502);
    expect(mayEnter('ann@example.com', { SIGN_IN: 'listed' })).toBe(false);
    expect(mayEnter('', { SIGN_IN: 'listed', ALLOWED_EMAILS: '' })).toBe(false);
    expect(mayEnter('bob@example.com', env)).toBe(true);
    expect(mayEnter('eve@example.com', { SIGN_IN: 'everyone' })).toBe(true);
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
    directory = new DirectoryCore(
      (query, ...values) => db.prepare(query).all(...values),
      () => now,
    );
    expect((await browser.post('/api/auth/start')).status).toBe(429);
    now += ATTEMPT_MS + 1;
    env.SIGN_IN = 'everyone';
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

test('codes have eight digits, and numbers beyond the last full round are drawn again', () => {
  const drawn = [4_294_967_295, 4_200_000_000, 42];
  expect(newCode(() => drawn.shift() ?? 0)).toBe('00000042');
});

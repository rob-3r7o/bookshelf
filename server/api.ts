// Everything under /api/. Without its settings (another branch, a copy of the project) and at any
// other address than the site's own it does not exist: 404.
import { ATTEMPT_MS, CODE_MS, MAX_ACCOUNTS, SESSION_MS, type DirectoryApi } from './protocol.ts';
import { coversAnswer, coversQuestion, isAboutCovers } from './covers-api.ts';
import { googleFor, personFrom } from './google.ts';
import { messagePage } from './pages.ts';
import { syncAnswer } from './sync-api.ts';
import type { LibraryApi } from './sync-protocol.ts';
import { REVISION } from './revision.ts';
import { addressHash, seal, unseal } from './seal.ts';

export interface Env {
  DIRECTORY?: { getByName(name: string): unknown };
  /** One object for each account, by its number. */
  LIBRARY?: { getByName(name: string): unknown };
  SITE_ORIGIN?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** `everyone`; anything else: only who has an account already. */
  SIGN_IN?: string;
  /** Only for a site on localhost (server/google.ts). */
  FAKE_GOOGLE?: string;
}

interface Site {
  origin: string;
  directory: DirectoryApi;
  env: Env & { GOOGLE_CLIENT_ID: string; GOOGLE_CLIENT_SECRET: string };
  fetcher: typeof fetch | undefined;
}

const SESSION = '__Host-bookshelf-session';
const ATTEMPT = '__Host-bookshelf-attempt';
/**
 * For the app, which keeps it on the device: who has just signed in, as `<account number>.<mark of the sign-in>.<address>`.
 * Never stored by the server.
 */
const WHO = '__Host-bookshelf-who';
const CALLBACK = '/api/auth/google/callback';
/** The attempt itself, then the time to type the code, then the time to confirm the account. */
const ATTEMPT_COOKIE_MS = ATTEMPT_MS + 2 * CODE_MS;
const MAX_BODY = 1000;

const HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

const json = (status: number, body: unknown, cookies: string[] = []) => {
  const response = new Response(JSON.stringify(body), {
    status,
    headers: {
      ...HEADERS,
      'Content-Type': 'application/json',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    },
  });
  for (const cookie of cookies) response.headers.append('Set-Cookie', cookie);
  return response;
};

const cookie = (name: string, value: string, ms: number, more = 'HttpOnly; SameSite=Lax') =>
  `${name}=${value}; Path=/; Secure; ${more}; Max-Age=${Math.floor(ms / 1000)}`;

const cookieOf = (request: Request, name: string): string | null => {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [key, value] = part.trim().split('=', 2);
    if (key === name && value) return value;
  }
  return null;
};

/** A session as `secret` makes them; anything else is none, and nobody is asked about it. */
const sessionOf = (request: Request): string | null => {
  const token = cookieOf(request, SESSION);
  return token !== null && /^[\w-]{43}$/.test(token) ? token : null;
};

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const secret = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (text: string) =>
  base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

/** Eight digits, each number as likely as any other. */
export function newCode(random = () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) {
  const limit = Math.floor(2 ** 32 / 1e8) * 1e8;
  let number = random();
  while (number >= limit) number = random();
  return String(number % 1e8).padStart(8, '0');
}

/** Without letters and digits that look alike. */
const newMark = () =>
  [...crypto.getRandomValues(new Uint8Array(4))]
    .map((byte) => 'ACDEFHJKMNPQRTUVWXY34679BGLSZ258'[byte % 32])
    .join('');

export async function answer(
  request: Request,
  env: Env,
  fetcher?: typeof fetch,
): Promise<Response> {
  const { DIRECTORY, LIBRARY, SITE_ORIGIN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = env;
  const url = new URL(request.url);
  if (
    !DIRECTORY ||
    !LIBRARY ||
    !SITE_ORIGIN ||
    !GOOGLE_CLIENT_ID ||
    !GOOGLE_CLIENT_SECRET ||
    url.origin !== SITE_ORIGIN
  )
    return json(404, { error: 'not-found' });
  const site: Site = {
    origin: SITE_ORIGIN,
    directory: DIRECTORY.getByName('directory') as DirectoryApi,
    env: { ...env, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET },
    fetcher,
  };
  const route = `${request.method} ${url.pathname}`;
  try {
    if (route === `GET ${CALLBACK}`) return await callback(request, url, site);
    if (url.pathname.startsWith('/api/sync/')) {
      const asked = isAboutCovers(url) ? coversQuestion(request, url, SITE_ORIGIN) : undefined;
      if (asked && 'error' in asked) return json(asked.status, { error: asked.error });
      const token = sessionOf(request);
      const found = token === null ? null : await site.directory.session(await hash(token));
      const its = {
        origin: SITE_ORIGIN,
        accountId: found?.accountId ?? null,
        // A Worker of before says nothing about it.
        covers: found?.covers === true,
        libraryOf: (accountId: string) => LIBRARY.getByName(accountId) as LibraryApi,
        json,
      };
      const response = await (
        asked ? coversAnswer(request, asked, its) : syncAnswer(request, url, its)
      ).catch((error: unknown) => failed(url, error));
      // The session was just given its 400 days anew: the browser has to know, whatever came of the rest.
      if (token !== null && found?.renewed)
        response.headers.append('Set-Cookie', cookie(SESSION, token, SESSION_MS));
      return response;
    }
    if (route === 'GET /api/health') {
      const answers = await Promise.all([
        site.directory.health(),
        // An object of its own, which belongs to no account.
        (LIBRARY.getByName('health') as LibraryApi).health(),
      ]);
      const ok = answers.every(
        ({ role, revision }, i) => role === ['directory', 'library'][i] && revision === REVISION,
      );
      return json(200, { ok, revision: REVISION });
    }
    if (route === 'GET /api/auth/session') return await session(request, site);
    const action = {
      'POST /api/auth/start': start,
      'POST /api/auth/code': code,
      'POST /api/auth/confirm': confirm,
      'POST /api/auth/sign-out': signOut,
      'POST /api/auth/delete-account': deleteAccount,
    }[route];
    if (!action) return json(404, { error: 'not-found' });
    // Only the app itself may change anything.
    if (request.headers.get('Origin') !== SITE_ORIGIN) return json(403, { error: 'origin' });
    if (request.headers.get('Content-Type') !== 'application/json')
      return json(415, { error: 'json' });
    const body = await bodyOf(request);
    if (body === null) return json(400, { error: 'body' });
    return await action(request, site, body);
  } catch (error) {
    return failed(url, error);
  }
}

function failed(url: URL, error: unknown): Response {
  // Never the address or the body: they hold codes.
  console.error(url.pathname, error instanceof Error ? error.message : 'unknown error');
  return url.pathname === CALLBACK ? messagePage('failed') : json(503, { error: 'unavailable' });
}

async function bodyOf(request: Request): Promise<Record<string, unknown> | null> {
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  // Read no further than allowed, whatever its length is said to be.
  const reader = (request.body as ReadableStream<Uint8Array> | null)?.getReader();
  for (let part = await reader?.read(); part?.value; part = await reader?.read()) {
    size += part.value.byteLength;
    if (size > MAX_BODY) {
      await reader?.cancel();
      return null;
    }
    text += decoder.decode(part.value, { stream: true });
  }
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function start(request: Request, { origin, directory, env }: Site) {
  const [state, own, nonce, verifier, mark] = [secret(), secret(), secret(), secret(), newMark()];
  const answer = await directory.startAttempt(
    { stateHash: await hash(state), secretHash: await hash(own), nonce, verifier, mark },
    await addressHash(request.headers.get('CF-Connecting-IP') ?? '', env.GOOGLE_CLIENT_SECRET),
  );
  if (answer !== 'ok') return json(429, { error: answer });
  const address = new URL(googleFor(origin, env.FAKE_GOOGLE).authorize);
  address.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: origin + CALLBACK,
    response_type: 'code',
    scope: 'openid email',
    state,
    nonce,
    code_challenge: await hash(verifier),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return json(200, { url: address.href, mark }, [cookie(ATTEMPT, own, ATTEMPT_COOKIE_MS)]);
}

async function callback(request: Request, url: URL, { origin, directory, env, fetcher }: Site) {
  const state = url.searchParams.get('state');
  const googleCode = url.searchParams.get('code');
  if (!state) return messagePage('failed');
  const stateHash = await hash(state);
  const attempt = await directory.claimAttempt(stateHash);
  if (!attempt) return messagePage('over');
  const own = cookieOf(request, ATTEMPT);
  // Another sign-in was started in this browser, not this one: the address came from somebody else.
  if (own !== null && (await hash(own)) !== attempt.secretHash) return messagePage('over');
  if (!googleCode) return messagePage('cancelled');

  const person = await personFrom(
    googleFor(origin, env.FAKE_GOOGLE),
    {
      code: googleCode,
      verifier: attempt.verifier,
      nonce: attempt.nonce,
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirect: origin + CALLBACK,
    },
    fetcher,
  );
  if (!person) return messagePage('failed');

  if (own === null) {
    // An installed iPhone app: Google's page was opened in a browser with other cookies.
    const typed = newCode();
    const sealedEmail = await seal(person.email, env.GOOGLE_CLIENT_SECRET);
    const waiting = await directory.waitForCode(
      stateHash,
      { sub: person.sub, sealedEmail },
      await hash(typed),
    );
    if (!waiting) return messagePage('over');
    return messagePage('code', { code: typed, mark: attempt.mark, email: person.email });
  }
  const token = secret();
  const signedIn = await directory.signIn(person.sub, await hash(token), roomFor(env));
  if (signedIn === 'full') return messagePage('full');
  const response = new Response(null, {
    status: 303,
    headers: { ...HEADERS, Location: '/settings/account' },
  });
  for (const line of entered(token, signedIn.accountId, person.email, attempt.mark))
    response.headers.append('Set-Cookie', line);
  return response;
}

const entered = (token: string, accountId: string, email: string, mark: string) => [
  cookie(SESSION, token, SESSION_MS),
  cookie(ATTEMPT, '', 0),
  cookie(WHO, `${accountId}.${mark}.${encodeURIComponent(email)}`, 5 * 60_000, 'SameSite=Strict'),
];

const roomFor = (env: Env) => (env.SIGN_IN === 'everyone' ? MAX_ACCOUNTS : 0);

async function code(request: Request, { directory, env }: Site, body: Record<string, unknown>) {
  const own = cookieOf(request, ATTEMPT);
  const typed = typeof body.code === 'string' ? body.code.replace(/\s/g, '') : '';
  if (own === null) return json(410, { error: 'over' });
  // A slip of the finger does not cost one of the tries.
  if (!/^\d{8}$/.test(typed)) return json(400, { error: 'digits' });
  if (typeof body.mark !== 'string') return json(400, { error: 'body' });
  const handle = secret();
  const answer = await directory.redeemCode(
    await hash(own),
    body.mark,
    await hash(typed),
    await hash(handle),
  );
  // No try is lost, and the newer sign-in goes on.
  if (answer.result === 'displaced') return json(409, { error: 'displaced' });
  if (answer.result === 'over') return json(410, { error: 'over' }, [cookie(ATTEMPT, '', 0)]);
  if (answer.result === 'wrong') return json(403, { error: 'wrong', left: answer.left });
  return json(200, {
    email: await unseal(answer.sealedEmail, env.GOOGLE_CLIENT_SECRET),
    handle,
  });
}

/** The app has shown whose account it is, and the reader said yes. */
async function confirm(request: Request, { directory, env }: Site, body: Record<string, unknown>) {
  const own = cookieOf(request, ATTEMPT);
  if (own === null || typeof body.handle !== 'string') return json(410, { error: 'over' });
  const token = secret();
  const answer = await directory.confirm(
    await hash(own),
    await hash(body.handle),
    await hash(token),
    roomFor(env),
  );
  const done = cookie(ATTEMPT, '', 0);
  // The cookie stays: it may belong to a newer sign-in in another tab.
  if (answer === 'over') return json(410, { error: 'over' });
  if (answer === 'full') return json(507, { error: 'full' }, [done]);
  return json(200, { accountId: answer.accountId }, [cookie(SESSION, token, SESSION_MS), done]);
}

async function session(request: Request, { directory }: Site) {
  const token = sessionOf(request);
  const found = token === null ? null : await directory.session(await hash(token));
  if (!found || token === null) return json(200, { accountId: null });
  return json(
    200,
    { accountId: found.accountId },
    found.renewed ? [cookie(SESSION, token, SESSION_MS)] : [],
  );
}

async function signOut(request: Request, { directory }: Site, body: Record<string, unknown>) {
  const token = sessionOf(request);
  if (typeof body.accountId !== 'string') return json(400, { error: 'body' });
  const everywhere = body.everywhere === true;
  const answer =
    token === null
      ? 'signed-out'
      : await directory.signOut(await hash(token), body.accountId, everywhere);
  if (answer === 'another-account') return json(409, { error: answer });
  const gone = [cookie(SESSION, '', 0), cookie(WHO, '', 0, 'SameSite=Strict')];
  // Here that is as good as done, but the other devices are still signed in.
  if (answer === 'signed-out' && everywhere) return json(401, { error: answer }, gone);
  return json(200, { accountId: null }, gone);
}

async function deleteAccount(request: Request, { directory }: Site, body: Record<string, unknown>) {
  if (typeof body.accountId !== 'string') return json(400, { error: 'body' });
  const token = sessionOf(request);
  const answer =
    token === null
      ? 'signed-out'
      : await directory.deleteAccount(await hash(token), body.accountId);
  if (answer === 'another-account') return json(409, { error: answer });
  if (answer === 'sign-in-again') return json(403, { error: answer });
  const gone = [cookie(SESSION, '', 0), cookie(WHO, '', 0, 'SameSite=Strict')];
  if (answer === 'signed-out') return json(401, { error: answer }, gone);
  return json(200, { accountId: null }, gone);
}

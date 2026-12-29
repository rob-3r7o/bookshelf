// What the account page asks the site's own server (server/api.ts). Whatever is not one of the
// answers it knows (offline, no server part on this copy of the site, anything but JSON) is
// "unavailable": the app works on, and nobody is signed out because of it.

export const API_TIMEOUT_MS = 20_000;

interface Answer {
  status: number;
  body: Record<string, unknown>;
}

async function ask(path: string, sent?: object): Promise<Answer | null> {
  try {
    const response = await fetch(`/api/auth/${path}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
      ...(sent && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sent),
      }),
    });
    const body: unknown = await response.json();
    return typeof body === 'object' && body !== null && !Array.isArray(body)
      ? { status: response.status, body: body as Record<string, unknown> }
      : null;
  } catch {
    return null;
  }
}

const UNAVAILABLE = { kind: 'unavailable' } as const;
type Unavailable = typeof UNAVAILABLE;

const isId = (value: unknown): value is string => typeof value === 'string' && value !== '';

export async function readSession(): Promise<
  { kind: 'ok'; accountId: string | null } | Unavailable
> {
  const answer = await ask('session');
  const id = answer?.body.accountId;
  return answer?.status === 200 && (id === null || isId(id))
    ? { kind: 'ok', accountId: id }
    : UNAVAILABLE;
}

/** An address the browser may be sent to: a script address is none. */
const isWebAddress = (value: unknown): value is string =>
  typeof value === 'string' && /^https?:\/\//.test(value);

export async function startSignIn(): Promise<
  { kind: 'ok'; url: string; mark: string } | { kind: 'too-many' } | Unavailable
> {
  const answer = await ask('start', {});
  if (answer?.status === 429) return { kind: 'too-many' };
  const { url, mark } = answer?.body ?? {};
  return answer?.status === 200 && isWebAddress(url) && typeof mark === 'string'
    ? { kind: 'ok', url, mark }
    : UNAVAILABLE;
}

/** `mark`: of the sign-in the code is for; another tab may have begun a newer one. */
export async function sendCode(
  code: string,
  mark: string,
): Promise<
  | { kind: 'ok'; email: string; handle: string }
  | { kind: 'wrong'; left: number }
  | { kind: 'digits' }
  | { kind: 'over' }
  | { kind: 'displaced' }
  | Unavailable
> {
  const answer = await ask('code', { code, mark });
  if (!answer) return UNAVAILABLE;
  const { status, body } = answer;
  if (status === 200 && isId(body.email) && isId(body.handle))
    return { kind: 'ok', email: body.email, handle: body.handle };
  if (status === 400 && body.error === 'digits') return { kind: 'digits' };
  if (status === 403 && body.error === 'wrong' && typeof body.left === 'number')
    return { kind: 'wrong', left: body.left };
  if (status === 409 && body.error === 'displaced') return { kind: 'displaced' };
  if (status === 410) return { kind: 'over' };
  return UNAVAILABLE;
}

/** `handle`: what came with the answer that showed the account, sent back with the yes. */
export async function confirmSignIn(
  handle: string,
): Promise<{ kind: 'ok'; accountId: string } | { kind: 'over' } | { kind: 'full' } | Unavailable> {
  const answer = await ask('confirm', { handle });
  if (answer?.status === 200 && isId(answer.body.accountId))
    return { kind: 'ok', accountId: answer.body.accountId };
  if (answer?.status === 410) return { kind: 'over' };
  if (answer?.status === 507) return { kind: 'full' };
  return UNAVAILABLE;
}

const isAnotherAccount = (answer: Answer | null) =>
  answer?.status === 409 && answer.body.error === 'another-account';

/**
 * `accountId`: the one the reader was shown; the server signs no other out. `here-only`: asked for
 * all devices when this one was signed out already, so the others are still signed in.
 */
export async function signOut(
  accountId: string,
  everywhere: boolean,
): Promise<{ kind: 'ok' } | { kind: 'here-only' } | { kind: 'another-account' } | Unavailable> {
  const answer = await ask('sign-out', { accountId, ...(everywhere && { everywhere }) });
  if (isAnotherAccount(answer)) return { kind: 'another-account' };
  if (everywhere && answer?.status === 401) return { kind: 'here-only' };
  return answer?.status === 200 && answer.body.accountId === null ? { kind: 'ok' } : UNAVAILABLE;
}

/** `accountId`: the one the reader was shown; the server deletes no other. */
export async function deleteAccount(
  accountId: string,
): Promise<
  | { kind: 'ok' }
  | { kind: 'signed-out' }
  | { kind: 'sign-in-again' }
  | { kind: 'another-account' }
  | Unavailable
> {
  const answer = await ask('delete-account', { accountId });
  if (answer?.status === 200 && answer.body.accountId === null) return { kind: 'ok' };
  if (answer?.status === 401) return { kind: 'signed-out' };
  if (isAnotherAccount(answer)) return { kind: 'another-account' };
  if (answer?.status === 403 && answer.body.error === 'sign-in-again')
    return { kind: 'sign-in-again' };
  return UNAVAILABLE;
}

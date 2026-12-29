// "Sign in with Google": the authorization code flow with PKCE, state and nonce.
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';

export interface GooglePerson {
  /** Google's number for the account; an email address can change hands, this cannot. */
  sub: string;
  email: string;
}

export interface Google {
  issuer: string;
  authorize: string;
  token: string;
  keys: string;
}

const REAL: Google = {
  issuer: 'https://accounts.google.com',
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  keys: 'https://www.googleapis.com/oauth2/v3/certs',
};

/** The tests' own Google, which only a site on this computer can have. */
export function googleFor(siteOrigin: string, fake: string | undefined): Google {
  if (fake === undefined || new URL(siteOrigin).hostname !== 'localhost') return REAL;
  return {
    issuer: fake,
    authorize: `${fake}/authorize`,
    token: `${fake}/token`,
    keys: `${fake}/keys`,
  };
}

export async function personFrom(
  google: Google,
  sent: {
    code: string;
    verifier: string;
    nonce: string;
    clientId: string;
    clientSecret: string;
    redirect: string;
  },
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): Promise<GooglePerson | null> {
  const response = await fetcher(google.token, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: sent.code,
      code_verifier: sent.verifier,
      client_id: sent.clientId,
      client_secret: sent.clientSecret,
      redirect_uri: sent.redirect,
    }),
  });
  if (!response.ok) {
    // Google's short word for what is wrong ("invalid_client": the secret); nothing about a person.
    const problem = (await response.json().catch(() => null)) as { error?: unknown } | null;
    const word = (typeof problem?.error === 'string' ? problem.error : '').replace(/[^a-z_]/g, '');
    throw new Error(`Google refused the code: ${response.status} ${word}`);
  }
  const given: { id_token?: unknown } = await response.json();
  const token = given.id_token;
  if (typeof token !== 'string') throw new Error('Google sent no ID token');
  const keys = createRemoteJWKSet(new URL(google.keys), { [customFetch]: fetcher });
  const { payload } = await jwtVerify(token, keys, {
    issuer: google.issuer,
    audience: sent.clientId,
    algorithms: ['RS256'],
    requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
    clockTolerance: 60,
  });
  if (payload.nonce !== sent.nonce) throw new Error('The ID token is for another sign-in');
  if (payload.azp !== undefined && payload.azp !== sent.clientId)
    throw new Error('The ID token is for another app');
  if (typeof payload.sub !== 'string' || payload.sub === '') return null;
  if (typeof payload.email !== 'string' || payload.email_verified !== true) return null;
  return { sub: payload.sub, email: payload.email };
}

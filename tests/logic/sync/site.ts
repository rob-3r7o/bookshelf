// The site's server part for the tests of syncing: the real code, without a network, and what can
// go wrong on the way to it.
import { vi } from 'vitest';
import { answer, type Env } from '../../../server/api';
import { DirectoryCore } from '../../../sync-worker/directory-core';
import { NodeLibrary } from '../../server/node-library';
import { nodeSql } from '../../server/node-sql';

const SITE = 'https://books.example';

export interface TestSite {
  /** Who is signed in, for the server; the first of them may keep covers. */
  accountId: string;
  signIn: (name: string) => Promise<string>;
  /** `lost`: the server never got it; `unanswered`: it did, and its answer was lost. */
  wire: (path: string, method: string) => 'ok' | 'lost' | 'unanswered';
  /** Before a request arrives. */
  before: (path: string, method: string) => Promise<void> | void;
  now: number;
  requests: string[];
  /** Every call of one of the two objects: these are what the free plan counts. */
  objects: number;
}

export async function testSite(): Promise<TestSite> {
  const site: TestSite = {
    accountId: '',
    async signIn(name) {
      token = name.padEnd(43, '-');
      const known = accounts.get(name);
      if (known) return (site.accountId = known);
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const signedIn = directory.signIn(name, Buffer.from(digest).toString('base64url'), 200);
      if (signedIn === 'full') throw new Error('full');
      accounts.set(name, signedIn.accountId);
      return (site.accountId = signedIn.accountId);
    },
    wire: () => 'ok',
    before: () => undefined,
    now: Date.UTC(2026, 11, 29),
    requests: [],
    objects: 0,
  };
  const directory = new DirectoryCore(nodeSql().sql, () => site.now);
  let token = '';
  const accounts = new Map<string, string>();
  const libraries = new Map<string, NodeLibrary>();
  const libraryOf = (name: string) => {
    const known = libraries.get(name) ?? new NodeLibrary(nodeSql().sql, () => site.now);
    libraries.set(name, known);
    return known;
  };
  const counted = <T extends object>(object: T) =>
    new Proxy(object, {
      get(target, name) {
        const value: unknown = Reflect.get(target, name);
        if (typeof value !== 'function') return value;
        site.objects++;
        return (value as (...args: unknown[]) => unknown).bind(target);
      },
    });
  const env: Env = {
    DIRECTORY: { getByName: () => counted(directory) },
    LIBRARY: { getByName: (name: string) => counted(libraryOf(name)) },
    SITE_ORIGIN: SITE,
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    SIGN_IN: 'everyone',
  };
  await site.signIn('ann');
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    site.requests.push(`${method} ${path.replace('/api/sync/', '')}`);
    await site.before(path, method);
    const wire = site.wire(path, method);
    if (wire === 'lost') throw new TypeError('Failed to fetch');
    const headers = new Headers(init.headers);
    headers.set('Cookie', `__Host-bookshelf-session=${token}`);
    if (method !== 'GET') headers.set('Origin', SITE);
    const response = await answer(
      new Request(SITE + path, { method, headers, body: init.body ?? null }),
      env,
    );
    if (wire === 'unanswered') throw new TypeError('Failed to fetch');
    return response;
  });
  return site;
}

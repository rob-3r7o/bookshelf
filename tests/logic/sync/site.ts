// The site's server part for the tests of syncing: the real code, without a network, and what can
// go wrong on the way to it.
import { vi } from 'vitest';
import { answer, type Env } from '../../../server/api';
import { DirectoryCore } from '../../../sync-worker/directory-core';
import { LibraryCore } from '../../../sync-worker/library-core';
import { nodeSql } from '../../server/node-sql';

const SITE = 'https://books.example';

export interface TestSite {
  accountId: string;
  /** `lost`: the server never got it; `unanswered`: it did, and its answer was lost. */
  wire: (path: string, method: string) => 'ok' | 'lost' | 'unanswered';
  /** Before a request arrives. */
  before: (path: string, method: string) => Promise<void> | void;
  now: number;
  requests: string[];
}

export async function testSite(): Promise<TestSite> {
  const site: TestSite = {
    accountId: '',
    wire: () => 'ok',
    before: () => undefined,
    now: Date.UTC(2026, 11, 29),
    requests: [],
  };
  const directory = new DirectoryCore(nodeSql().sql, () => site.now);
  const library = new LibraryCore(nodeSql().sql, () => site.now);
  const env: Env = {
    DIRECTORY: { getByName: () => directory },
    LIBRARY: { getByName: () => library },
    SITE_ORIGIN: SITE,
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    SIGN_IN: 'everyone',
  };
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('token'));
  const signedIn = directory.signIn('ann', Buffer.from(digest).toString('base64url'), 200);
  if (signedIn === 'full') throw new Error('full');
  site.accountId = signedIn.accountId;
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    site.requests.push(`${method} ${path.replace('/api/sync/', '')}`);
    await site.before(path, method);
    const wire = site.wire(path, method);
    if (wire === 'lost') throw new TypeError('Failed to fetch');
    const headers = new Headers(init.headers);
    headers.set('Cookie', '__Host-bookshelf-session=token');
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

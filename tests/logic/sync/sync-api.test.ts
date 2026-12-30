// The app's requests against the real server code (server/), without a network between them.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { answer, type Env } from '../../../server/api';
import { MAX_COPY_BYTES as SERVER_MAX } from '../../../server/sync-protocol';
import { DirectoryCore } from '../../../sync-worker/directory-core';
import { MAX_COPY_BYTES } from '../../../src/logic/sync/online-copy';
import {
  fetchCopy,
  join,
  listCopies,
  readHead,
  sendCopy,
  type Caller,
  type PendingSave,
} from '../../../src/logic/sync/sync-api';
import { NodeLibrary } from '../../server/node-library';
import { nodeSql } from '../../server/node-sql';

const SITE = 'https://books.example';
const TOKEN = 'token'.padEnd(43, '-');
let caller: Caller;
let directory: DirectoryCore;
/** What happens to a request on its way: null loses the answer after the server has worked. */
let wire: (response: Response) => Response | null;

beforeEach(async () => {
  directory = new DirectoryCore(nodeSql().sql);
  const library = new NodeLibrary(nodeSql().sql);
  const env: Env = {
    DIRECTORY: { getByName: () => directory },
    LIBRARY: { getByName: () => library },
    SITE_ORIGIN: SITE,
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    SIGN_IN: 'everyone',
  };
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(TOKEN));
  const signedIn = directory.signIn('ann', Buffer.from(digest).toString('base64url'), 200);
  if (signedIn === 'full') throw new Error('full');
  caller = { accountId: signedIn.accountId };
  wire = (response) => response;
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    headers.set('Cookie', `__Host-bookshelf-session=${TOKEN}`);
    if (init.method !== 'GET') headers.set('Origin', SITE);
    const response = wire(
      await answer(
        new Request(SITE + path, { method: init.method!, headers, body: init.body ?? null }),
        env,
      ),
    );
    if (!response) throw new TypeError('Failed to fetch');
    return response;
  });
});
afterEach(() => vi.unstubAllGlobals());

const save = (part: Partial<PendingSave> = {}): PendingSave => ({
  op: 'operation-1',
  seq: 1,
  kind: 'save',
  number: 0,
  generation: 0,
  schema: 8,
  bytes: new Uint8Array([1, 2, 3]),
  ...part,
});
const joined = async () => {
  const answer = await join(caller);
  if (answer.kind !== 'ok') throw new Error(answer.kind);
  caller = { ...caller, device: answer.device };
};

test('join, save, look, read back', async () => {
  await joined();
  expect(await readHead(caller)).toEqual({
    kind: 'ok',
    known: true,
    number: 0,
    generation: 0,
    schema: 0,
    covers: { possible: true, epoch: 1, coversRev: 0 },
  });
  const head = { number: 1, generation: 0, schema: 8 };
  expect(await sendCopy(caller, save())).toEqual({ kind: 'ok', ...head });
  expect(await fetchCopy(caller, 1)).toEqual({ kind: 'ok', bytes: save().bytes, ...head });
  expect(await fetchCopy(caller, 7)).toEqual({ kind: 'pruned' });
  expect(await listCopies(caller)).toMatchObject({ kind: 'ok', copies: [{ ...head, size: 3 }] });
});

test('a save whose answer is lost is sent again and counts once', async () => {
  await joined();
  wire = () => null;
  expect(await sendCopy(caller, save())).toEqual({ kind: 'unavailable' });
  wire = (response) => response;
  expect(await sendCopy(caller, save())).toMatchObject({ kind: 'ok', number: 1 });
  expect(await readHead(caller)).toMatchObject({ number: 1 });
});

test('every refusal has its name', async () => {
  await joined();
  await sendCopy(caller, save());
  const next = { seq: 2, op: 'operation-2' };
  expect(await sendCopy(caller, save(next))).toMatchObject({ kind: 'moved', number: 1 });
  expect(await sendCopy(caller, save({ ...next, number: 1, schema: 7 }))).toMatchObject({
    kind: 'older-app',
    schema: 8,
  });
  expect(MAX_COPY_BYTES).toBe(SERVER_MAX);
  const big = new Uint8Array(MAX_COPY_BYTES + 1);
  expect(await sendCopy(caller, save({ ...next, number: 1, bytes: big }))).toEqual({
    kind: 'too-big',
  });
  expect(await sendCopy({ ...caller, device: 'some-other-device' }, save())).toEqual({
    kind: 'unknown-device',
  });
  expect(await readHead({ ...caller, accountId: 'somebody-else' })).toEqual({
    kind: 'another-account',
  });
  for (let i = 0; i < 19; i++) await join(caller);
  expect(await join(caller)).toEqual({ kind: 'too-many' });
  vi.stubGlobal('fetch', () =>
    Promise.resolve(Response.json({ error: 'signed-out' }, { status: 401 })),
  );
  expect(await readHead(caller)).toEqual({ kind: 'signed-out' });
});

test('an error page, a page of the app or half an answer say nothing', async () => {
  await joined();
  await sendCopy(caller, save());
  for (const response of [
    () => new Response('<!doctype html>', { status: 200 }),
    () => new Response('<h1>Bad gateway</h1>', { status: 502 }),
    () => new Response('busy', { status: 429 }),
    () => new Response('who are you?', { status: 401 }),
    () => Response.json({ number: 1 }),
    () => Response.json(null),
  ]) {
    wire = response;
    const answers = [
      await join(caller),
      await readHead(caller),
      await listCopies(caller),
      await fetchCopy(caller, 1),
      await sendCopy(caller, save({ seq: 2, op: 'operation-2', number: 1 })),
    ];
    expect(answers).toEqual(answers.map(() => ({ kind: 'unavailable' })));
  }
});

test('another copy than the one asked for is not taken', async () => {
  await joined();
  await sendCopy(caller, save());
  wire = (response) => {
    const headers = new Headers(response.headers);
    headers.set('X-Bookshelf-Number', '2');
    return new Response(response.body, { headers });
  };
  expect(await fetchCopy(caller, 1)).toEqual({ kind: 'unavailable' });
});

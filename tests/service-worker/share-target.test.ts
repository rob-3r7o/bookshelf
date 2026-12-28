// The service worker's answer to Android's "Share" (src/service-worker/share-target.js), run as the
// script it is, and its agreement with the app about where the picture is. In a browser:
// e2e/phase-11/share-picture.spec.ts.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shareTarget } from '../../scripts/share-target';
import { sharedSearch } from '../../src/logic/open-library/shared-text';
import { appRoutes } from '../../src/ui/app-shell/app-routes';
import { MemoryIndexedDB } from '../helpers/memory-idb';

const ORIGIN = 'https://bookshelf.example';
const SOURCE = readFileSync('src/service-worker/share-target.js', 'utf8');
const MB = 1024 * 1024;

let idb: MemoryIndexedDB;
beforeEach(() => {
  vi.resetModules();
  idb = new MemoryIndexedDB();
  vi.stubGlobal('indexedDB', idb);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type FetchEvent = { request: Request; respondWith: (answer: Promise<Response>) => void };
/** The worker's answer; null when it leaves the request to others. */
function answer(request: Request): Promise<Response> | null {
  let listener: ((event: FetchEvent) => void) | undefined;
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (_: 'fetch', added: typeof listener) => (listener = added),
  };
  runInNewContext(SOURCE, {
    ...{ self, indexedDB: idb, Response, URL, URLSearchParams, Blob, console, crypto },
    AbortController,
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (id: NodeJS.Timeout) => clearTimeout(id),
    Error,
  });
  let given: Promise<Response> | null = null;
  listener!({ request, respondWith: (answered) => void (given = answered) });
  return given;
}
type Parts = [name: string, value: string | File][];
const post = (parts: Parts, path = '/add/share', origin = ORIGIN) => {
  const body = new FormData();
  for (const [name, value] of parts) body.append(name, value);
  return new Request(origin + path, { method: 'POST', body });
};
const picture = (size = 4, type = 'image/png', name = 'a.png') =>
  new File([new Uint8Array(size).fill(7)], name, { type });
/** Where the reader is sent. */
async function sentTo(request: Request): Promise<URL> {
  const response = (await answer(request))!;
  expect(response.status).toBe(303);
  const url = new URL(response.headers.get('Location')!);
  expect(url.origin).toBe(ORIGIN);
  return url;
}
const stored = () =>
  idb.records('bookshelf-temp', 'shared') as { token: string; receivedAt: number; blob: Blob }[];

describe('a shared picture', () => {
  it('is stored before the reader is sent to the question', async () => {
    const url = await sentTo(post([['files', picture()]]));
    expect(url.pathname).toBe('/add/share-cover');
    const [{ token, receivedAt, blob }] = stored() as [ReturnType<typeof stored>[0]];
    expect(url.search).toBe(`?token=${token}`);
    expect(Math.abs(Date.now() - receivedAt)).toBeLessThan(5000);
    expect(blob.type).toBe('image/png');
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([7, 7, 7, 7]);
  });

  it('is found by the app under its token, once for each share', async () => {
    const tokens = [
      (await sentTo(post([['files', picture(1)]]))).searchParams.get('token')!,
      (await sentTo(post([['files', picture(2)]]))).searchParams.get('token')!,
    ];
    const { readPicture } = await import('../../src/resources/shared-pictures');
    const found = await Promise.all(tokens.map((token) => readPicture(token)));
    expect(found.map((blob) => blob?.size)).toEqual([1, 2]);
  });

  it('is the first picture among the files, and goes before the words', async () => {
    const url = await sentTo(
      post([
        ['title', 'A Garden'],
        ['files', picture(3, 'application/pdf', 'a.pdf')],
        ['files', picture(0)],
        ['files', picture(5, 'image/webp')],
        ['files', picture(6)],
      ]),
    );
    expect(url.pathname).toBe('/add/share-cover');
    expect(stored().map(({ blob }) => [blob.size, blob.type])).toEqual([[5, 'image/webp']]);
  });

  it('may have 15 MB, and not a byte more', async () => {
    expect((await sentTo(post([['files', picture(15 * MB)]]))).search).toMatch(/^\?token=/);
    expect((await sentTo(post([['files', picture(15 * MB + 1)]]))).search).toBe('?error=size');
    expect(stored()).toHaveLength(1);
  });

  it('that cannot be stored is said to be so', async () => {
    const error = vi.spyOn(console, 'error').mockReturnValue();
    const failed = '/add/share-cover?error=storage';
    const share = async () => {
      const { pathname, search } = await sentTo(post([['files', picture()]]));
      return pathname + search;
    };
    idb.isFull = true;
    expect(await share()).toBe(failed);
    idb.isFull = false;
    // The app has another layout by now.
    idb.databases.get('bookshelf-temp')!.version = 2;
    expect(await share()).toBe(failed);
    expect(error).toHaveBeenCalledTimes(2);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    idb.isDead = true;
    const waiting = share();
    await vi.waitUntil(() => idb.waiting.length > 0);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await waiting).toBe(failed);
  });

  it.each(['open', 'write'] as const)(
    'in time is not written later, when the storage goes on: %s',
    async (step) => {
      vi.spyOn(console, 'error').mockReturnValue();
      // Only the handler's own limits: what the storage waits for goes on.
      const limits = vi.spyOn(globalThis, 'setTimeout');
      if (step === 'open') idb.isDead = true;
      else idb.isStuck = true;
      const waiting = sentTo(post([['files', picture()]]));
      await vi.waitUntil(() => idb.waiting.length > 0);
      const late = limits.mock.calls.find((call) => call[1] === 20_000)![0];
      late();
      expect((await waiting).search).toBe('?error=storage');
      idb.goOn();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(stored()).toEqual([]);
      expect(idb.databases.get('bookshelf-temp')!.connections.size).toBe(0);
    },
  );

  it('in a body that cannot be read does not leave the reader without an answer', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    const request = new Request(`${ORIGIN}/add/share`, { method: 'POST', body: 'no form' });
    expect((await sentTo(request)).search).toBe('?error=storage');
  });
});

describe('what is sent', () => {
  /** A multipart body in pieces; it stops after the last one, or stays open. */
  function sending(pieces: (string | Uint8Array)[], { ends = true, length = '' } = {}) {
    const cancelled = vi.fn();
    let given = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          const piece = pieces[given++];
          if (piece !== undefined)
            controller.enqueue(typeof piece === 'string' ? new TextEncoder().encode(piece) : piece);
          else if (ends) controller.close();
          else return new Promise(() => undefined);
          return undefined;
        },
        cancel: cancelled,
      },
      { highWaterMark: 0 },
    );
    const headers: Record<string, string> = { 'Content-Type': 'multipart/form-data; boundary=x' };
    if (length) headers['Content-Length'] = length;
    const init = { method: 'POST', body, headers, duplex: 'half' };
    return { request: new Request(`${ORIGIN}/add/share`, init), cancelled, given: () => given };
  }
  const part = (name: string, type = '') =>
    `--x\r\nContent-Disposition: form-data; name="${name}"` +
    (type ? `; filename="a"\r\nContent-Type: ${type}` : '') +
    '\r\n\r\n';
  const PICTURE = [part('files', 'image/png'), new Uint8Array(4).fill(7), '\r\n'];

  it('is read piece by piece, with no length or a wrong one', async () => {
    for (const length of ['', '1', '999999999999']) {
      const { request } = sending([...PICTURE, '--x--\r\n'], { length });
      expect((await sentTo(request)).search).toMatch(/^\?token=/);
    }
    expect(stored().map(({ blob }) => blob.size)).toEqual([4, 4, 4]);
  });

  it.each([
    ['a file that is no picture', part('files', 'application/pdf')],
    ['a field that nobody asked for', part('other')],
  ])('is not read beyond 64 MB, also in %s', async (_name, head) => {
    const chunk = new Uint8Array(MB).fill(97);
    const pieces = [...PICTURE, head, ...Array<Uint8Array>(200).fill(chunk), '\r\n--x--\r\n'];
    const { request, cancelled, given } = sending(pieces, { length: '100' });
    expect((await sentTo(request)).search).toBe('?error=size');
    expect(cancelled).toHaveBeenCalledOnce();
    expect(given()).toBeLessThan(70);
    expect(stored()).toEqual([]);
  });

  it('may be several pictures of 40 MB together', async () => {
    const large = picture(13 * MB);
    const request = post([
      ['files', large],
      ['files', large],
      ['files', large],
    ]);
    expect((await sentTo(request)).search).toMatch(/^\?token=/);
    expect(stored()).toHaveLength(1);
  });

  it('and stops coming is waited for a minute', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { request, cancelled } = sending(PICTURE, { ends: false });
    const answered = vi.fn();
    const waiting = sentTo(request).finally(answered);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(answered).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect((await waiting).search).toBe('?error=storage');
    expect(cancelled).toHaveBeenCalledOnce();
    expect(stored()).toEqual([]);
  });

  it('is limited as well where the browser does not give the stream', async () => {
    const noStream = (request: Request) =>
      Object.defineProperty(request, 'body', { value: undefined });
    expect((await sentTo(noStream(post([['files', picture()]])))).search).toMatch(/^\?token=/);
    const pdf = picture(64 * MB, 'application/pdf');
    expect((await sentTo(noStream(post([['files', pdf]])))).search).toBe('?error=size');
  });
});

describe('shared words', () => {
  it('go to the search as they do by GET', async () => {
    const parts = {
      title: 'A Garden & more',
      text: 'ISBN 978-0-306-40615-7',
      url: 'https://shop.example/x?y=1#z',
    };
    const url = await sentTo(post(Object.entries(parts)));
    expect(url.pathname).toBe('/add/share');
    expect(Object.fromEntries(url.searchParams)).toEqual(parts);
    expect(sharedSearch(url.searchParams)?.q).toBe('9780306406157');
    expect(idb.databases.size).toBe(0);
  });

  it('have 2,000 characters each, and nothing else comes along', async () => {
    const url = await sentTo(
      post([
        ['title', 'ä'.repeat(3000)],
        ['text', 'b'.repeat(2000)],
        ['url', ''],
        ['other', 'c'],
      ]),
    );
    const lengths = [...url.searchParams].map(([name, value]) => [name, value.length]);
    expect(lengths).toEqual([
      ['title', 2000],
      ['text', 2000],
    ]);
  });
});

it('leaves every other request alone', () => {
  const others = [
    new Request(`${ORIGIN}/add/share?title=A`),
    post([['title', 'A']], '/add/share-cover'),
    post([['title', 'A']], '/add/share/more'),
    post([['title', 'A']], '/'),
    post([['title', 'A']], '/add/share', 'https://elsewhere.example'),
    new Request(`${ORIGIN}/add/share`, { method: 'PUT', body: 'a' }),
  ];
  for (const request of others) expect(answer(request), request.url).toBeNull();
});

describe('the database that worker and page share', () => {
  const fromThePage = async () => {
    const { asked, inTempStore } = await import('../../src/resources/temp-store');
    return inTempStore('shared', 'readonly', (store) => asked(store.getAll()));
  };

  it('is the same, whoever makes it', async () => {
    await sentTo(post([['files', picture()]]));
    const { layout } = idb;
    idb = new MemoryIndexedDB();
    vi.stubGlobal('indexedDB', idb);
    await fromThePage();
    expect(layout).toEqual(idb.layout);
    expect(layout).toHaveLength(1);
  });

  it('can be made anew by the one while the other has it open', async () => {
    // The page is of an older version than the worker, and the other way round.
    await fromThePage();
    const database = idb.databases.get('bookshelf-temp')!;
    expect(database.connections.size).toBe(1);
    database.version = 0;
    expect((await sentTo(post([['files', picture()]]))).search).toMatch(/^\?token=/);
    expect(database.connections.size).toBe(0); // the worker keeps nothing open
    database.version = 0;
    await expect(fromThePage()).resolves.toHaveLength(1);
  });
});

describe('in the build', () => {
  it('has a name that changes with its content, where the browser may keep it for good', () => {
    const { file } = shareTarget();
    expect(file).toMatch(/^assets\/share-target-[0-9a-f]{12}\.js$/);
  });

  it('without a worker, the host leads the reader into the app', () => {
    // Cloudflare Pages looks at this file before it refuses a POST.
    const rules = readFileSync('public/_redirects', 'utf8').match(/^[^#\n].*$/gm);
    // Its first page has to be one that the versions before know (e2e/phase-11/share-picture.spec.ts).
    expect(rules).toEqual(['/add/share /add/search#shared 303']);
    const paths = appRoutes[0]!.children![0]!.children!.map(({ path }) => path);
    expect(paths).toEqual(expect.arrayContaining(['add/share', 'add/search', 'add/share-cover']));
  });
});

// The covers online: server/covers-api.ts with the rules of the Durable Objects on a real SQLite.
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { answer, type Env } from '../../server/api';
import { digestOf, readBundle, writeBundle, type Cover } from '../../server/cover-bundle';
import {
  COVER_ROW_BYTES,
  MAX_BUNDLE_COVERS,
  MAX_COVER_ACCOUNTS,
  MAX_COVER_BYTES,
  MAX_COVER_CLEARS_PER_DAY,
  MAX_COVER_LISTS_PER_DAY,
  MAX_COVER_REQUESTS_PER_DAY,
  MAX_COVERS,
  MAX_COVERS_BYTES,
  MAX_COVERS_SENT_PER_DAY,
  type CoverOutcome,
  type CoverRow,
  type CoversRoom,
} from '../../server/sync-protocol';
import { DirectoryCore } from '../../sync-worker/directory-core';
import { NodeLibrary } from './node-library';
import { nodeSql } from './node-sql';

const SITE = 'https://books.example';
const DAY = 86_400_000;
let now: number;
let directory: DirectoryCore;
let libraries: Map<string, { db: DatabaseSync; library: NodeLibrary }>;
/** Which objects were asked for anything. */
let objects: string[];
let env: Env;

beforeEach(() => {
  now = Date.UTC(2026, 11, 30, 12);
  directory = new DirectoryCore(nodeSql().sql, () => now);
  libraries = new Map();
  objects = [];
  const noted = <T extends object>(name: string, object: T) =>
    new Proxy(object, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key);
        if (typeof value !== 'function') return value;
        objects.push(`${name} ${String(key)}`);
        return (value as (...args: unknown[]) => unknown).bind(target);
      },
    });
  env = {
    DIRECTORY: { getByName: () => noted('directory', directory) },
    LIBRARY: { getByName: (name) => noted('library', of(name).library) },
    SITE_ORIGIN: SITE,
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    SIGN_IN: 'everyone',
  };
});

function of(accountId: string) {
  const known = libraries.get(accountId);
  if (known) return known;
  const { db, sql } = nodeSql();
  const made = { db, library: new NodeLibrary(sql, () => now) };
  libraries.set(accountId, made);
  return made;
}

interface Answer {
  status: number;
  error?: string;
  what?: string;
  epoch: number;
  coversRev: number;
  room: CoversRoom;
  covers: CoverOutcome[];
}

const hash = (text: string) => digestOf(new TextEncoder().encode(text));
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const picture = (text: string) => new TextEncoder().encode(text);
const cover = async (n: number, bytes: string | Uint8Array<ArrayBuffer>, rev = 0) => {
  const of = typeof bytes === 'string' ? picture(bytes) : bytes;
  return { uuid: uuid(n), rev, digest: await digestOf(of), size: of.byteLength, bytes: of };
};

/** A device of somebody, with the epoch and the list it believes in. */
class Device {
  accountId = '';
  id = 'never-joined';
  epoch = 1;
  listRev = 0;
  readonly token: string;

  constructor(
    readonly who: string,
    name = 'laptop',
  ) {
    this.token = `token-${who}-${name}`.padEnd(43, '-');
  }

  async signIn() {
    const signedIn = directory.signIn(this.who, await hash(this.token), 200);
    if (signedIn !== 'full') this.accountId = signedIn.accountId;
    return this;
  }

  join() {
    const joined = of(this.accountId).library.join();
    if (typeof joined !== 'string') this.id = joined.device;
    return this;
  }

  ask(method: string, path: string, headers: Record<string, string> = {}, body?: BodyInit) {
    return answer(
      new Request(`${SITE}/api/sync/${path}`, {
        method,
        headers: {
          Cookie: `__Host-bookshelf-session=${this.token}`,
          'X-Bookshelf-Account': this.accountId,
          'X-Bookshelf-Device': this.id,
          'X-Bookshelf-Covers-Epoch': String(this.epoch),
          ...(method === 'GET' ? {} : { Origin: SITE }),
          ...headers,
        },
        ...(body === undefined ? {} : { body }),
      }),
      env,
    );
  }

  async list() {
    const response = await this.ask('GET', 'covers');
    const body = (await response.json()) as Omit<Answer, 'covers'> & { covers: CoverRow[] };
    if (response.status === 200) this.listRev = body.coversRev;
    return { ...body, status: response.status };
  }

  sendBytes(bytes: Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) {
    const more = {
      'Content-Type': 'application/octet-stream',
      'X-Bookshelf-Covers-Rev': String(this.listRev),
    };
    return this.ask('PUT', 'covers', { ...more, ...headers }, bytes);
  }

  async send(...covers: Cover[]): Promise<Answer> {
    const response = await this.sendBytes(writeBundle(covers));
    const body = (await response.json()) as Answer;
    // As the rule at `CoversPut` says: what it had, and what became of its own.
    if (response.status === 200) this.listRev = body.coversRev;
    return { ...body, status: response.status };
  }

  /** `id`: another press of the button has another one. */
  async clear(id: string) {
    const response = await this.ask('POST', 'covers/clear', { 'X-Bookshelf-Op': id });
    return { ...((await response.json()) as Answer), status: response.status };
  }

  /** What became of each. */
  async results(...covers: Cover[]) {
    return (await this.send(...covers)).covers.map(({ result }) => result);
  }

  askFor(uuids: unknown) {
    const type = { 'Content-Type': 'application/json' };
    return this.ask('POST', 'covers/fetch', type, JSON.stringify({ uuids }));
  }

  /** The pictures online, by the number of their book. */
  async fetch(...books: number[]) {
    const response = await this.askFor(books.map(uuid));
    if (response.status !== 200) return response.status;
    const covers = readBundle(new Uint8Array(await response.arrayBuffer()));
    return covers!.map(({ bytes }) => new TextDecoder().decode(bytes));
  }
}
const device = async (who: string, name?: string) => (await new Device(who, name).signIn()).join();

describe('sending and fetching', () => {
  test('what one device sends the other one lists and fetches', async () => {
    const [a, b] = [await device('ann'), await device('ann', 'phone')];
    const [one, two] = [await cover(1, 'one'), await cover(2, 'two!')];
    const sent = await a.send(one, two);
    const room = { bytes: 7 + 2 * COVER_ROW_BYTES, count: 2 };
    expect(sent).toMatchObject({ status: 200, epoch: 1, coversRev: 2, room });
    expect(sent.covers).toEqual([
      { uuid: uuid(1), result: 'taken', online: { rev: 1, digest: one.digest, size: 3 } },
      { uuid: uuid(2), result: 'taken', online: { rev: 2, digest: two.digest, size: 4 } },
    ]);
    expect(await b.list()).toEqual({
      status: 200,
      accountId: b.accountId,
      epoch: 1,
      coversRev: 2,
      room,
      covers: [
        { uuid: uuid(1), rev: 1, digest: one.digest, size: 3 },
        { uuid: uuid(2), rev: 2, digest: two.digest, size: 4 },
      ],
    });
    const response = await b.askFor([uuid(2), uuid(9), uuid(1)]);
    expect(response.headers.get('X-Bookshelf-Account')).toBe(b.accountId);
    expect(response.headers.get('X-Bookshelf-Covers-Epoch')).toBe('1');
    expect(response.headers.get('X-Bookshelf-Covers-Rev')).toBe('2');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(readBundle(new Uint8Array(await response.arrayBuffer()))).toEqual([
      { ...two, rev: 2 },
      { ...one, rev: 1 },
    ]);
  });

  test('head says where the covers are, and nothing else changes for an older app', async () => {
    const a = await device('ann');
    const head = async () => (await (await a.ask('GET', 'head')).json()) as unknown;
    const before = { number: 0, generation: 0, schema: 0, known: true };
    expect(await head()).toEqual({ ...before, covers: true, epoch: 1, coversRev: 0 });
    await a.send(await cover(1, 'one'));
    expect(await head()).toEqual({ ...before, covers: true, epoch: 1, coversRev: 1 });
    expect(await (await a.ask('GET', 'copies')).json()).toEqual({ copies: [] });
    expect(Object.keys((await (await a.ask('POST', 'join')).json()) as object)).toEqual([
      'number',
      'generation',
      'schema',
      'device',
    ]);
  });

  test('two devices replace the same picture: the second reads what is there now', async () => {
    const [a, b] = [await device('ann'), await device('ann', 'phone')];
    await a.send(await cover(1, 'old'));
    await b.list();
    const [mine, yours] = [await cover(1, 'of a', 1), await cover(1, 'of b', 1)];
    expect(await a.results(mine)).toEqual(['taken']);
    const late = { status: 409, error: 'old-list', epoch: 1, coversRev: 2 };
    expect(await b.send(yours)).toEqual(late);
    expect(await b.fetch(1)).toEqual(['of a']);
    // The new list, but what was meant for the old picture.
    expect((await b.list()).covers[0]).toMatchObject({ rev: 2, digest: mine.digest });
    expect((await b.send(yours)).covers).toEqual([
      { uuid: uuid(1), result: 'moved', online: { rev: 2, digest: mine.digest, size: 4 } },
    ]);
    // Knowing it, the reader may choose the other one.
    expect(await b.results({ ...yours, rev: 2 })).toEqual(['taken']);
    expect(await a.fetch(1)).toEqual(['of b']);
  });

  test('a lost answer: the same request again changes nothing, the list tells', async () => {
    const a = await device('ann');
    const first = await cover(1, 'one');
    const request = writeBundle([first]);
    expect((await a.sendBytes(request)).status).toBe(200);
    const again = await a.sendBytes(request);
    expect(await again.json()).toEqual({ error: 'old-list', epoch: 1, coversRev: 1 });
    expect((await a.list()).covers).toEqual([
      { uuid: uuid(1), rev: 1, digest: first.digest, size: 3 },
    ]);
    expect(await a.results(await cover(1, 'newer', 1))).toEqual(['taken']);
    const old = { 'X-Bookshelf-Covers-Rev': '0' };
    expect((await a.sendBytes(request, old)).status).toBe(409);
    expect(await a.fetch(1)).toEqual(['newer']);
  });

  test('a device goes on with the number of its answer, and never misses what another did', async () => {
    const [a, b] = [await device('ann'), await device('ann', 'phone')];
    await a.list();
    await b.send(await cover(2, 'of b'));
    // Were it taken, A would go on with a number that hides the cover of B.
    expect(await a.send(await cover(1, 'of a'))).toMatchObject({ error: 'old-list' });
    expect((await a.list()).covers).toHaveLength(1);
    expect(await a.results(await cover(1, 'of a'))).toEqual(['taken']);
    expect(await a.results(await cover(3, 'of a'))).toEqual(['taken']);
    expect(a.listRev).toBe((await a.list()).coversRev);
    a.listRev = 99;
    expect(await a.send(await cover(4, 'of a'))).toMatchObject({ error: 'old-list' });
  });

  test('a new cover only where there is none, and none is replaced that is not there', async () => {
    const a = await device('ann');
    await a.send(await cover(1, 'one'));
    expect((await a.send(await cover(1, 'other'), await cover(4, 'four', 3))).covers).toMatchObject(
      [
        { result: 'moved', online: { rev: 1 } },
        { uuid: uuid(4), result: 'moved', online: null },
      ],
    );
    expect(await a.fetch(1, 4)).toEqual(['one']);
  });

  test('refused altogether, it is not compared again when there is room, nor after midnight', async () => {
    const a = await device('ann');
    await a.send(await cover(2, 'x'.repeat(100)));
    const { db } = of(a.accountId);
    const set = (what: string, value: number) =>
      db.prepare(`UPDATE covers_state SET ${what} = ?`).run(value);
    for (const [what, value, result] of [
      ['bytes', MAX_COVERS_BYTES, 'full'],
      ['sent', MAX_COVERS_SENT_PER_DAY, 'limit'],
    ] as const) {
      const request = writeBundle([await cover(1, 'old picture')]);
      const listRev = { 'X-Bookshelf-Covers-Rev': String(a.listRev) };
      set(what, value);
      const answer = (await (await a.sendBytes(request)).json()) as Answer;
      expect(answer).toMatchObject({ coversRev: a.listRev + 1, covers: [{ result }] });
      set(what, 0);
      now += DAY;
      const late = await a.sendBytes(request, listRev);
      expect(await late.json()).toMatchObject({ error: 'old-list' });
      expect(await a.fetch(1)).toEqual([]);
      await a.list();
    }
  });

  test('refused for the requests of the day, it is not taken after midnight either', async () => {
    const a = await device('ann');
    await a.send(await cover(1, 'one'));
    const { db } = of(a.accountId);
    db.prepare('UPDATE covers_state SET requests = ?').run(MAX_COVER_REQUESTS_PER_DAY);
    const request = writeBundle([await cover(2, 'removed here meanwhile')]);
    const listRev = { 'X-Bookshelf-Covers-Rev': String(a.listRev) };
    const kept = () => db.prepare('SELECT * FROM covers_state').get()!;
    const limit = { error: 'covers-limit', what: 'requests' };
    expect(await (await a.sendBytes(request, listRev)).json()).toEqual(limit);
    expect(kept().rev).toBe(1);
    // Again, with an old epoch, with another list: refused without writing anything.
    const writes = () => db.prepare('SELECT total_changes() AS n').get()!.n;
    const before = writes();
    expect(await (await a.sendBytes(request, listRev)).json()).toEqual(limit);
    const newest = { 'X-Bookshelf-Covers-Rev': '2', 'X-Bookshelf-Covers-Epoch': '7' };
    expect(await (await a.sendBytes(request, newest)).json()).toEqual(limit);
    expect(writes()).toBe(before);
    for (let list = 1; list < 50; list++) {
      const next = { 'X-Bookshelf-Covers-Rev': String(list) };
      expect(await (await a.sendBytes(request, next)).json()).toEqual(limit);
    }
    expect(writes()).toBe(before);
    now += DAY;
    const late = await a.sendBytes(request, listRev);
    expect(await late.json()).toEqual({ error: 'old-list', epoch: 1, coversRev: 2 });
    // Once: the day after that nothing has changed.
    now += DAY;
    await a.list();
    expect(a.listRev).toBe(2);
    expect(await a.fetch(1, 2)).toEqual(['one']);
  });

  test('room that a cover frees is there for the next bundle, whatever their order', async () => {
    const a = await device('ann');
    await a.send(await cover(2, 'x'.repeat(5000)));
    of(a.accountId).db.prepare('UPDATE covers_state SET bytes = ?').run(MAX_COVERS_BYTES);
    const [bigger, smaller] = [await cover(1, 'new'), await cover(2, 'y', 1)];
    expect(await a.results(smaller, bigger)).toEqual(['taken', 'full']);
    expect(await a.results(bigger)).toEqual(['taken']);
  });

  test('fetching stops before 3 MB; what is first always comes', async () => {
    const a = await device('ann');
    const big = (n: number) => cover(n, new Uint8Array(900_000).fill(n));
    for (const n of [1, 2, 3, 4]) await a.send(await big(n));
    const read = async (...books: number[]) => {
      const response = await a.askFor(books.map(uuid));
      const covers = readBundle(new Uint8Array(await response.arrayBuffer()));
      return covers!.map((each) => each.bytes[0]);
    };
    expect(await read(4, 3, 2, 1)).toEqual([4, 3, 2]);
    expect(await read(1)).toEqual([1]);
    expect(await read(9)).toEqual([]);
  });
});

describe('what is damaged or wrong', () => {
  test('a picture that is not the one its digest names: nothing of the bundle is taken', async () => {
    const a = await device('ann');
    const [good, bad] = [await cover(1, 'good'), await cover(2, 'bad')];
    const damaged = { ...bad, bytes: picture('bat') };
    expect(await a.send(good, damaged)).toMatchObject({ status: 400, error: 'digest' });
    expect(await a.list()).toMatchObject({ coversRev: 0, covers: [] });
  });

  test('a damaged bundle is refused before the library is asked', async () => {
    const a = await device('ann');
    const whole = writeBundle([await cover(1, 'one'), await cover(2, 'two')]);
    const longer = new Uint8Array(whole.length + 1);
    longer.set(whole);
    for (const bytes of [whole.slice(0, -1), longer, new Uint8Array(), writeBundle([])]) {
      const response = await a.sendBytes(bytes);
      expect([response.status, await response.json()]).toEqual([400, { error: 'bundle' }]);
    }
    expect(objects).not.toContain('library putCovers');
  });

  test('what cannot be right is refused before anybody is asked, also whose session it is', async () => {
    const a = await device('ann');
    const bundle = writeBundle([await cover(1, 'one')]);
    const put = (headers: Record<string, string>) => a.sendBytes(bundle, headers);
    const refusals = [
      [404, await a.ask('GET', 'covers/other')],
      [404, await a.ask('DELETE', 'covers')],
      [404, await a.ask('GET', 'covers/fetch')],
      [403, await put({ Origin: 'https://evil.example' })],
      [403, await a.ask('POST', 'covers/clear', { Origin: '' })],
      [400, await put({ 'X-Bookshelf-Account': 'x' })],
      [400, await put({ 'X-Bookshelf-Device': '' })],
      [400, await put({ 'X-Bookshelf-Covers-Epoch': 'one' })],
      [400, await put({ 'X-Bookshelf-Covers-Rev': '' })],
      [400, await a.ask('POST', 'covers/clear')],
      [415, await put({ 'Content-Type': 'text/plain' })],
      [413, await put({ 'Content-Length': '4000000' })],
      // A session as nobody ever got one.
      [401, await put({ Cookie: '__Host-bookshelf-session=guessed' })],
    ] as const;
    expect(refusals.map(([, { status }]) => status)).toEqual(refusals.map(([status]) => status));
    expect(objects).toEqual([]);
  });

  test('more than is allowed is read no further, whatever its length is said to be', async () => {
    const a = await device('ann');
    const response = await a.sendBytes(new Uint8Array(3_100_000));
    expect([response.status, await response.json()]).toEqual([413, { error: 'too-big' }]);
    for (const uuids of [[], ['x'], [uuid(1), uuid(1)], null, 'x'.repeat(3000)]) {
      const { status } = await a.askFor(uuids);
      expect(status).toBe(typeof uuids === 'string' ? 413 : 400);
    }
    const many = Array.from({ length: MAX_BUNDLE_COVERS + 1 }, (_, i) => uuid(i));
    expect((await a.askFor(many)).status).toBe(400);
    expect(objects).not.toContain('library fetchCovers');
  });
});

describe('whose covers', () => {
  test('nobody gets to those of another account', async () => {
    const [ann, bob] = [await device('ann'), await device('bob')];
    await ann.send(await cover(1, 'private'));
    expect((await bob.list()).covers).toEqual([]);
    expect(await bob.fetch(1)).toEqual([]);
    bob.accountId = ann.accountId;
    expect(await bob.list()).toMatchObject({ status: 409, error: 'another-account' });
    expect(await bob.fetch(1)).toBe(409);
    expect((await new Device('eve').ask('GET', 'covers')).status).toBe(400);
    const eve = Object.assign(new Device('eve'), { accountId: ann.accountId });
    expect((await eve.list()).status).toBe(401);
  });

  test('the 41st account: no covers, nor is its library asked; its books go on', async () => {
    for (let i = 0; i < MAX_COVER_ACCOUNTS; i++) await device(`person ${i}`);
    const late = await device('late');
    objects = [];
    for (const response of [
      await late.ask('GET', 'covers'),
      await late.sendBytes(writeBundle([await cover(1, 'one')])),
      await late.askFor([uuid(1)]),
      await late.ask('POST', 'covers/clear', { 'X-Bookshelf-Op': 'operation-1' }),
    ])
      expect([response.status, await response.json()]).toEqual([403, { error: 'no-covers' }]);
    expect(new Set(objects)).toEqual(new Set(['directory session']));
    const head = await late.ask('GET', 'head');
    expect(await head.json()).toMatchObject({ number: 0, covers: false });
  });

  test('a device that never joined, or was retired, sends and deletes nothing', async () => {
    const [a, old] = [await device('ann'), await device('ann', 'old')];
    await a.send(await cover(1, 'one'));
    await old.list();
    of(a.accountId).db.prepare('DELETE FROM devices WHERE id = ?').run(old.id);
    const digest = vi.spyOn(crypto.subtle, 'digest');
    const request = writeBundle([await cover(1, 'late', 1)]);
    const unknown = { status: 409, error: 'unknown-device' };
    digest.mockClear();
    const sent = await old.sendBytes(request);
    expect({ status: sent.status, ...((await sent.json()) as object) }).toEqual(unknown);
    // One, of its session: nor is anything computed for it.
    expect(digest).toHaveBeenCalledTimes(1);
    digest.mockRestore();
    expect(await old.clear('operation-1')).toEqual(unknown);
    expect(await a.fetch(1)).toEqual(['one']);
    // Retired while its digests are being computed.
    const { db, library } = of(a.accountId);
    old.join();
    const put = { device: old.id, epoch: 1, listRev: 1 };
    const during = library.putCovers(put, request.buffer);
    db.prepare('DELETE FROM devices WHERE id = ?').run(old.id);
    expect(await during).toEqual({ result: 'unknown-device' });
    expect(await old.join().results(await cover(1, 'now', 1))).toEqual(['taken']);
  });

  test('the account is closed while covers are on their way: nothing comes back', async () => {
    const a = await device('ann');
    await a.send(await cover(1, 'one'));
    const { db, library } = of(a.accountId);
    const bundle = writeBundle([await cover(2, 'two')]).buffer;
    // It has arrived, and its digests are being computed.
    const put = { device: a.id, epoch: 1, listRev: 1 };
    const late = library.putCovers(put, bundle);
    library.close();
    expect(await late).toEqual({ result: 'closed' });
    expect(library.covers(1)).toEqual({ result: 'closed' });
    expect(library.fetchCovers(1, [uuid(1)])).toEqual({ result: 'closed' });
    // Also when the object starts anew.
    const again = new NodeLibrary(nodeSql(db).sql, () => now);
    expect(await again.putCovers(put, bundle)).toEqual({ result: 'closed' });
    expect(db.prepare('SELECT COUNT(*) AS n FROM covers').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT * FROM covers_state').all()).toEqual([]);
    expect((await a.list()).status).toBe(401);
  });
});

describe('deleting the covers online', () => {
  test('they are gone at once for every device, and one that sends late brings none back', async () => {
    const [a, b] = [await device('ann'), await device('ann', 'phone')];
    await a.send(await cover(1, 'one'), await cover(2, 'two'));
    await b.list();
    const { library } = of(a.accountId);
    // Its digests are being computed as the reader deletes.
    const bundle = writeBundle([await cover(3, 'three')]).buffer;
    const during = library.putCovers({ device: b.id, epoch: 1, listRev: 2 }, bundle);
    expect(library.clearCovers(a.id, 1, 'operation-1')).toEqual({ result: 'ok', epoch: 2 });
    expect(await during).toEqual({ result: 'old-epoch', epoch: 2, coversRev: 3 });

    const old = { status: 409, error: 'old-epoch', epoch: 2, coversRev: 3 };
    // Late: a new cover, one that is replaced, a list, pictures.
    expect(await b.send(await cover(4, 'four'))).toMatchObject(old);
    expect(await b.send(await cover(1, 'other', 1))).toMatchObject(old);
    expect(await b.list()).toMatchObject(old);
    expect(await b.fetch(1)).toBe(409);
    expect(await (await b.ask('GET', 'head')).json()).toMatchObject({ epoch: 2, coversRev: 3 });

    // Who agrees to the new epoch finds nothing.
    b.epoch = 2;
    expect(await b.fetch(1, 2)).toEqual([]);
    expect(await b.list()).toMatchObject({ covers: [], room: { bytes: 0, count: 0 } });
    expect(await b.results(await cover(1, 'other', 1))).toEqual(['moved']);
    expect(await b.results(await cover(1, 'again'))).toEqual(['taken']);
    expect(await b.fetch(1, 2)).toEqual(['again']);
    expect((await b.list()).covers.map(({ rev }) => rev)).toEqual([5]);
  });

  test('a list from before says nothing about what is absent now', async () => {
    const a = await device('ann');
    await a.send(await cover(1, 'one'));
    await a.list();
    await a.clear('operation-1');
    // The new epoch, but the old list.
    a.epoch = 2;
    expect(await a.send(await cover(2, 'two'))).toMatchObject({ status: 409, error: 'old-list' });
    await a.list();
    expect(await a.results(await cover(2, 'two'))).toEqual(['taken']);
  });

  test('asked again after a lost answer: the same answer, and nothing sent since is deleted', async () => {
    const [a, b] = [await device('ann'), await device('ann', 'phone')];
    await a.send(await cover(1, 'one'));
    await a.clear('operation-1');
    b.epoch = 2;
    await b.list();
    await b.send(await cover(2, 'two'));
    expect(await a.clear('operation-1')).toMatchObject({ status: 200, epoch: 2 });
    // Pressed on a page that has not heard of it.
    expect(await a.clear('operation-2')).toMatchObject({ status: 409, error: 'old-epoch' });
    expect(await b.fetch(2)).toEqual(['two']);
  });

  test('whatever is asked next finds a table or a refusal, also when the object starts anew', async () => {
    const a = await device('ann');
    const { db, library } = of(a.accountId);
    const anew = () => new NodeLibrary(nodeSql(db).sql, () => now);
    const bundle = writeBundle([await cover(1, 'one')]).buffer;
    const everything = async (its: NodeLibrary, epoch: number) => [
      its.covers(epoch).result,
      its.fetchCovers(epoch, [uuid(1)]).result,
      (await its.putCovers({ device: a.id, epoch, listRev: 2 * (epoch - 1) }, bundle)).result,
    ];
    expect(await everything(library, 1)).toEqual(['ok', 'ok', 'ok']);
    library.clearCovers(a.id, 1, 'operation-1');
    expect(await everything(library, 2)).toEqual(['ok', 'ok', 'ok']);
    library.clearCovers(a.id, 2, 'operation-2');
    const next = anew();
    expect(next.covers(3)).toMatchObject({ result: 'ok', coversRev: 4, covers: [] });
    expect(await everything(next, 3)).toEqual(['ok', 'ok', 'ok']);
    next.close();
    for (const its of [next, anew()]) {
      expect(await everything(its, 3)).toEqual(['closed', 'closed', 'closed']);
      expect(its.clearCovers(a.id, 3, 'operation-3')).toEqual({ result: 'closed' });
      expect(its.head('some-device')).toBe('closed');
      its.close();
    }
    expect(db.prepare('SELECT * FROM covers').all()).toEqual([]);
    expect(db.prepare('SELECT * FROM facts').all()).toEqual([{ name: 'closed', value: 1 }]);
  });

  // As one transaction, which Cloudflare's runtime makes of it too: scripts/try-server.mjs.
  test.each(['clear', 'close'])(
    'an error on the way through (%s): all is as it was',
    async (what) => {
      const a = await device('ann');
      await a.send(await cover(1, 'one'), await cover(2, 'two'));
      const { db } = of(a.accountId);
      const { sql } = nodeSql(db);
      let left = Infinity;
      const breaking = new NodeLibrary((query, ...values) => {
        if (left-- <= 0) throw new Error('out of order');
        return sql(query, ...values);
      });
      const before = await a.list();
      let failures = 0;
      for (; ; failures++) {
        db.exec('BEGIN');
        left = failures;
        try {
          if (what === 'clear') breaking.clearCovers(a.id, 1, 'operation-1');
          else breaking.close();
          break;
        } catch {
          db.exec('ROLLBACK');
          expect(await a.list()).toEqual({ ...before, status: 200 });
          expect(await a.fetch(1, 2)).toEqual(['one', 'two']);
        }
      }
      db.exec('COMMIT');
      // One for each statement, those after the table is gone among them.
      expect(failures).toBeGreaterThanOrEqual(5);
      expect(db.prepare('SELECT * FROM covers').all()).toEqual([]);
    },
  );

  test('it works when the rest of the day is used up, but not without end; tries count', async () => {
    const a = await device('ann');
    await a.send(await cover(1, 'one'));
    const { db } = of(a.accountId);
    const used = [MAX_COVER_LISTS_PER_DAY, MAX_COVER_REQUESTS_PER_DAY, MAX_COVERS_SENT_PER_DAY];
    db.prepare('UPDATE covers_state SET lists = ?, requests = ?, sent = ?').run(...used);
    expect((await a.clear('operation-0')).status).toBe(200);
    for (let i = 1; i < MAX_COVER_CLEARS_PER_DAY; i++)
      expect((await a.clear(`operation-${i}`)).status).toBe(409);
    a.epoch = 2;
    expect(await a.clear('operation-x')).toMatchObject({ status: 429, what: 'clears' });
    // Nor does deleting give any of the day back.
    expect((await a.list()).status).toBe(429);
    expect(await a.fetch(1)).toBe(429);
    now += DAY;
    expect((await a.clear('operation-x')).status).toBe(200);
  });

  test('deleting is no way to send more covers in a day', async () => {
    const a = await device('ann');
    await a.send(await cover(1, 'one'));
    const { db } = of(a.accountId);
    db.prepare('UPDATE covers_state SET sent = ?').run(MAX_COVERS_SENT_PER_DAY - 1);
    await a.clear('operation-1');
    a.epoch = 2;
    await a.list();
    expect(await a.results(await cover(1, 'one'), await cover(2, 'two'))).toEqual([
      'taken',
      'limit',
    ]);
    expect(await a.results(await cover(2, 'two'))).toEqual(['limit']);
  });
});

describe('limits', () => {
  /** As if so much were there already. */
  const fill = (a: Device, bytes: number, count: number) =>
    of(a.accountId).db.prepare('UPDATE covers_state SET bytes = ?, count = ?').run(bytes, count);

  test('a day: lists, other requests, covers; what is refused counts; books go on', async () => {
    const a = await device('ann');
    for (let i = 0; i < MAX_COVER_LISTS_PER_DAY; i++) {
      a.epoch = i % 2 === 0 ? 1 : 7;
      expect((await a.list()).status).toBe(i % 2 === 0 ? 200 : 409);
    }
    const limit = (what: string) => ({ status: 429, error: 'covers-limit', what });
    a.epoch = 1;
    expect(await a.list()).toMatchObject(limit('lists'));
    const one = await cover(1, 'one');
    const damaged = { ...one, bytes: picture('owe') };
    await a.send(one);
    for (let i = 1; i < MAX_COVER_REQUESTS_PER_DAY; i++)
      if (i % 2 === 0) expect((await a.send(damaged)).status).toBe(400);
      else expect(await a.fetch(1)).toEqual(['one']);
    const request = writeBundle([one]);
    const digest = vi.spyOn(crypto.subtle, 'digest');
    expect(await (await a.sendBytes(request)).json()).toEqual({
      error: 'covers-limit',
      what: 'requests',
    });
    // One, of its session: 3 MB are not computed again and again for who has used up the day.
    expect(digest).toHaveBeenCalledTimes(1);
    digest.mockRestore();
    expect(await a.fetch(1)).toBe(429);
    expect((await a.ask('POST', 'join')).status).toBe(200);
    now += DAY;
    expect((await a.list()).status).toBe(200);
    expect(await a.fetch(1)).toEqual(['one']);
  });

  test('a day: so many covers, tried ones too; the rest of a bundle waits', async () => {
    const a = await device('ann');
    const bundle = (from: number, count: number, rev = 0) =>
      Promise.all(Array.from({ length: count }, (_, i) => cover(from + i, 'x', rev)));
    // Never there, so all of them are refused.
    for (let left = MAX_COVERS_SENT_PER_DAY - 40; left > 0; left -= 40) {
      const tried = await a.results(...(await bundle(0, Math.min(left, 40), 5)));
      expect(new Set(tried)).toEqual(new Set(['moved']));
    }
    await a.send(...(await bundle(0, 38)));
    expect(await a.results(...(await bundle(100, 3)))).toEqual(['taken', 'taken', 'limit']);
    expect(await a.results(...(await bundle(200, 1)))).toEqual(['limit']);
    // What is online can still be had.
    expect(await a.fetch(100, 101, 102)).toEqual(['x', 'x']);
    now += DAY;
    expect(await a.results(...(await bundle(102, 1)))).toEqual(['taken']);
  });

  test('room: a cover that does not fit is refused, a smaller one after it is taken', async () => {
    const a = await device('ann');
    await a.send(await cover(1, 'x'.repeat(100)));
    fill(a, MAX_COVERS_BYTES - COVER_ROW_BYTES - 10, 5);
    expect(await a.results(await cover(2, 'x'.repeat(11)), await cover(3, 'x'.repeat(10)))).toEqual(
      ['full', 'taken'],
    );
    // It is full to the last byte: one may be replaced by one that is no bigger.
    const { room } = await a.list();
    expect(room).toEqual({ bytes: MAX_COVERS_BYTES, count: 6 });
    expect(await a.results(await cover(1, 'y'.repeat(101), 1))).toEqual(['full']);
    expect(await a.results(await cover(1, 'y'.repeat(100), 1))).toEqual(['taken']);
    expect((await a.list()).room).toEqual(room);
    expect(await a.fetch(1, 2)).toEqual(['y'.repeat(100)]);
  });

  test('so many covers of one account, and so big a picture', async () => {
    const a = await device('ann');
    await a.send(await cover(1, 'one'));
    fill(a, 10_000, MAX_COVERS);
    expect(await a.results(await cover(2, 'two'), await cover(1, 'new', 1))).toEqual([
      'full',
      'taken',
    ]);
    fill(a, 10_000, 1);
    expect(await a.results(await cover(3, new Uint8Array(MAX_COVER_BYTES)))).toEqual(['taken']);
    const tooBig = await cover(4, new Uint8Array(MAX_COVER_BYTES + 1));
    expect(() => writeBundle([tooBig])).toThrow();
  });
});

// The library online: server/sync-api.ts with the rules of the Durable Objects on a real SQLite.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { answer, type Env } from '../../server/api';
import {
  MAX_COPY_BYTES,
  MAX_DEVICES,
  MAX_JOINS_PER_DAY,
  MAX_SAVES_BEFORE_AUTO_STOPS,
  MAX_SAVES_PER_DAY,
} from '../../server/sync-protocol';
import { DirectoryCore } from '../../sync-worker/directory-core';
import type { Sql } from '../../sync-worker/sql';
import { NodeLibrary } from './node-library';
import { nodeSql } from './node-sql';

const SITE = 'https://books.example';
const DAY = 86_400_000;
let now: number;
let directory: DirectoryCore;
let libraries: Map<string, NodeLibrary>;
let env: Env;
/** Every statement the libraries were asked. */
let sent: string[];
const noted =
  (sql: Sql): Sql =>
  (query, ...values) => {
    sent.push(query);
    return sql(query, ...values);
  };

beforeEach(() => {
  now = Date.UTC(2026, 11, 29, 12);
  directory = new DirectoryCore(nodeSql().sql, () => now);
  libraries = new Map();
  sent = [];
  env = {
    DIRECTORY: { getByName: () => directory },
    LIBRARY: {
      getByName: (name) => {
        const known = libraries.get(name) ?? new NodeLibrary(noted(nodeSql().sql), () => now);
        libraries.set(name, known);
        return known;
      },
    },
    SITE_ORIGIN: SITE,
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    SIGN_IN: 'everyone',
  };
});

const hash = async (text: string) =>
  Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).toString(
    'base64url',
  );

interface Head {
  number: number;
  generation: number;
  schema: number;
}

/** A device of somebody: signed in, and with what it believes. */
class Device {
  seq = 0;
  head: Head = { number: 0, generation: 0, schema: 0 };
  accountId = '';
  readonly token: string;
  id = 'none-yet';

  constructor(
    readonly who: string,
    name: string,
  ) {
    this.token = `token-${who}-${name}`.padEnd(43, '-');
  }

  async signIn() {
    const answer = directory.signIn(this.who, await hash(this.token), 200);
    if (answer !== 'full') this.accountId = answer.accountId;
    return this;
  }

  async ask(method: string, path: string, headers: Record<string, string> = {}, body?: BodyInit) {
    return answer(
      new Request(`${SITE}/api/sync/${path}`, {
        method,
        headers: {
          Cookie: `__Host-bookshelf-session=${this.token}`,
          'X-Bookshelf-Account': this.accountId,
          'X-Bookshelf-Device': this.id,
          ...(method === 'GET' ? {} : { Origin: SITE }),
          ...headers,
        },
        ...(body === undefined ? {} : { body }),
      }),
      env,
    );
  }

  async join() {
    const { device, ...head } = (await (await this.ask('POST', 'join')).json()) as Head & {
      device: string;
    };
    this.head = head;
    this.id = device;
    return this;
  }

  /** What a save sends; the same object sent twice is the same save. */
  prepare(text: string | Uint8Array<ArrayBuffer>, kind = 'save', schema = 8) {
    const seq = ++this.seq;
    return {
      body: typeof text === 'string' ? new TextEncoder().encode(text) : text,
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Bookshelf-Seq': String(seq),
        'X-Bookshelf-Op': `operation-${this.id}-${seq}`,
        'X-Bookshelf-Kind': kind,
        'X-Bookshelf-Number': String(this.head.number),
        'X-Bookshelf-Generation': String(this.head.generation),
        'X-Bookshelf-Schema': String(schema),
      },
    };
  }

  async send(save: ReturnType<Device['prepare']>) {
    const response = await this.ask('PUT', 'copy', save.headers, save.body);
    const body = (await response.json()) as Head & { error?: string };
    return { status: response.status, ...body };
  }

  async save(text: string | Uint8Array<ArrayBuffer>, kind?: string, schema?: number) {
    const answer = await this.send(this.prepare(text, kind, schema));
    const { number, generation } = answer;
    if (answer.status === 200) this.head = { number, generation, schema: answer.schema };
    return answer;
  }

  async read(number: number) {
    const response = await this.ask('GET', `copy?number=${number}`);
    return response.status === 200 ? response.text() : response.status;
  }

  async numbers() {
    const { copies } = (await (await this.ask('GET', 'copies')).json()) as {
      copies: { number: number }[];
    };
    return copies.map(({ number }) => number);
  }
}

const device = async (who: string, name: string) => (await new Device(who, name).signIn()).join();

describe('saving', () => {
  test('one device after the other; who has not seen the newest is refused', async () => {
    const [a, b] = [await device('ann', 'laptop'), await device('ann', 'phone')];
    expect(await a.save('one')).toMatchObject({ status: 200, number: 1, generation: 0 });
    expect(await b.save('two')).toMatchObject({ status: 409, error: 'moved', number: 1 });
    expect(await b.read(1)).toBe('one');
    b.head = { number: 1, generation: 0, schema: 8 };
    expect(await b.save('one two')).toMatchObject({ status: 200, number: 2 });
    expect(await a.read(2)).toBe('one two');
    expect(await a.read(3)).toBe(410);
  });

  test('a lost answer: the same save again gets the same answer, however late', async () => {
    const [a, b] = [await device('ann', 'laptop'), await device('ann', 'phone')];
    const lost = a.prepare('one');
    await a.send(lost);
    b.head = { number: 1, generation: 0, schema: 8 };
    for (let i = 0; i < MAX_SAVES_PER_DAY - 1; i++) await b.save(`b${i}`);
    expect(await a.send(lost)).toMatchObject({ status: 200, number: 1 });
    expect((await b.numbers())[0]).toBe(MAX_SAVES_PER_DAY);
  });

  test('a save that arrives after a newer one of the same device is not taken', async () => {
    const a = await device('ann', 'laptop');
    const late = a.prepare('late');
    await a.save('newer');
    expect(await a.send(late)).toMatchObject({ status: 409, error: 'moved', number: 1 });
    expect(await a.numbers()).toEqual([1]);
  });

  test('another save under the name of the last one is not taken for it', async () => {
    const a = await device('ann', 'laptop');
    const first = a.prepare('one');
    await a.send(first);
    a.head = { number: 1, generation: 0, schema: 8 };
    const wrong = a.prepare('two');
    wrong.headers['X-Bookshelf-Op'] = first.headers['X-Bookshelf-Op'];
    expect(await a.send(wrong)).toMatchObject({ status: 200, number: 2 });
    expect(await a.read(2)).toBe('two');
  });

  test('a replacement begins a new generation, and numbers go on', async () => {
    const [a, b] = [await device('ann', 'laptop'), await device('ann', 'phone')];
    await a.save('one');
    b.head = a.head;
    const replace = a.prepare('all new', 'replace');
    expect(await a.send(replace)).toMatchObject({ status: 200, number: 2, generation: 1 });
    await expect(a.send(replace)).resolves.toMatchObject({ number: 2, generation: 1 });
    expect(await b.save('old')).toMatchObject({ status: 409, number: 2, generation: 1 });
  });

  test('an older app cannot write over what a newer one wrote', async () => {
    const a = await device('ann', 'laptop');
    await a.save('new', 'save', 9);
    expect(await a.save('old', 'save', 8)).toMatchObject({ status: 409, error: 'older-app' });
    expect(await a.save('new', 'save', 10)).toMatchObject({ status: 200, schema: 10 });
  });

  test('refused: too big, empty, incomplete, from elsewhere, too often', async () => {
    const a = await device('ann', 'laptop');
    expect(await a.save(new Uint8Array(MAX_COPY_BYTES + 1))).toMatchObject({ status: 413 });
    expect(await a.save('')).toMatchObject({ status: 400 });
    const save = a.prepare('x');
    const without = Object.fromEntries(
      Object.entries(save.headers).filter(([name]) => !name.endsWith('Number')),
    );
    expect((await a.ask('PUT', 'copy', without, save.body)).status).toBe(400);
    const elsewhere = { ...save.headers, Origin: 'https://evil.example' };
    expect((await a.ask('PUT', 'copy', elsewhere, save.body)).status).toBe(403);
    expect(await a.numbers()).toEqual([]);
    for (let i = 0; i < MAX_SAVES_PER_DAY; i++) await a.save('x');
    expect(await a.save('x')).toMatchObject({ status: 429 });
    now += DAY;
    expect(await a.save('x')).toMatchObject({ status: 200, number: MAX_SAVES_PER_DAY + 1 });
  });

  test('what is sent automatically leaves some of the day for "Sync now"', async () => {
    const a = await device('ann', 'laptop');
    const byItself = async (save = a.prepare('x')) => {
      const headers = { ...save.headers, 'X-Bookshelf-Auto': '1' };
      const { status } = await a.ask('PUT', 'copy', headers, save.body);
      if (status === 200) a.head = { ...a.head, number: a.seq };
      return { status, save };
    };
    let last = await byItself();
    for (let i = 1; i < MAX_SAVES_BEFORE_AUTO_STOPS; i++) last = await byItself();
    expect((await byItself()).status).toBe(429);
    // What was taken is taken, also when its answer was lost.
    a.seq = MAX_SAVES_BEFORE_AUTO_STOPS;
    expect((await byItself(last.save)).status).toBe(200);
    expect(await a.save('x')).toMatchObject({ status: 200 });
    now += DAY;
    expect((await byItself()).status).toBe(200);
  });
});

describe('whose library', () => {
  test('nobody sees that of another account, whatever is asked', async () => {
    const [ann, bob] = [await device('ann', 'laptop'), await device('bob', 'laptop')];
    await ann.save('private');
    expect(await bob.numbers()).toEqual([]);
    expect(await bob.read(1)).toBe(410);
    bob.accountId = ann.accountId;
    for (const [method, path] of [
      ['GET', 'head'],
      ['GET', 'copy?number=1'],
      ['GET', 'copies'],
      ['POST', 'join'],
      ['PUT', 'copy'],
    ] as const) {
      const response = await bob.ask(method, path);
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: 'another-account' });
    }
  });

  test('without a session there is nothing', async () => {
    const stranger = new Device('eve', 'laptop');
    expect((await stranger.ask('GET', 'head')).status).toBe(401);
  });

  test('a device that is not known, or was retired, has to join again', async () => {
    const first = await device('ann', 'first');
    await first.save('one');
    const fresh = await new Device('ann', 'fresh').signIn();
    expect(await fresh.save('x')).toMatchObject({ status: 409, error: 'unknown-device' });
    const late = first.prepare('late', 'replace');
    const before = { 'X-Bookshelf-Device': first.id };
    for (let i = 0; i < MAX_DEVICES; i++) {
      if (i % 10 === 0) now += DAY;
      now += 1000;
      await device('ann', `more-${i}`);
    }
    const head: unknown = await (await first.ask('GET', 'head')).json();
    expect(head).toMatchObject({ number: 1, generation: 0, schema: 8, known: false });
    now += DAY;
    await first.join();
    // What it sent before it was retired must not count now.
    Object.assign(late.headers, before);
    expect(await first.send(late)).toMatchObject({ status: 409, error: 'unknown-device' });
    expect(await first.save('two')).toMatchObject({ status: 200, number: 2 });
  });

  test('retired is the device that asked for nothing for longest', async () => {
    const busy = await device('ann', 'busy');
    const quiet = await device('ann', 'quiet');
    for (let i = 0; i < MAX_DEVICES - 1; i++) {
      now += DAY / 5;
      await busy.ask('GET', 'head');
      await device('ann', `more-${i}`);
    }
    const known = async (one: Device) =>
      ((await (await one.ask('GET', 'head')).json()) as { known: boolean }).known;
    expect(await known(busy)).toBe(true);
    expect(await known(quiet)).toBe(false);
  });

  test('when a device was last seen is written every four hours at most', async () => {
    const a = await device('ann', 'laptop');
    const before = sent.length;
    const updates = () => sent.slice(before).filter((query) => query.startsWith('UPDATE devices'));
    for (let hour = 0; hour < 24; hour++) {
      now += DAY / 24;
      await a.ask('GET', 'head');
    }
    expect(updates().length).toBeLessThanOrEqual(6);
    expect(updates().length).toBeGreaterThan(3);
  });

  test('joining without end stops for the day', async () => {
    for (let i = 0; i < MAX_JOINS_PER_DAY; i++) await device('ann', `d${i}`);
    const more = await new Device('ann', 'more').signIn();
    expect((await more.ask('POST', 'join')).status).toBe(429);
  });

  test('a session in use is given new time, and the browser is told', async () => {
    const a = await device('ann', 'laptop');
    expect((await a.ask('GET', 'head')).headers.getSetCookie()).toEqual([]);
    now += 8 * DAY;
    const [line] = (await a.ask('GET', 'head')).headers.getSetCookie();
    expect(line).toMatch(/^__Host-bookshelf-session=token-ann-laptop-+; .*Max-Age=34560000$/);

    // Also when the library behind it fails.
    now += 8 * DAY;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(libraries.get(a.accountId)!, 'head').mockImplementationOnce(() => {
      throw new Error('out of order');
    });
    const broken = await a.ask('GET', 'head');
    expect(broken.status).toBe(503);
    expect(broken.headers.getSetCookie()).toHaveLength(1);
    log.mockRestore();
  });

  test('a deleted account: emptied, closed to saves on their way, new when it comes back', async () => {
    const a = await device('ann', 'laptop');
    await a.save('one');
    const old = a.accountId;
    const library = libraries.get(old);
    expect(directory.deleteAccount(await hash(a.token), old)).toBe('deleted');
    expect((await a.ask('GET', 'head')).status).toBe(401);
    // The job stays until it is done.
    expect(directory.dueDeletions()).toEqual([old]);
    directory.deletionFailed(old);
    expect(directory.dueDeletions()).toEqual([]);
    expect(directory.nextSweep()).not.toBeNull();
    now += 3_600_000;
    expect(directory.dueDeletions()).toEqual([old]);
    library?.close();
    directory.deletionDone(old);
    expect(directory.dueDeletions()).toEqual([]);
    const late = { device: a.id, seq: 9, op: 'late', kind: 'save', number: 1, generation: 0 };
    expect(library?.save({ ...late, kind: 'save', schema: 8 }, new ArrayBuffer(1))).toEqual({
      result: 'closed',
    });
    expect(library?.join()).toBe('closed');
    await a.signIn();
    expect(a.accountId).not.toBe(old);
    await a.join();
    expect(await a.numbers()).toEqual([]);
  });
});

describe('older copies', () => {
  test('the newest three and one for each day of a week', async () => {
    const a = await device('ann', 'laptop');
    for (let day = 0; day < 10; day++) {
      for (let i = 0; i < 5; i++) {
        await a.save(`day ${day} save ${i}`);
        now += 60_000;
      }
      now += DAY - 5 * 60_000;
    }
    // The last save was on the tenth day, number 50; the days before end with 45, 40, ...
    expect(await a.numbers()).toEqual([50, 49, 48, 45, 40, 35, 30, 25, 20]);
    expect(await a.read(45)).toBe('day 8 save 4');
  });

  test('never more than there is room for; the newest always stays', async () => {
    const a = await device('ann', 'laptop');
    const big = new Uint8Array(MAX_COPY_BYTES);
    for (let day = 0; day < 7; day++) {
      expect((await a.save(big)).status).toBe(200);
      now += DAY;
    }
    expect(await a.numbers()).toEqual([7, 6]);
  });

  test('when room is short the oldest goes, never one between', async () => {
    const a = await device('ann', 'laptop');
    for (const megabytes of [1, 5, 3, 3, 3]) {
      await a.save(new Uint8Array(megabytes * 1024 * 1024));
      now += DAY;
    }
    expect(await a.numbers()).toEqual([5, 4, 3]);
  });

  test('a history from when there was room for more: kept until the next save, then the oldest go', () => {
    const { sql } = nodeSql();
    const library = new NodeLibrary(sql, () => now);
    const joined = library.join();
    if (typeof joined === 'string') throw new Error(joined);
    const size = 6 * 1024 * 1024;
    for (const number of [1, 2, 3])
      sql('INSERT INTO copies VALUES (?, 0, 8, ?, ?, ?)', number, now, size, new ArrayBuffer(size));
    const numbers = () => {
      const copies = library.copies();
      return copies === 'closed' ? copies : copies.map((copy) => copy.number);
    };
    expect(numbers()).toEqual([3, 2, 1]);
    const save = { device: joined.device, seq: 1, op: 'operation-1', kind: 'save' } as const;
    const head = { number: 3, generation: 0, schema: 8 };
    expect(library.save({ ...save, ...head }, new ArrayBuffer(10))).toMatchObject({ number: 4 });
    expect(numbers()).toEqual([4, 3]);
  });
});

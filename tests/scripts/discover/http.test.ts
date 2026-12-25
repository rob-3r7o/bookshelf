import { describe, expect, it } from 'vitest';
import {
  politeClient,
  RequestFailed,
  type Clock,
  type PoliteOptions,
} from '../../../scripts/discover/http';

const URL_A = 'https://feeds.example/a';

/** Time passes only when somebody waits. */
function testClock(start = Date.UTC(2026, 11, 25, 4)): Clock & { time: number; slept: number[] } {
  return {
    time: start,
    slept: [],
    now() {
      return this.time;
    },
    sleep(ms) {
      this.slept.push(ms);
      this.time += ms;
      return Promise.resolve();
    },
  };
}

type Step = Response | Error | (() => Response | Promise<Response>);

/** A server that gives these answers one after another, and the last one from then on. */
function setup(steps: Step[], options: Partial<PoliteOptions> = {}) {
  const clock = testClock();
  const asked: { url: string; at: number; init: RequestInit | undefined }[] = [];
  const lines: string[] = [];
  const client = politeClient({
    everyMs: 1000,
    clock,
    log: (line) => lines.push(line),
    fetch: async (input, init) => {
      const step = steps[Math.min(asked.length, steps.length - 1)]!;
      asked.push({ url: input as string, at: clock.time, init });
      if (step instanceof Error) throw step;
      return typeof step === 'function' ? await step() : step.clone();
    },
    ...options,
  });
  return { client, clock, asked, lines };
}

const ok = (body = '{"a":1}') => new Response(body);
const status = (code: number, headers: Record<string, string> = {}) =>
  new Response('<p>trouble</p>', { status: code, headers });

describe('polite requests', () => {
  it('give what is there, under a name that says nothing about us', async () => {
    const { client, asked } = setup([ok('{"title":"Città"}')]);
    expect(await client.json(URL_A)).toEqual({ title: 'Città' });
    expect(await client.text(URL_A)).toBe('{"title":"Città"}');
    expect(await client.bytes(URL_A)).toEqual(new TextEncoder().encode('{"title":"Città"}'));
    await client.text(URL_A, { method: 'POST', body: 'q', headers: { Accept: 'text/csv' } });
    expect(asked[0]!.init!.headers).toEqual({ 'User-Agent': 'book-feed/1.0' });
    expect(asked[3]!.init).toMatchObject({
      method: 'POST',
      body: 'q',
      headers: { 'User-Agent': 'book-feed/1.0', Accept: 'text/csv' },
    });
  });

  it('go out one at a time and keep their distance', async () => {
    let open = 0;
    let most = 0;
    const { client, asked } = setup([
      async () => {
        most = Math.max(most, ++open);
        await new Promise((resolve) => setTimeout(resolve, 1));
        open--;
        return ok();
      },
    ]);
    const start = Date.UTC(2026, 11, 25, 4);
    const urls = ['a', 'b', 'c', 'd'].map((path) => `https://feeds.example/${path}`);
    await Promise.all(urls.map((url) => client.json(url)));
    expect(most).toBe(1);
    expect(asked.map(({ url }) => url)).toEqual(urls);
    expect(asked.map(({ at }) => at - start)).toEqual([0, 1000, 2000, 3000]);
  });

  it('do not wait when the last one was long ago, nor for hours when the clock is set back', async () => {
    const { client, clock } = setup([ok()]);
    await client.json(URL_A);
    clock.time += 5000;
    await client.json(URL_A);
    expect(clock.slept).toEqual([]);
    clock.time -= 3_600_000;
    await client.json(URL_A);
    expect(clock.slept).toEqual([1000]);
  });

  it.each([404, 410])('take %i for an answer: nothing is there', async (code) => {
    const { client, asked, lines } = setup([status(code)]);
    expect(await client.json(URL_A)).toBeNull();
    expect(await client.text(URL_A)).toBeNull();
    expect(await client.bytes(URL_A)).toBeNull();
    expect(asked).toHaveLength(3);
    expect(lines).toEqual([]);
  });

  it.each<[string, Step]>([
    ['the network fails', new TypeError('fetch failed', { cause: new Error('ECONNRESET') })],
    ['the server is in trouble', status(503)],
    ['a page comes in place of the data', ok('<!doctype html><title>Sorry</title>')],
    ['the data is cut off', ok('{"a":')],
  ])('try again when %s', async (_, trouble) => {
    const { client, clock, lines } = setup([trouble, trouble, ok()]);
    expect(await client.json(URL_A)).toEqual({ a: 1 });
    expect(clock.slept).toEqual([2000, 4000]);
    expect(lines).toHaveLength(2);
  });

  it('give up on an address after five tries, with the reason', async () => {
    const { client, clock, asked } = setup([
      new TypeError('fetch failed', { cause: new Error('ECONNREFUSED') }),
    ]);
    await expect(client.json(URL_A)).rejects.toThrow(
      new RequestFailed(`${URL_A}: fetch failed: ECONNREFUSED, 5 tries`, null),
    );
    expect(asked).toHaveLength(5);
    expect(clock.slept).toEqual([2000, 4000, 8000, 16000]);
  });

  it('do not try again what will not change', async () => {
    const { client, asked } = setup([status(400)]);
    await expect(client.json(URL_A)).rejects.toMatchObject({ name: 'RequestFailed', status: 400 });
    expect(asked).toHaveLength(1);
  });

  it('give up on an answer that does not come, or does not end', async () => {
    const hanging = (init?: RequestInit) =>
      new Promise<never>((_, reject) => {
        const { signal } = init!;
        signal!.addEventListener('abort', () => reject(signal!.reason as Error));
      });
    const answers: ((init?: RequestInit) => Promise<Response>)[] = [
      hanging,
      (init) => Promise.resolve({ ok: true, json: () => hanging(init) } as unknown as Response),
      () => Promise.resolve(ok()),
    ];
    const { client, lines } = setup([], {
      timeoutMs: 20,
      fetch: (_, init) => answers.shift()!(init),
    });
    expect(await client.json(URL_A)).toEqual({ a: 1 });
    const line = (seconds: number) => `${URL_A}: no answer within 0.02 s; again in ${seconds} s`;
    expect(lines).toEqual([line(2), line(4)]);
  });
});

describe('a server that says it is too much', () => {
  it.each([429, 403])('with %i gets longer pauses', async (code) => {
    const { client, clock } = setup([status(code), status(code), ok()]);
    expect(await client.json(URL_A)).toEqual({ a: 1 });
    expect(clock.slept).toEqual([15_000, 30_000]);
  });

  it.each([
    ['60', 60_000],
    ['Fri, 25 Dec 2026 04:02:00 GMT', 120_000],
    // Less than we would wait anyway, in the past, or nothing we understand.
    ['1', 15_000],
    ['Fri, 25 Dec 2026 03:00:00 GMT', 15_000],
    ['soon', 15_000],
  ])('and "Retry-After: %s" is asked again when it wants', async (header, pause) => {
    const { client, clock } = setup([status(429, { 'Retry-After': header }), ok()]);
    expect(await client.json(URL_A)).toEqual({ a: 1 });
    expect(clock.slept).toEqual([pause]);
  });

  it('for longer than we can wait is left alone', async () => {
    const { client, asked } = setup([status(503, { 'Retry-After': '3600' }), ok()]);
    await expect(client.json(URL_A)).rejects.toMatchObject({ status: 503 });
    await expect(client.json(`${URL_A}/2`)).rejects.toThrow('not tried');
    expect(asked).toHaveLength(1);
  });

  it('again and again is left alone', async () => {
    const { client, asked } = setup([status(429)]);
    await expect(client.json(URL_A)).rejects.toMatchObject({ status: 429 });
    await expect(client.json(`${URL_A}/2`)).rejects.toThrow('not tried');
    expect(asked).toHaveLength(5);
  });
});

describe('a server that fails', () => {
  const failures = async (client: ReturnType<typeof setup>['client'], count: number) => {
    for (let i = 0; i < count; i++) await client.json(URL_A).catch(() => undefined);
  };

  it('for five addresses in a row is not asked for the rest', async () => {
    const { client, asked } = setup([status(500)], { tries: 2 });
    await failures(client, 8);
    expect(asked).toHaveLength(10);
  });

  it('now and then is asked for the rest', async () => {
    // Two tries an address: four fail, one is there or refused, four fail, one is there.
    for (const between of [ok(), status(404), status(400)]) {
      const { client, asked } = setup(
        [...Array<Step>(8).fill(status(500)), between, ...Array<Step>(8).fill(status(500)), ok()],
        { tries: 2 },
      );
      await failures(client, 9);
      expect(await client.json(URL_A)).toEqual({ a: 1 });
      expect(asked).toHaveLength(18);
    }
  });
});

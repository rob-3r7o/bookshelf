// Made-up answers of the shops and the searches. A picture carries its size and a mark in its bytes.
import { vi } from 'vitest';
import { sha256, type Digest } from '../../../src/logic/covers/checked-cover';
import type { DecodeImage } from '../../../src/logic/open-library/decode-image';

export const PENGUIN_PLACEHOLDER =
  '90feff7dbf2b0c3fc09013279aecb50156183ab074a2f8ba99fe0021a4ab8459';
export const CASA_PLACEHOLDER = '15da3146b217851641d87484a409eb7242938e6e8a9ee7fda1e8b47336e1d17c';

export const DUNE = '9780441013593';
export const DUNE_10 = '0441013597';
/** A 979 number: Amazon has none. */
export const FRENCH = '9791032305690';

export const AMAZON = `https://m.media-amazon.com/images/P/${DUNE_10}.01._SCLZZZZZZZ_.jpg`;
export const PENGUIN = `https://images.penguinrandomhouse.com/cover/${DUNE}`;
export const NO_BOOK = 'https://images.penguinrandomhouse.com/cover/9789999999991';
export const CASA = `https://imagessl3.casadellibro.com/a/l/s7/93/${DUNE}.webp`;

/** Marks that the fake digest answers with a known placeholder's hash. */
export const MARK = { penguinPlaceholder: 201, casaPlaceholder: 202 };

export function bytesOf(mark: number, width = 400, height = 600, length = 1000): Uint8Array {
  const bytes = new Uint8Array(length).fill(mark);
  bytes[0] = width / 10;
  bytes[1] = height / 10;
  return bytes;
}

export function picture(
  mark: number,
  width = 400,
  height = 600,
  { type = 'image/jpeg', length = 1000 } = {},
): Response {
  return new Response(new Uint8Array(bytesOf(mark, width, height, length)), {
    headers: { 'content-type': type },
  });
}

export const decode: DecodeImage = (bytes) =>
  Promise.resolve({ width: bytes[0]! * 10, height: bytes[1]! * 10 });

export const digest: Digest = (bytes) => {
  if (bytes[2] === MARK.penguinPlaceholder) return Promise.resolve(PENGUIN_PLACEHOLDER);
  if (bytes[2] === MARK.casaPlaceholder) return Promise.resolve(CASA_PLACEHOLDER);
  return sha256(bytes);
};

export const status = (code: number) => new Response('', { status: code });
export const json = (value: unknown) =>
  new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });

export type Answer = Response | 'hang' | 'offline';

/**
 * A fetch that answers by the start of the address; unknown ones are 404. `hang` waits until the
 * request is aborted, `offline` fails as without a connection.
 */
export function fakeFetch(routes: Record<string, () => Answer | Promise<Answer>> = {}) {
  const asked: { url: string; init: RequestInit; signal: AbortSignal }[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const url = input as string;
    const signal = init!.signal!;
    asked.push({ url, init: init!, signal });
    const route = Object.keys(routes).find((start) => url.startsWith(start));
    const answer = route === undefined ? status(404) : await routes[route]!();
    if (answer === 'offline') throw new TypeError('Failed to fetch');
    if (answer !== 'hang') return answer;
    return new Promise<Response>((_, reject) =>
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
    );
  });
  return { fetch, asked, urls: () => asked.map((a) => a.url) };
}

/** A promise and the function that fulfils it. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/**
 * Until `check` holds. The covers' checksums are made on another thread: a busy machine takes its time.
 * With a made-up clock 1 ms goes by between two looks.
 */
export const until = (check: () => void) => vi.waitFor(check, { timeout: 4000, interval: 1 });

/** Time enough for what must not happen, once all else has. For what must happen there is `until`. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

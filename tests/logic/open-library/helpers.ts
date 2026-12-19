import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import type { NewBookDefaults } from '../../../src/logic/open-library/types';
import { OpenLibraryService } from '../../../src/resources/open-library-service';

export function fixture(name: string): string {
  return readFileSync(new URL(`../../fixtures/openlibrary/${name}.json`, import.meta.url), 'utf8');
}

export function json(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'content-type': 'application/json' } });
}

export function image(bytes: number, type = 'image/jpeg', status = 200): Response {
  const data = new Uint8Array(bytes);
  data[0] = 0xff;
  data[1] = 0xd8;
  data[2] = 0xff;
  return new Response(data, { status, headers: { 'content-type': type } });
}

export const CLOCK_MS = Date.UTC(2026, 11, 18, 12, 0, 0);

export const defaults: NewBookDefaults = {
  status: BookStatus.inProgress,
  bookFormat: BookFormat.ebook,
  tags: ['a', 'b'],
  clock: () => CLOCK_MS,
};

export type Handler = (url: string) => Response | Promise<Response>;

/** A service whose fetch answers by exact URL; unknown URLs answer 404 and are recorded. */
export function routedService(routes: Record<string, Handler>) {
  const calls: string[] = [];
  const fetchMock = vi.fn<typeof fetch>((input) => {
    const url = input as string;
    calls.push(url);
    const handler = routes[url];
    return Promise.resolve(handler ? handler(url) : new Response('{}', { status: 404 }));
  });
  return {
    service: new OpenLibraryService({ fetch: fetchMock, timeoutMs: 200 }),
    calls,
    fetchMock,
  };
}

/** A fetch that never answers but rejects when its signal aborts, like the real one. */
export function hangingService(timeoutMs = 30_000) {
  const fetchMock = vi.fn<typeof fetch>(
    (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('fetch aborted', 'AbortError')),
        );
      }),
  );
  return { service: new OpenLibraryService({ fetch: fetchMock, timeoutMs }), fetchMock };
}

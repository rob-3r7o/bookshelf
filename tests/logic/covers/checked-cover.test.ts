// The one check of every cover (plans/phase-11.md, decision 3) and the limit on what is read.
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { checkedCover, sha256 } from '../../../src/logic/covers/checked-cover';
import { downloadCover } from '../../../src/logic/open-library/download-cover';
import { OpenLibraryService } from '../../../src/resources/open-library-service';
import { MAX_COVER_BYTES, readLimited } from '../../../src/resources/read-limited';
import { bytesOf, decode, digest, fakeFetch, MARK, picture } from './helpers';

const cover = (mark: number, width = 400, height = 600, contentType = 'image/jpeg') => ({
  bytes: bytesOf(mark),
  contentType,
  width,
  height,
});

describe('checkedCover', () => {
  it('keeps a cover, down to 100 pixels on a side', async () => {
    expect(await checkedCover(cover(1, 100, 100), { digest })).not.toBeNull();
  });

  it.each([
    ['too narrow', cover(1, 99, 600)],
    ['too low', cover(1, 400, 99)],
    ['no image', cover(1, 400, 600, 'text/html')],
    ["Penguin's placeholder", cover(MARK.penguinPlaceholder)],
    ["Casa del Libro's placeholder", cover(MARK.casaPlaceholder)],
  ])('refuses one that is %s', async (_, refused) => {
    expect(await checkedCover(refused, { digest })).toBeNull();
  });

  it('hashes with SHA-256', async () => {
    const bytes = bytesOf(7);
    expect(await sha256(bytes)).toBe(createHash('sha256').update(bytes).digest('hex'));
  });
});

/** A body in pieces of 1 MiB, with whatever the headers claim; `cancelled` tells if it was left. */
function pieces(count: number, headers: Record<string, string> = {}) {
  const state = { sent: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (state.sent === count) return controller.close();
      state.sent++;
      controller.enqueue(new Uint8Array(1024 * 1024));
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { response: new Response(body, { headers }), state };
}

describe('the limit of 15 MB, counted while the body is read', () => {
  it.each([
    ['no Content-Length', {}],
    ['a Content-Length that says less', { 'content-length': '100' }],
    ['a Content-Length that says nothing', { 'content-length': 'many' }],
  ])('gives up a longer body with %s', async (_, headers) => {
    const { response, state } = pieces(100, headers);
    expect(await readLimited(response)).toBeNull();
    expect(state.cancelled).toBe(true);
    expect(state.sent).toBeLessThan(20);
  });

  it('reads a body of exactly the limit', async () => {
    const { response } = pieces(15);
    expect((await readLimited(response))?.length).toBe(MAX_COVER_BYTES);
  });

  /** A response without a stream, as some browsers give. */
  function whole(size: number, headers: Record<string, string> = {}) {
    const arrayBuffer = vi.fn(() => Promise.resolve(new ArrayBuffer(size)));
    const response = { body: null, headers: new Headers(headers), arrayBuffer };
    return { response: response as unknown as Response, arrayBuffer };
  }

  it('holds for a response without a stream too', async () => {
    expect(await readLimited(whole(MAX_COVER_BYTES + 1).response)).toBeNull();
    expect((await readLimited(whole(100).response))?.length).toBe(100);
    // What says it is too large is not even read.
    const said = whole(100, { 'content-length': String(MAX_COVER_BYTES + 1) });
    expect(await readLimited(said.response)).toBeNull();
    expect(said.arrayBuffer).not.toHaveBeenCalled();
  });

  it('is what a download fails with, whatever the host', async () => {
    const { response } = pieces(16, { 'content-type': 'image/jpeg' });
    const { fetch } = fakeFetch({ 'https://covers.openlibrary.org': () => response });
    const service = new OpenLibraryService({ fetch });
    expect(await downloadCover({ coverId: 1 }, { service, decode })).toEqual({
      kind: 'error',
      reason: 'bad-data',
      offline: false,
    });
  });

  it('ends a body that stops at the time limit, which includes the reading', async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => controller.enqueue(new Uint8Array(10)),
      cancel: () => void (cancelled = true),
    });
    const { fetch } = fakeFetch({
      'https://covers.openlibrary.org': () =>
        new Response(body, { headers: { 'content-type': 'image/jpeg' } }),
    });
    const service = new OpenLibraryService({ fetch, timeoutMs: 20 });
    expect(await downloadCover({ coverId: 1 }, { service, decode })).toMatchObject({
      reason: 'timeout',
    });
    await vi.waitFor(() => expect(cancelled).toBe(true));
  });
});

describe('what goes with a request', () => {
  const sent = async (run: (service: OpenLibraryService) => Promise<unknown>) => {
    const { fetch, asked } = fakeFetch({ 'https://': () => picture(1) });
    await run(new OpenLibraryService({ fetch }));
    return asked[0]!.init;
  };
  const quiet = { credentials: 'omit', referrerPolicy: 'no-referrer' };

  it('no cookie and no referrer for a picture, or for a host that is not openlibrary.org', async () => {
    for (const target of [{ coverId: 1 }, { apple: 'a/b/c.jpg' }] as const)
      expect(await sent((service) => downloadCover(target, { service, decode }))).toMatchObject(
        quiet,
      );
    expect(
      await sent((service) =>
        service.tryJson('https://itunes.apple.com/x', {}, JSON.parse, 'https://itunes.apple.com'),
      ),
    ).toMatchObject(quiet);
  });

  it('no cookie and no referrer for a picture on openlibrary.org itself', async () => {
    const address = 'https://openlibrary.org/images/cover.jpg';
    expect(
      await sent((service) => service.tryGetCoverImage(address, {}, 'https://openlibrary.org')),
    ).toMatchObject(quiet);
    expect(await sent((service) => service.getCover('9780441013593'))).toMatchObject(quiet);
  });

  it("Open Library's own JSON is asked as before", async () => {
    const init = await sent((service) => service.tryGetWork('OL1W'));
    expect(init).not.toHaveProperty('credentials');
    expect(init).not.toHaveProperty('referrerPolicy');
  });
});

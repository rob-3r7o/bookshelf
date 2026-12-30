import { describe, expect, it, vi } from 'vitest';
import {
  coverBytesForStorage,
  isStorableAsReceived,
} from '../../../src/logic/open-library/cover-storage';
import { downloadCover } from '../../../src/logic/open-library/download-cover';
import { createOpenLibraryDownloader } from '../../../src/logic/open-library/downloader';
import { hangingService, image, json, routedService } from './helpers';

const C = 'https://covers.openlibrary.org';
const BY_ID = `${C}/b/id/15152634-L.jpg`;
const BY_ISBN = `${C}/b/isbn/9780547928227-L.jpg`;

const ok = vi.fn(() => Promise.resolve({ width: 400, height: 600 }));

describe('downloadCover by id', () => {
  it('returns the bytes, type and decoded size', async () => {
    const { service, calls } = routedService({ [BY_ID]: () => image(2000) });
    const r = await downloadCover({ coverId: 15152634 }, { service, decode: ok });
    expect(calls).toEqual([BY_ID]);
    expect(r).toMatchObject({ kind: 'found', contentType: 'image/jpeg', width: 400, height: 600 });
    expect(r.kind === 'found' && r.bytes.length).toBe(2000);
    expect(ok).toHaveBeenCalledWith(expect.any(Uint8Array), 'image/jpeg');
  });

  it('ids that are ≤ 0, null, undefined or not integers mean no cover, without a request', async () => {
    const { service, fetchMock } = routedService({});
    for (const coverId of [-1, 0, null, undefined, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2]) {
      expect(await downloadCover({ coverId }, { service, decode: ok }), String(coverId)).toEqual({
        kind: 'not-found',
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('downloadCover by ISBN', () => {
  it('normalises the ISBN (hyphens, spaces, ISBN-10 check digit)', async () => {
    const { service, calls } = routedService({
      [BY_ISBN]: () => image(900),
      [`${C}/b/isbn/054792822X-L.jpg`]: () => image(900),
    });
    await downloadCover({ isbn: ' 978-0-547-92822-7 ' }, { service, decode: ok });
    await downloadCover({ isbn: '0-547-92822-x' }, { service, decode: ok });
    expect(calls).toEqual([BY_ISBN, `${C}/b/isbn/054792822X-L.jpg`]);
  });

  it('empty, null or implausible ISBNs are not-found without a request', async () => {
    const { service, fetchMock } = routedService({});
    for (const isbn of [null, undefined, '', '  ', 'abc', '../x']) {
      expect(await downloadCover({ isbn }, { service, decode: ok })).toEqual({ kind: 'not-found' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('validation', () => {
  const cases: [string, () => Response, object][] = [
    [
      '404 with an HTML body',
      () =>
        new Response('<html>Not found</html>', {
          status: 404,
          headers: { 'content-type': 'text/html' },
        }),
      { kind: 'not-found' },
    ],
    ['404 with image headers', () => image(2000, 'image/jpeg', 404), { kind: 'not-found' }],
    ['a tiny body (the 1×1 placeholder)', () => image(43, 'image/gif'), { kind: 'not-found' }],
    ['499 bytes', () => image(499), { kind: 'not-found' }],
    [
      'a 200 HTML page',
      () =>
        new Response('<html>'.repeat(200), {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
      { kind: 'error', reason: 'bad-data', offline: false },
    ],
    [
      'a 200 without a content type',
      () => new Response(new Uint8Array(900), { status: 200 }),
      { kind: 'error', reason: 'bad-data', offline: false },
    ],
    ['JSON', () => json('x'.repeat(900)), { kind: 'error', reason: 'bad-data', offline: false }],
    [
      '429',
      () => image(2000, 'image/jpeg', 429),
      { kind: 'error', reason: 'throttled', offline: false },
    ],
    ['403', () => json('{}', 403), { kind: 'error', reason: 'throttled', offline: false }],
    ['500', () => json('{}', 500), { kind: 'error', reason: 'server', offline: false }],
  ];
  it.each(cases)('%s', async (_name, response, expected) => {
    const { service } = routedService({ [BY_ID]: response });
    expect(await downloadCover({ coverId: 15152634 }, { service, decode: ok })).toEqual(expected);
  });

  it('exactly 500 bytes passes; image/png and parameters in the type are accepted', async () => {
    const { service } = routedService({ [BY_ID]: () => image(500, 'IMAGE/PNG; charset=binary') });
    expect(await downloadCover({ coverId: 15152634 }, { service, decode: ok })).toMatchObject({
      kind: 'found',
      contentType: 'image/png',
    });
  });

  it('bytes that do not decode are bad-data', async () => {
    const { service } = routedService({ [BY_ID]: () => image(2000) });
    const bad = () => Promise.reject(new Error('The source image cannot be decoded'));
    expect(await downloadCover({ coverId: 15152634 }, { service, decode: bad })).toEqual({
      kind: 'error',
      reason: 'bad-data',
      offline: false,
    });
    const empty = () => Promise.resolve({ width: 0, height: 0 });
    expect(await downloadCover({ coverId: 15152634 }, { service, decode: empty })).toMatchObject({
      kind: 'error',
      reason: 'bad-data',
    });
  });

  it('network failure is offline; timeout and abort are their own reasons', async () => {
    const { OpenLibraryService } = await import('../../../src/resources/open-library-service');
    const down = new OpenLibraryService({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    });
    expect(await downloadCover({ coverId: 1 }, { service: down, decode: ok })).toEqual({
      kind: 'error',
      reason: 'network',
      offline: true,
    });
    const slow = hangingService(20);
    expect(
      await downloadCover({ coverId: 1 }, { service: slow.service, decode: ok }),
    ).toMatchObject({
      kind: 'error',
      reason: 'timeout',
    });
    const hang = hangingService();
    const controller = new AbortController();
    const pending = downloadCover(
      { coverId: 1 },
      { service: hang.service, signal: controller.signal, decode: ok },
    );
    controller.abort();
    expect(await pending).toMatchObject({ kind: 'error', reason: 'aborted' });
  });

  it('an abort settles the call even while the decoder never resolves', async () => {
    const { service } = routedService({ [BY_ID]: () => image(2000) });
    const stalled = vi.fn(() => new Promise<{ width: number; height: number }>(() => {}));
    const controller = new AbortController();
    const pending = downloadCover(
      { coverId: 15152634 },
      { service, decode: stalled, signal: controller.signal },
    );
    await vi.waitFor(() => expect(stalled).toHaveBeenCalled());
    controller.abort();
    expect(await pending).toEqual({ kind: 'error', reason: 'aborted', offline: false });
    // Already aborted when the decode starts.
    const late = await downloadCover(
      { coverId: 15152634 },
      { service, decode: stalled, signal: controller.signal },
    );
    expect(late).toMatchObject({ kind: 'error', reason: 'aborted' });
  });

  it('an abort during the decode check discards the cover', async () => {
    const controller = new AbortController();
    const { service } = routedService({ [BY_ID]: () => image(2000) });
    const decode = () => {
      controller.abort();
      return Promise.resolve({ width: 10, height: 10 });
    };
    expect(
      await downloadCover({ coverId: 15152634 }, { service, decode, signal: controller.signal }),
    ).toMatchObject({
      kind: 'error',
      reason: 'aborted',
    });
  });
});

describe("downloadCover of Apple's picture", () => {
  const PATH = 'Publication/v4/aa/bb/cc/9004/cover.jpg';
  const URL_600 = `https://is1-ssl.mzstatic.com/image/thumb/${PATH}/600x900bb.jpg`;

  it('asks for a picture that fits 600 × 900 and checks it like any other', async () => {
    const { service, calls } = routedService({ [URL_600]: () => image(2000) });
    const r = await downloadCover({ apple: PATH }, { service, decode: ok });
    expect(calls).toEqual([URL_600]);
    expect(r).toMatchObject({ kind: 'found', contentType: 'image/jpeg' });
  });

  it('a missing or impossible path is not-found without a request', async () => {
    const { service, fetchMock } = routedService({});
    for (const apple of [
      null,
      undefined,
      '',
      'a/b',
      '../../b/c/d',
      'https://evil.example/a/b/c.jpg',
      '//evil.example/a/b/c.jpg',
      'a/b/c?x=1',
      'a/b/c#d',
      `a/b/${'x'.repeat(300)}`,
    ]) {
      expect(await downloadCover({ apple }, { service, decode: ok }), String(apple)).toEqual({
        kind: 'not-found',
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each<[string, () => Response, object]>([
    ['404', () => image(2000, 'image/jpeg', 404), { kind: 'not-found' }],
    ['a tiny body', () => image(40), { kind: 'not-found' }],
    ['400', () => image(2000, 'image/jpeg', 400), { kind: 'error', reason: 'bad-data' }],
    ['a page', () => new Response('<html>'.repeat(200)), { kind: 'error', reason: 'bad-data' }],
  ])('%s', async (_, response, expected) => {
    const { service } = routedService({ [URL_600]: response });
    expect(await downloadCover({ apple: PATH }, { service, decode: ok })).toMatchObject(expected);
  });
});

describe('createOpenLibraryDownloader', () => {
  it('passes the per-job signal to both jobs', async () => {
    const { service, calls } = routedService({
      [BY_ID]: () => image(2000),
      'https://openlibrary.org/works/OL1W.json': () =>
        json('{"description":"A story","subjects":["Fantasy"]}'),
    });
    const downloader = createOpenLibraryDownloader({ service, decode: ok });
    const controller = new AbortController();
    expect(await downloader.downloadCover({ coverId: 15152634 }, controller.signal)).toMatchObject({
      kind: 'found',
    });
    expect(await downloader.fetchWorkDetails('OL1W', controller.signal)).toEqual({
      description: { kind: 'found', description: 'A story' },
      subjects: ['Fantasy'],
    });
    controller.abort();
    expect(await downloader.fetchWorkDetails('OL1W', controller.signal)).toMatchObject({
      description: { kind: 'error', reason: 'aborted' },
      subjects: [],
    });
    expect(calls).toHaveLength(2);
  });
});

describe('storage format (contract 10)', () => {
  const jpeg = (width: number, height: number, contentType = 'image/jpeg') => {
    const bytes = new Uint8Array(600);
    bytes.set([0xff, 0xd8, 0xff]);
    return { bytes, contentType, width, height };
  };

  it('a JPEG of at most 1024 px on its longer side is stored as received', async () => {
    const reencode = vi.fn();
    const cover = jpeg(682, 1024);
    expect(await coverBytesForStorage(cover, reencode)).toBe(cover.bytes);
    expect(reencode).not.toHaveBeenCalled();
    expect(isStorableAsReceived(jpeg(1024, 1024))).toBe(true);
  });

  it('larger JPEGs, other formats and mislabelled bytes are re-encoded', async () => {
    const out = new Uint8Array([1, 2, 3]);
    const reencode = vi.fn(() => Promise.resolve(out));
    for (const cover of [
      jpeg(1025, 100),
      jpeg(100, 2000),
      jpeg(100, 100, 'image/png'),
      jpeg(100, 100, 'image/webp'),
      { ...jpeg(100, 100), bytes: new Uint8Array(600) },
    ]) {
      expect(await coverBytesForStorage(cover, reencode)).toBe(out);
    }
    expect(reencode).toHaveBeenCalledTimes(5);
    expect(reencode).toHaveBeenCalledWith(expect.any(Blob));
  });
});

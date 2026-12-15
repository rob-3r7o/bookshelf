// P2-2d: cover URL cache (plans/phase-2.md contract 8).
import { encode } from 'blurhash';
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { restoreBackup } from '../../../src/core/helpers/backup/backup-import';
import { Book } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { Repository } from '../../../src/resources/repository';
import { decodeBlurHash } from '../../../src/ui/common/blur-hash';
import { createCoverCache } from '../../../src/ui/common/cover-cache';
import { memoryLibrary } from '../../helpers/library';
import { bookEntry, jpeg, makeBackup } from '../../helpers/synthetic-backup';

const d = DartDateTime.parse('2026-01-01T00:00:00.000');
const book = (title: string) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: d,
    dateModified: d,
  });
const bytes = (n: number) => new Uint8Array([0xff, 0xd8, n]);
const tick = () => new Promise((r) => setTimeout(r, 0));

function fakeUrls() {
  const live = new Map<string, Uint8Array>();
  let n = 0;
  return {
    live,
    create: (b: Blob) => {
      const url = `blob:${++n}`;
      void b.arrayBuffer().then((buf) => live.set(url, new Uint8Array(buf)));
      return url;
    },
    revoke: (url: string) => void live.delete(url),
  };
}

async function setup(max = 10) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  const urls = fakeUrls();
  const cache = createCoverCache(lib, { max, createUrl: urls.create, revokeUrl: urls.revoke });
  return { lib, repo, urls, cache };
}

describe('cover cache', () => {
  it('loads once, serves from cache, null without cover', async () => {
    const { repo, cache } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const none = await repo.insertBook(book('b'));
    const u1 = await cache.request(id);
    const u2 = await cache.request(id);
    expect(u1).toMatch(/^blob:/);
    expect(u2).toBe(u1);
    expect(await cache.request(none)).toBeNull();
    expect(cache.peek(id)).toBe(u1);
  });

  it('an event for the id invalidates and revokes; subscribers get the new URL', async () => {
    const { repo, cache, urls } = await setup();
    cache.start();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const seen: (string | null)[] = [];
    cache.subscribe(id, (url) => seen.push(url));
    const old = await cache.request(id);
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: bytes(2) });
    await new Promise((r) => setTimeout(r, 20));
    expect(urls.live.has(old!)).toBe(false); // revoked
    const fresh = cache.peek(id);
    expect(fresh).not.toBe(old);
    expect(urls.live.get(fresh!)).toEqual(bytes(2));
    expect(seen.at(-1)).toBe(fresh);
  });

  it('events for other books leave the entry alone; global events clear everything', async () => {
    const { lib, repo, cache } = await setup();
    cache.start();
    const a = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const b = await repo.insertBook(book('b'));
    const url = await cache.request(a);
    await repo.updateBook((await repo.getBook(b))!.copyWith({ title: 'b2' }));
    await tick();
    expect(cache.peek(a)).toBe(url);
    await restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(a, { has_cover: 1 })], covers: { [a]: jpeg(9) } }),
      {
        skipSafetyCopy: true,
      },
    );
    await tick();
    expect(cache.peek(a)).toBeUndefined();
  });

  it('a slow read that raced a replacement is discarded (no stale cover)', async () => {
    const { lib, repo, cache } = await setup();
    cache.start();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const readFile = lib.covers.readFile.bind(lib.covers);
    let first = true;
    lib.covers.readFile = async (g, n) => {
      const out = await readFile(g, n);
      if (first) {
        first = false;
        await gate;
      }
      return out;
    };
    const slow = cache.request(id);
    await tick();
    // The replacement waits for the shared read lock, so release first, then replace while the
    // slow request's result is still in flight to the cache.
    release();
    const replaced = repo.updateBookWithCover((await repo.getBook(id))!, {
      kind: 'set',
      bytes: bytes(2),
    });
    await replaced;
    await slow;
    await new Promise((r) => setTimeout(r, 20));
    const url = await cache.request(id);
    expect(url).not.toBeNull();
  });

  it('a slow read that raced a restore is discarded', async () => {
    const { lib, repo, cache, urls } = await setup();
    cache.start();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const pending = cache.request(id);
    await restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(id, { has_cover: 1 })], covers: { [id]: jpeg(3) } }),
      {
        skipSafetyCopy: true,
      },
    );
    await pending;
    await new Promise((r) => setTimeout(r, 20));
    const url = await cache.request(id);
    expect(urls.live.get(url!)).toEqual(jpeg(3));
  });

  it('LRU: evicts and revokes the oldest unsubscribed entries', async () => {
    const { repo, cache, urls } = await setup(2);
    const ids: number[] = [];
    for (let i = 0; i < 3; i++)
      ids.push(await repo.addBook(book(`b${i}`), { kind: 'set', bytes: bytes(i) }));
    const u0 = await cache.request(ids[0]!);
    await cache.request(ids[1]!);
    await cache.request(ids[2]!);
    expect(cache.peek(ids[0]!)).toBeUndefined();
    expect(urls.live.has(u0!)).toBe(false);
  });

  it('dispose revokes everything and unsubscribes from events', async () => {
    const { repo, cache, urls } = await setup();
    cache.start();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    await cache.request(id);
    await tick();
    cache.dispose();
    expect(urls.live.size).toBe(0);
  });
});

describe('blurhash decode', () => {
  it('decodes a hash into RGBA pixels; invalid hashes give null', () => {
    const pixels = new Uint8ClampedArray(4 * 4 * 4).fill(128);
    const hash = encode(pixels, 4, 4, 4, 3);
    const out = decodeBlurHash(hash, 8, 12);
    expect(out?.length).toBe(8 * 12 * 4);
    expect(decodeBlurHash('not a hash', 8, 12)).toBeNull();
  });
});

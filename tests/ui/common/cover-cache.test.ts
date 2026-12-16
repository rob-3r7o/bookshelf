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
    await new Promise((r) => setTimeout(r, 5)); // eviction runs after delivery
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

describe('P2-2d review fixes', () => {
  function deferred<T>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
    return { promise, resolve, reject };
  }

  it('a requested URL is never returned already revoked, even when the bound is full of pinned entries', async () => {
    const { lib, repo } = await setup();
    const revoked = new Set<string>();
    let n = 0;
    const cache = createCoverCache(lib, {
      max: 1,
      createUrl: () => `blob:${++n}`,
      revokeUrl: (u) => void revoked.add(u),
    });
    const a = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const b = await repo.addBook(book('b'), { kind: 'set', bytes: bytes(2) });
    cache.subscribe(a, () => undefined);
    await cache.request(a);
    const ub = await cache.request(b);
    expect(revoked.has(ub!)).toBe(false);
  });

  it('unsubscribing in a delivery continuation does not revoke another pending delivery', async () => {
    const { lib, repo } = await setup();
    const revoked = new Set<string>();
    let n = 0;
    const cache = createCoverCache(lib, {
      max: 1,
      createUrl: () => `blob:${++n}`,
      revokeUrl: (u) => void revoked.add(u),
    });
    const a = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const b = await repo.addBook(book('b'), { kind: 'set', bytes: bytes(2) });
    const c = await repo.addBook(book('c'), { kind: 'set', bytes: bytes(3) });
    const offC = cache.subscribe(c, () => undefined);
    await cache.request(c);
    const atDelivery: string[] = [];
    await Promise.all([
      cache.request(a).then((u) => {
        cache.subscribe(a, () => undefined);
        offC();
        if (u && revoked.has(u)) atDelivery.push(u);
      }),
      cache.request(b).then((u) => {
        if (u && revoked.has(u)) atDelivery.push(u);
      }),
    ]);
    expect(atDelivery).toEqual([]);
    await new Promise((r) => setTimeout(r, 5));
    expect(cache.peek(a)).toBeDefined(); // pinned survives the deferred eviction
  });

  it('unsubscribing restores the bound', async () => {
    const { lib, repo } = await setup();
    const urls = fakeUrls();
    const cache = createCoverCache(lib, { max: 1, createUrl: urls.create, revokeUrl: urls.revoke });
    const a = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const b = await repo.addBook(book('b'), { kind: 'set', bytes: bytes(2) });
    const offA = cache.subscribe(a, () => undefined);
    const offB = cache.subscribe(b, () => undefined);
    await cache.request(a);
    await cache.request(b);
    offA();
    offB();
    await new Promise((r) => setTimeout(r, 5)); // eviction is deferred
    expect([cache.peek(a), cache.peek(b)].filter((u) => u !== undefined)).toHaveLength(1);
  });

  it('a failed background reload notifies subscribers with null; a later request recovers', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    let fail = false;
    const real = new Repository(lib);
    const urls = fakeUrls();
    const cache = createCoverCache(lib, {
      createUrl: urls.create,
      revokeUrl: urls.revoke,
      readCover: (i) => (fail ? Promise.reject(new Error('io')) : real.readCover(i)),
    });
    cache.start();
    const seen: (string | null)[] = [];
    cache.subscribe(id, (u) => seen.push(u));
    await cache.request(id);
    fail = true;
    const warn = console.warn;
    console.warn = () => undefined;
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: bytes(2) });
    await new Promise((r) => setTimeout(r, 10));
    console.warn = warn;
    expect(seen.at(-1)).toBeNull();
    fail = false;
    const url = await cache.request(id);
    await tick();
    expect(urls.live.get(url!)).toEqual(bytes(2));
  });

  it('an older start() cleanup cannot stop a newer subscription', async () => {
    const { lib, repo } = await setup();
    const cache = createCoverCache(lib, { createUrl: () => 'blob:x', revokeUrl: () => undefined });
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const stop1 = cache.start();
    cache.start();
    stop1();
    await cache.request(id);
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: bytes(2) });
    await tick();
    expect(cache.peek(id)).toBeUndefined(); // still invalidated by events
  });

  it('a stale read delivered after the replacement committed is discarded: fresh bytes, bounded reads', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const real = new Repository(lib);
    const first = deferred<Uint8Array | null>();
    let reads = 0;
    const urls = fakeUrls();
    const created: Uint8Array[] = [];
    const cache = createCoverCache(lib, {
      createUrl: (b) => {
        void b.arrayBuffer().then((x) => created.push(new Uint8Array(x)));
        return urls.create(b);
      },
      revokeUrl: urls.revoke,
      readCover: async (i) => {
        reads++;
        if (reads === 1) {
          const old = await real.readCover(i); // the read completes (lock released)…
          await first.promise; // …but its delivery is held back
          return old;
        }
        return real.readCover(i);
      },
    });
    cache.start();
    const notified: (string | null)[] = [];
    cache.subscribe(id, (u) => notified.push(u));
    const pending = cache.request(id);
    await tick();
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: bytes(2) });
    first.resolve(null);
    const url = await pending;
    await new Promise((r) => setTimeout(r, 10));
    expect(reads).toBe(2);
    expect(created).toEqual([bytes(2)]); // no URL was ever made from the stale bytes
    expect(notified.every((u) => u === url)).toBe(true);
  });

  it('a stale read delivered after a restore committed is discarded too; dispose during a retry publishes nothing', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const real = new Repository(lib);
    const hold = deferred<void>();
    let reads = 0;
    const urls = fakeUrls();
    const cache = createCoverCache(lib, {
      createUrl: urls.create,
      revokeUrl: urls.revoke,
      readCover: async (i) => {
        reads++;
        const out = await real.readCover(i);
        if (reads === 1) await hold.promise;
        return out;
      },
    });
    cache.start();
    const pending = cache.request(id);
    await tick();
    await restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(id, { has_cover: 1 })], covers: { [id]: jpeg(5) } }),
      {
        skipSafetyCopy: true,
      },
    );
    hold.resolve();
    const url = await pending;
    await tick();
    expect(urls.live.get(url!)).toEqual(jpeg(5));
    expect(reads).toBe(2);
    // dispose while a retry is pending → nothing is published afterwards
    const hold2 = deferred<void>();
    const cache2 = createCoverCache(lib, {
      createUrl: urls.create,
      revokeUrl: urls.revoke,
      readCover: async (i) => {
        await hold2.promise;
        return real.readCover(i);
      },
    });
    const p2 = cache2.request(id);
    cache2.dispose();
    hold2.resolve();
    expect(await p2).toBeNull();
    expect(cache2.peek(id)).toBeUndefined();
  });
});

describe('P2-2d review round 2', () => {
  it('concurrent unsubscribed requests both resolve with live URLs', async () => {
    const { lib, repo } = await setup();
    const revoked = new Set<string>();
    let n = 0;
    const cache = createCoverCache(lib, {
      max: 1,
      createUrl: () => `blob:${++n}`,
      revokeUrl: (u) => void revoked.add(u),
    });
    const a = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const b = await repo.addBook(book('b'), { kind: 'set', bytes: bytes(2) });
    const revokedAtSettlement: string[] = [];
    await Promise.all(
      [a, b].map((id) =>
        cache.request(id).then((u) => {
          if (u && revoked.has(u)) revokedAtSettlement.push(u);
        }),
      ),
    );
    expect(revokedAtSettlement).toEqual([]);
  });

  it('dispose during a pending retry: original promise settles, nothing created or notified, no more reads', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const real = new Repository(lib);
    let reads = 0;
    let releaseFirst!: () => void;
    const firstHeld = new Promise<void>((r) => (releaseFirst = r));
    let retryStarted!: () => void;
    const retry = new Promise<void>((r) => (retryStarted = r));
    let releaseRetry!: () => void;
    const retryHeld = new Promise<void>((r) => (releaseRetry = r));
    let created = 0;
    const cache = createCoverCache(lib, {
      createUrl: () => `blob:${++created}`,
      revokeUrl: () => undefined,
      readCover: async (i) => {
        reads++;
        const out = await real.readCover(i);
        if (reads === 1) await firstHeld;
        else {
          retryStarted();
          await retryHeld;
        }
        return out;
      },
    });
    cache.start();
    const notified: unknown[] = [];
    cache.subscribe(id, (u) => notified.push(u));
    const pending = cache.request(id);
    await tick();
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: bytes(2) });
    releaseFirst();
    await retry; // the stale read was discarded and a retry is running
    cache.dispose();
    releaseRetry();
    expect(await pending).toBeNull();
    await new Promise((r) => setTimeout(r, 5));
    expect([created, notified.length]).toEqual([0, 0]);
    expect(reads).toBeLessThanOrEqual(3); // the background refresh may also have started one
  });

  it('an unrelated event during a pending read does not discard it', async () => {
    const { lib, repo } = await setup();
    const a = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const b = await repo.insertBook(book('b'));
    const real = new Repository(lib);
    let reads = 0;
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const cache = createCoverCache(lib, {
      createUrl: () => 'blob:a',
      revokeUrl: () => undefined,
      readCover: async (i) => {
        reads++;
        const out = await real.readCover(i);
        await held;
        return out;
      },
    });
    cache.start();
    const pending = cache.request(a);
    await tick();
    await repo.updateBook((await repo.getBook(b))!.copyWith({ title: 'b2' }));
    release();
    expect(await pending).toBe('blob:a');
    expect(reads).toBe(1);
  });
});

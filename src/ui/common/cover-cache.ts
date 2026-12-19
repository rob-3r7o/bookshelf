// Cover object-URL cache for the UI (plans/phase-2.md contract 8). Replaces Dart's synchronous
// per-card `File.exists` + `Image.file`: covers are read lazily through the repository (shared
// library lock), turned into object URLs, kept in a bounded LRU, and invalidated from library
// events — per book id when the event lists ids, everything otherwise. A read that was running
// while its book was invalidated is discarded and retried, so an old cover can't come back after
// a replacement or a restore.
import type { Library } from '../../core/helpers/backup/backup-general';
import { Repository } from '../../resources/repository';

type Listener = (url: string | null) => void;

export interface CoverCache {
  /** The cover URL (null = no cover), loading it if needed. */
  request(id: number): Promise<string | null>;
  /** Cached value without loading: a URL, null (no cover) or undefined (not cached). */
  peek(id: number): string | null | undefined;
  /** Called with the new value whenever the entry is (re)loaded. */
  subscribe(id: number, listener: Listener): () => void;
  /** Follow library events; returns the unsubscribe function. */
  start(): () => void;
  /** Revoke every URL and stop following events. */
  dispose(): void;
}

export interface CoverCacheOptions {
  /** Bound for entries nobody is subscribed to (subscribed entries are pinned and may exceed it). */
  max?: number;
  /** Cover reader; defaults to Repository.readCover (shared lock). Injectable for tests. */
  readCover?: (id: number) => Promise<Uint8Array | null>;
  createUrl?: (blob: Blob) => string;
  revokeUrl?: (url: string) => void;
}

export function createCoverCache(
  lib: Pick<Library, 'db' | 'covers' | 'events'>,
  opts: CoverCacheOptions = {},
): CoverCache {
  const readCover = opts.readCover ?? ((id: number) => new Repository(lib).readCover(id));
  const max = opts.max ?? 300;
  const createUrl = opts.createUrl ?? ((b: Blob) => URL.createObjectURL(b));
  const revokeUrl = opts.revokeUrl ?? ((u: string) => URL.revokeObjectURL(u));
  const entries = new Map<number, string | null>(); // insertion order = LRU order
  const pending = new Map<number, Promise<string | null>>();
  const versions = new Map<number, number>();
  const subscribers = new Map<number, Set<Listener>>();
  let globalVersion = 0;
  let unsubscribeEvents: (() => void) | null = null;
  let disposed = false;

  const version = (id: number) => `${globalVersion}:${versions.get(id) ?? 0}`;
  const revoke = (url: string | null | undefined) => {
    if (url) revokeUrl(url);
  };
  const notify = (id: number, url: string | null) => {
    for (const l of subscribers.get(id) ?? []) l(url);
  };
  /**
   * Every eviction is deferred to a macrotask, so the continuations of requests that already
   * resolved (and run as microtasks) receive live URLs whatever runs in between.
   */
  let evictScheduled = false;
  const scheduleEvict = () => {
    if (evictScheduled) return;
    evictScheduled = true;
    setTimeout(() => {
      evictScheduled = false;
      if (!disposed) evict();
    }, 0);
  };

  /** Evict the oldest unpinned entries beyond `max`; `keep` (the entry being returned) stays. */
  const evict = (keep?: number) => {
    for (const [id, url] of entries) {
      if (entries.size <= max) break;
      if (id === keep || subscribers.get(id)?.size) continue; // being returned / on screen
      entries.delete(id);
      revoke(url);
    }
  };

  function request(id: number): Promise<string | null> {
    if (entries.has(id)) {
      const url = entries.get(id)!;
      entries.delete(id); // touch
      entries.set(id, url);
      return Promise.resolve(url);
    }
    const running = pending.get(id);
    if (running) return running;
    const started = version(id);
    const p = readCover(id)
      .then((bytes): string | null | Promise<string | null> => {
        if (disposed) return null;
        if (version(id) !== started) {
          pending.delete(id);
          return request(id); // invalidated while reading: retry with fresh data
        }
        const url = bytes
          ? createUrl(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }))
          : null;
        entries.set(id, url);
        // Evict after the callers of this and any concurrent request got their URLs (their
        // continuations run first), so no request resolves with an already-revoked URL. Callers
        // that keep a URL longer must subscribe (subscribed entries are pinned).
        scheduleEvict();
        notify(id, url);
        return url;
      })
      .finally(() => {
        if (pending.get(id) === p) pending.delete(id);
      });
    pending.set(id, p);
    return p;
  }

  /** Background reload for subscribers: a failure is reported to them, never left unhandled. */
  function refresh(id: number) {
    request(id).catch((e: unknown) => {
      console.warn('Cover could not be loaded', e);
      if (!disposed) notify(id, null);
    });
  }

  function invalidate(id: number) {
    versions.set(id, (versions.get(id) ?? 0) + 1);
    if (entries.has(id)) {
      revoke(entries.get(id));
      entries.delete(id);
    }
    if (subscribers.get(id)?.size) refresh(id);
  }

  function invalidateAll() {
    globalVersion++;
    for (const url of entries.values()) revoke(url);
    entries.clear();
    for (const [id, subs] of subscribers) if (subs.size) refresh(id);
  }

  return {
    request,
    peek: (id) => entries.get(id),
    subscribe(id, listener) {
      const set = subscribers.get(id) ?? new Set<Listener>();
      set.add(listener);
      subscribers.set(id, set);
      return () => {
        set.delete(listener);
        if (set.size === 0) {
          subscribers.delete(id);
          scheduleEvict(); // no longer pinned: restore the bound (after pending deliveries)
        }
      };
    },
    start() {
      unsubscribeEvents?.();
      const stop = lib.events.subscribe((event) => {
        if (event.kind === 'challenges') return;
        if (event.ids) event.ids.forEach(invalidate);
        else invalidateAll();
      });
      unsubscribeEvents = stop;
      // Each cleanup stops only its own subscription (an older cleanup can't stop a newer one).
      return () => {
        stop();
        if (unsubscribeEvents === stop) unsubscribeEvents = null;
      };
    },
    dispose() {
      disposed = true;
      unsubscribeEvents?.();
      unsubscribeEvents = null;
      for (const url of entries.values()) revoke(url);
      entries.clear();
      subscribers.clear();
    },
  };
}

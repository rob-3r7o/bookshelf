import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DbClient,
  DbInUseError,
  DbUnavailableError,
  isFileStillHeld,
  DbRemoteError,
  mapDatabaseOpenError,
  PRIVATE_BROWSING_MESSAGE,
} from '../../src/database/db-client';

describe('database open errors', () => {
  it('maps WebKit OPFS transient failures to the unavailable state message', () => {
    const error = new DOMException(
      'createSyncAccessHandle: unknown transient reason',
      'UnknownError',
    );

    const mapped = mapDatabaseOpenError(error);

    expect(mapped).toBeInstanceOf(DbUnavailableError);
    expect((mapped as DbUnavailableError).reason).toBe(PRIVATE_BROWSING_MESSAGE);
  });

  it('maps a serialized worker transient failure to the unavailable state message', () => {
    const remote = new DbRemoteError({
      name: 'UnknownError',
      message: 'The operation failed for an unknown transient reason (e.g. out of memory).',
    });

    const mapped = mapDatabaseOpenError(remote);

    expect(mapped).toBeInstanceOf(DbUnavailableError);
    expect((mapped as DbUnavailableError).reason).toBe(PRIVATE_BROWSING_MESSAGE);
  });

  it('preserves unrelated database failures', () => {
    const error = new Error('database worker failed');
    expect(mapDatabaseOpenError(error)).toBe(error);
  });
});

describe('opening while the previous page still holds the file', () => {
  const held = {
    type: 'failed' as const,
    error: {
      name: 'NoModificationAllowedError',
      message:
        "Failed to execute 'createSyncAccessHandle' on 'FileSystemFileHandle': Access Handles cannot be created if there is another open Access Handle",
    },
  };
  const ready = { type: 'ready' as const, info: { sqliteVersion: 'test' } };

  /** A Web Locks mock that tracks the lock: `held()` is true from the grant until its release. */
  function fakeNavigator({ available = true }: { available?: boolean } = {}) {
    const state = { requests: 0, granted: 0, held: false };
    vi.stubGlobal('navigator', {
      locks: {
        request: (
          _name: string,
          _o: unknown,
          cb: (lock: object | null) => Promise<void> | void,
        ) => {
          state.requests++;
          if (!available) return Promise.resolve(cb(null));
          state.granted++;
          state.held = true;
          return Promise.resolve(cb({})).finally(() => {
            state.held = false;
          });
        },
      },
      storage: { getDirectory: () => Promise.resolve({}) },
    });
    return state;
  }
  function workerSequence(messages: unknown[]) {
    let created = 0;
    const terminated: number[] = [];
    const make = () => {
      const index = created++;
      const worker = {
        onmessage: null as ((ev: { data: unknown }) => void) | null,
        onerror: null,
        onmessageerror: null,
        terminate: () => terminated.push(index),
        postMessage: () => undefined,
      };
      queueMicrotask(() =>
        worker.onmessage?.({ data: messages[Math.min(index, messages.length - 1)] }),
      );
      return worker as unknown as Worker;
    };
    return { make, created: () => created, terminated };
  }
  afterEach(() => vi.unstubAllGlobals());

  it('recognises the transient error', () => {
    expect(isFileStillHeld(new DbRemoteError(held.error))).toBe(true);
    expect(isFileStillHeld(new Error('Access Handles cannot be created if x'))).toBe(true);
    expect(isFileStillHeld(new Error('disk full'))).toBe(false);
  });

  it('retries with a new worker until the file is free', async () => {
    const lock = fakeNavigator();
    const seq = workerSequence([held, held, ready]);
    const client = await DbClient.open(seq.make, { attempts: 5, delayMs: 1 });
    expect(client.closed).toBe(false);
    expect(seq.created()).toBe(3);
    expect(seq.terminated).toEqual([0, 1]);
    // One lock for the whole open: taken once, held through the retries and after success.
    expect(lock.granted).toBe(1);
    expect(lock.held).toBe(true);
    client.close();
    await Promise.resolve();
    await Promise.resolve();
    expect(lock.held).toBe(false);
    expect(seq.terminated).toEqual([0, 1, 2]);
  });

  it('holds the lock while it retries', async () => {
    const lock = fakeNavigator();
    const heldDuringRetries: boolean[] = [];
    const seq = workerSequence([held, held, ready]);
    const make = () => {
      heldDuringRetries.push(lock.held);
      return seq.make();
    };
    const client = await DbClient.open(make, { attempts: 5, delayMs: 1 });
    expect(heldDuringRetries).toEqual([true, true, true]);
    client.close();
    await Promise.resolve();
    await Promise.resolve();
    expect(lock.held).toBe(false);
  });

  it('gives up after the last attempt with the original error', async () => {
    const lock = fakeNavigator();
    const seq = workerSequence([held]);
    await expect(DbClient.open(seq.make, { attempts: 3, delayMs: 1 })).rejects.toMatchObject({
      name: 'NoModificationAllowedError',
    });
    expect(seq.created()).toBe(3);
    // Every worker, the last one too, is terminated and the lock is released.
    expect(seq.terminated).toEqual([0, 1, 2]);
    await Promise.resolve();
    expect(lock.held).toBe(false);
  });

  it('does not retry other failures', async () => {
    const lock = fakeNavigator();
    const seq = workerSequence([{ type: 'failed', error: { name: 'Error', message: 'boom' } }]);
    await expect(DbClient.open(seq.make, { attempts: 5, delayMs: 1 })).rejects.toThrow('boom');
    expect(seq.created()).toBe(1);
    expect(seq.terminated).toEqual([0]);
    await Promise.resolve();
    expect(lock.held).toBe(false);
  });

  it('a denied lock is DbInUseError and no worker is created', async () => {
    const lock = fakeNavigator({ available: false });
    const seq = workerSequence([ready]);
    await expect(DbClient.open(seq.make, { attempts: 5, delayMs: 1 })).rejects.toBeInstanceOf(
      DbInUseError,
    );
    expect(lock.requests).toBe(1);
    expect(seq.created()).toBe(0);
    expect(lock.held).toBe(false);
  });
});

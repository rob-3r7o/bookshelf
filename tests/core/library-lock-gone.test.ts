// A page that has gone away (Safari runs some of its code on) neither takes the library lock, which
// would then belong to the next page, nor takes the loss of its own for a failure.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let leave: (persisted: boolean) => void;
type Locks = typeof import('../../src/core/helpers/backup/backup-general');
let withLibraryLock: Locks['withLibraryLock'];
let withFreeLock: Locks['withFreeLock'];

beforeEach(async () => {
  vi.resetModules();
  const target = new EventTarget();
  vi.stubGlobal('addEventListener', target.addEventListener.bind(target));
  leave = (persisted) =>
    void target.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }));
  ({ withLibraryLock, withFreeLock } =
    await import('../../src/core/helpers/backup/backup-general'));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** What a promise has come to after a while. */
const outcome = (promise: Promise<unknown>) =>
  Promise.race([
    promise.then(
      () => 'done',
      () => 'failed',
    ),
    new Promise((resolve) => setTimeout(() => resolve('waits'), 20)),
  ]);

it('asks for nothing any more', async () => {
  const work = vi.fn(() => Promise.resolve());
  leave(true); // kept for "Back": it can come back
  expect(await outcome(withLibraryLock(work))).toBe('done');
  leave(false);
  expect(await outcome(withLibraryLock(work))).toBe('waits');
  expect(work).toHaveBeenCalledTimes(1);
});

it('a lock taken away with the page is no failure; any other rejection is', async () => {
  let reject!: (reason: Error) => void;
  const request = () => new Promise((_, no) => (reject = no));
  vi.stubGlobal('navigator', { locks: { request } });
  const early = withLibraryLock(() => Promise.resolve());
  reject(new Error('real'));
  expect(await outcome(early)).toBe('failed');
  const cut = withLibraryLock(() => Promise.resolve());
  leave(false);
  reject(new DOMException('The browsing context is going away', 'AbortError'));
  expect(await outcome(cut)).toBe('waits');
});

it('one that was asked for before and is given afterwards is given back, and nothing is done', async () => {
  let give!: () => Promise<unknown>;
  const request = (_: string, _options: LockOptions, work: (lock: Lock) => Promise<unknown>) =>
    new Promise((resolve, reject) => {
      give = () => work({ name: 'x', mode: 'exclusive' }).then(resolve, reject);
    });
  vi.stubGlobal('navigator', { locks: { request } });
  const work = vi.fn(() => Promise.resolve());
  const waiting = [];
  for (const ask of [withLibraryLock, (fn: typeof work) => withFreeLock('covers', fn)])
    waiting.push({ asked: ask(work), give });
  leave(false);
  for (const { asked, give } of waiting) {
    // The lock is held only as long as this takes.
    expect(await outcome(give())).toBe('done');
    expect(await outcome(asked)).toBe('waits');
  }
  expect(work).not.toHaveBeenCalled();
});

it('a lock that nobody waits for: what is done with it, or that somebody else has it', async () => {
  let isFree = true;
  const request = (_: string, options: LockOptions, work: (lock: Lock | null) => unknown) => {
    expect(options).toEqual({ ifAvailable: true });
    return Promise.resolve(work(isFree ? ({} as Lock) : null));
  };
  vi.stubGlobal('navigator', { locks: { request } });
  const work = vi.fn(() => Promise.resolve('mine'));
  expect(await withFreeLock('covers', work)).toBe('mine');
  isFree = false;
  expect(await withFreeLock('covers', work)).toBe('elsewhere');
  expect(work).toHaveBeenCalledTimes(1);
});

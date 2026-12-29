// A page that has gone away (Safari runs some of its code on) neither takes the library lock, which
// would then belong to the next page, nor takes the loss of its own for a failure.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let leave: (persisted: boolean) => void;
let withLibraryLock: typeof import('../../src/core/helpers/backup/backup-general').withLibraryLock;

beforeEach(async () => {
  vi.resetModules();
  const target = new EventTarget();
  vi.stubGlobal('addEventListener', target.addEventListener.bind(target));
  leave = (persisted) =>
    void target.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }));
  ({ withLibraryLock } = await import('../../src/core/helpers/backup/backup-general'));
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

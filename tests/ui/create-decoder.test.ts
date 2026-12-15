import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDecoder } from '../../src/ui/barcode-scanner-screen/create-decoder';

// A worker that never answers 'init', like a wasm download that hangs.
function stubSilentWorker() {
  const terminate = vi.fn();
  class SilentWorker {
    onmessage: unknown = null;
    onerror: unknown = null;
    postMessage = vi.fn();
    terminate = terminate;
  }
  vi.stubGlobal('Worker', SilentWorker);
  return terminate;
}

afterEach(() => vi.unstubAllGlobals());

describe('createDecoder', () => {
  it('terminates the worker when aborted while it is still loading', async () => {
    const terminate = stubSilentWorker();
    const controller = new AbortController();
    const pending = createDecoder({ forceFallback: true, signal: controller.signal });
    const outcome = expect(pending).rejects.toBeInstanceOf(Error);
    await Promise.resolve();
    controller.abort();
    await outcome;
    expect(terminate).toHaveBeenCalled();
  });

  it('does not create a worker when already aborted', async () => {
    const terminate = stubSilentWorker();
    const controller = new AbortController();
    controller.abort();
    await expect(
      createDecoder({ forceFallback: true, signal: controller.signal }),
    ).rejects.toThrow();
    expect(terminate).not.toHaveBeenCalled();
  });
});

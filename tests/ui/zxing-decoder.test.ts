import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZxingWorkerDecoder } from '../../src/ui/barcode-scanner-screen/zxing-decoder';
import type {
  WorkerRequest,
  WorkerResponse,
} from '../../src/ui/barcode-scanner-screen/zxing-messages';

// A worker whose init reply says whether it can convert bitmaps; it records what it is sent.
function stubWorker(acceptsBitmaps: boolean) {
  const sent: { message: WorkerRequest; transfer: Transferable[] }[] = [];
  class FakeWorker {
    onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
    onerror: unknown = null;
    terminate = vi.fn();
    postMessage(message: WorkerRequest, transfer: Transferable[] = []) {
      sent.push({ message, transfer });
      const reply = (data: WorkerResponse) =>
        queueMicrotask(() => this.onmessage?.({ data } as MessageEvent<WorkerResponse>));
      if (message.type === 'init') reply({ type: 'ready', acceptsBitmaps });
      else if (message.type === 'decode') reply({ type: 'result', id: message.id, codes: [] });
    }
  }
  vi.stubGlobal('Worker', FakeWorker);
  return sent;
}

afterEach(() => vi.unstubAllGlobals());

describe('ZxingWorkerDecoder handshake', () => {
  it('takes acceptsBitmaps from the worker, not from the page', async () => {
    // The page has OffscreenCanvas, the worker says it cannot use it.
    vi.stubGlobal('OffscreenCanvas', class {});
    stubWorker(false);
    const decoder = new ZxingWorkerDecoder();
    await decoder.load();
    expect(decoder.acceptsBitmaps).toBe(false);
  });

  it('reports true when the worker can convert bitmaps', async () => {
    stubWorker(true);
    const decoder = new ZxingWorkerDecoder();
    await decoder.load();
    expect(decoder.acceptsBitmaps).toBe(true);
  });

  it('transfers the pixel buffer of ImageData frames', async () => {
    const sent = stubWorker(false);
    const decoder = new ZxingWorkerDecoder();
    await decoder.load();
    const pixels = { width: 1, height: 1, data: new Uint8ClampedArray(4) } as ImageData;
    await decoder.decode(pixels);
    const decode = sent.find((s) => s.message.type === 'decode');
    expect(decode?.transfer).toEqual([pixels.data.buffer]);
  });
});

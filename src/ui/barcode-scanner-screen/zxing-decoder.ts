import { devToolsEnabled } from '../../core/helpers/dev-tools';
import { DecoderLoadError, releaseFrame, type BarcodeDecoder, type Frame } from './decoder';
import type { WorkerRequest, WorkerResponse } from './zxing-messages';

interface Pending {
  resolve: (codes: string[]) => void;
  reject: (error: Error) => void;
}

/** zxing-wasm running in a dedicated worker. Frames are transferred, not copied. */
export class ZxingWorkerDecoder implements BarcodeDecoder {
  readonly kind = 'zxing';
  private bitmapsOk = false;
  private readonly worker: Worker;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private disposed = false;
  private readonly ready: Promise<void>;
  private rejectReady: (error: Error) => void = () => undefined;

  constructor() {
    // The URL must stay inline in this call for Vite to bundle the worker.
    this.worker = new Worker(new URL('./zxing-worker.ts', import.meta.url), { type: 'module' });
    this.ready = new Promise<void>((resolve, reject) => {
      this.rejectReady = reject;
      this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        switch (msg.type) {
          case 'ready':
            this.bitmapsOk = msg.acceptsBitmaps;
            resolve();
            break;
          case 'init-failed':
            reject(new DecoderLoadError(msg.message));
            break;
          case 'result':
            this.settle(msg.id)?.resolve(msg.codes);
            break;
          case 'error':
            this.settle(msg.id)?.reject(new Error(msg.message));
            break;
        }
      };
      this.worker.onerror = (event) => {
        const error = new DecoderLoadError(event.message);
        reject(error);
        for (const p of this.pending.values()) p.reject(error);
        this.pending.clear();
      };
    });
    // The rejection is reported through load()/decode(); avoid an unhandled-rejection warning.
    this.ready.catch(() => undefined);
    // Dev builds only: lets e2e tests make the worker behave like old iOS (no OffscreenCanvas).
    const hideOffscreen =
      devToolsEnabled && new URLSearchParams(location.search).has('noOffscreen');
    this.post({ type: 'init', hideOffscreen });
  }

  /**
   * The worker converts bitmaps with OffscreenCanvas and says in its 'ready' reply whether it
   * can; otherwise frames must be sent as ImageData. Only meaningful after load() resolved.
   */
  get acceptsBitmaps(): boolean {
    return this.bitmapsOk;
  }

  /** Resolves when the wasm module is loaded; rejects with DecoderLoadError otherwise. */
  load(): Promise<void> {
    return this.ready;
  }

  async decode(frame: Frame): Promise<string[]> {
    try {
      await this.ready;
      if (this.disposed) throw new Error('Decoder was disposed');
    } catch (e) {
      releaseFrame(frame);
      throw e;
    }
    const id = this.nextId++;
    return new Promise<string[]>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      // ImageBitmap transfers itself; ImageData transfers its pixel buffer.
      const transfer: Transferable[] = 'close' in frame ? [frame] : [frame.data.buffer];
      this.post({ type: 'decode', id, frame }, transfer);
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.worker.terminate();
    const error = new Error('Decoder was disposed');
    // A worker that never answered 'init' must not leave load() pending forever.
    this.rejectReady(error);
    for (const p of this.pending.values()) p.reject(error);
    this.pending.clear();
  }

  private post(message: WorkerRequest, transfer: Transferable[] = []): void {
    this.worker.postMessage(message, transfer);
  }

  private settle(id: number): Pending | undefined {
    const p = this.pending.get(id);
    this.pending.delete(id);
    return p;
  }
}

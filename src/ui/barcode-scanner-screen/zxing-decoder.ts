import { DecoderLoadError, type BarcodeDecoder, type Frame } from './decoder';
import type { WorkerRequest, WorkerResponse } from './zxing-messages';

interface Pending {
  resolve: (codes: string[]) => void;
  reject: (error: Error) => void;
}

/** zxing-wasm running in a dedicated worker. Frames are transferred, not copied. */
export class ZxingWorkerDecoder implements BarcodeDecoder {
  readonly kind = 'zxing';
  private readonly worker: Worker;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private disposed = false;
  private readonly ready: Promise<void>;

  constructor() {
    this.worker = new Worker(new URL('./zxing-worker.ts', import.meta.url), { type: 'module' });
    this.ready = new Promise<void>((resolve, reject) => {
      this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        switch (msg.type) {
          case 'ready':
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
    this.post({ type: 'init' });
  }

  /** Resolves when the wasm module is loaded; rejects with DecoderLoadError otherwise. */
  load(): Promise<void> {
    return this.ready;
  }

  async decode(frame: Frame): Promise<string[]> {
    await this.ready;
    if (this.disposed) throw new Error('Decoder was disposed');
    const id = this.nextId++;
    return new Promise<string[]>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      // ImageData transfers its pixel buffer; ImageBitmap transfers itself.
      const transfer: Transferable[] = frame instanceof ImageData ? [frame.data.buffer] : [frame];
      this.post({ type: 'decode', id, frame }, transfer);
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.worker.terminate();
    const error = new Error('Decoder was disposed');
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

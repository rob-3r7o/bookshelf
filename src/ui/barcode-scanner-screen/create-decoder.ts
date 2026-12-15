import type { BarcodeDecoder } from './decoder';
import { NativeBarcodeDecoder } from './native-decoder';
import { ZxingWorkerDecoder } from './zxing-decoder';

export interface CreateDecoderOptions {
  /** Skip BarcodeDetector and use zxing-wasm even where the browser has the native API. */
  forceFallback?: boolean;
  /** Aborting disposes the worker at once, even while it is still loading, and rejects. */
  signal?: AbortSignal;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Decoder creation was aborted', 'AbortError');
}

/** Native BarcodeDetector (EAN-13) when available, else zxing-wasm in a worker. */
export async function createDecoder(options: CreateDecoderOptions = {}): Promise<BarcodeDecoder> {
  const { signal } = options;
  throwIfAborted(signal);
  if (!options.forceFallback) {
    const native = await NativeBarcodeDecoder.create();
    throwIfAborted(signal);
    if (native) return native;
  }
  const decoder = new ZxingWorkerDecoder();
  const abort = () => decoder.dispose();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    await decoder.load();
    throwIfAborted(signal);
  } catch (e) {
    decoder.dispose();
    throw e;
  } finally {
    signal?.removeEventListener('abort', abort);
  }
  return decoder;
}

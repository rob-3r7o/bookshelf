import type { BarcodeDecoder } from './decoder';
import { NativeBarcodeDecoder } from './native-decoder';
import { ZxingWorkerDecoder } from './zxing-decoder';

export interface CreateDecoderOptions {
  /** Skip BarcodeDetector and use zxing-wasm even where the browser has the native API. */
  forceFallback?: boolean;
}

/** Native BarcodeDetector (EAN-13) when available, else zxing-wasm in a worker. */
export async function createDecoder(options: CreateDecoderOptions = {}): Promise<BarcodeDecoder> {
  if (!options.forceFallback) {
    const native = await NativeBarcodeDecoder.create();
    if (native) return native;
  }
  const decoder = new ZxingWorkerDecoder();
  try {
    await decoder.load();
  } catch (e) {
    decoder.dispose();
    throw e;
  }
  return decoder;
}

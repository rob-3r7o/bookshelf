export type Frame = ImageBitmap | ImageData;

export interface BarcodeDecoder {
  /** Which implementation is in use; shown in the dev screen. */
  readonly kind: 'native' | 'zxing';
  /** Returns the text of every EAN-13 found in the frame (not yet checked for ISBN-ness). */
  decode(frame: Frame): Promise<string[]>;
  /** Releases the worker or other resources. Safe to call more than once. */
  dispose(): void;
}

export class DecoderLoadError extends Error {
  constructor(cause: unknown) {
    super('The barcode decoder could not be loaded.', { cause });
    this.name = 'DecoderLoadError';
  }
}

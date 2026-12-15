export type Frame = ImageBitmap | ImageData;

export interface BarcodeDecoder {
  /** Which implementation is in use; shown in the dev screen. */
  readonly kind: 'native' | 'zxing';
  /** False when frames must be sent as ImageData (e.g. a worker without OffscreenCanvas). */
  readonly acceptsBitmaps: boolean;
  /**
   * Returns the text of every EAN-13 found in the frame (not yet checked for ISBN-ness).
   * Takes ownership of the frame: an ImageBitmap is closed or transferred, also on errors.
   */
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

/** Closes an ImageBitmap; ImageData needs no release. Closing a transferred bitmap is a no-op. */
export function releaseFrame(frame: Frame): void {
  if ('close' in frame) frame.close();
}

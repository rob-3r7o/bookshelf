import { releaseFrame, type BarcodeDecoder, type Frame } from './decoder';

// Minimal typing for the Shape Detection API, which lib.dom does not include.
interface DetectedBarcodeLike {
  rawValue: string;
  format: string;
}
interface BarcodeDetectorLike {
  detect(image: ImageBitmapSource): Promise<DetectedBarcodeLike[]>;
}
interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats(): Promise<string[]>;
}

function nativeConstructor(): BarcodeDetectorConstructor | null {
  if (!('BarcodeDetector' in globalThis)) return null;
  return (globalThis as unknown as { BarcodeDetector: BarcodeDetectorConstructor }).BarcodeDetector;
}

export class NativeBarcodeDecoder implements BarcodeDecoder {
  readonly kind = 'native';
  readonly acceptsBitmaps = true;
  private readonly detector: BarcodeDetectorLike;

  private constructor(detector: BarcodeDetectorLike) {
    this.detector = detector;
  }

  /** Null when BarcodeDetector is missing or does not support EAN-13. */
  static async create(): Promise<NativeBarcodeDecoder | null> {
    const Detector = nativeConstructor();
    if (!Detector) return null;
    try {
      const formats = await Detector.getSupportedFormats();
      if (!formats.includes('ean_13')) return null;
      return new NativeBarcodeDecoder(new Detector({ formats: ['ean_13'] }));
    } catch {
      return null;
    }
  }

  async decode(frame: Frame): Promise<string[]> {
    try {
      const found = await this.detector.detect(frame);
      return found.filter((b) => b.format === 'ean_13').map((b) => b.rawValue);
    } finally {
      releaseFrame(frame);
    }
  }

  dispose(): void {}
}

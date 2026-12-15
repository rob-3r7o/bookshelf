import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { NativeBarcodeDecoder } from '../../src/ui/barcode-scanner-screen/native-decoder';

// The real BarcodeDetector is missing from Linux Chromium and Firefox, so this decoder is
// tested against a mock here. Behaviour on real hardware is part of the owner device test (P0-12).

interface MockDetector {
  detect: Mock<(image: unknown) => Promise<{ rawValue: string; format: string }[]>>;
}

function installDetector(
  formats: string[] | Error,
  detections: { rawValue: string; format: string }[] = [],
) {
  const instances: { options: unknown; detector: MockDetector }[] = [];
  class FakeDetector {
    static getSupportedFormats = vi.fn(() =>
      formats instanceof Error ? Promise.reject(formats) : Promise.resolve(formats),
    );
    readonly detect: MockDetector['detect'] = vi.fn(() => Promise.resolve(detections));
    constructor(options?: unknown) {
      instances.push({ options, detector: this });
    }
  }
  vi.stubGlobal('BarcodeDetector', FakeDetector);
  return { FakeDetector, instances };
}

function bitmap() {
  return { close: vi.fn(), width: 1, height: 1 } as unknown as ImageBitmap & { close: Mock };
}

afterEach(() => vi.unstubAllGlobals());

describe('NativeBarcodeDecoder.create', () => {
  it('returns null without BarcodeDetector', async () => {
    expect(await NativeBarcodeDecoder.create()).toBeNull();
  });

  it('returns null when ean_13 is not a supported format', async () => {
    installDetector(['qr_code', 'code_128']);
    expect(await NativeBarcodeDecoder.create()).toBeNull();
  });

  it('returns null when getSupportedFormats fails', async () => {
    installDetector(new Error('boom'));
    expect(await NativeBarcodeDecoder.create()).toBeNull();
  });

  it('asks only for ean_13', async () => {
    const { instances } = installDetector(['qr_code', 'ean_13']);
    const decoder = await NativeBarcodeDecoder.create();
    expect(decoder?.kind).toBe('native');
    expect(instances).toHaveLength(1);
    expect(instances[0]?.options).toEqual({ formats: ['ean_13'] });
  });
});

describe('NativeBarcodeDecoder.decode', () => {
  it('maps detections to text and keeps only ean_13', async () => {
    installDetector(
      ['ean_13'],
      [
        { rawValue: '9780306406157', format: 'ean_13' },
        { rawValue: 'https://example.com', format: 'qr_code' },
        { rawValue: '4006381333931', format: 'ean_13' },
      ],
    );
    const decoder = await NativeBarcodeDecoder.create();
    expect(await decoder?.decode(bitmap())).toEqual(['9780306406157', '4006381333931']);
  });

  it('closes the bitmap after detection', async () => {
    installDetector(['ean_13']);
    const decoder = await NativeBarcodeDecoder.create();
    const frame = bitmap();
    await decoder?.decode(frame);
    expect(frame.close).toHaveBeenCalledTimes(1);
  });

  it('closes the bitmap when detection throws', async () => {
    const { instances } = installDetector(['ean_13']);
    const decoder = await NativeBarcodeDecoder.create();
    instances[0]?.detector.detect.mockRejectedValue(new Error('detect failed'));
    const frame = bitmap();
    await expect(decoder?.decode(frame)).rejects.toThrow('detect failed');
    expect(frame.close).toHaveBeenCalledTimes(1);
  });

  it('accepts ImageData frames', async () => {
    const { instances } = installDetector(
      ['ean_13'],
      [{ rawValue: '9780306406157', format: 'ean_13' }],
    );
    const decoder = await NativeBarcodeDecoder.create();
    const pixels = { width: 1, height: 1, data: new Uint8ClampedArray(4) } as ImageData;
    expect(await decoder?.decode(pixels)).toEqual(['9780306406157']);
    expect(instances[0]?.detector.detect).toHaveBeenCalledWith(pixels);
  });
});

import { encode } from 'blurhash';
import { describe, expect, it, vi } from 'vitest';
import {
  blurHashCanvasSize,
  encodeBlurHash,
  encodeBlurHashFromPixels,
} from '../../../src/core/helpers/blur-hash-encode';
import { decodeBlurHash } from '../../../src/ui/common/blur-hash';

/** Deterministic synthetic RGBA image: a diagonal gradient with a bright block. */
function syntheticPixels(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const block = x > width / 2 && y < height / 2;
      rgba[i] = block ? 250 : Math.round((255 * x) / width);
      rgba[i + 1] = block ? 240 : Math.round((255 * y) / height);
      rgba[i + 2] = block ? 20 : 90;
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

describe('encodeBlurHashFromPixels', () => {
  it.each([
    [100, 150],
    [100, 100],
    [40, 60],
    [7, 3],
    [1, 1],
  ])('matches the blurhash package with 2×2 components for %i×%i', (w, h) => {
    const pixels = syntheticPixels(w, h);
    const hash = encodeBlurHashFromPixels(pixels, w, h);
    expect(hash).toBe(encode(pixels, w, h, 2, 2));
    // 1 size + 1 max AC + 4 DC + 3 AC components × 2
    expect(hash).toHaveLength(12);
  });

  it('gives a solid colour its colour back when decoded', () => {
    const w = 20;
    const h = 30;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < rgba.length; i += 4) rgba.set([200, 30, 60, 255], i);
    const decoded = decodeBlurHash(encodeBlurHashFromPixels(rgba, w, h), 1, 1)!;
    const [r = 0, g = 0, b = 0] = decoded;
    // Roughly, not exactly: the blurhash package itself decodes this hash's 1x1 pixel as
    // (215, 32, 64), because of its quantisation. Exact parity is checked against `encode` above.
    expect(Math.abs(r - 200)).toBeLessThanOrEqual(20);
    expect(Math.abs(g - 30)).toBeLessThanOrEqual(20);
    expect(Math.abs(b - 60)).toBeLessThanOrEqual(20);
  });
});

describe('blurHashCanvasSize', () => {
  it('scales a larger image to width 100 with proportional height', () => {
    expect(blurHashCanvasSize(683, 1024)).toEqual({ width: 100, height: 150 });
    expect(blurHashCanvasSize(1000, 500)).toEqual({ width: 100, height: 50 });
    expect(blurHashCanvasSize(3000, 4000)).toEqual({ width: 100, height: 133 });
  });

  it('keeps width 100 as it is', () => {
    expect(blurHashCanvasSize(100, 160)).toEqual({ width: 100, height: 160 });
  });

  it('never enlarges a smaller image', () => {
    expect(blurHashCanvasSize(50, 80)).toEqual({ width: 50, height: 80 });
    expect(blurHashCanvasSize(1, 1)).toEqual({ width: 1, height: 1 });
  });

  it('never goes below one pixel of height', () => {
    expect(blurHashCanvasSize(1000, 1)).toEqual({ width: 100, height: 1 });
  });
});

describe('encodeBlurHash', () => {
  it('returns null for garbage bytes (no decoder in jsdom)', async () => {
    expect(await encodeBlurHash(new Uint8Array([1, 2, 3, 4, 5]))).toBeNull();
    expect(await encodeBlurHash(new Blob(['not an image']))).toBeNull();
  });

  it('returns null when the browser rejects the image', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('The source is invalid')));
    try {
      expect(await encodeBlurHash(new Uint8Array([1, 2, 3]))).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('draws the bitmap at the downscaled size, closes it and encodes the pixels', async () => {
    const pixels = syntheticPixels(100, 150);
    const close = vi.fn();
    const drawImage = vi.fn();
    const context = {
      drawImage,
      getImageData: vi.fn(() => ({ data: pixels })),
    };
    class FakeCanvas {
      constructor(
        readonly width: number,
        readonly height: number,
      ) {}
      getContext = vi.fn(() => context);
    }
    const bitmap = { width: 683, height: 1024, close };
    const createImageBitmap = vi.fn(() => Promise.resolve(bitmap));
    vi.stubGlobal('createImageBitmap', createImageBitmap);
    vi.stubGlobal('OffscreenCanvas', FakeCanvas);
    try {
      const hash = await encodeBlurHash(new Uint8Array([1, 2, 3]));
      expect(hash).toBe(encode(pixels, 100, 150, 2, 2));
      expect(createImageBitmap).toHaveBeenCalledWith(expect.any(Blob), {
        imageOrientation: 'from-image',
      });
      expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 100, 150);
      expect(context.getImageData).toHaveBeenCalledWith(0, 0, 100, 150);
      expect(context).toMatchObject({ imageSmoothingEnabled: true, imageSmoothingQuality: 'high' });
      expect(close).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('returns null and still closes the bitmap when there is no 2d context', async () => {
    const close = vi.fn();
    class NoContextCanvas {
      getContext = () => null;
    }
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 10, height: 10, close }));
    vi.stubGlobal('OffscreenCanvas', NoContextCanvas);
    try {
      expect(await encodeBlurHash(new Uint8Array([1]))).toBeNull();
      expect(close).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

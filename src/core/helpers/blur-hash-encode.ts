// Port of `createBlurHash` in lib/core/helpers/helpers.dart:27-70. Dart decodes the image natively
// at a target width of 100 (never enlarged) and encodes the 2×2 blurhash from those pixels; here
// the browser decodes and a canvas does the downscale. The hashes differ slightly from
// blurhash_dart's (different resampling), which is not a defect. Decoding lives in
// src/ui/common/blur-hash.ts. Main thread only: it takes a few ms.
import { encode } from 'blurhash';
import { BLUR_HASH_X, BLUR_HASH_Y } from '../constants/constants';

/** Width the image is decoded at before encoding (`targetWidth: 100` in Dart). */
export const BLUR_HASH_TARGET_WIDTH = 100;

/** Canvas size for a `width` × `height` image: at most 100 wide, proportional, never enlarged. */
export function blurHashCanvasSize(
  width: number,
  height: number,
): { width: number; height: number } {
  const scaledWidth = Math.min(BLUR_HASH_TARGET_WIDTH, width);
  return { width: scaledWidth, height: Math.max(1, Math.round((height * scaledWidth) / width)) };
}

/** The 2×2 blurhash of straight RGBA pixels (`rgba.length` must be `width * height * 4`). */
export function encodeBlurHashFromPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string {
  return encode(rgba, width, height, BLUR_HASH_X, BLUR_HASH_Y);
}

type Canvas2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function createContext(width: number, height: number): Canvas2D | null {
  if (typeof OffscreenCanvas === 'function') {
    try {
      const context = new OffscreenCanvas(width, height).getContext('2d', {
        willReadFrequently: true,
      });
      if (context) return context;
    } catch {
      // Falls back to a DOM canvas below.
    }
  }
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: true });
}

/**
 * The 2×2 blurhash of an encoded image (JPEG, PNG, WebP, …), or null when the browser can't decode
 * it or anything else goes wrong (as in Dart, where every failure returns null).
 */
export async function encodeBlurHash(bytes: Uint8Array | Blob): Promise<string | null> {
  let bitmap: ImageBitmap | null = null;
  try {
    if (typeof createImageBitmap !== 'function') return null;
    const blob = bytes instanceof Blob ? bytes : new Blob([bytes as Uint8Array<ArrayBuffer>]);
    // Same decode as resize-cover.ts: applies the EXIF orientation, so a phone photo is not sideways.
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    if (bitmap.width < 1 || bitmap.height < 1) return null;
    const size = blurHashCanvasSize(bitmap.width, bitmap.height);
    const context = createContext(size.width, size.height);
    if (!context) return null;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const { data } = context.getImageData(0, 0, size.width, size.height);
    return encodeBlurHashFromPixels(data, size.width, size.height);
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}

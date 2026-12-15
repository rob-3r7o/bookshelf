// Blurhash decoding for the book screen background and the edit preview (decode only; encoding
// comes with Phase 3). Port of the decode use in lib/ui/common/blur_hash_background.dart.
import { decode, isBlurhashValid } from 'blurhash';

/** RGBA pixels of `hash` at width×height, or null when the hash is not valid. */
export function decodeBlurHash(
  hash: string,
  width: number,
  height: number,
): Uint8ClampedArray | null {
  if (!isBlurhashValid(hash).result) return null;
  try {
    return decode(hash, width, height);
  } catch {
    return null;
  }
}

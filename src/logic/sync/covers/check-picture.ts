// Whether this browser can show a picture that comes from another device (covers-round.ts). One that is
// too large is not even tried: decoded, 12 million pixels take 48 MB.
import { encodeBlurHash } from '../../../core/helpers/blur-hash-encode';
import type { CheckPicture } from './covers-round';
import { pictureSize } from './picture-size';

const MAX_SIDE = 4096;
const MAX_PIXELS = 12_000_000;

export const isShowable = (bytes: Uint8Array): boolean => {
  const size = pictureSize(bytes);
  return (
    size !== null &&
    size.width <= MAX_SIDE &&
    size.height <= MAX_SIDE &&
    size.width * size.height <= MAX_PIXELS
  );
};

export const checkPicture: CheckPicture = async (bytes) => {
  const blurHash = isShowable(bytes) ? await encodeBlurHash(bytes) : null;
  return blurHash === null ? null : { blurHash };
};

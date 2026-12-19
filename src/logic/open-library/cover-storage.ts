// Storage format of an Open Library cover (contract 10 "Storage format"): the bytes are stored as
// received when they are a JPEG whose longer side is at most 1024 px; anything else (PNG, GIF,
// WebP, larger JPEGs) is re-encoded by `reencode` (`resizeCoverToJpeg`, injected because it needs
// the DOM).
import { COVER_MAX_SIDE } from '../../ui/add-book-screen/resize-cover';
import type { DownloadedCover } from './download-cover';

function hasJpegSignature(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** True when `cover` can be stored unchanged. */
export function isStorableAsReceived(cover: DownloadedCover): boolean {
  return (
    (cover.contentType === 'image/jpeg' || cover.contentType === 'image/jpg') &&
    hasJpegSignature(cover.bytes) &&
    Math.max(cover.width, cover.height) <= COVER_MAX_SIDE
  );
}

export async function coverBytesForStorage(
  cover: DownloadedCover,
  reencode: (image: Blob) => Promise<Uint8Array>,
): Promise<Uint8Array> {
  if (isStorableAsReceived(cover)) return cover.bytes;
  return reencode(new Blob([new Uint8Array(cover.bytes)], { type: cover.contentType }));
}

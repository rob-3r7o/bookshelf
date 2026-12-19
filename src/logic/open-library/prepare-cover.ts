// A downloaded Open Library cover made ready for the draft (plans/phase-3.md contracts 1 and 10):
// the bytes in the storage format and their blurhash, computed from those same bytes. A null hash
// means the image could not be encoded, never that encoding was skipped.
import { encodeBlurHash } from '../../core/helpers/blur-hash-encode';
import { resizeCoverToJpeg } from '../../ui/add-book-screen/resize-cover';
import { coverBytesForStorage } from './cover-storage';
import type { DownloadedCover } from './download-cover';

export interface PreparedCover {
  bytes: Uint8Array;
  blurHash: string | null;
}

export async function prepareDownloadedCover(cover: DownloadedCover): Promise<PreparedCover> {
  const bytes = await coverBytesForStorage(cover, resizeCoverToJpeg);
  return { bytes, blurHash: await encodeBlurHash(bytes) };
}

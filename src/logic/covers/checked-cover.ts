// The one check of every cover the search offers or takes: a shop's "no cover" picture answers with
// 200 like a real one (plans/phase-11.md, decision 3).
import type { DownloadedCover } from '../open-library/download-cover';

export const MAX_COVER_BYTES = 15 * 1024 * 1024;
export const MIN_COVER_SIDE = 100;

/** The cover, or null when it is none: not an image, too large or small, or a known placeholder. */
export function checkedCover(cover: DownloadedCover): Promise<DownloadedCover | null> {
  throw new Error(`not built yet: ${cover.contentType}`);
}

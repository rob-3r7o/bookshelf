// The shops asked by ISBN (no Dart counterpart). Their answer is the picture itself.
import type { DecodeImage } from '../open-library/decode-image';
import type { CoverDownloadResult } from '../open-library/download-cover';
import type { Shop, ShopAnswer } from './types';

export interface ShopDeps {
  signal?: AbortSignal;
  fetch?: typeof fetch;
  decode?: DecodeImage;
  /** Asked before every request to a shop; false stops them. */
  allowed?: () => boolean;
}

/** The shops that can be asked about this ISBN. */
export function shopsFor(isbn: string | null): Shop[] {
  throw new Error(`not built yet: ${isbn}`);
}

/** Every shop of `shopsFor`, in the order their answers come. */
export function shopCovers(
  isbn: string,
  deps?: ShopDeps,
): AsyncIterable<{ source: Shop; result: ShopAnswer }> {
  throw new Error(`not built yet: ${isbn} ${String(deps?.signal?.aborted)}`);
}

/** For "Download missing covers": the first good one, the shops in their order. */
export function firstShopCover(isbn: string, deps?: ShopDeps): Promise<CoverDownloadResult> {
  throw new Error(`not built yet: ${isbn} ${String(deps?.signal?.aborted)}`);
}

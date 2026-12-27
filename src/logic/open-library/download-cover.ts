// Cover download with validation (decision 9; Dart's form download had none): status 200,
// `image/*` content type, at least 500 bytes, and the bytes must decode. A cover id ≤ 0 or null,
// a missing or implausible ISBN or edition id and no plausible path mean "no cover" without a
// request.
//
// Result: `found` (bytes as received plus type and pixel size, see `coverBytesForStorage`),
// `not-found` (404, an empty id/ISBN, or a body under 500 bytes: Open Library's placeholder),
// or `error` (network, throttled, server, timeout, aborted; a 200 that is not an image or does not
// decode is `bad-data`).
import { appleCoverUrl, isCoverPath } from '../../model/discover/charts';
import {
  buildCoverByEditionUrl,
  buildCoverByIdUrl,
  buildCoverUrl,
} from '../../resources/open-library-service';
import { editionIdFromKey, isPlausibleIsbn, normalizeIsbn } from '../../resources/open-library-ids';
import { decodeImageSize, type DecodeImage } from './decode-image';
import { olFailure, requestOptions, serviceOf, type OlDeps, type OlFailure } from './types';

/** Below this many bytes a cover response is "no cover" (Dart `getCover`: `< 500`). */
export const MIN_COVER_BYTES = 500;

/** Apple fits a picture into this box: a cover as tall as the storage format takes. */
const APPLE_COVER_BOX = [600, 900] as const;
const APPLE_PICTURES = 'https://is1-ssl.mzstatic.com';

export type CoverTarget =
  | { coverId: number | null | undefined }
  | { edition: string | null | undefined }
  | { isbn: string | null | undefined }
  /** A picture of Apple's, by its path (model/discover/charts.ts). */
  | { apple: string | null | undefined };

export interface DownloadedCover {
  bytes: Uint8Array;
  contentType: string;
  width: number;
  height: number;
}

export type CoverDownloadResult =
  ({ kind: 'found' } & DownloadedCover) | { kind: 'not-found' } | OlFailure;

export interface CoverDeps extends OlDeps {
  /** Injectable decode check; defaults to the browser's (`decodeImageSize`). */
  decode?: DecodeImage;
}

function targetUrl(target: CoverTarget): string | null {
  if ('apple' in target) {
    return isCoverPath(target.apple) ? appleCoverUrl(target.apple, ...APPLE_COVER_BOX) : null;
  }
  if ('coverId' in target) {
    const id = target.coverId;
    return typeof id === 'number' && Number.isSafeInteger(id) && id > 0
      ? buildCoverByIdUrl(id)
      : null;
  }
  if ('edition' in target) {
    const edition = editionIdFromKey(target.edition);
    return edition === null ? null : buildCoverByEditionUrl(edition);
  }
  if (typeof target.isbn !== 'string') return null;
  const isbn = normalizeIsbn(target.isbn);
  return isPlausibleIsbn(isbn) ? buildCoverUrl(isbn) : null;
}

/** Settles with `promise`, or rejects as soon as `signal` aborts (a stalled decode can't hang us). */
export function raceAbort<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    promise.catch(() => {});
    return Promise.reject(new DOMException('The request was aborted', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('The request was aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

export async function downloadCover(
  target: CoverTarget,
  deps?: CoverDeps,
): Promise<CoverDownloadResult> {
  const url = targetUrl(target);
  if (url === null) return { kind: 'not-found' };
  return downloadPicture(url, 'apple' in target ? APPLE_PICTURES : undefined, deps);
}

/** A picture by its address; `origin` is the host it must be on, Open Library's covers without. */
export async function downloadPicture(
  url: string,
  origin: string | undefined,
  deps?: CoverDeps,
): Promise<CoverDownloadResult> {
  const response = await serviceOf(deps).tryGetCoverImage(url, requestOptions(deps), origin);
  if (!response.ok) {
    return response.reason === 'not-found' ? { kind: 'not-found' } : olFailure(response.reason);
  }
  const { bytes, contentType } = response.value;
  const type = contentType?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!type.startsWith('image/')) return olFailure('bad-data');
  if (bytes.length < MIN_COVER_BYTES) return { kind: 'not-found' };
  let size;
  try {
    size = await raceAbort((deps?.decode ?? decodeImageSize)(bytes, type), deps?.signal);
  } catch {
    return deps?.signal?.aborted ? olFailure('aborted') : olFailure('bad-data');
  }
  if (deps?.signal?.aborted) return olFailure('aborted');
  if (!(size.width > 0 && size.height > 0)) return olFailure('bad-data');
  return { kind: 'found', bytes, contentType: type, width: size.width, height: size.height };
}

// The one check of every cover the search offers or takes: a shop's "no cover" picture answers with
// 200 like a real one (plans/phase-11.md, decision 3).
import { MAX_COVER_BYTES } from '../../resources/read-limited';
import type { DownloadedCover } from '../open-library/download-cover';

export const MIN_COVER_SIDE = 100;

/** SHA-256 of the "no cover" pictures of Penguin Random House and of Casa del Libro. */
const PLACEHOLDERS: ReadonlySet<string> = new Set([
  '90feff7dbf2b0c3fc09013279aecb50156183ab074a2f8ba99fe0021a4ab8459',
  '15da3146b217851641d87484a409eb7242938e6e8a9ee7fda1e8b47336e1d17c',
]);

export type Digest = (bytes: Uint8Array) => Promise<string>;

export const sha256: Digest = async (bytes) => {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

/** The cover, or null when it is none: not an image, too large or small, or a known placeholder. */
export async function checkedCover(
  cover: DownloadedCover,
  { digest = sha256 }: { digest?: Digest } = {},
): Promise<DownloadedCover | null> {
  const { bytes, contentType, width, height } = cover;
  if (!contentType.startsWith('image/') || bytes.length > MAX_COVER_BYTES) return null;
  if (width < MIN_COVER_SIDE || height < MIN_COVER_SIDE) return null;
  if (PLACEHOLDERS.has(await digest(bytes))) return null;
  return { bytes, contentType, width, height };
}

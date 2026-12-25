// The address of the cover to show for a suggestion: the library's own copy has the one the reader
// knows. Null without a cover, and while the own one is read. No Dart counterpart.
import type { SuggestionCover } from '../../logic/discover/contract';
import type { Book } from '../../model/book';
import { useCoverUrl } from '../books-screen/use-cover-url';
import { coverUrl } from './cover-url';

export function useCoverSrc(
  cover: SuggestionCover | null,
  copy: Book | undefined,
  large: boolean,
): string | null {
  const hasOwn = copy?.hasCover === true;
  const own = useCoverUrl(copy?.id ?? 0, hasOwn);
  if (hasOwn) return own;
  return cover === null ? null : coverUrl(cover, large);
}

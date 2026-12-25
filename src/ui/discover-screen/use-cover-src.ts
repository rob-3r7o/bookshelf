// The address of the cover to show for a suggestion: the library's own copy has the one the reader
// knows, and without one of its own nobody is asked for it. Null without a cover, and while the own
// one is read. No Dart counterpart.
import type { SuggestionCover } from '../../logic/discover/contract';
import type { Book } from '../../model/book';
import { useCoverUrl } from '../books-screen/use-cover-url';
import { coverUrl } from './cover-url';
import { useCameAsSuggestion } from './use-came-as-suggestion';

export function useCoverSrc(
  cover: SuggestionCover | null,
  copy: Book | undefined,
  large: boolean,
): string | null {
  const hasOwn = copy?.hasCover === true;
  const own = useCoverUrl(copy?.id ?? 0, hasOwn);
  const theirs = cover === null ? null : coverUrl(cover, large);
  const mayAsk = useCameAsSuggestion(theirs ?? '', copy);
  if (hasOwn) return own;
  return mayAsk ? theirs : null;
}

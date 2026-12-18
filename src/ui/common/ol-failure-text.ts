// The sentence for a failed Open Library request, shared by every online screen.
import type { StringKey } from '../../core/i18n/en';
import type { OlFailure } from '../../logic/open-library/types';

/** Offline (network failure), busy (429/403), anything else: three different advices. */
export function olFailureKey(failure: Pick<OlFailure, 'reason' | 'offline'>): StringKey {
  if (failure.offline) return 'bookshelf_ol_unreachable';
  if (failure.reason === 'throttled') return 'bookshelf_ol_busy';
  return 'bookshelf_ol_error';
}

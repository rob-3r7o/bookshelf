// What the part "Covers" says about how something ended (plans/sync/covers-screens.md).
import { ts, type SyncKey } from '../../core/i18n/sync';
import type { CoversEnd } from '../../logic/sync/covers/covers-store';

/** Null: nothing to say; it went well, or another sentence on the page says it. */
export function endKey(end: CoversEnd | null): SyncKey | null {
  switch (end?.kind) {
    case 'unavailable':
      return 'bookshelf_coversync_unavailable';
    case 'signed-out':
      return 'bookshelf_sync_signed_out';
    case 'another-account':
      return 'bookshelf_sync_other';
    case 'too-many':
    case 'limit':
      return 'bookshelf_sync_too_many';
    case 'failed':
      return 'bookshelf_coversync_failed';
    case 'again':
    case 'old-list':
    case 'unknown-device':
      return 'bookshelf_coversync_busy';
    case 'not-possible':
      return 'bookshelf_coversync_not_possible';
    case 'no-space':
      return 'bookshelf_coversync_space';
    case 'elsewhere':
      return 'bookshelf_coversync_elsewhere';
    default:
      return null;
  }
}

export const endText = (end: CoversEnd | null): string => {
  const key = endKey(end);
  return key ? ts(key) : '';
};

/** Whole megabytes, as they are counted: a million bytes each; what is there is never "0". */
export const megabytes = (bytes: number): number => Math.ceil(bytes / 1_000_000);

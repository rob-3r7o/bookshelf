// Removes files that nothing names any more. Its own module, apart from the restore code, because it
// runs at every start: importing it must not load the backup and zip code. No Dart equivalent.
import {
  currentCoverGeneration,
  withLibraryLock,
  type Library,
} from '../core/helpers/backup/backup-general';
import { collectCoverGarbage, reconcileCoverMappings } from './covers';
import { removeOldSafetyCopies } from './safety-copy';

/**
 * Remove cover generations that aren't current (leftovers of a restore interrupted by a closed
 * tab, a crash or a full disk) and unreferenced files in the current one (copy-on-write
 * leftovers). Run at startup.
 */
export function cleanupCoverGenerations(lib: Library): Promise<void> {
  return withLibraryLock(async () => {
    try {
      await removeOtherCoverGenerations(lib, await currentCoverGeneration(lib.db));
      await reconcileCoverMappings(lib);
      await collectCoverGarbage(lib);
    } finally {
      await removeOldSafetyCopies(lib);
    }
  });
}

/** Caller holds the library lock. */
export async function removeOtherCoverGenerations(
  lib: Library,
  current: string,
  ...alsoRemove: string[]
): Promise<void> {
  const all = new Set([...(await lib.covers.listGenerations()), ...alsoRemove]);
  all.delete(current);
  for (const g of all) await lib.covers.removeGeneration(g).catch(() => undefined);
}

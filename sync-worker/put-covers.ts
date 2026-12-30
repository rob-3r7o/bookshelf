// Covers that arrive. Comparing them with their digests takes waiting, which no transaction may.
import { readCheckedBundle } from '../server/cover-bundle.ts';
import type { CoversPut, CoversTaken } from '../server/sync-protocol.ts';
import type { LibraryCore } from './library-core.ts';

/** `whole` runs its work in one transaction. */
export async function putCovers(
  core: LibraryCore,
  whole: <T>(work: () => T) => T,
  put: CoversPut,
  bundle: ArrayBuffer,
): Promise<CoversTaken> {
  // Who has used up the day does not get 3 MB more computed each time.
  const refused = whole(() => core.refusesCovers(put.device));
  if (refused) return refused;
  const covers = await readCheckedBundle(new Uint8Array(bundle));
  // Everything is looked at anew: meanwhile others have asked, deleted, or closed the account.
  return whole(() => core.takeCovers(put, covers));
}

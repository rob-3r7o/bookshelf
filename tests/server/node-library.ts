// The Durable Object `Library` as sync-worker/index.ts makes it, which Node cannot load.
import type { CoversPut } from '../../server/sync-protocol';
import { LibraryCore } from '../../sync-worker/library-core';
import { putCovers } from '../../sync-worker/put-covers';

export class NodeLibrary extends LibraryCore {
  putCovers(put: CoversPut, bundle: ArrayBuffer) {
    return putCovers(this, (work) => work(), put, bundle);
  }
}

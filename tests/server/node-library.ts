// The Durable Object `Library` as sync-worker/index.ts makes it, which Node cannot load.
import type { CoversPut } from '../../server/sync-protocol';
import { readCheckedBundle } from '../../server/cover-bundle';
import { LibraryCore } from '../../sync-worker/library-core';

export class NodeLibrary extends LibraryCore {
  async putCovers(put: CoversPut, bundle: ArrayBuffer) {
    return this.takeCovers(put, await readCheckedBundle(new Uint8Array(bundle)));
  }

  override close() {
    super.close();
    while (this.hasLeftover()) this.deleteSome();
  }
}

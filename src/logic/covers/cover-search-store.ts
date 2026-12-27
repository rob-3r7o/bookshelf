// The state of one search dialog: which source is asked, what has come, in which order.
import type { StoreApi } from 'zustand/vanilla';
import type { DecodeImage } from '../open-library/decode-image';
import type { OpenLibraryService } from '../../resources/open-library-service';
import type { CoverSearchOptions, CoverSearchState } from './types';

export interface CoverSearchDeps {
  fetch?: typeof fetch;
  decode?: DecodeImage;
  service?: OpenLibraryService;
}

export function createCoverSearchStore(
  options: CoverSearchOptions,
  deps?: CoverSearchDeps,
): StoreApi<CoverSearchState> {
  throw new Error(`not built yet: ${options.isbn} ${String(deps?.fetch)}`);
}

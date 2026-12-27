// A chosen cover of the search as the form's `runCoverJob` takes it.
import type { CoverDeps, DownloadedCover } from '../open-library/download-cover';
import type { CoverHit } from './types';

export type CoverJobAnswer =
  | { kind: 'found'; cover: DownloadedCover }
  | { kind: 'not-found' }
  | { kind: 'failed'; offline: boolean; reason?: string };

export function coverJobFor(
  hit: CoverHit,
  deps?: Omit<CoverDeps, 'signal'>,
): (signal: AbortSignal) => Promise<CoverJobAnswer> {
  throw new Error(`not built yet: ${hit.key} ${String(deps?.service)}`);
}

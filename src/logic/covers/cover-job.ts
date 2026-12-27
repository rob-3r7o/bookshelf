// A chosen cover of the search as the form's `runCoverJob` takes it: its tokens decide, so the
// newest choice wins and a late one never lands (plans/phase-11.md, decision 4).
import {
  downloadCover,
  type CoverDeps,
  type DownloadedCover,
} from '../open-library/download-cover';
import { checkedCover } from './checked-cover';
import type { CoverHit } from './types';

export type CoverJobAnswer =
  | { kind: 'found'; cover: DownloadedCover }
  | { kind: 'not-found' }
  | { kind: 'failed'; offline: boolean; reason?: string };

export function coverJobFor(
  hit: CoverHit,
  deps: Omit<CoverDeps, 'signal'> = {},
): (signal: AbortSignal) => Promise<CoverJobAnswer> {
  return async (signal) => {
    // A shop's picture is here and checked: nothing is asked again.
    if (hit.kind === 'shop') return { kind: 'found', cover: hit.cover };
    const result = await downloadCover(hit.target, { ...deps, signal });
    if (result.kind === 'not-found') return result;
    if (result.kind === 'error')
      return { kind: 'failed', offline: result.offline, reason: result.reason };
    const cover = await checkedCover(result);
    return cover === null ? { kind: 'not-found' } : { kind: 'found', cover };
  };
}

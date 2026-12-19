// A completed home scan reaches search with its outcome, not just its ISBN. Keep this in
// history state so Retry is explicit and Back/reload can still explain the previous failure.
import type { LookupIsbnResult } from '../../logic/open-library/lookup-isbn';
import type { OlFailure } from '../../logic/open-library/types';

export type IsbnSearchOutcome =
  { query: string; status: 'not-found' } | { query: string; status: 'error'; failure: OlFailure };

export function isbnSearchState(
  query: string,
  result: Exclude<LookupIsbnResult, { kind: 'found' }>,
) {
  const outcome: IsbnSearchOutcome =
    result.kind === 'not-found'
      ? { query, status: 'not-found' }
      : { query, status: 'error', failure: result };
  return { bookshelfIsbnLookup: outcome };
}

/** Ignore malformed history state and outcomes belonging to a different URL query. */
export function readIsbnSearchOutcome(state: unknown, query: string): IsbnSearchOutcome | null {
  if (!state || typeof state !== 'object' || !('bookshelfIsbnLookup' in state)) return null;
  const outcome = state.bookshelfIsbnLookup;
  if (!outcome || typeof outcome !== 'object' || !('query' in outcome) || outcome.query !== query)
    return null;
  if (!('status' in outcome)) return null;
  if (outcome.status === 'not-found') return { query, status: 'not-found' };
  if (outcome.status !== 'error' || !('failure' in outcome)) return null;
  const failure = outcome.failure;
  if (
    !failure ||
    typeof failure !== 'object' ||
    !('kind' in failure) ||
    failure.kind !== 'error' ||
    !('offline' in failure) ||
    typeof failure.offline !== 'boolean' ||
    !('reason' in failure)
  )
    return null;
  const reason = failure.reason;
  if (
    reason !== 'not-found' &&
    reason !== 'throttled' &&
    reason !== 'server' &&
    reason !== 'network' &&
    reason !== 'timeout' &&
    reason !== 'aborted' &&
    reason !== 'bad-data'
  )
    return null;
  return { query, status: 'error', failure: { kind: 'error', reason, offline: failure.offline } };
}

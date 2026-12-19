// One page of a work's editions (decision 4): `GET /works/<OL…W>/editions.json`, mapped to
// `OLEditionResult`. Open Library's order; entries that don't parse are skipped.
import type { OLEditionResult } from '../../model/ol-edition-result';
import { olFailure, requestOptions, serviceOf, type OlDeps, type OlFailure } from './types';

export type EditionsPageResult =
  | {
      kind: 'page';
      editions: OLEditionResult[];
      /** Total editions of the work, when the server said. */
      size: number | null;
      /** Entries the server sent (before skipping unreadable ones); `offset + received` is next. */
      received: number;
      skipped: number;
      /** Offset of the next page; null when this was the last (or an empty) page. */
      nextOffset: number | null;
    }
  | { kind: 'not-found' }
  | OlFailure;

export async function fetchEditions(
  work: string,
  offset: number,
  limit: number,
  deps?: OlDeps,
): Promise<EditionsPageResult> {
  const result = await serviceOf(deps).tryGetWorkEditions(
    work,
    offset,
    limit,
    requestOptions(deps),
  );
  if (!result.ok) {
    return result.reason === 'not-found' ? { kind: 'not-found' } : olFailure(result.reason);
  }
  const { editions, received, skipped, size } = result.value;
  const end = offset + received;
  const more = received > 0 && (size !== null ? end < size : received >= limit);
  return { kind: 'page', editions, size, received, skipped, nextOffset: more ? end : null };
}

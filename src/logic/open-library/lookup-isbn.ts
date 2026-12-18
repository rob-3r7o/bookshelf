// ISBN → prefilled book (Dart `_searchByISBN`): edition → work (only when the edition lists no
// authors) → author names. Differences from Dart: every failure is a result (no endless
// spinner), the author requests run at once, a failing work or author request leaves the authors
// out instead of failing the lookup, the ISBN is normalised (hyphens, spaces) and shape-checked
// before any request, and the looked-up ISBN fills the form when the edition lists none.
import {
  authorIdFromKey,
  isPlausibleIsbn,
  normalizeIsbn,
  workIdFromKey,
} from '../../resources/open-library-ids';
import { bookFromEdition } from './map-book';
import { resolveAuthorNames } from './resolve-authors';
import {
  olFailure,
  requestOptions,
  serviceOf,
  type NewBookDefaults,
  type OlDeps,
  type OlFailure,
  type OlPrefill,
} from './types';

export type LookupIsbnResult =
  { kind: 'found'; prefill: OlPrefill } | { kind: 'not-found' } | OlFailure;

export async function lookupIsbn(
  isbn: string,
  defaults: NewBookDefaults,
  deps?: OlDeps,
): Promise<LookupIsbnResult> {
  const normalized = normalizeIsbn(isbn);
  if (!isPlausibleIsbn(normalized)) return { kind: 'not-found' };
  const service = serviceOf(deps);
  const options = requestOptions(deps);
  const aborted = () => deps?.signal?.aborted === true;

  const edition = await service.tryGetEditionByISBN(normalized, options);
  if (!edition.ok) {
    return edition.reason === 'not-found' ? { kind: 'not-found' } : olFailure(edition.reason);
  }
  if (aborted()) return olFailure('aborted');

  const authorKeys = (edition.value.authors ?? [])
    .map((a) => a.key)
    .filter((key): key is string => authorIdFromKey(key) !== null);
  // Many editions list no authors, only their work does.
  if (authorKeys.length === 0) {
    const workId = workIdFromKey(edition.value.works?.[0]?.key);
    if (workId !== null) {
      const work = await service.tryGetWork(workId, options);
      if (aborted()) return olFailure('aborted');
      if (work.ok) authorKeys.push(...(work.value.authorKeys ?? []));
    }
  }

  const names = await resolveAuthorNames(authorKeys, deps);
  if (aborted()) return olFailure('aborted');

  const prefill = bookFromEdition(edition.value, defaults, {
    author: names.join(', '),
    fallbackIsbn: normalized,
  });
  return { kind: 'found', prefill };
}

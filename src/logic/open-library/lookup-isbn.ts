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
import { defaultGenres } from './default-genres';
import { bookFromEdition } from './map-book';
import { yearFromDateText } from './publish-year';
import { resolveAuthorNames } from './resolve-authors';
import { workContextFrom } from './work-context';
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
  // Many editions list no authors, only their work does. The work is also asked when the edition
  // has no year of its own (decision 9: then the work's first year is used).
  const needsYear = yearFromDateText(edition.value.publishDate) === null;
  let fallbackYear: number | null = null;
  const { subjects, numberOfPages } = edition.value;
  let genres = defaultGenres(subjects, numberOfPages);
  if (authorKeys.length === 0 || needsYear) {
    const workId = workIdFromKey(edition.value.works?.[0]?.key);
    if (workId !== null) {
      const work = await service.tryGetWork(workId, options);
      if (aborted()) return olFailure('aborted');
      if (work.ok) {
        if (authorKeys.length === 0) authorKeys.push(...(work.value.authorKeys ?? []));
        const ofWork = await defaultGenres(work.value.subjects, numberOfPages);
        if (ofWork.length > 0) genres = Promise.resolve(ofWork);
        if (needsYear) fallbackYear = workContextFrom(work.value, []).year;
      }
    }
  }

  const names = await resolveAuthorNames(authorKeys, deps);
  if (aborted()) return olFailure('aborted');

  const prefill = bookFromEdition(edition.value, defaults, {
    author: names.join(', '),
    fallbackIsbn: normalized,
    fallbackYear,
    genres: await genres,
  });
  return { kind: 'found', prefill };
}

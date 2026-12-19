// Not a Dart file (plans/phase-3.md addendum, P3-15): the work whose editions the cover picker
// lists, found from what the form draft knows. In order: the draft's olid when it is a work; an
// olid that is an edition → that edition's work; the draft's ISBN → its edition → work. An olid
// that is not usable (a typo, an edition with no work, not found) falls through to the ISBN.
import {
  editionIdFromKey,
  isPlausibleIsbn,
  normalizeIsbn,
  workIdFromKey,
} from '../../resources/open-library-ids';
import { olFailure, requestOptions, serviceOf, type OlDeps, type OlFailure } from './types';

export interface CoverWorkSource {
  olid: string | null | undefined;
  isbn: string | null | undefined;
}

/** What the draft offers to look a work up with: nothing to request when both are null. */
export interface CoverWorkLead {
  work: string | null;
  edition: string | null;
  isbn: string | null;
}

/** The draft's identifiers that can be put into a request, without any request. */
export function coverWorkLead(source: CoverWorkSource): CoverWorkLead {
  const olid = source.olid?.trim() ?? '';
  const isbn = normalizeIsbn(source.isbn ?? '');
  return {
    work: workIdFromKey(olid),
    edition: editionIdFromKey(olid),
    isbn: isPlausibleIsbn(isbn) ? isbn : null,
  };
}

/** True when the draft has at least one identifier to find a work with. */
export function hasCoverWorkLead(source: CoverWorkSource): boolean {
  const lead = coverWorkLead(source);
  return lead.work !== null || lead.edition !== null || lead.isbn !== null;
}

export type CoverWorkResult =
  { kind: 'found'; work: string } | { kind: 'not-found' } | { kind: 'no-id' } | OlFailure;

export async function resolveCoverWork(
  source: CoverWorkSource,
  deps?: OlDeps,
): Promise<CoverWorkResult> {
  const lead = coverWorkLead(source);
  if (lead.work !== null) return { kind: 'found', work: lead.work };
  if (lead.edition === null && lead.isbn === null) return { kind: 'no-id' };
  const service = serviceOf(deps);
  const options = requestOptions(deps);

  if (lead.edition !== null) {
    const edition = await service.tryGetEdition(lead.edition, options);
    if (deps?.signal?.aborted) return olFailure('aborted');
    if (edition.ok) {
      const work = workIdFromKey(edition.value.works?.[0]?.key);
      if (work !== null) return { kind: 'found', work };
    } else if (edition.reason !== 'not-found') {
      return olFailure(edition.reason);
    }
    if (lead.isbn === null) return { kind: 'not-found' };
  }

  const byIsbn = await service.tryGetEditionByISBN(lead.isbn!, options);
  if (deps?.signal?.aborted) return olFailure('aborted');
  if (!byIsbn.ok) {
    return byIsbn.reason === 'not-found' ? { kind: 'not-found' } : olFailure(byIsbn.reason);
  }
  const work = workIdFromKey(byIsbn.value.works?.[0]?.key);
  return work === null ? { kind: 'not-found' } : { kind: 'found', work };
}

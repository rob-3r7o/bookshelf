// Fallback context of the editions screen when it is opened without the search card's parameters
// (decision 4 "Context for the mapping"): the work's title, its authors' names and its first
// publish year.
import type { OLWorkResult } from '../../model/ol-work-result';
import { workIdFromKey } from '../../resources/open-library-ids';
import { resolveAuthorNames } from './resolve-authors';
import { yearFromDateText } from './publish-year';
import { olFailure, requestOptions, serviceOf, type OlDeps, type OlFailure } from './types';

export interface WorkContext {
  title: string;
  /** Author names joined with ", "; '' when unknown. */
  author: string;
  year: number | null;
}

/** Pure part: the work record plus already resolved author names. */
export function workContextFrom(work: OLWorkResult, authorNames: readonly string[]): WorkContext {
  return {
    title: work.title?.trim() ?? '',
    author: authorNames.join(', '),
    year: yearFromDateText(work.firstPublishDate),
  };
}

export type WorkContextResult =
  { kind: 'found'; context: WorkContext } | { kind: 'not-found' } | OlFailure;

/** Fetches the work, then its authors' names at once (a failed author is left out). */
export async function loadWorkContext(work: string, deps?: OlDeps): Promise<WorkContextResult> {
  const id = workIdFromKey(work);
  if (id === null) return { kind: 'not-found' };
  const result = await serviceOf(deps).tryGetWork(id, requestOptions(deps));
  if (!result.ok) {
    return result.reason === 'not-found' ? { kind: 'not-found' } : olFailure(result.reason);
  }
  const names = await resolveAuthorNames(result.value.authorKeys ?? [], deps);
  if (deps?.signal?.aborted) return olFailure('aborted');
  return { kind: 'found', context: workContextFrom(result.value, names) };
}

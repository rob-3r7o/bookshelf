// What a prefilled form asks about the work: its description (Dart `_downloadWork`) and, in the same
// answer, the subjects that its first genres come from. Failures are results, not throws.
import { FORM_LIMITS } from './form-limits';
import { olFailure, requestOptions, serviceOf, type OlDeps, type OlFailure } from './types';

export type DescriptionResult =
  { kind: 'found'; description: string } | { kind: 'none' } | { kind: 'not-found' } | OlFailure;

export interface WorkDetails {
  description: DescriptionResult;
  /** As Open Library has them; empty also when the work could not be read. */
  subjects: readonly string[];
}

/** `work` is `OL…W` or `/works/OL…W`. A blank description is `none`; text is cut to the form limit. */
export async function fetchWorkDetails(work: string, deps?: OlDeps): Promise<WorkDetails> {
  const result = await serviceOf(deps).tryGetWork(work, requestOptions(deps));
  if (!result.ok) {
    const { reason } = result;
    return {
      description: reason === 'not-found' ? { kind: 'not-found' } : olFailure(reason),
      subjects: [],
    };
  }
  const { description: text, subjects } = result.value;
  return {
    description:
      text === null || text.trim() === ''
        ? { kind: 'none' }
        : { kind: 'found', description: text.slice(0, FORM_LIMITS.description) },
    subjects,
  };
}

/** Only the description. */
export const fetchDescription = async (work: string, deps?: OlDeps): Promise<DescriptionResult> =>
  (await fetchWorkDetails(work, deps)).description;

// Work description for a prefilled form (Dart `_downloadWork`). Failures are results, not throws.
import { FORM_LIMITS } from './form-limits';
import { olFailure, requestOptions, serviceOf, type OlDeps, type OlFailure } from './types';

export type DescriptionResult =
  { kind: 'found'; description: string } | { kind: 'none' } | { kind: 'not-found' } | OlFailure;

/** `work` is `OL…W` or `/works/OL…W`. A blank description is `none`; text is cut to the form limit. */
export async function fetchDescription(work: string, deps?: OlDeps): Promise<DescriptionResult> {
  const result = await serviceOf(deps).tryGetWork(work, requestOptions(deps));
  if (!result.ok) {
    return result.reason === 'not-found' ? { kind: 'not-found' } : olFailure(result.reason);
  }
  const text = result.value.description;
  if (text === null || text.trim() === '') return { kind: 'none' };
  return { kind: 'found', description: text.slice(0, FORM_LIMITS.description) };
}

// Author keys → names, shared by the ISBN lookup and the editions screen's fallback context
// (plans/phase-3.md decision 4). One `/authors/<OL…A>.json` request per key, all at once; an author
// whose request fails (any reason), whose key is malformed or who has no name is left out, so the
// result can be shorter than the input. Order follows the keys; duplicate keys are asked once.
import { authorIdFromKey } from '../../resources/open-library-ids';
import { requestOptions, serviceOf, type OlDeps } from './types';

/** Upper bound on the requests of one resolution (anthologies list hundreds of authors). */
export const MAX_AUTHOR_LOOKUPS = 20;

export async function resolveAuthorNames(
  keys: readonly string[],
  deps?: OlDeps,
): Promise<string[]> {
  const ids: string[] = [];
  for (const key of keys) {
    const id = authorIdFromKey(key);
    if (id !== null && !ids.includes(id)) ids.push(id);
    if (ids.length === MAX_AUTHOR_LOOKUPS) break;
  }
  const service = serviceOf(deps);
  const options = requestOptions(deps);
  const results = await Promise.all(ids.map((id) => service.tryGetAuthor(id, options)));
  const names: string[] = [];
  for (const result of results) {
    const name = result.ok ? result.value.name?.trim() : undefined;
    if (name) names.push(name);
  }
  return names;
}

import type { OLSearchResultDoc } from '../../model/ol-search-result';
import { editionIdFromKey } from '../../resources/open-library-ids';

export const OL_COVERS_BASE_URL = 'https://covers.openlibrary.org';

/** Cover URL of a search doc (`b/olid/<cover_edition_key>-M.jpg`), null without a usable key. */
export function searchCoverUrl(doc: OLSearchResultDoc): string | null {
  const id = editionIdFromKey(doc.coverEditionKey);
  return id === null ? null : `${OL_COVERS_BASE_URL}/b/olid/${id}-M.jpg`;
}

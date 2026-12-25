// Where the cover of a suggestion is loaded from: two sizes, for the cards and for the page of a
// book. No Dart counterpart.
import type { SuggestionCover } from '../../logic/discover/contract';
import { appleCoverUrl } from '../../model/discover/charts';
import { OL_COVERS_BASE_URL } from '../search-ol-screen/search-cover-url';

export function coverUrl(cover: SuggestionCover, large: boolean): string {
  return cover.from === 'openlibrary'
    ? `${OL_COVERS_BASE_URL}/b/id/${cover.id}-${large ? 'L' : 'M'}.jpg`
    : appleCoverUrl(cover.path, large ? 600 : 240, large ? 900 : 360);
}

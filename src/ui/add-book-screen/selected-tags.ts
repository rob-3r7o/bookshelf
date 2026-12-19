// Part of the port of lib/ui/add_book_screen/widgets/tags_text_field.dart (the chip order).
import { removeDiacritics } from '../../core/helpers/helpers';
import { TAG_SEPARATOR } from '../../model/book';

/** Dart sorts the chips by `removeDiacritics(tag.toLowerCase())`. */
export function selectedTags(tags: string | null): string[] {
  if (tags === null) return [];
  const key = (s: string) => removeDiacritics(s.toLowerCase());
  return tags
    .split(TAG_SEPARATOR)
    .filter((tag) => tag !== '')
    .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

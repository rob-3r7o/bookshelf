// Tag order of the book screen (book_title_detail.dart).
import { removeDiacritics } from '../../core/helpers/helpers';
import { TAG_SEPARATOR, type Book } from '../../model/book';

/** Dart sorts tags by `removeDiacritics(tag.toLowerCase())`, code unit order. */
export function sortedTagChips(book: Book): string[] {
  if (book.tags === null) return [];
  const key = (s: string) => removeDiacritics(s.toLowerCase());
  return book.tags
    .split(TAG_SEPARATOR)
    .filter((tag) => tag !== '')
    .sort((a, b) => {
      const [ka, kb] = [key(a), key(b)];
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
}

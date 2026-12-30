// The names of a book's fields as a merge calls them, and what another version of one says.
import { t, type StringKey } from '../../core/i18n/en';
import { tm, type MergeKey } from '../../core/i18n/merge';
import type { MergedField } from '../../core/helpers/merge/merge-book';
import type { OtherVersion } from '../../model/other-version';
import { ratingText } from './rating-text';

const NAMES: Readonly<Record<MergedField, StringKey | MergeKey>> = {
  title: 'title',
  subtitle: 'bookshelf_version_subtitle',
  author: 'author',
  description: 'description',
  status: 'bookshelf_version_status',
  rating: 'rating',
  pages: 'pages_uppercase',
  publisher: 'publisher',
  publication_year: 'enter_publication_year',
  isbn: 'isbn',
  olid: 'open_library_ID',
  my_review: 'my_review',
  notes: 'notes',
  book_type: 'book_format',
  bs_series: 'bookshelf_series',
  tags: 'enter_tags',
  readings: 'bookshelf_version_readings',
  bs_progress: 'bookshelf_progress_title',
  bs_quotes: 'bookshelf_quotes',
  bs_versions: 'bookshelf_version_title',
  bs_genres: 'bookshelf_version_genres',
  favourite: 'bookshelf_version_favourite',
  deleted: 'bookshelf_trash',
  date_added: 'date_added',
  cover: 'bookshelf_version_cover',
};

const isMergeKey = (key: StringKey | MergeKey): key is MergeKey => /^bookshelf_version_/.test(key);

export function fieldName(field: MergedField): string {
  const key = NAMES[field];
  return isMergeKey(key) ? tm(key) : t(key);
}

/** By the number that is stored (core/constants/enums/book-status.ts). */
export const STATUS_TEXT: readonly StringKey[] = [
  'book_status_finished',
  'book_status_in_progress',
  'book_status_for_later',
  'book_status_unfinished',
];
export const FORMAT_TEXT: Readonly<Record<string, StringKey>> = {
  paperback: 'book_format_paperback',
  hardcover: 'book_format_hardcover',
  ebook: 'book_format_ebook',
  audiobook: 'book_format_audiobook',
};

/** The field and the text of a version; a series comes with its number. */
export function versionText({ values }: OtherVersion): { name: string; text: string } {
  const field = Object.keys(values)[0]!;
  const value = values[field]!;
  const number = values.bs_series_number;
  const text =
    field === 'status'
      ? t(STATUS_TEXT[Number(value)] ?? 'book_status_finished')
      : field === 'rating'
        ? ratingText(Number(value))
        : field === 'book_type'
          ? t(FORMAT_TEXT[value] ?? 'book_format_paperback')
          : typeof number === 'number'
            ? t('bookshelf_series_numbered', [value, String(number)])
            : String(value);
  return { name: fieldName(field as MergedField), text };
}

import { t } from '../../core/i18n/en';
import type { Book } from '../../model/book';

/** "Mistborn #2", or the name alone; null for a book in no series. */
export function seriesText({ series, seriesNumber }: Book): string | null {
  if (series === null) return null;
  return seriesNumber === null
    ? series
    : t('bookshelf_series_numbered', [series, String(seriesNumber)]);
}

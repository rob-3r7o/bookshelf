import { t } from '../../core/i18n/en';
import type { ReadingPosition } from '../../logic/progress';

/** "Page 120 of 300 · 40%": what is known of it. */
export function positionText({ page, percent }: ReadingPosition, pages: number | null): string {
  const share = percent === null ? null : t('bookshelf_goal_percentage', [percent]);
  if (page === null) return share ?? '';
  const place =
    pages === null || pages <= 0
      ? t('bookshelf_progress_page', [page])
      : t('bookshelf_progress_page_of', [page, pages]);
  return share === null ? place : `${place} · ${share}`;
}

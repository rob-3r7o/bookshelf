// How far the reader is in a book: a bar with the page and the percentage (plans/phase-9.md
// contract 4). Nothing when it was never noted.
import { Box, LinearProgress, Typography } from '@mui/material';
import { t } from '../../core/i18n/en';
import { readingPosition, type ReadingPosition } from '../../logic/progress';
import type { Book } from '../../model/book';

function positionText({ page, percent }: ReadingPosition, pages: number | null): string {
  const share = percent === null ? null : t('bookshelf_goal_percentage', [percent]);
  if (page === null) return share ?? '';
  const place =
    pages === null || pages <= 0
      ? t('bookshelf_progress_page', [page])
      : t('bookshelf_progress_page_of', [page, pages]);
  return share === null ? place : `${place} · ${share}`;
}

export function ProgressLine({ book, small = false }: { book: Book; small?: boolean }) {
  const position = readingPosition(book);
  if (position === null) return null;
  const text = positionText(position, book.pages);
  return (
    <Box sx={{ mt: small ? 0.5 : 0 }} data-testid="progress-line">
      <Typography
        color={small ? 'text.secondary' : undefined}
        sx={{ fontSize: small ? '0.75rem' : '1rem' }}
      >
        {text}
      </Typography>
      {position.percent !== null ? (
        <LinearProgress
          variant="determinate"
          value={position.percent}
          aria-label={t('bookshelf_progress_title')}
          aria-valuetext={text}
          sx={{ mt: 0.5, height: small ? 4 : 8, borderRadius: 4 }}
        />
      ) : null}
    </Box>
  );
}

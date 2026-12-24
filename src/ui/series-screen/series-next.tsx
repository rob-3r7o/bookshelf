// What to read now or next in a series, as a link to the book.
import { Link as MuiLink, Typography } from '@mui/material';
import { Link } from 'react-router';
import { BookStatus } from '../../core/constants/enums/book-status';
import { t } from '../../core/i18n/en';
import type { Series } from '../../logic/series';
import { paths } from '../app-shell/routes';
import { isolate } from '../common/rtl';

export function SeriesNext({ series }: { series: Series }) {
  const { next, books, finished } = series;
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        {t('bookshelf_series_finished', [finished, books.length])}
      </Typography>
      {next === null ? (
        <Typography variant="body2">{t('bookshelf_series_complete')}</Typography>
      ) : (
        <MuiLink
          component={Link}
          to={paths.book(next.id!)}
          underline="hover"
          data-testid="series-next"
          // Above the link that covers the whole card.
          sx={{ position: 'relative', zIndex: 2, overflowWrap: 'anywhere' }}
        >
          {t(
            next.status === BookStatus.inProgress
              ? 'bookshelf_series_current'
              : 'bookshelf_series_next',
            [isolate(next.title)],
          )}
        </MuiLink>
      )}
    </>
  );
}

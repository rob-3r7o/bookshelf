// Port of lib/ui/book_screen/widgets/book_title_detail.dart: title, subtitle, author link and tag
// chips (real links to the similar-books screens, so middle click and Ctrl+click work).
// Bookshelf adds the series and the genres.
import { Box, Chip, Divider, Link as MuiLink, Typography } from '@mui/material';
import { lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { t } from '../../core/i18n/en';
import type { Book } from '../../model/book';
import { paths } from '../app-shell/routes';
import { seriesText } from '../common/series-text';
import { sortedTagChips } from './sorted-tags';

// Without its code the page has everything else; the names of the genres are not worth an error.
const GenreChips = lazy(() => import('./genre-chips').catch(() => ({ default: () => null })));

const wrapAnywhere = { overflowWrap: 'anywhere' } as const;

export function BookTitleDetail({ book }: { book: Book }) {
  const tags = sortedTagChips(book);
  return (
    <Box sx={{ px: { xs: 0.5, md: 0 } }}>
      <Typography variant="h5" component="h1" sx={{ fontWeight: 'bold', ...wrapAnywhere }}>
        <bdi>{book.title}</bdi>
      </Typography>
      {book.subtitle !== null ? (
        <Typography sx={{ color: 'text.secondary', ...wrapAnywhere }}>
          <bdi>{book.subtitle}</bdi>
        </Typography>
      ) : null}
      {book.series !== null ? (
        <MuiLink
          component={Link}
          to={paths.similar('series', book.series)}
          underline="hover"
          sx={{ display: 'inline-block', ...wrapAnywhere }}
          data-testid="series-link"
        >
          <bdi>{seriesText(book)}</bdi>
        </MuiLink>
      ) : null}
      <Divider sx={{ my: 1 }} />
      <MuiLink
        component={Link}
        to={paths.similar('author', book.author)}
        underline="hover"
        sx={{ fontSize: '1.125rem', ...wrapAnywhere }}
        data-testid="author-link"
      >
        <bdi>{book.author}</bdi>
      </MuiLink>
      {book.genres.length > 0 ? (
        <Suspense fallback={<Box sx={{ mt: 1.5, height: 24 }} />}>
          <GenreChips genres={book.genres} />
        </Suspense>
      ) : null}
      {tags.length > 0 ? (
        <Box
          component="ul"
          aria-label={t('enter_tags')}
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 0.75,
            listStyle: 'none',
            m: 0,
            mt: 1.5,
            p: 0,
          }}
        >
          {tags.map((tag, i) => (
            <li key={`${i}:${tag}`} style={{ maxWidth: '100%' }}>
              <Chip
                component={Link}
                to={paths.similar('tag', tag)}
                label={tag}
                clickable
                size="small"
                color="secondary"
                variant="outlined"
                data-testid="tag-chip"
                sx={{ maxWidth: '100%' }}
              />
            </li>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

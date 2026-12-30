// The genres on the book's page: each a real link to all books of that genre (plans/genres.md). Loaded
// when a book has some, as their names are not in the app's first script. No Dart counterpart.
import { Box, Chip } from '@mui/material';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { tg } from '../../core/i18n/genres';
import type { BookGenre } from '../../model/book-genre';
import { paths } from '../app-shell/routes';
import { genreName, sortedByName } from '../common/genre-name';
import { useLanguage } from '../language-context';

export default function GenreChips({ genres }: { genres: readonly BookGenre[] }): ReactNode {
  const language = useLanguage((s) => s.active);
  return (
    <Box
      component="ul"
      aria-label={tg('bookshelf_discover_genres')}
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, listStyle: 'none', m: 0, mt: 1.5, p: 0 }}
    >
      {sortedByName(genres, language).map((genre) => (
        <li key={genre} style={{ maxWidth: '100%' }}>
          <Chip
            component={Link}
            to={paths.similar('genre', genre)}
            label={<bdi>{genreName(genre)}</bdi>}
            clickable
            size="small"
            color="primary"
            variant="outlined"
            data-testid="genre-chip"
            // A long name breaks: nothing else on the page shows it whole.
            sx={{
              maxWidth: '100%',
              height: 'auto',
              minHeight: 24,
              '& .MuiChip-label': { overflowWrap: 'anywhere', whiteSpace: 'normal' },
            }}
          />
        </li>
      ))}
    </Box>
  );
}

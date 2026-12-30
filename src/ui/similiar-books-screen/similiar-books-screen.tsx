// Port of lib/ui/similiar_books_screen/similiar_books_screen.dart: the books with the same tag,
// author or publisher (`/similar/:kind/:value`), in the user's display type, ordered by
// publication year (no home sort or filter). The books are not selectable.
// Deviations: a book that lists the same tag twice is shown once (Dart: two cards); the tag in the
// app bar is a plain pill (Dart: an inert FilterChip). Series and genres are Bookshelf's.
import { Alert, Box, CircularProgress, Typography } from '@mui/material';
import { useLocation, useParams } from 'react-router';
import { t } from '../../core/i18n/en';
import { storedGenre } from '../../model/book-genre';
import { tg } from '../../core/i18n/genres';
import { genreName } from '../common/genre-name';
import { summarizeSeries } from '../../logic/series';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { SeriesNext } from '../series-screen/series-next';
import type { SimilarKind } from '../app-shell/routes';
import { BookCollection } from '../books-screen/book-collection';
import { sims } from './strings';
import { useSimilarBooks } from './use-similar-books';

/**
 * The tag, author, publisher, series or genre as it was: React Router also makes "/" of a "%2F" that
 * the text itself has.
 */
function decoded(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname.split('/')[3] ?? '') || null;
  } catch {
    return null;
  }
}

export function SimilarBooksScreen({ kind }: { kind: SimilarKind }) {
  const { value: param = '' } = useParams();
  const { pathname } = useLocation();
  const value = decoded(pathname) ?? param;
  return <SimilarBooks key={`${kind}:${value}`} kind={kind} value={value} />;
}

function SimilarTitle({ kind, value }: { kind: SimilarKind; value: string }) {
  const label = {
    tag: '',
    author: `${t('author')}: `,
    publisher: `${t('publisher')}: `,
    series: `${t('bookshelf_series')}: `,
    genre: `${tg('bookshelf_genres_one')}: `,
  }[kind];
  const valueSx =
    kind === 'tag'
      ? { border: 1, borderColor: 'divider', borderRadius: 4, px: 1.5, py: 0.25, fontSize: '1rem' }
      : { fontWeight: 'bold' };
  const genre = kind === 'genre' ? storedGenre(value) : null;
  return (
    <>
      {label}
      <Box component="span" data-testid="route-param" sx={valueSx}>
        <bdi>{genre === null ? value : genreName(genre)}</bdi>
      </Box>
    </>
  );
}

function SimilarBooks({ kind, value }: { kind: SimilarKind; value: string }) {
  const { status, books } = useSimilarBooks(kind, value);
  const loaded = status === 'ready' || books.length > 0;
  return (
    <>
      <ScreenAppBar title={<SimilarTitle kind={kind} value={value} />} back="always" />
      <Box data-testid={`route-similar-${kind}`}>
        {status === 'error' ? (
          // A failed refresh: say so next to whatever is still shown (it may be out of date).
          <Alert severity="error" data-testid="similar-error" sx={{ m: 1.5 }}>
            {sims('loadFailed')}
          </Alert>
        ) : null}
        {!loaded ? (
          status === 'error' ? null : (
            <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
              <CircularProgress aria-label={sims('loading')} />
            </Box>
          )
        ) : (
          <>
            {kind === 'series' && books.length > 0 ? (
              <Box sx={{ px: 2, pt: 1.5 }} data-testid="series-summary">
                <SeriesNext series={summarizeSeries(books)} />
              </Box>
            ) : null}
            <BookCollection
              books={books}
              totalCount={books.length}
              selectedTag={kind === 'tag' ? value : undefined}
              focusKey={`similar:${kind}:${value}`}
              empty={
                <Box sx={{ p: 6, textAlign: 'center' }} data-testid="similar-empty">
                  <Typography>{sims('noBooks')}</Typography>
                </Box>
              }
            />
          </>
        )}
      </Box>
    </>
  );
}

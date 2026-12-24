// Every series of the library with how far the reader is in it (plans/phase-9.md contract 5).
import { Box, Link as MuiLink, Paper, Typography } from '@mui/material';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { t } from '../../core/i18n/en';
import { allSeries } from '../../logic/series';
import { useLibrary } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { SeriesNext } from './series-next';

export function SeriesScreen() {
  const books = useLibrary((s) => s.books);
  const ready = useLibrary((s) => s.status === 'ready');
  const series = useMemo(() => allSeries(books), [books]);
  return (
    <>
      <ScreenAppBar title={t('bookshelf_series_all')} back="always" />
      <Box data-testid="route-series" sx={{ maxWidth: 960, mx: 'auto', p: 1.5, pb: 6 }}>
        {series.length > 0 ? (
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1 }}>
            {series.map((one) => (
              <Paper
                key={one.name}
                component="li"
                variant="outlined"
                data-testid="series-card"
                sx={{ position: 'relative', p: 2, borderRadius: 3 }}
              >
                <Typography component="h2" sx={{ fontWeight: 'bold', overflowWrap: 'anywhere' }}>
                  <MuiLink
                    component={Link}
                    to={paths.similar('series', one.name)}
                    underline="hover"
                    color="inherit"
                    // The whole card opens the series.
                    sx={{ '&::after': { content: '""', position: 'absolute', inset: 0 } }}
                  >
                    <bdi>{one.name}</bdi>
                  </MuiLink>
                </Typography>
                <SeriesNext series={one} />
              </Paper>
            ))}
          </Box>
        ) : ready ? (
          <Typography sx={{ p: 4, textAlign: 'center' }} data-testid="series-empty">
            {t('bookshelf_series_empty')}
          </Typography>
        ) : null}
      </Box>
    </>
  );
}

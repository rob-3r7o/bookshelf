// Port of lib/ui/year_summary_screen/year_summary_screen.dart
import { useCurrentLocalYear } from '../statistics-screen/use-current-local-year';
import {
  Box,
  Button,
  Checkbox,
  Container,
  FormControlLabel,
  Link as MuiLink,
  MenuItem,
  Select,
  Typography,
} from '@mui/material';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { formatDate } from '../../core/i18n/dates';
import { t } from '../../core/i18n/en';
import { LANGUAGES } from '../../core/i18n/languages';
import { occurrencesForYear, statisticsForYear } from '../../logic/statistics/compute-statistics';
import {
  defaultSummaryOptions,
  parseSummaryOptions,
  selectYearSummary,
  summaryOptionsPath,
  type SummaryOptions,
} from '../../logic/statistics/year-summary';
import { useStatistics } from '../app-shell/app-stores';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { SettingsOverflowMenu } from '../app-shell/settings-overflow-menu';
import { selectableYears, statisticsPath } from '../statistics-screen/statistics-projection';
import { YearSummaryImage } from './widgets/year-summary-image';
import { useSummaryCovers } from './use-summary-covers';
import { SummaryExportControls } from './summary-export-controls';
import { usePosterLanguage } from './use-poster-language';

export function YearSummaryScreen({ clock }: { clock?: () => Date }) {
  const { year: rawYear } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const state = useStatistics((s) => s);
  const [customize, setCustomize] = useState(false);
  const poster = usePosterLanguage();
  const { language } = poster;
  const year = rawYear && /^-?(0|[1-9]\d*)$/.test(rawYear) ? Number(rawYear) : NaN;
  const currentYear = useCurrentLocalYear(clock);
  const valid =
    Number.isSafeInteger(year) &&
    !!state.statistics &&
    !!state.goals &&
    selectableYears(state.statistics, state.goals.challenges, currentYear).includes(year);
  const options = useMemo(() => parseSummaryOptions(params), [params]);
  // Commit URL-backed controlled inputs within the change event.
  const change = (patch: Partial<SummaryOptions>) =>
    void navigate(summaryOptionsPath(year, { ...options, ...patch }), {
      replace: true,
      flushSync: true,
    });
  const selection = useMemo(
    () =>
      state.statistics && valid
        ? selectYearSummary(
            statisticsForYear(state.statistics, year),
            occurrencesForYear(state.statistics, year),
            state.statistics.coverById,
            options,
          )
        : null,
    [state.statistics, valid, year, options],
  );
  const { images, preparing } = useSummaryCovers(
    state.status === 'ready' ? selection : null,
    state.statistics?.coverById,
  );
  const goal = state.goals?.challenges.find((entry) => entry.year === year) ?? null;
  const exportInput = useMemo(
    () => selection && { year, selection, options, goal, images, language },
    [year, selection, options, goal, images, language],
  );
  const backPath = Number.isSafeInteger(year) ? statisticsPath(year) : statisticsPath('all');
  return (
    <>
      <ScreenAppBar
        title={valid ? `${t('my_year_in_books')} ${year}` : t('my_year_in_books')}
        back="always"
        backFallback={backPath}
        actions={<SettingsOverflowMenu />}
      />
      <Container
        data-testid="route-year-summary"
        maxWidth="lg"
        sx={{ py: 2, minWidth: 0, overflowWrap: 'anywhere' }}
      >
        {state.status === 'loading' && (
          <Typography role="status">{t('bookshelf_stats_loading')}</Typography>
        )}
        {state.status === 'error' && (
          <Box role="alert">
            <Typography>{t('bookshelf_stats_error')}</Typography>
            <Button onClick={() => void state.retry()}>{t('bookshelf_stats_retry')}</Button>
          </Box>
        )}
        {state.statistics && !valid && (
          <Typography role="status">{t('bookshelf_summary_year_unavailable')}</Typography>
        )}
        {selection && state.statistics && (
          <>
            <Button
              variant="outlined"
              sx={{ mb: 2 }}
              aria-expanded={customize}
              onClick={() => setCustomize((value) => !value)}
            >
              {t('customize')}
            </Button>
            {poster.failed && (
              <Typography role="alert">{t('bookshelf_language_load_failed')}</Typography>
            )}
            {customize && (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2,minmax(0,1fr))' },
                  gap: 1,
                  maxHeight: '50vh',
                  overflowY: 'auto',
                  p: 1,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <span id="summary-language">{t('language')}</span>
                  <Select
                    labelId="summary-language"
                    fullWidth
                    size="small"
                    value={poster.selected}
                    onChange={(event) => void poster.choose(event.target.value)}
                  >
                    {LANGUAGES.map(({ tag, name }) => (
                      <MenuItem key={tag} value={tag}>
                        <span lang={tag}>{name}</span>
                      </MenuItem>
                    ))}
                  </Select>
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <span id="summary-rating">{t('rating')}</span>
                  <Select
                    labelId="summary-rating"
                    fullWidth
                    size="small"
                    value={options.rating}
                    onChange={(event) => change({ rating: Number(event.target.value) })}
                  >
                    {Array.from({ length: 11 }, (_, i) => (
                      <MenuItem key={i} value={i / 2}>
                        {i === 0 ? t('all_ratings') : i === 10 ? 5 : `${i / 2}+`}
                      </MenuItem>
                    ))}
                  </Select>
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <span id="summary-sort_by">{t('sort_by')}</span>
                  <Select
                    labelId="summary-sort_by"
                    fullWidth
                    size="small"
                    value={options.sort}
                    onChange={(event) =>
                      change({
                        sort: event.target.value,
                        direction: event.target.value === 'rating' ? 'desc' : 'asc',
                      })
                    }
                  >
                    <MenuItem value="finish">{t('finish_date')}</MenuItem>
                    <MenuItem value="rating">{t('rating')}</MenuItem>
                    <MenuItem value="title">{t('title')}</MenuItem>
                  </Select>
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <span id="summary-bookshelf_summary_sort_direction">
                    {t('bookshelf_summary_sort_direction')}
                  </span>
                  <Select
                    labelId="summary-bookshelf_summary_sort_direction"
                    fullWidth
                    size="small"
                    value={options.direction}
                    onChange={(event) => change({ direction: event.target.value })}
                  >
                    <MenuItem value="asc">{t('bookshelf_summary_sort_ascending')}</MenuItem>
                    <MenuItem value="desc">{t('bookshelf_summary_sort_descending')}</MenuItem>
                  </Select>
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <span id="summary-bookshelf_summary_image_theme">
                    {t('bookshelf_summary_image_theme')}
                  </span>
                  <Select
                    labelId="summary-bookshelf_summary_image_theme"
                    fullWidth
                    size="small"
                    value={options.theme}
                    onChange={(event) => change({ theme: event.target.value })}
                  >
                    <MenuItem value="dark">{t('theme_mode_dark')}</MenuItem>
                    <MenuItem value="light">{t('theme_mode_light')}</MenuItem>
                  </Select>
                </Box>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={options.covers}
                      onChange={(event) => change({ covers: event.target.checked })}
                    />
                  }
                  label={t('only_books_with_covers')}
                />
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={!options.rereads}
                      onChange={(event) => change({ rereads: !event.target.checked })}
                    />
                  }
                  label={t('hide_rereads')}
                />
                {goal?.books && goal.books > 0 ? (
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={options.booksGoal}
                        onChange={(event) => change({ booksGoal: event.target.checked })}
                      />
                    }
                    label={t('books_challenge')}
                  />
                ) : null}
                {goal?.pages && goal.pages > 0 ? (
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={options.pagesGoal}
                        onChange={(event) => change({ pagesGoal: event.target.checked })}
                      />
                    }
                    label={t('pages_challenge')}
                  />
                ) : null}
                <Typography>{t('bookshelf_summary_cover_filter_help')}</Typography>
                <Button
                  onClick={() => {
                    poster.reset();
                    void navigate(summaryOptionsPath(year, defaultSummaryOptions), {
                      replace: true,
                    });
                  }}
                >
                  {t('bookshelf_summary_reset_filters')}
                </Button>
              </Box>
            )}
            <Box sx={{ mb: 2, color: 'text.secondary' }}>
              <Typography variant="body2">
                {t('bookshelf_summary_filtered_count', [String(selection.count)])}
              </Typography>
              <Typography variant="body2">
                {t('bookshelf_summary_shown_count', [
                  String(selection.tiles.length),
                  String(selection.count),
                ])}
              </Typography>
              <Typography variant="body2">{t('bookshelf_summary_tile_limit')}</Typography>
            </Box>
            {selection.count === 0 && (
              <Typography role="status">
                {t(
                  selection.period.metrics.finishedBooks === 0
                    ? 'bookshelf_stats_no_dated_readings'
                    : options.covers
                      ? 'bookshelf_summary_no_matching_covers'
                      : 'bookshelf_summary_no_matches',
                )}
              </Typography>
            )}
            <YearSummaryImage
              year={year}
              selection={selection}
              options={options}
              goal={goal}
              images={images}
              language={language}
            />
            {/* No image while the chosen language loads: it would still be the previous one. */}
            {state.status === 'ready' && exportInput && (
              <SummaryExportControls input={exportInput} preparing={preparing || poster.loading} />
            )}
            <Typography component="h2" variant="h6">
              {t('finished_books')}
            </Typography>
            <Box component="ol" sx={{ pl: 3, minWidth: 0 }}>
              {selection.matches.map((item) => (
                <li key={item.originalIndex}>
                  <MuiLink component={Link} to={`/book/${item.bookId}`}>
                    <bdi>{item.title}</bdi>
                  </MuiLink>{' '}
                  — <bdi>{item.author}</bdi> — <bdi>{formatDate(item.finishDate)}</bdi>
                </li>
              ))}
            </Box>
          </>
        )}
      </Container>
    </>
  );
}

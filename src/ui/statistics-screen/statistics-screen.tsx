// Port of lib/ui/statistics_screen/statistics_screen.dart,
// lib/ui/statistics_screen/widgets/statistics.dart,
// lib/ui/statistics_screen/widgets/books_by_status.dart,
// lib/ui/statistics_screen/widgets/read_stats.dart,
// lib/ui/statistics_screen/widgets/share_year_box.dart,
// lib/ui/statistics_screen/widgets/share_year_button.dart and
// lib/ui/statistics_screen/widgets/widgets.dart (exports).
import {
  Box,
  Button,
  Card,
  CardContent,
  Container,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Typography,
} from '@mui/material';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useToday } from './use-current-local-year';
import { BookStatus } from '../../core/constants/enums/book-status';
import { t, type StringKey } from '../../core/i18n/en';
import {
  statisticsForYear,
  type StatisticsPeriod,
} from '../../logic/statistics/compute-statistics';
import type { BookRecordStat } from '../../model/book-yearly-stat';
import { ReadingTime } from '../../model/reading-time';
import { compareYears } from '../../logic/statistics/compare-years';
import { indexReadings } from '../../logic/statistics/more-statistics';
import { useAppStores, useLibrary, useStatistics } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { SettingsOverflowMenu } from '../app-shell/settings-overflow-menu';
import { LazyReadStatsByMonth } from './widgets/lazy-read-stats-by-month';
import { averageValue } from './widgets/average-value';
import { MoreStatisticsCards } from './widgets/more-statistics-cards';
import { YearComparisonCard } from './widgets/year-comparison-card';
import { ReadingGoalCard } from './widgets/reading-goal-card';
import { BookCover } from '../books-screen/book-cover';
import {
  parseCompareYear,
  parseStatisticsYear,
  selectableYears,
  statisticsPath,
  type StatisticsYear,
} from './statistics-projection';

const statusLabels: readonly [BookStatus, StringKey][] = [
  [BookStatus.read, 'books_finished'],
  [BookStatus.inProgress, 'books_in_progress'],
  [BookStatus.forLater, 'books_for_later'],
  [BookStatus.unfinished, 'books_unfinished'],
];

function StatCard({ label, value }: { label: StringKey; value: string | number }) {
  return (
    <Card variant="outlined">
      <CardContent>
        <Typography component="h2" variant="h6">
          {t(label)}
        </Typography>
        <Typography variant="h5" component="p">
          {/* A number and its word keep their order in a right-to-left language. */}
          <bdi>{value}</bdi>
        </Typography>
      </CardContent>
    </Card>
  );
}

function RecordCard({
  label,
  record,
  time = false,
  hasCover,
}: {
  label: StringKey;
  record: BookRecordStat | null;
  time?: boolean;
  hasCover: boolean;
}) {
  if (!record) return null;
  const value = time
    ? ReadingTime.fromMilliSeconds(record.value).format() || '0'
    : `${record.value} ${t('pages_lowercase')}`;
  return (
    <Card variant="outlined">
      <CardContent>
        <Typography component="h2" variant="h6">
          {t(label)}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'start', gap: 2, minWidth: 0 }}>
          <BookCover id={record.bookId!} hasCover={hasCover} width={48} height={72} />
          <Typography sx={{ overflowWrap: 'anywhere', minWidth: 0 }}>
            <Link to={paths.book(record.bookId!)}>
              <bdi>{record.title}</bdi> — <bdi>{record.author}</bdi>
            </Link>
          </Typography>
        </Box>
        <Typography>
          <bdi>{value}</bdi>
        </Typography>
      </CardContent>
    </Card>
  );
}

function PeriodCards({
  period,
  coverById,
  more,
}: {
  /** The cards after the ones of Openreads. */
  more: ReactNode;
  period: StatisticsPeriod;
  coverById: ReadonlyMap<number, boolean>;
}) {
  const m = period.metrics;
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
        gap: 2,
        '& > *': { minWidth: 0 },
      }}
    >
      <Box sx={{ gridColumn: '1 / -1', minWidth: 0 }}>
        <LazyReadStatsByMonth series={period.booksByMonth} kind="books" />
      </Box>
      <Box sx={{ gridColumn: '1 / -1', minWidth: 0 }}>
        <LazyReadStatsByMonth series={period.pagesByMonth} kind="pages" />
      </Box>
      <StatCard label="finished_books" value={m.finishedBooks} />
      <StatCard label="finished_pages" value={m.finishedPages} />
      <StatCard label="average_rating" value={averageValue(m.averageRating, 'rating')} />
      <StatCard label="average_pages" value={averageValue(m.averagePages, 'pages')} />
      <StatCard label="average_reading_time" value={averageValue(m.averageReadingTime, 'time')} />
      <RecordCard
        label="longest_book"
        record={m.longestBook}
        hasCover={coverById.get(m.longestBook?.bookId ?? -1) ?? false}
      />
      <RecordCard
        label="shortest_book"
        record={m.shortestBook}
        hasCover={coverById.get(m.shortestBook?.bookId ?? -1) ?? false}
      />
      <RecordCard
        label="fastest_book"
        record={m.fastestBook}
        hasCover={coverById.get(m.fastestBook?.bookId ?? -1) ?? false}
        time
      />
      <RecordCard
        label="slowest_book"
        record={m.slowestBook}
        hasCover={coverById.get(m.slowestBook?.bookId ?? -1) ?? false}
        time
      />
      {more}
    </Box>
  );
}

export function StatisticsScreen({ clock }: { clock?: () => Date }) {
  const state = useStatistics((s) => s);
  const { statistics: statisticsStore } = useAppStores();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const today = useToday(clock);
  const currentYear = today.getFullYear();
  const [editing, setEditing] = useState<{ generation: number; key: string } | null>(null);
  const years = useMemo(
    () =>
      state.statistics && state.goals
        ? selectableYears(state.statistics, state.goals.challenges, currentYear)
        : null,
    [state.statistics, state.goals, currentYear],
  );
  const rawYear = params.get('year');
  const year = years ? parseStatisticsYear(rawYear, years) : null;
  const invalid = years !== null && year === null;
  useEffect(() => {
    if (invalid)
      void navigate(statisticsPath('all'), {
        replace: true,
        state: { statisticsInvalidYear: true },
      });
  }, [invalid, navigate]);
  const selected: StatisticsYear = year ?? 'all';
  const finishedYears = state.statistics?.years ?? [];
  const compare = parseCompareYear(params.get('compare'), selected, finishedYears);
  const comparison = useMemo(
    () =>
      state.statistics && selected !== 'all' && compare !== null
        ? compareYears(state.statistics, selected, compare, today)
        : null,
    [state.statistics, selected, compare, today],
  );
  // Here, because the cards are made anew for every year.
  const books = useLibrary((s) => s.books);
  const readings = useMemo(() => indexReadings(books), [books]);
  const others = finishedYears.filter((y) => y !== selected);
  const goalYear = selected === 'all' ? currentYear : selected;
  const goalKey = `${selected}/${goalYear}`;
  const goalRestored = editing !== null && editing.generation !== state.generation;
  // Keep the notice across a restore's loading gap, but forget edits on navigation or rollover.
  if (editing && !goalRestored && years && editing.key !== goalKey) setEditing(null);
  const period =
    state.statistics &&
    (selected === 'all' ? state.statistics.all : statisticsForYear(state.statistics, selected));
  return (
    <>
      <ScreenAppBar title={t('statistics')} actions={<SettingsOverflowMenu />} />
      <Container
        data-testid="route-statistics"
        maxWidth="lg"
        sx={{
          py: 3,
          minWidth: 0,
          overflowWrap: 'break-word',
          // A long word at a large text size, such as the German for "average", is not cut off. Only
          // then with hyphens: they also part words that would fit on the next line.
          '& h2, & h3': {
            overflowWrap: 'anywhere',
            '@media (max-width: 22rem)': { hyphens: 'auto' },
          },
        }}
      >
        {goalRestored && (
          <Box role="alert">
            <Typography>{t('bookshelf_goal_restored_conflict')}</Typography>
            <Button
              onClick={() => {
                setEditing(null);
                void statisticsStore.getState().retry();
              }}
            >
              {t('bookshelf_stats_retry')}
            </Button>
          </Box>
        )}
        {(invalid ||
          (location.state as { statisticsInvalidYear?: boolean } | null)
            ?.statisticsInvalidYear) && (
          <Typography role="status">{t('bookshelf_stats_invalid_year')}</Typography>
        )}
        {state.status === 'loading' && (
          <Typography role="status">
            {t(state.statistics ? 'bookshelf_stats_updating' : 'bookshelf_stats_loading')}
          </Typography>
        )}
        {state.status === 'error' && (
          <Box role="alert">
            <Typography>{t('bookshelf_stats_error')}</Typography>
            <Button onClick={() => void statisticsStore.getState().retry()}>
              {t('bookshelf_stats_retry')}
            </Button>
          </Box>
        )}
        {state.status === 'ready-empty' && <Typography>{t('add_books_and_come_back')}</Typography>}
        {period && years && (
          <>
            <FormControl sx={{ minWidth: 'min(11.25rem, 100%)', maxWidth: '100%', mb: 3 }}>
              <InputLabel id="statistics-year-label">{t('bookshelf_stats_select_year')}</InputLabel>
              <Select
                labelId="statistics-year-label"
                value={selected}
                label={t('bookshelf_stats_select_year')}
                onChange={(event) => {
                  setEditing(null);
                  // Here and below, the same page: Back does not step through every choice.
                  void navigate(statisticsPath(event.target.value, compare), { replace: true });
                }}
              >
                {years.map((option) => (
                  <MenuItem key={option} value={option}>
                    {option === 'all' ? t('all_years') : option}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {selected !== 'all' && others.length > 0 && (
              <FormControl
                sx={{ minWidth: 'min(11.25rem, 100%)', maxWidth: '100%', mb: 3, ml: { sm: 2 } }}
              >
                <InputLabel id="statistics-compare-label" shrink>
                  {t('bookshelf_compare_with')}
                </InputLabel>
                <Select<number | ''>
                  labelId="statistics-compare-label"
                  displayEmpty
                  notched
                  value={compare ?? ''}
                  label={t('bookshelf_compare_with')}
                  onChange={(event) => {
                    const other = event.target.value;
                    void navigate(statisticsPath(selected, other === '' ? null : other), {
                      replace: true,
                    });
                  }}
                >
                  <MenuItem value="">{t('bookshelf_compare_none')}</MenuItem>
                  {[...others]
                    .sort((x, y) => y - x)
                    .map((y) => (
                      <MenuItem key={y} value={y}>
                        {y}
                      </MenuItem>
                    ))}
                </Select>
              </FormControl>
            )}
            <Typography sx={{ mb: 2 }}>{t('bookshelf_stats_all_explanation')}</Typography>
            {selected !== 'all' && period.metrics.finishedBooks === 0 && (
              <Typography>{t('bookshelf_stats_no_dated_readings')}</Typography>
            )}
            <Box key={selected}>
              <ReadingGoalCard
                key={`${goalKey}/${state.generation}`}
                year={goalYear}
                period={
                  selected === 'all' ? statisticsForYear(state.statistics!, currentYear) : period
                }
                today={today}
                snapshot={state.goals!}
                generation={state.generation}
                onEditStart={() => setEditing({ generation: state.generation, key: goalKey })}
                onEditEnd={() => setEditing(null)}
              />
              {selected === 'all' && (
                <Card variant="outlined" sx={{ mb: 2 }}>
                  <CardContent>
                    <Typography component="h2" variant="h6">
                      {t('all_books_by_status')}
                    </Typography>
                    <Typography>{t('bookshelf_stats_status_explanation')}</Typography>
                    {statusLabels.map(([status, label]) => (
                      <Box
                        key={status}
                        sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}
                      >
                        <span>{t(label)}</span>
                        <span>{state.statistics!.statusCounts[status]}</span>
                      </Box>
                    ))}
                  </CardContent>
                </Card>
              )}
              {selected !== 'all' && (
                <Button component={Link} to={paths.yearSummary(selected)}>
                  {t('share_year_in_books')}
                </Button>
              )}
              {comparison && <YearComparisonCard comparison={comparison} />}
              <PeriodCards
                period={period}
                coverById={state.statistics!.coverById}
                more={<MoreStatisticsCards readings={readings} year={selected} today={today} />}
              />
            </Box>
          </>
        )}
      </Container>
    </>
  );
}

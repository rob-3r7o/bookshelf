// The cards of the statistics Openreads does not have. A card without anything to say is left out.
import { Box, Card, CardContent, Link as MuiLink, Typography } from '@mui/material';
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { t } from '../../../core/i18n/en';
import { tg } from '../../../core/i18n/genres';
import {
  moreStatistics,
  type Ranked,
  type ReadingIndex,
  type Streak,
} from '../../../logic/statistics/more-statistics';
import type { BookGenre } from '../../../model/book-genre';
import { paths } from '../../app-shell/routes';
import { genreName } from '../../common/genre-name';

function MoreCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Card variant="outlined">
      <CardContent>
        <Typography component="h2" variant="h6">
          {label}
        </Typography>
        {children}
      </CardContent>
    </Card>
  );
}

function RankingCard({
  label,
  kind,
  entries,
  shown = (name) => name,
}: {
  label: string;
  kind: 'author' | 'genre' | 'tag';
  entries: readonly Ranked[];
  /** What is written for an entry. */
  shown?: (name: string) => string;
}) {
  if (entries.length === 0) return null;
  return (
    <MoreCard label={label}>
      <Typography variant="body2" color="text.secondary">
        {t('finished_books')}
      </Typography>
      <Box
        component="ol"
        sx={{ listStyle: 'none', m: 0, mt: 0.5, p: 0 }}
        data-testid={`top-${kind}`}
      >
        {entries.map(({ name, count }) => (
          <Box
            component="li"
            key={name}
            sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.25 }}
          >
            <MuiLink
              component={Link}
              to={paths.similar(kind, name)}
              underline="hover"
              sx={{ minWidth: 0, overflowWrap: 'anywhere' }}
            >
              <bdi>{shown(name)}</bdi>
            </MuiLink>
            <span>{count}</span>
          </Box>
        ))}
      </Box>
    </MoreCard>
  );
}

function StreakCard({
  label,
  streak,
  current,
  testId,
}: {
  label: string;
  streak: Streak;
  /** Whether the period goes up to today. */
  current: boolean;
  testId: string;
}) {
  // One is not a run.
  if (streak.longest < 2) return null;
  return (
    <MoreCard label={label}>
      <Box data-testid={testId}>
        <Typography>{t('bookshelf_stats_streak_longest', [streak.longest])}</Typography>
        {current ? (
          <Typography>{t('bookshelf_stats_streak_now', [streak.current])}</Typography>
        ) : null}
      </Box>
    </MoreCard>
  );
}

export function MoreStatisticsCards({
  readings,
  year,
  today,
}: {
  readings: ReadingIndex;
  year: number | 'all';
  today: Date;
}) {
  const more = useMemo(() => moreStatistics(readings, year, today), [readings, year, today]);
  const current = year === 'all' || year === today.getFullYear();
  return (
    <>
      {more.pagesPerDay !== null ? (
        <MoreCard label={t('bookshelf_stats_pages_per_day')}>
          <Typography variant="h5" component="p" data-testid="pages-per-day">
            {more.pagesPerDay}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('bookshelf_stats_pages_per_day_about')}
          </Typography>
        </MoreCard>
      ) : null}
      <StreakCard
        label={t('bookshelf_stats_months_in_a_row')}
        streak={more.monthsInARow}
        current={current}
        testId="months-in-a-row"
      />
      <StreakCard
        label={t('bookshelf_stats_days_in_a_row')}
        streak={more.daysInARow}
        current={current}
        testId="days-in-a-row"
      />
      <RankingCard
        label={t('bookshelf_stats_top_authors')}
        kind="author"
        entries={more.topAuthors}
      />
      <RankingCard
        label={tg('bookshelf_genres_most_read')}
        kind="genre"
        entries={more.topGenres}
        shown={(genre) => genreName(genre as BookGenre)}
      />
      <RankingCard label={t('bookshelf_stats_top_tags')} kind="tag" entries={more.topTags} />
    </>
  );
}

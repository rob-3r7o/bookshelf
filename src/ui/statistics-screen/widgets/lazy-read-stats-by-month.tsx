import { lazy, Suspense } from 'react';
import type { ReadStatsByMonthProps } from './read-stats-by-month';
import { t } from '../../../core/i18n/en';

const MonthlyChart = lazy(async () => ({
  default: (await import('./read-stats-by-month')).ReadStatsByMonth,
}));

/** P4-4 mounts this wrapper only for the selected statistics period. */
export function LazyReadStatsByMonth(props: ReadStatsByMonthProps) {
  return (
    <Suspense fallback={<p role="status">{t('bookshelf_stats_loading')}</p>}>
      <MonthlyChart {...props} />
    </Suspense>
  );
}

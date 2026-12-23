// Two years side by side: totals, averages and finished books by month (P6-7). New compared with
// Openreads. The columns are drawn with plain boxes: the chart library is not worth loading for them.
import { Box, Button, Card, CardContent, Typography } from '@mui/material';
import { useId, useState, type ReactNode } from 'react';
import { t } from '../../../core/i18n/en';
import type { YearComparison } from '../../../logic/statistics/compare-years';
import { averageValue } from './average-value';
import { monthName, shortMonthName } from './monthly-chart-data';
import './read-stats-by-month.css';

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** Colour and text together: the key also names the year. */
function Key({ index, year }: { index: 0 | 1; year: number }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
      <span className={`monthly-chart-swatch year-comparison-${index}`} />
      {year}
    </Box>
  );
}

export function YearComparisonCard({ comparison }: { comparison: YearComparison }) {
  const { year, other, periods, soFar, months } = comparison;
  const [a, b] = [periods[0].metrics, periods[1].metrics];
  const [open, setOpen] = useState(false);
  const id = useId();
  const highest = Math.max(1, ...months.flat());

  // The word does not fit a phone in most languages.
  const difference = (
    <th scope="col" aria-label={t('bookshelf_compare_difference')}>
      ±
    </th>
  );
  const count = (label: string, x: number, y: number) => row(label, x, y, signed(x - y));
  const row = (label: string, x: ReactNode, y: ReactNode, change: ReactNode = '') => (
    <tr key={label}>
      <th scope="row">{label}</th>
      <td>
        <bdi>{x}</bdi>
      </td>
      <td>
        <bdi>{y}</bdi>
      </td>
      <td>
        <bdi dir="ltr">{change}</bdi>
      </td>
    </tr>
  );

  return (
    <Card
      variant="outlined"
      sx={{ mb: 2, minWidth: 0 }}
      className="monthly-chart"
      data-testid="year-comparison"
    >
      <CardContent>
        <Typography component="h2" variant="h6">
          {t('bookshelf_compare_title', [year, other])}
        </Typography>
        <table className="monthly-chart-table year-comparison-table">
          <thead>
            <tr>
              <td />
              <th scope="col">
                <Key index={0} year={year} />
              </th>
              <th scope="col">
                <Key index={1} year={other} />
              </th>
              {difference}
            </tr>
          </thead>
          <tbody>
            {soFar && count(t('bookshelf_compare_so_far'), soFar[0], soFar[1])}
            {count(t('finished_books'), a.finishedBooks, b.finishedBooks)}
            {count(t('finished_pages'), a.finishedPages, b.finishedPages)}
            {row(
              t('average_rating'),
              averageValue(a.averageRating, 'rating'),
              averageValue(b.averageRating, 'rating'),
            )}
            {row(
              t('average_pages'),
              averageValue(a.averagePages, 'pages'),
              averageValue(b.averagePages, 'pages'),
            )}
            {row(
              t('average_reading_time'),
              averageValue(a.averageReadingTime, 'time'),
              averageValue(b.averageReadingTime, 'time'),
            )}
          </tbody>
        </table>
        <Typography component="h3" sx={{ mt: 2, fontWeight: 'bold' }}>
          {t('finished_books_by_month')}
        </Typography>
        {/* The table below has the numbers. Time runs left to right, as in the other charts. */}
        <div className="year-comparison-plot" dir="ltr" aria-hidden="true">
          {months.map((pair, month) => (
            <div key={month} className="year-comparison-month">
              <div className="year-comparison-bars">
                {pair.map((n, i) => (
                  <span
                    key={i}
                    className={`year-comparison-${i}`}
                    style={{ height: `${(n / highest) * 100}%` }}
                  />
                ))}
              </div>
              <span className="year-comparison-label">{shortMonthName(month)}</span>
            </div>
          ))}
        </div>
        <Button aria-expanded={open} aria-controls={`${id}-table`} onClick={() => setOpen(!open)}>
          {t(open ? 'bookshelf_stats_chart_data_hide' : 'bookshelf_stats_chart_data_show')}
        </Button>
        <div id={`${id}-table`} hidden={!open}>
          <table className="monthly-chart-table year-comparison-table">
            <caption>{t('finished_books_by_month')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('bookshelf_stats_chart_month')}</th>
                <th scope="col">{year}</th>
                <th scope="col">{other}</th>
                {difference}
              </tr>
            </thead>
            <tbody>{months.map(([x, y], month) => count(monthName(month), x, y))}</tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

// Port of lib/ui/statistics_screen/widgets/read_stats_by_month.dart
import { Bar, BarChart, ResponsiveContainer, YAxis, usePlotArea, useYAxisScale } from 'recharts';
import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { BookReadStat } from '../../../model/book-read-stat';
import { t } from '../../../core/i18n/en';
import { ChartLegendElement } from './chart-legend-element';
import { ChartDataTable } from './chart-data-table';
import { monthName, monthlyChartData, type MonthlyChartData } from './monthly-chart-data';
import './read-stats-by-month.css';

const shortMonths = [
  'january_short',
  'february_short',
  'march_short',
  'april_short',
  'may_short',
  'june_short',
  'july_short',
  'august_short',
  'september_short',
  'october_short',
  'november_short',
  'december_short',
] as const;

// One net label per group, independent of which format tops either half of the stack.
function MonthLabels({
  rows,
  inspect,
}: {
  rows: MonthlyChartData['rows'];
  inspect: (index: number) => void;
}) {
  const plot = usePlotArea();
  const scale = useYAxisScale();
  const zero = scale?.(0);
  if (!plot || !scale || zero == null) return null;
  const step = plot.width / rows.length;
  // Reserve 9px per 12px monospace glyph plus a gap. Clamp edge labels inside the plot.
  const labels = [];
  let nextFree = plot.x;
  for (const [i, row] of rows.entries()) {
    const center = plot.x + (i + 0.5) * step;
    const above = row.positive > 0;
    const edge = scale(above ? row.positive : row.negative);
    const width = String(row.total).length * 9 + 4;
    const left = Math.max(plot.x, Math.min(center - width / 2, plot.x + plot.width - width));
    const show = row.hasComponent && edge != null && width <= plot.width && left >= nextFree;
    if (show) nextFree = left + width;
    labels.push(
      <g key={i}>
        {show && (
          <text
            className="monthly-chart-value"
            x={left + width / 2}
            y={edge + (above ? -5 : 14)}
            textAnchor="middle"
          >
            {row.total}
          </text>
        )}
        {i % Math.ceil(36 / step) === 0 && (
          <text
            className="monthly-chart-month"
            x={Math.max(plot.x + 15, center)}
            y={plot.y + plot.height + 32}
            textAnchor="middle"
          >
            {t(shortMonths[i]!)}
          </text>
        )}
        <rect
          x={center - step / 2}
          width={step}
          y={plot.y}
          height={plot.height}
          fill="transparent"
          onPointerEnter={() => inspect(i)}
          onPointerDown={() => inspect(i)}
        />
      </g>,
    );
  }
  return (
    <g>
      <line
        className="monthly-chart-zero"
        x1={plot.x}
        x2={plot.x + plot.width}
        y1={zero}
        y2={zero}
      />
      {labels}
    </g>
  );
}

export interface ReadStatsByMonthProps {
  series: BookReadStat;
  kind: 'books' | 'pages';
}

/** A single keyboard stop exposes each month; the companion table carries every value. */
export function ReadStatsByMonth({ series, kind }: ReadStatsByMonthProps) {
  const data = useMemo(() => monthlyChartData(series), [series]);
  const [active, setActive] = useState<number | null>(null);
  const [tableOpen, setTableOpen] = useState(false);
  const id = useId();
  const title = t(kind === 'books' ? 'finished_books_by_month' : 'finished_pages_by_month');
  const explanation = t(
    kind === 'books'
      ? 'bookshelf_stats_chart_books_explanation'
      : 'bookshelf_stats_chart_pages_explanation',
  );
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((current) => ((current ?? -1) + 1) % 12);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current) => ((current ?? 12) + 11) % 12);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(11);
    }
  };
  const tooltip = active === null ? null : data.rows[active]!;
  return (
    <section className="monthly-chart" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p id={`${id}-scope`}>{explanation}</p>
      {/* Time runs left to right in every language, as in Dart's chart, and so do the arrows. */}
      <div
        className="monthly-chart-plot"
        dir="ltr"
        role="img"
        tabIndex={0}
        aria-label={t('bookshelf_stats_chart_accessible_summary', [title])}
        aria-describedby={`${id}-scope ${id}-selection`}
        onKeyDown={onKeyDown}
        onFocus={() => setActive((current) => current ?? 0)}
      >
        <div aria-hidden="true">
          <ResponsiveContainer
            width="100%"
            height={254}
            initialDimension={{ width: 320, height: 254 }}
          >
            <BarChart
              data={data.rows}
              stackOffset="sign"
              accessibilityLayer={false}
              margin={{ top: 20, right: 4, bottom: 40, left: 4 }}
            >
              <YAxis hide domain={[...data.domain]} allowDataOverflow />
              {(['paper', 'ebook', 'audio'] as const).map((key) => (
                <Bar
                  key={key}
                  className={`monthly-chart-${key}`}
                  dataKey={key}
                  stackId="formats"
                  fill={`var(--chart-${key})`}
                  isAnimationActive={false}
                />
              ))}
              <MonthLabels rows={data.rows} inspect={setActive} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <p id={`${id}-selection`} className="monthly-chart-selection" aria-live="polite">
        {tooltip
          ? t('bookshelf_stats_chart_inspect', [
              monthName(active!),
              tooltip.paper,
              tooltip.ebook,
              tooltip.audio,
              tooltip.total,
            ])
          : t('bookshelf_stats_chart_accessible_summary', [title])}
      </p>
      {data.rows.every((row) => !row.hasComponent) && (
        <p>
          {t(
            kind === 'books' ? 'bookshelf_stats_chart_empty' : 'bookshelf_stats_chart_pages_empty',
          )}
        </p>
      )}
      <ChartLegendElement sums={data.sums} />
      <button
        type="button"
        aria-expanded={tableOpen}
        aria-controls={`${id}-table`}
        onClick={() => setTableOpen((open) => !open)}
      >
        {t(tableOpen ? 'bookshelf_stats_chart_data_hide' : 'bookshelf_stats_chart_data_show')}
      </button>
      <div id={`${id}-table`} hidden={!tableOpen}>
        <ChartDataTable data={data} caption={title} />
      </div>
    </section>
  );
}

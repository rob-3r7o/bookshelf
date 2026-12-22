// Port of lib/ui/statistics_screen/widgets/chart_legend_element.dart
import type { MonthlyChartData } from './monthly-chart-data';
import { t } from '../../../core/i18n/en';

export function ChartLegendElement({ sums }: { sums: MonthlyChartData['sums'] }) {
  return (
    <ul role="list" className="monthly-chart-legend" aria-label={t('bookshelf_stats_chart_format')}>
      <li>
        <span className="monthly-chart-swatch monthly-chart-swatch--audio" />
        {t('book_format_audiobook_plural')}: {sums.audio}
      </li>
      <li>
        <span className="monthly-chart-swatch monthly-chart-swatch--ebook" />
        {t('book_format_ebook_plural')}: {sums.ebook}
      </li>
      <li>
        <span className="monthly-chart-swatch monthly-chart-swatch--paper" />
        {t('book_format_paper_plural')}: {sums.paper}
      </li>
    </ul>
  );
}

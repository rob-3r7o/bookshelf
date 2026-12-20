import { t } from '../../../core/i18n/en';
import { monthName, type MonthlyChartData } from './monthly-chart-data';

export function ChartDataTable({ data, caption }: { data: MonthlyChartData; caption: string }) {
  return (
    <table className="monthly-chart-table">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{t('bookshelf_stats_chart_month')}</th>
          <th scope="col">{t('book_format_paper_plural')}</th>
          <th scope="col">{t('book_format_ebook_plural')}</th>
          <th scope="col">{t('book_format_audiobook_plural')}</th>
          <th scope="col">{t('bookshelf_stats_chart_total')}</th>
        </tr>
      </thead>
      <tbody>
        {data.rows.map((row, i) => (
          <tr key={i}>
            <th scope="row">{monthName(i)}</th>
            <td>{row.paper}</td>
            <td>{row.ebook}</td>
            <td>{row.audio}</td>
            <td>{row.total}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

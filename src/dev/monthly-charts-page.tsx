import { LazyReadStatsByMonth } from '../ui/statistics-screen/widgets/lazy-read-stats-by-month';
import type { BookReadStat } from '../model/book-read-stat';

export default function MonthlyChartsPage() {
  const fixture = new URLSearchParams(location.search).get('fixture');
  const bins = (first = 0) => [first, ...Array<number>(11).fill(0)];
  const byFormat: BookReadStat['byFormat'] = (() => {
    switch (fixture) {
      case 'negative':
        return [bins(), bins(), bins(-100), bins()] as const;
      case 'cancel':
        return [bins(), bins(100), bins(-100), bins()] as const;
      case 'large':
        return [
          bins(),
          Array.from({ length: 12 }, (_, i) => 123456789 + i),
          bins(),
          bins(),
        ] as const;
      case 'empty':
        return [bins(), bins(), bins(), bins()] as const;
      default:
        return [bins(1), bins(2), bins(3), bins(4)] as const;
    }
  })();
  const all = bins().map((_, i) =>
    Object.values(byFormat).reduce((sum, values) => sum + values[i]!, 0),
  );
  return (
    <main style={{ padding: 16 }}>
      <LazyReadStatsByMonth
        kind={fixture === 'books' ? 'books' : 'pages'}
        series={{ all, byFormat }}
      />
    </main>
  );
}

import { act, cleanup, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import * as computation from '../../src/logic/statistics/compute-statistics';
import * as readings from '../../src/logic/statistics/more-statistics';
import { mixedLibrary } from '../helpers/statistics-workload';
import { renderRoutes, stubStores } from './helpers/app-harness';

vi.mock('../../src/ui/statistics-screen/widgets/lazy-read-stats-by-month', () => ({
  LazyReadStatsByMonth: () => null,
}));

it('opens the lazy summary directly and preserves the covers filter', async () => {
  const { stores } = renderRoutes(['/statistics/year/2026?covers=1']);
  const stop = stores.statistics.getState().start();
  try {
    const books = mixedLibrary().map((book) => book.copyWith({ hasCover: false }));
    act(() =>
      stores.statistics.setState({
        status: 'ready',
        statistics: computation.computeStatistics(books),
        goals: { challenges: [], raw: null, coversGeneration: '0' },
      }),
    );
    expect(await screen.findByText('No books with covers match these options.')).toBeTruthy();
    expect(screen.getByTestId('summary-poster').textContent).toContain('2026');
  } finally {
    cleanup();
    stop();
  }
});

it('switches mounted Statistics periods without another query or aggregation', async () => {
  const books = mixedLibrary()
    .filter((b) => !b.deleted)
    .map((b) => ({ ...b.toJSON(), has_cover: 0 }));
  const compute = vi.spyOn(computation, 'computeStatistics');
  const index = vi.spyOn(readings, 'indexReadings');
  const select = vi.fn((sql: string) => Promise.resolve(sql.includes('deleted = 0') ? books : []));
  const { router, stores } = renderRoutes(['/statistics'], undefined, undefined, (lib) => {
    lib.db.select = select;
    return stubStores(lib);
  });
  const stop = stores.statistics.getState().start();
  try {
    await act(() => stores.statistics.getState().retry());
    expect(compute).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalled();
    select.mockClear();
    const snapshot = stores.statistics.getState().statistics!;
    for (const year of [...snapshot.years, 'all']) {
      await act(async () => {
        await router.navigate('/statistics?year=' + year);
      });
      expect(screen.getByRole('combobox', { name: 'Statistics year' }).textContent).toBe(
        year === 'all' ? 'All' : String(year),
      );
      const period = year === 'all' ? snapshot.all : snapshot.byYear.get(Number(year))!;
      expect(
        screen.getByRole('heading', { name: 'Finished books' }).nextElementSibling?.textContent,
      ).toBe(String(period.metrics.finishedBooks));
    }
    expect(compute).toHaveBeenCalledTimes(1);
    expect(index).toHaveBeenCalledTimes(1);
    expect(select).not.toHaveBeenCalled();
  } finally {
    cleanup();
    stop();
    compute.mockRestore();
    index.mockRestore();
  }
});

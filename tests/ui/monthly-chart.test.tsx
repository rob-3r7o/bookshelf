import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { computeStatistics } from '../../src/logic/statistics/compute-statistics';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { BookFormat, BookStatus } from '../../src/core/constants/enums/enums';
import type { BookReadStat } from '../../src/model/book-read-stat';
import { monthlyChartData } from '../../src/ui/statistics-screen/widgets/monthly-chart-data';
import { ReadStatsByMonth } from '../../src/ui/statistics-screen/widgets/read-stats-by-month';

const bins = () => Array<number>(12).fill(0);
afterEach(cleanup);
function series(
  values: Partial<Record<'paperback' | 'hardcover' | 'ebook' | 'audiobook', number[]>>,
): BookReadStat {
  return {
    all: bins(),
    byFormat: {
      [BookFormat.paperback]: values.paperback ?? bins(),
      [BookFormat.hardcover]: values.hardcover ?? bins(),
      [BookFormat.ebook]: values.ebook ?? bins(),
      [BookFormat.audiobook]: values.audiobook ?? bins(),
    },
  };
}

describe('monthly chart projection', () => {
  it('uses a negative domain for a negative-only month', () => {
    const data = monthlyChartData(series({ ebook: [-100] }));
    expect(data.domain).toEqual([-120, 0]);
    expect(data.rows[0]).toMatchObject({ ebook: -100, total: -100, positive: 0, negative: -100 });
  });
  it('draws cancelling signs as separate stacks and retains a zero net label', () => {
    const data = monthlyChartData(series({ paperback: [100], ebook: [-100] }));
    expect(data.domain).toEqual([-120, 120]);
    expect(data.rows[0]).toMatchObject({ paper: 100, ebook: -100, total: 0, hasComponent: true });
  });
  it('combines hardcover alone, retains four formats and sums sparse years', () => {
    const hardcover = bins();
    hardcover[2] = 4;
    const audio = bins();
    audio[11] = 3;
    const data = monthlyChartData(
      series({ hardcover, paperback: [2], ebook: [1], audiobook: audio }),
    );
    expect(data.rows).toHaveLength(12);
    expect(data.rows[2]!.paper).toBe(4);
    expect(data.sums).toEqual({ paper: 6, ebook: 1, audio: 3, total: 10 });
    expect(monthlyChartData(series({})).domain).toEqual([0, 1]);
  });
});

describe('ReadStatsByMonth', () => {
  it.each([0, 100])(
    'renders signed pages with %i hardcover pages and -100 ebook pages',
    (paper) => {
      const { container } = render(
        <ReadStatsByMonth kind="pages" series={series({ hardcover: [paper], ebook: [-100] })} />,
      );
      const zero = Number(container.querySelector('.monthly-chart-zero')!.getAttribute('y1'));
      // Recharts draws the path from the outer edge back to its stack baseline.
      function barEdge(format: string) {
        const path = container.querySelector('path.monthly-chart-' + format)!;
        const edge = Number(path.getAttribute('y'));
        expect(edge + Number(path.getAttribute('height'))).toBeCloseTo(zero);
        return edge;
      }
      expect(barEdge('ebook')).toBeGreaterThan(zero);
      if (paper) expect(barEdge('paper')).toBeLessThan(zero);
      else expect(container.querySelector('path.monthly-chart-paper')).toBeNull();
      const total = paper - 100;
      expect(
        [...container.querySelectorAll('.monthly-chart-value')].map((el) => el.textContent),
      ).toEqual([String(total)]);
      const plot = screen.getByRole('img', { name: /Finished pages by month/ });
      expect(plot.tabIndex).toBe(0);
      fireEvent.focus(plot);
      expect(
        screen.getByText(
          `January: Paper books ${paper}, E-books -100, Audiobooks 0, total ${total}.`,
        ),
      ).toBeTruthy();
      fireEvent.keyDown(plot, { key: 'ArrowRight' });
      expect(screen.getByText(/February: Paper books 0/)).toBeTruthy();
      expect(screen.getByText('E-books: -100')).toBeTruthy();
      expect(screen.getByText(`Paper books: ${paper}`)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Show monthly data table' }));
      const table = screen.getByRole('table', { name: 'Finished pages by month' });
      expect(table.querySelectorAll('tbody tr')).toHaveLength(12);
      expect(
        [...table.querySelectorAll('tbody tr:first-child > *')].map((el) => el.textContent),
      ).toEqual(['January', String(paper), '-100', '0', String(total)]);
    },
  );
  it('counts finishes across years even with missing or zero pages', () => {
    const dates = ['2025-01-01', '2026-01-01'].map((value) => DartDateTime.parse(value));
    const { all } = computeStatistics(
      dates.map(
        (date, i) =>
          new Book({
            id: i + 1,
            title: 'Example',
            author: 'Author',
            status: BookStatus.read,
            dateAdded: date,
            dateModified: date,
            pages: i === 0 ? null : 0,
            readings: [new Reading(null, date, null)],
          }),
      ),
    );
    expect(monthlyChartData(all.booksByMonth).rows[0]?.total).toBe(2);
    render(<ReadStatsByMonth kind="pages" series={all.pagesByMonth} />);
    expect(screen.getByText(/Monthly page totals are zero/)).toBeTruthy();
    expect(screen.queryByText(/No finished readings/)).toBeNull();
  });
  it('explains zero pages even when readings finish and paper formats cancel', () => {
    render(
      <ReadStatsByMonth kind="pages" series={series({ paperback: [100], hardcover: [-100] })} />,
    );
    expect(screen.getByText(/Monthly page totals are zero/)).toBeTruthy();
    expect(screen.queryByText(/No finished readings/)).toBeNull();
  });
  it('explains empty data and keeps exact large values in the table', () => {
    const large = bins().fill(123456789);
    render(
      <>
        <ReadStatsByMonth kind="books" series={series({})} />
        <ReadStatsByMonth kind="pages" series={series({ hardcover: large })} />
      </>,
    );
    const labels = document.querySelectorAll('.monthly-chart-value');
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.length).toBeLessThan(12);
    expect(screen.getByText('No finished readings are recorded in these months.')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Show monthly data table' })[1]!);
    expect(screen.getByRole('table', { name: 'Finished pages by month' }).textContent).toContain(
      '123456789',
    );
  });
});

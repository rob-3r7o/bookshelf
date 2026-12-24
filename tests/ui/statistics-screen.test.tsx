import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BookStatus } from '../../src/core/constants/enums/book-status';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { YearlyChallenge } from '../../src/model/yearly-challenge';
import { computeStatistics } from '../../src/logic/statistics/compute-statistics';
import {
  parseStatisticsYear,
  selectableYears,
} from '../../src/ui/statistics-screen/statistics-projection';
import { StatisticsScreen } from '../../src/ui/statistics-screen/statistics-screen';
import type { ReadStatsByMonthProps } from '../../src/ui/statistics-screen/widgets/read-stats-by-month';
import { renderRoutes, stubLibrary, stubStores } from './helpers/app-harness';

const chart = vi.hoisted(() => vi.fn<(props: ReadStatsByMonthProps) => void>());
vi.mock('../../src/ui/statistics-screen/widgets/lazy-read-stats-by-month', () => ({
  LazyReadStatsByMonth: (props: ReadStatsByMonthProps) => {
    chart(props);
    return <h2>{props.kind} chart</h2>;
  },
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  chart.mockClear();
});

const date = DartDateTime.parse('2020-01-01');
function book(
  id: number,
  title: string,
  pages: number,
  rating: number,
  readings: Reading[],
  status: BookStatus = 0,
) {
  return new Book({
    id,
    title,
    author: 'Writer',
    status,
    pages,
    rating,
    readings,
    dateAdded: date,
    dateModified: date,
  });
}
const dated = (start: string, finish: string) =>
  new Reading(DartDateTime.parse(start), DartDateTime.parse(finish));
const undated = book(9, 'Undated', 200, 30, []);
const result = computeStatistics([
  book(8, 'January', 120, 40, [dated('2030-01-01', '2030-01-03')]),
  undated,
  book(10, 'Later', 500, 50, [], 2),
  book(11, 'February', 60, 20, [dated('2030-02-02', '2030-02-02')]),
  book(12, 'Previous', 300, 50, [dated('2029-01-01', '2029-01-08')]),
]);
const goals = {
  raw: null,
  challenges: [new YearlyChallenge(2040, 3, null)],
  coversGeneration: '0',
};
const ready = { status: 'ready', statistics: result, goals, error: null } as const;

function mount(year = 'all', clock = () => new Date(2026, 11, 20)) {
  return renderRoutes(
    ['/statistics?year=' + year],
    [{ path: '/statistics', element: <StatisticsScreen clock={clock} /> }],
  );
}

const heading = (name: string) => screen.getByRole('heading', { name });
const scalar = (name: string) => heading(name).nextElementSibling?.textContent;
function record(name: string, title: string, id: number, value: string) {
  const card = heading(name).parentElement!;
  const link = within(card).getByRole('link', { name: title + ' — Writer' });
  expect(link.getAttribute('href')).toBe('/book/' + id);
  expect(card.lastElementChild?.textContent).toBe(value);
}
function months(books: number[], pages: number[]) {
  for (const [kind, bins] of [
    ['books', books],
    ['pages', pages],
  ] as const) {
    const expected = [...bins, ...Array<number>(12 - bins.length).fill(0)];
    const props = chart.mock.calls.find(([p]) => p.kind === kind)?.[0];
    expect(props?.series.all).toEqual(expected);
    expect(props?.series.byFormat[0]).toEqual(expected);
  }
}

describe('statistics screen', () => {
  it('projects sparse years and rejects malformed or removed values', () => {
    const years = selectableYears(result, goals.challenges, 2026);
    expect(years).toEqual(['all', 2040, 2030, 2029, 2026]);
    expect(parseStatisticsYear('2040', years)).toBe(2040);
    for (const raw of ['2027', '2030x', '02030', 'Infinity'])
      expect(parseStatisticsYear(raw, years)).toBeNull();
  });

  it.each(['all', '2030'])(
    'shows %s cards in order with exact chart inputs, values and links',
    (year) => {
      const { stores } = mount(year);
      act(() => stores.statistics.setState(ready));
      const all = year === 'all';
      expect(screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)).toEqual([
        ...(all ? ['Reading goal — 2026', 'All books by status'] : ['Reading goal — 2030']),
        'books chart',
        'pages chart',
        'Finished books',
        'Finished pages',
        'Average rating',
        'Average number of pages',
        'Average reading time',
        'Longest book',
        'Shortest book',
        'Fastest read book',
        'Slowest read book',
      ]);
      if (all) {
        for (const [label, count] of Object.entries({
          Finished: 4,
          'In progress': 0,
          'For later': 1,
          Unfinished: 0,
        })) {
          expect(screen.getByText(label).nextElementSibling?.textContent).toBe(String(count));
        }
      }
      months(all ? [2, 1] : [1, 1], all ? [420, 60] : [120, 60]);
      expect(scalar('Finished books')).toBe(all ? '4' : '2');
      expect(scalar('Finished pages')).toBe(all ? '680' : '180');
      expect(scalar('Average rating')).toBe(all ? '3.5' : '3.0');
      expect(scalar('Average number of pages')).toBe(all ? '170 pages' : '90 pages');
      expect(scalar('Average reading time')).toBe(all ? '4 days' : '2 days');
      record(
        'Longest book',
        all ? 'Previous' : 'January',
        all ? 12 : 8,
        all ? '300 pages' : '120 pages',
      );
      record('Shortest book', 'February', 11, '60 pages');
      record('Fastest read book', 'February', 11, '1 day');
      record(
        'Slowest read book',
        all ? 'Previous' : 'January',
        all ? 12 : 8,
        all ? '8 days' : '3 days',
      );
    },
  );

  it('counts an undated-only library in lifetime metrics without fabricating months or durations', () => {
    const { stores } = mount();
    act(() => stores.statistics.setState({ ...ready, statistics: computeStatistics([undated]) }));
    months([], []);
    expect(scalar('Finished books')).toBe('1');
    expect(scalar('Finished pages')).toBe('200');
    expect(scalar('Average rating')).toBe('3.0');
    expect(scalar('Average number of pages')).toBe('200 pages');
    expect(scalar('Average reading time')).toBe('0');
    record('Longest book', 'Undated', 9, '200 pages');
    record('Shortest book', 'Undated', 9, '200 pages');
    expect(screen.queryAllByRole('heading', { name: /read book$/ })).toHaveLength(0);
  });

  it('refreshes covers for undated length and custom-time winners without changing totals', async () => {
    const lib = stubLibrary();
    const timed = book(13, 'Timed', 0, 40, [Reading.fromString('||3600000')]);
    let covered = true;
    lib.db.select = (sql) =>
      Promise.resolve(
        sql.includes('deleted = 0')
          ? [undated, timed].map((b) => ({ ...b.toJSON(), has_cover: covered ? 1 : 0 }))
          : [],
      );
    const stores = stubStores(lib);
    vi.spyOn(stores.covers, 'request').mockImplementation((id) =>
      Promise.resolve('blob:cover-' + id),
    );
    const stopStats = stores.statistics.getState().start();
    const stopBooks = stores.library.getState().start();
    const stopGoals = stores.challenges.getState().start();
    try {
      renderRoutes(['/statistics'], undefined, undefined, () => stores);
      await screen.findByRole('heading', { name: 'Longest book' });
      const period = stores.statistics.getState().statistics?.all;
      const checkCovers = () => {
        for (const [label, id] of [
          ['Longest book', 9],
          ['Shortest book', 9],
          ['Fastest read book', 13],
          ['Slowest read book', 13],
        ] as const) {
          expect(heading(label).parentElement!.querySelector('img')?.getAttribute('src')).toBe(
            'blob:cover-' + id,
          );
        }
      };
      await waitFor(checkCovers);
      months([], []);
      for (covered of [false, true]) {
        act(() => lib.events.emit({ kind: 'covers', ids: [9, 13] }));
        if (covered) await waitFor(checkCovers);
        else await waitFor(() => expect(screen.queryAllByTestId('book-cover')).toHaveLength(0));
        expect(stores.statistics.getState().statistics?.all).toBe(period);
        expect(scalar('Finished books')).toBe('1');
      }
    } finally {
      act(stopStats);
      stopBooks();
      stopGoals();
    }
  });

  it('renders a challenge-only year with zero dated readings', () => {
    const { stores } = mount('2040');
    act(() => stores.statistics.setState(ready));
    expect(screen.getByText('There are no finished readings for this year.')).toBeTruthy();
    expect(screen.getByText('Finished books challenge: 0 of 3')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'All books by status' })).toBeNull();
    expect(scalar('Average rating')).toBe('0');
    expect(
      screen.getByRole('link', { name: 'Share your year in books' }).getAttribute('href'),
    ).toBe('/statistics/year/2040');
  });

  it.each([
    ['zero books', null, 600, 'pages', '180 of 600', '30'],
    ['zero pages', 4, null, 'books', '2 of 4', '50'],
    ['disable pages', 4, null, 'books', '2 of 4', '50'],
  ] as const)(
    'removes just one combined target via %s',
    async (action, books, pages, remaining, progress, percent) => {
      const initial = JSON.stringify(new YearlyChallenge(2030, 4, 600));
      let raw = initial;
      let storage!: ReturnType<typeof stubLibrary>['challenges'];
      const { stores } = renderRoutes(['/statistics?year=2030'], undefined, undefined, (lib) => {
        storage = lib.challenges;
        // Exercise the guarded write and event-driven reload against a synthetic DB.
        lib.db.select = (sql, bind) => {
          if (sql.includes('deleted = 0'))
            return Promise.resolve([
              {
                ...book(1, 'One', 90, 40, [
                  dated('2030-01-01', '2030-01-03'),
                  dated('2030-02-01', '2030-02-03'),
                ]).toJSON(),
              },
            ]);
          return Promise.resolve(
            Array.isArray(bind) && bind[0] === 'reading_challenges' ? [{ value: raw }] : [],
          );
        };
        lib.db.batch = ([statement]) => {
          const bind = statement?.bind;
          if (!Array.isArray(bind) || typeof bind[1] !== 'string')
            throw new Error('Expected challenge write');
          raw = bind[1];
          return Promise.resolve({ changes: [1], lastInsertRowids: [0], rows: [[]] });
        };
        return stubStores(lib);
      });
      const write = vi.spyOn(storage, 'changeIfUnchanged');
      const stopStats = stores.statistics.getState().start();
      const stopGoals = stores.challenges.getState().start();
      try {
        await act(() => stores.library.getState().load());
        fireEvent.click(await screen.findByRole('button', { name: 'Edit goal' }));
        expect(screen.getAllByRole('progressbar')).toHaveLength(2);
        if (action === 'disable pages')
          fireEvent.click(screen.getByRole('checkbox', { name: 'Add pages goal?' }));
        else
          fireEvent.change(
            screen.getByRole('textbox', {
              name:
                action === 'zero books' ? 'Finished books challenge' : 'Finished pages challenge',
            }),
            { target: { value: '0' } },
          );
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(raw).toBe(initial);
        fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
        await screen.findByRole('button', { name: 'Edit goal' });
        expect(write).toHaveBeenCalledExactlyOnceWith(
          2030,
          books,
          pages,
          expect.objectContaining({ raw: initial }),
          { books: null, pages: null },
        );
        expect(raw).toBe(JSON.stringify({ year: 2030, books, pages }));
        const bar = screen.getByRole('progressbar');
        expect(bar.getAttribute('aria-label')).toBe(`Finished ${remaining} challenge`);
        expect(bar.getAttribute('aria-valuetext')).toBe(progress);
        expect(bar.getAttribute('aria-valuenow')).toBe(percent);
      } finally {
        act(stopStats);
        stopGoals();
      }
    },
  );

  it('announces a restore that invalidates an open goal draft', () => {
    const { stores } = mount('2026');
    act(() => stores.statistics.setState({ ...ready, generation: 1 }));
    fireEvent.click(screen.getByRole('button', { name: 'Set goal' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Finished books challenge' }), {
      target: { value: '9' },
    });
    act(() =>
      stores.statistics.setState({
        status: 'loading',
        statistics: null,
        goals: null,
        generation: 2,
      }),
    );
    act(() => stores.statistics.setState({ ...ready, generation: 2 }));
    expect(screen.getByRole('alert').textContent).toContain(
      'The library changed while you were editing this goal',
    );
    expect(screen.queryByRole('textbox', { name: 'Finished books challenge' })).toBeNull();
  });

  it('discards an All draft when visibility reveals a new local year', () => {
    let now = new Date(2026, 11, 31, 23, 59);
    const { stores } = mount('all', () => now);
    act(() => stores.statistics.setState(ready));
    expect(heading('Reading goal — 2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Set goal' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '12' } });
    now = new Date(2027, 0, 1);
    fireEvent(document, new Event('visibilitychange'));
    expect(heading('Reading goal — 2027')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    act(() => stores.statistics.setState({ generation: 2 }));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Set goal' }));
    expect(screen.getByRole('textbox')).toHaveProperty('value', '');
  });

  it('closes confirmation and reloads the intervening goal without overwriting it', async () => {
    const write = vi.fn().mockResolvedValue('saved');
    const { stores } = renderRoutes(
      ['/statistics?year=2040'],
      [{ path: '/statistics', element: <StatisticsScreen /> }],
      undefined,
      (lib) => {
        lib.challenges.changeIfUnchanged = write;
        return stubStores(lib);
      },
    );
    const load = vi.spyOn(stores.challenges.getState(), 'load');
    act(() => stores.statistics.setState(ready));
    fireEvent.click(screen.getByRole('button', { name: 'Edit goal' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    const replacement = new YearlyChallenge(2040, 8, null);
    act(() =>
      stores.statistics.setState({
        goals: { ...goals, raw: JSON.stringify(replacement), challenges: [replacement] },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('alert').textContent).toContain('The library changed');
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading statistics' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit goal' }));
    expect(screen.getByRole('textbox')).toHaveProperty('value', '8');
    expect(load).toHaveBeenCalledOnce();
    expect(write).not.toHaveBeenCalled();
  });

  it('switches the current goal at local midnight without a visibility event', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59, 750));
    const { stores } = mount('all', () => new Date());
    act(() => stores.statistics.setState(ready));
    await act(() => vi.advanceTimersByTimeAsync(249));
    expect(heading('Reading goal — 2026')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(heading('Reading goal — 2027')).toBeTruthy();
  });

  it('announces retained values while an edited book is still loading', async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reads = 0;
    const { stores } = renderRoutes(['/statistics'], undefined, undefined, (lib) => {
      lib.db.select = async (sql) => {
        if (!sql.includes('deleted = 0')) return [];
        const first = ++reads === 1;
        if (!first) await pending;
        return [{ ...undated.toJSON(), pages: first ? 200 : 450 }];
      };
      return stubStores(lib);
    });
    const stop = stores.statistics.getState().start();
    try {
      await act(() => stores.statistics.getState().retry());
      expect(scalar('Finished pages')).toBe('200');
      let refresh!: Promise<void>;
      act(() => {
        refresh = stores.library.getState().load();
      });
      expect(screen.getByRole('status').textContent).toBe('Updating statistics…');
      expect(scalar('Finished pages')).toBe('200');
      await act(async () => {
        release();
        await refresh;
      });
      expect(scalar('Finished pages')).toBe('450');
      expect(screen.queryByRole('status')).toBeNull();
    } finally {
      release();
      act(stop);
    }
  });

  it('shows loading and error retry, then replaces an invalid URL', async () => {
    const { stores, router } = mount('bad');
    expect(screen.getByText('Loading statistics')).toBeTruthy();
    const retry = vi.fn(() => Promise.resolve());
    act(() => stores.statistics.setState({ status: 'error', error: new Error('test'), retry }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading statistics' }));
    expect(retry).toHaveBeenCalledOnce();
    act(() => stores.statistics.setState(ready));
    await waitFor(() => expect(router.state.location.search).toBe('?year=all'));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(screen.getByRole('combobox', { name: 'Statistics year' }).textContent).toBe('All');
  });
});

describe('comparing two years', () => {
  const show = (path: string, today: Date) => {
    const app = renderRoutes(
      [path],
      [{ path: '/statistics', element: <StatisticsScreen clock={() => today} /> }],
    );
    act(() => app.stores.statistics.setState(ready));
    return app;
  };

  it('offers the other years with books, and keeps the choice in the address', async () => {
    const { router } = show('/statistics?year=2030', new Date(2035, 0, 1));
    expect(screen.queryByTestId('year-comparison')).toBeNull();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Compare with' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'No other year',
      '2029',
    ]);
    fireEvent.click(screen.getByRole('option', { name: '2029' }));
    await waitFor(() => expect(router.state.location.search).toBe('?year=2030&compare=2029'));
    const card = within(screen.getByTestId('year-comparison'));
    expect(card.getByRole('heading', { name: '2030 compared with 2029' })).toBeTruthy();
    const cells = (name: string) =>
      within(card.getByRole('row', { name: new RegExp(`^${name}`) }))
        .getAllByRole('cell')
        .map((c) => c.textContent);
    expect(cells('Finished books')).toEqual(['2', '1', '+1']);
    expect(cells('Finished pages')).toEqual(['180', '300', '−120']);
    expect(card.queryByText('Finished books up to this day of the year')).toBeNull();
    fireEvent.click(card.getByRole('button', { name: /show/i }));
    expect(cells('January')).toEqual(['1', '1', '0']);
  });

  it('a year of its own or an unknown one compares nothing', () => {
    show('/statistics?year=2030&compare=2030', new Date(2035, 0, 1));
    expect(screen.queryByTestId('year-comparison')).toBeNull();
    cleanup();
    show('/statistics?year=2030&compare=1999', new Date(2035, 0, 1));
    expect(screen.queryByTestId('year-comparison')).toBeNull();
    cleanup();
    show('/statistics?year=all&compare=2029', new Date(2035, 0, 1));
    expect(screen.queryByRole('combobox', { name: 'Compare with' })).toBeNull();
  });

  it('the year that is not over is also counted up to today', () => {
    show('/statistics?year=2030&compare=2029', new Date(2030, 0, 5));
    const row = within(screen.getByTestId('year-comparison')).getByRole('row', {
      name: /^Finished books up to this day/,
    });
    expect(row.textContent).toContain('10+1'); // one by January 5, 2030; none by then in 2029
  });
});

describe('goal pace', () => {
  const withGoal = (today: Date) => {
    const app = renderRoutes(
      ['/statistics?year=2030'],
      [{ path: '/statistics', element: <StatisticsScreen clock={() => today} /> }],
    );
    act(() =>
      app.stores.statistics.setState({
        ...ready,
        goals: { ...goals, challenges: [new YearlyChallenge(2030, 12, null)] },
      }),
    );
  };

  it('says how far the current year is ahead or behind, and nothing for other years', () => {
    withGoal(new Date(2030, 1, 3));
    expect(screen.getByText('On schedule')).toBeTruthy();
    cleanup();
    withGoal(new Date(2030, 6, 2));
    expect(screen.getByText('3 behind schedule (expected by today: 5)')).toBeTruthy();
    cleanup();
    withGoal(new Date(2031, 6, 2));
    expect(screen.queryByText(/schedule/)).toBeNull();
  });
});

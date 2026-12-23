import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { AppStoresContext } from '../../src/ui/app-shell/app-stores';
import { act, render, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  computeStatistics,
  occurrencesForYear,
  statisticsForYear,
} from '../../src/logic/statistics/compute-statistics';
import { selectYearSummary, defaultSummaryOptions } from '../../src/logic/statistics/year-summary';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { YearlyChallenge } from '../../src/model/yearly-challenge';
import { YearSummaryScreen } from '../../src/ui/year-summary-screen/year-summary-screen';
import { mockSummaryCanvas } from './helpers/summary-canvas';
import { renderRoutes, stubStores } from './helpers/app-harness';

const repo = vi.hoisted(() => ({ readCover: vi.fn<(id: number) => Promise<Uint8Array | null>>() }));
vi.mock('../../src/ui/app-shell/use-repository', () => ({ useRepository: () => repo }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  repo.readCover.mockReset();
});

const date = DartDateTime.local(2026, 1, 1);
function snapshot(count: number, repeat = false) {
  const statistics = computeStatistics(
    Array.from(
      { length: count },
      (_, i) =>
        new Book({
          id: i + 1,
          title: 'Book ' + (i + 1),
          author: 'Author',
          status: 0,
          pages: 10,
          hasCover: true,
          dateAdded: date,
          dateModified: date,
          readings: Array.from({ length: repeat ? 2 : 1 }, () => new Reading(date, date)),
        }),
    ),
  );
  return {
    statistics,
    goals: {
      raw: null,
      coversGeneration: '0',
      challenges: count ? [new YearlyChallenge(2026, 1, 10)] : [],
    },
    status: 'ready' as const,
  };
}
function mount(clock = () => new Date(2026, 1, 1)) {
  return renderRoutes(
    ['/statistics/year/2026?covers=1&pagesGoal=1'],
    [{ path: '/statistics/year/:year', element: <YearSummaryScreen clock={clock} /> }],
  ).stores.statistics;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function mockImages() {
  const decode = vi.fn<(src: string) => Promise<void>>().mockResolvedValue(undefined);
  let seq = 0;
  const revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL() {
        return 'blob:cover-' + ++seq;
      }
      static override revokeObjectURL = revoke;
    },
  );
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 100;
      naturalHeight = 150;
      src = '';
      removeAttribute() {
        this.src = '';
      }
      decode() {
        return decode(this.src);
      }
    },
  );
  return { decode, revoke };
}
it('recovers in place after a failed load', () => {
  mockSummaryCanvas();
  const store = mount();
  const retry = vi.fn(() => {
    store.setState(snapshot(0));
    return Promise.resolve();
  });
  act(() => store.setState({ status: 'error', retry }));
  expect(screen.getByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Retry loading statistics' }));
  expect(retry).toHaveBeenCalledOnce();
  expect(screen.getByRole('figure')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});
it.each(['midnight', 'visibility'])('expires an empty current year on %s', async (mode) => {
  mockSummaryCanvas();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59, 990));
  const store = mount(() => new Date());
  act(() => store.setState(snapshot(0)));
  expect(screen.getByRole('figure')).toBeTruthy();
  if (mode === 'midnight') await act(() => vi.advanceTimersByTimeAsync(10));
  else {
    vi.setSystemTime(new Date(2027, 0, 1));
    fireEvent(document, new Event('visibilitychange'));
  }
  expect(screen.queryByRole('figure')).toBeNull();
  expect(screen.getByText(/This year is unavailable/)).toBeTruthy();
});
it('matches without image I/O, then retains a corrupt first tile and never requests 53', async () => {
  const { context, encode } = mockSummaryCanvas();
  const { decode, revoke } = mockImages();
  const data = snapshot(53);
  const stats = data.statistics;
  repo.readCover.mockImplementation((id) =>
    Promise.resolve(id === 2 ? null : new Uint8Array([id])),
  );
  decode.mockRejectedValueOnce(new Error('corrupt'));
  const selection = selectYearSummary(
    statisticsForYear(stats, 2026),
    occurrencesForYear(stats, 2026),
    stats.coverById,
    { ...defaultSummaryOptions, covers: true },
  );
  expect(selection.count).toBe(53);
  expect(repo.readCover).not.toHaveBeenCalled();
  expect(decode).not.toHaveBeenCalled();
  const store = mount();
  act(() => store.setState(data));
  expect(screen.getByText('Preparing poster image')).toBeTruthy();
  await screen.findByText('Poster image is ready');
  expect(context.drawImage).toHaveBeenCalledTimes(50);
  expect(context.roundRect).toHaveBeenCalledTimes(52);
  expect(context.fillText).toHaveBeenCalledWith('Book 1', expect.any(Number), expect.any(Number));
  expect(encode).toHaveBeenCalledOnce();
  const figure = within(screen.getByRole('figure', { name: 'Year summary poster preview' }));
  expect(figure.getByText('Book 1')).toBeTruthy();
  expect(figure.getByText('Book 2')).toBeTruthy();
  // Every tile has its book's whole title as its name; 50 are pictures, two show the title.
  const tiles = figure.getAllByRole('img', { name: /Book / });
  expect(tiles).toHaveLength(52);
  expect(tiles.filter((tile) => tile.tagName === 'IMG')).toHaveLength(50);
  expect(figure.getByText(/Finished books: 53 \/ 1/)).toBeTruthy();
  expect(figure.getByText(/Finished pages: 530 \/ 10/)).toBeTruthy();
  expect(figure.getAllByRole('img', { name: 'Goal attained' })).toHaveLength(2);
  expect(screen.getByRole('link', { name: 'Book 53' })).toBeTruthy();
  expect(repo.readCover).toHaveBeenCalledTimes(52);
  expect(repo.readCover).not.toHaveBeenCalledWith(53);
  expect(decode).toHaveBeenCalledTimes(51);
  cleanup();
  expect(revoke).toHaveBeenCalledTimes(51);
});
it('bounds reads and decodes across invalidation, drops stale replies and shares repeated IDs', async () => {
  const { context, encode } = mockSummaryCanvas();
  const { decode, revoke } = mockImages();
  vi.useFakeTimers();
  const store = mount();
  const reads = deferred<Uint8Array>();
  const decodes = deferred<void>();
  repo.readCover.mockReturnValue(reads.promise);
  decode.mockReturnValue(decodes.promise);
  act(() => store.setState(snapshot(9, true)));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(repo.readCover).toHaveBeenCalledTimes(4);
  act(() => store.setState(snapshot(6, true)));
  await act(async () => {
    reads.resolve(new Uint8Array([1]));
    await reads.promise;
  });
  expect(repo.readCover).toHaveBeenCalledTimes(8);
  expect(decode).toHaveBeenCalledTimes(4);
  act(() => store.setState(snapshot(5, true)));
  await act(() => vi.advanceTimersByTimeAsync(250));
  expect(encode).not.toHaveBeenCalled();
  expect(revoke).toHaveBeenCalledTimes(4);
  expect(repo.readCover).toHaveBeenCalledTimes(8);
  await act(async () => {
    decodes.resolve();
    await decodes.promise;
  });
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(screen.getByText('Poster image is ready')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Prepare image' }));
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(screen.getByText('Poster image is ready')).toBeTruthy();
  expect(encode).toHaveBeenCalledTimes(2);
  expect(context.drawImage).toHaveBeenCalledTimes(20);
  expect(repo.readCover).toHaveBeenCalledTimes(13);
  expect(decode).toHaveBeenCalledTimes(9);
  expect(screen.getAllByRole('img', { name: /Book / })).toHaveLength(10);
  expect(screen.getAllByAltText('Book 1')[0]?.getAttribute('src')).toBe('blob:cover-5');
  act(() => store.setState({ status: 'loading' }));
  expect(screen.queryAllByAltText('Book 1')).toHaveLength(0);
  expect(revoke).toHaveBeenCalledTimes(9);
});

it('commits checkbox state and URL at click time with the app DOM router', () => {
  mockSummaryCanvas();
  const stores = stubStores();
  const data = snapshot(1);
  stores.statistics.setState({ ...data, statistics: { ...data.statistics, coverById: new Map() } });
  const router = createMemoryRouter(
    [{ path: '/statistics/year/:year', element: <YearSummaryScreen /> }],
    { initialEntries: ['/statistics/year/2026?theme=light&pagesGoal=1'] },
  );
  render(
    <AppStoresContext.Provider value={stores}>
      <RouterProvider router={router} />
    </AppStoresContext.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Customize' }));
  for (const name of ['Rating', 'Sort by', 'Sort direction', 'Poster theme'])
    expect(screen.getByRole('combobox', { name })).toBeTruthy();
  const covers = screen.getByRole('checkbox', { name: 'Show only books with covers' });
  fireEvent.click(covers);
  expect(covers).toHaveProperty('checked', true);
  expect(router.state.location.search).toContain('covers=1');
  expect(screen.getByText('Matching readings: 0')).toBeTruthy();
  expect(screen.getByRole('figure').textContent).toContain('Finished books: 1 / 1');
});

it('ignores a pending encode across restore and only enables the replacement poster', async () => {
  const { encode } = mockSummaryCanvas();
  const pending: BlobCallback[] = [];
  encode.mockImplementation((callback) => pending.push(callback));
  const store = mount();
  act(() => store.setState(snapshot(0)));
  await waitFor(() => expect(pending).toHaveLength(1));
  act(() => store.setState({ status: 'loading', statistics: null, goals: null }));
  expect(screen.queryByRole('button', { name: 'Download PNG' })).toBeNull();
  act(() => store.setState(snapshot(0)));
  await waitFor(() => expect(pending).toHaveLength(2));
  const download = screen.getByRole('button', { name: 'Download PNG' });
  await act(async () => {
    pending[0]!(new Blob(['old'], { type: 'image/png' }));
    await Promise.resolve();
  });
  expect(download).toHaveProperty('disabled', true);
  await act(async () => {
    pending[1]!(new Blob(['new'], { type: 'image/png' }));
    await Promise.resolve();
  });
  expect(download).toHaveProperty('disabled', false);
});

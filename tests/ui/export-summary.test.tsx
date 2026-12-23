import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  computeStatistics,
  occurrencesForYear,
  statisticsForYear,
} from '../../src/logic/statistics/compute-statistics';
import { defaultSummaryOptions, selectYearSummary } from '../../src/logic/statistics/year-summary';
import { t } from '../../src/core/i18n/en';
import { mockSummaryCanvas } from './helpers/summary-canvas';
import { YearlyChallenge } from '../../src/model/yearly-challenge';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import {
  exportSummary,
  summaryFilename,
  canShareSummary,
} from '../../src/ui/year-summary-screen/export-summary';
import { SummaryExportControls } from '../../src/ui/year-summary-screen/summary-export-controls';

const date = DartDateTime.local(2026, 1, 1);
const stats = computeStatistics([
  new Book({
    id: 1,
    title: 'Synthetic title',
    author: 'Writer',
    status: 0,
    pages: 120,
    dateAdded: date,
    dateModified: date,
    readings: [new Reading(date, date)],
  }),
]);
const selection = selectYearSummary(
  statisticsForYear(stats, 2026),
  occurrencesForYear(stats, 2026),
  stats.coverById,
  defaultSummaryOptions,
);
const input = {
  year: 2026,
  selection,
  options: defaultSummaryOptions,
  goal: null,
  images: new Map(),
  language: { tag: 'en-US', texts: { t } },
};
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['dark', 'light'] as const)(
  'centers four lines and draws enabled goals in %s mode',
  async (theme) => {
    const { context, encode } = mockSummaryCanvas();
    const title = 'one two three four five six seven eight nine ten '.repeat(12);
    const poster = {
      ...input,
      options: { ...input.options, theme, pagesGoal: true },
      goal: new YearlyChallenge(2026, 1, 121),
      selection: { ...selection, tiles: [{ ...selection.tiles[0]!, title }] },
    };
    expect((await exportSummary(poster)).type).toBe('image/png');
    expect(encode.mock.instances[0]).toMatchObject({ width: 1080, height: 1920 });
    expect(context.scale).toHaveBeenCalledWith(3, 3);
    expect(context.roundRect).toHaveBeenCalledWith(36, 156, 288, 432, 3);
    const calls = context.fillText.mock.calls;
    expect(calls.slice(0, 4).map(([text]) => text)).toEqual([
      'My year in books',
      '2026',
      'Finished books: 1 / 1 🏆',
      'Finished pages: 120 / 121',
    ]);
    const lines = calls.slice(4, -1);
    expect(lines).toHaveLength(4);
    expect(lines.every(([, x]) => x === 180)).toBe(true);
    // Baselines around the tile's middle: 0.3 of the size under the middle of a line.
    expect((lines[0]![2] + lines[3]![2]) / 2).toBeCloseTo(372 + 0.3 * 9);
    expect(lines[3]![0]).toMatch(/^\w+ \w+ .*…$/);
    expect(
      title.startsWith(
        lines
          .map(([text]) => text)
          .join(' ')
          .replace(/…$/, ''),
      ),
    ).toBe(true);
    expect(calls.at(-1)).toEqual(['Bookshelf', 340, expect.closeTo(615.1, 1)]);
    context.fillText.mockClear();
    await exportSummary({
      ...poster,
      options: { ...poster.options, booksGoal: false, pagesGoal: false },
    });
    expect(context.fillText.mock.calls.slice(2, 4).map(([text]) => text)).toEqual([
      'Finished books: 1',
      'Finished pages: 120',
    ]);
    expect(summaryFilename(2026)).toBe('bookshelf_2026.png');
  },
);

it.each([
  { ...input, year: 2027 },
  { ...input, options: { ...input.options, covers: true } },
])('discards stale results when the year or options change (%#)', async (next) => {
  const pending: BlobCallback[] = [];
  vi.useFakeTimers();
  mockSummaryCanvas().encode.mockImplementation((cb) => pending.push(cb));
  const { rerender } = render(<SummaryExportControls input={input} preparing={false} />);
  expect(screen.getByRole('button', { name: 'Download PNG' })).toHaveProperty('disabled', true);
  await act(() => vi.advanceTimersByTimeAsync(100));

  rerender(<SummaryExportControls input={next} preparing={false} />);
  await act(async () => {
    pending[0]!(new Blob(['old'], { type: 'image/png' }));
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(screen.getByRole('button', { name: 'Download PNG' })).toHaveProperty('disabled', true);
  await act(async () => {
    pending[1]!(new Blob(['new'], { type: 'image/png' }));
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.getByRole('button', { name: 'Download PNG' })).toHaveProperty('disabled', false);
  vi.useRealTimers();
});

it('checks file capability and keeps unsupported share hidden', () => {
  vi.stubGlobal('navigator', { canShare: () => false, share: vi.fn() });
  expect(canShareSummary(new Blob(['x'], { type: 'image/png' }), 2026)).toBe(false);
});

it('shows a retry after PNG encoding fails and then enables download', async () => {
  vi.useFakeTimers();
  mockSummaryCanvas()
    .encode.mockImplementationOnce((callback) => callback(null))
    .mockImplementationOnce((callback) => callback(new Blob(['png'], { type: 'image/png' })));
  render(<SummaryExportControls input={input} preparing={false} />);
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(screen.getByRole('alert').textContent).toContain('could not be prepared');
  await act(async () => {
    screen.getByRole('button', { name: 'Prepare image' }).click();
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(screen.getByRole('button', { name: 'Download PNG' })).toHaveProperty('disabled', false);
  vi.useRealTimers();
});

it.each([true, false])(
  'waits for fonts and cancels drawing on unmount (unmount=%s)',
  async (unmount) => {
    vi.useFakeTimers();
    const { encode } = mockSummaryCanvas();
    let resolveFonts!: () => void;
    const fonts = new Promise<void>((resolve) => {
      resolveFonts = resolve;
    });
    const original = Object.getOwnPropertyDescriptor(document, 'fonts');
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: fonts } });
    try {
      const view = render(<SummaryExportControls input={input} preparing={false} />);
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(encode).not.toHaveBeenCalled();
      if (unmount) view.unmount();
      await act(async () => {
        resolveFonts();
        await fonts;
      });
      expect(encode).toHaveBeenCalledTimes(unmount ? 0 : 1);
    } finally {
      if (original) Object.defineProperty(document, 'fonts', original);
      else Reflect.deleteProperty(document, 'fonts');
    }
  },
);

it('keeps each download URL alive through consumption and releases both after unmount', async () => {
  vi.useFakeTimers();
  mockSummaryCanvas();
  const revoke = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  let id = 0;
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL() {
        return 'blob:png-' + ++id;
      }
      static override revokeObjectURL = revoke;
    },
  );
  const view = render(<SummaryExportControls input={input} preparing={false} />);
  await act(() => vi.advanceTimersByTimeAsync(100));
  const download = screen.getByRole('button', { name: 'Download PNG' });
  download.click();
  download.click();
  view.unmount();
  expect(click).toHaveBeenCalledTimes(2);
  expect(revoke).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(revoke.mock.calls).toEqual([['blob:png-1'], ['blob:png-2']]);
});

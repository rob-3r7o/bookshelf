// P5B-5: the poster's own language choice.
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { t, type Texts } from '../../src/core/i18n/en';
import { computeStatistics } from '../../src/logic/statistics/compute-statistics';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { YearSummaryScreen } from '../../src/ui/year-summary-screen/year-summary-screen';
import { renderRoutes } from './helpers/app-harness';
import { mockSummaryCanvas } from './helpers/summary-canvas';

const load = vi.hoisted(() => vi.fn<(tag: string) => Promise<Texts>>());
vi.mock('../../src/core/i18n/languages', async (original) => ({
  ...(await original<typeof import('../../src/core/i18n/languages')>()),
  loadTexts: load,
}));
vi.mock('../../src/ui/app-shell/use-repository', () => ({ useRepository: () => ({}) }));

const texts: Record<string, Texts> = {
  'de-DE': { my_year_in_books: 'Mein Jahr', finished_books: 'Gelesene Bücher' },
  'ja-JP': { my_year_in_books: '本の一年', finished_books: '完了した本' },
  'ar-SA': { my_year_in_books: 'سنتي', finished_books: 'الكتب المنجزة' },
};
let canvas: ReturnType<typeof mockSummaryCanvas>;

beforeEach(() => {
  vi.useFakeTimers();
  canvas = mockSummaryCanvas();
  load.mockImplementation((tag) => Promise.resolve(texts[tag] ?? {}));
  const date = DartDateTime.local(2026, 1, 1);
  const statistics = computeStatistics([
    new Book({
      id: 1,
      title: 'Synthetic title',
      author: 'Writer',
      status: 0,
      pages: 100,
      dateAdded: date,
      dateModified: date,
      readings: [new Reading(date, date)],
    }),
  ]);
  const { stores } = renderRoutes(
    ['/statistics/year/2026'],
    [
      {
        path: '/statistics/year/:year',
        element: <YearSummaryScreen clock={() => new Date(2026, 1, 1)} />,
      },
    ],
  );
  act(() =>
    stores.statistics.setState({
      statistics,
      goals: { raw: null, coversGeneration: '0', challenges: [] },
      status: 'ready',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Customize' }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  load.mockReset();
  localStorage.clear();
});

const combobox = () => screen.getByRole('combobox', { name: 'Language' });
const poster = () => screen.getByRole('figure', { name: 'Year summary poster preview' });
const inner = () => poster().firstElementChild as HTMLElement;
const download = () => screen.getByRole('button', { name: 'Download PNG' });
const wait = () => act(() => vi.advanceTimersByTimeAsync(100));

async function choose(name: string) {
  fireEvent.mouseDown(combobox());
  fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name }));
  await act(() => vi.advanceTimersByTimeAsync(0));
  // The image is made a moment after the poster is drawn.
  await wait();
}
/** The texts drawn by the last export. */
const drawn = () => {
  const calls = canvas.context.fillText.mock.calls.map(([text]) => text);
  canvas.context.fillText.mockClear();
  return calls;
};
function deferred() {
  let resolve!: (value: Texts) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Texts>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

it('offers every language by its own name and starts at the app language', () => {
  expect(combobox().textContent).toBe('English');
  fireEvent.mouseDown(combobox());
  const options = within(screen.getByRole('listbox')).getAllByRole('option');
  expect(options).toHaveLength(36);
  expect(options.map((o) => o.textContent)).toContain('日本語');
  expect(within(options[0]!).getByText('العربية').lang).toBe('ar-SA');
  expect(load).not.toHaveBeenCalled();
});

it('changes the poster and the image, nothing else, and stores nothing', async () => {
  await wait();
  drawn();
  const stored = { ...localStorage };
  const address = window.location.href;
  await choose('Deutsch');
  expect(combobox().textContent).toBe('Deutsch');
  expect(inner().lang).toBe('de-DE');
  expect(inner().dir).toBe('ltr');
  expect(poster().textContent).toContain('Mein Jahr');
  expect(poster().textContent).toContain('Gelesene Bücher: 1');
  // A text the language lacks is in English.
  expect(poster().textContent).toContain('Finished pages: 100');
  expect(screen.getByRole('heading', { level: 1, name: 'My year in books 2026' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Customize' })).toBeTruthy();
  expect(drawn()).toEqual(
    expect.arrayContaining(['Mein Jahr', 'Gelesene Bücher: 1', 'Finished pages: 100']),
  );
  expect({ ...localStorage }).toEqual(stored);
  expect(window.location.href).toBe(address);
  await choose('English');
  expect(poster().textContent).toContain('My year in books');
  expect(inner().lang).toBe('en-US');
});

it('draws Arabic right to left', async () => {
  await choose('العربية');
  expect(inner().dir).toBe('rtl');
  expect(canvas.context).toMatchObject({ direction: 'rtl' });
  expect(drawn()).toEqual(expect.arrayContaining(['سنتي', 'الكتب المنجزة: \u20661\u2069']));
});

it('shows the last of two quick choices, whichever arrives first', async () => {
  const german = deferred();
  const japanese = deferred();
  load.mockImplementation((tag) => (tag === 'de-DE' ? german : japanese).promise);
  await choose('Deutsch');
  await choose('日本語');
  await act(async () => {
    japanese.resolve(texts['ja-JP']!);
    await japanese.promise;
  });
  await act(async () => {
    german.resolve(texts['de-DE']!);
    await german.promise;
  });
  await wait();
  expect(combobox().textContent).toBe('日本語');
  expect(poster().textContent).toContain('本の一年');
  expect(poster().textContent).not.toContain('Mein Jahr');
});

it('offers no image while a language loads, then one in that language only', async () => {
  await wait();
  expect(download()).toHaveProperty('disabled', false);
  drawn();
  const german = deferred();
  load.mockReturnValue(german.promise);
  await choose('Deutsch');
  expect(combobox().textContent).toBe('Deutsch');
  expect(download()).toHaveProperty('disabled', true);
  expect(poster().textContent).toContain('My year in books');
  expect(drawn()).toEqual([]);
  await act(async () => {
    german.resolve(texts['de-DE']!);
    await german.promise;
  });
  await wait();
  expect(download()).toHaveProperty('disabled', false);
  const image = drawn();
  expect(image).toContain('Mein Jahr');
  expect(image).not.toContain('My year in books');
});

it('keeps the previous language and says so when one cannot be loaded', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await choose('Deutsch');
  load.mockRejectedValueOnce(new Error('offline'));
  await choose('日本語');
  await wait();
  expect(screen.getByRole('alert').textContent).toBe(t('bookshelf_language_load_failed'));
  expect(combobox().textContent).toBe('Deutsch');
  expect(poster().textContent).toContain('Mein Jahr');
  expect(download()).toHaveProperty('disabled', false);
  await choose('日本語');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(poster().textContent).toContain('本の一年');
});

it('returns to the app language with the other options', async () => {
  await choose('Deutsch');
  fireEvent.click(screen.getByRole('button', { name: 'Reset options' }));
  await wait();
  expect(combobox().textContent).toBe('English');
  expect(poster().textContent).toContain('My year in books');
});

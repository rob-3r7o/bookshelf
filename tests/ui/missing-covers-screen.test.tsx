// @vitest-environment jsdom
// P5A-10: what the missing covers screen shows for every phase of the store, what it reads out,
// when Start is possible, and where the keyboard focus goes when a button disappears.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { Library } from '../../src/core/helpers/backup/backup-general';
import type { MissingCoversProgress } from '../../src/logic/download-missing-covers';
import type { MissingCoversState } from '../../src/logic/missing-covers-store';
import { Book } from '../../src/model/book';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { DartDateTime } from '../../src/model/dart-date-time';
import { AppLibraryContext, AppStoresContext } from '../../src/ui/app-shell/app-stores';
import { DownloadMissingCoversScreen } from '../../src/ui/settings-screen/download-missing-covers-screen';
import { stubLibrary, stubStores } from './helpers/app-harness';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const at = DartDateTime.parse('2026-01-01T00:00:00.000');
const book = (id: number, title: string, hasCover: boolean) =>
  new Book({
    id,
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: at,
    dateModified: at,
    hasCover,
  });

const progress = (more: Partial<MissingCoversProgress> = {}): MissingCoversProgress => ({
  done: 3,
  total: 10,
  lookups: 10,
  found: 2,
  notFound: 1,
  skipped: 0,
  failed: 0,
  written: [],
  wait: null,
  ...more,
});

/** `isbns`: the books without a cover the database answers with. */
function show(state: Partial<MissingCoversState> = {}, isbns: (string | null)[] = ['0306406152']) {
  const stub = stubLibrary();
  const rows = isbns.map((isbn, i) => ({ id: i + 1, isbn, generation: '' }));
  const lib = {
    ...stub,
    db: {
      ...stub.db,
      select: (sql: string) =>
        Promise.resolve(sql.includes('has_cover = 0') ? (rows as never) : []),
    },
  } as Library;
  const stores = stubStores(lib);
  const actions = {
    start: vi.fn(() => true),
    addImported: vi.fn(),
    continueNow: vi.fn(),
    cancel: vi.fn(),
  };
  const missingCovers = createStore<MissingCoversState>(() => ({
    phase: 'idle',
    progress: null,
    ...actions,
    ...state,
  }));
  render(
    <MemoryRouter>
      <AppLibraryContext.Provider value={lib}>
        <AppStoresContext.Provider value={{ ...stores, missingCovers }}>
          <DownloadMissingCoversScreen />
        </AppStoresContext.Provider>
      </AppLibraryContext.Provider>
    </MemoryRouter>,
  );
  const set = (next: Partial<MissingCoversState>) => act(() => missingCovers.setState(next));
  return { stores, actions, set, lib };
}

const startButton = () => screen.getByRole('button', { name: /^start$/i });
const button = (name: string) => screen.getByRole('button', { name });
const queryButton = (name: string | RegExp) => screen.queryByRole('button', { name });
const announced = () => screen.getByRole('status').textContent;
const status = () => screen.queryByTestId('covers-status')?.textContent ?? null;
const canStart = () =>
  waitFor(() => expect(startButton().getAttribute('aria-disabled')).toBeNull());

describe('the missing covers screen', () => {
  it('offers Start when a book without a cover has an ISBN', async () => {
    const { actions } = show();
    expect(screen.getByText('Download missing covers for books that have ISBN set')).toBeTruthy();
    await canStart();
    expect(status()).toBeNull();
    expect(screen.queryByTestId('covers-counts')).toBeNull();
    expect(queryButton('Go to books')).toBeNull();
    expect(screen.queryByTestId('covers-expected')).toBeNull();
    fireEvent.click(startButton());
    expect(actions.start).toHaveBeenCalledOnce();
  });

  it('says so instead of a run that does nothing', async () => {
    const { actions } = show({}, [null, '', 'no number']);
    await screen.findByText(
      'No book without a cover has an ISBN or an Open Library edition to look it up by.',
    );
    expect(startButton().getAttribute('aria-disabled')).toBe('true');
    const described = startButton().getAttribute('aria-describedby')!;
    expect(document.getElementById(described)!.textContent).toContain('No book without a cover');
    fireEvent.click(startButton());
    expect(actions.start).not.toHaveBeenCalled();
  });

  it('waits while offline and while a restore runs', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { actions, stores } = show();
    // Shown, and read out.
    expect(screen.getAllByText(/You are offline. Connect/)).toHaveLength(2);
    expect(announced()).toContain('You are offline');
    expect(startButton().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(startButton());
    online.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event('online')));
    await canStart();
    expect(screen.queryAllByText(/You are offline/)).toHaveLength(0);

    act(() => stores.jobs.setState({ job: { kind: 'restore' } as never }));
    expect(screen.getByText('Restoring. Keep this page open.')).toBeTruthy();
    expect(startButton().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(startButton());
    expect(actions.start).not.toHaveBeenCalled();
  });

  it.each([
    [100, null],
    [101, 'This will take at least 5 minutes.'],
    [500, 'This will take at least 20 minutes.'],
  ])('%i books to look up: %s', async (count, text) => {
    show(
      {},
      Array.from({ length: count }, () => '0306406152'),
    );
    await canStart();
    expect(screen.queryByTestId('covers-expected')?.textContent ?? null).toBe(text);
  });

  it('shows the counts of a run, and the time for the whole of it', () => {
    show({ phase: 'running', progress: progress({ lookups: 201, total: 210 }) });
    expect(status()).toBe('Downloading covers…');
    expect(announced()).toBe('Downloading covers…');
    for (const line of [
      'Books checked: 3 of 210',
      'Covers downloaded: 2',
      'No cover found: 1',
      'Skipped: 0',
      'Failed: 0',
      'Remaining: 207',
    ])
      expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByTestId('covers-expected').textContent).toBe(
      'This will take at least 10 minutes.',
    );
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe(
      'Books checked: 3 of 210',
    );
    expect(queryButton(/^start$/i)).toBeNull();
    expect(queryButton('Continue now')).toBeNull();
    expect(button('Cancel')).toBeTruthy();
  });

  it('counts down by the clock, and reads out neither books nor seconds', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const wait = { reason: 'throttled' as const, until: 1_000_000 + 5 * 60_000 };
    const { actions, set } = show({ phase: 'waiting', progress: progress({ wait }) });
    const left = (time: string) =>
      expect(status()).toBe(`Waiting because of the Open Library limit. Continuing in ${time}.`);
    left('5:00');
    const said = announced();
    expect(said).toBe('Waiting because of the Open Library limit. Continuing in 5 minutes.');
    act(() => void vi.advanceTimersByTime(1_000));
    left('4:59');
    // The clock moved on without the timers, as on a phone that slept.
    vi.setSystemTime(wait.until - 61_000);
    act(() => void vi.advanceTimersByTime(500));
    left('1:01');
    expect(announced()).toBe(said);
    fireEvent.click(button('Continue now'));
    expect(actions.continueNow).toHaveBeenCalledOnce();
    set({ phase: 'running', progress: progress({ done: 4 }) });
    expect(announced()).toBe('Downloading covers…');
    set({ progress: progress({ done: 5, found: 3 }) });
    expect(announced()).toBe('Downloading covers…');
  });

  it('waits until online: nothing to press but Cancel', () => {
    show({
      phase: 'waiting',
      progress: progress({ wait: { reason: 'offline', until: null } }),
    });
    expect(status()).toBe('You are offline. Downloading will continue when you are back online.');
    expect(announced()).toBe(status());
    expect(queryButton('Continue now')).toBeNull();
    expect(button('Cancel')).toBeTruthy();
  });

  it('stopped by the limit: Continue now and Cancel', () => {
    const { actions } = show({
      phase: 'rate-limited',
      progress: progress({ wait: { reason: 'throttled', until: null } }),
    });
    expect(status()).toBe('Stopped by the Open Library limit. Try again later.');
    fireEvent.click(button('Continue now'));
    fireEvent.click(button('Cancel'));
    expect(actions.continueNow).toHaveBeenCalledOnce();
    expect(actions.cancel).toHaveBeenCalledOnce();
  });

  it.each([
    ['finished', 'Finished downloading covers.'],
    ['cancelled', 'Downloading was cancelled.'],
    ['restored', 'Stopped because your library was restored.'],
    ['failed', 'Covers could not be downloaded. Please try again.'],
  ] as const)('%s: the result, Go to books and Start again', async (phase, text) => {
    show({ phase, progress: progress() });
    expect(status()).toBe(text);
    expect(announced()).toBe(`${text} Covers downloaded: 2`);
    expect(screen.getByRole('link', { name: 'Go to books' }).getAttribute('href')).toBe('/');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText('Remaining: 7') !== null).toBe(phase === 'cancelled');
    await canStart();
  });

  it('cancelled before the run had loaded: no counts', () => {
    show({ phase: 'cancelled' });
    expect(status()).toBe('Downloading was cancelled.');
    expect(screen.queryByTestId('covers-counts')).toBeNull();
  });

  it('lists the downloaded covers newest first, without books that have none by now', () => {
    const { stores, set } = show({ phase: 'running', progress: progress({ written: [2, 1] }) });
    const titles = () =>
      screen
        .queryAllByTestId('downloaded-cover')
        .map((tile) => tile.textContent || tile.dataset.bookId);
    act(() =>
      stores.library.setState({
        books: [book(1, 'First', true), book(2, 'Second', true), book(3, 'Gone', false)],
      }),
    );
    expect(titles()).toEqual(['2', '1']);
    expect(screen.getByRole('img', { name: 'Second' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Downloaded covers:' })).toBeTruthy();
    set({ progress: progress({ written: [3, 2, 1] }) });
    expect(titles()).toEqual(['2', '1']);
    // After a restore these ids name other books.
    set({ phase: 'restored' });
    expect(screen.queryByTestId('downloaded-cover')).toBeNull();
  });

  it('keeps the keyboard focus when a button goes away', async () => {
    const { set } = show();
    await canStart();
    startButton().focus();
    set({ phase: 'running', progress: null });
    expect(document.activeElement).toBe(button('Cancel'));
    set({
      phase: 'rate-limited',
      progress: progress({ wait: { reason: 'throttled', until: null } }),
    });
    expect(document.activeElement).toBe(button('Cancel'));
    button('Continue now').focus();
    set({ phase: 'running', progress: progress() });
    expect(document.activeElement).toBe(button('Cancel'));
    set({ phase: 'finished', progress: progress() });
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Go to books' }));
  });

  it('does not take the focus when it was elsewhere', () => {
    const { set } = show({ phase: 'running', progress: progress() });
    button('Back').focus();
    set({ phase: 'finished' });
    expect(document.activeElement).toBe(button('Back'));
  });

  it('the second click of a double click does not cancel', () => {
    const { actions } = show({ phase: 'running', progress: progress() });
    fireEvent.click(button('Cancel'), { detail: 2 });
    expect(actions.cancel).not.toHaveBeenCalled();
    fireEvent.click(button('Cancel'), { detail: 1 });
    expect(actions.cancel).toHaveBeenCalledOnce();
  });
});

// P5A-11: when the reminder banner is on Home, and where the focus goes when it leaves.
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import type { Book } from '../../src/model/book';
import { renderRoutes } from './helpers/app-harness';
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(390);
  window.scrollTo = () => undefined;
});
afterEach(cleanup);

type Stores = ReturnType<typeof renderRoutes>['stores'];

function load(stores: Stores, books: Book[]) {
  const lists = {
    [BookStatus.read]: books,
    [BookStatus.inProgress]: [] as Book[],
    [BookStatus.forLater]: [] as Book[],
    [BookStatus.unfinished]: [] as Book[],
  };
  act(() => stores.library.setState({ status: 'ready', books, lists }));
}

const remind = (stores: Stores, state: { due?: boolean; reading?: boolean }) =>
  act(() => stores.backupReminder.setState(state));

const banner = () => screen.queryByTestId('backup-reminder');
const books = [makeBook(1, { title: 'Only book' })];

describe('backup reminder banner', () => {
  it('is there with the first books when a backup is due', async () => {
    const { stores } = renderRoutes(['/']);
    remind(stores, { due: true });
    load(stores, books);
    expect(await screen.findByRole('region', { name: /Back up your books/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back up now' }).getAttribute('href')).toBe(
      '/settings/backup',
    );
  });

  it('holds the list back while the reminder is reading the library', async () => {
    const { stores } = renderRoutes(['/']);
    remind(stores, { reading: true });
    load(stores, books);
    expect(screen.queryByText('Only book')).toBeNull();
    remind(stores, { reading: false, due: true });
    expect(await screen.findByText('Only book')).toBeTruthy();
    expect(banner()).toBeTruthy();
  });

  it('does not arrive after the list is shown', async () => {
    const { stores } = renderRoutes(['/']);
    load(stores, books);
    await screen.findByText('Only book');
    remind(stores, { due: true });
    expect(banner()).toBeNull();
  });

  it('is not shown in an empty library', async () => {
    const { stores } = renderRoutes(['/']);
    remind(stores, { due: true });
    load(stores, []);
    await screen.findByTestId('book-count');
    expect(banner()).toBeNull();
  });

  it('stays on other tabs and while books are selected', async () => {
    const { stores } = renderRoutes(['/']);
    remind(stores, { due: true });
    load(stores, books);
    await screen.findByText('Only book');
    act(() => stores.selected.getState().toggle(1));
    expect(banner()).toBeTruthy();
    act(() => stores.selected.getState().clear());
    fireEvent.click(screen.getByRole('tab', { name: 'For later' }));
    await waitFor(() => expect(screen.queryByText('Only book')).toBeNull());
    expect(banner()).toBeTruthy();
  });

  it('"Later" snoozes, removes the banner and leaves the focus on the list tab', async () => {
    const { stores } = renderRoutes(['/']);
    remind(stores, { due: true });
    load(stores, books);
    await screen.findByText('Only book');
    const later = screen.getByRole('button', { name: 'Later' });
    later.focus();
    fireEvent.click(later);
    await waitFor(() => expect(banner()).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Finished' }));
    expect(stores.backupReminder.getState().due).toBe(false);
  });

  it('goes away when no longer due, and does not come back on the same visit', async () => {
    const { stores } = renderRoutes(['/']);
    remind(stores, { due: true });
    load(stores, books);
    await screen.findByText('Only book');
    remind(stores, { due: false });
    expect(banner()).toBeNull();
    remind(stores, { due: true });
    expect(banner()).toBeNull();
  });
});

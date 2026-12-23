// P5B-6: when `/` shows the welcome screen, and where its choices lead.
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Library } from '../../src/core/helpers/backup/backup-general';
import { createAppStores } from '../../src/ui/app-shell/app-stores';
import { renderRoutes } from './helpers/app-harness';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(390);
  window.scrollTo = () => undefined;
});
afterEach(cleanup);

type Rows = { some: number }[];

/** The app on a library that answers "are there books?" with `answer`. */
function open(entry: string, answer: () => Promise<Rows>, dismissed = false) {
  const asked = vi.fn();
  let events: Library['events'] | undefined;
  const app = renderRoutes([entry], undefined, undefined, (lib) => {
    events = lib.events;
    const select = lib.db.select.bind(lib.db);
    lib.db.select = (sql: string, ...rest: []) => {
      if (!sql.includes('EXISTS (SELECT 1 FROM booksTable)')) return select(sql, ...rest);
      asked();
      return answer();
    };
    const stores = createAppStores(lib, { storage: null, warn: () => undefined });
    if (dismissed) stores.welcome.getState().dismiss();
    return stores;
  });
  return { ...app, asked, events: events! };
}
const none = () => Promise.resolve([{ some: 0 }]);
const some = () => Promise.resolve([{ some: 1 }]);

const welcome = () => screen.queryByTestId('route-welcome');
const home = () => screen.queryByRole('tab', { name: 'Finished' });
const shows = (app: ReturnType<typeof open>) => app.stores.welcome.getState().showWelcome;
const found = () => screen.findByTestId('route-welcome');

describe('which screen `/` is', () => {
  it('draws neither before the library has answered', async () => {
    let answer: (rows: Rows) => void = () => undefined;
    const app = open('/', () => new Promise<Rows>((resolve) => (answer = resolve)));
    expect(welcome()).toBeNull();
    expect(home()).toBeNull();
    act(() => answer([{ some: 0 }]));
    expect(await found()).toBeTruthy();
    expect(home()).toBeNull();
    expect(shows(app)).toBe(true);
  });

  it('is Home for someone with books, who is never asked again', async () => {
    const app = open('/', some);
    expect(await screen.findByRole('tab', { name: 'Finished' })).toBeTruthy();
    expect(welcome()).toBeNull();
    expect(shows(app)).toBe(false);
  });

  it('is Home at once after a dismissal, without reading the library', () => {
    const app = open('/', none, true);
    expect(home()).toBeTruthy();
    expect(app.asked).not.toHaveBeenCalled();
  });

  it('is Home when the library cannot be read, and offers the welcome again later', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const app = open('/', () => Promise.reject(new Error('no database')));
    expect(await screen.findByRole('tab', { name: 'Finished' })).toBeTruthy();
    expect(shows(app)).toBe(true);
    warn.mockRestore();
  });

  it('gives way to Home when books arrive', async () => {
    let rows = [{ some: 0 }];
    const app = open('/', () => Promise.resolve(rows));
    await found();
    rows = [{ some: 1 }];
    act(() => app.events.emit({ kind: 'all' }));
    expect(await screen.findByRole('tab', { name: 'Finished' })).toBeTruthy();
    expect(welcome()).toBeNull();
  });

  it('is not made at other addresses, and leaving does not dismiss it', async () => {
    const app = open('/settings', none);
    expect(await screen.findByTestId('route-settings')).toBeTruthy();
    expect(app.asked).not.toHaveBeenCalled();
    await act(() => app.router.navigate('/'));
    await found();
    await act(() => app.router.navigate('/settings'));
    expect(shows(app)).toBe(true);
  });
});

describe('the welcome screen', () => {
  it('has the title, the texts and the choices', async () => {
    open('/', none);
    await found();
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome to Bookshelf' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('get started');
    expect(screen.getByText(/saved only in this browser/)).toBeTruthy();
    expect(screen.queryByText(/Openreads is|open source/)).toBeNull();
  });

  it.each([
    'Restore backup',
    'Import Openreads CSV',
    'Import Goodreads CSV',
    'Import BookWyrm CSV',
    'Import StoryGraph CSV',
  ])('%s: dismisses and focuses that button on the backup page', async (name) => {
    const app = open('/', none);
    await found();
    fireEvent.click(screen.getByRole('button', { name }));
    expect(home()).toBeNull(); // no Home on the way
    await screen.findByTestId('route-settings-backup');
    await waitFor(() => expect(document.activeElement?.textContent?.startsWith(name)).toBe(true));
    expect(app.router.state.location.pathname).toBe('/settings/backup');
    expect(shows(app)).toBe(false);
  });

  it('"Go to the app" shows Home and focuses the list', async () => {
    const app = open('/', none);
    await found();
    fireEvent.click(screen.getByRole('button', { name: 'Go to the app' }));
    expect(welcome()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('tab', { selected: true }));
    expect(app.router.state.location.pathname).toBe('/');
    expect(shows(app)).toBe(false);
  });
});

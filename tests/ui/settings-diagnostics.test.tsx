// @vitest-environment jsdom
// P5B-2: the diagnostics screen over a real in-memory library: facts, counts, asking for the data
// to be kept, the database check, copying the report, and nothing of the library shown.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Repository } from '../../src/resources/repository';
import { AppLibraryContext } from '../../src/ui/app-shell/app-stores';
import { SettingsDiagnosticsScreen } from '../../src/ui/settings-screen/settings-diagnostics-screen';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { makeBook } from './helpers/books';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => setViewportWidth(390));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A browser with everything; a test leaves out or replaces what it needs. */
function stubNavigator(over: Record<string, unknown> = {}) {
  const writeText = vi.fn((text: string) => Promise.resolve(void text));
  const storage = {
    estimate: () => Promise.resolve({ usage: 2048, quota: 1024 ** 2 }),
    persisted: () => Promise.resolve(false),
    persist: vi.fn(() => Promise.resolve(true)),
  };
  vi.stubGlobal('navigator', {
    userAgent: 'TestBrowser/1.0',
    onLine: true,
    storage,
    serviceWorker: { getRegistration: () => Promise.resolve({ active: {} }) },
    clipboard: { writeText },
    ...over,
  });
  return { writeText, storage };
}

async function seeded() {
  const lib = await memoryLibrary();
  await new Repository(lib).insertBook(
    makeBook(0, {
      id: null,
      title: 'Zanzibar Title',
      author: 'Quokka Author',
      isbn: '9780000000002',
      notes: 'Zanzibar notes',
      tags: 'zanzibar-tag',
    }),
  );
  return lib;
}

function show(lib: TestLibrary) {
  const router = createMemoryRouter(
    [
      { path: '/settings/diagnostics', element: <SettingsDiagnosticsScreen /> },
      { path: '/settings/backup', element: <p data-testid="backup-page">backup</p> },
    ],
    { initialEntries: ['/settings/diagnostics'] },
  );
  render(
    <AppLibraryContext.Provider value={lib}>
      <RouterProvider router={router} />
    </AppLibraryContext.Provider>,
  );
  return router;
}

const value = (label: string) =>
  screen.getByText(label, { selector: 'dt' }).nextElementSibling!.textContent;
const button = (name: string) => screen.getByRole('button', { name });
const announced = () => screen.getByRole('status').textContent;
const counted = () => waitFor(() => expect(value('Books')).toBe('1'));

describe('diagnostics screen', () => {
  it('shows the facts and the counts, and follows the library', async () => {
    stubNavigator();
    const lib = await seeded();
    show(lib);
    await counted();
    expect(value('Version')).toBe('0.0.0-test');
    expect(value('Browser')).toBe('TestBrowser/1.0');
    expect(value('Connection')).toBe('Online');
    expect(value('Use without internet')).toBe('Ready');
    expect(value('Space used')).toBe('2.0 KB');
    expect(value('Space available')).toBe('1022.0 KB');
    expect(value('Deleted books')).toBe('0');
    expect(value('Cover pictures missing')).toBe('0');
    expect(value('Reading goals')).toBe('0');

    await new Repository(lib).insertBook(makeBook(0, { id: null, title: 'b' }));
    await waitFor(() => expect(value('Books')).toBe('2'));
  });

  it('asks the browser again to keep the data, and says it agreed', async () => {
    const { storage } = stubNavigator();
    show(await seeded());
    const ask = await screen.findByRole('button', { name: 'Ask the browser to keep my data' });
    expect(screen.getByText(/may delete your library/)).toBeTruthy();
    ask.focus();
    fireEvent.click(ask);
    await waitFor(() => expect(announced()).toContain('agreed not to delete'));
    expect(storage.persist).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/may delete your library/)).toBeNull();
    // The button stays, so that the focus is not lost, and does nothing more.
    expect(document.activeElement).toBe(ask);
    expect(ask.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(ask);
    expect(storage.persist).toHaveBeenCalledTimes(1);
  });

  it('says so when the browser does not agree', async () => {
    stubNavigator({
      storage: {
        persisted: () => Promise.resolve(false),
        persist: () => Promise.reject(new Error('no')),
      },
    });
    show(await seeded());
    fireEvent.click(await screen.findByRole('button', { name: /^Ask the browser/ }));
    await waitFor(() => expect(announced()).toContain('did not agree'));
    expect(screen.getAllByText(/did not agree/)).toHaveLength(2);
    expect(value('Space used')).toBe('Not available');
  });

  it('works in a browser with none of the APIs', async () => {
    vi.stubGlobal('navigator', {});
    show(await seeded());
    await counted();
    for (const label of ['Browser', 'Connection', 'Use without internet', 'Space used'])
      await waitFor(() => expect(value(label), label).toBe('Not available'));
    expect(screen.getByText(/cannot promise to keep your library/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Ask the browser/ })).toBeNull();

    // No clipboard either: the report is there to be selected.
    fireEvent.click(button('Copy report'));
    const field = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Report text' });
    expect(field.value).toContain('Books: 1');
    expect(field.readOnly).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(field.selectionEnd).toBe(field.value.length);
    expect(announced()).toContain('could not be copied');

    // A fact that changes now does not touch the selected text.
    fireEvent.click(button('Check the database'));
    await waitFor(() => expect(announced()).toContain('No problems'));
    expect(field.value).toContain('Database check: not run');
  });

  it('copies a report with no trace of the books, and shows none either', async () => {
    const { writeText } = stubNavigator();
    show(await seeded());
    await counted();
    fireEvent.click(button('Copy report'));
    await waitFor(() => expect(announced()).toBe('Report copied.'));
    const report = writeText.mock.calls[0]![0];
    expect(report).toContain('App version: 0.0.0-test');
    expect(report).toContain('Books: 1');
    expect(report).toContain('Database check: not run');
    const secrets = /zanzibar|quokka|9780000000002/i;
    expect(report).not.toMatch(secrets);
    expect(document.body.innerHTML).not.toMatch(secrets);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('checks the database, and puts the result in the report', async () => {
    const { writeText } = stubNavigator();
    show(await seeded());
    await counted();
    fireEvent.click(button('Check the database'));
    await waitFor(() => expect(announced()).toBe('OK. No problems were found.'));
    expect(screen.getByRole('note').textContent).toBe('OK. No problems were found.');
    fireEvent.click(button('Copy report'));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0]![0]).toContain('Database check: OK');
  });

  it('advises a backup when problems are found, without the database’s words', async () => {
    stubNavigator();
    const lib = await seeded();
    const select = lib.db.select.bind(lib.db);
    lib.db.select = (sql, bind) =>
      sql === 'PRAGMA quick_check'
        ? Promise.resolve([{ quick_check: 'row 1 of Zanzibar Title is broken' }])
        : select(sql, bind);
    const router = show(lib);
    await counted();
    fireEvent.click(button('Check the database'));
    await waitFor(() => expect(announced()).toBe('Problems were found. Make a backup now.'));
    expect(document.body.innerHTML).not.toContain('Zanzibar');
    fireEvent.click(screen.getByRole('link', { name: 'Backup and restore' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/backup'));
  });
});

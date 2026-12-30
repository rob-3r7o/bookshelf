// @vitest-environment jsdom
// The part "Syncing" of the account page (plans/sync/screens.md): what it shows for each outcome of
// an exchange, and that an answer goes back with what was shown. The exchange itself is played here;
// tests/logic/sync has the real one, and e2e/phase-13/sync.spec.ts both together.
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackupError } from '../../src/core/helpers/backup/backup-general';
import type { MergeReport } from '../../src/core/helpers/backup/backup-merge';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { ACCOUNT_KEY, keepAccount } from '../../src/logic/account/account-device';
import { AUTO_SYNC_KEY, keepAutoSync, readAutoSync } from '../../src/logic/sync/auto-pref';
import { browserPage } from '../../src/logic/sync/auto-sync';
import { isEditing } from '../../src/logic/open-editors';
import type { ExchangeOptions, Outcome, Question } from '../../src/logic/sync/exchange';
import type { PreparedJoin } from '../../src/logic/sync/joining';
import {
  newSyncState,
  readSyncState,
  writeSyncStateStatement,
  type SyncMode,
} from '../../src/logic/sync/sync-state';
import { YearlyChallenge } from '../../src/model/yearly-challenge';
import { Book } from '../../src/model/book';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
  type AppStores,
} from '../../src/ui/app-shell/app-stores';
import { useAutoSyncing, useSyncAttention } from '../../src/ui/app-shell/use-auto-sync';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { SettingsAccountScreen } from '../../src/ui/settings-screen/settings-account-screen';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { bookEntry, makeBackup } from '../helpers/synthetic-backup';

const played = vi.hoisted(() => ({
  exchange: vi.fn<(lib: unknown, account: string, opts: ExchangeOptions) => Promise<Outcome>>(),
  prepareJoin: vi.fn<() => Promise<PreparedJoin>>(),
  confirmJoin: vi.fn<(...args: unknown[]) => Promise<MergeReport>>(),
}));
vi.mock('../../src/logic/sync/exchange', async (original) => ({
  ...(await original<object>()),
  exchange: played.exchange,
}));
vi.mock('../../src/logic/sync/joining', async (original) => ({
  ...(await original<object>()),
  prepareJoin: played.prepareJoin,
  confirmJoin: played.confirmJoin,
}));

const DONE: Outcome = { kind: 'done', received: false, sent: true, revision: 1 };
const QUESTION: Question = { link: 'l', rev: 3, revision: 7, generation: 2, number: 4 };
const JOINING: Outcome = {
  kind: 'joining',
  link: 'l',
  rev: 1,
  online: { number: 1, generation: 0, bytes: new Uint8Array() },
  noBooks: null,
};

let lib: TestLibrary;
let stores: AppStores;
let session: string | null;

beforeEach(async () => {
  localStorage.clear();
  session = 'a1';
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ accountId: 'a1', email: 'ann@example.com' }));
  lib = await memoryLibrary();
  stores = createAppStores(lib, { storage: null, warn: () => undefined });
  played.exchange.mockResolvedValue(DONE);
  vi.stubGlobal('fetch', (address: string) =>
    Promise.resolve(
      address.endsWith('/session')
        ? Response.json({ accountId: session })
        : Response.json({ accountId: null }),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const synced = (state: SyncMode = 'ok', account = 'a1') =>
  lib.db.batch([writeSyncStateStatement({ ...newSyncState(account), link: 'l', state })]);

async function show() {
  render(
    <MemoryRouter>
      <SnackbarProvider>
        <AppLibraryContext.Provider value={lib}>
          <AppStoresContext.Provider value={stores}>
            <SettingsAccountScreen go={() => undefined} />
          </AppStoresContext.Provider>
        </AppLibraryContext.Provider>
      </SnackbarProvider>
    </MemoryRouter>,
  );
  return screen.findByTestId('syncing');
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) =>
  act(async () => {
    const element = button(name);
    element.focus();
    fireEvent.click(element);
    await Promise.resolve();
  });
const choose = (name: RegExp) => fireEvent.click(screen.getByRole('radio', { name }));
const said = () => screen.getAllByRole('status')[0]!.textContent;
/** On the page, not what is only read out. */
const shown = async (text: string | RegExp) =>
  within(await screen.findByTestId('syncing')).findByText(text);
const title = () => screen.getByRole('heading', { level: 3, name: 'Syncing' });
const answers = () =>
  played.exchange.mock.calls.map(([, , opts]) => ({
    ...opts,
    signal: undefined,
    onCovers: undefined,
  }));
/** Syncs, and the exchange asks `outcome`. */
async function asked(outcome: Outcome) {
  await synced();
  await show();
  played.exchange.mockResolvedValueOnce(outcome);
  await press('Sync now');
  return screen.findByTestId('sync-question');
}

describe('syncing', () => {
  it('sends nothing before the first press, and says who could read it', async () => {
    const section = await show();
    expect(section.textContent).toContain('Cloudflare could technically read it');
    expect(section.textContent).toContain('From then on this device syncs automatically');
    expect(screen.queryByRole('switch')).toBeNull();
    expect(
      within(section)
        .getByRole('link', { name: /What is sent/ })
        .getAttribute('href'),
    ).toBe('/settings/privacy');
    expect(played.exchange).not.toHaveBeenCalled();
    expect(await readSyncState(lib.db)).toBeNull();
  });

  it('starts once for two presses, says what came of it, and keeps the focus', async () => {
    await show();
    const start = button('Start syncing');
    start.focus();
    fireEvent.click(start);
    fireEvent.click(start);
    await shown('Done. Your changes are online now.');
    expect(played.exchange).toHaveBeenCalledTimes(1);
    expect(played.exchange.mock.calls[0]![1]).toBe('a1');
    expect(screen.getByTestId('last-synced').textContent).toMatch(/^Last synced: /);
    await waitFor(() => expect(said()).toBe('Done. Your changes are online now.'));
    expect(document.activeElement).toBe(title());
  });

  it('says how many books have no cover here, once it has synced', async () => {
    const book = (id: number, more: object) =>
      new Book({ id, title: `Book ${id}`, author: 'Ann', uuid: String(id), ...more } as never);
    act(() =>
      stores.library.setState({
        books: [book(1, {}), book(2, { hasCover: true }), book(3, { deleted: true }), book(4, {})],
      }),
    );
    await show();
    expect(screen.queryByTestId('sync-no-covers')).toBeNull();
    await press('Start syncing');
    const note = await screen.findByTestId('sync-no-covers');
    expect(note.textContent).toContain('Books without a cover on this device: 2.');
    expect(within(note).getByRole('link').getAttribute('href')).toBe('/settings/missing-covers');
    act(() => stores.library.setState({ books: [book(2, { hasCover: true })] }));
    expect(screen.queryByTestId('sync-no-covers')).toBeNull();
  });

  it('says while it runs that it does, and waits for its turn', async () => {
    await synced();
    await show();
    let end: (outcome: Outcome) => void = () => undefined;
    played.exchange.mockReturnValueOnce(new Promise((resolve) => (end = resolve)));
    await press('Sync now');
    await screen.findByRole('progressbar', { name: 'Syncing…' });
    expect(button('Sync now').getAttribute('aria-disabled')).toBe('true');
    await press('Sync now');
    expect(played.exchange).toHaveBeenCalledTimes(1);
    await act(async () => {
      end({ kind: 'done', received: true, sent: false, revision: 1 });
      await Promise.resolve();
    });
    await shown(/The changes from your other devices are here now/);
    expect(document.activeElement).toBe(button('Sync now'));
  });

  it('starting switches on that it syncs by itself; the switch counts at once', async () => {
    await show();
    await press('Start syncing');
    const auto = await screen.findByRole<HTMLInputElement>('switch', {
      name: 'Sync automatically',
    });
    await waitFor(() => expect(auto.checked).toBe(true));
    const { link } = (await readSyncState(lib.db))!;
    expect(readAutoSync()).toEqual({ link, account: 'a1' });
    act(() => void keepAutoSync({ link, account: 'a1', next: 5, attention: 'ask-goals' }));
    fireEvent.click(auto);
    expect(auto.checked).toBe(false);
    expect(readAutoSync()).toMatchObject({ off: true });
    expect(screen.getByTestId('syncing').textContent).not.toContain('you are needed');
    fireEvent.click(auto);
    expect(auto.checked).toBe(true);
    // What waits, and the limits, are not forgotten with it.
    expect(readAutoSync()).toEqual({ link, account: 'a1', next: 5, attention: 'ask-goals' });
    await press('Stop syncing on this device');
    await waitFor(() => expect(readAutoSync()).toBeNull());
  });

  it('says so when the browser does not keep the switch', async () => {
    await synced();
    await show();
    const auto = screen.getByRole<HTMLInputElement>('switch');
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    fireEvent.click(auto);
    expect(await screen.findByText('Could not save the change. Please try again.')).toBeTruthy();
    expect(auto.checked).toBe(false);
    expect(readAutoSync()).toBeNull();
    refused.mockRestore();
    fireEvent.click(auto);
    expect(auto.checked).toBe(true);
  });

  it('goes off also when the browser takes nothing more: then all of it is forgotten', async () => {
    await synced();
    keepAutoSync({ link: 'l', account: 'a1', next: 5 });
    await show();
    const auto = screen.getByRole<HTMLInputElement>('switch');
    expect(auto.checked).toBe(true);
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    fireEvent.click(auto);
    refused.mockRestore();
    expect(auto.checked).toBe(false);
    expect(readAutoSync()).toBeNull();
    expect(screen.queryByText('Could not save the change. Please try again.')).toBeNull();
  });

  it.each([
    ['Start syncing', false],
    ['Stop, and start with this account', true],
  ])('%s: the setting cannot be kept, and it is said', async (name, isOther) => {
    if (isOther) await synced('ok', 'b2');
    const section = await show();
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    await press(name);
    await shown('Done. Your changes are online now.');
    await shown(/^This browser could not keep the setting “Sync automatically”/);
    expect(screen.getByRole<HTMLInputElement>('switch').checked).toBe(false);
    await waitFor(() => expect(said()).toMatch(/^Done\..*Press “Sync now” after changes/));
    refused.mockRestore();
    // It works now. Off again is what the reader wants.
    for (const on of [true, false]) {
      fireEvent.click(screen.getByRole('switch'));
      expect(screen.getByRole<HTMLInputElement>('switch').checked).toBe(on);
      expect(section.textContent).not.toContain('could not keep');
    }
  });

  it('what syncs by itself could not be loaded: said, with what to do, as long as it is on', async () => {
    await synced();
    keepAutoSync({ link: 'l', account: 'a1' });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failing = () => Promise.reject<{ default: () => null }>(new Error('offline'));
    const works = () => Promise.resolve({ default: () => null });
    const { rerender } = renderHook(({ load }) => useAutoSyncing(true, load), {
      initialProps: { load: failing },
    });
    const section = await show();
    await shown(/^Automatic syncing could not be loaded.* press “Sync now”\.$/);
    expect(button('Reload the page')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch'));
    expect(section.textContent).not.toContain('could not be loaded');
    fireEvent.click(screen.getByRole('switch'));
    expect(section.textContent).toContain('could not be loaded');
    rerender({ load: works });
    await waitFor(() => expect(section.textContent).not.toContain('could not be loaded'));
  });

  it('the dot is for the account that has to decide, not for another one', () => {
    keepAutoSync({ link: 'l', account: 'a1', attention: 'ask-goals' });
    keepAccount({ accountId: 'a1', email: null });
    const { result } = renderHook(useSyncAttention);
    expect(result.current).toBe(true);
    act(() => keepAccount({ accountId: 'b2', email: null }));
    expect(result.current).toBe(false);
    // Its own question waits for it.
    act(() => keepAccount({ accountId: 'a1', email: null }));
    expect(result.current).toBe(true);
    act(() => keepAccount(null));
    expect(result.current).toBe(false);
    // Unless it is this that is needed: to sign in again.
    act(() => void keepAutoSync({ link: 'l', account: 'a1', attention: 'signed-out' }));
    expect(result.current).toBe(true);
  });

  it('hears of it when another tab changes what is agreed to', () => {
    const heard: string[] = [];
    const end = browserPage.watch((event) => heard.push(event));
    for (const key of [AUTO_SYNC_KEY, 'something-else', null])
      window.dispatchEvent(new StorageEvent('storage', { key }));
    expect(heard).toEqual(['kept', 'kept']);
    end();
    window.dispatchEvent(new StorageEvent('storage', { key: AUTO_SYNC_KEY }));
    expect(heard).toHaveLength(2);
  });

  it('is off for who started before, or for another start of syncing', async () => {
    await synced();
    keepAutoSync({ link: 'older', account: 'a1', attention: 'damaged' });
    const section = await show();
    expect(screen.getByRole<HTMLInputElement>('switch').checked).toBe(false);
    expect(section.textContent).not.toContain('you are needed');
  });

  it('says that it waits for the reader, until "Sync now" shows the question', async () => {
    await synced();
    keepAutoSync({ link: 'l', account: 'a1', attention: 'ask-leaving' });
    const section = await show();
    expect(section.textContent).toContain('Press “Sync now” to see what has to be decided');
    await press('Sync now');
    await shown('Done. Your changes are online now.');
    expect(section.textContent).not.toContain('you are needed');
    expect(readAutoSync()).toEqual({ link: 'l', account: 'a1' });
  });

  it('stops here, and says what stays', async () => {
    await synced();
    await show();
    await press('Stop syncing on this device');
    await shown(/the copy online stays until you delete the account/);
    expect(await readSyncState(lib.db)).toBeNull();
    expect(button('Start syncing')).toBeTruthy();
    expect(document.activeElement).toBe(title());
  });

  it.each<[SyncMode, RegExp]>([
    ['after-restore', /replaced by a backup/],
    ['ask-generation', /replaced on another device/],
    ['joining', /not been brought together yet/],
  ])('says when it is opened what waits for a decision: %s', async (mode, text) => {
    await synced(mode);
    const section = await show();
    expect(section.textContent).toMatch(text);
    expect(played.exchange).not.toHaveBeenCalled();
  });
});

describe('another account', () => {
  it('goes on by itself with neither, and starts with this one when it is told to', async () => {
    await synced('ok', 'b2');
    const section = await show();
    expect(section.textContent).toContain('synced with another account');
    expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
    await press('Stop, and start with this account');
    await shown('Done. Your changes are online now.');
    expect((await readSyncState(lib.db))?.account).toBe('a1');
  });

  it('asks who is signed in when the server knows somebody else', async () => {
    await synced();
    await show();
    session = 'c3';
    played.exchange.mockResolvedValueOnce({ kind: 'another-account' });
    await press('Sync now');
    await screen.findByRole('button', { name: 'Stop, and start with this account' });
  });

  it('rests while nobody is signed in, and says so', async () => {
    await synced();
    localStorage.clear();
    session = null;
    render(
      <MemoryRouter>
        <SnackbarProvider>
          <AppLibraryContext.Provider value={lib}>
            <AppStoresContext.Provider value={stores}>
              <SettingsAccountScreen go={() => undefined} />
            </AppStoresContext.Provider>
          </AppLibraryContext.Provider>
        </SnackbarProvider>
      </MemoryRouter>,
    );
    await screen.findByText(/Syncing rests until you sign in to it again/);
    expect(screen.queryByTestId('syncing')).toBeNull();
  });

  it('stops here when the account is deleted, unless the books are synced with another', async () => {
    for (const [account, left] of [
      ['a1', null],
      ['b2', 'b2'],
    ] as const) {
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ accountId: 'a1', email: null }));
      await synced('ok', account);
      await show();
      await press('Delete account');
      const dialog = await screen.findByRole('dialog');
      await act(async () => {
        fireEvent.click(within(dialog).getByRole('button', { name: 'Delete account' }));
        await Promise.resolve();
      });
      await screen.findAllByText(/Your account has been deleted/);
      await waitFor(async () => expect((await readSyncState(lib.db))?.account ?? null).toBe(left));
      cleanup();
    }
  });
});

describe('questions', () => {
  it('after a restore: the one that loses nothing is chosen, and goes with its question', async () => {
    const panel = await asked({ kind: 'after-restore', question: QUESTION });
    expect(within(panel).getAllByRole('radio')).toHaveLength(3);
    expect(within(panel).getByRole<HTMLInputElement>('radio', { name: /^Both/ }).checked).toBe(
      true,
    );
    await waitFor(() => expect(said()).toMatch(/What shall count\?$/));
    await press('Continue');
    await shown('Done. Your changes are online now.');
    expect(answers()[1]).toEqual({ choice: { question: QUESTION, take: 'add' } });
  });

  it('after a restore with nothing online: only whether it shall go there', async () => {
    const question = { ...QUESTION, number: 0 };
    const panel = await asked({ kind: 'after-restore', question });
    expect(within(panel).queryAllByRole('radio')).toHaveLength(0);
    expect(panel.textContent).toContain('nothing is online yet. Shall it go online?');
    expect(panel.textContent).toContain('Until you agree, it stays on this device only.');
    await waitFor(() => expect(said()).toMatch(/Shall it go online\?$/));
    expect(answers()).toHaveLength(1);
    await press('Put it online');
    await shown('Done. Your changes are online now.');
    expect(answers()[1]).toEqual({ choice: { question, take: 'add' } });
  });

  it('after a restore: replacing the library online is asked once more', async () => {
    await asked({ kind: 'after-restore', question: QUESTION });
    choose(/^This library, on all devices/);
    await press('Continue');
    const dialog = await screen.findByRole('dialog', { name: 'Replace the library online?' });
    expect(played.exchange).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(played.exchange).toHaveBeenCalledTimes(1);

    await press('Continue');
    const replace = within(await screen.findByRole('dialog')).getByRole('button', {
      name: 'Replace',
    });
    fireEvent.click(replace);
    fireEvent.click(replace);
    await shown('Done. Your changes are online now.');
    expect(answers().slice(1)).toEqual([{ choice: { question: QUESTION, take: 'mine' } }]);
  });

  it('replaced on another device: two answers, and it says when it asks again', async () => {
    const panel = await asked({ kind: 'ask-generation', unsent: true, question: QUESTION });
    expect(within(panel).getAllByRole('radio')).toHaveLength(2);
    choose(/^Take it as it is/);
    const later = { ...QUESTION, revision: 8 };
    played.exchange.mockResolvedValueOnce({
      kind: 'ask-generation',
      unsent: true,
      question: later,
    });
    await press('Continue');
    await shown(/Something has changed since you answered/);
    expect(answers()[1]).toEqual({ choice: { question: QUESTION, take: 'online' } });
    // Not the answer of before: this is another question.
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /add my changes/ }).checked).toBe(
      true,
    );
  });

  it('replaced elsewhere, and it is not known what was changed here: nothing is claimed', async () => {
    const panel = await asked({ kind: 'ask-generation', unsent: 'unknown', question: QUESTION });
    expect(panel.textContent).toContain('the app cannot tell what was changed here');
    expect(panel.textContent).not.toMatch(/not sent|my changes/);
    expect(within(panel).getAllByRole('radio')).toHaveLength(2);
    expect(within(panel).getByRole('radio', { name: /are compared and become one/ })).toBeTruthy();
    choose(/^The library online/);
    await press('Continue');
    expect(answers()[1]).toEqual({ choice: { question: QUESTION, take: 'online' } });
  });

  it.each([
    [null, 'Both this library and the one online have books'],
    ['online', 'The library online has no books'],
    ['here', 'Here are only reading goals, and online there are books'],
  ] as const)('to compare, without books: %s', async (noBooks, text) => {
    const panel = await asked({ ...JOINING, noBooks });
    expect(within(panel).getByRole('heading').textContent).toBe(text);
    await waitFor(() => expect(said()).toBe(text));
  });

  it('replaced elsewhere and nothing unsent: only the safety copy is at stake', async () => {
    const panel = await asked({ kind: 'ask-generation', unsent: false, question: QUESTION });
    expect(within(panel).queryAllByRole('radio')).toHaveLength(0);
    expect(panel.textContent).toContain('nothing is waiting to be sent');
    // Always, also before the date of the copy has been read.
    expect(panel.textContent).toContain('A safety copy from before is replaced');
    await press('Continue');
    expect(answers()[1]).toEqual({ choice: { question: QUESTION, take: 'online' } });
  });

  it('names the books that would leave, twenty at first, and passes on all of them', async () => {
    const books = Array.from({ length: 23 }, (_, i) => ({
      uuid: `u${i}`,
      title: `Book ${i}`,
      gone: i === 0,
    }));
    const panel = await asked({ kind: 'ask-leaving', books });
    expect(panel.textContent).toContain('Books that would leave your shelves here: 23');
    const items = () => within(panel).getAllByRole('listitem');
    expect(items()).toHaveLength(20);
    expect(items()[0]!.textContent).toContain('(deleted for good)');
    expect(items()[1]!.textContent).toContain('(to the trash)');
    await press('Show more (3)');
    expect(items()).toHaveLength(23);
    expect(document.activeElement).toBe(items()[20]);
    await press('Remove them here too');
    await shown('Done. Your changes are online now.');
    expect(answers()[1]).toEqual({ mayLeave: books });
  });

  it('"Not now" leaves everything as it is', async () => {
    await asked({ kind: 'ask-leaving', books: [{ uuid: 'u', title: 'One', gone: false }] });
    await press('Not now');
    expect(screen.queryByTestId('sync-question')).toBeNull();
    expect(document.activeElement).toBe(title());
    expect(played.exchange).toHaveBeenCalledTimes(1);
  });

  it('lets one side win for all the goals, and shows both', async () => {
    const none = { books: null, pages: null };
    const questions = [
      {
        year: 2026,
        mine: new YearlyChallenge(2026, 12, null, none),
        theirs: new YearlyChallenge(2026, 20, null, none),
      },
    ];
    await asked({ kind: 'ask-goals', questions });
    choose(/^Take those online: 2026 \(.*20/);
    await press('Continue');
    await shown('Done. Your changes are online now.');
    expect(answers()[1]).toEqual({ goals: { prefer: 'theirs', questions } });
  });
});

it('does not say "off" when the state cannot be read, and reads it again', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await synced();
  const select = vi.spyOn(lib.db, 'select').mockRejectedValue(new Error('no'));
  const section = await show();
  expect(section.textContent).toContain('Something went wrong while syncing');
  expect(screen.queryByRole('button', { name: 'Start syncing' })).toBeNull();
  select.mockRestore();
  await press('Try again');
  await waitFor(() => expect(button('Sync now')).toBeTruthy());
  expect(screen.queryByTestId('sync-result')).toBeNull();
  expect(document.activeElement).toBe(title());
});

describe('bringing two libraries together', () => {
  const REPORT: MergeReport = {
    added: 1,
    trashed: 2,
    changed: 0,
    equal: 0,
    covers: 0,
    otherCovers: 0,
    otherVersions: [],
    goals: false,
  };
  const books = async () => {
    await restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(1, { title: 'Deleted there', deleted: 0 })], covers: {} }),
      { skipSafetyCopy: true },
    );
    return (await lib.db.select('SELECT * FROM booksTable')).map((row) => Book.fromJSON(row));
  };
  const prepared = (deletedOnline: Book[]): PreparedJoin => ({
    merge: {
      name: '',
      matches: { sure: new Map(), questions: [], added: [], suggested: new Map() } as never,
      goals: { mine: null, theirs: null },
      revision: 1,
      coverOf: () => undefined,
      coverDiffers: () => false,
    },
    online: JOINING.online,
    deletedOnline,
    link: 'l',
    rev: 1,
  });
  const preview = async () => {
    await press('Compare the two libraries');
    return screen.findByRole('dialog', { name: 'Bring the two libraries together' });
  };

  it('shows what will happen, also when only a book goes to the trash, and then does it', async () => {
    const join = prepared(await books());
    played.prepareJoin.mockResolvedValue(join);
    played.confirmJoin.mockResolvedValue(REPORT);
    await asked(JOINING);
    const dialog = await preview();
    expect(dialog.textContent).toContain(
      'Books deleted on another device, which go to the trash here: 1',
    );
    expect(dialog.textContent).toContain('Deleted there');
    expect(dialog.textContent).not.toMatch(/backup/i);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bring together' }));
    await shown('The two libraries are one now');
    const report = screen.getByTestId('merge-report');
    expect(report.textContent).toContain('Of these, in the trash online: 2');
    expect(report.textContent).not.toMatch(/backup/i);
    expect(played.confirmJoin.mock.calls[0]![1]).toBe(join);
    expect(played.confirmJoin.mock.calls[0]![3]).toMatchObject({ skipSafetyCopy: false });
  });

  it('closed: nothing was done, and the question is still there', async () => {
    played.prepareJoin.mockResolvedValue(prepared([]));
    await asked(JOINING);
    const dialog = await preview();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(button('Compare the two libraries'));
    expect(played.confirmJoin).not.toHaveBeenCalled();
  });

  it('shows a new preview when the library has changed since', async () => {
    played.prepareJoin.mockResolvedValue(prepared([]));
    played.confirmJoin.mockRejectedValueOnce(new BackupError('library-changed', ''));
    await asked(JOINING);
    fireEvent.click(within(await preview()).getByRole('button', { name: 'Bring together' }));
    await screen.findByText(/This is a new one, and nothing has been done yet/);
  });

  it('goes on without a safety copy only when that is said', async () => {
    played.prepareJoin.mockResolvedValue(prepared([]));
    played.confirmJoin.mockRejectedValueOnce(new BackupError('safety-copy-failed', ''));
    played.confirmJoin.mockResolvedValueOnce(REPORT);
    await asked(JOINING);
    fireEvent.click(within(await preview()).getByRole('button', { name: 'Bring together' }));
    await shown(/A safety copy of your library here could not be saved/);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await press('Bring together without a copy');
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('You will not be able to get your current library back.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bring together without a copy' }));
    await shown('The two libraries are one now');
    expect(played.confirmJoin.mock.calls[1]![3]).toMatchObject({ skipSafetyCopy: true });
  });
});

describe('books from earlier copies', () => {
  const NAME = 'Books from earlier copies';
  const offered = () => screen.queryByRole('button', { name: NAME });
  /** Shown, and Safari's way: a click does not focus. */
  async function openIt() {
    await press(NAME);
    return screen.findByRole('dialog', { name: NAME });
  }

  it('are offered after a first exchange, below what it says, and not for another account', async () => {
    await synced();
    await show();
    expect(offered()).toBeNull();
    await press('Sync now');
    const result = await screen.findByTestId('sync-result');
    const after = result.compareDocumentPosition(offered()!);
    expect(after & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    await synced('ok', 'a2');
    await show();
    expect(offered()).toBeNull();
  });

  it.each<[string, Outcome]>([
    ['a restore', { kind: 'after-restore', question: QUESTION }],
    ['joining', JOINING],
    ['replaced elsewhere', { kind: 'ask-generation', question: QUESTION, unsent: true }],
    ['many that would leave', { kind: 'ask-leaving', books: [] }],
    ['the copy online is damaged', { kind: 'damaged', question: QUESTION }],
  ])('are not offered while something is to be settled: %s', async (_, outcome) => {
    await synced();
    await show();
    await press('Sync now');
    await screen.findByTestId('sync-result');
    expect(offered()).not.toBeNull();
    played.exchange.mockResolvedValue(outcome);
    await press('Sync now');
    await waitFor(() => expect(offered()).toBeNull());
  });

  it.each<Outcome['kind']>(['newer', 'signed-out', 'too-big', 'damaged', 'ask-goals'])(
    'stay when something else keeps the library from syncing: %s',
    async (kind) => {
      await synced();
      await show();
      await press('Sync now');
      await screen.findByTestId('sync-result');
      const { link } = (await readSyncState(lib.db))!;
      act(() => void keepAutoSync({ link, account: 'a1', attention: kind }));
      const outcome = { kind, question: null, questions: [] } as unknown as Outcome;
      played.exchange.mockResolvedValue(outcome);
      await press('Sync now');
      await waitFor(() => expect(stores.jobs.getState().job).toBeNull());
      await waitFor(() => expect(button('Sync now').getAttribute('aria-disabled')).toBeNull());
      expect(screen.getByTestId('syncing').textContent).not.toContain('Done.');
      expect(offered()).not.toBeNull();
      // Also when the page is opened anew, and only the note about it is left.
      cleanup();
      await show();
      expect(readAutoSync()).toMatchObject({ attention: kind });
      await waitFor(() => expect(offered()).not.toBeNull());
    },
  );

  it.each<SyncMode>(['joining', 'after-restore', 'ask-generation', 'replacing'])(
    'are not offered in the state %s',
    async (mode) => {
      await synced();
      await show();
      await press('Sync now');
      await screen.findByTestId('sync-result');
      await synced(mode);
      act(() => void window.dispatchEvent(new Event('focus')));
      await waitFor(() => expect(offered()).toBeNull());
    },
  );

  it('nothing syncs by itself meanwhile, and closing gives the focus back', async () => {
    await synced();
    await show();
    await press('Sync now');
    await screen.findByTestId('sync-result');
    const dialog = await openIt();
    expect(isEditing()).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(isEditing()).toBe(false);
    expect(document.activeElement).toBe(offered());
  });

  it('go away when syncing is stopped elsewhere, and the focus stays on the page', async () => {
    await synced();
    await show();
    await press('Sync now');
    await screen.findByTestId('sync-result');
    await openIt();
    await lib.db.batch([{ sql: 'DELETE FROM web_sync' }]);
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(title());
  });
});

describe('what cannot be done', () => {
  it.each<[Outcome, RegExp, string | null]>([
    [{ kind: 'newer' }, /newer version of Bookshelf/, 'Reload the page'],
    [{ kind: 'too-big' }, /too big to be sent/, null],
    [{ kind: 'damaged', question: null }, /cannot be sent/, null],
    [{ kind: 'busy' }, /Try again in a moment/, null],
    [{ kind: 'unavailable' }, /try again later/, null],
    [{ kind: 'too-many' }, /try again tomorrow/, null],
    [{ kind: 'signed-out' }, /no longer signed in/, 'Sign in again'],
  ])('%o', async (outcome, text, action) => {
    await synced();
    await show();
    played.exchange.mockResolvedValueOnce(outcome);
    await press('Sync now');
    const result = await screen.findByTestId('sync-result');
    expect(result.textContent).toMatch(text);
    await waitFor(() => expect(said()).toMatch(text));
    const offered = within(result).queryAllByRole('button');
    expect(offered.map((b) => b.textContent)).toEqual(action ? [action] : []);
  });

  it('puts this library in the place of a damaged one, after asking', async () => {
    await synced();
    await show();
    played.exchange.mockResolvedValueOnce({ kind: 'damaged', question: QUESTION });
    await press('Sync now');
    await press('This library, on all devices');
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Replace' }),
    );
    await shown('Done. Your changes are online now.');
    expect(answers()[1]).toEqual({ choice: { question: QUESTION, take: 'mine' } });
  });

  it('says that something went wrong, and can be asked again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await synced();
    await show();
    played.exchange.mockRejectedValueOnce(new Error('boom'));
    await press('Sync now');
    await shown(/Something went wrong while syncing/);
    await press('Sync now');
    await shown('Done. Your changes are online now.');
  });
});
